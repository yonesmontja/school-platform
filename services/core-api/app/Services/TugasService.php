<?php

namespace App\Services;

use App\Models\Tugas;
use App\Models\TugasKiriman;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** Aturan akses, status, dan berkas Tugas/PR online. */
class TugasService
{
    public const MIME = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'application/pdf' => 'pdf'];
    public const MAKS_BERKAS = 5;
    public const MAKS_UKURAN = 10 * 1024 * 1024;

    /** Guru pengampu mapel di rombel itu, wali kelasnya, kepala sekolah, dan admin (peninjau ikut melihat). */
    public static function bolehKelola(User $u, string $idKelas, string $idMapel): bool
    {
        if ($u->isPortal()) return false;
        return $u->isPengelola() || $u->bolehNilaiMapel($idMapel, $idKelas) || ($u->isGuru() && in_array($idKelas, $u->kelasBinaan(), true));
    }

    /** Status satu siswa: BELUM | TERKUMPUL | DIKEMBALIKAN | DINILAI. */
    public static function status(?TugasKiriman $k): string
    {
        return $k?->status ?? 'BELUM';
    }

    /** Tenggat dari "Y-m-d H:i" waktu sekolah. */
    public static function tenggatDari(string $teks): Carbon
    {
        return Carbon::createFromFormat('Y-m-d H:i', $teks, config('app.zona_sekolah'))->utc();
    }

    /** Tugas + atribut tampilan (tenggat dalam waktu sekolah, lampiran bertanda tangan). */
    public static function ringkas(Tugas $t): array
    {
        $zona = config('app.zona_sekolah');
        return $t->toArray() + [
            'tenggat_lokal' => $t->tenggat?->copy()->setTimezone($zona)->format('Y-m-d H:i'),
            'lewat_tenggat' => $t->lewatTenggat(),
            'lampiran' => $t->daftarLampiran(),
        ];
    }

    /** Simpan berkas unggahan ke disk privat; galat 422 bila jenis/ukuran tidak sesuai. */
    public static function simpanBerkas(UploadedFile $f, string $folder): array
    {
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($f->getRealPath());
        abort_unless(isset(self::MIME[$mime]), 422, 'Hanya foto (JPG, PNG, WEBP) atau PDF yang bisa diunggah.');
        abort_if($f->getSize() > self::MAKS_UKURAN, 422, 'Ukuran berkas maksimal 10 MB.');
        if ($mime !== 'application/pdf') abort_unless(@getimagesize($f->getRealPath()), 422, 'Berkas bukan gambar yang valid.');
        $path = "{$folder}/" . Str::random(32) . '.' . self::MIME[$mime];
        Storage::disk('local')->put($path, file_get_contents($f->getRealPath()));
        $nama = mb_substr(pathinfo($f->getClientOriginalName() ?: 'berkas', PATHINFO_FILENAME), 0, 80) ?: 'berkas';
        return ['path' => $path, 'nama' => $nama . '.' . self::MIME[$mime], 'mime' => $mime, 'ukuran' => $f->getSize()];
    }

    public static function hapusBerkas(array $daftar): void
    {
        foreach ($daftar as $b) if (!empty($b['path'])) Storage::disk('local')->delete($b['path']);
    }

    /**
     * Tugas yang menjadi urusan guru ini (dibuat olehnya atau tercatat sebagai gurunya) dan perlu perhatian hari ini:
     * bertenggat hari ini/besok (belum ditutup) atau masih ada kiriman yang menunggu diperiksa.
     */
    public static function perhatianGuru(User $u, ?Carbon $sekarang = null): Collection
    {
        if ($u->isPortal() || (!$u->id_guru && !$u->id)) return collect();
        $zona = config('app.zona_sekolah');
        $sekarang = ($sekarang ?? now())->copy()->setTimezone($zona);
        $mulai = $sekarang->copy()->startOfDay()->utc();
        $akhirBesok = $sekarang->copy()->addDay()->endOfDay()->utc();
        $daftar = Tugas::where(fn($q) => $q->where('dibuat_oleh', $u->id)->when($u->id_guru, fn($w) => $w->orWhere('id_guru', $u->id_guru)))
            ->withCount(['kiriman as terkumpul' => fn($q) => $q->where('status', '!=', 'DIKEMBALIKAN'),
                'kiriman as perlu_periksa' => fn($q) => $q->where('status', 'TERKUMPUL')])
            ->where(fn($q) => $q->where(fn($w) => $w->where('ditutup', false)->whereBetween('tenggat', [$mulai, $akhirBesok]))
                ->orWhereHas('kiriman', fn($k) => $k->where('status', 'TERKUMPUL')))
            ->orderBy('tenggat')->limit(30)->get();
        if ($daftar->isEmpty()) return collect();
        $kelas = \App\Models\Classes::whereIn('id_kelas', $daftar->pluck('id_kelas'))->pluck('nama_kelas', 'id_kelas');
        $mapel = \App\Models\Subject::whereIn('id_mapel', $daftar->pluck('id_mapel'))->pluck('nama_mapel', 'id_mapel');
        $jumlah = [];
        return $daftar->map(function ($t) use ($kelas, $mapel, $sekarang, $zona, &$jumlah) {
            $jumlah["{$t->id_kelas}|{$t->id_periode}"] ??= RiwayatRombel::anggota($t->id_kelas, $t->id_periode)->count();
            return [
                'id' => $t->id, 'judul' => $t->judul, 'id_kelas' => $t->id_kelas, 'nama_kelas' => $kelas[$t->id_kelas] ?? $t->id_kelas,
                'nama_mapel' => $mapel[$t->id_mapel] ?? $t->id_mapel, 'cara' => $t->cara,
                'tenggat_lokal' => $t->tenggat->copy()->setTimezone($zona)->format('Y-m-d H:i'),
                'tenggat_teks' => self::teksTenggat($t->tenggat, $sekarang),
                'terkumpul' => (int) $t->terkumpul, 'perlu_periksa' => (int) $t->perlu_periksa, 'jumlah_siswa' => $jumlah["{$t->id_kelas}|{$t->id_periode}"],
            ];
        })->values();
    }

    /** "hari ini 07.00", "besok 07.00", "lewat (Senin, 2 Maret 07.00)", atau "Senin, 2 Maret 07.00". */
    public static function teksTenggat(Carbon $tenggat, Carbon $sekarang): string
    {
        $t = $tenggat->copy()->setTimezone($sekarang->getTimezone())->locale('id');
        $jam = $t->format('H.i');
        if ($t->isSameDay($sekarang)) return ($t->lt($sekarang) ? 'lewat, hari ini ' : 'hari ini ') . $jam;
        if ($t->isSameDay($sekarang->copy()->addDay())) return "besok {$jam}";
        $teks = $t->translatedFormat('l, j F') . " {$jam}";
        return $t->lt($sekarang) ? "lewat ({$teks})" : $teks;
    }

    /**
     * Pengingat portal untuk satu akun siswa/orang tua: tugas yang belum dikumpulkan atau dikembalikan dengan tenggat
     * dalam 2 hari (atau dikembalikan kapan pun selama belum ditutup), dan tugas yang baru dinilai (7 hari).
     * @return array{belum: Collection, dinilai: Collection}
     */
    public static function pengingatPortal(array $idSiswa, ?string $idPeriode, Carbon $sekarang): array
    {
        $kosong = ['belum' => collect(), 'dinilai' => collect()];
        if (!$idSiswa || !$idPeriode) return $kosong;
        $kelasSiswa = collect($idSiswa)->mapWithKeys(fn($s) => [$s => RiwayatRombel::kelasSiswa($s, $idPeriode)])->filter();
        if ($kelasSiswa->isEmpty()) return $kosong;
        $tugas = Tugas::where('id_periode', $idPeriode)->whereIn('id_kelas', $kelasSiswa->unique()->values())->where('ditutup', false)
            ->where('tenggat', '>=', $sekarang->copy()->subDays(14)->utc())->get();
        $kiriman = TugasKiriman::whereIn('id_tugas', $tugas->pluck('id'))->whereIn('id_siswa', $kelasSiswa->keys())->get()
            ->keyBy(fn($k) => "{$k->id_tugas}|{$k->id_siswa}");
        $batas = $sekarang->copy()->addDays(2)->endOfDay();
        $belum = collect();
        foreach ($kelasSiswa as $s => $kelas) {
            foreach ($tugas->where('id_kelas', $kelas) as $t) {
                $k = $kiriman->get("{$t->id}|{$s}");
                $status = self::status($k);
                if ($status === 'DIKEMBALIKAN' || ($status === 'BELUM' && $t->cara !== 'KELAS' && $t->tenggat->gte($sekarang) && $t->tenggat->lte($batas))) {
                    $belum->push(['tugas' => $t, 'id_siswa' => $s, 'status' => $status, 'komentar' => $k?->komentar]);
                }
            }
        }
        $dinilai = TugasKiriman::with('tugas:id,judul,id_mapel')->whereIn('id_siswa', array_values($idSiswa))->where('status', 'DINILAI')
            ->where('dinilai_pada', '>=', $sekarang->copy()->subDays(7)->utc())->orderBy('dinilai_pada')->get();
        return ['belum' => $belum, 'dinilai' => $dinilai];
    }
}
