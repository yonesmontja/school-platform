<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Pengumuman;
use App\Models\PengumumanKonfirmasi;
use App\Models\SchoolSetting;
use App\Services\PengumumanAIService;
use App\Services\PengumumanService;
use App\Services\PengumumanWaService;
use App\Services\RiwayatRombel;
use App\Services\TugasService;
use App\Services\VersiCatatan;
use App\Services\WhatsAppService;
use App\Support\HtmlAman;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Pengumuman: kepala sekolah/admin/operator ditunjuk untuk seluruh sekolah; wali kelas ke kelas binaannya; pembina ke
 * anggota ekskulnya. Tayang di dasbor & portal sesuai sasaran, dengan jadwal tayang, kedaluwarsa (arsip), sematkan,
 * lampiran privat, riwayat versi, dan tanda dibaca per akun.
 */
class PengumumanController extends Controller
{
    private function milik(Request $request, int $id): Pengumuman
    {
        $p = Pengumuman::findOrFail($id);
        abort_unless(PengumumanService::bolehKelola($request->user(), $p), 403, 'Pengumuman ini hanya bisa diubah pembuatnya, kepala sekolah, atau admin.');
        return $p;
    }

    public function index(Request $request)
    {
        $request->validate(['arsip' => 'nullable|boolean', 'kelola' => 'nullable|boolean']);
        $u = $request->user();
        $bolehBuat = PengumumanService::bolehBuat($u);
        if ($request->boolean('kelola') && !$u->isPortal()) {
            $daftar = Pengumuman::query()->when(!PengumumanService::bolehLihatSemua($u), fn($q) => $q->where('dibuat_oleh', $u->id))
                ->orderByDesc('tayang_mulai')->orderByDesc('id')->limit(300)->get();
            $jumlahBaca = DB::table('pengumuman_dibaca')->whereIn('id_pengumuman', $daftar->pluck('id'))->selectRaw('id_pengumuman, count(*) as n')
                ->groupBy('id_pengumuman')->pluck('n', 'id_pengumuman');
            $data = $daftar->map(fn($p) => PengumumanService::ringkas($p, $u) + [
                'jumlah_dibaca' => (int) ($jumlahBaca[$p->id] ?? 0),
                'konfirmasi' => PengumumanService::ringkasKonfirmasi($p),
            ]);
        } else {
            $daftar = PengumumanService::untukAkun($u, $request->boolean('arsip'));
            $baca = PengumumanService::dibaca($u, $daftar->pluck('id'));
            $jawabku = PengumumanService::jawabanSaya($u, $daftar->pluck('id'));
            $data = $daftar->map(fn($p) => PengumumanService::ringkas($p, $u, $baca[$p->id] ?? null) + [
                'jawaban_saya' => $jawabku->get($p->id)?->values()->map(fn($k) => $k->ringkas())->values() ?? [],
            ]);
        }
        return response()->json([
            'data' => $data->values(),
            'boleh_buat' => $bolehBuat,
            'boleh_lihat_semua' => PengumumanService::bolehLihatSemua($u),
            'pilihan' => $bolehBuat ? PengumumanService::pilihan($u) : null,
            'belum' => PengumumanService::belumDibaca($u)->count(),
            'perlu_konfirmasi' => PengumumanService::perluKonfirmasi($u)->count(),
        ]);
    }

    /** Pengumuman tayang yang belum dibaca (untuk lencana & pita Darurat) dan yang menunggu konfirmasi. */
    public function belum(Request $request)
    {
        $u = $request->user();
        $belum = PengumumanService::belumDibaca($u);
        $konfirmasi = PengumumanService::perluKonfirmasi($u);
        return response()->json([
            'jumlah' => $belum->count(),
            'konfirmasi' => $konfirmasi->count(),
            'darurat' => $belum->where('kategori', 'DARURAT')->take(3)->map(fn($p) => ['id' => $p->id, 'judul' => $p->judul,
                'tayang_lokal' => PengumumanService::waktuLokal($p->tayang_mulai)])->values(),
            // Pengumuman yang menunggu konfirmasi (paling lama menunggu lebih dulu)
            'menunggu' => $konfirmasi->take(3)->map(fn($x) => ['id' => $x['pengumuman']->id, 'judul' => $x['pengumuman']->judul,
                'pertanyaan' => $x['pengumuman']->pertanyaan_konfirmasi, 'siswa' => $x['siswa']->pluck('nama_siswa')->all(),
                'tenggat_lokal' => PengumumanService::waktuLokal($x['pengumuman']->tenggat_konfirmasi)])->values(),
        ]);
    }

    public function show(Request $request, int $id)
    {
        $u = $request->user();
        $p = Pengumuman::findOrFail($id);
        $milik = (int) $p->dibuat_oleh === (int) $u->id;
        $penerima = (PengumumanService::pencocok($u))($p);
        $kelola = !$u->isPortal() && PengumumanService::bolehLihatSemua($u);
        abort_unless($milik || $kelola || ($penerima && $p->status() !== 'TERJADWAL'), 404, 'Pengumuman tidak ditemukan.');
        if ($penerima && !$milik && $p->status() === 'AKTIF') PengumumanService::tandaiDibaca($u, $p);
        $baca = PengumumanService::dibaca($u, collect([$p->id]));
        $boleh = PengumumanService::bolehKelola($u, $p) || PengumumanService::bolehRekap($u, $p);

        // Konfirmasi: siswa anak yang tercakup (untuk portal) + jawaban yang sudah ada
        $konfirmasi = null;
        if ($p->mintaKonfirmasi() && $u->isPortal()) {
            $anak = PengumumanService::siswaPenerima($p)->filter(fn($s) => in_array($s['id_siswa'], $u->siswaTerjangkau(), true))->values();
            if ($anak->isNotEmpty()) {
                $jawab = PengumumanService::jawaban($p);
                $konfirmasi = [
                    'pertanyaan' => $p->pertanyaan_konfirmasi, 'tenggat_lokal' => PengumumanService::waktuLokal($p->tenggat_konfirmasi),
                    'tutup' => $p->konfirmasiTutup(),
                    'siswa' => $anak->map(fn($s) => ['id_siswa' => $s['id_siswa'], 'nama_siswa' => $s['nama_siswa'], 'nama_kelas' => $s['nama_kelas']]
                        + ($jawab->has($s['id_siswa']) ? ['jawaban' => $jawab[$s['id_siswa']]->ringkas()] : []))->all(),
                ];
            }
        }
        return response()->json(['data' => PengumumanService::ringkas($p, $u, $baca[$p->id] ?? null) + [
            'versi' => $boleh ? (VersiCatatan::riwayat('pengumuman', [(string) $p->id])[(string) $p->id] ?? collect())->values() : [],
            'konfirmasi' => $konfirmasi,
        ]]);
    }

    private function validasi(Request $request): array
    {
        return $request->validate([
            'judul' => 'required|string|max:200',
            'isi' => 'nullable|string|max:100000',
            'kategori' => ['required', Rule::in(array_keys(Pengumuman::KATEGORI))],
            'sasaran' => ['required', Rule::in(Pengumuman::SASARAN)],
            'target' => 'nullable|array|max:100',
            'target.*' => 'nullable',
            'disematkan' => 'nullable|boolean',
            'tayang_mulai' => 'nullable|date_format:Y-m-d H:i',
            'kedaluwarsa' => 'nullable|date_format:Y-m-d H:i',
            'perlu_konfirmasi' => 'nullable|boolean',
            'pertanyaan_konfirmasi' => 'nullable|string|max:200',
            'tenggat_konfirmasi' => 'nullable|date_format:Y-m-d H:i',
            'publik' => 'nullable|boolean',
            'sumber' => 'nullable|array',
            'sumber.jenis' => 'required_with:sumber|in:KALDIK',
            'sumber.id_agenda' => 'required_with:sumber|integer|exists:kaldik_agenda,id',
            'keterangan' => 'nullable|string|max:300',
        ], ['judul.required' => 'Judul pengumuman wajib diisi.']);
    }

    private static function waktu(?string $teks): ?Carbon
    {
        return $teks ? Carbon::createFromFormat('Y-m-d H:i', $teks, config('app.zona_sekolah'))->utc() : null;
    }

    /** Kolom tersimpan dari permintaan yang sudah divalidasi. */
    private function isian(Request $request, array $v, ?Pengumuman $lama = null): array
    {
        $u = $request->user();
        [$target, $peran] = PengumumanService::periksaSasaran($u, $v['sasaran'], (array) ($v['target'] ?? []));
        if ($lama && (int) $lama->dibuat_oleh !== (int) $u->id) $peran = $lama->peran_pembuat;
        $tayang = self::waktu($v['tayang_mulai'] ?? null) ?? ($lama?->tayang_mulai ?? now());
        $habis = self::waktu($v['kedaluwarsa'] ?? null);
        abort_if($habis && $habis->lte($tayang), 422, 'Tanggal kedaluwarsa harus sesudah waktu tayang.');
        $isi = HtmlAman::bersihkan($v['isi'] ?? null);
        abort_if(trim($v['judul']) === '', 422, 'Judul pengumuman wajib diisi.');

        // Konfirmasi hanya masuk akal bila sasarannya menyentuh portal (orang tua & siswa)
        $minta = (bool) ($v['perlu_konfirmasi'] ?? false) && in_array($v['sasaran'], ['SEMUA', 'PORTAL', 'TINGKAT', 'KELAS', 'EKSKUL'], true);
        $pertanyaan = trim((string) ($v['pertanyaan_konfirmasi'] ?? ''));
        if ($minta && $pertanyaan === '') throw ValidationException::withMessages(['pertanyaan_konfirmasi' => 'Tuliskan pertanyaan konfirmasi.']);
        $tenggatKonfirmasi = $minta ? self::waktu($v['tenggat_konfirmasi'] ?? null) : null;
        if ($tenggatKonfirmasi && $tenggatKonfirmasi->lte($tayang)) throw ValidationException::withMessages(['tenggat_konfirmasi' => 'Tenggat konfirmasi harus sesudah waktu tayang.']);

        // Tampil di beranda publik: hanya kepala sekolah/admin, hanya sasaran Semua warga sekolah
        $bolehPublik = $u->isAdmin() || $u->isKepsek();
        $mintaPublik = (bool) ($v['publik'] ?? false);
        if ($mintaPublik && !$bolehPublik) abort(403, 'Hanya kepala sekolah atau admin yang bisa menampilkan pengumuman di beranda publik.');
        if ($mintaPublik && $v['sasaran'] !== 'SEMUA') throw ValidationException::withMessages(['publik' => 'Beranda publik hanya untuk pengumuman sasaran Semua warga sekolah.']);
        // Yang tidak berhak tetap mempertahankan status publik lama (form mereka tidak menampilkan pilihan ini)
        $publik = $bolehPublik ? $mintaPublik : ((bool) ($lama?->publik) && $v['sasaran'] === 'SEMUA');

        return [
            'judul' => trim($v['judul']), 'isi' => $isi, 'kategori' => $v['kategori'], 'sasaran' => $v['sasaran'], 'target' => $target,
            'disematkan' => (bool) ($v['disematkan'] ?? false), 'tayang_mulai' => $tayang, 'kedaluwarsa' => $habis, 'peran_pembuat' => $peran,
            'perlu_konfirmasi' => $minta, 'pertanyaan_konfirmasi' => $minta ? $pertanyaan : null,
            'tenggat_konfirmasi' => $tenggatKonfirmasi,
            'publik' => $publik,
            // Asal pengumuman (mis. agenda Kaldik); tanpa kiriman, asal lama dipertahankan
            'sumber' => array_key_exists('sumber', $v) ? self::sumber($v['sumber']) : $lama?->sumber,
        ];
    }

    /** Asal pengumuman yang disimpan: hanya jenis & id yang sudah tervalidasi (agenda Kaldik harus ada). */
    private static function sumber(?array $s): ?array
    {
        if (!$s) return null;
        $agenda = \App\Models\KaldikAgenda::find((int) $s['id_agenda']);
        return ['jenis' => 'KALDIK', 'id_agenda' => (int) $s['id_agenda'], 'id_kaldik' => $agenda?->id_kaldik, 'nama' => $agenda?->nama];
    }

    /**
     * Beranda publik (tanpa login): pengumuman yang ditandai tampil di beranda, sudah tayang & belum lewat.
     * Hanya judul, tanggal, dan ringkasan teks; tanpa lampiran, konfirmasi, atau data penerima.
     */
    public function publik()
    {
        $sekarang = now();
        $data = Pengumuman::query()->where('publik', true)->where('sasaran', 'SEMUA')
            ->where(fn ($q) => $q->whereNull('tayang_mulai')->orWhere('tayang_mulai', '<=', $sekarang))
            ->where(fn ($q) => $q->whereNull('kedaluwarsa')->orWhere('kedaluwarsa', '>', $sekarang))
            ->orderByDesc('disematkan')->orderByDesc('tayang_mulai')->limit(5)->get();
        return response()->json(['data' => $data->map(fn (Pengumuman $p) => [
            'id' => $p->id, 'judul' => $p->judul,
            'kategori' => Pengumuman::KATEGORI[$p->kategori] ?? $p->kategori,
            'tayang' => PengumumanService::waktuLokal($p->tayang_mulai),
            'sematkan' => (bool) $p->disematkan,
            'ringkas' => \Illuminate\Support\Str::limit(HtmlAman::teks($p->isi), 280),
        ])->values()]);
    }

    public function store(Request $request)
    {
        $u = $request->user();
        abort_unless(PengumumanService::bolehBuat($u), 403, 'Pengumuman dibuat kepala sekolah, admin, operator yang ditunjuk, wali kelas, atau pembina ekskul.');
        $v = $this->validasi($request);
        $p = DB::transaction(function () use ($request, $v, $u) {
            $p = Pengumuman::create($this->isian($request, $v) + [
                'id_periode' => RiwayatRombel::periodeAktif(), 'dibuat_oleh' => $u->id, 'nama_pembuat' => $u->name,
            ]);
            LampiranController::tautkan('pengumuman', (string) $p->id, $p->isi);
            VersiCatatan::simpan('pengumuman', (string) $p->id, ['judul' => $p->judul, 'isi' => $p->isi], 'Dibuat', $u->id);
            return $p;
        });
        return response()->json(['message' => $p->status() === 'TERJADWAL' ? 'Pengumuman dijadwalkan.' : 'Pengumuman ditayangkan.', 'data' => PengumumanService::ringkas($p, $u)], 201);
    }

    public function update(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        $u = $request->user();
        $v = $this->validasi($request);
        $isian = $this->isian($request, $v, $p);
        $sudahTayang = $p->tayang_mulai && $p->tayang_mulai->lte(now());
        $isiBerubah = $isian['judul'] !== $p->judul || (string) $isian['isi'] !== (string) $p->isi;
        DB::transaction(function () use ($p, $isian, $sudahTayang, $isiBerubah, $u, $v) {
            $p->update($isian + ($sudahTayang && $isiBerubah ? ['diperbarui_pada' => now()] : []));
            LampiranController::tautkan('pengumuman', (string) $p->id, $p->isi);
            VersiCatatan::simpan('pengumuman', (string) $p->id, ['judul' => $p->judul, 'isi' => $p->isi], $v['keterangan'] ?? ($sudahTayang ? 'Diperbarui setelah tayang' : 'Diubah'), $u->id);
        });
        return response()->json(['message' => 'Pengumuman tersimpan.', 'data' => PengumumanService::ringkas($p->fresh(), $u)]);
    }

    public function destroy(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        TugasService::hapusBerkas($p->lampiran ?? []);
        $p->delete();
        return response()->json(['message' => 'Pengumuman dihapus.']);
    }

    /** Akhiri tayang sekarang (masuk arsip) atau tayangkan lagi dari arsip. */
    public function arsip(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        $v = $request->validate(['arsip' => 'required|boolean']);
        $p->update(['kedaluwarsa' => $v['arsip'] ? now() : null, 'disematkan' => $v['arsip'] ? false : $p->disematkan]);
        return response()->json(['message' => $v['arsip'] ? 'Pengumuman dipindah ke arsip.' : 'Pengumuman ditayangkan lagi.', 'data' => PengumumanService::ringkas($p->fresh(), $request->user())]);
    }

    public function sematkan(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        $v = $request->validate(['disematkan' => 'required|boolean']);
        $p->update(['disematkan' => $v['disematkan']]);
        return response()->json(['message' => $v['disematkan'] ? 'Pengumuman disematkan di atas.' : 'Sematan dilepas.', 'data' => PengumumanService::ringkas($p->fresh(), $request->user())]);
    }

    public function rekap(Request $request, int $id)
    {
        $p = Pengumuman::findOrFail($id);
        abort_unless(PengumumanService::bolehRekap($request->user(), $p), 403, 'Rekap dibaca hanya untuk pembuat pengumuman, kepala sekolah, admin, dan peninjau.');
        return response()->json(['data' => PengumumanService::rekap($p)]);
    }

    /** Rekap konfirmasi Setuju/Tidak per siswa + ringkasan. */
    public function rekapKonfirmasi(Request $request, int $id)
    {
        $p = Pengumuman::findOrFail($id);
        abort_unless(PengumumanService::bolehRekap($request->user(), $p), 403, 'Rekap konfirmasi hanya untuk pembuat pengumuman, kepala sekolah, admin, dan peninjau.');
        abort_unless($p->mintaKonfirmasi(), 404, 'Pengumuman ini tidak meminta konfirmasi.');
        return response()->json(['data' => PengumumanService::rekapKonfirmasi($p)]);
    }

    /**
     * Jawab konfirmasi untuk satu siswa (akun siswa atau orang tua/walinya). Jawaban terakhir berlaku;
     * jawaban setelah tenggat tetap diterima tetapi ditandai terlambat di rekap.
     */
    public function konfirmasi(Request $request, int $id)
    {
        $u = $request->user();
        abort_unless($u->isPortal(), 403, 'Konfirmasi dijawab orang tua atau siswa lewat portal.');
        $p = Pengumuman::findOrFail($id);
        abort_unless($p->mintaKonfirmasi(), 404, 'Pengumuman ini tidak meminta konfirmasi.');
        $v = $request->validate([
            'id_siswa' => 'required|string|max:50',
            'jawaban' => ['required', Rule::in(array_keys(Pengumuman::JAWABAN))],
            'alasan' => 'nullable|string|max:500',
        ], ['jawaban.required' => 'Pilih Setuju atau Tidak setuju.']);

        abort_unless(in_array($v['id_siswa'], $u->siswaTerjangkau(), true), 403, 'Konfirmasi hanya untuk anak Anda.');
        abort_unless(PengumumanService::siswaPenerima($p)->contains(fn($s) => $s['id_siswa'] === $v['id_siswa']), 403, 'Pengumuman ini tidak ditujukan untuk siswa tersebut.');
        abort_unless(PengumumanService::akunPenjawab($v['id_siswa'], $u)->isNotEmpty(), 403, 'Akun ini tidak berhak menjawab untuk siswa tersebut.');
        if ($v['jawaban'] === 'TIDAK' && trim((string) ($v['alasan'] ?? '')) === '') throw ValidationException::withMessages(['alasan' => 'Tuliskan alasan bila tidak setuju.']);
        $k = PengumumanKonfirmasi::updateOrCreate(
            ['id_pengumuman' => $p->id, 'id_siswa' => $v['id_siswa']],
            ['jawaban' => $v['jawaban'], 'alasan' => $v['alasan'] ?? null, 'user_id' => $u->id, 'nama_penjawab' => $u->name, 'dijawab_pada' => now()],
        );
        return response()->json([
            'message' => $v['jawaban'] === 'SETUJU' ? 'Konfirmasi Anda tersimpan: setuju.' : 'Konfirmasi Anda tersimpan: tidak setuju.',
            'data' => $k->ringkas(),
        ], 201);
    }

    public function unggahLampiran(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        $request->validate(['berkas' => 'required|file|max:10240'], ['berkas.max' => 'Ukuran berkas maksimal 10 MB.']);
        abort_if(count($p->lampiran ?? []) >= PengumumanService::MAKS_LAMPIRAN, 422, 'Maksimal ' . PengumumanService::MAKS_LAMPIRAN . ' lampiran per pengumuman.');
        $b = TugasService::simpanBerkas($request->file('berkas'), "pengumuman/{$p->id}");
        $p->update(['lampiran' => [...($p->lampiran ?? []), $b]]);
        return response()->json(['message' => 'Lampiran tersimpan.', 'data' => PengumumanService::ringkas($p->fresh(), $request->user())]);
    }

    public function hapusLampiran(Request $request, int $id, int $n)
    {
        $p = $this->milik($request, $id);
        $daftar = array_values($p->lampiran ?? []);
        abort_unless(isset($daftar[$n]), 404, 'Lampiran tidak ditemukan.');
        TugasService::hapusBerkas([$daftar[$n]]);
        array_splice($daftar, $n, 1);
        $p->update(['lampiran' => $daftar]);
        return response()->json(['message' => 'Lampiran dihapus.', 'data' => PengumumanService::ringkas($p->fresh(), $request->user())]);
    }

    /**
     * Perapi teks pengumuman lewat AI: merapikan judul & isi agar jelas untuk orang tua.
     * Hanya teks pengumuman yang dikirim (tanpa nama siswa/orang tua). ai_mode memakai salah satu PengumumanAIService::MODES.
     */
    public function ai(Request $request, int $id)
    {
        $u = $request->user();
        $v = $request->validate([
            'ai_mode' => ['required', Rule::in(PengumumanAIService::MODES)],
            'judul' => 'required|string|max:200',
            'isi' => 'nullable|string|max:100000',
            'kategori' => ['nullable', Rule::in(array_keys(Pengumuman::KATEGORI))],
            'sasaran' => ['nullable', Rule::in(Pengumuman::SASARAN)],
        ]);
        // Tanpa pengumuman tersimpan (mis. sebelum disimpan) tetap boleh: yang penting hak membuat pengumuman
        if ($id > 0) $this->milik($request, $id);
        else abort_unless(PengumumanService::bolehBuat($u), 403, 'Perapi teks hanya untuk pembuat pengumuman.');

        $teks = trim(HtmlAman::teks($v['isi'] ?? ''));
        abort_if($teks === '', 422, 'Isi pengumuman masih kosong.');
        // Sasaran hanya untuk memberi konteks nada teks kepada AI (mis. "untuk orang tua & siswa per kelas")
        $sasaran = ['SEMUA' => 'Semua warga sekolah', 'STAF' => 'Guru & staf', 'PORTAL' => 'Semua orang tua & siswa',
            'TINGKAT' => 'orang tua & siswa per tingkat', 'KELAS' => 'orang tua & siswa per kelas',
            'EKSKUL' => 'anggota ekskul'][$v['sasaran'] ?? 'SEMUA'] ?? 'Semua warga sekolah';
        $hasil = app(PengumumanAIService::class)->rapikan(
            trim($v['judul']), $teks, Pengumuman::KATEGORI[$v['kategori'] ?? 'UMUM'] ?? 'Umum', $sasaran, $v['ai_mode'],
        );
        if (!$hasil) return response()->json(['message' => 'AI tidak bisa merapikan teks ini. Coba lagi.'], 422);
        return response()->json(['data' => $hasil + ['isi_html' => PengumumanAIService::keHtml($hasil['isi'])]]);
    }

    /**
     * Kabari WhatsApp: mode siapkan (susun pesan + tautan wa.me) atau kirim (otomatis lewat Fonnte bila aktif).
     * Jam tenang 21.00–06.00 WIT tidak boleh mengirim kecuali kategori Darurat; paksa=1 menembus jam tenang.
     */
    public function kabari(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        abort_unless(in_array($p->sasaran, ['SEMUA', 'PORTAL', 'TINGKAT', 'KELAS', 'EKSKUL'], true), 422, 'Pengumuman untuk guru & staf tidak dikabarkan ke orang tua.');
        $v = $request->validate([
            'mode' => 'required|in:siapkan,kirim',
            'id_siswa' => 'nullable|array|max:200',
            'id_siswa.*' => 'string|max:50',
            'paksa' => 'nullable|boolean',
        ]);
        $u = $request->user();
        $jendela = PengumumanWaService::jendela();
        $oleh = $u->name;

        // Susun daftar penerima + pesan
        $daftar = collect(PengumumanWaService::siapkan($p, null, $oleh));
        if (!empty($v['id_siswa'])) $daftar = $daftar->whereIn('id_siswa', $v['id_siswa'])->values();
        $denganNomor = $daftar->filter(fn($k) => $k['no_wa']);

        if ($v['mode'] === 'siapkan') {
            return response()->json([
                'jendela' => $jendela,
                'wa_otomatis' => (bool) (SchoolSetting::first()?->status_wa_api && SchoolSetting::first()?->wa_api_token),
                'data' => $daftar->values(),
            ]);
        }

        // mode=kirim
        if (PengumumanWaService::jendela()['tenang'] && $p->kategori !== 'DARURAT' && empty($v['paksa'])) {
            return response()->json(['message' => $jendela['keterangan'], 'jendela' => $jendela, 'data' => $daftar->values()], 422);
        }
        if ($denganNomor->isEmpty()) {
            return response()->json(['message' => 'Tidak ada nomor WhatsApp orang tua/wali untuk penerima pengumuman ini.', 'data' => $daftar->values()], 422);
        }
        $hasil = app(WhatsAppService::class)->kirim($denganNomor->map(fn($k) => ['target' => $k['no_wa'], 'message' => $k['pesan']])->values()->all());
        if (!$hasil['sent']) {
            return response()->json(['message' => $hasil['reason'] ?? 'Pesan gagal dikirim.', 'jendela' => $jendela, 'data' => $daftar->values()], 422);
        }
        PengumumanWaService::catat($p, $p->kategori === 'DARURAT' ? 'DARURAT' : (empty($v['paksa']) ? 'OTOMATIS' : 'PAKSA'), $denganNomor->count(), $hasil['count'], $oleh);
        $tanpa = $daftar->count() - $denganNomor->count();
        return response()->json([
            'message' => "{$hasil['count']} pesan WhatsApp dikirim." . ($tanpa ? " {$tanpa} siswa tanpa nomor WA." : ''),
            'jendela' => $jendela, 'riwayat' => PengumumanWaService::ringkasRiwayat($p->fresh()), 'data' => $daftar->values(),
        ]);
    }

    /** Berkas lampiran lewat tautan bertanda tangan (hanya diberikan kepada akun yang boleh membuka pengumumannya). */    public function berkasLampiran(int $id, int $n)
    {
        $b = array_values(Pengumuman::findOrFail($id)->lampiran ?? [])[$n] ?? null;
        abort_unless($b && !empty($b['path']) && Storage::disk('local')->exists($b['path']), 404, 'Berkas tidak ditemukan.');
        $nama = Str::slug(pathinfo($b['nama'] ?? 'berkas', PATHINFO_FILENAME)) ?: 'berkas';
        return response()->file(Storage::disk('local')->path($b['path']), [
            'Content-Type' => $b['mime'] ?? 'application/octet-stream',
            'Content-Disposition' => 'inline; filename="' . $nama . '.' . pathinfo($b['path'], PATHINFO_EXTENSION) . '"',
            'Cache-Control' => 'private, max-age=86400', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
