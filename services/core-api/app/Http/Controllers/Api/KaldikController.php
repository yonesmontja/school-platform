<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Kaldik;
use App\Models\KaldikAgenda;
use App\Models\KaldikVersi;
use App\Models\MasterPeriode;
use App\Services\KaldikService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Kalender Akademik. Semua akun membaca; admin & kepala sekolah menyusun salinan kerja; hanya kepala sekolah menetapkan.
 * Yang berlaku di sistem adalah versi terakhir yang ditetapkan.
 */
class KaldikController extends Controller
{
    public function __construct(private KaldikService $kaldik) {}

    public function index(Request $request)
    {
        $u = $request->user();
        // Akun portal (orang tua/siswa) hanya melihat Kaldik yang sudah ditetapkan
        $ada = Kaldik::orderByDesc('tahun_ajaran')->when($u->isPortal(), fn($q) => $q->where('versi', '>', 0))
            ->get(['id_kaldik', 'tahun_ajaran', 'status', 'versi', 'updated_at']);
        return response()->json([
            'data' => $ada,
            'tahun_ajaran' => MasterPeriode::orderByDesc('tahun_ajaran')->pluck('tahun_ajaran')->unique()->values(),
            'tahun_aktif' => MasterPeriode::where('status_aktif', 'AKTIF')->value('tahun_ajaran'),
            'kategori' => collect(Kaldik::KATEGORI)->map(fn($k, $id) => ['id' => $id, 'label' => $k[0], 'pengaruh' => $k[1], 'warna' => $k[2]])->values(),
            'pengaruh' => Kaldik::PENGARUH, 'sumber' => Kaldik::SUMBER,
            'boleh' => ['ubah' => $u->isAdmin() || $u->isKepsek(), 'tetapkan' => $u->isKepsek()],
        ]);
    }

    public function show(Request $request, string $id)
    {
        abort_if($request->user()->isPortal(), 403, 'Salinan kerja Kaldik hanya untuk staf sekolah; lihat versi yang berlaku.');
        $k = Kaldik::with('agenda')->findOrFail($id);
        $ringkasan = $this->kaldik->ringkasan($k);
        $riwayat = $k->riwayat()->get(['id', 'id_kaldik', 'versi', 'nomor_sk', 'tanggal_penetapan', 'penetap', 'alasan', 'ringkasan', 'created_at']);
        return response()->json([
            'data' => $k, 'ringkasan' => $ringkasan, 'peringatan' => $this->kaldik->peringatan($k, $ringkasan),
            'rentang' => $this->kaldik->rentang($k), 'riwayat' => $riwayat, 'berlaku' => $riwayat->first(),
        ]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'tahun_ajaran' => ['required', 'regex:/^\d{4}\/\d{4}$/', Rule::unique('kaldik', 'tahun_ajaran')],
            'standar' => 'boolean',
        ], ['tahun_ajaran.unique' => 'Kalender Akademik tahun ajaran ini sudah ada.', 'tahun_ajaran.regex' => 'Format tahun ajaran: 2026/2027.']);
        [$a, $b] = array_map('intval', explode('/', $data['tahun_ajaran']));
        abort_if($b !== $a + 1, 422, 'Tahun ajaran harus dua tahun berurutan, mis. 2026/2027.');
        $k = $this->kaldik->buat($data['tahun_ajaran'], $request->boolean('standar', true));
        return response()->json(['message' => 'Draf Kalender Akademik dibuat. Periksa agenda bertanda perlu dicek, lalu kepala sekolah menetapkannya.', 'data' => $k], 201);
    }

    public function update(Request $request, string $id)
    {
        $k = Kaldik::findOrFail($id);
        [$a, $b] = $k->tahun();
        $data = $request->validate([
            'ganjil_mulai' => "required|date_format:Y-m-d|after_or_equal:{$a}-06-01|before_or_equal:{$a}-09-30",
            'ganjil_selesai' => 'required|date_format:Y-m-d|after:ganjil_mulai',
            'genap_mulai' => 'required|date_format:Y-m-d|after:ganjil_selesai',
            'genap_selesai' => "required|date_format:Y-m-d|after:genap_mulai|before_or_equal:{$b}-07-31",
            'hari_sekolah' => 'required|array|min:5|max:6',
            'hari_sekolah.*' => 'integer|between:1,6|distinct',
            'target_minggu' => 'required|integer|between:10,26',
            'rujukan' => 'nullable|string|max:300',
            'catatan' => 'nullable|string|max:2000',
        ], [
            'genap_mulai.after' => 'Semester genap harus dimulai sesudah semester ganjil selesai.',
            'hari_sekolah.min' => 'Pilih minimal 5 hari sekolah (Senin–Jumat).',
            'ganjil_mulai.after_or_equal' => "Semester ganjil dimulai antara Juni dan September {$a}.",
            'ganjil_mulai.before_or_equal' => "Semester ganjil dimulai antara Juni dan September {$a}.",
        ]);
        foreach (['ganjil', 'genap'] as $s) {
            abort_if(Carbon::parse($data["{$s}_mulai"])->diffInDays($data["{$s}_selesai"]) > 220, 422, 'Satu semester paling lama sekitar 7 bulan.');
        }
        $data['hari_sekolah'] = array_values(array_map('intval', $data['hari_sekolah']));
        sort($data['hari_sekolah']);
        abort_if(array_slice($data['hari_sekolah'], 0, 5) !== [1, 2, 3, 4, 5], 422, 'Hari sekolah minimal Senin–Jumat; Sabtu boleh ditambahkan.');
        $k->fill($data);
        if ($k->isDirty()) {
            $k->save();
            $k->tandaiDiubah();
        }
        return response()->json(['message' => 'Pengaturan Kaldik disimpan.']);
    }

    public function destroy(string $id)
    {
        $k = Kaldik::findOrFail($id);
        abort_if($k->versi > 0, 422, 'Kaldik yang sudah pernah ditetapkan tidak bisa dihapus; buat revisi bila perlu.');
        $k->delete();
        return response()->json(['message' => 'Draf Kaldik dihapus.']);
    }

    public function simpanAgenda(Request $request, string $id)
    {
        $k = Kaldik::findOrFail($id);
        $g = $k->agenda()->create($this->validAgenda($request, $k));
        $k->tandaiDiubah();
        return response()->json(['message' => 'Agenda ditambahkan.', 'data' => $g], 201);
    }

    public function ubahAgenda(Request $request, int $agenda)
    {
        $g = KaldikAgenda::with('kaldik')->findOrFail($agenda);
        $g->fill($this->validAgenda($request, $g->kaldik));
        if ($g->isDirty()) {
            $g->save();
            $g->kaldik->tandaiDiubah();
        }
        return response()->json(['message' => 'Agenda diperbarui.', 'data' => $g]);
    }

    public function hapusAgenda(int $agenda)
    {
        $g = KaldikAgenda::with('kaldik')->findOrFail($agenda);
        $g->delete();
        $g->kaldik->tandaiDiubah();
        return response()->json(['message' => 'Agenda dihapus.']);
    }

    public function dampak(string $id)
    {
        return response()->json($this->kaldik->dampak(Kaldik::with('agenda')->findOrFail($id)));
    }

    /** Pratinjau satu perubahan agenda (seret di kalender) tanpa menyimpan. */
    public function simulasi(Request $request, string $id)
    {
        $k = Kaldik::with('agenda')->findOrFail($id);
        [$a, $b] = $k->tahun();
        $data = $request->validate([
            'id' => 'nullable|integer',
            'mulai' => "required|date_format:Y-m-d|after_or_equal:{$a}-06-01|before_or_equal:{$b}-07-31",
            'selesai' => "required|date_format:Y-m-d|after_or_equal:mulai|before_or_equal:{$b}-07-31",
            'pengaruh' => ['nullable', Rule::in(array_keys(Kaldik::PENGARUH))],
            'kategori' => ['nullable', Rule::in(array_keys(Kaldik::KATEGORI))],
            'nama' => 'nullable|string|max:150',
            'hapus' => 'boolean',
        ]);
        abort_if(!empty($data['id']) && !$k->agenda->contains('id', (int) $data['id']), 404, 'Agenda tidak ditemukan di Kaldik ini.');
        if (!empty($data['id'])) $data['id'] = (int) $data['id'];
        return response()->json($this->kaldik->simulasi($k, $data));
    }

    /** Jumlah data (nilai, presensi, jurnal, jadwal, ujian) per tanggal di rentang Kaldik, untuk penanda di kalender. */
    public function isiTanggal(string $id)
    {
        $k = Kaldik::findOrFail($id);
        [$a, $b] = $k->tahun();
        return response()->json(['data' => (object) $this->kaldik->dataPada(["{$a}-06-01", "{$b}-07-31"], true)]);
    }

    /** Akun portal tidak menerima alamat berkas goresan (gambar tanda tangan hanya untuk staf). */
    private static function tanpaGoresanPortal(?array $tte): ?array
    {
        return $tte && request()->user()?->isPortal() ? \App\Services\TteService::tanpaBerkas($tte) : $tte;
    }

    public function tetapkan(Request $request, string $id)
    {
        $data = $request->validate([
            'nomor_sk' => 'nullable|string|max:120',
            'tanggal_penetapan' => 'nullable|date_format:Y-m-d',
            'alasan' => 'nullable|string|max:1000',
            'pin' => 'nullable|string|max:10',
        ]);
        $k = Kaldik::findOrFail($id);
        abort_if($k->status === 'DITETAPKAN', 422, 'Tidak ada perubahan sejak penetapan terakhir.');
        // Kepala sekolah yang sudah membuat PIN menetapkan dengan PIN (tanda tangan elektronik + stempel)
        $u = $request->user();
        $profilTtd = \App\Services\TteService::siap($u) ? \App\Services\TteService::verifikasiPin($u, $request->input('pin')) : null;
        unset($data['pin']);
        $v = $this->kaldik->tetapkan($k, $u, $data, $profilTtd);
        return response()->json([
            'message' => "Kalender Akademik {$k->tahun_ajaran} versi {$v->versi} ditetapkan dan diterapkan ke semester, hari libur, jadwal, presensi, dan Prota/Promes.",
            'versi' => $v->versi, 'sinkron' => $v->getAttribute('sinkron'),
        ]);
    }

    /**
     * Data dokumen resmi Kaldik untuk ekspor PDF/XLSX/PNG: salinan kerja, atau versi yang ditetapkan (?versi=n) dengan
     * kepala sekolah penetap yang dibekukan saat itu. Ringkasan minggu dihitung dengan aturan yang sama dengan Promes.
     */
    public function ekspor(Request $request, string $id)
    {
        $k = Kaldik::with('agenda')->findOrFail($id);
        $v = $request->filled('versi') ? KaldikVersi::where('id_kaldik', $id)->where('versi', (int) $request->query('versi'))->firstOrFail() : null;
        abort_if(!$v && $request->user()->isPortal(), 403, 'Salinan kerja Kaldik hanya untuk staf sekolah; unduh versi yang berlaku.');
        return response()->json($this->isiEkspor($k, $v));
    }

    /**
     * Kaldik yang berlaku untuk dilihat semua akun (portal orang tua/siswa, dasbor): versi terakhir yang ditetapkan untuk
     * ?tahun= (bawaan: tahun ajaran aktif, bila belum ada: Kaldik terakhir yang ditetapkan), beserta agenda mendatang.
     */
    public function berlaku(Request $request)
    {
        $ta = $request->query('tahun') ?: MasterPeriode::where('status_aktif', 'AKTIF')->value('tahun_ajaran');
        $k = Kaldik::with('agenda')->where('versi', '>', 0)->where('tahun_ajaran', $ta)->first()
            ?? ($request->filled('tahun') ? null : Kaldik::with('agenda')->where('versi', '>', 0)->orderByDesc('tahun_ajaran')->first());
        if (!$k) return response()->json(['data' => null, 'tahun_ajaran' => $ta]);
        $v = KaldikVersi::where('id_kaldik', $k->id_kaldik)->orderByDesc('versi')->first();
        $isi = $this->isiEkspor($k, $v);
        $hariIni = now(config('app.zona_sekolah'))->toDateString();
        $isi['agenda_mendatang'] = collect($isi['agenda'])->filter(fn($g) => $g['selesai'] >= $hariIni)->take(10)->values()->all();
        $isi['hari_ini'] = $hariIni;
        return response()->json(['data' => $isi, 'tahun_ajaran' => $k->tahun_ajaran]);
    }

    /** Salin Kaldik ke tahun ajaran sesudahnya sebagai draf baru (tanggal digeser ke hari yang sama). */
    public function salin(Request $request, string $id)
    {
        $src = Kaldik::with('agenda')->findOrFail($id);
        $data = $request->validate([
            'tahun_ajaran' => ['required', 'regex:/^\d{4}\/\d{4}$/', Rule::unique('kaldik', 'tahun_ajaran')],
        ], ['tahun_ajaran.unique' => 'Kalender Akademik tahun ajaran tujuan sudah ada.', 'tahun_ajaran.regex' => 'Format tahun ajaran: 2027/2028.']);
        [$a, $b] = array_map('intval', explode('/', $data['tahun_ajaran']));
        abort_if($b !== $a + 1, 422, 'Tahun ajaran harus dua tahun berurutan, mis. 2027/2028.');
        abort_if(!$src->ganjil_mulai, 422, 'Kaldik sumber belum punya tanggal semester.');
        $k = $this->kaldik->salin($src, $data['tahun_ajaran']);
        return response()->json([
            'message' => "Kaldik {$src->tahun_ajaran} disalin ke {$k->tahun_ajaran} sebagai draf. Periksa agenda bertanda perlu dicek (terutama libur bergerak), lalu kepala sekolah menetapkannya.",
            'data' => ['id_kaldik' => $k->id_kaldik, 'tahun_ajaran' => $k->tahun_ajaran, 'jumlah_agenda' => $k->agenda->count(), 'dilewati' => $k->getAttribute('dilewati')],
        ], 201);
    }

    /** Isi dokumen Kaldik (salinan kerja atau satu versi) untuk ekspor dan tampilan baca. */
    private function isiEkspor(Kaldik $k, ?KaldikVersi $v): array
    {
        $sumber = $v ? $this->kaldik->dariVersi($v) : $k;
        $agenda = $sumber->agenda->sortBy(fn($g) => $g->mulai->format('Y-m-d') . $g->selesai->format('Y-m-d'))->values();
        $f = fn($d) => $d instanceof Carbon ? $d->format('Y-m-d') : ($d ? Carbon::parse($d)->format('Y-m-d') : null);
        return [
            'kaldik' => [
                'id_kaldik' => $k->id_kaldik, 'tahun_ajaran' => $k->tahun_ajaran,
                'ganjil_mulai' => $f($sumber->ganjil_mulai), 'ganjil_selesai' => $f($sumber->ganjil_selesai),
                'genap_mulai' => $f($sumber->genap_mulai), 'genap_selesai' => $f($sumber->genap_selesai),
                'hari_sekolah' => $sumber->hari_sekolah ?: [1, 2, 3, 4, 5], 'target_minggu' => $sumber->target_minggu,
                'rujukan' => $sumber->rujukan, 'catatan' => $sumber->catatan,
            ],
            'agenda' => $agenda->map(fn($g) => [
                'nama' => $g->nama, 'kategori' => $g->kategori, 'pengaruh' => $g->pengaruh, 'sumber' => $g->sumber,
                'mulai' => $f($g->mulai), 'selesai' => $f($g->selesai), 'perlu_cek' => (bool) $g->perlu_cek, 'warna' => $g->warna, 'keterangan' => $g->keterangan,
            ])->all(),
            'ringkasan' => $this->kaldik->ringkasan($sumber, $sumber->agenda),
            'status' => $v ? 'DITETAPKAN' : $k->status,
            'versi' => $v ? $v->only(['versi', 'nomor_sk', 'tanggal_penetapan', 'penetap', 'alasan']) + ['tte' => $v->id_tte ? self::tanpaGoresanPortal(\App\Services\TteService::ringkas([$v->id_tte])[$v->id_tte] ?? null) : null] : null,
            'versi_berlaku' => $k->versi,
            'kategori' => collect(Kaldik::KATEGORI)->map(fn($x, $id) => ['label' => $x[0], 'warna' => $x[2]])->all(),
        ];
    }

    public function versi(string $id, int $versi)
    {
        return response()->json(['data' => KaldikVersi::where('id_kaldik', $id)->where('versi', $versi)->firstOrFail()]);
    }

    private function validAgenda(Request $request, Kaldik $k): array
    {
        [$a, $b] = $k->tahun();
        $pesan = "Tanggal agenda harus di tahun ajaran {$k->tahun_ajaran} (Juni {$a} – Juli {$b}).";
        $data = $request->validate([
            'nama' => 'required|string|max:150',
            'kategori' => ['required', Rule::in(array_keys(Kaldik::KATEGORI))],
            'pengaruh' => ['nullable', Rule::in(array_keys(Kaldik::PENGARUH))],
            'mulai' => "required|date_format:Y-m-d|after_or_equal:{$a}-06-01|before_or_equal:{$b}-07-31",
            'selesai' => "nullable|date_format:Y-m-d|after_or_equal:mulai|before_or_equal:{$b}-07-31",
            'sumber' => ['nullable', Rule::in(array_keys(Kaldik::SUMBER))],
            'perlu_cek' => 'boolean',
            'warna' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'keterangan' => 'nullable|string|max:1000',
        ], ['mulai.after_or_equal' => $pesan, 'mulai.before_or_equal' => $pesan, 'selesai.before_or_equal' => $pesan, 'selesai.after_or_equal' => 'Tanggal selesai tidak boleh sebelum tanggal mulai.']);
        $data['selesai'] ??= $data['mulai'];
        abort_if(Carbon::parse($data['mulai'])->diffInDays($data['selesai']) > 62, 422, 'Satu agenda paling lama 2 bulan; pecah menjadi beberapa agenda.');
        $data['pengaruh'] ??= Kaldik::KATEGORI[$data['kategori']][1];
        $data['sumber'] ??= 'SEKOLAH';
        $data['perlu_cek'] = $request->boolean('perlu_cek');
        return $data;
    }
}
