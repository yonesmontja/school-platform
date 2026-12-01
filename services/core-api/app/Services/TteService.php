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
            || TtePengesahan::where('goresan_url', $url)->exists() // goresan pada dokumen yang sudah ditandatangani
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
     * Akun ini wajib memakai PIN saat menandatangani: punya tanda tangan digital dan sudah membuat PIN. Akun yang belum
     * membuat PIN mengesahkan tanpa kode tanda tangan elektronik dan stempel.
     */
    public static function siap(User $u): bool
    {
        return self::bolehMenandatangani($u) && TteProfil::whereKey($u->id)->whereNotNull('pin_hash')->exists();
    }

    /** Status PIN tanpa melihat isi permintaan (untuk layar: apakah akun ini akan dimintai PIN). */
    public static function punyaPin(User $u): bool
    {
        return self::bolehMenandatangani($u) && TteProfil::whereKey($u->id)->whereNotNull('pin_hash')->exists();
    }

    /** Periksa PIN sebelum dokumen diubah. PIN kosong hanya meminta PIN (tidak dihitung sebagai salah). */
    public static function verifikasiPin(User $u, ?string $pin): TteProfil
    {
        if (!self::bolehMenandatangani($u)) throw ValidationException::withMessages(['pin' => 'Akun ini tidak punya tanda tangan digital.']);
        if ($pin === null || $pin === '') throw ValidationException::withMessages(['pin' => 'Masukkan PIN tanda tangan Anda.']);
        $p = self::periksaPin($u, $pin);
        if ($p->bentuk === 'GORESAN' && !$p->goresan_url) {
            throw ValidationException::withMessages(['pin' => 'Goresan tanda tangan belum dibuat. Buat di menu Tanda Tangan Digital, atau pilih bentuk Blok TTE.']);
        }
        return $p;
    }

    /** Catat penandatanganan setelah PIN diperiksa: identitas & goresan dibekukan, stempel hanya untuk kepala sekolah. */
    public static function catat(User $u, TteProfil $p, string $jenis, string $idDokumen, string $judul, string $sidik, array $opsi = []): TtePengesahan
    {
        $id = self::identitas($u);
        $t = TtePengesahan::create([
            'kode' => self::kodeBaru(), 'id_user' => $u->id,
            'nama' => $opsi['nama'] ?? $id['nama'], 'jabatan' => $opsi['jabatan'] ?? $id['jabatan'], 'nip' => $id['nip'],
            'bentuk' => $p->bentuk, 'goresan_url' => $p->bentuk === 'GORESAN' ? $p->goresan_url : null,
            // Cap dibekukan saat menandatangani: sakelar & sumber cap saat ini (gambar unggahan ikut dirujuk)
            ...self::capSaatIni($u, $opsi['stempel'] ?? true),
            'jenis' => $jenis, 'id_dokumen' => $idDokumen, 'judul' => mb_substr($judul, 0, 250), 'sidik' => $sidik,
            'meta' => $opsi['meta'] ?? null,
        ]);
        AuditTrail::catat(['aksi' => 'TTE_TANDATANGANI', 'kategori' => 'UBAH', 'modul' => 'Tanda Tangan Digital',
            'deskripsi' => "Menandatangani secara elektronik: {$t->judul} (kode {$t->kode})", 'meta' => ['jenis' => $jenis, 'id_dokumen' => $idDokumen, 'kode' => $t->kode]]);
        return $t;
    }

    /** Cap untuk pengesahan baru: hanya kepala sekolah, bila sakelar cap menyala; gambar unggahan bila sumbernya UNGGAH. */
    public static function capSaatIni(User $u, bool $diminta = true): array
    {
        $s = SchoolSetting::first();
        $pakai = $u->isKepsek() && $diminta && ($s?->stempel_aktif ?? true);
        $url = $pakai && $s?->stempel_sumber === 'UNGGAH' ? $s->stempel_url : null;
        return ['stempel' => $pakai && ($s?->stempel_sumber !== 'UNGGAH' || (bool) $url), 'stempel_url' => $url];
    }

    /** Simpan gambar cap unggahan (PNG berlatar transparan dari peramban); cap lama dihapus bila tak lagi dirujuk. */
    public static function simpanGambarStempel(?string $dataUrl, bool $hapus = false): void
    {
        $s = SchoolSetting::firstOrFail();
        $lama = $s->stempel_url;
        if ($dataUrl) $s->forceFill(['stempel_url' => BerkasTtd::simpan($dataUrl, 'stempel', 'gambar')])->save();
        elseif ($hapus) $s->forceFill(['stempel_url' => null, 'stempel_sumber' => 'OTOMATIS'])->save();
        else return;
        if ($lama && $lama !== $s->stempel_url && !TtePengesahan::where('stempel_url', $lama)->exists()) BerkasTtd::hapus($lama);
    }

    /** Periksa PIN lalu catat penandatanganan (satu langkah, untuk dokumen yang tidak perlu menulis data lain dulu). */
    public static function tandatangani(User $u, ?string $pin, string $jenis, string $idDokumen, string $judul, string $sidik, array $opsi = []): TtePengesahan
    {
        $p = self::verifikasiPin($u, $pin);
        return DB::transaction(fn() => self::catat($u, $p, $jenis, $idDokumen, $judul, $sidik, $opsi));
    }

    /** Ringkasan tanda tangan untuk tampilan dokumen: id => {kode, nama, jabatan, nip, bentuk, goresan_url, stempel, waktu, dicabut}. */
    public static function ringkas(iterable $ids): array
    {
        $ids = collect($ids)->filter()->unique()->values();
        if ($ids->isEmpty()) return [];
        return TtePengesahan::whereIn('id', $ids)->get()->mapWithKeys(fn($t) => [$t->id => [
            'kode' => $t->kode, 'nama' => $t->nama, 'jabatan' => $t->jabatan, 'nip' => $t->nip, 'bentuk' => $t->bentuk,
            'goresan_url' => $t->goresan_url, 'stempel' => $t->stempel,
            'stempel_url' => $t->stempel_url, 'stempel_unggah' => (bool) $t->stempel_url, 'waktu' => $t->created_at->toIso8601String(), 'dicabut' => (bool) $t->dicabut_pada,
        ]])->all();
    }

    /**
     * Lampirkan tanda tangan elektronik wali kelas & kepala sekolah ke rapor resmi (tte_wali, tte_kepsek).
     * Akun portal dan halaman publik tidak menerima alamat berkas goresan.
     */
    public static function lampirkanRapor($rapor, bool $tanpaGoresan = false)
    {
        $tte = self::ringkas(collect($rapor)->pluck('id_tte_wali')->merge(collect($rapor)->pluck('id_tte_kepsek')));
        $saring = fn($id) => $id && isset($tte[$id]) ? ($tanpaGoresan ? self::tanpaBerkas($tte[$id]) : $tte[$id]) : null;
        foreach ($rapor as $r) {
            $r->setAttribute('tte_wali', $saring($r->id_tte_wali));
            $r->setAttribute('tte_kepsek', $saring($r->id_tte_kepsek));
        }
        return $rapor;
    }

    /** Untuk akun portal & halaman publik: tanpa alamat berkas goresan dan gambar cap unggahan (keduanya privat). */
    public static function tanpaBerkas(array $t): array
    {
        return array_diff_key($t, ['goresan_url' => 1, 'stempel_url' => 1]);
    }

    /** Cabut beberapa tanda tangan sekaligus (mis. pengesahan dibatalkan). */
    public static function cabutBanyak(iterable $ids, string $alasan): void
    {
        $ids = collect($ids)->filter()->unique();
        if ($ids->isNotEmpty()) TtePengesahan::whereIn('id', $ids)->whereNull('dicabut_pada')->update(['dicabut_pada' => now(), 'alasan_cabut' => mb_substr($alasan, 0, 300)]);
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
            'stempel' => self::capSaatIni($u)['stempel'],
        ];
    }
}
