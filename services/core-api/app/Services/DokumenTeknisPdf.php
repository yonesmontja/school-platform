<?php

namespace App\Services;

use App\Models\SchoolSetting;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

/**
 * PDF resmi Dokumen Teknis, dicetak Chrome headless di layanan video-render (POST /pdf).
 *
 * Susunan: sampul (tanpa nomor), lembar informasi dokumen, abstrak, daftar isi, dan daftar gambar bernomor romawi;
 * bab dan lampiran bernomor arab, tiap bab di halaman baru, kepala halaman berjalan, gambar tidak terpotong.
 * Nomor halaman di daftar isi/daftar gambar diambil dari hasil cetak: cetakan pertama memuat penanda tak terlihat
 * (QQ<n>QQ) di setiap judul dan keterangan gambar, lalu pdftotext membaca halaman tempat tiap penanda berada.
 * Penanda diletakkan position:absolute sehingga tidak mengubah tata letak; cetakan akhir dibuat tanpa penanda.
 * Bagian depan dan isi dicetak terpisah (penomoran romawi vs arab) lalu digabung dengan pdfunite.
 */
class DokumenTeknisPdf
{
    private array $penanda = [];

    /** Buat (atau ambil dari tembolok) PDF untuk isi dokumen ini; mengembalikan jalur berkas. */
    public function buat(array $dok): string
    {
        $folder = storage_path('app/dokumen-teknis');
        if (!is_dir($folder)) mkdir($folder, 0775, true);
        $kunci = md5(json_encode([$dok['bab'], $dok['meta'], $dok['diperbarui'], $dok['dihitung'] ?? null, filemtime(__FILE__)]));
        $akhir = "{$folder}/dokumen-teknis-{$kunci}.pdf";
        if (is_file($akhir) && filesize($akhir) > 0) return $akhir;

        $sementara = [];
        try {
            // 1) Isi dengan penanda → halaman tiap judul/gambar
            $isiUji = $this->cetak($this->htmlIsi($dok, true), $sementara);
            $halIsi = $this->bacaPenanda($isiUji);
            $penandaIsi = $this->penanda;

            // 2) Bagian depan dengan penanda (nomor halaman bagian depan belum diketahui: tempat diisi lebar yang sama)
            $depanUji = $this->cetak($this->htmlDepan($dok, $penandaIsi, $halIsi, null), $sementara);
            $halDepan = $this->bacaPenanda($depanUji);
            $penandaDepan = $this->penanda;

            // 3) Cetakan akhir tanpa penanda, lalu digabung
            $nomorDepan = [];
            foreach ($penandaDepan as $i => $p) $nomorDepan[$p['kunci']] = $halDepan[$i] ?? null;
            $depan = $this->cetak($this->htmlDepan($dok, $penandaIsi, $halIsi, $nomorDepan, false), $sementara);
            $isi = $this->cetak($this->htmlIsi($dok, false), $sementara);

            $gabung = $akhir . '.tmp';
            $this->jalankan(['pdfunite', $depan, $isi, $gabung]);
            rename($gabung, $akhir);
        } finally {
            foreach ($sementara as $f) @unlink($f);
        }
        // Simpan hanya beberapa versi terakhir
        $lama = glob("{$folder}/dokumen-teknis-*.pdf") ?: [];
        usort($lama, fn($a, $b) => filemtime($b) <=> filemtime($a));
        foreach (array_slice($lama, 3) as $f) @unlink($f);
        return $akhir;
    }

    // ---------------------------------------------------------------- cetak & baca halaman

    private function cetak(string $html, array &$sementara): string
    {
        $kunci = config('services.video_render.secret');
        if (!$kunci) throw new \RuntimeException('RENDER_SECRET belum diisi.');
        try {
            $res = Http::withHeaders(['X-Render-Secret' => $kunci])->timeout(240)->connectTimeout(5)
                ->withBody(json_encode(['html' => $html, 'kertas' => 'A4'], JSON_UNESCAPED_UNICODE), 'application/json')
                ->post(rtrim(config('services.video_render.pdf_url'), '/') . '/pdf');
        } catch (\Illuminate\Http\Client\ConnectionException $e) {
            throw new \RuntimeException('layanan cetak (video-render) tidak dapat dihubungi.', 0, $e);
        }
        if (!$res->successful() || !str_starts_with($res->body(), '%PDF')) {
            throw new \RuntimeException('layanan cetak menolak (HTTP ' . $res->status() . '): ' . ($res->json('message') ?? 'tanpa keterangan'));
        }
        $f = tempnam(sys_get_temp_dir(), 'dtpdf');
        file_put_contents($f, $res->body());
        return $sementara[] = $f;
    }

    /** Nomor halaman (1-based) tiap penanda QQ<n>QQ di PDF. */
    private function bacaPenanda(string $pdf): array
    {
        $teks = $this->jalankan(['pdftotext', '-enc', 'UTF-8', $pdf, '-']);
        $hal = [];
        foreach (explode("\f", $teks) as $i => $halaman) {
            preg_match_all('/QQ\s*(\d+)\s*QQ/', $halaman, $m);
            foreach ($m[1] as $n) $hal[(int) $n] ??= $i + 1;
        }
        return $hal;
    }

    private function jalankan(array $perintah): string
    {
        $proses = proc_open($perintah, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipa);
        if (!is_resource($proses)) throw new \RuntimeException("{$perintah[0]} tidak dapat dijalankan.");
        $keluar = stream_get_contents($pipa[1]);
        $galat = stream_get_contents($pipa[2]);
        fclose($pipa[1]);
        fclose($pipa[2]);
        if (proc_close($proses) !== 0) throw new \RuntimeException("{$perintah[0]} gagal: " . trim($galat));
        return $keluar;
    }

    // ---------------------------------------------------------------- HTML isi (bab & lampiran)

    private function htmlIsi(array $dok, bool $tanda): string
    {
        $this->penanda = [];
        $meta = $dok['meta'] ?? [];
        $badan = '';
        foreach ($dok['bab'] as $b) {
            if ($b['slug'] === 'abstrak') continue;
            [$nomor, $nama] = $this->pecahJudulBab($b['judul']);
            $badan .= '<section class="bab">'
                . '<header class="bab-kepala">' . $this->tanda($tanda, 'bab', trim(($nomor ? "$nomor " : '') . $nama), $b['slug'])
                . ($nomor ? '<div class="bab-no">' . e($nomor) . '</div>' : '')
                . '<h1>' . e(mb_strtoupper($nama)) . '</h1></header>'
                . $this->isiBab($b['html'], $tanda) . '</section>';
        }
        $kepala = $this->teksCss(($meta['jenis'] ?? 'Dokumen Teknis Sistem') . ' · SAPrapor' . (!empty($meta['versi']) ? ' · Versi ' . $meta['versi'] : ''));
        $halaman = '@page { @top-right { content: "' . $kepala . '"; } @bottom-center { content: counter(page); } }';
        return $this->kerangka($halaman, $badan);
    }

    /** Sisipkan penanda pada judul subbab dan keterangan gambar; rapikan tabel untuk cetak. */
    private function isiBab(string $html, bool $tanda): string
    {
        $html = preg_replace_callback('/<h([23]) id="([^"]+)">(.*?)<\/h\1>/s', function ($m) use ($tanda) {
            $teks = html_entity_decode(trim(strip_tags($m[3])), ENT_QUOTES);
            return "<h{$m[1]} id=\"{$m[2]}\">" . $this->tanda($tanda, 'h' . $m[1], $teks, $m[2]) . $m[3] . "</h{$m[1]}>";
        }, $html);
        $html = preg_replace_callback('/<figcaption>(.*?)<\/figcaption>/s', function ($m) use ($tanda) {
            $teks = html_entity_decode(trim(strip_tags($m[1])), ENT_QUOTES);
            return '<figcaption>' . $this->tanda($tanda, 'gambar', $teks) . $m[1] . '</figcaption>';
        }, $html);
        // Tabel endpoint: metode tidak dipenggal, jalur panjang boleh dipotong setelah "/"
        $html = preg_replace('/<td>(GET|POST|PUT|PATCH|DELETE|HEAD)<\/td>/', '<td class="nw">$1</td>', $html);
        $html = preg_replace_callback('/<td><code>(.*?)<\/code>/s', fn($m) => '<td><code>' . str_replace('/', '/<wbr>', $m[1]) . '</code>', $html);
        return $html;
    }

    /** Catat penanda (selalu, agar urutannya sama di setiap cetakan) dan kembalikan span-nya bila diminta. */
    private function tanda(bool $tampil, string $jenis, string $teks, ?string $id = null): string
    {
        $n = count($this->penanda);
        $this->penanda[] = ['jenis' => $jenis, 'teks' => $teks, 'id' => $id, 'kunci' => $id ?? "$jenis-$n"];
        return $tampil ? '<span class="pn">QQ' . $n . 'QQ</span>' : '';
    }

    /** "Bab III Analisis Sistem" → ["BAB III", "Analisis Sistem"]; judul lain tanpa nomor bab. */
    private function pecahJudulBab(string $judul): array
    {
        return preg_match('/^Bab\s+([IVXLC]+)\s+(.+)$/iu', trim($judul), $m) ? ['BAB ' . strtoupper($m[1]), $m[2]] : [null, trim($judul)];
    }

    // ---------------------------------------------------------------- HTML bagian depan

    /**
     * @param array      $penandaIsi penanda bab/subbab/gambar dari cetakan isi
     * @param array      $halIsi     nomor halaman isi per indeks penanda
     * @param array|null $nomorDepan nomor halaman bagian depan per kunci; null = belum diketahui (cetakan uji)
     */
    private function htmlDepan(array $dok, array $penandaIsi, array $halIsi, ?array $nomorDepan, bool $tanda = true): string
    {
        $this->penanda = [];
        $meta = $dok['meta'] ?? [];
        $romawi = fn(?int $n) => $n ? strtolower($this->romawi($n)) : '';
        $nomor = fn(string $kunci) => $nomorDepan === null ? 'viii' : $romawi($nomorDepan[$kunci] ?? null);

        // Sampul
        $logo = $this->logo();
        $badan = '<section class="sampul">'
            . '<div class="sampul-atas"><div class="sampul-jenis">' . e(mb_strtoupper($meta['jenis'] ?? 'Dokumen Teknis Sistem')) . '</div>'
            . '<h1>' . e(mb_strtoupper($meta['judul'] ?? 'SAPrapor')) . '</h1>'
            . (!empty($meta['subjudul']) ? '<div class="sampul-sub">' . e($meta['subjudul']) . '</div>' : '') . '</div>'
            . ($logo ? '<img class="sampul-logo" src="' . $logo . '" alt="">' : '<div></div>')
            . '<div class="sampul-penyusun">Disusun oleh<br><b>' . e($meta['penyusun'] ?? 'Tim Pengembang SAPrapor') . '</b></div>'
            . '<div class="sampul-bawah"><div class="sampul-institusi">' . e(mb_strtoupper($meta['institusi'] ?? '')) . '</div>'
            . '<div>' . e(implode(' ', array_filter([$meta['kota'] ?? null, $meta['tahun'] ?? null]))) . '</div>'
            . (!empty($meta['versi']) ? '<div class="sampul-versi">Versi ' . e($meta['versi']) . '</div>' : '') . '</div>'
            . '</section>';

        // Lembar informasi dokumen
        $zona = config('app.zona_sekolah', 'Asia/Jayapura');
        $tgl = fn(?string $iso) => $iso ? \Carbon\Carbon::parse($iso)->setTimezone($zona)->locale('id')->translatedFormat('j F Y, H.i') . ' WIT' : '-';
        $baris = [
            'Judul' => $meta['judul'] ?? 'SAPrapor',
            'Subjudul' => $meta['subjudul'] ?? null,
            'Jenis dokumen' => $meta['jenis'] ?? 'Dokumen Teknis Sistem',
            'Versi' => $meta['versi'] ?? null,
            'Penyusun' => $meta['penyusun'] ?? 'Tim Pengembang SAPrapor',
            'Institusi' => $meta['institusi'] ?? null,
            'Isi terakhir diperbarui' => $tgl($dok['diperbarui'] ?? null),
            'Data sistem dihitung' => $tgl($dok['dihitung'] ?? null),
            'Dicetak' => $tgl(now()->toIso8601String()),
            'Sifat' => 'Terbatas, hanya untuk Admin sekolah',
        ];
        $tabel = '';
        foreach ($baris as $k => $v) if ($v !== null && $v !== '') $tabel .= '<tr><th>' . e($k) . '</th><td>' . e($v) . '</td></tr>';
        $badan .= '<section class="depan">' . $this->tanda($tanda, 'depan', 'Lembar Informasi Dokumen', 'info')
            . '<h1 class="judul-depan">LEMBAR INFORMASI DOKUMEN</h1><table class="info">' . $tabel . '</table>'
            . (!empty($meta['catatan']) ? '<p class="info-catatan">' . e($meta['catatan']) . '</p>' : '') . '</section>';

        // Abstrak
        $abstrak = collect($dok['bab'])->firstWhere('slug', 'abstrak');
        if ($abstrak) {
            $badan .= '<section class="depan abstrak">' . $this->tanda($tanda, 'depan', 'Abstrak', 'abstrak')
                . '<h1 class="judul-depan">ABSTRAK</h1>' . $abstrak['html'] . '</section>';
        }

        // Daftar isi
        $di = '<div class="ti ti-depan"><span class="ti-teks">HALAMAN JUDUL</span><span class="ti-titik"></span><span class="ti-hal">i</span></div>'
            . '<div class="ti ti-depan"><span class="ti-teks">LEMBAR INFORMASI DOKUMEN</span><span class="ti-titik"></span><span class="ti-hal">' . $nomor('info') . '</span></div>'
            . ($abstrak ? '<div class="ti ti-depan"><span class="ti-teks">ABSTRAK</span><span class="ti-titik"></span><span class="ti-hal">' . $nomor('abstrak') . '</span></div>' : '')
            . '<div class="ti ti-depan"><span class="ti-teks">DAFTAR GAMBAR</span><span class="ti-titik"></span><span class="ti-hal">' . $nomor('daftar-gambar') . '</span></div>';
        $gambar = '';
        foreach ($penandaIsi as $i => $p) {
            $hal = $halIsi[$i] ?? '';
            if ($p['jenis'] === 'gambar') {
                [$no, $teks] = preg_match('/^(Gambar\s+\d+(?:\.\d+)*)\.?\s*(.*)$/u', $p['teks'], $m) ? [$m[1], $m[2]] : ['', $p['teks']];
                $gambar .= '<div class="ti ti-gambar"><span class="ti-no">' . e($no) . '</span><span class="ti-teks">' . e($teks) . '</span><span class="ti-titik"></span><span class="ti-hal">' . $hal . '</span></div>';
                continue;
            }
            if ($p['jenis'] === 'bab') {
                $di .= '<div class="ti ti-bab"><span class="ti-teks">' . e(mb_strtoupper($p['teks'])) . '</span><span class="ti-titik"></span><span class="ti-hal">' . $hal . '</span></div>';
                continue;
            }
            [$no, $teks] = preg_match('/^(\d+(?:\.\d+)+|[A-Z](?:\.\d+)*)\.?\s+(.*)$/u', $p['teks'], $m) ? [$m[1], $m[2]] : ['', $p['teks']];
            $di .= '<div class="ti ti-' . $p['jenis'] . '"><span class="ti-no">' . e($no) . '</span><span class="ti-teks">' . e($teks) . '</span><span class="ti-titik"></span><span class="ti-hal">' . $hal . '</span></div>';
        }
        $badan .= '<section class="depan"><h1 class="judul-depan">DAFTAR ISI</h1><div class="daftar">' . $di . '</div></section>';
        $badan .= '<section class="depan">' . $this->tanda($tanda, 'depan', 'Daftar Gambar', 'daftar-gambar')
            . '<h1 class="judul-depan">DAFTAR GAMBAR</h1><div class="daftar">' . ($gambar ?: '<p>Tidak ada gambar.</p>') . '</div></section>';

        $halaman = '@page { @bottom-center { content: counter(page, lower-roman); } }';
        return $this->kerangka($halaman, $badan);
    }

    // ---------------------------------------------------------------- kerangka & gaya

    private function kerangka(string $aturanHalaman, string $badan): string
    {
        return '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><style>' . $this->gaya() . $aturanHalaman . '</style></head><body>' . $badan . '</body></html>';
    }

    private function gaya(): string
    {
        return <<<'CSS'
@page { size: A4; margin: 3cm 2.5cm 2.5cm 3cm;
  @top-right { font: 8pt "Noto Sans", sans-serif; color: #6b7280; vertical-align: bottom; padding-bottom: 5mm; }
  @bottom-center { font: 10pt "Noto Serif", serif; color: #111827; vertical-align: top; padding-top: 5mm; } }
@page sampul { margin: 3cm 2.5cm; @bottom-center { content: none; } @top-right { content: none; } }
:root { --d-garis: #3f4a5a; --d-kotak: #f7f9fc; --d-utama: #e3edff; --d-utama-garis: #2f5fd0; --d-hijau: #e3f5e9; --d-hijau-garis: #1f8a4c;
  --d-lemah: #f1f2f5; --d-catatan: #fff8db; --d-catatan-garis: #c9a227; --d-kelompok: rgba(47, 95, 208, .045); --d-kelompok-garis: #9fb3dd; --d-label: #fff;
  --tinta: #111827; --redup: #4b5563; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: "Noto Serif", serif; font-size: 11pt; line-height: 1.5; color: var(--tinta); text-align: justify; hyphens: auto; orphans: 3; widows: 3; }
p { margin: 0 0 7pt; }
ul, ol { margin: 0 0 8pt; padding-left: 18pt; } li { margin-bottom: 2pt; }
a { color: inherit; text-decoration: none; }
strong { font-weight: 700; }
code { font-family: "DejaVu Sans Mono", monospace; font-size: .82em; background: #f3f4f6; padding: 0 2pt; border-radius: 2pt; }
pre { font-family: "DejaVu Sans Mono", monospace; font-size: 8pt; line-height: 1.4; white-space: pre-wrap; word-break: break-word; background: #f5f6f8; border: .5pt solid #d1d5db; padding: 6pt 8pt; text-align: left; break-inside: avoid; }
pre code { background: none; padding: 0; font-size: inherit; }
blockquote { margin: 8pt 0; padding: 5pt 10pt; border-left: 2pt solid #2f5fd0; background: #f1f5ff; break-inside: avoid; }
blockquote p:last-child { margin-bottom: 0; }
h1, h2, h3, h4 { position: relative; text-align: left; break-after: avoid; break-inside: avoid; }
h2 { font-size: 12pt; font-weight: 700; margin: 16pt 0 6pt; }
h3 { font-size: 11pt; font-weight: 700; font-style: italic; margin: 12pt 0 5pt; }
h4 { font-family: "Noto Sans", sans-serif; font-size: 10pt; font-weight: 700; margin: 10pt 0 4pt; color: var(--redup); }
.pn { position: absolute; left: 0; top: 0; font-size: 2pt; line-height: 1; color: #fff; white-space: nowrap; }

/* Bab */
.bab { break-before: page; }
.bab-kepala { position: relative; text-align: center; margin: 0 0 22pt; }
.bab-no { font-size: 13pt; font-weight: 700; letter-spacing: .06em; }
.bab-kepala h1 { text-align: center; font-size: 14pt; font-weight: 700; margin: 4pt 0 0; letter-spacing: .02em; }

/* Tabel */
.dt-tabel { margin: 6pt 0 12pt; }
table { width: 100%; border-collapse: collapse; font-family: "Noto Sans", sans-serif; font-size: 8.5pt; line-height: 1.35; text-align: left; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { border: .5pt solid #9ca3af; padding: 3pt 5pt; vertical-align: top; overflow-wrap: break-word; }
td.nw { white-space: nowrap; }
th { background: #eef1f5; font-weight: 700; }
td[align="right"], th[align="right"] { text-align: right; font-variant-numeric: tabular-nums; }
td code, th code { font-size: .92em; background: none; padding: 0; }

/* Gambar */
.dt-gambar { margin: 10pt 0 14pt; text-align: center; break-inside: avoid; }
.dt-gambar svg { max-width: 100%; max-height: 205mm; height: auto; display: block; margin: 0 auto; }
.dt-gambar figcaption { position: relative; font-size: 9.5pt; font-style: italic; margin-top: 5pt; text-align: center; }
.dt-galat { color: #b42318; font-size: 9pt; }
img { max-width: 100%; }
svg text { font-family: "Noto Sans", sans-serif; fill: var(--tinta); }
svg .d-tebal { font-weight: 600; }
svg .d-teks-kecil { fill: var(--redup); }
svg .d-mono { font-family: "DejaVu Sans Mono", monospace; fill: var(--tinta); }
svg .d-teks-kelompok { fill: var(--d-utama-garis); font-weight: 700; letter-spacing: .02em; }
svg .d-garis { stroke: var(--d-garis); stroke-width: 1.4; }
svg .d-tipis { stroke-width: 1; }
svg .d-putus { stroke-dasharray: 5 4; }
svg .d-ujung { fill: var(--d-garis); }
svg .d-ujung-terbuka { fill: none; stroke: var(--d-garis); stroke-width: 1.4; }
svg .d-kotak { fill: var(--d-kotak); stroke: var(--d-garis); stroke-width: 1.2; }
svg .d-kotak.d-utama, svg .d-kasus.d-utama { fill: var(--d-utama); stroke: var(--d-utama-garis); }
svg .d-kotak.d-aksen { fill: var(--d-hijau); stroke: var(--d-hijau-garis); }
svg .d-kotak.d-lemah { fill: var(--d-lemah); stroke-dasharray: 4 3; }
svg .d-awan { stroke-dasharray: 6 4; }
svg .d-kasus { fill: var(--d-kotak); stroke: var(--d-garis); stroke-width: 1.2; }
svg .d-batas { fill: none; stroke: var(--d-utama-garis); stroke-width: 1.4; }
svg .d-kelompok { fill: var(--d-kelompok); stroke: var(--d-kelompok-garis); stroke-width: 1; stroke-dasharray: 6 4; }
svg .d-kelompok.d-aksen { fill: rgba(31, 138, 76, .05); stroke: var(--d-hijau-garis); }
svg .d-label-bg { fill: var(--d-label); opacity: .94; }
svg .d-aktor circle, svg .d-aktor path { fill: none; stroke: var(--tinta); stroke-width: 1.6; }
svg .d-mulai { fill: var(--tinta); }
svg .d-catatan { fill: var(--d-catatan); stroke: var(--d-catatan-garis); stroke-width: 1; }
svg .d-fragmen { fill: none; stroke: var(--d-garis); stroke-width: 1; }
svg .d-fragmen-tab { fill: var(--d-lemah); stroke: var(--d-garis); stroke-width: 1; }
svg .d-entitas-kepala { fill: var(--d-utama); stroke: var(--d-utama-garis); stroke-width: 1.2; }

/* Sampul */
.sampul { page: sampul; break-after: page; height: 237mm; display: flex; flex-direction: column; justify-content: space-between; align-items: center; text-align: center; }
.sampul-jenis { font-family: "Noto Sans", sans-serif; font-size: 10pt; letter-spacing: .25em; color: var(--redup); }
.sampul h1 { text-align: center; font-size: 17pt; line-height: 1.4; font-weight: 700; margin: 14pt 0 10pt; }
.sampul-sub { font-size: 12.5pt; font-style: italic; }
.sampul-logo { width: 40mm; height: 40mm; object-fit: contain; }
.sampul-penyusun { font-size: 11.5pt; line-height: 1.6; }
.sampul-bawah { font-size: 12pt; line-height: 1.6; }
.sampul-institusi { font-weight: 700; font-size: 13pt; letter-spacing: .04em; }
.sampul-versi { font-size: 10pt; color: var(--redup); }

/* Bagian depan */
.depan { break-before: page; position: relative; }
.judul-depan { text-align: center; font-size: 14pt; font-weight: 700; letter-spacing: .03em; margin: 0 0 20pt; }
table.info { font-family: "Noto Serif", serif; font-size: 10.5pt; }
table.info th { width: 34%; background: #f3f4f6; font-weight: 600; }
.info-catatan { margin-top: 12pt; font-size: 10pt; font-style: italic; color: var(--redup); }
.daftar { text-align: left; }
.ti { display: flex; align-items: last baseline; gap: 4pt; font-size: 10.5pt; line-height: 1.45; margin: 1.5pt 0; break-inside: avoid; }
.ti-teks { flex: 0 1 auto; }
.ti-titik { flex: 1 1 auto; min-width: 12pt; border-bottom: 1pt dotted #6b7280; transform: translateY(-3pt); }
.ti-hal { flex: 0 0 auto; min-width: 22pt; text-align: right; font-variant-numeric: tabular-nums; }
.ti-no { flex: 0 0 auto; align-self: flex-start; }
.ti-depan, .ti-bab { font-weight: 700; margin-top: 7pt; }
.ti-bab { break-after: avoid; }
.ti-h2 { padding-left: 14pt; }
.ti-h2 .ti-no { min-width: 28pt; }
.ti-h3 { padding-left: 42pt; font-size: 10pt; }
.ti-h3 .ti-no { min-width: 36pt; }
.ti-gambar .ti-no { min-width: 72pt; }
CSS;
    }

    // ---------------------------------------------------------------- pembantu

    /** Logo sekolah (atau ikon aplikasi dari logo) sebagai data URI; null bila belum ada. */
    private function logo(): ?string
    {
        $disk = Storage::disk('public');
        $url = SchoolSetting::query()->value('logo_sekolah_url');
        foreach (array_filter([$url ? 'logo/' . basename($url) : null, 'ikon/icon-512.png']) as $p) {
            if ($disk->exists($p)) {
                $jenis = match (strtolower(pathinfo($p, PATHINFO_EXTENSION))) { 'jpg', 'jpeg' => 'image/jpeg', 'webp' => 'image/webp', 'svg' => 'image/svg+xml', default => 'image/png' };
                return "data:{$jenis};base64," . base64_encode($disk->get($p));
            }
        }
        return null;
    }

    private function teksCss(string $s): string
    {
        return str_replace(['\\', '"', "\n"], ['\\\\', '\\"', ' '], $s);
    }

    private function romawi(int $n): string
    {
        $peta = ['M' => 1000, 'CM' => 900, 'D' => 500, 'CD' => 400, 'C' => 100, 'XC' => 90, 'L' => 50, 'XL' => 40, 'X' => 10, 'IX' => 9, 'V' => 5, 'IV' => 4, 'I' => 1];
        $h = '';
        foreach ($peta as $r => $v) while ($n >= $v) { $h .= $r; $n -= $v; }
        return $h;
    }
}
