<?php

namespace App\Support;

/**
 * Penanda kurikulum PBPM: aset (Manusia–Budaya–Alam) × STES (Sains–Teknologi–Entrepreneurship–Sosial).
 * Rumus DNA sekolah: aset + STES = abad-21. Disimpan sebagai daftar kode (JSON) di materi & cabang Peta Tema.
 */
class StesAset
{
    public const STES = [
        'SAINS' => 'Sains',
        'TEKNOLOGI' => 'Teknologi',
        'ENTREPRENEURSHIP' => 'Entrepreneurship',
        'SOSIAL' => 'Sosial',
    ];

    public const ASET = [
        'MANUSIA' => 'Manusia',
        'BUDAYA' => 'Budaya',
        'ALAM' => 'Alam',
    ];

    /** Rapikan daftar kode STES dari formulir/AI (huruf besar, hanya kode sah, urutan baku, tanpa ganda). */
    public static function stes($v): array
    {
        return self::rapikan($v, self::STES);
    }

    public static function aset($v): array
    {
        return self::rapikan($v, self::ASET);
    }

    /** Sama seperti stes()/aset(), tetapi null tetap null (materi yang belum ditandai). */
    public static function stesAtauNull($v): ?array
    {
        return $v === null ? null : self::stes($v);
    }

    public static function asetAtauNull($v): ?array
    {
        return $v === null ? null : self::aset($v);
    }

    private static function rapikan($v, array $sah): array
    {
        if (is_string($v)) $v = preg_split('/[\s,;\/]+/', $v);
        if (!is_array($v)) return [];
        $kode = collect($v)->filter(fn($x) => is_scalar($x))->map(function ($x) use ($sah) {
            $x = mb_strtoupper(trim((string) $x));
            if (isset($sah[$x])) return $x;
            // Label lengkap atau awalan ("Sains", "Entre…") dari AI/impor ikut dikenali
            foreach ($sah as $k => $label) if ($x !== '' && str_starts_with($k, $x) && mb_strlen($x) >= 3) return $k;
            return null;
        })->filter()->unique()->all();
        return array_values(array_filter(array_keys($sah), fn($k) => in_array($k, $kode, true)));
    }

    /** Daftar pilihan untuk frontend & konteks AI. */
    public static function pilihan(): array
    {
        $daftar = fn($sah) => collect($sah)->map(fn($label, $kode) => ['kode' => $kode, 'label' => $label])->values()->all();
        return ['stes' => $daftar(self::STES), 'aset' => $daftar(self::ASET)];
    }
}
