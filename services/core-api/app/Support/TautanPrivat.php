<?php

namespace App\Support;

use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;

/**
 * Berkas unggahan berisi data siswa (rekaman suara ujian, foto lembar jawaban, lampiran catatan, lampiran jurnal)
 * disimpan di disk privat 'local' (storage/app/private), bukan di /storage publik.
 *
 * Database tetap menyimpan bentuk kanonik "/storage/<folder>/…" seperti sebelumnya. Middleware TautanBerkasPrivat
 * menukarnya dengan tautan bertanda tangan (/api/berkas-privat/…?expires=…&signature=…, berlaku sampai lusa) pada
 * setiap respons JSON, dan mengembalikannya ke bentuk kanonik pada setiap permintaan yang masuk, sehingga tautan
 * bertanda tangan tidak pernah tersimpan.
 */
class TautanPrivat
{
    public const FOLDER = ['rekaman', 'lampiran', 'jurnal', 'lembar'];

    private const KANONIK = '#/storage/((?:rekaman|lampiran|jurnal|lembar)/[\w./-]+)#';
    private const BERTANDA = '#/api/berkas-privat/((?:rekaman|lampiran|jurnal|lembar)/[\w./-]+)\?expires=\d+(?:&|&amp;)signature=[0-9a-f]{64}#';

    /** Path relatif disk (mis. "rekaman/x.webm") atau url "/storage/…" termasuk folder privat? */
    public static function privat(string $path): bool
    {
        $path = self::path($path);
        return in_array(explode('/', $path, 2)[0], self::FOLDER, true);
    }

    /** Path disk dari url kanonik "/storage/…" (atau path itu sendiri). */
    public static function path(string $url): string
    {
        return str_starts_with($url, '/storage/') ? substr($url, 9) : ltrim($url, '/');
    }

    /** Simpan isi berkas di disk privat. */
    public static function simpan(string $path, string $isi): void
    {
        Storage::disk('local')->put(self::path($path), $isi);
    }

    /** Isi berkas (disk privat; berkas lama yang belum dipindahkan masih dicari di disk publik). Null bila tidak ada. */
    public static function baca(string $url): ?string
    {
        $path = self::path($url);
        if (!self::sah($path)) return null;
        foreach (['local', 'public'] as $d) {
            if (Storage::disk($d)->exists($path)) return Storage::disk($d)->get($path);
        }
        return null;
    }

    /** Hapus berkas dari disk privat (dan sisa salinan lama di disk publik). */
    public static function hapus(?string $url): void
    {
        if (!$url) return;
        $path = self::path($url);
        if (!self::sah($path)) return;
        Storage::disk('local')->delete($path);
        Storage::disk('public')->delete($path);
    }

    /** Path aman untuk disajikan: folder privat, tanpa "..", hanya karakter yang dipakai pembuat nama berkas. */
    public static function sah(string $path): bool
    {
        return self::privat($path) && !str_contains($path, '..') && preg_match('#^[\w./-]+$#', $path) === 1;
    }

    public static function tautan(string $path): string
    {
        return URL::temporarySignedRoute('berkas.privat', now()->startOfDay()->addDays(2), ['path' => $path], absolute: false);
    }

    /** Ganti semua url kanonik di teks (termasuk di dalam HTML) dengan tautan bertanda tangan. */
    public static function tandai(string $teks): string
    {
        if (!str_contains($teks, '/storage/')) return $teks;
        return preg_replace_callback(self::KANONIK, fn($m) => str_contains($m[1], '..') ? $m[0] : self::tautan($m[1]), $teks);
    }

    /** Kebalikan tandai(): tautan bertanda tangan → url kanonik. */
    public static function normalkan(string $teks): string
    {
        if (!str_contains($teks, '/api/berkas-privat/')) return $teks;
        return preg_replace(self::BERTANDA, '/storage/$1', $teks);
    }

    /** Terapkan fungsi ke setiap string dalam data bersarang. */
    public static function jelajahi(mixed $data, callable $f): mixed
    {
        if (is_string($data)) return $f($data);
        if (is_array($data)) {
            foreach ($data as $k => $v) $data[$k] = self::jelajahi($v, $f);
        } elseif ($data instanceof \stdClass) {
            foreach (get_object_vars($data) as $k => $v) $data->{$k} = self::jelajahi($v, $f);
        }
        return $data;
    }
}
