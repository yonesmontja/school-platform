<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MasterIndikator;
use App\Models\MasterMateri;
use App\Models\MasterPeriode;
use App\Services\AuditTrail;
use App\Services\IktpService;
use App\Services\PengaturanRaporService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Halaman IKTP & Ketuntasan (Perangkat Ajar → Materi). */
class IktpController extends Controller
{
    public function peta(Request $request)
    {
        $data = $request->validate([
            'id_periode' => 'required|exists:master_periode,id_periode',
            'id_kelas' => 'required|exists:classes,id_kelas',
            'id_mapel' => 'nullable|exists:subjects,id_mapel',
        ]);
        return response()->json(IktpService::peta($request->user(), $data['id_periode'], $data['id_kelas'], $data['id_mapel'] ?? null));
    }

    /**
     * Buang awalan "Indikator N -" dari deskripsi IKTP dalam cakupan (semester + kelas, opsional mapel).
     * Tanpa `terapkan`: pratinjau saja. IKTP yang tidak boleh diubah user (salinan, mapel lain, semester tetap) dilewati.
     */
    public function rapikan(Request $request)
    {
        $data = $request->validate([
            'id_periode' => 'required|exists:master_periode,id_periode',
            'id_kelas' => 'required|exists:classes,id_kelas',
            'id_mapel' => 'nullable|exists:subjects,id_mapel',
            'terapkan' => 'boolean',
            'alasan' => 'nullable|string|max:500',
        ]);
        $user = $request->user();
        $periode = MasterPeriode::find($data['id_periode']);
        $tertutup = PengaturanRaporService::alasanTertutup($periode);
        if ($tertutup && $user->role === 'admin' && $request->boolean('terapkan') && mb_strlen(trim((string) $request->alasan)) < 5) {
            abort(422, 'Semester ini sudah tetap. Tulis alasan perubahan (minimal 5 karakter); alasan tercatat di Log Aktivitas.');
        }

        $ind = MasterIndikator::with('materi')
            ->whereHas('materi', fn($q) => $q->where('id_periode', $data['id_periode'])->where('id_kelas', $data['id_kelas'])
                ->when($data['id_mapel'] ?? null, fn($q2, $m) => $q2->where('id_mapel', $m)))
            ->orderBy('id_materi')->orderBy('urutan')->get();

        $ubah = [];
        $hanyaNomor = [];
        foreach ($ind as $i) {
            if (IktpService::alasanTidakBoleh($user, $i, $tertutup)) continue;
            if (IktpService::hanyaNomor($i->deskripsi)) { $hanyaNomor[] = ['id_indikator' => $i->id_indikator, 'materi' => $i->materi->nama_materi, 'lama' => $i->deskripsi]; continue; }
            $baru = IktpService::rapikan($i->deskripsi);
            if ($baru !== null) $ubah[] = ['id_indikator' => $i->id_indikator, 'materi' => $i->materi->nama_materi, 'lama' => $i->deskripsi, 'baru' => $baru];
        }

        if ($request->boolean('terapkan') && $ubah) {
            DB::transaction(function () use ($ubah) {
                foreach ($ubah as $u) MasterIndikator::find($u['id_indikator'])->update(['deskripsi' => $u['baru']]);
            });
            AuditTrail::catat([
                'aksi' => 'RAPIKAN_IKTP', 'kategori' => 'UBAH', 'modul' => 'Materi',
                'deskripsi' => 'Merapikan awalan nomor pada ' . count($ubah) . ' deskripsi IKTP' . ($tertutup ? '. Alasan: ' . trim($request->alasan) : ''),
                'meta' => ['id_periode' => $data['id_periode'], 'id_kelas' => $data['id_kelas'], 'perubahan' => $ubah, 'alasan' => $request->alasan],
            ]);
        }

        return response()->json([
            'message' => $request->boolean('terapkan') ? count($ubah) . ' deskripsi IKTP dirapikan.' : null,
            'ubah' => $ubah, 'hanya_nomor' => $hanyaNomor,
        ]);
    }
}
