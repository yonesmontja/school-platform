<?php

namespace App\Services;

use App\Models\AdmPengaturan;
use App\Models\Student;
use Illuminate\Support\Facades\Http;

/**
 * Impor berkas Google Drive ke Pustaka Dokumen.
 *
 * Browser memakai Google Picker dengan izin drive.file: aplikasi hanya bisa membuka berkas yang dipilih penggunanya.
 * Token akses Google (berlaku ±1 jam) dikirim browser per permintaan dan TIDAK disimpan di server.
 * Teks yang tersimpan sudah disamarkan: nama lengkap siswa terdaftar diganti Siswa-NN sebelum dipakai AI.
 */
class ImporDriveService
{
    private const API = 'https://www.googleapis.com/drive/v3/files/';
    private const MAKS_UNDUH = 15 * 1024 * 1024;

    /** Google Docs/Slides diekspor ke teks; Sheets ke xlsx agar semua lembar terbaca. */
    private const EKSPOR = [
        'application/vnd.google-apps.document' => ['text/plain', 'txt'],
        'application/vnd.google-apps.presentation' => ['text/plain', 'txt'],
        'application/vnd.google-apps.spreadsheet' => ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx'],
    ];
    private const BINER = [
        'application/pdf' => 'pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'xlsx',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation' => 'pptx',
        'text/plain' => 'txt',
        'text/markdown' => 'md',
        'text/csv' => 'csv',
    ];

    public function __construct(private PustakaDokumenService $pustaka) {}

    /** Nilai Google untuk Picker di browser; aktif bila ketiganya terisi. */
    public static function konfig(): array
    {
        $simpan = (array) AdmPengaturan::ambil('google_drive', []);
        $k = [];
        foreach (['client_id', 'api_key', 'app_id'] as $n) {
            $k[$n] = trim((string) (($simpan[$n] ?? '') ?: config("services.google_drive.{$n}")));
        }
        return $k + ['aktif' => $k['client_id'] !== '' && $k['api_key'] !== '' && $k['app_id'] !== ''];
    }

    /** Jenis berkas Drive yang bisa dibaca (untuk saringan Picker). */
    public static function mimeDidukung(): array
    {
        return array_merge(array_keys(self::EKSPOR), array_keys(self::BINER));
    }

    /**
     * Keterangan berkas di Drive.
     * @return array{id: string, name: string, mimeType: string, modifiedTime: ?string, size: ?int, webViewLink: ?string}
     * @throws \RuntimeException pesan siap tampil
     */
    public function meta(string $token, string $id): array
    {
        $r = $this->http($token)->get(self::API . rawurlencode($id), [
            'fields' => 'id,name,mimeType,modifiedTime,size,webViewLink,trashed', 'supportsAllDrives' => 'true',
        ]);
        $this->periksa($r);
        $m = $r->json();
        if (!empty($m['trashed'])) throw new \RuntimeException('Berkas ini sudah dibuang ke sampah Drive.');
        return [
            'id' => (string) $m['id'], 'name' => (string) ($m['name'] ?? 'Tanpa judul'), 'mimeType' => (string) ($m['mimeType'] ?? ''),
            'modifiedTime' => $m['modifiedTime'] ?? null, 'size' => isset($m['size']) ? (int) $m['size'] : null, 'webViewLink' => $m['webViewLink'] ?? null,
        ];
    }

    /**
     * Teks berkas Drive (belum disamarkan).
     * @throws \RuntimeException
     */
    public function teks(string $token, array $meta): ?string
    {
        $mime = $meta['mimeType'];
        if (isset(self::EKSPOR[$mime])) {
            [$tujuan, $ext] = self::EKSPOR[$mime];
            $r = $this->http($token)->get(self::API . rawurlencode($meta['id']) . '/export', ['mimeType' => $tujuan]);
        } elseif (isset(self::BINER[$mime])) {
            $ext = self::BINER[$mime];
            if (($meta['size'] ?? 0) > self::MAKS_UNDUH) throw new \RuntimeException('Berkas lebih dari 15 MB; unduh lalu unggah sebagai berkas.');
            $r = $this->http($token)->get(self::API . rawurlencode($meta['id']), ['alt' => 'media', 'supportsAllDrives' => 'true']);
        } else {
            throw new \RuntimeException('Jenis berkas ini belum bisa dibaca (yang didukung: Google Docs/Sheets/Slides, PDF, Word, Excel, PowerPoint, teks).');
        }
        $this->periksa($r);
        $isi = $r->body();
        if (strlen($isi) > self::MAKS_UNDUH) throw new \RuntimeException('Isi berkas lebih dari 15 MB.');
        if ($ext === 'txt' && isset(self::EKSPOR[$mime])) return $isi;

        $tmp = tempnam(sys_get_temp_dir(), 'drv') . ".{$ext}";
        file_put_contents($tmp, $isi);
        try {
            return $this->pustaka->teksBerkas($tmp, $ext);
        } finally {
            @unlink($tmp);
        }
    }

    /** Nama lengkap siswa terdaftar → Siswa-NN (yang terpanjang dulu agar nama bertumpuk tidak terpotong). */
    public static function samarkan(string $teks): string
    {
        $alias = [];
        $nama = Student::query()->pluck('nama_siswa')->map(fn($n) => trim((string) $n))
            // nama satu kata hanya bila ≥ 6 huruf, agar kata biasa (mis. "Kasih") tidak ikut tertukar
            ->filter(fn($n) => str_contains($n, ' ') ? mb_strlen($n) >= 5 : mb_strlen($n) >= 6)->unique()->sortByDesc(fn($n) => mb_strlen($n));
        foreach ($nama as $n) {
            $pola = '/(?<![\p{L}\p{N}])' . preg_replace('/\s+/', '\s+', preg_quote($n, '/')) . '(?![\p{L}\p{N}])/iu';
            $teks = preg_replace_callback($pola, function () use ($n, &$alias) {
                return $alias[mb_strtolower($n)] ??= sprintf('Siswa-%02d', count($alias) + 1);
            }, $teks);
        }
        return $teks;
    }

    private function http(string $token)
    {
        return Http::withToken($token)->timeout(60)->acceptJson();
    }

    private function periksa($r): void
    {
        if ($r->successful()) return;
        throw new \RuntimeException(match ($r->status()) {
            401 => 'Izin Google sudah kedaluwarsa. Hubungkan Google Drive lagi.',
            403 => 'Google menolak akses ke berkas ini (berkas dipilih akun lain, atau batas ekspor Google terlampaui).',
            404 => 'Berkas tidak ditemukan atau belum dipilih lewat aplikasi ini oleh akun Google Anda.',
            default => "Google Drive menjawab HTTP {$r->status()}.",
        });
    }
}
