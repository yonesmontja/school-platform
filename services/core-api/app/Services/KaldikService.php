<?php

namespace App\Services;

use App\Models\HariLibur;
use App\Models\Kaldik;
use App\Models\KaldikAgenda;
use App\Models\KaldikVersi;
use App\Models\MasterPeriode;
use App\Models\PengaturanRapor;
use App\Models\SchoolSetting;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Kalender Akademik: susun draf (dari data yang ada + agenda standar), hitung minggu & hari efektif dari salinan kerja,
 * pratinjau dampak terhadap data sekolah, tetapkan (kepala sekolah) lalu sinkron ke semester dan hari libur.
 */
class KaldikService
{
    private const BULAN = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

    // ---------------------------------------------------------------- pembuatan draf

    /** Buat draf Kaldik satu tahun ajaran dari semester & hari libur yang sudah ada; $standar menambah agenda baku (perlu dicek). */
    public function buat(string $tahunAjaran, bool $standar = true): Kaldik
    {
        return DB::transaction(function () use ($tahunAjaran, $standar) {
            $k = new Kaldik(['tahun_ajaran' => $tahunAjaran]);
            [$a, $b] = $k->tahun();
            $ganjil = $this->periode($tahunAjaran, 'Ganjil');
            $genap = $this->periode($tahunAjaran, 'Genap');
            [$gm, $gs] = $ganjil ? $ganjil->rentang() : (new MasterPeriode(['tahun_ajaran' => $tahunAjaran, 'semester' => 'Ganjil']))->rentang();
            [$pm, $ps] = $genap ? $genap->rentang() : (new MasterPeriode(['tahun_ajaran' => $tahunAjaran, 'semester' => 'Genap']))->rentang();

            $k->fill([
                'id_kaldik' => 'KDK-' . $a . '-' . $b,
                'ganjil_mulai' => $gm->format('Y-m-d'), 'ganjil_selesai' => $gs->format('Y-m-d'),
                'genap_mulai' => $pm->format('Y-m-d'), 'genap_selesai' => $ps->format('Y-m-d'),
                'hari_sekolah' => [1, 2, 3, 4, 5], 'target_minggu' => 18, 'status' => 'DRAF', 'versi' => 0,
            ])->save();

            foreach ($this->dariHariLibur($k) as $ag) $k->agenda()->create($ag);
            foreach ([$ganjil, $genap] as $p) {
                foreach ($p?->minggu_tidak_efektif ?? [] as $m) {
                    $senin = Carbon::parse($m['mulai']);
                    $k->agenda()->create(['nama' => $m['keterangan'], 'kategori' => 'LAINNYA', 'pengaruh' => 'TIDAK_EFEKTIF', 'sumber' => 'SEKOLAH',
                        'mulai' => $senin->format('Y-m-d'), 'selesai' => $senin->copy()->addDays(4)->format('Y-m-d')]);
                }
            }
            if ($standar) foreach ($this->agendaStandar($k, $ganjil, $genap) as $ag) $k->agenda()->create($ag);
            return $k->fresh('agenda');
        });
    }

    private function periode(string $ta, string $semester): ?MasterPeriode
    {
        return MasterPeriode::where('tahun_ajaran', $ta)->where('semester', $semester)->first();
    }

    /** Hari libur yang sudah ada di tahun ajaran itu → agenda (tanggal berurutan dengan nama sama digabung). */
    private function dariHariLibur(Kaldik $k): array
    {
        [$a, $b] = $k->tahun();
        $peta = ['NASIONAL' => ['LIBUR_NASIONAL', 'NASIONAL'], 'CUTI_BERSAMA' => ['CUTI_BERSAMA', 'NASIONAL'], 'SEKOLAH' => ['LIBUR_SEKOLAH', 'SEKOLAH']];
        $hasil = [];
        foreach (HariLibur::whereBetween('tanggal', ["{$a}-07-01", "{$b}-06-30"])->orderBy('tanggal')->get() as $h) {
            $tgl = $h->tanggal->format('Y-m-d');
            $akhir = $hasil ? array_key_last($hasil) : null;
            if ($akhir !== null && $hasil[$akhir]['nama'] === $h->nama && Carbon::parse($hasil[$akhir]['selesai'])->addDay()->format('Y-m-d') === $tgl) {
                $hasil[$akhir]['selesai'] = $tgl;
                continue;
            }
            [$kat, $sumber] = $peta[$h->jenis] ?? ['LIBUR_SEKOLAH', 'SEKOLAH'];
            $hasil[] = ['nama' => $h->nama, 'kategori' => $kat, 'pengaruh' => 'LIBUR', 'sumber' => $sumber, 'mulai' => $tgl, 'selesai' => $tgl, 'perlu_cek' => (bool) $h->perlu_cek];
        }
        return $hasil;
    }

    /** Agenda baku sebuah SD: hari pertama, MPLS, asesmen, class meeting, rapor, libur semester, peringatan. Ditandai perlu dicek. */
    private function agendaStandar(Kaldik $k, ?MasterPeriode $ganjil, ?MasterPeriode $genap): array
    {
        [$a, $b] = $k->tahun();
        $ag = [];
        $tambah = function (string $nama, string $kat, $mulai, $selesai = null, array $lain = []) use (&$ag, $k) {
            $m = Carbon::parse($mulai);
            $s = Carbon::parse($selesai ?? $mulai);
            if ($s->lt($m)) return;
            $ag[] = $lain + ['nama' => $nama, 'kategori' => $kat, 'pengaruh' => Kaldik::KATEGORI[$kat][1], 'sumber' => 'SEKOLAH',
                'mulai' => $m->format('Y-m-d'), 'selesai' => $s->format('Y-m-d'), 'perlu_cek' => true];
        };
        $hariKerjaSebelum = fn(Carbon $d) => $d->isWeekend() ? $d->copy()->previous(Carbon::FRIDAY) : $d->copy();

        foreach ([['Ganjil', $k->ganjil_mulai, $k->ganjil_selesai, $ganjil], ['Genap', $k->genap_mulai, $k->genap_selesai, $genap]] as [$sem, $mulai, $selesai, $p]) {
            $m = $mulai->copy();
            $s = $selesai->copy();
            $akhir = $sem === 'Ganjil' ? 'akhir semester (ASAS)' : 'akhir tahun (ASAT)';
            $tambah('Hari pertama sekolah semester ' . strtolower($sem), 'HARI_PERTAMA', $m);
            if ($sem === 'Ganjil') $tambah('Masa Pengenalan Lingkungan Sekolah (MPLS)', 'MPLS', $m, $m->copy()->addDays(4));
            $minggu = (int) floor($m->copy()->startOfWeek()->diffInWeeks($s->copy()->startOfWeek()));
            $tengah = $m->copy()->startOfWeek()->addWeeks(intdiv($minggu, 2));
            $tambah('Asesmen sumatif tengah semester (ASTS) ' . strtolower($sem), 'ASESMEN_TENGAH', $tengah, $tengah->copy()->addDays(4));
            $seninAkhir = $s->copy()->startOfWeek();
            $tambah("Asesmen sumatif {$akhir}", 'ASESMEN_AKHIR', $seninAkhir->copy()->subWeeks(2), $seninAkhir->copy()->subWeeks(2)->addDays(4));
            $tambah('Class meeting', 'CLASS_MEETING', $seninAkhir->copy()->subWeek(), $seninAkhir->copy()->subWeek()->addDays(3));
            $tglRapor = $p ? PengaturanRapor::where('id_periode', $p->id_periode)->value('tanggal_rapor') : null;
            $tambah($sem === 'Ganjil' ? 'Pembagian rapor semester ganjil' : 'Pembagian rapor & kenaikan kelas', 'PEMBAGIAN_RAPOR', $tglRapor ? Carbon::parse($tglRapor) : $hariKerjaSebelum($s));
        }
        $tambah('Libur semester ganjil', 'LIBUR_SEMESTER', $k->ganjil_selesai->copy()->addDay(), $k->genap_mulai->copy()->subDay());
        $awalBerikut = Carbon::create($b, 7, 1)->startOfWeek()->addWeeks(2);
        $tambah('Libur akhir tahun ajaran', 'LIBUR_SEMESTER', $k->genap_selesai->copy()->addDay(), $awalBerikut->copy()->subDay());
        $tambah('Hari Pekabaran Injil di Tanah Papua', 'LIBUR_DAERAH', "{$b}-02-05", null, [
            'sumber' => 'DAERAH', 'keterangan' => 'Libur daerah Papua; cocokkan dengan SK Kaldik Dinas Pendidikan Kab. Nabire / Perda sebelum ditetapkan.',
        ]);

        // Peringatan hari besar nasional (hari tetap efektif)
        foreach ([["{$a}-07-23", 'Hari Anak Nasional'], ["{$a}-10-01", 'Hari Kesaktian Pancasila'], ["{$a}-10-28", 'Hari Sumpah Pemuda'],
            ["{$a}-11-10", 'Hari Pahlawan'], ["{$a}-11-25", 'Hari Guru Nasional'], ["{$b}-05-02", 'Hari Pendidikan Nasional'], ["{$b}-05-20", 'Hari Kebangkitan Nasional']] as [$t, $n]) {
            if (!Carbon::parse($t)->isSunday()) $tambah($n, 'PERINGATAN', $t, null, ['perlu_cek' => false]);
        }
        return $ag;
    }

    // ---------------------------------------------------------------- perhitungan

    /** Rentang seluruh Kaldik: dari awal ganjil (atau agenda paling awal) sampai akhir genap (atau agenda paling akhir). */
    public function rentang(Kaldik $k, ?Collection $agenda = null): array
    {
        $agenda ??= $k->agenda;
        $mulai = collect([$k->ganjil_mulai?->format('Y-m-d')])->merge($agenda->map(fn($g) => $g->mulai->format('Y-m-d')))->filter()->min();
        $selesai = collect([$k->genap_selesai?->format('Y-m-d')])->merge($agenda->map(fn($g) => $g->selesai->format('Y-m-d')))->filter()->max();
        return [$mulai, $selesai];
    }

    private function hariSekolah(Kaldik $k): array
    {
        return array_map('intval', $k->hari_sekolah ?: [1, 2, 3, 4, 5]);
    }

    /** Tanggal libur (hari sekolah yang diliburkan) → nama, jenis hari_libur. */
    public function tanggalLibur(Kaldik $k, ?Collection $agenda = null): array
    {
        $agenda ??= $k->agenda;
        $hari = $this->hariSekolah($k);
        $jenis = ['LIBUR_NASIONAL' => 'NASIONAL', 'CUTI_BERSAMA' => 'CUTI_BERSAMA'];
        $hasil = [];
        foreach ($agenda->where('pengaruh', 'LIBUR') as $g) {
            for ($d = $g->mulai->copy(); $d->lte($g->selesai); $d->addDay()) {
                if ($d->isSunday() || !in_array($d->dayOfWeekIso, $hari, true)) continue;
                $t = $d->format('Y-m-d');
                if (isset($hasil[$t])) {
                    if (!str_contains($hasil[$t]['nama'], $g->nama)) $hasil[$t]['nama'] = mb_substr($hasil[$t]['nama'] . ' · ' . $g->nama, 0, 120);
                    if (($jenis[$g->kategori] ?? 'SEKOLAH') === 'NASIONAL') $hasil[$t]['jenis'] = 'NASIONAL';
                    continue;
                }
                $hasil[$t] = ['nama' => mb_substr($g->nama, 0, 120), 'jenis' => $jenis[$g->kategori] ?? 'SEKOLAH'];
            }
        }
        ksort($hasil);
        return $hasil;
    }

    /**
     * Minggu semester dari salinan kerja (aturan sama dengan Promes): minggu efektif bila ada ≥3 hari sekolah;
     * minggu ditandai tidak efektif bila agenda TIDAK_EFEKTIF menyisakan kurang dari 3 hari KBM.
     */
    public function mingguSemester(Kaldik $k, string $semester, ?Collection $agenda = null): array
    {
        $agenda ??= $k->agenda;
        [$awal, $akhir] = $semester === 'Ganjil' ? [$k->ganjil_mulai, $k->ganjil_selesai] : [$k->genap_mulai, $k->genap_selesai];
        if (!$awal || !$akhir) return [];
        $hari = $this->hariSekolah($k);
        $libur = $this->tanggalLibur($k, $agenda);
        $te = $agenda->where('pengaruh', 'TIDAK_EFEKTIF');
        $minggu = [];
        $ke = 0;
        for ($senin = $awal->copy()->startOfWeek(); $senin->lte($akhir); $senin->addWeek()) {
            $sekolah = 0;
            $kbm = 0;
            $nama = [];
            for ($i = 0; $i < 6; $i++) {
                $d = $senin->copy()->addDays($i);
                if ($d->lt($awal) || $d->gt($akhir) || !in_array($d->dayOfWeekIso, $hari, true)) continue;
                $t = $d->format('Y-m-d');
                if (isset($libur[$t])) continue;
                $sekolah++;
                $kena = $te->filter(fn($g) => $g->mulai->format('Y-m-d') <= $t && $g->selesai->format('Y-m-d') >= $t);
                if ($kena->isEmpty()) { $kbm++; continue; }
                foreach ($kena as $g) $nama[$g->nama] = true;
            }
            $ditandai = $nama && $kbm < ProgramAjarService::MIN_HARI_EFEKTIF ? implode(', ', array_keys($nama)) : null;
            $efektif = !$ditandai && $sekolah >= ProgramAjarService::MIN_HARI_EFEKTIF;
            $kamis = $senin->copy()->addDays(3);
            $minggu[] = [
                'mulai' => $senin->format('Y-m-d'), 'bulan' => $kamis->format('Y-m'), 'nama_bulan' => self::BULAN[$kamis->month] . ' ' . $kamis->year,
                'hari_sekolah' => $sekolah, 'hari_kbm' => $kbm, 'ditandai' => $ditandai, 'efektif' => $efektif, 'ke_efektif' => $efektif ? ++$ke : null,
            ];
        }
        return $minggu;
    }

    /** Ringkasan per semester: minggu, minggu efektif, hari efektif (KBM), rekap per bulan, peringatan target. */
    public function ringkasan(Kaldik $k, ?Collection $agenda = null): array
    {
        $agenda ??= $k->agenda;
        $hasil = [];
        foreach (['Ganjil', 'Genap'] as $sem) {
            $m = collect($this->mingguSemester($k, $sem, $agenda));
            $efektif = $m->where('efektif', true)->count();
            $hasil[$sem] = [
                'mulai' => ($sem === 'Ganjil' ? $k->ganjil_mulai : $k->genap_mulai)?->format('Y-m-d'),
                'selesai' => ($sem === 'Ganjil' ? $k->ganjil_selesai : $k->genap_selesai)?->format('Y-m-d'),
                'jumlah_minggu' => $m->count(), 'minggu_efektif' => $efektif, 'minggu_tidak_efektif' => $m->count() - $efektif,
                'hari_efektif' => $m->sum('hari_kbm'),
                'kurang_target' => $efektif < $k->target_minggu,
                'per_bulan' => $m->groupBy('bulan')->map(fn($x) => [
                    'bulan' => $x->first()['nama_bulan'], 'minggu' => $x->count(), 'efektif' => $x->where('efektif', true)->count(), 'hari_efektif' => $x->sum('hari_kbm'),
                ])->values()->all(),
                'minggu' => $m->values()->all(),
            ];
        }
        $hasil['tahun'] = [
            'minggu_efektif' => $hasil['Ganjil']['minggu_efektif'] + $hasil['Genap']['minggu_efektif'],
            'hari_efektif' => $hasil['Ganjil']['hari_efektif'] + $hasil['Genap']['hari_efektif'],
            'target' => $k->target_minggu * 2,
        ];
        return $hasil;
    }

    /** Peringatan isi salinan kerja (tidak menghalangi penetapan). */
    public function peringatan(Kaldik $k, array $ringkasan): array
    {
        $p = [];
        foreach (['Ganjil', 'Genap'] as $sem) {
            if ($ringkasan[$sem]['kurang_target']) $p[] = "Semester {$sem}: {$ringkasan[$sem]['minggu_efektif']} minggu efektif, di bawah target {$k->target_minggu} minggu.";
        }
        $n = $k->agenda->where('perlu_cek', true)->count();
        if ($n) $p[] = "{$n} agenda masih bertanda perlu dicek (perkiraan atau belum dicocokkan dengan SK Dinas).";
        if ($k->ganjil_selesai && $k->genap_mulai && $k->ganjil_selesai->gte($k->genap_mulai)) $p[] = 'Semester genap dimulai sebelum semester ganjil selesai.';
        return $p;
    }

    // ---------------------------------------------------------------- dampak & penetapan

    /** Periode semester yang dipadankan, dengan alasan bila tidak boleh diubah (semester sudah tetap). */
    private function padanan(Kaldik $k): array
    {
        $hasil = [];
        foreach (['Ganjil', 'Genap'] as $sem) {
            $p = $this->periode($k->tahun_ajaran, $sem);
            $hasil[$sem] = ['periode' => $p, 'tertutup' => $p ? PengaturanRaporService::alasanTertutup($p) : null];
        }
        return $hasil;
    }

    /** Rentang tanggal semester yang sudah tetap (tidak disentuh sinkron). */
    private function rentangTertutup(array $padanan): array
    {
        $r = [];
        foreach ($padanan as $x) {
            if ($x['periode'] && $x['tertutup']) {
                [$a, $z] = $x['periode']->rentang();
                $r[] = [$a->format('Y-m-d'), $z->format('Y-m-d')];
            }
        }
        return $r;
    }

    private static function dalam(string $t, array $rentang): bool
    {
        foreach ($rentang as [$a, $z]) if ($t >= $a && $t <= $z) return true;
        return false;
    }

    /**
     * Dampak bila salinan kerja ditetapkan: tanggal yang menjadi bukan hari sekolah beserta data yang sudah ada di sana,
     * tanggal yang kembali menjadi hari sekolah, perubahan minggu efektif semester, dan periode yang diperbarui/dilewati.
     */
    public function dampak(Kaldik $k): array
    {
        $k->loadMissing('agenda');
        [$mulai, $selesai] = $this->rentang($k);
        $padanan = $this->padanan($k);
        $tutup = $this->rentangTertutup($padanan);
        $libur = $this->tanggalLibur($k);
        $hari = $this->hariSekolah($k);

        $baru = [];
        $kembali = [];
        if ($mulai && $selesai) {
            for ($d = Carbon::parse($mulai); $d->lte(Carbon::parse($selesai)); $d->addDay()) {
                if ($d->isSunday()) continue;
                $t = $d->format('Y-m-d');
                if (self::dalam($t, $tutup)) continue;
                $nanti = $libur[$t]['nama'] ?? (!in_array($d->dayOfWeekIso, $hari, true) ? 'Bukan hari sekolah' : null);
                $kini = HariLibur::namaPada($d);
                if ($nanti && !$kini) $baru[$t] = $nanti;
                if (!$nanti && $kini) $kembali[$t] = $kini;
            }
        }

        $konflik = $this->konflik($baru);

        $ringkasan = $this->ringkasan($k);
        $semester = [];
        $program = app(ProgramAjarService::class);
        foreach ($padanan as $sem => $x) {
            $sebelum = $x['periode'] ? collect($program->kalender($x['periode']))->where('efektif', true)->count() : null;
            $semester[$sem] = [
                'id_periode' => $x['periode']?->id_periode, 'tertutup' => $x['tertutup'],
                'minggu_efektif_sebelum' => $sebelum, 'minggu_efektif_sesudah' => $ringkasan[$sem]['minggu_efektif'],
                'akan_diperbarui' => $x['periode'] && !$x['tertutup'],
            ];
        }

        return [
            'rentang' => [$mulai, $selesai],
            'jumlah_libur_baru' => count($baru), 'jumlah_kembali_sekolah' => count($kembali),
            'libur_baru' => collect($baru)->map(fn($n, $t) => ['tanggal' => $t, 'nama' => $n])->values()->take(200)->all(),
            'kembali_sekolah' => collect($kembali)->map(fn($n, $t) => ['tanggal' => $t, 'nama' => $n])->values()->all(),
            'konflik' => $konflik,
            'menghalangi' => collect($konflik)->where('menghalangi', true)->values()->all(),
            'semester' => $semester,
        ];
    }

    /**
     * Jumlah data sekolah per tanggal (nilai, presensi, jurnal, sesi jadwal yang tidak batal, sesi ujian).
     * $tanggal = daftar tanggal, atau [mulai, selesai] bila $rentang.
     */
    public function dataPada(array $tanggal, bool $rentang = false): array
    {
        if (!$tanggal) return [];
        $hitung = function (string $tabel, string $kolom, ?\Closure $saring = null) use ($tanggal, $rentang) {
            if (!Schema::hasTable($tabel)) return collect();
            $q = DB::table($tabel);
            $rentang ? $q->whereBetween(DB::raw("({$kolom})::date"), $tanggal) : $q->whereIn(DB::raw("({$kolom})::date"), $tanggal);
            if ($saring) $saring($q);
            return $q->selectRaw("to_char(({$kolom})::date, 'YYYY-MM-DD') as t, count(*) as n")->groupBy('t')->pluck('n', 't');
        };
        $data = [
            'nilai' => $hitung('trans_nilai', 'tanggal'),
            'presensi' => $hitung('trans_presensi', 'tanggal'),
            'jurnal' => $hitung('trans_jurnal', 'tanggal'),
            'jadwal' => $hitung('trans_jadwal', 'mulai', fn($q) => $q->where('status_sesi', '!=', 'Batal')),
            'ujian' => $hitung('ujian_sesi', 'mulai'),
        ];
        $hasil = [];
        foreach ($data as $jenis => $per) {
            foreach ($per as $t => $n) $hasil[$t][$jenis] = (int) $n;
        }
        ksort($hasil);
        return $hasil;
    }

    /** Tanggal (=> alasan) yang menjadi bukan hari sekolah → data yang sudah ada di sana; nilai/presensi menghalangi. */
    private function konflik(array $baru): array
    {
        $per = $this->dataPada(array_keys($baru));
        $konflik = [];
        foreach ($baru as $t => $alasan) {
            if (empty($per[$t])) continue;
            $isi = $per[$t];
            $konflik[] = ['tanggal' => $t, 'alasan' => $alasan, 'data' => $isi, 'menghalangi' => isset($isi['nilai']) || isset($isi['presensi'])];
        }
        return $konflik;
    }

    /**
     * Pratinjau satu perubahan agenda tanpa menyimpan (geser/ubah ukuran/tambah/hapus di kalender), dibandingkan dengan
     * salinan kerja saat ini: minggu & hari efektif per semester, minggu yang berubah, tanggal yang menjadi libur
     * (beserta data yang sudah ada di sana) atau kembali menjadi hari sekolah.
     * $ubah = ['id' => ?int, 'mulai', 'selesai', 'pengaruh'/'kategori'/'nama' (agenda baru), 'hapus' => bool].
     */
    public function simulasi(Kaldik $k, array $ubah): array
    {
        $k->loadMissing('agenda');
        $sebelum = $k->agenda;
        $id = $ubah['id'] ?? null;
        if ($id) {
            $sesudah = $sebelum->map(function ($g) use ($id, $ubah) {
                if ($g->id !== $id) return $g;
                if (!empty($ubah['hapus'])) return null;
                $c = clone $g;
                $c->mulai = $ubah['mulai'];
                $c->selesai = $ubah['selesai'];
                if (!empty($ubah['pengaruh'])) $c->pengaruh = $ubah['pengaruh'];
                return $c;
            })->filter()->values();
        } else {
            $sesudah = $sebelum->concat([new KaldikAgenda(['nama' => $ubah['nama'] ?? 'Agenda baru', 'kategori' => $ubah['kategori'] ?? 'LAINNYA',
                'pengaruh' => $ubah['pengaruh'] ?? Kaldik::KATEGORI[$ubah['kategori'] ?? 'LAINNYA'][1], 'mulai' => $ubah['mulai'], 'selesai' => $ubah['selesai']])]);
        }

        $rA = $this->ringkasan($k, $sebelum);
        $rB = $this->ringkasan($k, $sesudah);
        $semester = [];
        $minggu = [];
        foreach (['Ganjil', 'Genap'] as $sem) {
            $semester[$sem] = [
                'minggu_efektif_sebelum' => $rA[$sem]['minggu_efektif'], 'minggu_efektif_sesudah' => $rB[$sem]['minggu_efektif'],
                'hari_efektif_sebelum' => $rA[$sem]['hari_efektif'], 'hari_efektif_sesudah' => $rB[$sem]['hari_efektif'],
                'kurang_target' => $rB[$sem]['kurang_target'],
            ];
            $lama = collect($rA[$sem]['minggu'])->keyBy('mulai');
            foreach ($rB[$sem]['minggu'] as $m) {
                $a = $lama[$m['mulai']] ?? null;
                if ($a && ($a['efektif'] !== $m['efektif'] || $a['hari_kbm'] !== $m['hari_kbm'])) {
                    $minggu[] = ['semester' => $sem, 'mulai' => $m['mulai'], 'efektif_sebelum' => $a['efektif'], 'efektif_sesudah' => $m['efektif'],
                        'kbm_sebelum' => $a['hari_kbm'], 'kbm_sesudah' => $m['hari_kbm'], 'ditandai' => $m['ditandai']];
                }
            }
        }
        $lA = $this->tanggalLibur($k, $sebelum);
        $lB = $this->tanggalLibur($k, $sesudah);
        $baru = array_map(fn($x) => $x['nama'], array_diff_key($lB, $lA));
        $kembali = array_map(fn($x) => $x['nama'], array_diff_key($lA, $lB));
        $konflik = $this->konflik($baru);

        return [
            'semester' => $semester, 'minggu_berubah' => $minggu,
            'libur_baru' => collect($baru)->map(fn($n, $t) => ['tanggal' => $t, 'nama' => $n])->values()->all(),
            'kembali_sekolah' => collect($kembali)->map(fn($n, $t) => ['tanggal' => $t, 'nama' => $n])->values()->all(),
            'konflik' => $konflik,
            'menghalangi' => collect($konflik)->where('menghalangi', true)->values()->all(),
        ];
    }

    /** Tetapkan salinan kerja sebagai versi baru (kepala sekolah) dan sinkronkan ke sistem. */
    public function tetapkan(Kaldik $k, User $oleh, array $data, ?\App\Models\TteProfil $profilTtd = null): KaldikVersi
    {
        return DB::transaction(function () use ($k, $oleh, $data, $profilTtd) {
            $k = Kaldik::whereKey($k->id_kaldik)->lockForUpdate()->firstOrFail()->load('agenda');
            $dampak = $this->dampak($k);
            abort_if($dampak['menghalangi'], 422, 'Ada tanggal yang akan menjadi libur padahal sudah berisi nilai atau presensi: '
                . collect($dampak['menghalangi'])->pluck('tanggal')->implode(', ') . '. Ubah agenda itu terlebih dahulu.');
            $versi = $k->versi + 1;
            abort_if($versi > 1 && mb_strlen(trim((string) ($data['alasan'] ?? ''))) < 5, 422, 'Tulis alasan revisi Kaldik (minimal 5 karakter).');

            $s = SchoolSetting::first();
            $penetap = ['nama' => $s?->nama_kepsek ?: $oleh->name, 'nip' => $s?->tampilkan_nip ? $s?->nip_kepsek : null, 'ttd_url' => $s?->ttd_kepsek_url, 'akun' => $oleh->name];
            $ringkasan = $this->ringkasan($k);
            $isi = [
                'kaldik' => $k->only(['tahun_ajaran', 'ganjil_mulai', 'ganjil_selesai', 'genap_mulai', 'genap_selesai', 'hari_sekolah', 'target_minggu', 'rujukan', 'catatan']),
                'rentang' => $this->rentang($k),
                'agenda' => $k->agenda->map(fn($g) => $g->only(['nama', 'kategori', 'pengaruh', 'mulai', 'selesai', 'sumber', 'perlu_cek', 'warna', 'keterangan']))->values()->all(),
            ];
            $isi['kaldik'] = array_map(fn($v) => $v instanceof Carbon ? $v->format('Y-m-d') : $v, $isi['kaldik']);
            $isi['agenda'] = array_map(fn($g) => array_map(fn($v) => $v instanceof Carbon ? $v->format('Y-m-d') : $v, $g), $isi['agenda']);

            $v = KaldikVersi::create([
                'id_kaldik' => $k->id_kaldik, 'versi' => $versi, 'nomor_sk' => $data['nomor_sk'] ?? null,
                'tanggal_penetapan' => $data['tanggal_penetapan'] ?? now(config('app.zona_sekolah'))->toDateString(),
                'penetap' => $penetap, 'alasan' => $versi > 1 ? trim($data['alasan']) : ($data['alasan'] ?? null),
                'isi' => $isi, 'ringkasan' => collect($ringkasan)->map(fn($r) => collect($r)->except(['minggu'])->all())->all(),
                'dampak' => collect($dampak)->only(['jumlah_libur_baru', 'jumlah_kembali_sekolah', 'konflik', 'semester'])->all(),
                'ditetapkan_oleh' => $oleh->id,
            ]);
            // Tanda tangan elektronik kepala sekolah (PIN) + stempel; sidik dari isi versi yang ditetapkan
            if ($profilTtd) {
                $v->update(['id_tte' => TteService::catat($oleh, $profilTtd, 'KALDIK', "{$k->id_kaldik}|{$versi}",
                    "Kalender Akademik {$k->tahun_ajaran} versi {$versi}" . ($v->nomor_sk ? " (SK {$v->nomor_sk})" : ''),
                    hash('sha256', json_encode($isi)), ['meta' => ['versi' => $versi, 'nomor_sk' => $v->nomor_sk]])->id]);
            }
            $k->update(['versi' => $versi, 'status' => 'DITETAPKAN']);
            $sinkron = $this->sinkron($k, $ringkasan);

            AuditTrail::catat([
                'aksi' => $versi > 1 ? 'REVISI_KALDIK' : 'TETAPKAN_KALDIK', 'kategori' => 'UBAH', 'modul' => 'Kalender Akademik',
                'deskripsi' => "Menetapkan Kalender Akademik {$k->tahun_ajaran} versi {$versi}" . ($v->nomor_sk ? " (SK {$v->nomor_sk})" : '') . ($versi > 1 ? '. Alasan: ' . $v->alasan : ''),
                'meta' => ['id_kaldik' => $k->id_kaldik, 'versi' => $versi, 'sinkron' => $sinkron, 'libur_baru' => $dampak['jumlah_libur_baru'], 'kembali_sekolah' => $dampak['jumlah_kembali_sekolah']],
            ]);
            return $v->setAttribute('sinkron', $sinkron);
        });
    }

    /** Libur nasional/daerah bertanggal tetap setiap tahun (bulan-hari). Selain ini dianggap libur bergerak. */
    private const TANGGAL_TETAP = ['01-01', '05-01', '06-01', '08-17', '12-25', '02-05'];

    /**
     * Salin Kaldik ke tahun ajaran lain sebagai draf baru (sumber: versi yang berlaku, bila belum ada salinan kerjanya).
     * Semester & agenda sekolah digeser satu jumlah minggu yang sama (hari tetap sama, mis. Senin tetap Senin);
     * libur bertanggal tetap dan peringatan hari besar memakai tanggal yang sama; libur bergerak (Idulfitri, Paskah, dst.)
     * disalin ke tanggal yang sama dan ditandai perlu dicek terhadap SKB 3 Menteri, kecuali hari libur tahun itu sudah
     * ada di menu Hari Libur (dipakai yang itu). Semua agenda sekolah ditandai perlu dicek.
     */
    public function salin(Kaldik $src, string $tahunAjaran): Kaldik
    {
        return DB::transaction(function () use ($src, $tahunAjaran) {
            $v = self::berlakuUntuk($src->tahun_ajaran);
            $asal = $v ? $this->dariVersi($v) : $src->loadMissing('agenda');
            $k = new Kaldik(['tahun_ajaran' => $tahunAjaran]);
            [$a, $b] = $k->tahun();
            $n = $a - $src->tahun()[0];
            abort_if($n < 1, 422, 'Kaldik hanya bisa disalin ke tahun ajaran sesudahnya.');

            // Satu pergeseran untuk semua tanggal sekolah: kelipatan 7 hari yang paling dekat dengan n tahun
            $acuan = $asal->ganjil_mulai->copy();
            $minggu = (int) round($acuan->diffInDays($acuan->copy()->addYears($n)) / 7);
            $geser = fn($d) => Carbon::parse($d)->addWeeks($minggu);
            $tahunDepan = fn($d) => Carbon::parse($d)->addYears($n);

            $k->fill([
                'id_kaldik' => 'KDK-' . $a . '-' . $b,
                'ganjil_mulai' => $geser($asal->ganjil_mulai)->format('Y-m-d'), 'ganjil_selesai' => $geser($asal->ganjil_selesai)->format('Y-m-d'),
                'genap_mulai' => $geser($asal->genap_mulai)->format('Y-m-d'), 'genap_selesai' => $geser($asal->genap_selesai)->format('Y-m-d'),
                'hari_sekolah' => $asal->hari_sekolah ?: [1, 2, 3, 4, 5], 'target_minggu' => $asal->target_minggu ?: 18,
                'catatan' => "Disalin dari Kaldik {$src->tahun_ajaran}" . ($v ? " versi {$v->versi}" : ' (salinan kerja)')
                    . ' pada ' . now(config('app.zona_sekolah'))->format('d-m-Y') . "; tanggal sekolah digeser {$minggu} minggu (hari tetap sama). Periksa agenda bertanda perlu dicek.",
                'status' => 'DRAF', 'versi' => 0,
            ])->save();

            // Hari libur tahun tujuan yang sudah ada di menu Hari Libur diutamakan
            $hl = $this->dariHariLibur($k);
            $namaHl = collect($hl)->map(fn($x) => mb_strtolower(trim($x['nama'])))->flip();
            foreach ($hl as $x) $k->agenda()->create($x);

            $batasA = "{$a}-06-01";
            $batasZ = "{$b}-07-31";
            $dilewati = 0;
            foreach ($asal->agenda as $g) {
                $md = $g->mulai->format('m-d');
                $nasional = in_array($g->kategori, ['LIBUR_NASIONAL', 'CUTI_BERSAMA', 'LIBUR_DAERAH'], true);
                $tetap = $g->kategori === 'PERINGATAN' || ($nasional && $g->kategori !== 'CUTI_BERSAMA' && in_array($md, self::TANGGAL_TETAP, true));
                if ($nasional && isset($namaHl[mb_strtolower(trim($g->nama))])) continue; // sudah ada dari Hari Libur
                $data = ['nama' => $g->nama, 'kategori' => $g->kategori, 'pengaruh' => $g->pengaruh, 'sumber' => $g->sumber ?: 'SEKOLAH', 'warna' => $g->warna, 'keterangan' => $g->keterangan];
                if ($tetap) {
                    [$m, $z] = [$tahunDepan($g->mulai), $tahunDepan($g->selesai)];
                    if ($g->kategori === 'PERINGATAN' && $m->isSunday()) continue;
                    $data['perlu_cek'] = false;
                } elseif ($nasional) {
                    [$m, $z] = [$tahunDepan($g->mulai), $tahunDepan($g->selesai)];
                    $data['perlu_cek'] = true;
                    $data['keterangan'] = mb_substr("Libur bergerak: tanggal tahun lalu {$g->mulai->format('d-m-Y')}. Sesuaikan dengan SKB 3 Menteri tentang hari libur nasional dan cuti bersama {$m->year}.", 0, 1000);
                } else {
                    [$m, $z] = [$geser($g->mulai), $geser($g->selesai)];
                    $data['perlu_cek'] = true;
                }
                if ($m->format('Y-m-d') < $batasA || $z->format('Y-m-d') > $batasZ) { $dilewati++; continue; }
                $k->agenda()->create($data + ['mulai' => $m->format('Y-m-d'), 'selesai' => $z->format('Y-m-d')]);
            }

            AuditTrail::catat([
                'aksi' => 'SALIN_KALDIK', 'kategori' => 'TAMBAH', 'modul' => 'Kalender Akademik',
                'deskripsi' => "Menyalin Kalender Akademik {$src->tahun_ajaran} ke {$tahunAjaran} (draf)",
                'meta' => ['dari' => $src->id_kaldik, 'versi_sumber' => $v?->versi, 'ke' => $k->id_kaldik, 'geser_minggu' => $minggu, 'dilewati' => $dilewati],
            ]);
            return $k->fresh('agenda')->setAttribute('dilewati', $dilewati);
        });
    }

    /** Versi yang berlaku (terakhir ditetapkan) untuk tahun ajaran itu. */
    public static function berlakuUntuk(?string $tahunAjaran): ?KaldikVersi
    {
        if (!$tahunAjaran) return null;
        $id = Kaldik::where('tahun_ajaran', $tahunAjaran)->where('versi', '>', 0)->value('id_kaldik');
        return $id ? KaldikVersi::where('id_kaldik', $id)->orderByDesc('versi')->first() : null;
    }

    /** Kaldik & agenda (tidak tersimpan) sebagaimana isi versi yang ditetapkan. */
    public function dariVersi(KaldikVersi $v): Kaldik
    {
        $k = new Kaldik($v->isi['kaldik']);
        $k->setRelation('agenda', collect($v->isi['agenda'])->map(fn($g) => new KaldikAgenda($g)));
        return $k;
    }

    /** Tanggal & minggu tidak efektif satu semester dari ringkasan Kaldik. */
    private function isiPeriode(MasterPeriode $p, array $r): array
    {
        $tanda = collect($r['minggu'])->filter(fn($m) => $m['ditandai'])
            ->map(fn($m) => ['mulai' => $m['mulai'], 'keterangan' => mb_substr($m['ditandai'], 0, 120)])->values()->all();
        $p->update(['tanggal_mulai' => $r['mulai'], 'tanggal_selesai' => $r['selesai'], 'minggu_tidak_efektif' => $tanda ?: null]);
        return $tanda;
    }

    /** Semester yang dibuat/diubah di menu Semester mengikuti Kaldik yang berlaku untuk tahun ajarannya (bila belum tetap). */
    public function terapkanPeriode(MasterPeriode $p): bool
    {
        $v = self::berlakuUntuk($p->tahun_ajaran);
        if (!$v || PengaturanRaporService::alasanTertutup($p)) return false;
        $this->isiPeriode($p, $this->ringkasan($this->dariVersi($v))[$p->semester === 'Genap' ? 'Genap' : 'Ganjil']);
        return true;
    }

    /** Terapkan Kaldik yang ditetapkan ke semester (tanggal, minggu tidak efektif) dan hari_libur. Semester yang sudah tetap dilewati. */
    private function sinkron(Kaldik $k, array $ringkasan): array
    {
        $padanan = $this->padanan($k);
        $laporan = ['periode' => [], 'libur' => 0];
        foreach ($padanan as $sem => $x) {
            if (!$x['periode']) { $laporan['periode'][] = "Semester {$sem} {$k->tahun_ajaran} belum dibuat; dibaca saat dibuat."; continue; }
            if ($x['tertutup']) { $laporan['periode'][] = "{$sem}: dilewati ({$x['tertutup']})"; continue; }
            $tanda = $this->isiPeriode($x['periode'], $ringkasan[$sem]);
            $laporan['periode'][] = "{$sem}: {$ringkasan[$sem]['mulai']} s.d. {$ringkasan[$sem]['selesai']}, " . count($tanda) . ' minggu tidak efektif';
        }

        [$mulai, $selesai] = $this->rentang($k);
        $tutup = $this->rentangTertutup($padanan);
        $libur = collect($this->tanggalLibur($k))->reject(fn($x, $t) => self::dalam($t, $tutup));
        // Baris lama di rentang ini (milik Kaldik ini atau data lepas) diganti; baris Kaldik lain tidak disentuh
        $hapus = HariLibur::whereBetween('tanggal', [$mulai, $selesai])
            ->where(fn($q) => $q->whereNull('id_kaldik')->orWhere('id_kaldik', $k->id_kaldik))->get()
            ->reject(fn($h) => self::dalam($h->tanggal->format('Y-m-d'), $tutup))->pluck('id');
        HariLibur::whereIn('id', $hapus)->delete();
        $ada = HariLibur::whereIn('tanggal', $libur->keys()->all())->pluck('tanggal')->map(fn($t) => $t->format('Y-m-d'))->flip();
        $now = now();
        $baris = $libur->reject(fn($x, $t) => isset($ada[$t]))->map(fn($x, $t) => [
            'tanggal' => $t, 'nama' => $x['nama'], 'jenis' => $x['jenis'], 'perlu_cek' => false, 'id_kaldik' => $k->id_kaldik, 'created_at' => $now, 'updated_at' => $now,
        ])->values()->all();
        foreach (array_chunk($baris, 200) as $c) HariLibur::insert($c);
        HariLibur::lupakan();
        $laporan['libur'] = count($baris);
        return $laporan;
    }
}
