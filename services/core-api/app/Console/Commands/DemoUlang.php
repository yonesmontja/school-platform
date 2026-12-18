<?php

namespace App\Console\Commands;

use App\Services\SitusDemo;
use Illuminate\Console\Command;

/** Kendali uji coba dari baris perintah (situs asli): status, aktifkan/ulang, perpanjang, akhiri. */
class DemoUlang extends Command
{
    protected $signature = 'demo:ulang {aksi=status : status | aktifkan | muat-ulang | perpanjang | akhiri} {--jam= : Jumlah jam (aktifkan/perpanjang)} {--batas-ai= : Batas permintaan AI per hari}';
    protected $description = 'Kendalikan situs uji coba demo.saprapor.com';

    public function handle(): int
    {
        try {
            switch ($this->argument('aksi')) {
                case 'aktifkan':
                    $sandi = SitusDemo::aktifkan($this->option('jam') ? (int) $this->option('jam') : null, $this->option('batas-ai') ? (int) $this->option('batas-ai') : null);
                    $this->info('Uji coba diaktifkan; data kembali ke awal. Sandi (catat sekarang, tidak ditampilkan lagi):');
                    $this->table(['Username', 'Sandi'], collect($sandi)->map(fn($s, $u) => [$u, $s])->values());
                    break;
                case 'muat-ulang':
                    // Basis data demo dibuat ulang dari templat tanpa mengaktifkan akun (status BELUM)
                    SitusDemo::buatUlangDariTemplat();
                    $this->info('Basis data demo dibuat ulang dari templat (akun belum aktif).');
                    break;
                case 'perpanjang':
                    SitusDemo::perpanjang((int) ($this->option('jam') ?: 24));
                    $this->info('Diperpanjang.');
                    break;
                case 'akhiri':
                    SitusDemo::akhiri();
                    $this->info('Uji coba diakhiri; data uji coba dihapus.');
                    break;
            }
        } catch (\Throwable $e) {
            $this->error($e->getMessage());
            return self::FAILURE;
        }
        $this->line(json_encode(SitusDemo::ringkasAdmin(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        return self::SUCCESS;
    }
}
