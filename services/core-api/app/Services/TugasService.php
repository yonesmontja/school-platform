<?php

namespace App\Services;

use App\Models\Tugas;
use App\Models\TugasKiriman;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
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
}
