<?php
namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Model;

class MasterPeriode extends Model {
    protected $table = 'master_periode';
    protected $primaryKey = 'id_periode';
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['id_periode', 'tahun_ajaran', 'semester', 'status_aktif', 'tanggal_mulai', 'tanggal_selesai', 'minggu_tidak_efektif', 'terkunci', 'dikunci_pada'];
    protected $casts = ['tanggal_mulai' => 'date:Y-m-d', 'tanggal_selesai' => 'date:Y-m-d', 'minggu_tidak_efektif' => 'array', 'terkunci' => 'boolean', 'dikunci_pada' => 'datetime'];

    /**
     * Rentang tanggal semester. Bila belum diisi admin, dipakai kalender pendidikan umum:
     * Ganjil pertengahan Juli–pertengahan Desember (tahun pertama), Genap awal Januari–akhir Juni (tahun kedua).
     *
     * @return array{0: Carbon, 1: Carbon, 2: bool} [mulai, selesai, bawaan?]
     */
    public function rentang(): array
    {
        if ($this->tanggal_mulai && $this->tanggal_selesai) return [$this->tanggal_mulai->copy()->startOfDay(), $this->tanggal_selesai->copy()->endOfDay(), false];
        preg_match('/(\d{4})\D+(\d{4})/', (string) $this->tahun_ajaran, $m);
        $th1 = (int) ($m[1] ?? now()->year);
        $th2 = (int) ($m[2] ?? $th1 + 1);
        return $this->semester === 'Genap'
            ? [Carbon::create($th2, 1, 1)->startOfWeek()->addWeek()->startOfDay(), Carbon::create($th2, 6, 27)->endOfDay(), true]
            : [Carbon::create($th1, 7, 1)->startOfWeek()->addWeeks(2)->startOfDay(), Carbon::create($th1, 12, 19)->endOfDay(), true];
    }

    /**
     * Rentang jurnal milik periode ini (jurnal tidak punya kolom periode): sejak tanggal mulai periode sampai sehari
     * sebelum periode berikutnya mulai, sehingga libur antarsemester ikut semester yang sedang berjalan dan tidak ada
     * jurnal yang hilang. Periode paling awal juga memuat jurnal sebelum tanggal mulainya; periode paling akhir tanpa
     * batas atas.
     *
     * @return array{0: ?string, 1: ?string} [dari, sampai] Y-m-d, null = tanpa batas
     */
    public function rentangJurnal(): array
    {
        $mulai = $this->rentang()[0];
        $semua = static::all()->map(fn($p) => $p->rentang()[0])->sort();
        $sebelum = $semua->filter(fn($m) => $m->lt($mulai));
        $sesudah = $semua->first(fn($m) => $m->gt($mulai));
        return [
            $sebelum->isEmpty() ? null : $mulai->toDateString(),
            $sesudah ? $sesudah->copy()->subDay()->toDateString() : null,
        ];
    }

    /** Saring kueri jurnal (kolom `tanggal`) ke rentangJurnal() periode ini. */
    public function batasiJurnal($query, string $kolom = 'tanggal')
    {
        [$dari, $sampai] = $this->rentangJurnal();
        return $query->when($dari, fn($q) => $q->where($kolom, '>=', $dari))->when($sampai, fn($q) => $q->where($kolom, '<=', $sampai));
    }
}
