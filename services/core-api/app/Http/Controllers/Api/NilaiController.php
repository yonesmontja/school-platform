<?php

namespace App\Http\Controllers\Api;

use App\Services\RiwayatRombel;

use App\Rules\BukanHariMinggu;
use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\MasterIndikator;
use App\Models\MasterMBK;
use App\Models\MasterMateri;
use App\Models\MasterPeriode;
use App\Models\Student;
use App\Models\Subject;
use App\Models\Teacher;
use App\Models\TransJadwal;
use App\Models\TransNilai;
use App\Models\TransNilaiIndikator;
use App\Models\TransRencanaRemedial;
use App\Models\User;
use Illuminate\Support\Carbon;
use App\Services\LampiranJadwalService;
use App\Services\RemedialService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class NilaiController extends Controller
{
    private const DIMENSI = ['S', 'T', 'N', 'K', 'M'];
    private const RELASI = ['siswa', 'mapel', 'jenis', 'materi.kategori', 'guru:id_guru,nama_guru', 'pengisi:id,name,id_guru', 'rencana.pembuat:id,name,id_guru', 'nilaiIndikator.indikator:id_indikator,deskripsi', 'rencana.nilaiRemedial:id_nilai,id_rencana,nilai,tanggal', 'rencana.jadwal:id_jadwal,mulai,selesai,id_ruangan,status_sesi,lampiran_url,lampiran_nama', 'rencanaAsal:id_rencana,opsi_tindakan,id_nilai_asal'];
    private const META = ['id_kelas', 'id_mapel', 'id_periode', 'id_jenis', 'id_materi'];

    public function getFilters(Request $request)
    {
        $user = $request->user();
        return response()->json([
            'periodes' => MasterPeriode::orderByDesc('tahun_ajaran')->orderBy('semester')->get(),
            'classes' => Classes::untukPengguna($request->user())->orderBy('nama_kelas')->get(),
            // Guru hanya melihat mapel yang diampunya
            'subjects' => Subject::with('guru')
                ->when($user->isGuru(), fn($q) => $q->whereIn('id_mapel', $user->mapelDiampu()))
                ->orderBy('nama_mapel')->get(),
            'mbks' => MasterMBK::orderBy('kategori_penilaian')->get(),
            'opsi_remedial' => TransRencanaRemedial::OPSI,
            'saran' => $this->saranDariJadwal($user),
        ]);
    }

    /**
     * Kelas, mapel & materi yang disarankan untuk guru dari jadwalnya hari ini: sesi yang sedang berjalan,
     * lalu sesi terakhir yang sudah lewat, lalu sesi berikutnya.
     */
    private function saranDariJadwal($user): ?array
    {
        if (!$user->id_guru) return null;
        $sekarang = now(config('app.zona_sekolah'))->format('Y-m-d H:i:s');
        $jadwal = TransJadwal::where('id_guru', $user->id_guru)
            ->whereNotNull('id_kelas')->whereNotNull('id_mapel')
            ->whereDate('mulai', substr($sekarang, 0, 10))
            ->orderBy('mulai')->get(['id_kelas', 'id_mapel', 'id_materi', 'mulai', 'selesai']);
        if ($jadwal->isEmpty()) return null;

        $kini = fn($j) => $j->mulai->format('Y-m-d H:i:s') <= $sekarang;
        $pilih = $jadwal->filter($kini)->last() ?? $jadwal->first();

        return $pilih->only(['id_kelas', 'id_mapel', 'id_materi']) + ['mulai' => $pilih->mulai->format('H:i')];
    }

    public function getMateriByContext(Request $request)
    {
        // Indikator aktif ditawarkan saat menilai; yang nonaktif tetap terbaca lewat lembar nilai bila pernah dipakai
        // sumber.mapel: materi mapel gabungan (PJOK) yang disalin dari mapel lain ditandai asalnya
        $query = MasterMateri::with(['kategori', 'indikator' => fn($q) => $q->where('aktif', true), 'sumber:id_materi,id_mapel', 'sumber.mapel:id_mapel,nama_mapel']);

        if ($request->filled('id_mapel')) $query->where('id_mapel', $request->id_mapel);
        // Materi tanpa kelas/periode berlaku umum untuk semua kelas/periode
        foreach (['id_kelas', 'id_periode'] as $kolom) {
            if ($request->filled($kolom)) {
                $query->where(fn($q) => $q->where($kolom, $request->$kolom)->orWhereNull($kolom));
            }
        }

        return response()->json(['data' => $query->orderBy('nama_materi')->get()]);
    }

    /**
     * Riwayat nilai satu kelas pada satu periode.
     */
    public function index(Request $request)
    {
        $request->validate([
            'id_kelas' => 'required|exists:classes,id_kelas',
            'id_periode' => 'required|exists:master_periode,id_periode',
        ]);

        $user = $request->user();
        $data = TransNilai::with(self::RELASI)
            ->where('id_kelas', $request->id_kelas)
            ->when($user->isGuru(), fn($q) => $q->whereIn('id_mapel', $user->mapelDiampu()))
            ->where('id_periode', $request->id_periode)
            ->orderByDesc('tanggal')
            ->orderByDesc('updated_at')
            ->get();

        return response()->json(['data' => $data]);
    }

    /**
     * Ringkasan untuk guru sebelum menilai/mengimpor (kelas + mapel + periode): penilaian terakhir beserta
     * materi & indikatornya, progres capaian per materi dan per indikator, serta siswa yang perlu perhatian.
     * Capaian memakai nilai efektif seperti rapor: nilai yang sudah diremedial digantikan nilai remedialnya,
     * dan asesmen diagnostik tidak dihitung.
     */
    public function ringkasan(Request $request)
    {
        $request->validate([
            'id_kelas' => 'required|exists:classes,id_kelas',
            'id_mapel' => 'required|exists:subjects,id_mapel',
            'id_periode' => 'required|exists:master_periode,id_periode',
        ]);
        $this->cekMapel($request, $request->id_mapel);
        $meta = $request->only(['id_kelas', 'id_mapel', 'id_periode']);
        $kkm = (float) (Subject::find($request->id_mapel)?->kkm ?? 75);
        $siswa = RiwayatRombel::anggota($request->id_kelas, $request->id_periode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa']);
        $jumlahSiswa = $siswa->count();
        $diagnostik = TransNilai::jenisDiagnostik();

        $semua = TransNilai::with([
                'jenis:id_jenis,kategori_penilaian,jenis_asesmen',
                'materi:id_materi,nama_materi,id_kategori', 'materi.kategori:id_kategori,nama_kategori',
                'nilaiIndikator.indikator:id_indikator,deskripsi,urutan,id_materi',
                'rencana:id_rencana,id_nilai_asal',
            ])
            ->where($meta)->whereIn('id_siswa', $siswa->pluck('id_siswa'))
            ->orderBy('tanggal')->get();
        $normal = $semua->where('tipe_nilai', 'NORMAL');

        // Penilaian terakhir: satu sesi = tanggal + jenis + materi (seperti satu lembar Input Nilai)
        $sesi = $normal->groupBy(fn($n) => substr($n->tanggal, 0, 10) . '|' . $n->id_jenis . '|' . $n->id_materi)
            ->map(function ($g) use ($kkm, $jumlahSiswa, $diagnostik) {
                $n = $g->first();
                $nilai = $g->map(fn($x) => (float) $x->nilai);
                $isDiag = in_array($n->id_jenis, $diagnostik, true);
                return [
                    'tanggal' => substr($n->tanggal, 0, 10),
                    'id_jenis' => $n->id_jenis, 'jenis' => $n->jenis?->kategori_penilaian, 'diagnostik' => $isDiag,
                    'id_materi' => $n->id_materi, 'materi' => $n->materi?->nama_materi,
                    'indikator' => $g->flatMap(fn($x) => $x->nilaiIndikator)->pluck('indikator')->filter()->unique('id_indikator')
                        ->sortBy('urutan')->pluck('deskripsi')->values(),
                    'dinilai' => $g->count(), 'jumlah_siswa' => $jumlahSiswa,
                    'rata' => round($nilai->avg(), 2),
                    'di_bawah_kkm' => $isDiag ? 0 : $nilai->filter(fn($v) => $v < $kkm)->count(),
                    // Siswa di bawah KKM yang belum punya rencana tindak lanjut
                    'belum_ditindak' => $isDiag ? 0 : $g->filter(fn($x) => (float) $x->nilai < $kkm && !$x->rencana)->count(),
                    'diubah' => $g->max('updated_at')?->toIso8601String(),
                ];
            })->sortByDesc(fn($x) => $x['tanggal'] . ($x['diubah'] ?? ''))->values();

        // Nilai efektif (seperti rapor): tanpa diagnostik, nilai asal yang sudah diremedial digantikan nilai remedialnya
        $rencanaKeAsal = $normal->filter(fn($n) => $n->rencana)->mapWithKeys(fn($n) => [$n->rencana->id_rencana => $n->id_nilai]);
        $tergantikan = $semua->where('tipe_nilai', 'REMEDIAL')->map(fn($r) => $rencanaKeAsal[$r->id_rencana] ?? null)->filter()->flip();
        $efektif = $semua->reject(fn($n) => in_array($n->id_jenis, $diagnostik, true) || isset($tergantikan[$n->id_nilai]));

        $materiKonteks = MasterMateri::with(['kategori:id_kategori,nama_kategori', 'indikator' => fn($q) => $q->orderBy('urutan')->orderBy('created_at')])
            ->where('id_mapel', $request->id_mapel)
            ->where(fn($q) => $q->where('id_kelas', $request->id_kelas)->orWhereNull('id_kelas'))
            ->where(fn($q) => $q->where('id_periode', $request->id_periode)->orWhereNull('id_periode'))
            ->get();
        $idMateri = $materiKonteks->pluck('id_materi')->merge($semua->pluck('id_materi'))->filter()->unique();

        $materi = $idMateri->map(function ($id) use ($materiKonteks, $semua, $efektif, $normal, $kkm, $jumlahSiswa, $siswa, $diagnostik) {
            $m = $materiKonteks->firstWhere('id_materi', $id) ?? $semua->firstWhere('id_materi', $id)?->materi;
            $perSiswa = $efektif->where('id_materi', $id)->groupBy('id_siswa')->map(fn($g) => round($g->avg(fn($x) => (float) $x->nilai), 2));

            // Indikator: nilai terbaru tiap siswa (nilai remedial menimpa nilai asal pada tanggal yang sama)
            $nilaiInd = [];
            $urut = $semua->where('id_materi', $id)->reject(fn($n) => in_array($n->id_jenis, $diagnostik, true))
                ->sortBy(fn($n) => substr($n->tanggal, 0, 10) . ($n->tipe_nilai === 'REMEDIAL' ? '1' : '0'));
            $daftar = collect($m?->indikator ?? [])->mapWithKeys(fn($i) => [$i->id_indikator => ['id_indikator' => $i->id_indikator, 'deskripsi' => $i->deskripsi, 'aktif' => (bool) $i->aktif]]);
            foreach ($urut as $n) {
                foreach ($n->nilaiIndikator as $ni) {
                    $nilaiInd[$ni->id_indikator][$n->id_siswa] = (float) $ni->nilai;
                    if (!$daftar->has($ni->id_indikator) && $ni->indikator) {
                        $daftar[$ni->id_indikator] = ['id_indikator' => $ni->id_indikator, 'deskripsi' => $ni->indikator->deskripsi, 'aktif' => false];
                    }
                }
            }
            $sesiMateri = $normal->where('id_materi', $id);

            return [
                'id_materi' => $id,
                'materi' => $m?->nama_materi,
                'kategori' => $m?->kategori?->nama_kategori,
                'jumlah_sesi' => $sesiMateri->map(fn($n) => substr($n->tanggal, 0, 10) . '|' . $n->id_jenis)->unique()->count(),
                'terakhir' => $sesiMateri->isEmpty() ? null : $sesiMateri->max(fn($n) => substr($n->tanggal, 0, 10)),
                'dinilai' => $perSiswa->count(),
                'jumlah_siswa' => $jumlahSiswa,
                'rata' => $perSiswa->isEmpty() ? null : round($perSiswa->avg(), 2),
                'tuntas' => $perSiswa->filter(fn($v) => $v >= $kkm)->count(),
                'belum_tuntas' => $siswa->filter(fn($s) => isset($perSiswa[$s->id_siswa]) && $perSiswa[$s->id_siswa] < $kkm)
                    ->map(fn($s) => ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'nilai' => $perSiswa[$s->id_siswa]])
                    ->sortBy('nilai')->values(),
                'indikator' => $daftar->values()->map(function ($i) use ($nilaiInd, $kkm) {
                    $v = collect($nilaiInd[$i['id_indikator']] ?? []);
                    return $i + ['dinilai' => $v->count(), 'rata' => $v->isEmpty() ? null : round($v->avg(), 2), 'tuntas' => $v->filter(fn($x) => $x >= $kkm)->count()];
                })->values(),
            ];
        })->sortByDesc(fn($m) => ($m['terakhir'] ?? '0000-00-00') . '|' . $m['materi'])->values();

        // Siswa dengan rata-rata efektif mapel di bawah KKM, terendah lebih dulu
        $rataSiswa = $efektif->groupBy('id_siswa')->map(fn($g) => round($g->avg(fn($x) => (float) $x->nilai), 2));
        $perhatian = $siswa->filter(fn($s) => isset($rataSiswa[$s->id_siswa]) && $rataSiswa[$s->id_siswa] < $kkm)
            ->map(fn($s) => [
                'id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'rata' => $rataSiswa[$s->id_siswa],
                'materi_belum_tuntas' => $materi->filter(fn($m) => $m['belum_tuntas']->contains('id_siswa', $s->id_siswa))->count(),
            ])->sortBy('rata')->values();

        return response()->json([
            'kkm' => $kkm,
            'jumlah_siswa' => $jumlahSiswa,
            'ringkas' => [
                'jumlah_sesi' => $sesi->count(),
                'materi_dinilai' => $materi->where('dinilai', '>', 0)->count(),
                'materi_total' => $materi->count(),
                'rata' => $rataSiswa->isEmpty() ? null : round($rataSiswa->avg(), 2),
                'siswa_tuntas' => $rataSiswa->filter(fn($v) => $v >= $kkm)->count(),
                'siswa_dinilai' => $rataSiswa->count(),
                'remedial_terbuka' => TransRencanaRemedial::whereHas('nilaiAsal', fn($q) => $q->where($meta))->doesntHave('nilaiRemedial')->count(),
            ],
            'sesi_terakhir' => $sesi->take(6)->values(),
            'materi' => $materi,
            'perhatian' => $perhatian->take(8)->values(),
        ]);
    }

    private function rulesMeta(): array
    {
        return [
            'id_kelas' => 'required|exists:classes,id_kelas',
            'id_mapel' => 'required|exists:subjects,id_mapel',
            'id_periode' => 'required|exists:master_periode,id_periode',
            'id_jenis' => 'required|exists:master_mbk,id_jenis',
            'id_materi' => 'required|exists:master_materi,id_materi',
        ];
    }

    /**
     * Lembar nilai reguler: seluruh siswa kelas beserta nilai yang tercatat pada kombinasi penilaian + tanggal ini.
     * Tanggal berbeda berarti penilaian berbeda (mis. ulangan harian minggu 1 dan minggu 2 untuk materi yang sama).
     */
    public function getStudentsWithNilai(Request $request)
    {
        $request->validate($this->rulesMeta() + ['tanggal' => 'required|date']);
        $this->cekMapel($request, $request->id_mapel);
        $meta = $request->only(self::META);

        $students = RiwayatRombel::anggota($request->id_kelas, $request->id_periode)
            ->orderBy('nama_siswa')
            ->get(['id_siswa', 'nisn', 'nama_siswa']);

        $existing = $this->queryPenilaian($meta, $request->tanggal)
            ->with('rencana.nilaiRemedial:id_nilai,id_rencana,nilai,tanggal', 'rencana.jadwal:id_jadwal,mulai,selesai,id_ruangan,status_sesi,lampiran_url,lampiran_nama', 'nilaiIndikator')
            ->whereIn('id_siswa', $students->pluck('id_siswa'))
            ->get()
            ->keyBy('id_siswa');

        // Tanggal lain yang sudah punya nilai untuk kombinasi ini, agar guru bisa berpindah antar-penilaian
        $tanggalTersedia = $this->queryPenilaian($meta)
            ->selectRaw('tanggal, COUNT(*) as jumlah')
            ->groupBy('tanggal')->orderByDesc('tanggal')->get()
            ->map(fn($t) => ['tanggal' => substr($t->tanggal, 0, 10), 'jumlah' => (int) $t->jumlah]);

        // Indikator yang sudah dinilai pada sesi ini (termasuk yang kini nonaktif), urut sesuai susunan materi
        $idTerpakai = $existing->flatMap(fn($n) => $n->nilaiIndikator->pluck('id_indikator'))->unique();
        $indikatorSesi = MasterIndikator::whereIn('id_indikator', $idTerpakai)->orderBy('urutan')->orderBy('created_at')
            ->get(['id_indikator', 'deskripsi', 'aktif', 'urutan']);

        return response()->json([
            'tanggal_tersedia' => $tanggalTersedia,
            'indikator_sesi' => $indikatorSesi,
            'students' => $students->map(function ($s) use ($existing) {
                $n = $existing[$s->id_siswa] ?? null;
                return [
                    'id_siswa' => $s->id_siswa,
                    'nisn' => $s->nisn,
                    'nama_siswa' => $s->nama_siswa,
                    'id_nilai' => $n?->id_nilai,
                    'nilai' => $n ? (float) $n->nilai : null,
                    'tanggal' => $n?->tanggal,
                    // Dasar pembanding kiriman offline: nilai yang diubah orang lain sesudahnya dianggap bentrok
                    'diperbarui' => $n?->updated_at?->toISOString(),
                    'rencana' => $n?->rencana,
                    'nilai_indikator' => $n ? $n->nilaiIndikator->mapWithKeys(fn($i) => [$i->id_indikator => (float) $i->nilai]) : (object) [],
                    // Poin STNKM per IKTP {id_indikator: {S,T,N,K,M}} (hanya indikator yang poinnya tercatat)
                    'poin_indikator' => $this->poinPerIndikator($n),
                    // Poin STNKM tersimpan; metode MANUAL berarti diisi guru sendiri (bukan dihitung dari bobot)
                    'metode_stnkm' => $n?->metode_stnkm,
                    'poin' => $n ? ['S' => (float) $n->poin_S, 'T' => (float) $n->poin_T, 'N' => (float) $n->poin_N, 'K' => (float) $n->poin_K, 'M' => (float) $n->poin_M] : null,
                ];
            }),
        ]);
    }

    /**
     * Lembar remedial: siswa yang punya rencana tindak lanjut pada kombinasi penilaian ini,
     * beserta nilai asal dan nilai remedial yang sudah tercatat.
     */
    public function getRemedial(Request $request)
    {
        $request->validate($this->rulesMeta());
        $this->cekMapel($request, $request->id_mapel);
        $meta = $request->only(self::META);

        $data = TransRencanaRemedial::with([
                'siswa:id_siswa,nisn,nama_siswa',
                'nilaiAsal:id_nilai,nilai,tanggal,tipe_nilai',
                'nilaiAsal.nilaiIndikator.indikator:id_indikator,deskripsi,urutan,aktif',
                'nilaiRemedial:id_nilai,id_rencana,nilai,tanggal',
                'nilaiRemedial.nilaiIndikator',
                'jadwal:id_jadwal,mulai,selesai,id_ruangan,status_sesi,lampiran_url,lampiran_nama',
            ])
            ->whereHas('nilaiAsal', fn($q) => $q->where($meta))
            ->orderBy('status')->orderBy('tanggal_rencana')
            ->get();

        return response()->json(['data' => $data]);
    }

    /**
     * Simpan lembar nilai. Nilai NORMAL: satu siswa satu nilai per kombinasi penilaian + tanggal;
     * menyimpan ulang pada tanggal yang sama memperbarui nilainya.
     * Nilai REMEDIAL menautkan diri ke rencana tindak lanjut siswa (id_rencana, atau rencana terbuka
     * pada kombinasi ini bila tidak disebut, mis. dari import Excel) lalu menuntaskan rencana itu.
     * Metode MANUAL (import Excel) memakai poin STNKM dari file apa adanya.
     */
    public function saveBatch(Request $request)
    {
        $request->validate($this->rulesMeta() + [
            'tanggal' => ['required', 'date', new BukanHariMinggu],
            'metode_stnkm' => 'nullable|in:OTOMATIS,MANUAL',
            'tipe_nilai' => ['nullable', Rule::in(['NORMAL', 'REMEDIAL'])],
            'records' => 'required|array|min:1',
            'records.*.id_siswa' => 'required|exists:students,id_siswa',
            'records.*.tipe_nilai' => ['nullable', Rule::in(['NORMAL', 'REMEDIAL'])],
            'records.*.id_rencana' => 'nullable|exists:trans_rencana_remedial,id_rencana',
            // Nilai per indikator {id_indikator: 0-100}; bila diisi, nilai materi = rata-ratanya
            'records.*.nilai_indikator' => 'nullable|array',
            'records.*.nilai_indikator.*' => 'numeric|between:0,100',
            // Poin STNKM per IKTP {id_indikator: {S,T,N,K,M}} untuk metode MANUAL pada materi ber-IKTP. Aspek yang kosong
            // berarti tidak dinilai pada indikator itu (minimal satu aspek); nilai IKTP = rata-rata aspek yang diisi,
            // poin materi per dimensi = rata-rata dari IKTP yang menilai dimensi itu
            'records.*.poin_indikator' => 'nullable|array',
            'records.*.poin_indikator.*' => 'array',
            'records.*.poin_indikator.*.S' => 'nullable|numeric|between:0,100',
            'records.*.poin_indikator.*.T' => 'nullable|numeric|between:0,100',
            'records.*.poin_indikator.*.N' => 'nullable|numeric|between:0,100',
            'records.*.poin_indikator.*.K' => 'nullable|numeric|between:0,100',
            'records.*.poin_indikator.*.M' => 'nullable|numeric|between:0,100',
            'records.*.nilai' => 'required_without_all:records.*.nilai_indikator,records.*.poin_indikator|nullable|numeric|between:0,100',
            'records.*.poin_S' => 'nullable|numeric',
            'records.*.poin_T' => 'nullable|numeric',
            'records.*.poin_N' => 'nullable|numeric',
            'records.*.poin_K' => 'nullable|numeric',
            'records.*.poin_M' => 'nullable|numeric',
            // Kiriman offline: {id_siswa: updated_at saat lembar dibuka | null bila belum ada nilai}
            'dasar' => 'nullable|array',
            'dasar.*' => 'nullable|date',
            'paksa' => 'nullable|boolean',
        ]);

        $this->cekMapel($request, $request->id_mapel);
        $meta = $request->only(self::META);
        $tipeBawaan = $request->input('tipe_nilai', 'NORMAL');

        // Indikator yang dinilai harus milik materi penilaian ini
        $metode = $request->input('metode_stnkm', 'OTOMATIS');
        if ($metode !== 'MANUAL' && collect($request->records)->contains(fn($r) => !empty($r['poin_indikator']))) {
            return response()->json(['message' => 'Poin STNKM per indikator hanya dipakai pada metode STNKM manual.'], 422);
        }
        // STNKM manual pada materi ber-IKTP: nilai IKTP selalu dihitung dari kelima poinnya, jadi poin per IKTP wajib
        if ($metode === 'MANUAL' && collect($request->records)->contains(fn($r) => !empty($r['nilai_indikator']) && empty($r['poin_indikator']))) {
            return response()->json(['message' => 'Dengan STNKM manual, isi poin S, T, N, K, M untuk setiap indikator yang dinilai.'], 422);
        }
        $tanpaAspek = collect($request->records)->contains(fn($r) => collect($r['poin_indikator'] ?? [])
            ->contains(fn($p) => collect(self::DIMENSI)->every(fn($d) => !isset($p[$d]) || $p[$d] === '')));
        if ($tanpaAspek) {
            return response()->json(['message' => 'Setiap indikator yang dinilai harus punya minimal satu poin S, T, N, K, atau M.'], 422);
        }
        $idIndikator = collect($request->records)->flatMap(fn($r) => [...array_keys($r['nilai_indikator'] ?? []), ...array_keys($r['poin_indikator'] ?? [])])->unique();
        $asing = $idIndikator->diff(MasterIndikator::where('id_materi', $meta['id_materi'])->whereIn('id_indikator', $idIndikator)->pluck('id_indikator'));
        if ($asing->isNotEmpty()) {
            return response()->json(['message' => 'Ada indikator yang bukan milik materi ini: ' . $asing->implode(', ')], 422);
        }

        $records = collect($request->records)->map(function ($r) use ($tipeBawaan) {
            $r += ['tipe_nilai' => $tipeBawaan];
            $r['nilai_indikator'] = array_map('floatval', $r['nilai_indikator'] ?? []);
            // Hanya aspek yang diisi yang disimpan; aspek kosong = tidak dinilai pada indikator itu
            $r['poin_indikator'] = collect($r['poin_indikator'] ?? [])
                ->map(fn($p) => collect(self::DIMENSI)->filter(fn($d) => isset($p[$d]) && $p[$d] !== '')
                    ->mapWithKeys(fn($d) => [$d => round((float) $p[$d], 2)])->all())->all();
            if ($r['poin_indikator']) {
                $r['nilai_indikator'] = array_map(fn($p) => round(array_sum($p) / count($p), 2), $r['poin_indikator']);
            }
            if ($r['nilai_indikator']) {
                $r['nilai'] = round(array_sum($r['nilai_indikator']) / count($r['nilai_indikator']), 2);
            }
            return $r;
        });
        if ($records->contains(fn($r) => !isset($r['nilai']))) {
            return response()->json(['message' => 'Setiap siswa harus punya nilai atau minimal satu nilai indikator.'], 422);
        }
        [$remedial, $normal] = $records->partition(fn($r) => $r['tipe_nilai'] === 'REMEDIAL');

        $idSiswa = $records->pluck('id_siswa')->unique();
        $bukanAnggota = $idSiswa->diff(RiwayatRombel::anggota($meta['id_kelas'], $meta['id_periode'] ?? null)->whereIn('id_siswa', $idSiswa)->pluck('id_siswa'));
        if ($bukanAnggota->isNotEmpty()) {
            return response()->json(['message' => 'Ada siswa yang bukan anggota kelas ini.'], 422);
        }
        if ($normal->pluck('id_siswa')->duplicates()->isNotEmpty()) {
            return response()->json(['message' => 'Satu siswa hanya boleh punya satu nilai reguler per tanggal penilaian.'], 422);
        }

        // Cocokkan setiap nilai remedial dengan rencana tindak lanjutnya
        $rencanaRemedial = [];
        foreach ($remedial as $i => $rec) {
            $rencana = $this->cariRencana($rec, $meta);
            if (!$rencana) {
                $nama = Student::find($rec['id_siswa'])?->nama_siswa ?? $rec['id_siswa'];
                return response()->json(['message' => "{$nama} belum punya rencana tindak lanjut untuk penilaian ini, jadi nilai remedialnya tidak dapat dicatat."], 422);
            }
            if (isset($rencanaRemedial[$rencana->id_rencana])) {
                return response()->json(['message' => 'Ada nilai remedial ganda untuk rencana yang sama.'], 422);
            }
            $rencanaRemedial[$rencana->id_rencana] = $rencana;
            $remedial[$i] = $rec + ['rencana' => $rencana];
        }

        $mbk = MasterMBK::find($meta['id_jenis']);
        $materi = MasterMateri::find($meta['id_materi']);
        // Guru penilai: guru pemilik akun; admin/kepsek menilai atas nama guru pengampu mapel
        $user = $request->user();
        $guruAkun = $user->id_guru && Teacher::whereKey($user->id_guru)->exists() ? $user->id_guru : null;
        $guruPengampu = Subject::find($meta['id_mapel'])?->id_guru;

        $existing = $this->queryPenilaian($meta, $request->tanggal)->whereIn('id_siswa', $normal->pluck('id_siswa'))->get()->keyBy('id_siswa');

        // Kiriman offline yang terlambat: jangan menimpa diam-diam nilai yang sudah diubah orang lain sesudah lembar dibuka
        if (is_array($request->input('dasar')) && !$request->boolean('paksa')) {
            $bentrok = $this->cariBentrok($request->input('dasar'), $normal, $existing, $request->user()->id);
            if ($bentrok) {
                return response()->json([
                    'message' => count($bentrok) . ' nilai sudah diubah di perangkat lain sejak lembar ini dibuka. Pilih timpa atau buang kiriman ini.',
                    'bentrok' => $bentrok,
                ], 409);
            }
        }
        $saved = 0; $updated = 0;

        DB::transaction(function () use ($request, $meta, $metode, $mbk, $materi, $user, $guruAkun, $guruPengampu, $existing, $normal, $remedial, &$saved, &$updated) {
            $simpan = function (array $rec, ?TransNilai $row, array $tambahan) use ($request, $meta, $metode, $mbk, $materi, $user, $guruAkun, $guruPengampu, &$saved, &$updated) {
                $nilai = (float) $rec['nilai'];
                $data = [
                    'tanggal' => $request->tanggal,
                    'nilai' => $nilai,
                    // Koreksi oleh admin/kepsek tidak mengganti guru penilai yang sudah tercatat
                    'id_guru' => $guruAkun ?? $row?->id_guru ?? $guruPengampu,
                    'diisi_oleh' => $user->id,
                    'metode_stnkm' => $metode,
                    ...match (true) {
                        // Materi ber-IKTP: poin materi = rata-rata poin IKTP per dimensi (remedial: setelah digabung dengan nilai asal)
                        $metode === 'MANUAL' && (bool) ($rec['poin_semua'] ?? $rec['poin_indikator']) => $this->rataPoin($rec['poin_semua'] ?? $rec['poin_indikator']),
                        $metode === 'MANUAL' => $this->poinManual($rec),
                        default => $this->hitungStnkm($nilai, $mbk, $materi),
                    },
                ];

                if ($row) {
                    // Salinan nilai mapel gabungan (PJOK) yang diubah gurunya berhenti mengikuti nilai materi asalnya
                    if ($row->ikut_sumber && (abs((float) $row->nilai - $nilai) >= 0.005 || $metode === 'MANUAL'
                        || ($rec['nilai_indikator'] && $rec['nilai_indikator'] != $row->nilaiIndikator->mapWithKeys(fn($i) => [$i->id_indikator => (float) $i->nilai])->all()))) {
                        $data['ikut_sumber'] = false;
                    }
                    $row->update($data);
                    $updated++;
                } else {
                    $row = TransNilai::create([
                        'id_nilai' => 'NIL-' . Str::uuid(),
                        'id_siswa' => $rec['id_siswa'],
                        ...$meta,
                        ...$data,
                        ...$tambahan,
                    ]);
                    $saved++;
                }
                // Poin per IKTP: diisi guru (manual) atau dihitung dari nilai IKTP x bobot (otomatis)
                $poinInd = $rec['poin_indikator'] ?: ($metode === 'MANUAL' ? [] : array_map(
                    fn($v) => $this->poinDimensi($this->hitungStnkm($v, $mbk, $materi)),
                    $rec['nilai_indikator'],
                ));
                $this->simpanNilaiIndikator($row, $rec['nilai_indikator'], $poinInd);
            };

            foreach ($normal as $rec) {
                $simpan($rec, $existing[$rec['id_siswa']] ?? null, ['tipe_nilai' => 'NORMAL']);
            }
            foreach ($remedial as $rec) {
                $rencana = $rec['rencana'];
                if ($rec['nilai_indikator']) {
                    // Remedial per indikator: indikator yang diulang menggantikan nilai asalnya, sisanya tetap,
                    // sehingga nilai remedial = rata-rata seluruh indikator setelah perbaikan
                    $asal = $rencana->nilaiAsal->nilaiIndikator;
                    $gabungan = array_replace($asal->mapWithKeys(fn($i) => [$i->id_indikator => (float) $i->nilai])->all(), $rec['nilai_indikator']);
                    $rec['nilai'] = round(array_sum($gabungan) / count($gabungan), 2);
                    if ($rec['poin_indikator']) {
                        // Poin IKTP yang tidak diulang tetap memakai poin asalnya (dihitung dari bobot bila dulu dinilai otomatis)
                        $poinAsal = $asal->mapWithKeys(fn($i) => [$i->id_indikator => $this->poinTercatat($i)
                            ?: $this->poinDimensi($this->hitungStnkm((float) $i->nilai, $mbk, $materi))])->all();
                        $rec['poin_semua'] = array_replace($poinAsal, $rec['poin_indikator']);
                    }
                }
                $simpan($rec, $rencana->nilaiRemedial, ['tipe_nilai' => 'REMEDIAL', 'id_rencana' => $rencana->id_rencana]);
                RemedialService::tandaiSelesai($rencana, $request->tanggal);
            }
        });

        // Nilai di bawah KKM yang belum punya rencana tindak lanjut (asesmen diagnostik tidak ditindaklanjuti remedial)
        $kkm = in_array($meta['id_jenis'], TransNilai::jenisDiagnostik(), true) ? -1 : (float) (Subject::find($meta['id_mapel'])?->kkm ?? 75);
        $belumTuntas = fn($q) => $q->where('nilai', '<', $kkm)->doesntHave('rencana')->count();
        $perluTindakLanjut = $belumTuntas($this->queryPenilaian($meta, $request->tanggal)->whereIn('id_siswa', $normal->pluck('id_siswa')))
            + $belumTuntas(TransNilai::whereIn('id_rencana', array_keys($rencanaRemedial)));

        return response()->json([
            'success' => true,
            'message' => "Nilai disimpan. Baru: {$saved}, Diperbarui: {$updated}." . ($remedial->isNotEmpty() ? " {$remedial->count()} rencana remedial dituntaskan." : ''),
            'saved' => $saved,
            'updated' => $updated,
            'perlu_tindak_lanjut' => $perluTindakLanjut,
        ]);
    }

    /** Siswa yang nilainya di server diubah akun lain setelah waktu dasar kiriman dan berbeda dari nilai kiriman. */
    private function cariBentrok(array $dasar, $normal, $existing, int $idPengguna): array
    {
        $pengisi = User::whereIn('id', $existing->pluck('diisi_oleh')->filter())->pluck('name', 'id');
        $nama = Student::whereIn('id_siswa', $normal->pluck('id_siswa'))->pluck('nama_siswa', 'id_siswa');
        $hasil = [];
        foreach ($normal as $rec) {
            $row = $existing[$rec['id_siswa']] ?? null;
            // Perubahan oleh akun yang sama (mis. dua kiriman offline berurutan) bukan bentrok
            if (!$row || !array_key_exists($rec['id_siswa'], $dasar) || (int) $row->diisi_oleh === $idPengguna) continue;
            $basis = $dasar[$rec['id_siswa']];
            $berubah = $basis === null || ($row->updated_at && $row->updated_at->gt(Carbon::parse($basis)));
            if (!$berubah || abs((float) $row->nilai - (float) $rec['nilai']) < 0.005) continue;
            $hasil[] = [
                'id_siswa' => $rec['id_siswa'],
                'nama_siswa' => $nama[$rec['id_siswa']] ?? $rec['id_siswa'],
                'nilai_server' => (float) $row->nilai,
                'nilai_kiriman' => (float) $rec['nilai'],
                'diubah_oleh' => $pengisi[$row->diisi_oleh] ?? null,
                'diubah_pada' => $row->updated_at?->toISOString(),
            ];
        }
        return $hasil;
    }

    /**
     * Samakan nilai per indikator dengan kiriman: indikator yang tidak dikirim lagi dihapus dari nilai ini,
     * sehingga kolom nilai selalu sama dengan rata-rata indikator yang tercatat.
     */
    private function simpanNilaiIndikator(TransNilai $row, array $nilaiIndikator, array $poinIndikator = []): void
    {
        TransNilaiIndikator::where('id_nilai', $row->id_nilai)->whereNotIn('id_indikator', array_keys($nilaiIndikator))->delete();
        foreach ($nilaiIndikator as $idIndikator => $nilai) {
            $poin = $poinIndikator[$idIndikator] ?? null;
            TransNilaiIndikator::updateOrCreate(['id_nilai' => $row->id_nilai, 'id_indikator' => $idIndikator], ['nilai' => $nilai]
                + collect(self::DIMENSI)->mapWithKeys(fn($d) => ["poin_{$d}" => $poin[$d] ?? null])->all());
        }
    }

    /**
     * Poin STNKM materi dari poin per IKTP: rata-rata tiap dimensi atas IKTP yang menilai dimensi itu (2 desimal).
     * Dimensi yang tidak dinilai satu IKTP pun bernilai 0, sama dengan poin kosong pada STNKM manual tanpa IKTP.
     */
    private function rataPoin(array $poinIndikator): array
    {
        return collect(self::DIMENSI)->mapWithKeys(function ($d) use ($poinIndikator) {
            $isi = array_column($poinIndikator, $d);
            return ["poin_{$d}" => $isi ? round(array_sum($isi) / count($isi), 2) : 0];
        })->all();
    }

    /** Poin per IKTP yang tercatat (hanya aspek yang dinilai): ['S' => x, ...]; kosong bila belum ada poin. */
    private function poinTercatat(TransNilaiIndikator $i): array
    {
        return collect(self::DIMENSI)->filter(fn($d) => $i->{"poin_{$d}"} !== null)->mapWithKeys(fn($d) => [$d => (float) $i->{"poin_{$d}"}])->all();
    }

    /** ['poin_S' => x, ...] menjadi ['S' => x, ...]. */
    private function poinDimensi(array $poin): array
    {
        return collect($poin)->mapWithKeys(fn($p, $k) => [substr($k, 5) => $p])->all();
    }

    /** Poin STNKM per IKTP yang tercatat pada satu nilai: {id_indikator: {S,T,N,K,M}}. */
    private function poinPerIndikator(?TransNilai $n): object|array
    {
        // Aspek yang tidak dinilai pada IKTP itu bernilai null
        $hasil = $n ? $n->nilaiIndikator->filter(fn($i) => $this->poinTercatat($i))
            ->mapWithKeys(fn($i) => [$i->id_indikator => collect(self::DIMENSI)->mapWithKeys(fn($d) => [$d => $i->{"poin_{$d}"} === null ? null : (float) $i->{"poin_{$d}"}])->all()])->all() : [];
        return $hasil ?: (object) [];
    }

    private function cariRencana(array $rec, array $meta): ?TransRencanaRemedial
    {
        $query = TransRencanaRemedial::with('nilaiRemedial', 'nilaiAsal.nilaiIndikator')
            ->where('id_siswa', $rec['id_siswa'])
            ->whereHas('nilaiAsal', fn($q) => $q->where($meta));

        if (!empty($rec['id_rencana'])) return $query->find($rec['id_rencana']);

        // Tanpa id_rencana (import Excel): rencana terbuka paling awal; bila semuanya sudah selesai,
        // rencana selesai terakhir sehingga nilai remedialnya diperbarui (koreksi lewat import)
        return (clone $query)->where('status', 'DIRENCANAKAN')->orderBy('tanggal_rencana')->first()
            ?? $query->where('status', 'SELESAI')->orderByDesc('tanggal_selesai')->orderByDesc('updated_at')->first();
    }

    public function destroy(Request $request, $id)
    {
        $nilai = TransNilai::with('rencanaAsal')->findOrFail($id);
        $this->cekMapel($request, $nilai->id_mapel);
        if ($nilai->ikut_sumber) {
            $asal = TransNilai::with('mapel:id_mapel,nama_mapel')->find($nilai->id_nilai_sumber)?->mapel?->nama_mapel ?? 'mapel asal';
            return response()->json(['message' => "Nilai ini salinan otomatis dari {$asal} dan selalu mengikuti nilai di sana. Ubah nilainya bila perlu, atau minta kepala sekolah/admin melepas centang materinya di lembar verifikasi mapel gabungan."], 422);
        }

        DB::transaction(fn() => $this->hapusNilai($nilai));

        return response()->json(['success' => true, 'message' => 'Data nilai berhasil dihapus.']);
    }

    /** Hapus satu nilai beserta rencana tindak lanjut yang dipicunya (cascade); sesi jadwal & bukti dibersihkan bila tak terpakai. */
    private function hapusNilai(TransNilai $nilai, bool $denganRemedial = false): void
    {
        $rencana = TransRencanaRemedial::where('id_nilai_asal', $nilai->id_nilai)->get(['id_rencana', 'id_jadwal', 'bukti_url']);
        // Nilai remedial dari rencana itu ikut dihapus agar tidak tertinggal tanpa rencana
        if ($denganRemedial && $rencana->isNotEmpty()) {
            TransNilai::whereIn('id_rencana', $rencana->pluck('id_rencana'))->get()->each->delete();
        }
        $rencanaAsal = $nilai->rencanaAsal;
        $nilai->delete();
        if ($rencanaAsal) RemedialService::bukaKembali($rencanaAsal);
        RemedialService::bersihkanJadwal($rencana->pluck('id_jadwal'));
        LampiranJadwalService::bersihkan($rencana->pluck('bukti_url'));
    }

    /**
     * Pindahkan seluruh lembar nilai reguler (satu kelas × mapel × periode × jenis × materi × tanggal) ke jenis, materi,
     * dan/atau tanggal lain, untuk membetulkan salah pilih saat input atau import Excel. Rencana tindak lanjut ikut
     * (tertaut ke nilainya); nilai remedialnya ikut pindah jenis & materi. Nilai per indikator hanya ikut bila materinya
     * tetap, karena indikator milik materi; nilai akhirnya tidak berubah. Siswa yang sudah punya nilai di lembar tujuan
     * menghentikan pemindahan (409) kecuali timpa = true. pratinjau = true hanya menghitung tanpa menyimpan.
     */
    public function pindahLembar(Request $request)
    {
        $request->validate($this->rulesMeta() + [
            'tanggal' => 'required|date',
            'tujuan' => 'required|array',
            'tujuan.id_jenis' => 'required|exists:master_mbk,id_jenis',
            'tujuan.id_materi' => 'required|exists:master_materi,id_materi',
            'tujuan.tanggal' => ['required', 'date_format:Y-m-d', new BukanHariMinggu],
            'timpa' => 'nullable|boolean',
            'pratinjau' => 'nullable|boolean',
        ], ['tujuan.id_materi.required' => 'Pilih materi tujuan.', 'tujuan.id_jenis.required' => 'Pilih jenis penilaian tujuan.']);
        $this->cekMapel($request, $request->id_mapel);

        $asal = $request->only(self::META);
        $tanggalAsal = Carbon::parse($request->tanggal)->toDateString();
        $t = $request->input('tujuan');
        $tujuan = array_merge($asal, ['id_jenis' => $t['id_jenis'], 'id_materi' => $t['id_materi']]);
        $tanggalTujuan = $t['tanggal'];

        if ($tujuan === $asal && $tanggalTujuan === $tanggalAsal) {
            return response()->json(['message' => 'Lembar tujuan sama dengan lembar asal. Ubah materi, jenis, atau tanggalnya.'], 422);
        }
        // Materi tujuan harus materi mapel ini yang berlaku untuk kelas & periode lembar
        $materi = MasterMateri::whereKey($tujuan['id_materi'])->where('id_mapel', $asal['id_mapel'])
            ->where(fn($q) => $q->where('id_kelas', $asal['id_kelas'])->orWhereNull('id_kelas'))
            ->where(fn($q) => $q->where('id_periode', $asal['id_periode'])->orWhereNull('id_periode'))->first();
        if (!$materi) return response()->json(['message' => 'Materi tujuan bukan materi mata pelajaran ini untuk kelas dan periode tersebut.'], 422);

        $baris = $this->queryPenilaian($asal, $tanggalAsal)->with(['siswa:id_siswa,nama_siswa', 'nilaiIndikator'])->get();
        if ($baris->isEmpty()) return response()->json(['message' => 'Lembar asal tidak berisi nilai.'], 422);

        $rencana = TransRencanaRemedial::whereIn('id_nilai_asal', $baris->pluck('id_nilai'))->get(['id_rencana', 'id_nilai_asal']);
        $remedial = TransNilai::with('nilaiIndikator')->whereIn('id_rencana', $rencana->pluck('id_rencana'))->get();
        if ($rencana->isNotEmpty() && in_array($tujuan['id_jenis'], TransNilai::jenisDiagnostik(), true)) {
            return response()->json(['message' => 'Lembar ini punya ' . $rencana->count() . ' rencana tindak lanjut, sedangkan asesmen diagnostik tidak diremedial. Pilih jenis penilaian lain.'], 422);
        }

        $gantiMateri = $tujuan['id_materi'] !== $asal['id_materi'];
        $indikatorDibuang = $gantiMateri
            ? $baris->sum(fn($n) => $n->nilaiIndikator->count()) + $remedial->sum(fn($n) => $n->nilaiIndikator->count())
            : 0;

        $diTujuan = $this->queryPenilaian($tujuan, $tanggalTujuan)->with('rencana')->whereIn('id_siswa', $baris->pluck('id_siswa'))->get()->keyBy('id_siswa');
        $bentrok = $baris->filter(fn($n) => isset($diTujuan[$n->id_siswa]))->map(fn($n) => [
            'id_siswa' => $n->id_siswa,
            'nama_siswa' => $n->siswa?->nama_siswa ?? $n->id_siswa,
            'nilai_asal' => (float) $n->nilai,
            'nilai_tujuan' => (float) $diTujuan[$n->id_siswa]->nilai,
            'tujuan_punya_rencana' => (bool) $diTujuan[$n->id_siswa]->rencana,
        ])->sortBy('nama_siswa')->values();

        $ringkas = [
            'jumlah' => $baris->count(),
            'remedial' => $remedial->count(),
            'rencana' => $rencana->count(),
            'indikator_dibuang' => $indikatorDibuang,
            'bentrok' => $bentrok,
        ];
        if ($request->boolean('pratinjau')) return response()->json($ringkas);
        if ($bentrok->isNotEmpty() && !$request->boolean('timpa')) {
            return response()->json(['message' => $bentrok->count() . ' siswa sudah punya nilai di lembar tujuan. Pilih timpa dengan nilai dari lembar asal, atau batalkan.'] + $ringkas, 409);
        }

        $mbk = MasterMBK::find($tujuan['id_jenis']);
        DB::transaction(function () use ($baris, $remedial, $diTujuan, $bentrok, $tujuan, $tanggalTujuan, $gantiMateri, $mbk, $materi) {
            // Timpa: nilai lama di lembar tujuan (beserta rencana & remedialnya) diganti nilai dari lembar asal
            foreach ($bentrok as $b) $this->hapusNilai($diTujuan[$b['id_siswa']], true);

            $pindah = function (TransNilai $n, array $kolom) use ($gantiMateri, $mbk, $materi) {
                if ($gantiMateri) TransNilaiIndikator::where('id_nilai', $n->id_nilai)->delete();
                // Salinan nilai mapel gabungan yang dipindahkan menjadi milik mapel gabungan (tidak lagi mengikuti asalnya)
                $n->update($kolom + ['ikut_sumber' => false] + ($n->metode_stnkm === 'MANUAL' ? [] : $this->hitungStnkm((float) $n->nilai, $mbk, $materi)));
            };
            foreach ($baris as $n) $pindah($n, ['id_jenis' => $tujuan['id_jenis'], 'id_materi' => $tujuan['id_materi'], 'tanggal' => $tanggalTujuan]);
            // Nilai remedial tetap bertanggal pelaksanaannya sendiri
            foreach ($remedial as $n) $pindah($n, ['id_jenis' => $tujuan['id_jenis'], 'id_materi' => $tujuan['id_materi']]);
        });

        $pesan = "{$baris->count()} nilai dipindahkan ke {$materi->nama_materi} · {$mbk->kategori_penilaian} · "
            . Carbon::parse($tanggalTujuan)->locale('id')->translatedFormat('j M Y') . '.';
        if ($remedial->isNotEmpty()) $pesan .= " {$remedial->count()} nilai remedial ikut pindah.";
        if ($bentrok->isNotEmpty()) $pesan .= " {$bentrok->count()} nilai lama di lembar tujuan ditimpa.";
        if ($indikatorDibuang) $pesan .= " Nilai akhir tetap; {$indikatorDibuang} nilai indikator dihapus karena indikatornya milik materi lama.";

        return response()->json(['success' => true, 'message' => $pesan] + $ringkas);
    }

    private function cekMapel(Request $request, ?string $idMapel): void
    {
        $idKelas = $request->input('id_kelas');
        abort_unless($request->user()->bolehNilaiMapel($idMapel, is_string($idKelas) ? $idKelas : null), 403,
            'Anda hanya dapat mengelola nilai mata pelajaran dan rombel yang Anda ampu.');
    }

    // Nilai reguler satu kombinasi penilaian, opsional dibatasi satu tanggal
    private function queryPenilaian(array $meta, ?string $tanggal = null)
    {
        return TransNilai::where($meta)
            ->where('tipe_nilai', 'NORMAL')
            ->when($tanggal, fn($q) => $q->whereDate('tanggal', $tanggal));
    }

    private function poinManual(array $rec): array
    {
        $poin = [];
        foreach (['S', 'T', 'N', 'K', 'M'] as $d) {
            $poin["poin_{$d}"] = round((float) ($rec["poin_{$d}"] ?? 0), 2);
        }
        return $poin;
    }

    /**
     * MESIN KALKULASI STNKM: Nilai × Matriks MBK × Matriks Materi
     */
    private function hitungStnkm(float $nilai, MasterMBK $mbk, MasterMateri $materi): array
    {
        $poin = [];
        foreach (['S', 'T', 'N', 'K', 'M'] as $d) {
            $poin["poin_{$d}"] = round($nilai * $mbk->{"mat_{$d}"} * $materi->{"mat_{$d}"}, 2);
        }
        return $poin;
    }
}
