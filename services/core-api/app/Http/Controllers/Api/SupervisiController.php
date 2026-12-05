<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\MasterPeriode;
use App\Models\ModulAjar;
use App\Models\Subject;
use App\Models\Supervisi;
use App\Models\SupervisiInstrumen;
use App\Models\SupervisiTindakLanjut;
use App\Services\SoalAIService;
use App\Models\Teacher;
use App\Models\TransJadwal;
use App\Models\User;
use App\Services\RiwayatRombel;
use App\Services\SupervisiService;
use App\Services\TteService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Supervisi akademik: program/jadwal per semester (kepala sekolah), instrumen sekolah, pra-observasi (guru),
 * penilaian skor 1–4 + catatan + foto bukti (supervisor), hasil & predikat, refleksi guru, tanda tangan elektronik keduanya.
 */
class SupervisiController extends Controller
{
    private const MIME = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    private const MAKS_FOTO = 6;

    private function periode(Request $request): string
    {
        $id = $request->input('id_periode') ?: RiwayatRombel::periodeAktif();
        abort_unless($id && MasterPeriode::whereKey($id)->exists(), 422, 'Semester tidak ditemukan. Atur semester aktif di Master Periode.');
        return $id;
    }

    private function ambil(Request $request, int $id): Supervisi
    {
        $s = Supervisi::findOrFail($id);
        abort_unless(SupervisiService::bolehLihat($request->user(), $s), 403, 'Anda tidak terlibat dalam supervisi ini.');
        return $s;
    }

    private function kelola(Request $request): void
    {
        abort_unless(SupervisiService::bolehKelola($request->user()), 403, 'Jadwal dan instrumen supervisi diatur kepala sekolah.');
    }

    /** Nama tampilan supervisor: nama kepala sekolah di Pengaturan, nama guru, atau nama akun. */
    private function namaAkun(iterable $ids): array
    {
        $users = User::whereIn('id', collect($ids)->filter()->unique())->get(['id', 'name', 'role', 'id_guru']);
        $guru = Teacher::whereIn('id_guru', $users->pluck('id_guru')->filter())->pluck('nama_guru', 'id_guru');
        $kepsek = \App\Models\SchoolSetting::query()->value('nama_kepsek');
        return $users->mapWithKeys(fn($u) => [$u->id => [
            'nama' => $u->role === 'kepsek' ? ($kepsek ?: $u->name) : ($guru[$u->id_guru] ?? $u->name),
            'name' => $u->name, 'id_guru' => $u->id_guru, 'role' => $u->role,
        ]])->all();
    }

    /** Akun yang bisa ditunjuk sebagai supervisor: kepala sekolah dan guru aktif yang tertaut ke data guru. */
    private function calonSupervisor(): array
    {
        $users = User::where('aktif', true)->where(fn($q) => $q->where('role', 'kepsek')->orWhere(fn($w) => $w->where('role', 'guru')->whereNotNull('id_guru')))
            ->orderByRaw("CASE WHEN role = 'kepsek' THEN 0 ELSE 1 END")->orderBy('name')->get(['id']);
        $nama = $this->namaAkun($users->pluck('id'));
        return $users->map(fn($u) => ['id' => $u->id] + $nama[$u->id])->values()->all();
    }

    private function bentuk(Supervisi $s, User $u, array $akun, bool $lengkap = false): array
    {
        $terbuka = SupervisiService::hasilTerbuka($u, $s);
        $hitung = SupervisiService::hitung($s->instrumen ?? [], $s->skor);
        $tte = TteService::ringkas([$s->id_tte_supervisor, $s->id_tte_guru]);
        $d = [
            'id' => $s->id, 'id_periode' => $s->id_periode, 'id_guru' => $s->id_guru, 'nama_guru' => $s->guru?->nama_guru ?? $s->id_guru,
            'id_supervisor' => $s->id_supervisor, 'nama_supervisor' => $akun[$s->id_supervisor]['nama'] ?? null,
            'supervisor_kepsek' => ($akun[$s->id_supervisor]['role'] ?? null) === 'kepsek',
            'tanggal' => $s->tanggal?->format('Y-m-d'), 'jam_mulai' => $s->jam_mulai, 'id_jadwal' => $s->id_jadwal,
            'id_kelas' => $s->id_kelas, 'nama_kelas' => $s->kelas?->nama_kelas, 'id_mapel' => $s->id_mapel, 'nama_mapel' => $s->mapel?->nama_mapel,
            'id_modul' => $s->id_modul, 'judul_modul' => $s->modul?->judul,
            'status' => $s->status, 'pra_diisi' => (bool) $s->pra_diisi_pada, 'refleksi_diisi' => (bool) $s->refleksi_pada,
            'nilai' => $terbuka ? $s->nilai : null, 'predikat' => $terbuka ? $s->predikat : null,
            'selesai_pada' => $s->selesai_pada?->toIso8601String(),
            'ttd_supervisor' => (bool) $s->id_tte_supervisor && !($tte[$s->id_tte_supervisor]['dicabut'] ?? false),
            'ttd_guru' => (bool) $s->id_tte_guru && !($tte[$s->id_tte_guru]['dicabut'] ?? false),
            'jumlah_tl' => $terbuka ? $s->tindakLanjut->count() : 0,
            'tl_selesai' => $terbuka ? $s->tindakLanjut->where('status', 'SELESAI')->count() : 0,
            'peran' => [
                'supervisor' => SupervisiService::supervisor($u, $s), 'guru' => (bool) SupervisiService::gurunya($u, $s),
                'menilai' => SupervisiService::bolehMenilai($u, $s), 'kelola' => SupervisiService::bolehKelola($u),
            ],
        ];
        if (!$lengkap) return $d;
        $diisi = $s->diisi_oleh ? ($akun[$s->diisi_oleh] ?? null) : null;
        return $d + [
            'instrumen' => $s->instrumen, 'pra' => $s->pra, 'pra_diisi_pada' => $s->pra_diisi_pada?->toIso8601String(),
            'skor' => $terbuka ? ($s->skor ?: (object) []) : null, 'catatan' => $terbuka ? ($s->catatan ?: (object) []) : null,
            'kekuatan' => $terbuka ? $s->kekuatan : null, 'perbaikan' => $terbuka ? $s->perbaikan : null, 'rekomendasi' => $terbuka ? $s->rekomendasi : null,
            'jumlah_foto' => $terbuka ? count($s->foto ?? []) : 0,
            'hasil_terbuka' => $terbuka,
            'per_instrumen' => $terbuka ? $hitung['per'] : null, 'kurang' => $terbuka ? $hitung['kurang'] : null,
            'refleksi' => $s->refleksi, 'refleksi_pada' => $s->refleksi_pada?->toIso8601String(),
            'tte_supervisor' => $s->id_tte_supervisor ? ($tte[$s->id_tte_supervisor] ?? null) : null,
            'tte_guru' => $s->id_tte_guru ? ($tte[$s->id_tte_guru] ?? null) : null,
            'diisi_oleh' => $diisi ? ['name' => $diisi['name'], 'id_guru' => $diisi['id_guru']] : null,
            'periode' => $s->periode?->only(['id_periode', 'tahun_ajaran', 'semester']),
            'modul' => $s->modul ? $s->modul->only(['id_modul', 'judul', 'status', 'fase', 'tp', 'isi', 'jumlah_pertemuan', 'jp_per_pertemuan']) : null,
            'tindak_lanjut' => $terbuka ? $this->bentukTl($s->tindakLanjut) : [],
            'jenis_tindak_lanjut' => SupervisiTindakLanjut::JENIS,
            'boleh_riwayat' => $u->isPengelola() || SupervisiService::gurunya($u, $s),
        ];
    }

    private function bentukTl($daftar): array
    {
        $akun = $this->namaAkun(collect($daftar)->pluck('selesai_oleh'));
        $hari = now(config('app.zona_sekolah'))->toDateString();
        return collect($daftar)->map(fn($t) => [
            'id' => $t->id, 'jenis' => $t->jenis, 'label_jenis' => SupervisiTindakLanjut::JENIS[$t->jenis] ?? $t->jenis, 'uraian' => $t->uraian,
            'tenggat' => $t->tenggat?->format('Y-m-d'), 'status' => $t->status, 'hasil' => $t->hasil,
            'selesai_pada' => $t->selesai_pada?->toIso8601String(),
            'selesai_oleh' => $t->selesai_oleh ? ($akun[$t->selesai_oleh] ?? null) : null,
            'terlambat' => $t->status === 'RENCANA' && $t->tenggat?->format('Y-m-d') < $hari,
        ])->values()->all();
    }

    // ============================== DAFTAR ==============================
    public function index(Request $request)
    {
        $idPeriode = $this->periode($request);
        $u = $request->user();
        $q = Supervisi::with(['guru:id_guru,nama_guru', 'kelas:id_kelas,nama_kelas', 'mapel:id_mapel,nama_mapel', 'modul:id_modul,judul', 'tindakLanjut:id,id_supervisi,status,tenggat'])
            ->where('id_periode', $idPeriode);
        if (!$u->isPengelola()) $q->where(fn($w) => $w->where('id_supervisor', $u->id)->when($u->id_guru, fn($x) => $x->orWhere('id_guru', $u->id_guru)));
        $daftar = $q->orderBy('tanggal')->orderBy('jam_mulai')->get();
        $akun = $this->namaAkun($daftar->pluck('id_supervisor'));
        $kelola = SupervisiService::bolehKelola($u);
        return response()->json([
            'id_periode' => $idPeriode,
            'boleh_kelola' => $kelola, 'boleh_rekap' => $u->isPengelola(),
            'data' => $daftar->map(fn($s) => $this->bentuk($s, $u, $akun))->values(),
            'guru' => $kelola || $u->isPengelola() ? Teacher::orderBy('nama_guru')->get(['id_guru', 'nama_guru']) : [],
            'supervisor' => $kelola ? $this->calonSupervisor() : [],
            'periodes' => MasterPeriode::orderByDesc('tahun_ajaran')->orderByDesc('semester')->get(['id_periode', 'tahun_ajaran', 'semester', 'status_aktif', 'terkunci']),
        ]);
    }

    /** Sesi jadwal mengajar seorang guru pada satu tanggal (untuk memilih pembelajaran yang diobservasi). */
    public function sesi(Request $request)
    {
        $this->kelola($request);
        $v = $request->validate(['id_guru' => 'required|exists:teachers,id_guru', 'tanggal' => 'required|date_format:Y-m-d']);
        $sesi = TransJadwal::where('id_guru', $v['id_guru'])->whereDate('mulai', $v['tanggal'])->orderBy('mulai')->get();
        $kelas = Classes::whereIn('id_kelas', $sesi->pluck('id_kelas'))->pluck('nama_kelas', 'id_kelas');
        $mapel = Subject::whereIn('id_mapel', $sesi->pluck('id_mapel'))->pluck('nama_mapel', 'id_mapel');
        $modul = ModulAjar::whereIn('id_modul', $sesi->pluck('id_modul')->filter())->pluck('judul', 'id_modul');
        return response()->json(['data' => $sesi->map(fn($j) => [
            'id_jadwal' => $j->id_jadwal, 'jam_mulai' => $j->mulai?->format('H:i'), 'jam_selesai' => $j->selesai?->format('H:i'),
            'id_kelas' => $j->id_kelas, 'nama_kelas' => $kelas[$j->id_kelas] ?? $j->id_kelas, 'id_mapel' => $j->id_mapel, 'nama_mapel' => $mapel[$j->id_mapel] ?? $j->id_mapel,
            'id_modul' => $j->id_modul, 'judul_modul' => $j->id_modul ? ($modul[$j->id_modul] ?? null) : null, 'judul' => $j->judul,
        ])->values()]);
    }

    /** Modul ajar guru itu (untuk dipilih bila sesi jadwal tidak tertaut modul). */
    public function modul(Request $request)
    {
        $this->kelola($request);
        $v = $request->validate(['id_guru' => 'required|exists:teachers,id_guru', 'id_mapel' => 'nullable|string|max:50']);
        $akun = User::where('id_guru', $v['id_guru'])->pluck('id');
        $mapelGuru = Subject::where('id_guru', $v['id_guru'])->pluck('id_mapel');
        $modul = ModulAjar::where(fn($q) => $q->whereIn('dibuat_oleh', $akun)->orWhereIn('id_mapel', $mapelGuru))
            ->when($v['id_mapel'] ?? null, fn($q, $m) => $q->where('id_mapel', $m))
            ->orderByDesc('updated_at')->limit(60)->get(['id_modul', 'judul', 'id_mapel', 'id_kelas', 'status']);
        return response()->json(['data' => $modul]);
    }

    private function aturanJadwal(): array
    {
        return [
            'id_guru' => 'required|exists:teachers,id_guru',
            'id_supervisor' => 'required|integer|exists:users,id',
            'tanggal' => 'required|date_format:Y-m-d',
            'jam_mulai' => 'nullable|date_format:H:i',
            'id_jadwal' => 'nullable|string|max:50|exists:trans_jadwal,id_jadwal',
            'id_kelas' => 'nullable|string|max:50|exists:classes,id_kelas',
            'id_mapel' => 'nullable|string|max:50|exists:subjects,id_mapel',
            'id_modul' => 'nullable|string|max:50|exists:modul_ajar,id_modul',
            'instrumen' => 'nullable|array|min:1', 'instrumen.*' => [Rule::in(SupervisiInstrumen::KODE)],
        ];
    }

    /** Periksa supervisor & lengkapi kelas/mapel/modul/jam dari sesi jadwal. */
    private function rapikanJadwal(array $v): array
    {
        $sup = User::findOrFail($v['id_supervisor']);
        abort_unless($sup->aktif && ($sup->isKepsek() || ($sup->isGuru() && $sup->id_guru)), 422, 'Supervisor harus kepala sekolah atau guru yang punya akun aktif.');
        abort_if($sup->id_guru && $sup->id_guru === $v['id_guru'], 422, 'Guru tidak dapat menyupervisi dirinya sendiri.');
        if (!empty($v['id_jadwal'])) {
            $j = TransJadwal::findOrFail($v['id_jadwal']);
            abort_unless($j->id_guru === $v['id_guru'], 422, 'Sesi jadwal yang dipilih bukan milik guru ini.');
            $v['id_kelas'] = $j->id_kelas;
            $v['id_mapel'] = $j->id_mapel;
            $v['id_modul'] = ($v['id_modul'] ?? null) ?: $j->id_modul;
            $v['jam_mulai'] = $j->mulai?->format('H:i');
            $v['tanggal'] = $j->mulai?->format('Y-m-d') ?: $v['tanggal'];
        }
        unset($v['instrumen']);
        return $v;
    }

    public function store(Request $request)
    {
        $this->kelola($request);
        $idPeriode = $this->periode($request);
        $v = $request->validate($this->aturanJadwal());
        $kode = $v['instrumen'] ?? SupervisiInstrumen::KODE;
        $instrumen = SupervisiInstrumen::whereIn('kode', $kode)->orderBy('urutan')->get()
            ->map(fn($i) => ['kode' => $i->kode, 'nama' => $i->nama, 'petunjuk' => $i->petunjuk, 'butir' => $i->butir])->values()->all();
        abort_unless($instrumen, 422, 'Pilih minimal satu instrumen.');
        $s = Supervisi::create($this->rapikanJadwal($v) + ['id_periode' => $idPeriode, 'instrumen' => $instrumen, 'status' => 'DIJADWALKAN', 'dibuat_oleh' => $request->user()->id]);
        return response()->json(['message' => 'Supervisi dijadwalkan.', 'data' => ['id' => $s->id]], 201);
    }

    public function update(Request $request, int $id)
    {
        $this->kelola($request);
        $s = Supervisi::findOrFail($id);
        abort_if($s->status === 'SELESAI', 422, 'Supervisi sudah selesai. Buka kembali dulu bila jadwalnya perlu diubah.');
        $v = $request->validate($this->aturanJadwal());
        $baru = $this->rapikanJadwal($v);
        // Instrumen bisa ditambah/dikurangi selama belum ada skor
        if (isset($v['instrumen']) && !$s->skor) {
            $baru['instrumen'] = SupervisiInstrumen::whereIn('kode', $v['instrumen'])->orderBy('urutan')->get()
                ->map(fn($i) => ['kode' => $i->kode, 'nama' => $i->nama, 'petunjuk' => $i->petunjuk, 'butir' => $i->butir])->values()->all();
        }
        $s->update($baru);
        return response()->json(['message' => 'Jadwal supervisi disimpan.']);
    }

    public function destroy(Request $request, int $id)
    {
        $this->kelola($request);
        $s = Supervisi::findOrFail($id);
        abort_if($s->status === 'SELESAI', 422, 'Supervisi yang sudah selesai tidak dihapus (riwayat kinerja guru).');
        foreach ($s->foto ?? [] as $f) Storage::disk('local')->delete($f);
        $s->delete();
        return response()->json(['message' => 'Jadwal supervisi dihapus.']);
    }

    public function show(Request $request, int $id)
    {
        $s = $this->ambil($request, $id)->load(['guru:id_guru,nama_guru', 'kelas:id_kelas,nama_kelas', 'mapel:id_mapel,nama_mapel', 'modul', 'periode', 'tindakLanjut']);
        $akun = $this->namaAkun([$s->id_supervisor, $s->diisi_oleh]);
        return response()->json(['data' => $this->bentuk($s, $request->user(), $akun, true), 'skala' => SupervisiInstrumen::SKALA, 'predikat' => SupervisiService::PREDIKAT]);
    }

    // ============================== PRA-OBSERVASI (GURU) ==============================
    public function pra(Request $request, int $id)
    {
        $s = $this->ambil($request, $id);
        abort_unless(SupervisiService::gurunya($request->user(), $s), 403, 'Pra-observasi diisi guru yang disupervisi.');
        abort_if($s->status === 'SELESAI', 422, 'Supervisi sudah selesai.');
        $v = $request->validate(['tujuan' => 'required|string|max:1500', 'fokus' => 'nullable|string|max:1500', 'kendala' => 'nullable|string|max:1500']);
        $s->update(['pra' => array_map(fn($x) => trim((string) $x) ?: null, $v), 'pra_diisi_pada' => now()]);
        return response()->json(['message' => 'Pra-observasi tersimpan.']);
    }

    // ============================== PENILAIAN (SUPERVISOR) ==============================
    public function penilaian(Request $request, int $id)
    {
        $s = $this->ambil($request, $id);
        $u = $request->user();
        abort_unless(SupervisiService::bolehMenilai($u, $s), 403, 'Penilaian diisi supervisor yang ditunjuk atau kepala sekolah.');
        abort_if($s->status === 'SELESAI', 422, 'Supervisi sudah selesai. Kepala sekolah dapat membukanya kembali.');
        $v = $request->validate([
            'skor' => 'nullable|array', 'catatan' => 'nullable|array', 'catatan.*' => 'nullable|string|max:3000',
            'kekuatan' => 'nullable|string|max:3000', 'perbaikan' => 'nullable|string|max:3000', 'rekomendasi' => 'nullable|string|max:3000',
            'selesai' => 'sometimes|boolean',
        ]);
        // Hanya butir yang ada di instrumen supervisi ini, skor 1–4
        $skor = [];
        $catatan = [];
        foreach ($s->instrumen ?? [] as $ins) {
            foreach ($ins['butir'] ?? [] as $b) {
                $x = $v['skor'][$ins['kode']][$b['kode']] ?? null;
                if ($x === null || $x === '') continue;
                abort_unless(in_array((int) $x, [1, 2, 3, 4], true) && is_numeric($x), 422, "Skor butir {$b['kode']} harus 1–4.");
                $skor[$ins['kode']][$b['kode']] = (int) $x;
            }
            $c = trim((string) ($v['catatan'][$ins['kode']] ?? ''));
            if ($c !== '') $catatan[$ins['kode']] = $c;
        }
        $h = SupervisiService::hitung($s->instrumen ?? [], $skor);
        $data = [
            'skor' => $skor ?: null, 'catatan' => $catatan ?: null,
            'kekuatan' => trim((string) ($v['kekuatan'] ?? '')) ?: null, 'perbaikan' => trim((string) ($v['perbaikan'] ?? '')) ?: null,
            'rekomendasi' => trim((string) ($v['rekomendasi'] ?? '')) ?: null,
            'nilai' => $h['nilai'], 'predikat' => $h['predikat'], 'diisi_oleh' => $u->id,
        ];
        if ($request->boolean('selesai')) {
            abort_if($h['kurang'], 422, 'Masih ada butir yang belum diberi skor: ' . collect($h['kurang'])->map(fn($n, $k) => "{$k} ({$n})")->implode(', ') . '.');
            abort_unless($data['kekuatan'] && $data['perbaikan'] && $data['rekomendasi'], 422, 'Isi kekuatan, area perbaikan, dan rekomendasi sebelum menyelesaikan.');
            $data += ['status' => 'SELESAI', 'selesai_pada' => now()];
        }
        $s->update($data);
        return response()->json([
            'message' => $request->boolean('selesai') ? "Supervisi selesai. Nilai {$h['nilai']} ({$h['predikat']}); hasil kini terlihat oleh guru." : 'Penilaian tersimpan.',
            'nilai' => $h['nilai'], 'predikat' => $h['predikat'], 'per_instrumen' => $h['per'], 'kurang' => $h['kurang'],
        ]);
    }

    /** Kepala sekolah membuka kembali supervisi yang selesai; tanda tangan yang sudah ada dicabut. */
    public function buka(Request $request, int $id)
    {
        $this->kelola($request);
        $s = Supervisi::findOrFail($id);
        abort_unless($s->status === 'SELESAI', 422, 'Supervisi ini belum selesai.');
        $v = $request->validate(['alasan' => 'required|string|max:300']);
        TteService::cabutBanyak([$s->id_tte_supervisor, $s->id_tte_guru], 'Supervisi dibuka kembali: ' . $v['alasan']);
        $s->update(['status' => 'DIJADWALKAN', 'selesai_pada' => null, 'id_tte_supervisor' => null, 'id_tte_guru' => null]);
        return response()->json(['message' => 'Supervisi dibuka kembali; tanda tangan sebelumnya dicabut.']);
    }

    // ============================== FOTO BUKTI ==============================
    public function unggahFoto(Request $request, int $id)
    {
        $s = $this->ambil($request, $id);
        abort_unless(SupervisiService::bolehMenilai($request->user(), $s), 403, 'Foto bukti diunggah supervisor.');
        abort_if($s->status === 'SELESAI', 422, 'Supervisi sudah selesai.');
        $request->validate(['berkas' => 'required|file|max:10240']);
        abort_if(count($s->foto ?? []) >= self::MAKS_FOTO, 422, 'Maksimal ' . self::MAKS_FOTO . ' foto bukti.');
        $f = $request->file('berkas');
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($f->getRealPath());
        abort_unless(isset(self::MIME[$mime]), 422, 'Hanya foto JPG, PNG, atau WEBP.');
        abort_unless(@getimagesize($f->getRealPath()), 422, 'Berkas bukan gambar yang valid.');
        $path = "supervisi/{$s->id}/" . Str::random(32) . '.' . self::MIME[$mime];
        Storage::disk('local')->put($path, file_get_contents($f->getRealPath()));
        $s->update(['foto' => [...($s->foto ?? []), $path]]);
        return response()->json(['message' => 'Foto tersimpan.', 'jumlah_foto' => count($s->foto)]);
    }

    public function foto(Request $request, int $id, int $n)
    {
        $s = $this->ambil($request, $id);
        abort_unless(SupervisiService::hasilTerbuka($request->user(), $s), 403, 'Foto terlihat setelah supervisi selesai.');
        $path = ($s->foto ?? [])[$n] ?? null;
        abort_unless($path && Storage::disk('local')->exists($path), 404, 'Foto tidak ditemukan.');
        return response()->file(Storage::disk('local')->path($path), ['Cache-Control' => 'private, max-age=600']);
    }

    public function hapusFoto(Request $request, int $id, int $n)
    {
        $s = $this->ambil($request, $id);
        abort_unless(SupervisiService::bolehMenilai($request->user(), $s), 403, 'Foto bukti dihapus supervisor.');
        abort_if($s->status === 'SELESAI', 422, 'Supervisi sudah selesai.');
        $foto = $s->foto ?? [];
        abort_unless(isset($foto[$n]), 404, 'Foto tidak ditemukan.');
        Storage::disk('local')->delete($foto[$n]);
        array_splice($foto, $n, 1);
        $s->update(['foto' => $foto ?: null]);
        return response()->json(['message' => 'Foto dihapus.', 'jumlah_foto' => count($foto)]);
    }

    // ============================== REFLEKSI & TANDA TANGAN ==============================
    public function refleksi(Request $request, int $id)
    {
        $s = $this->ambil($request, $id);
        abort_unless(SupervisiService::gurunya($request->user(), $s), 403, 'Refleksi diisi guru yang disupervisi.');
        abort_unless($s->status === 'SELESAI', 422, 'Refleksi diisi setelah supervisor menyelesaikan penilaian.');
        abort_if($s->id_tte_guru, 422, 'Refleksi sudah ditandatangani.');
        $v = $request->validate(['refleksi' => 'required|string|max:3000']);
        $s->update(['refleksi' => trim($v['refleksi']), 'refleksi_pada' => now()]);
        return response()->json(['message' => 'Refleksi tersimpan.']);
    }

    /** Tanda tangan elektronik (PIN) lembar supervisi: supervisor setelah Selesai, guru setelah menulis refleksi. */
    public function tandatangan(Request $request, int $id)
    {
        $s = $this->ambil($request, $id);
        $u = $request->user();
        abort_unless($s->status === 'SELESAI', 422, 'Lembar supervisi ditandatangani setelah penilaian selesai.');
        $sebagaiGuru = SupervisiService::gurunya($u, $s) && !SupervisiService::supervisor($u, $s);
        abort_unless($sebagaiGuru || SupervisiService::supervisor($u, $s), 403, 'Lembar ini ditandatangani supervisor dan guru yang disupervisi.');
        abort_unless(TteService::bolehMenandatangani($u), 403, 'Akun ini belum dapat menandatangani secara elektronik.');
        $kolom = $sebagaiGuru ? 'id_tte_guru' : 'id_tte_supervisor';
        abort_if($s->{$kolom}, 422, 'Anda sudah menandatangani lembar ini.');
        if ($sebagaiGuru) abort_unless($s->refleksi, 422, 'Tulis refleksi dulu sebelum menandatangani.');
        $guru = $s->guru?->nama_guru ?? $s->id_guru;
        $judul = "Lembar Supervisi Akademik {$guru} ({$s->tanggal?->format('d-m-Y')})";
        $jabatan = $sebagaiGuru ? 'Guru yang Disupervisi' : ($u->isKepsek() ? null : 'Supervisor');
        $p = TteService::verifikasiPin($u, $request->input('pin'));
        $t = DB::transaction(function () use ($u, $p, $s, $judul, $jabatan, $sebagaiGuru, $kolom) {
            $t = TteService::catat($u, $p, 'SUPERVISI', (string) $s->id, $judul, SupervisiService::sidik($s, $sebagaiGuru), $jabatan ? ['jabatan' => $jabatan] : []);
            $s->update([$kolom => $t->id]);
            return $t;
        });
        return response()->json(['message' => "Ditandatangani secara elektronik (kode {$t->kode}).", 'data' => TteService::ringkas([$t->id])[$t->id]]);
    }

    // ============================== USULAN AI ==============================
    /**
     * Usulan kekuatan/perbaikan/rekomendasi dan tindak lanjut dari skor & catatan (yang sedang diisi di layar atau tersimpan)
     * serta pra-observasi. Tanpa nama guru dan siswa; hasil hanya usulan yang diperiksa supervisor.
     */
    public function ai(Request $request, int $id, SoalAIService $ai)
    {
        $s = $this->ambil($request, $id)->load(['mapel:id_mapel,nama_mapel', 'kelas:id_kelas,nama_kelas']);
        abort_unless(SupervisiService::bolehMenilai($request->user(), $s), 403, 'Usulan AI dipakai supervisor yang ditunjuk atau kepala sekolah.');
        $v = $request->validate(['ai_mode' => ['required', Rule::in(SoalAIService::MODES)], 'skor' => 'nullable|array', 'catatan' => 'nullable|array', 'catatan.*' => 'nullable|string|max:3000']);
        $skor = $request->has('skor') ? ($v['skor'] ?? []) : ($s->skor ?? []);
        $catatan = $request->has('catatan') ? ($v['catatan'] ?? []) : ($s->catatan ?? []);
        $bersih = [];
        foreach ($s->instrumen ?? [] as $ins) foreach ($ins['butir'] ?? [] as $b) {
            $x = $skor[$ins['kode']][$b['kode']] ?? null;
            if (is_numeric($x) && in_array((int) $x, [1, 2, 3, 4], true)) $bersih[$ins['kode']][$b['kode']] = (int) $x;
        }
        abort_unless($bersih, 422, 'Beri skor pada butir instrumen dulu; usulan AI disusun dari skor dan catatan.');
        $h = SupervisiService::hitung($s->instrumen ?? [], $bersih);
        $konteks = [
            'mapel' => $s->mapel?->nama_mapel, 'kelas' => $s->kelas?->nama_kelas,
            'pra_observasi' => array_filter((array) ($s->pra ?? [])),
            'instrumen' => collect($s->instrumen ?? [])->map(fn($ins) => [
                'nama' => $ins['nama'], 'nilai' => $h['per'][$ins['kode']] ?? null,
                'butir' => collect($ins['butir'] ?? [])->map(fn($b) => ['kelompok' => $b['kelompok'], 'uraian' => $b['uraian'], 'skor' => $bersih[$ins['kode']][$b['kode']] ?? null])->values()->all(),
                'catatan' => trim((string) ($catatan[$ins['kode']] ?? '')) ?: null,
            ])->values()->all(),
            'nilai_akhir' => $h['nilai'], 'predikat' => $h['predikat'],
        ];
        $hasil = $ai->catatanSupervisi($konteks, $v['ai_mode']);
        if ($hasil === null) return response()->json(['message' => $ai->galat() ?: 'AI tidak memberi jawaban.'], 422);
        $hari = now(config('app.zona_sekolah'))->startOfDay();
        $teks = fn($x) => mb_substr(trim((string) $x), 0, 3000);
        return response()->json(['data' => [
            'kekuatan' => $teks($hasil['kekuatan'] ?? ''), 'perbaikan' => $teks($hasil['perbaikan'] ?? ''), 'rekomendasi' => $teks($hasil['rekomendasi'] ?? ''),
            'tindak_lanjut' => collect($hasil['tindak_lanjut'] ?? [])->filter(fn($t) => is_array($t) && trim((string) ($t['uraian'] ?? '')) !== '')->take(3)->map(fn($t) => [
                'jenis' => isset(SupervisiTindakLanjut::JENIS[$t['jenis'] ?? '']) ? $t['jenis'] : 'LAINNYA',
                'uraian' => mb_substr(trim((string) $t['uraian']), 0, 1000),
                'tenggat' => $hari->copy()->addWeeks(min(max((int) ($t['minggu'] ?? 2), 1), 8))->toDateString(),
            ])->values()->all(),
        ]]);
    }

    // ============================== TINDAK LANJUT ==============================
    private function aturanTl(): array
    {
        return ['jenis' => ['required', Rule::in(array_keys(SupervisiTindakLanjut::JENIS))], 'uraian' => 'required|string|max:1000', 'tenggat' => 'required|date_format:Y-m-d'];
    }

    private function tl(Request $request, int $idTl): SupervisiTindakLanjut
    {
        $t = SupervisiTindakLanjut::with('supervisi')->findOrFail($idTl);
        abort_unless(SupervisiService::bolehLihat($request->user(), $t->supervisi), 403, 'Anda tidak terlibat dalam supervisi ini.');
        return $t;
    }

    public function tambahTl(Request $request, int $id)
    {
        $s = $this->ambil($request, $id);
        abort_unless(SupervisiService::bolehMenilai($request->user(), $s), 403, 'Tindak lanjut disusun supervisor atau kepala sekolah.');
        abort_unless($s->status === 'SELESAI', 422, 'Tindak lanjut disusun setelah supervisi selesai.');
        $v = $request->validate($this->aturanTl());
        $t = SupervisiTindakLanjut::create(['id_supervisi' => $s->id, 'jenis' => $v['jenis'], 'uraian' => trim($v['uraian']), 'tenggat' => $v['tenggat'], 'status' => 'RENCANA', 'dibuat_oleh' => $request->user()->id]);
        return response()->json(['message' => 'Tindak lanjut ditambahkan.', 'data' => ['id' => $t->id]], 201);
    }

    public function ubahTl(Request $request, int $idTl)
    {
        $t = $this->tl($request, $idTl);
        abort_unless(SupervisiService::bolehMenilai($request->user(), $t->supervisi), 403, 'Tindak lanjut diubah supervisor atau kepala sekolah.');
        $v = $request->validate($this->aturanTl());
        $t->update(['jenis' => $v['jenis'], 'uraian' => trim($v['uraian']), 'tenggat' => $v['tenggat']]);
        return response()->json(['message' => 'Tindak lanjut disimpan.']);
    }

    public function hapusTl(Request $request, int $idTl)
    {
        $t = $this->tl($request, $idTl);
        abort_unless(SupervisiService::bolehMenilai($request->user(), $t->supervisi), 403, 'Tindak lanjut dihapus supervisor atau kepala sekolah.');
        $t->delete();
        return response()->json(['message' => 'Tindak lanjut dihapus.']);
    }

    /** Tandai selesai (dengan catatan hasil) atau kembalikan ke rencana: guru, supervisor, atau kepala sekolah. */
    public function statusTl(Request $request, int $idTl)
    {
        $t = $this->tl($request, $idTl);
        $u = $request->user();
        abort_unless(SupervisiService::gurunya($u, $t->supervisi) || SupervisiService::bolehMenilai($u, $t->supervisi), 403, 'Status tindak lanjut diubah guru, supervisor, atau kepala sekolah.');
        $v = $request->validate(['selesai' => 'required|boolean', 'hasil' => 'nullable|string|max:2000']);
        if ($v['selesai']) {
            abort_unless(trim((string) ($v['hasil'] ?? '')) !== '', 422, 'Tulis hasil tindak lanjutnya.');
            $t->update(['status' => 'SELESAI', 'hasil' => trim($v['hasil']), 'selesai_pada' => now(), 'selesai_oleh' => $u->id]);
            return response()->json(['message' => 'Tindak lanjut ditandai selesai.']);
        }
        $t->update(['status' => 'RENCANA', 'selesai_pada' => null, 'selesai_oleh' => null]);
        return response()->json(['message' => 'Tindak lanjut dikembalikan ke rencana.']);
    }

    // ============================== REKAP & RIWAYAT ==============================
    /** Ringkas satu supervisi untuk rekap/riwayat: nilai per instrumen, tindak lanjut. */
    private function barisRekap(Supervisi $s, array $akun): array
    {
        $h = SupervisiService::hitung($s->instrumen ?? [], $s->skor);
        $hari = now(config('app.zona_sekolah'))->toDateString();
        return [
            'id' => $s->id, 'id_periode' => $s->id_periode, 'periode' => $s->periode ? "{$s->periode->tahun_ajaran} {$s->periode->semester}" : $s->id_periode,
            'tanggal' => $s->tanggal?->format('Y-m-d'), 'id_guru' => $s->id_guru, 'nama_guru' => $s->guru?->nama_guru ?? $s->id_guru,
            'nama_mapel' => $s->mapel?->nama_mapel, 'nama_kelas' => $s->kelas?->nama_kelas, 'nama_supervisor' => $akun[$s->id_supervisor]['nama'] ?? null,
            'status' => $s->status, 'nilai' => $s->status === 'SELESAI' ? $s->nilai : null, 'predikat' => $s->status === 'SELESAI' ? $s->predikat : null,
            'per_instrumen' => $s->status === 'SELESAI' ? $h['per'] : [],
            'ttd_guru' => (bool) $s->id_tte_guru, 'ttd_supervisor' => (bool) $s->id_tte_supervisor,
            'tl_jumlah' => $s->tindakLanjut->count(), 'tl_selesai' => $s->tindakLanjut->where('status', 'SELESAI')->count(),
            'tl_terlambat' => $s->tindakLanjut->filter(fn($t) => $t->status === 'RENCANA' && $t->tenggat?->format('Y-m-d') < $hari)->count(),
        ];
    }

    /** Rekap sekolah satu semester (kepala sekolah, admin, peninjau): per supervisi, sebaran predikat, butir terlemah, guru belum disupervisi. */
    public function rekap(Request $request)
    {
        abort_unless($request->user()->isPengelola(), 403, 'Rekap supervisi sekolah untuk kepala sekolah, admin, dan peninjau.');
        $idPeriode = $this->periode($request);
        $daftar = Supervisi::with(['guru:id_guru,nama_guru', 'kelas:id_kelas,nama_kelas', 'mapel:id_mapel,nama_mapel', 'periode', 'tindakLanjut:id,id_supervisi,status,tenggat'])
            ->where('id_periode', $idPeriode)->orderBy('tanggal')->get();
        $akun = $this->namaAkun($daftar->pluck('id_supervisor'));
        $baris = $daftar->map(fn($s) => $this->barisRekap($s, $akun))->values();
        $selesai = $daftar->where('status', 'SELESAI');
        // Rata-rata skor per butir dari salinan instrumen tiap supervisi yang selesai
        $butir = [];
        $instrumen = [];
        foreach ($selesai as $s) foreach ($s->instrumen ?? [] as $ins) {
            $instrumen[$ins['kode']] ??= $ins['nama'];
            foreach ($ins['butir'] ?? [] as $b) {
                $x = $s->skor[$ins['kode']][$b['kode']] ?? null;
                if ($x === null) continue;
                $k = "{$ins['kode']}|{$b['kode']}";
                $butir[$k] ??= ['instrumen' => $ins['nama'], 'kode' => $b['kode'], 'kelompok' => $b['kelompok'], 'uraian' => $b['uraian'], 'jumlah' => 0, 'n' => 0];
                $butir[$k]['jumlah'] += $x;
                $butir[$k]['n']++;
            }
        }
        $butir = collect($butir)->map(fn($b) => ['rata' => round($b['jumlah'] / $b['n'], 2)] + $b)->sortBy([['rata', 'asc'], ['n', 'desc']])->values();
        foreach (SupervisiInstrumen::orderBy('urutan')->get(['kode', 'nama']) as $i) $instrumen[$i->kode] ??= $i->nama;
        $rataInstrumen = collect($instrumen)->map(function ($nama, $kode) use ($baris) {
            $v = $baris->pluck("per_instrumen.{$kode}")->filter(fn($x) => $x !== null);
            return $v->isNotEmpty() ? round($v->avg(), 2) : null;
        });
        $terjadwal = $daftar->pluck('id_guru')->unique();
        $p = MasterPeriode::find($idPeriode);
        return response()->json([
            'periode' => $p?->only(['id_periode', 'tahun_ajaran', 'semester']),
            'instrumen' => $instrumen,
            'data' => $baris,
            'ringkas' => [
                'jumlah_guru' => Teacher::count(), 'terjadwal' => $terjadwal->count(), 'supervisi' => $daftar->count(), 'selesai' => $selesai->count(),
                'rata' => $selesai->count() ? round($selesai->avg('nilai'), 2) : null,
                'predikat' => collect(SupervisiService::PREDIKAT)->mapWithKeys(fn($x) => [$x[1] => $selesai->where('predikat', $x[1])->count()]),
                'rata_instrumen' => $rataInstrumen,
                'tl_jumlah' => $baris->sum('tl_jumlah'), 'tl_selesai' => $baris->sum('tl_selesai'), 'tl_terlambat' => $baris->sum('tl_terlambat'),
            ],
            'butir_lemah' => $butir->take(8)->values(),
            'belum' => Teacher::whereNotIn('id_guru', $terjadwal)->orderBy('nama_guru')->get(['id_guru', 'nama_guru']),
            'periodes' => MasterPeriode::orderByDesc('tahun_ajaran')->orderByDesc('semester')->get(['id_periode', 'tahun_ajaran', 'semester', 'status_aktif']),
        ]);
    }

    /** Riwayat supervisi seorang guru lintas semester (guru itu sendiri, kepala sekolah, admin, peninjau). */
    public function riwayat(Request $request)
    {
        $v = $request->validate(['id_guru' => 'required|exists:teachers,id_guru']);
        $u = $request->user();
        abort_unless($u->isPengelola() || ($u->id_guru && $u->id_guru === $v['id_guru']), 403, 'Riwayat supervisi hanya untuk guru itu sendiri dan pimpinan sekolah.');
        $daftar = Supervisi::with(['guru:id_guru,nama_guru', 'kelas:id_kelas,nama_kelas', 'mapel:id_mapel,nama_mapel', 'periode', 'tindakLanjut:id,id_supervisi,status,tenggat'])
            ->where('id_guru', $v['id_guru'])->where('status', 'SELESAI')->orderBy('tanggal')->get();
        $akun = $this->namaAkun($daftar->pluck('id_supervisor'));
        $baris = $daftar->map(fn($s) => $this->barisRekap($s, $akun))->values();
        $instrumen = [];
        foreach ($daftar as $s) foreach ($s->instrumen ?? [] as $ins) $instrumen[$ins['kode']] ??= $ins['nama'];
        return response()->json([
            'guru' => Teacher::where('id_guru', $v['id_guru'])->first(['id_guru', 'nama_guru']),
            'instrumen' => $instrumen,
            'data' => $baris->map(fn($b, $i) => $b + ['selisih' => $i > 0 && $b['nilai'] !== null && $baris[$i - 1]['nilai'] !== null ? round($b['nilai'] - $baris[$i - 1]['nilai'], 2) : null])->values(),
        ]);
    }

    // ============================== INSTRUMEN ==============================
    public function instrumen()
    {
        return response()->json(['data' => SupervisiInstrumen::orderBy('urutan')->get(), 'skala' => SupervisiInstrumen::SKALA]);
    }

    public function simpanInstrumen(Request $request, string $kode)
    {
        $this->kelola($request);
        $i = SupervisiInstrumen::where('kode', $kode)->firstOrFail();
        if ($request->boolean('bawaan')) {
            $b = SupervisiInstrumen::bawaan($kode);
            $i->update(['nama' => $b['nama'], 'petunjuk' => $b['petunjuk'], 'butir' => $b['butir'], 'diubah_oleh' => $request->user()->id]);
            return response()->json(['message' => 'Instrumen dikembalikan ke isi bawaan.', 'data' => $i]);
        }
        $v = $request->validate([
            'nama' => 'required|string|max:150', 'petunjuk' => 'nullable|string|max:1000',
            'butir' => 'required|array|min:1|max:40',
            'butir.*.kelompok' => 'required|string|max:60', 'butir.*.uraian' => 'required|string|max:300',
            'butir.*.kode' => 'nullable|string|max:12',
        ]);
        // Kode butir dipertahankan bila ada (riwayat supervisi memakai salinannya sendiri), butir baru diberi kode unik
        $awalan = ['TELAAH_MODUL' => 'TM', 'OBSERVASI' => 'OB', 'PASCA' => 'PO'][$kode];
        $dipakai = [];
        $butir = [];
        $nomor = collect($i->butir)->map(fn($b) => (int) preg_replace('/\D/', '', $b['kode'] ?? ''))->max() ?: 0;
        foreach ($v['butir'] as $b) {
            $k = trim((string) ($b['kode'] ?? ''));
            if ($k === '' || isset($dipakai[$k])) $k = $awalan . (++$nomor);
            $dipakai[$k] = true;
            $butir[] = ['kode' => $k, 'kelompok' => trim($b['kelompok']), 'uraian' => trim($b['uraian'])];
        }
        $i->update(['nama' => trim($v['nama']), 'petunjuk' => trim((string) ($v['petunjuk'] ?? '')) ?: null, 'butir' => $butir, 'diubah_oleh' => $request->user()->id]);
        return response()->json(['message' => 'Instrumen disimpan. Supervisi yang sudah dijadwalkan tetap memakai butir lama.', 'data' => $i]);
    }
}
