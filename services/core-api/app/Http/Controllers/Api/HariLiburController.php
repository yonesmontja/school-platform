<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\HariLibur;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Kalender hari libur selain Minggu. Semua akun boleh membaca; admin & kepala sekolah mengelola. */
class HariLiburController extends Controller
{
    public function index(Request $request)
    {
        $request->validate(['tahun' => 'nullable|integer|min:2000|max:2100', 'dari' => 'nullable|date', 'sampai' => 'nullable|date']);
        $q = HariLibur::query()->orderBy('tanggal');
        if ($request->tahun) $q->whereYear('tanggal', $request->tahun);
        if ($request->dari) $q->whereDate('tanggal', '>=', $request->dari);
        if ($request->sampai) $q->whereDate('tanggal', '<=', $request->sampai);
        return response()->json([
            'data' => $q->get(),
            'tahun' => HariLibur::query()->selectRaw('DISTINCT EXTRACT(YEAR FROM tanggal)::int AS t')->orderBy('t')->pluck('t'),
            'jenis' => HariLibur::JENIS,
            // Hari sekolah per rentang Kaldik yang berlaku (mis. Sabtu libur pada sekolah 5 hari)
            'pekan' => HariLibur::pekanBerlaku(),
            'kaldik' => \App\Models\Kaldik::orderBy('tahun_ajaran')->get(['id_kaldik', 'tahun_ajaran', 'status', 'versi'])->map(function ($k) {
                [$a, $b] = $k->tahun();
                return $k->only(['id_kaldik', 'tahun_ajaran', 'status', 'versi']) + ['mulai' => "{$a}-07-01", 'selesai' => "{$b}-06-30"];
            }),
        ]);
    }

    public function store(Request $request)
    {
        $data = $this->valid($request);
        $this->tolakBilaKaldik($data['tanggal']);
        $h = HariLibur::create($data + ['perlu_cek' => false]);
        return response()->json(['message' => 'Hari libur ditambahkan.', 'data' => $h], 201);
    }

    public function update(Request $request, int $id)
    {
        $h = HariLibur::findOrFail($id);
        $data = $this->valid($request, $id);
        $this->tolakBilaKaldik($h->tanggal->format('Y-m-d'));
        $this->tolakBilaKaldik($data['tanggal']);
        $h->update($data + ['perlu_cek' => false]);
        return response()->json(['message' => 'Hari libur diperbarui.', 'data' => $h]);
    }

    public function destroy(int $id)
    {
        $h = HariLibur::findOrFail($id);
        $this->tolakBilaKaldik($h->tanggal->format('Y-m-d'));
        $h->delete();
        return response()->json(['message' => 'Hari libur dihapus. Tanggal itu kembali menjadi hari sekolah.']);
    }

    /** Tandai seluruh data satu tahun sudah dicocokkan dengan dokumen SKB resmi. */
    public function tandaiCek(Request $request)
    {
        $request->validate(['tahun' => 'required|integer|min:2000|max:2100']);
        $n = HariLibur::whereYear('tanggal', $request->tahun)->where('perlu_cek', true)->update(['perlu_cek' => false]);
        return response()->json(['message' => $n ? "{$n} tanggal ditandai sudah dicek." : 'Semua tanggal tahun ini sudah dicek.']);
    }

    /** Tanggal di tahun ajaran yang sudah punya Kalender Akademik diatur di sana (sumber tunggal). */
    private function tolakBilaKaldik(string $tanggal): void
    {
        $k = HariLibur::kaldikPada($tanggal);
        abort_if($k, 409, "Tanggal ini termasuk tahun ajaran {$k?->tahun_ajaran} yang sudah punya Kalender Akademik. Atur liburnya di menu Kalender Akademik.");
    }

    private function valid(Request $request, ?int $id = null): array
    {
        return $request->validate([
            'tanggal' => ['required', 'date_format:Y-m-d', Rule::unique('hari_libur', 'tanggal')->ignore($id)],
            'nama' => 'required|string|max:120',
            'jenis' => ['required', Rule::in(array_keys(HariLibur::JENIS))],
        ], ['tanggal.unique' => 'Tanggal ini sudah terdaftar sebagai hari libur.']);
    }
}
