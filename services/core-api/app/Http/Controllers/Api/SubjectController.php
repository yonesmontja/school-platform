<?php
namespace App\Http\Controllers\Api;
use App\Http\Controllers\Controller;
use App\Models\Subject;
use Illuminate\Http\Request;

class SubjectController extends Controller {
    public function index() {
        return response()->json(['data' => Subject::with('guru')->get()]);
    }
    public function store(Request $request) {
        $request->validate(['kkm' => 'nullable|integer|between:0,100', 'kelompok' => 'nullable|string|max:50', 'nama_rapor' => 'nullable|string|max:150']);
        $data = $request->all();
        if (!isset($data['kkm']) || $data['kkm'] === '') unset($data['kkm']);
        // ID dari waktu; dinaikkan bila sudah dipakai (dua mapel ditambahkan pada detik yang sama)
        if (empty($data['id_mapel'])) {
            for ($n = time(); Subject::whereKey('MPL-' . $n)->exists(); $n++);
            $data['id_mapel'] = 'MPL-' . $n;
        }
        $subject = Subject::create($data);
        return response()->json(['message' => 'Mapel ditambahkan', 'data' => $subject]);
    }
    public function update(Request $request, $id) {
        $request->validate(['kkm' => 'nullable|integer|between:0,100', 'kelompok' => 'nullable|string|max:50', 'nama_rapor' => 'nullable|string|max:150']);
        $subject = Subject::findOrFail($id);
        $data = $request->all();
        if (!isset($data['kkm']) || $data['kkm'] === '') unset($data['kkm']);
        $subject->update($data);
        return response()->json(['message' => 'Mapel diperbarui', 'data' => $subject]);
    }
    public function destroy($id) {
        $mapel = Subject::findOrFail($id);
        // Mapel gabungan (PJOK): salinan materi beserta nilainya ikut dihapus agar tidak tertinggal tanpa mapel
        \Illuminate\Support\Facades\DB::transaction(function () use ($mapel) {
            foreach (\App\Models\MapelSumberMateri::where('id_mapel', $mapel->id_mapel)->pluck('id_materi') as $m) \App\Services\MapelGabungan::lepas($mapel->id_mapel, $m);
            $mapel->delete();
        });
        return response()->json(['message' => 'Mapel dihapus']);
    }
}