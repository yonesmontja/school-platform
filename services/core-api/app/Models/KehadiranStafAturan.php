<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Aturan kehadiran staf (satu baris): titik & radius sekolah, jam masuk/pulang per hari ISO (1 = Senin), toleransi terlambat. */
class KehadiranStafAturan extends Model
{
    protected $table = 'kehadiran_staf_aturan';
    protected $fillable = ['lintang', 'bujur', 'radius_m', 'jam', 'toleransi_menit', 'diubah_oleh'];
    protected $casts = ['jam' => 'array', 'lintang' => 'float', 'bujur' => 'float', 'radius_m' => 'integer', 'toleransi_menit' => 'integer'];

    public static function sekarang(): self
    {
        return static::query()->first() ?? static::create([
            'jam' => collect([1, 2, 3, 4, 5])->mapWithKeys(fn($h) => [$h => ['masuk' => '07:00', 'pulang' => '13:00']])->all(),
            'radius_m' => 150, 'toleransi_menit' => 15,
        ]);
    }

    /** Jam kerja hari ISO itu: ['masuk' => 'HH:MM', 'pulang' => 'HH:MM'] atau null bila hari itu tidak diatur. */
    public function jamHari(int $hariIso): ?array
    {
        $j = ($this->jam ?? [])[(string) $hariIso] ?? ($this->jam ?? [])[$hariIso] ?? null;
        return $j && !empty($j['masuk']) && !empty($j['pulang']) ? ['masuk' => $j['masuk'], 'pulang' => $j['pulang']] : null;
    }

    public function lokasiDiatur(): bool
    {
        return $this->lintang !== null && $this->bujur !== null;
    }
}
