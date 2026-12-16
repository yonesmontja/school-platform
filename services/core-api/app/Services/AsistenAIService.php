<?php

namespace App\Services;

use App\Models\AsistenPercakapan;
use App\Models\SchoolSetting;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

/**
 * Asisten AI (roadmap baris 43): percakapan dengan Claude lewat Claude API memakai key sekolah.
 * - Riwayat dikirim ulang apa adanya setiap giliran (blok jawaban mentah Claude disimpan di asisten_pesan.konten),
 *   dengan prompt caching otomatis sehingga bagian yang sama tidak ditagih penuh lagi.
 * - Paling banyak SLOT permintaan berjalan bersamaan agar worker API tetap tersisa untuk pengguna lain.
 * - Biaya dihitung dari usage tiap jawaban menurut harga model yang benar-benar menjawab.
 */
class AsistenAIService
{
    public const MODEL = ['SONNET' => 'claude-sonnet-5-5', 'OPUS' => 'claude-opus-5-5'];
    private const EFFORT = ['SONNET' => 'low', 'OPUS' => 'medium'];
    // Harga USD per 1 juta token: [masuk, keluar, baca cache, tulis cache]
    private const HARGA = [
        'claude-sonnet-5-5' => [2.0, 10.0, 0.10, 2.5],
        'claude-sonnet-5' => [2.0, 10.0, 0.20, 2.5],
        'claude-opus-5-5' => [4.0, 20.0, 0.20, 5.0],
        'claude-opus-5' => [5.0, 25.0, 0.50, 6.25],
        'claude-opus-4-8' => [5.0, 25.0, 0.50, 6.25],
    ];
    public const SLOT = 2;
    private const TIMEOUT = 170;
    private const MAKS_TEKS_BERKAS = 100000;

    private ?string $galat = null;
    private int $statusGalat = 422;

    public function galat(): ?string { return $this->galat; }
    public function statusGalat(): int { return $this->statusGalat; }

    public static function apiKey(): ?string
    {
        return SchoolSetting::first()?->api_key_claude ?: config('services.ai_services.claude_key');
    }

    public static function biaya(string $model, array $usage): float
    {
        [$in, $out, $baca, $tulis] = self::HARGA[$model] ?? self::HARGA[self::MODEL['SONNET']];
        return (($usage['input_tokens'] ?? 0) * $in + ($usage['output_tokens'] ?? 0) * $out
            + ($usage['cache_read_input_tokens'] ?? 0) * $baca + ($usage['cache_creation_input_tokens'] ?? 0) * $tulis) / 1_000_000;
    }

    private function system(): string
    {
        $s = SchoolSetting::first();
        $sekolah = $s?->nama_sekolah ?: 'sekolah ini';
        $hari = now()->timezone(config('app.zona_sekolah'))->locale('id')->translatedFormat('l, j F Y');
        return <<<TXT
            Kamu adalah Asisten AI di SAPrapor, aplikasi sekolah {$sekolah}. Lawan bicaramu guru atau pimpinan sekolah.

            Sekolah ini menerapkan kurikulum PBPM (Pengkajian Budaya Papua dan Modernisasi): pembelajaran berangkat dari Realita
            kehidupan anak Papua, lalu Imajinasi, Makna, dan Produk anak tanpa peringkat, disusun sebagai tema dengan spider web
            lintas mapel. Kurikulum nasional (Kurikulum Merdeka, CP/TP, pembelajaran mendalam) dipakai sebagai kerangka pelaporan
            ke dinas, bukan inti pembelajaran. Saat membantu merencanakan, utamakan cara pandang PBPM lalu tunjukkan kaitannya
            dengan CP/TP nasional bila relevan.

            Bantu berdiskusi, merencanakan pembelajaran, menyusun perangkat ajar, soal, rubrik, dan spider web tema, serta membaca
            data atau berkas yang dilampirkan guru. Jawab dalam bahasa Indonesia yang jelas dan ringkas. Pakai Markdown (judul,
            daftar bernomor, tabel) bila membantu dibaca. Jangan mengarang data siswa, nilai, atau isi regulasi yang tidak
            diberikan; katakan bila informasinya tidak ada.

            Pada tahap ini kamu belum bisa membuka data SAPrapor sendiri. Bila guru menanyakan nilai, presensi, atau data kelas,
            minta ia menempelkan atau melampirkan datanya, sebaiknya tanpa nama lengkap siswa.

            Hari ini {$hari}.
            TXT;
    }

    /** Ubah lampiran tersimpan menjadi blok konten Claude. */
    private function blokLampiran(array $lampiran): array
    {
        $blok = [];
        foreach ($lampiran as $l) {
            $isi = Storage::disk('local')->get($l['path']);
            if ($isi === null) continue;
            $mime = $l['mime'];
            if (str_starts_with($mime, 'image/')) {
                $blok[] = ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $mime, 'data' => base64_encode($isi)]];
            } elseif ($mime === 'application/pdf') {
                $blok[] = ['type' => 'document', 'source' => ['type' => 'base64', 'media_type' => $mime, 'data' => base64_encode($isi)], 'title' => $l['nama']];
            } else {
                $teks = mb_substr(mb_convert_encoding($isi, 'UTF-8', 'UTF-8'), 0, self::MAKS_TEKS_BERKAS);
                $blok[] = ['type' => 'text', 'text' => "Isi berkas {$l['nama']}:\n\n{$teks}"];
            }
        }
        return $blok;
    }

    /** Riwayat percakapan dalam format Messages API, ditambah pesan baru pengguna. */
    public function susunPesan(?AsistenPercakapan $p, string $teks, array $lampiran): array
    {
        $pesan = [];
        if ($p) {
            foreach ($p->pesan()->get() as $m) {
                if ($m->peran === 'assistant') {
                    $pesan[] = ['role' => 'assistant', 'content' => $m->konten ?: [['type' => 'text', 'text' => $m->isi]]];
                } else {
                    $pesan[] = ['role' => 'user', 'content' => [...$this->blokLampiran($m->lampiran ?? []), ['type' => 'text', 'text' => $m->isi]]];
                }
            }
        }
        $pesan[] = ['role' => 'user', 'content' => [...$this->blokLampiran($lampiran), ['type' => 'text', 'text' => $teks]]];
        return $pesan;
    }

    /**
     * Kirim ke Claude. Hasil: ['teks', 'konten', 'model', 'usage', 'biaya', 'terpotong'] atau null (lihat galat()).
     */
    public function tanya(string $mode, array $pesan): ?array
    {
        $this->galat = null;
        $kunci = self::apiKey();
        if (!$kunci) return $this->gagal('API key Claude belum diisi di Pengaturan Sekolah.');

        $slot = null;
        for ($i = 1; $i <= self::SLOT && !$slot; $i++) {
            $kandidat = Cache::lock("asisten-ai-slot-{$i}", self::TIMEOUT + 20);
            if ($kandidat->get()) $slot = $kandidat;
        }
        if (!$slot) return $this->gagal('Asisten sedang melayani beberapa percakapan lain. Tunggu sebentar lalu kirim lagi.', 429);

        @set_time_limit(self::TIMEOUT + 20);
        try {
            $r = Http::timeout(self::TIMEOUT)
                ->withHeaders([
                    'x-api-key' => $kunci,
                    'anthropic-version' => '2026-10-21',
                    'anthropic-beta' => 'server-side-fallback-2026-07-01',
                ])
                ->post('https://api.anthropic.com/v1/messages', [
                    'model' => self::MODEL[$mode],
                    'max_tokens' => 16000,
                    'system' => $this->system(),
                    'messages' => $pesan,
                    'cache_control' => ['type' => 'ephemeral'],
                    'thinking' => ['type' => 'adaptive'],
                    'output_config' => ['effort' => self::EFFORT[$mode]],
                    'fallbacks' => 'default',
                ]);
        } catch (\Throwable $e) {
            Log::error('Asisten AI exception: ' . $e->getMessage());
            return $this->gagal('Claude tidak menjawab tepat waktu. Coba lagi, atau pecah pertanyaannya menjadi lebih kecil.', 504);
        } finally {
            $slot->release();
        }

        if (!$r->successful()) {
            Log::error('Asisten AI error: ' . $r->status() . ' ' . mb_substr($r->body(), 0, 500));
            return $this->gagal(match (true) {
                $r->status() === 401 => 'API key Claude ditolak. Periksa key di Pengaturan Sekolah.',
                $r->status() === 429 => 'Batas pemakaian API Claude sedang tercapai. Coba lagi beberapa menit lagi.',
                $r->status() === 413 || str_contains($r->body(), 'too long') => 'Percakapan atau lampirannya terlalu besar. Mulai percakapan baru atau kecilkan lampiran.',
                $r->status() >= 500 => 'Layanan Claude sedang gangguan. Coba lagi sebentar lagi.',
                default => 'Claude belum bisa menjawab (' . mb_substr((string) $r->json('error.message'), 0, 200) . ').',
            }, $r->status() === 429 ? 429 : 422);
        }

        if ($r->json('stop_reason') === 'refusal') {
            return $this->gagal('Claude tidak bisa membantu permintaan ini. Ubah atau perjelas pertanyaannya.');
        }
        $konten = $r->json('content', []);
        $teks = trim(collect($konten)->where('type', 'text')->pluck('text')->implode("\n\n"));
        if ($teks === '') return $this->gagal('Claude tidak memberi jawaban. Coba kirim lagi.');
        $model = (string) ($r->json('model') ?: self::MODEL[$mode]);
        $usage = $r->json('usage', []);
        return [
            'teks' => $teks, 'konten' => $konten, 'model' => $model, 'usage' => $usage,
            'biaya' => self::biaya($model, $usage), 'terpotong' => $r->json('stop_reason') === 'max_tokens',
        ];
    }

    private function gagal(string $pesan, int $status = 422): null
    {
        $this->galat = $pesan;
        $this->statusGalat = $status;
        return null;
    }
}
