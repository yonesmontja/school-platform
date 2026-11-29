<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

/**
 * Tanggal bukan hari sekolah selain Minggu. Baris dengan id_kaldik adalah hasil sinkron Kalender Akademik yang
 * ditetapkan kepala sekolah; selain itu data lama/di luar rentang Kaldik (dikelola di menu Hari Libur).
 * Hari dalam pekan yang bukan hari sekolah menurut Kaldik yang berlaku (mis. Sabtu pada sekolah 5 hari) juga
 * dianggap libur oleh namaPada(), sehingga jadwal, presensi, nilai, jurnal, ujian, dan Promes mengikutinya.
 */
class HariLibur extends Model
{
    protected $table = 'hari_libur';
    protected $fillable = ['tanggal', 'nama', 'jenis', 'perlu_cek', 'id_kaldik'];
    protected $casts = ['tanggal' => 'date:Y-m-d', 'perlu_cek' => 'boolean'];

    public const JENIS = ['NASIONAL' => 'Libur nasional', 'CUTI_BERSAMA' => 'Cuti bersama', 'SEKOLAH' => 'Libur sekolah'];
    private const KUNCI = 'hari_libur_peta';
    private const KUNCI_PEKAN = 'kaldik_pekan_berlaku';
    private const HARI = [1 => 'Senin', 2 => 'Selasa', 3 => 'Rabu', 4 => 'Kamis', 5 => 'Jumat', 6 => 'Sabtu', 7 => 'Minggu'];

    /** Peta tanggal (Y-m-d) → nama libur; disimpan di cache dan dibersihkan setiap kali data berubah. */
    public static function peta(): array
    {
        return Cache::rememberForever(self::KUNCI, fn() => static::query()->get(['tanggal', 'nama'])
            ->mapWithKeys(fn($h) => [$h->tanggal->format('Y-m-d') => $h->nama])->all());
    }

    /**
     * Rentang Kaldik yang berlaku (versi terakhir yang ditetapkan) beserta hari sekolahnya.
     * @return array<int, array{mulai: string, selesai: string, hari: int[], tahun_ajaran: string}>
     */
    public static function pekanBerlaku(): array
    {
        return Cache::rememberForever(self::KUNCI_PEKAN, function () {
            if (!Schema::hasTable('kaldik_versi')) return [];
            return KaldikVersi::query()->whereIn('id', KaldikVersi::query()->selectRaw('max(id)')->groupBy('id_kaldik'))->get(['isi'])
                ->map(fn($v) => [
                    'mulai' => $v->isi['rentang'][0] ?? null, 'selesai' => $v->isi['rentang'][1] ?? null,
                    'hari' => array_map('intval', $v->isi['kaldik']['hari_sekolah'] ?? [1, 2, 3, 4, 5, 6]),
                    'tahun_ajaran' => $v->isi['kaldik']['tahun_ajaran'] ?? '',
                ])->filter(fn($r) => $r['mulai'] && $r['selesai'])->sortBy('mulai')->values()->all();
        });
    }

    /** Nama alasan bila hari dalam pekan $tanggal bukan hari sekolah menurut Kaldik yang berlaku (Minggu tidak termasuk). */
    public static function liburPekan(CarbonInterface $tanggal): ?string
    {
        if ($tanggal->isSunday()) return null;
        $t = $tanggal->format('Y-m-d');
        foreach (self::pekanBerlaku() as $r) {
            if ($t < $r['mulai'] || $t > $r['selesai']) continue;
            return in_array($tanggal->dayOfWeekIso, $r['hari'], true) ? null : self::HARI[$tanggal->dayOfWeekIso] . ', bukan hari sekolah menurut Kaldik ' . $r['tahun_ajaran'];
        }
        return null;
    }

    /** Nama libur pada tanggal itu: hari libur terdaftar, atau hari dalam pekan yang bukan hari sekolah. */
    public static function namaPada(CarbonInterface $tanggal): ?string
    {
        return self::peta()[$tanggal->format('Y-m-d')] ?? self::liburPekan($tanggal);
    }

    /** Rentang Kaldik (yang sudah dibuat, ditetapkan atau belum) yang memuat tanggal itu. */
    public static function kaldikPada(string $tanggal): ?Kaldik
    {
        return Kaldik::all()->first(function (Kaldik $k) use ($tanggal) {
            [$a, $b] = $k->tahun();
            return $tanggal >= "{$a}-07-01" && $tanggal <= "{$b}-06-30";
        });
    }

    public static function lupakan(): void
    {
        Cache::forget(self::KUNCI);
        Cache::forget(self::KUNCI_PEKAN);
    }

    protected static function booted(): void
    {
        static::saved(fn() => self::lupakan());
        static::deleted(fn() => self::lupakan());
    }
}
