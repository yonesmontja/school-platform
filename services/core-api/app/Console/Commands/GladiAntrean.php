<?php

namespace App\Console\Commands;

use App\Models\GladiSemester;
use App\Models\GladiSemesterItem;
use App\Services\SalinanGladi;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Process;
use Throwable;

/**
 * Jalankan gladi Tutup Semester yang diantrekan dari menu Gladi Tutup Semester: buat salinan database, jalankan
 * semester:gladi di salinan (proses terpisah dengan DB_DATABASE salinan), simpan setiap pemeriksaan, hapus salinan.
 * Dipanggil langsung sesudah gladi diantrekan dan setiap menit oleh scheduler sebagai cadangan.
 */
class GladiAntrean extends Command
{
    protected $signature = 'semester:gladi-antrean';
    protected $description = 'Jalankan gladi Tutup Semester yang menunggu di antrean (salinan database dibuat & dihapus otomatis)';

    public function handle(): int
    {
        $g = DB::transaction(function () {
            $g = GladiSemester::where('status', 'ANTRE')->orderBy('id')->lockForUpdate()->first();
            if ($g && !GladiSemester::where('status', 'BERJALAN')->exists()) {
                $g->update(['status' => 'BERJALAN', 'mulai_pada' => now(), 'tahap' => 'Memulai']);
                return $g;
            }
            return null;
        });
        if (!$g) return self::SUCCESS;

        $tahap = fn(string $t) => $g->forceFill(['tahap' => $t])->save();
        $berkas = storage_path("app/gladi/gladi-{$g->id}.json");
        @mkdir(dirname($berkas), 0775, true);
        @unlink($berkas);
        try {
            $sumber = SalinanGladi::buat($tahap);
            $g->forceFill(['sumber' => $sumber])->save();
            $tahap('Menjalankan Tutup Semester di salinan dan memeriksa hasilnya');
            $opsi = $g->opsi ?? [];
            $perintah = array_values(array_filter(['php', 'artisan', 'semester:gladi', "--keluaran={$berkas}",
                !empty($opsi['tanggal_mulai']) ? "--tanggal-mulai={$opsi['tanggal_mulai']}" : null,
                !empty($opsi['tanggal_selesai']) ? "--tanggal-selesai={$opsi['tanggal_selesai']}" : null,
                isset($opsi['salin_jadwal']) && !$opsi['salin_jadwal'] ? '--tanpa-jadwal' : null]));
            $p = Process::path(base_path())->env(['DB_DATABASE' => $sumber['salinan']])->timeout(1500)->run($perintah);
            $hasil = is_file($berkas) ? json_decode((string) file_get_contents($berkas), true) : null;
            if (!$hasil) throw new \RuntimeException('Gladi tidak menghasilkan catatan. ' . mb_substr(trim($p->errorOutput() ?: $p->output()), -900));

            $tahap('Menyimpan hasil');
            DB::transaction(function () use ($g, $hasil) {
                foreach (array_values($hasil['hasil'] ?? []) as $i => $h) {
                    GladiSemesterItem::create([
                        'id_gladi' => $g->id, 'urutan' => $i + 1, 'bagian' => mb_substr($h['bagian'] ?? '-', 0, 80), 'status' => $h['status'] ?? 'INFO',
                        'pesan' => $h['pesan'] ?? '', 'rincian' => $h['rincian'] ?? null, 'href' => isset($h['href']) ? mb_substr($h['href'], 0, 200) : null,
                        'tindak_lanjut' => in_array($h['status'] ?? '', ['GAGAL', 'PERHATIAN'], true) ? 'BELUM' : null,
                    ]);
                }
                $n = collect($hasil['hasil'] ?? [])->countBy('status');
                $g->forceFill([
                    'jumlah_ok' => $n['OK'] ?? 0, 'jumlah_gagal' => $n['GAGAL'] ?? 0, 'jumlah_perhatian' => $n['PERHATIAN'] ?? 0,
                    'potret' => $hasil['potret'] ?? null, 'ringkasan_tutup' => $hasil['ringkasan_tutup'] ?? null,
                    'id_periode_tujuan' => $hasil['tujuan']['id_periode'] ?? $g->id_periode_tujuan, 'label_tujuan' => $hasil['tujuan']['label'] ?? $g->label_tujuan,
                    'status' => ($n['GAGAL'] ?? 0) > 0 ? 'TEMUAN' : 'LULUS',
                ])->save();
            });
        } catch (Throwable $e) {
            report($e);
            $g->forceFill(['status' => 'GALAT', 'pesan_galat' => mb_substr($e->getMessage(), 0, 4000)])->save();
        } finally {
            try { SalinanGladi::hapus(); } catch (Throwable $e) { report($e); }
            @unlink($berkas);
            $g->forceFill(['tahap' => null, 'selesai_pada' => now(), 'durasi_detik' => $g->mulai_pada ? (int) $g->mulai_pada->diffInSeconds(now()) : null])->save();
        }
        $this->line("Gladi #{$g->id}: {$g->status}");
        return self::SUCCESS;
    }
}
