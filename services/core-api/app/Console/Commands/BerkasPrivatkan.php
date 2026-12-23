<?php

namespace App\Console\Commands;

use App\Support\TautanPrivat;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

/**
 * Pindahkan berkas siswa lama (rekaman, lembar, lampiran, jurnal) dari disk publik ke disk privat (HIGH-3).
 * Url di database tidak berubah (tetap "/storage/…"); setiap salinan diperiksa hash-nya sebelum berkas publik dihapus.
 */
class BerkasPrivatkan extends Command
{
    protected $signature = 'berkas:privatkan {--uji : Hanya hitung, tanpa memindahkan}';
    protected $description = 'Pindahkan berkas siswa dari /storage publik ke disk privat';

    public function handle(): int
    {
        $publik = Storage::disk('public');
        $privat = Storage::disk('local');
        $pindah = $sama = $gagal = $kosong = 0;
        foreach (TautanPrivat::FOLDER as $folder) {
            $daftar = $publik->allFiles($folder);
            $this->line("{$folder}: " . count($daftar) . ' berkas');
            if ($this->option('uji')) continue;
            foreach ($daftar as $path) {
                $isi = $publik->get($path);
                if ($isi === '' && $privat->exists($path)) continue; // sisa kosong dari pemindahan sebelumnya
                if ($privat->exists($path) && hash('sha256', $privat->get($path)) !== hash('sha256', $isi)) {
                    $this->error("bentrok, dilewati: {$path}");
                    $gagal++;
                    continue;
                }
                if (!$privat->exists($path)) $privat->put($path, $isi); else $sama++;
                if (hash('sha256', $privat->get($path)) !== hash('sha256', $isi)) {
                    $this->error("salinan tidak cocok, berkas publik dibiarkan: {$path}");
                    $gagal++;
                    continue;
                }
                // Berkas yang dibuat wadah kadang tidak bisa dihapus dari host Windows: kosongkan isinya
                if (!$publik->delete($path) || $publik->exists($path)) {
                    @file_put_contents($publik->path($path), '');
                    $kosong++;
                }
                $pindah++;
            }
        }
        if (!$this->option('uji')) $this->info("dipindah {$pindah} (sudah ada {$sama}; salinan publik dikosongkan karena tidak bisa dihapus: {$kosong}), gagal {$gagal}");
        return $gagal ? self::FAILURE : self::SUCCESS;
    }
}
