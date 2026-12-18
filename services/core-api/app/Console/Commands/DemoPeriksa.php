<?php

namespace App\Console\Commands;

use App\Services\SitusDemo;
use Illuminate\Console\Command;

/** Dijalankan penjadwal situs asli tiap menit: uji coba yang lewat 7×24 jam diakhiri dan datanya dihapus. */
class DemoPeriksa extends Command
{
    protected $signature = 'demo:periksa';
    protected $description = 'Akhiri otomatis uji coba demo.saprapor.com yang sudah lewat batas waktunya';

    public function handle(): int
    {
        try {
            $hasil = SitusDemo::periksa();
        } catch (\Throwable $e) {
            report($e);
            $this->error($e->getMessage());
            return self::FAILURE;
        }
        if ($hasil) {
            $this->info($hasil);
            \Log::info('[demo] ' . $hasil);
        }
        return self::SUCCESS;
    }
}
