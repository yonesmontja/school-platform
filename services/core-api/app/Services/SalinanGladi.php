<?php

namespace App\Services;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Salinan database untuk gladi: <db>_gladi dibuat dari skema migrasi, lalu seluruh baris disalin dari database utama
 * dalam satu snapshot baca-saja (REPEATABLE READ), dan urutan ID disetel. Database utama hanya dibaca.
 * Tidak memakai pg_dump, jadi tidak perlu alat PostgreSQL tambahan di image.
 */
class SalinanGladi
{
    public static function nama(): string
    {
        return DB::connection('pgsql')->getDatabaseName() . '_gladi';
    }

    /** Buat salinan; mengembalikan ringkasan sumber (nama salinan, jumlah tabel & baris). */
    public static function buat(?callable $tahap = null): array
    {
        $nama = self::nama();
        if (!str_ends_with($nama, '_gladi')) throw new RuntimeException('Nama salinan tidak sah.');
        self::hapus();
        // CREATE/DROP DATABASE lewat koneksi tersendiri (tidak boleh di dalam transaksi koneksi utama)
        self::koneksiSumber()->statement('CREATE DATABASE "' . $nama . '"');
        config(['database.connections.gladi' => array_merge(config('database.connections.pgsql'), ['database' => $nama])]);
        DB::purge('gladi');

        $tahap && $tahap('Menyusun struktur tabel salinan');
        // Kolom yang dihitung database (GENERATED, mis. tsvector pencarian) tidak disalin; nilainya dibuat ulang
        $kode = Artisan::call('migrate', ['--database' => 'gladi', '--force' => true]);
        if ($kode !== 0) throw new RuntimeException('Migrasi salinan gagal: ' . trim(Artisan::output()));

        self::koneksiSumber();
        $tabelUtama = self::tabel('sumber');
        $tabelSalinan = self::tabel('gladi');
        $kurang = array_diff($tabelUtama, $tabelSalinan);
        if ($kurang) throw new RuntimeException('Struktur salinan berbeda dari data asli (tabel tidak ada: ' . implode(', ', $kurang) . ').');

        $g = DB::connection('gladi');
        $isi = array_values(array_diff($tabelUtama, ['migrations']));
        if ($isi) $g->statement('TRUNCATE ' . implode(', ', array_map(fn($t) => '"' . $t . '"', $isi)) . ' RESTART IDENTITY CASCADE');
        $g->getPdo()->exec('SET session_replication_role = replica'); // tanpa pemeriksaan kunci asing selama menyalin

        $tahap && $tahap('Menyalin data ke salinan');
        $s = DB::connection('sumber');
        $s->getPdo()->exec('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        $baris = 0;
        try {
            foreach ($isi as $t) {
                $kolomSalinan = array_flip(array_map(fn($r) => $r->column_name, $g->select("select column_name from information_schema.columns where table_schema = ? and table_name = ? and is_generated = 'NEVER'", ['public', $t])));
                $batch = [];
                foreach ($s->table($t)->cursor() as $r) {
                    $batch[] = array_intersect_key((array) $r, $kolomSalinan);
                    if (count($batch) >= 300) { $g->table($t)->insert($batch); $baris += count($batch); $batch = []; }
                }
                if ($batch) { $g->table($t)->insert($batch); $baris += count($batch); }
            }
        } finally {
            $s->getPdo()->exec('COMMIT');
        }
        // Urutan ID salinan dilanjutkan dari nilai terbesar
        foreach ($g->select("select table_name, column_name, pg_get_serial_sequence(quote_ident(table_name), column_name) as seq from information_schema.columns where table_schema = 'public' and column_default like 'nextval%'") as $c) {
            if ($c->seq) $g->statement('select setval(?, coalesce((select max("' . $c->column_name . '") from "' . $c->table_name . '"), 1), (select count(*) > 0 from "' . $c->table_name . '"))', [$c->seq]);
        }
        $g->getPdo()->exec('SET session_replication_role = DEFAULT');
        return ['salinan' => $nama, 'tabel' => count($isi), 'baris' => $baris];
    }

    public static function hapus(): void
    {
        DB::purge('gladi');
        self::koneksiSumber()->statement('DROP DATABASE IF EXISTS "' . self::nama() . '" WITH (FORCE)');
    }

    /** Koneksi kedua ke database utama (baca snapshot & perintah CREATE/DROP DATABASE). */
    private static function koneksiSumber(): \Illuminate\Database\Connection
    {
        if (!config('database.connections.sumber')) config(['database.connections.sumber' => config('database.connections.pgsql')]);
        return DB::connection('sumber');
    }

    private static function tabel(string $koneksi): array
    {
        return array_map(fn($r) => $r->tablename, DB::connection($koneksi)->select("select tablename from pg_tables where schemaname = 'public' order by tablename"));
    }
}
