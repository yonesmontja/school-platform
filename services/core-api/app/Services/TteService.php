<?php

namespace App\Services;

use App\Models\SchoolSetting;
use App\Models\Teacher;
use App\Models\TtePengesahan;
use App\Models\TteProfil;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * Tanda Tangan Digital (TTE tidak tersertifikasi) kepala sekolah dan guru.
 * Goresan disimpan privat (BerkasTtd) dan dicerminkan ke kolom lama (school_settings.ttd_kepsek_url untuk kepala sekolah,
 * teachers.ttd_guru_url untuk guru) agar semua dokumen yang sudah ada tetap mencetaknya tanpa unggah gambar.
 * Setiap penandatanganan memerlukan PIN 6 angka dan dicatat di tte_pengesahan dengan kode verifikasi publik.
 */
class TteService
{
    public const BENTUK = ['GORESAN', 'BLOK'];
    public const MAKS_GAGAL = 5;
    public const MENIT_KUNCI = 15;
    private const HURUF_KODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    /** Akun yang boleh punya tanda tangan digital: kepala sekolah, atau guru yang tertaut ke data guru. */
    public static function bolehMenandatangani(User $u): bool
    {
        return $u->aktif && ($u->isKepsek() || ($u->isGuru() && $u->id_guru));
    }

    /** Profil TTE akun; gambar tanda tangan lama (unggahan) dipakai sebagai goresan awal. */
    public static function profil(User $u): TteProfil
    {
        $p = TteProfil::firstOrNew(['id_user' => $u->id], ['bentuk' => 'GORESAN', 'pin_gagal' => 0]);
        if (!$p->goresan_url && !$p->exists) {
            $lama = self::gambarLama($u);
            if ($lama) {
                $p->goresan_url = $lama;
                $p->save();
            }
        }
        return $p;
    }

    private static function gambarLama(User $u): ?string
    {
        if ($u->isKepsek() && ($url = SchoolSetting::query()->value('ttd_kepsek_url'))) return $url;
        if ($u->id_guru) return Teacher::where('id_guru', $u->id_guru)->value('ttd_guru_url') ?: null;
        return null;
    }

    /** Nama, jabatan, dan NIP yang tercetak (NIP hanya bila sakelar NIP sekolah aktif). */
    public static function identitas(User $u): array
    {
        $nipAktif = SchoolSetting::nipAktif();
        if ($u->isKepsek()) {
            $s = SchoolSetting::first();
            return ['nama' => $s?->nama_kepsek ?: $u->name, 'jabatan' => 'Kepala Sekolah', 'nip' => $nipAktif ? ($s?->nip_kepsek ?: null) : null];
        }
        $g = $u->id_guru ? Teacher::find($u->id_guru) : null;
        return ['nama' => $g?->nama_guru ?: $u->name, 'jabatan' => 'Guru', 'nip' => $nipAktif ? ($g?->nip_nik ?: null) : null];
    }

    /** Simpan goresan baru (data URL PNG dari papan gores) dan cerminkan ke kolom tanda tangan lama. */
    public static function simpanGoresan(User $u, string $dataUrl): TteProfil
    {
        $p = self::profil($u);
        $baru = BerkasTtd::simpan($dataUrl, $u->isKepsek() ? 'ttd_kepsek' : 'ttd_guru', 'gambar');
        $lama = $p->goresan_url;
        DB::transaction(function () use ($u, $p, $baru) {
            $p->goresan_url = $baru;
            $p->save();
            self::cerminkan($u, $baru);
        });
        self::hapusBilaTakDipakai($lama);
        return $p;
    }

    public static function hapusGoresan(User $u): TteProfil
    {
        $p = self::profil($u);
        $lama = $p->goresan_url;
        DB::transaction(function () use ($u, $p) {
            $p->goresan_url = null;
            $p->save();
            self::cerminkan($u, null);
        });
        self::hapusBilaTakDipakai($lama);
        return $p;
    }

    private static function cerminkan(User $u, ?string $url): void
    {
        if ($u->isKepsek()) {
            $s = SchoolSetting::first();
            if ($s) $s->forceFill(['ttd_kepsek_url' => $url])->save();
        }
        if ($u->id_guru) Teacher::where('id_guru', $u->id_guru)->update(['ttd_guru_url' => $url]);
    }

    /** Berkas lama dihapus hanya bila tidak lagi dirujuk profil, pengaturan sekolah, atau data guru mana pun. */
    private static function hapusBilaTakDipakai(?string $url): void
    {
        if (!$url) return;
        $dipakai = TteProfil::where('goresan_url', $url)->exists()
            || SchoolSetting::where('ttd_kepsek_url', $url)->exists()
            || Teacher::where('ttd_guru_url', $url)->exists();
        if (!$dipakai) BerkasTtd::hapus($url);
    }

    /** Atur atau ganti PIN tanda tangan; selalu dikonfirmasi dengan kata sandi login. */
    public static function aturPin(User $u, string $pin, string $sandi): TteProfil
    {
        if (!Hash::check($sandi, $u->password)) throw ValidationException::withMessages(['sandi' => 'Kata sandi login salah.']);
        self::validasiPin($pin);
        $p = self::profil($u);
        $p->fill(['pin_hash' => Hash::make($pin), 'pin_gagal' => 0, 'pin_kunci_sampai' => null, 'pin_diatur_pada' => now()])->save();
        return $p;
    }

    public static function validasiPin(string $pin): void
    {
        $tolak = fn(string $m) => throw ValidationException::withMessages(['pin' => $m]);
        if (!preg_match('/^\d{6}$/', $pin)) $tolak('PIN harus 6 angka.');
        if (count(array_unique(str_split($pin))) === 1) $tolak('PIN tidak boleh angka yang sama semua.');
        if (str_contains('0123456789', $pin) || str_contains('9876543210', $pin)) $tolak('PIN tidak boleh angka berurutan seperti 123456.');
    }

    /** Periksa PIN; setelah 5 kali salah, PIN terkunci 15 menit. */
    public static function periksaPin(User $u, ?string $pin): TteProfil
    {
        $p = self::profil($u);
        if (!$p->pin_hash) throw ValidationException::withMessages(['pin' => 'PIN tanda tangan belum dibuat. Buat dulu di menu Tanda Tangan Digital.']);
        if ($p->pin_kunci_sampai && $p->pin_kunci_sampai->isFuture()) {
            throw ValidationException::withMessages(['pin' => 'PIN terkunci karena salah berulang kali. Coba lagi pukul ' . $p->pin_kunci_sampai->timezone(config('app.timezone'))->format('H.i') . ', atau minta admin mereset PIN.']);
        }
        if (!$pin || !Hash::check($pin, $p->pin_hash)) {
            $gagal = $p->pin_gagal + 1;
            if ($gagal >= self::MAKS_GAGAL) {
                $p->fill(['pin_gagal' => 0, 'pin_kunci_sampai' => now()->addMinutes(self::MENIT_KUNCI)])->save();
                AuditTrail::catat(['aksi' => 'TTE_PIN_TERKUNCI', 'kategori' => 'AUTH', 'modul' => 'Tanda Tangan Digital',
                    'deskripsi' => 'PIN tanda tangan terkunci ' . self::MENIT_KUNCI . ' menit setelah ' . self::MAKS_GAGAL . ' kali salah', 'user' => $u]);
                throw ValidationException::withMessages(['pin' => 'PIN salah ' . self::MAKS_GAGAL . ' kali. PIN dikunci ' . self::MENIT_KUNCI . ' menit.']);
            }
            $p->fill(['pin_gagal' => $gagal])->save();
            throw ValidationException::withMessages(['pin' => 'PIN salah. Sisa ' . (self::MAKS_GAGAL - $gagal) . ' kali percobaan sebelum dikunci.']);
        }
        if ($p->pin_gagal || $p->pin_kunci_sampai) $p->fill(['pin_gagal' => 0, 'pin_kunci_sampai' => null])->save();
        return $p;
    }

    public static function resetPin(User $target): void
    {
        $p = TteProfil::find($target->id);
        if ($p) $p->fill(['pin_hash' => null, 'pin_gagal' => 0, 'pin_kunci_sampai' => null, 'pin_diatur_pada' => null])->save();
    }

    /**
     * Tandatangani dokumen secara elektronik (dipakai alur pengesahan): PIN diperiksa, identitas dibekukan, stempel sekolah
     * hanya untuk kepala sekolah. Mengembalikan catatan pengesahan beserta kode verifikasinya.
     */
    public static function tandatangani(User $u, ?string $pin, string $jenis, string $idDokumen, string $judul, string $sidik, array $opsi = []): TtePengesahan
    {
        if (!self::bolehMenandatangani($u)) throw ValidationException::withMessages(['pin' => 'Akun ini tidak punya tanda tangan digital.']);
        $p = self::periksaPin($u, $pin);
        if ($p->bentuk === 'GORESAN' && !$p->goresan_url) {
            throw ValidationException::withMessages(['pin' => 'Goresan tanda tangan belum dibuat. Buat di menu Tanda Tangan Digital, atau pilih bentuk Blok TTE.']);
        }
        $id = self::identitas($u);
        return DB::transaction(function () use ($u, $p, $id, $jenis, $idDokumen, $judul, $sidik, $opsi) {
            $t = TtePengesahan::create([
                'kode' => self::kodeBaru(), 'id_user' => $u->id,
                'nama' => $id['nama'], 'jabatan' => $opsi['jabatan'] ?? $id['jabatan'], 'nip' => $id['nip'],
                'bentuk' => $p->bentuk, 'stempel' => $u->isKepsek() && ($opsi['stempel'] ?? true),
                'jenis' => $jenis, 'id_dokumen' => $idDokumen, 'judul' => mb_substr($judul, 0, 250), 'sidik' => $sidik,
                'meta' => $opsi['meta'] ?? null,
            ]);
            AuditTrail::catat(['aksi' => 'TTE_TANDATANGANI', 'kategori' => 'UBAH', 'modul' => 'Tanda Tangan Digital',
                'deskripsi' => "Menandatangani secara elektronik: {$t->judul} (kode {$t->kode})", 'meta' => ['jenis' => $jenis, 'id_dokumen' => $idDokumen, 'kode' => $t->kode]]);
            return $t;
        });
    }

    public static function cabut(TtePengesahan $t, string $alasan): TtePengesahan
    {
        if (!$t->dicabut_pada) $t->fill(['dicabut_pada' => now(), 'alasan_cabut' => mb_substr($alasan, 0, 300)])->save();
        return $t;
    }

    public static function kodeBaru(): string
    {
        do {
            $k = '';
            for ($i = 0; $i < 10; $i++) $k .= self::HURUF_KODE[random_int(0, strlen(self::HURUF_KODE) - 1)];
        } while (TtePengesahan::where('kode', $k)->exists());
        return $k;
    }

    /** Ringkasan status satu akun untuk layar (tanpa hash PIN). */
    public static function status(User $u): array
    {
        $p = self::profil($u);
        return [
            'bentuk' => $p->bentuk ?: 'GORESAN',
            'goresan_url' => $p->goresan_url,
            'pin_diatur' => (bool) $p->pin_hash,
            'pin_diatur_pada' => $p->pin_diatur_pada?->toIso8601String(),
            'pin_terkunci_sampai' => $p->pin_kunci_sampai?->isFuture() ? $p->pin_kunci_sampai->toIso8601String() : null,
            'identitas' => self::identitas($u),
            'stempel' => $u->isKepsek(),
        ];
    }
}
