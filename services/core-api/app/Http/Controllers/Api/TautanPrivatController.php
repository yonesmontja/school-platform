<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\TautanPrivat;
use Illuminate\Support\Facades\Storage;

/** Sajikan berkas privat (rekaman, lembar, lampiran, jurnal) lewat tautan bertanda tangan. Lihat App\Support\TautanPrivat. */
class TautanPrivatController extends Controller
{
    /** Jenis yang boleh tampil langsung di peramban; selain ini diunduh. */
    private const TAMPIL = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf',
        'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav', 'video/webm', 'video/mp4', 'video/quicktime', 'video/3gpp'];

    public function tampil(string $path)
    {
        abort_unless(TautanPrivat::sah($path), 404, 'Berkas tidak ditemukan.');
        $disk = Storage::disk('local');
        // Peralihan: berkas lama yang belum dipindahkan (artisan berkas:privatkan) masih di disk publik
        if (!$disk->exists($path)) $disk = Storage::disk('public');
        abort_unless($disk->exists($path), 404, 'Berkas tidak ditemukan.');
        $full = $disk->path($path);
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($full) ?: 'application/octet-stream';
        // Rekaman webm berisi audio saja terbaca video/webm: tetap aman ditampilkan
        $inline = in_array($mime, self::TAMPIL, true);
        return response()->file($full, [
            'Content-Type' => $inline ? $mime : 'application/octet-stream',
            'Content-Disposition' => ($inline ? 'inline' : 'attachment') . '; filename="' . basename($path) . '"',
            'Cache-Control' => 'private, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox",
            'Cross-Origin-Resource-Policy' => 'same-origin',
        ]);
    }
}
