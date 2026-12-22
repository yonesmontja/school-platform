<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Student;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class StudentController extends Controller
{
    // GET /api/students
    public function index(Request $request)
    {
        $query = Student::with(['kelas', 'agama', 'suku']);

        if ($request->filled('search')) {
            $q = $request->search;
            $query->where(function ($sub) use ($q) {
                $sub->where('nama_siswa', 'like', "%{$q}%")
                    ->orWhere('nisn', 'like', "%{$q}%");
            });
        }

        $idKelas = $request->filled('id_kelas') && $request->id_kelas !== 'ALL' ? (string) $request->id_kelas : null;
        if ($idKelas) $query->where('id_kelas', $idKelas);

        // Bawaan hanya siswa aktif; status=ALL menampilkan semua, termasuk lulus/mutasi/keluar
        $status = $request->input('status', 'aktif');
        if ($status !== 'ALL') $query->where('status_siswa', $status);
        $query->orderBy('nama_siswa');

        // Guru: data penuh hanya untuk kelas yang diampu + kelas binaan. Kelas lain yang diminta satu per satu
        // (mis. jurnal karakter lintas kelas) hanya berisi daftar nama, tanpa alamat, kelahiran, kontak, atau keluarga.
        $user = $request->user();
        $terjangkau = $user->kelasTerjangkau();
        if ($terjangkau !== null) {
            if ($idKelas && !in_array($idKelas, $terjangkau, true)) {
                return response()->json(['data' => $query->setEagerLoads([])->get(['id_siswa', 'nama_siswa', 'panggilan', 'id_kelas', 'jenis_kelamin', 'status_siswa'])
                    ->each->setAppends([])]);
            }
            $query->whereIn('id_kelas', $terjangkau);
        }

        // Menggunakan get() agar data dikirim semua dan paginasi diurus oleh Tabulator (Next.js)
        return response()->json(['data' => $query->get()]);
    }

    // POST /api/students
    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'nama_siswa' => 'required|string|max:255',
            'nisn' => 'nullable|string|max:20|unique:students,nisn',
            'jenis_kelamin' => 'required|in:L,P',
            'status_siswa' => 'nullable|in:' . implode(',', Student::STATUS),
            'tanggal_status' => 'nullable|date_format:Y-m-d',
            'keterangan_status' => 'nullable|string|max:255',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validasi gagal', 'errors' => $validator->errors()], 422);
        }

        // Generate ID otomatis seperti GAS: SIS-{timestamp}
        $data = $request->all();
        if (empty($data['id_siswa'])) {
            $data['id_siswa'] = 'SIS-' . now()->timestamp;
        }

        $student = Student::create($data);

        return response()->json(['message' => 'Siswa berhasil ditambahkan', 'data' => $student], 201);
    }

    // PUT /api/students/{id}
    public function update(Request $request, $id)
    {
        $student = Student::findOrFail($id);

        $validator = Validator::make($request->all(), [
            'nama_siswa' => 'sometimes|required|string|max:255',
            'nisn' => 'nullable|string|max:20|unique:students,nisn,' . $id . ',id_siswa',
            'jenis_kelamin' => 'sometimes|required|in:L,P',
            'status_siswa' => 'nullable|in:' . implode(',', Student::STATUS),
            'tanggal_status' => 'nullable|date_format:Y-m-d',
            'keterangan_status' => 'nullable|string|max:255',
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Validasi gagal', 'errors' => $validator->errors()], 422);
        }

        $student->update($request->all());

        return response()->json(['message' => 'Siswa berhasil diperbarui', 'data' => $student]);
    }

    // DELETE /api/students/{id}
    public function destroy($id)
    {
        $student = Student::findOrFail($id);
        $student->delete();

        return response()->json(['message' => 'Siswa berhasil dihapus']);
    }

    // GET /api/students/master-data (untuk dropdown)
    // Data orang tua/wali (nama, alamat, nomor WA) hanya untuk pengelola; guru hanya keluarga siswa kelas binaannya.
    public function getMasterData(Request $request)
    {
        $user = $request->user();
        $ortu = \App\Models\MasterOrtu::query();
        $wali = \App\Models\MasterWali::query();
        if (!$user->isPengelola()) {
            $siswa = Student::whereIn('id_kelas', $user->isGuru() ? $user->kelasBinaan() : []);
            $ortu->whereIn('id_ortu', (clone $siswa)->whereNotNull('id_ortu')->select('id_ortu'));
            $wali->whereIn('id_wali', (clone $siswa)->whereNotNull('id_wali')->select('id_wali'));
        }

        try {
            return response()->json([
                'classes' => \App\Models\Classes::with('waliKelas')->get(),
                'agama' => \App\Models\MasterAgama::all(),
                'suku' => \App\Models\MasterSuku::all(),
                'sekolahAsal' => \App\Models\MasterSekolahAsal::all(),
                'wilayah' => \App\Models\MasterWilayah::all(),
                'ortu' => $ortu->get(),
                'wali' => $wali->get(),
            ]);
        } catch (\Throwable $e) {
            report($e);
            return response()->json(['message' => 'Data master belum dapat dimuat. Coba lagi sebentar.'], 500);
        }
    }
}