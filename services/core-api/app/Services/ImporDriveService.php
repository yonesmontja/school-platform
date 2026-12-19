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

    /**
     * Nama siswa → Siswa-NN, berlapis karena nama di dokumen sering tidak persis sama dengan data siswa:
     * 1) nama lengkap terdaftar (terpanjang dulu), 2) seluruh isi kolom tabel berjudul "Nama"/"Nama Siswa"/…
     * (juga baris isian "Nama | : …"), 3) potongan nama siswa yang ditulis berhuruf kapital, lalu
     * 4) kata berhuruf kapital yang menempel pada nama tersamar ikut digabung (nama tengah/marga yang tidak terdaftar).
     */
    public static function samarkan(string $teks): string
    {
        $alias = [];
        $sebut = function (string $kunci) use (&$alias) {
            $k = mb_strtolower(preg_replace('/\s+/u', ' ', trim($kunci)));
            return $alias[$k] ??= sprintf('Siswa-%02d', count($alias) + 1);
        };
        $semua = Student::query()->pluck('nama_siswa')
            ->map(fn($n) => trim(preg_replace('/\s+/u', ' ', (string) $n)))->filter()->unique();

        // 1. Nama lengkap; nama satu kata hanya bila ≥ 6 huruf, agar kata biasa (mis. "Kasih") tidak ikut tertukar.
        $lengkap = $semua->filter(fn($n) => str_contains($n, ' ') ? mb_strlen($n) >= 5 : mb_strlen($n) >= 6)
            ->sortByDesc(fn($n) => mb_strlen($n));
        foreach ($lengkap as $n) {
            $pola = '/(?<![\p{L}\p{N}])' . preg_replace('/\s+/', '\s+', preg_quote($n, '/')) . '(?![\p{L}\p{N}])/iu';
            $teks = preg_replace_callback($pola, fn() => $sebut($n), $teks);
        }

        // 2. Tabel hasil baca Excel/Sheets (sel dipisah " | "): kolom berjudul nama siswa disamarkan seluruhnya.
        $judulNama = '/^nama(\s+lengkap)?(\s+(siswa|murid|anak|peserta(\s+didik)?))?(\s+lengkap)?$/iu';
        $isiNama = fn(string $s) => ($s = trim(ltrim(trim($s), ':'))) !== '' && preg_match('/\p{L}/u', $s)
            && !preg_match('/^Siswa-\d+$/', $s) ? $s : null;
        $baris = explode("\n", $teks);
        $kolom = null;
        foreach ($baris as $i => $b) {
            if (str_starts_with($b, '## ') || trim($b) === '') { $kolom = null; continue; }
            $sel = explode(' | ', $b);
            $judul = array_keys(array_filter($sel, fn($s) => preg_match($judulNama, trim($s))));
            if ($judul) {
                $k = $judul[0];
                if (str_starts_with(trim($sel[$k + 1] ?? ''), ':')) {
                    // baris isian "Nama Siswa | : Budi" → hanya nilainya, bukan kolom
                    foreach (array_slice(array_keys($sel), $k + 1) as $j) {
                        if ($s = $isiNama($sel[$j])) $sel[$j] = ': ' . $sebut($s);
                    }
                    $baris[$i] = implode(' | ', $sel);
                } else {
                    $kolom = $judul;
                }
                continue;
            }
            if ($kolom === null) continue;
            foreach ($kolom as $k) {
                if (isset($sel[$k]) && ($s = $isiNama($sel[$k]))) $sel[$k] = $sebut($s);
            }
            $baris[$i] = implode(' | ', $sel);
        }
        $teks = implode("\n", $baris);

        // 3. Potongan nama (≥ 4 huruf) yang ditulis berhuruf kapital, mis. nama panggilan atau ejaan lain.
        $kata = $semua->flatMap(fn($n) => preg_split('/\s+/u', $n))->map(fn($w) => trim($w, ".,'’()"))
            ->filter(fn($w) => mb_strlen($w) >= 4 && preg_match('/^\p{L}+$/u', $w))
            ->map(fn($w) => mb_strtolower($w))->unique()->sortByDesc(fn($w) => mb_strlen($w));
        foreach ($kata as $w) {
            $bentuk = array_unique([mb_convert_case($w, MB_CASE_TITLE), mb_strtoupper($w)]);
            $pola = '/(?<![\p{L}\p{N}-])(?:' . implode('|', array_map(fn($x) => preg_quote($x, '/'), $bentuk)) . ')(?![\p{L}\p{N}])/u';
            $teks = preg_replace_callback($pola, fn() => $sebut("kata:{$w}"), $teks);
        }

        // 4. Kata berhuruf kapital yang menempel pada nama tersamar (sebelum/sesudah, maks. 2/3 kata) ikut tersamar.
        $kap = "\p{Lu}[\p{L}'’]+";
        $teks = preg_replace_callback(
            "/(?:{$kap}[ \t]+){0,2}(Siswa-\d+)(?:[ \t]+(?:Siswa-\d+|{$kap})){0,3}/u",
            fn($m) => $m[1],
            $teks
        );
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
