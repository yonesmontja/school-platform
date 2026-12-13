<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\KehadiranStaf;
use App\Models\KehadiranStafIzin;
use App\Models\KehadiranStafPengganti;
use App\Models\TransJadwal;
use App\Models\User;
use App\Services\IzinStafService as Izin;
use App\Services\KehadiranStafService as Hadir;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Kehadiran guru & staf Tahap B: pengajuan izin, keputusan kepala sekolah, lampiran privat, guru pengganti, rekap izin. */
class IzinStafController extends Controller
{
    private const MIME = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'application/pdf' => 'pdf'];
    private const MAKS_LAMPIRAN = 3;

    private function ambil(Request $request, int $id): KehadiranStafIzin
    {
        $i = KehadiranStafIzin::findOrFail($id);
        abort_unless(Izin::bolehLihat($request->user(), $i), 403, 'Pengajuan ini bukan milik Anda.');
        return $i;
    }

    private function rentangBawaan(): array
    {
        $s = Hadir::sekarang();
        // Semester: Juli–Desember atau Januari–Juni
        return $s->month >= 7 ? ["{$s->year}-07-01", "{$s->year}-12-31"] : ["{$s->year}-01-01", "{$s->year}-06-30"];
    }

    public function index(Request $request)
    {
        $u = $request->user();
        $v = $request->validate(['status' => ['nullable', Rule::in(KehadiranStafIzin::STATUS)], 'mulai' => 'nullable|date_format:Y-m-d', 'selesai' => 'nullable|date_format:Y-m-d', 'semua' => 'nullable|boolean']);
        [$a, $b] = $this->rentangBawaan();
        $mulai = $v['mulai'] ?? $a;
        $selesai = $v['selesai'] ?? $b;
        $lihat = Hadir::bolehLihat($u) && $request->boolean('semua', true);
        $q = KehadiranStafIzin::query()->where('mulai', '<=', $selesai)->where('selesai', '>=', $mulai)
            ->when(!$lihat, fn($w) => $w->where('id_user', $u->id))
            ->when($v['status'] ?? null, fn($w, $s) => $w->where('status', $s))
            ->orderByRaw("CASE WHEN status = 'DIAJUKAN' THEN 0 ELSE 1 END")->orderByDesc('mulai')->limit(300)->get();
        $nama = Izin::namaStaf($q->pluck('id_user')->merge($q->pluck('diputuskan_oleh'))->filter()->unique());
        return response()->json([
            'mulai' => $mulai, 'selesai' => $selesai,
            'data' => $q->map(fn($i) => Izin::bentuk($i, $u, $nama))->values(),
            'jenis' => KehadiranStaf::KETERANGAN,
            'staf' => Hadir::bolehKelola($u) ? Hadir::staf()->map(fn($s) => ['id_user' => $s['id_user'], 'nama' => $s['nama'], 'jabatan' => $s['jabatan']])->values() : [],
            'boleh' => ['ajukan' => Hadir::wajib($u), 'atas_nama' => Hadir::bolehKelola($u), 'putuskan' => Izin::bolehPutuskan($u), 'lihat_semua' => Hadir::bolehLihat($u)],
        ]);
    }

    public function show(Request $request, int $id)
    {
        $u = $request->user();
        $i = $this->ambil($request, $id);
        $nama = Izin::namaStaf(array_filter([$i->id_user, $i->diputuskan_oleh]));
        return response()->json(['data' => Izin::bentuk($i, $u, $nama, true) + [
            'sesi' => Izin::sesiTerdampak($i), 'hari' => Izin::hariKerja($i->mulai->format('Y-m-d'), $i->selesai->format('Y-m-d')),
        ]]);
    }

    public function store(Request $request)
    {
        $u = $request->user();
        $v = $request->validate([
            'id_user' => 'nullable|integer',
            'jenis' => ['required', Rule::in(array_keys(KehadiranStaf::KETERANGAN))],
            'mulai' => 'required|date_format:Y-m-d',
            'selesai' => 'required|date_format:Y-m-d',
            'alasan' => 'required|string|min:3|max:1000',
            'lampiran' => 'nullable|array|max:' . self::MAKS_LAMPIRAN,
            'lampiran.*' => 'file|max:5120',
        ], ['lampiran.*.max' => 'Lampiran paling besar 5 MB.', 'lampiran.max' => 'Paling banyak ' . self::MAKS_LAMPIRAN . ' lampiran.']);
        $staf = !empty($v['id_user']) ? User::findOrFail($v['id_user']) : $u;
        // Lampiran diperiksa dulu sebelum pengajuan dibuat
        $berkas = [];
        foreach ($request->file('lampiran', []) as $f) {
            $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($f->getRealPath());
            abort_unless(isset(self::MIME[$mime]), 422, 'Lampiran harus foto (JPG, PNG, WEBP) atau PDF.');
            $berkas[] = [$f, $mime];
        }
        $i = Izin::ajukan($u, $staf, $v);
        if ($berkas) {
            $lampiran = [];
            foreach ($berkas as [$f, $mime]) {
                $path = "kehadiran-izin/{$i->id}/" . Str::random(32) . '.' . self::MIME[$mime];
                Storage::disk('local')->put($path, file_get_contents($f->getRealPath()));
                $lampiran[] = ['path' => $path, 'nama' => mb_substr($f->getClientOriginalName(), 0, 120), 'mime' => $mime, 'ukuran' => $f->getSize()];
            }
            $i->update(['lampiran' => $lampiran]);
        }
        $i->refresh();
        $pesan = $i->status === 'DISETUJUI' ? 'Izin tercatat.' : 'Pengajuan terkirim. Kepala sekolah akan memutuskannya.';
        return response()->json(['message' => $pesan, 'data' => Izin::bentuk($i, $u, Izin::namaStaf([$i->id_user]))], 201);
    }

    public function putuskan(Request $request, int $id)
    {
        $u = $request->user();
        abort_unless(Izin::bolehPutuskan($u), 403, 'Pengajuan izin diputuskan kepala sekolah.');
        $v = $request->validate(['keputusan' => ['required', Rule::in(['DISETUJUI', 'DITOLAK'])], 'catatan' => 'nullable|string|max:500']);
        abort_if($v['keputusan'] === 'DITOLAK' && blank($v['catatan'] ?? null), 422, 'Tuliskan alasan penolakan.');
        $i = KehadiranStafIzin::findOrFail($id);
        $hasil = Izin::putuskan($i, $u, $v['keputusan'], $v['catatan'] ?? null);
        $pesan = $v['keputusan'] === 'DITOLAK' ? 'Pengajuan ditolak.' : "Disetujui: {$hasil['diterapkan']} hari kerja tercatat."
            . ($hasil['dilewati'] ? ' ' . count($hasil['dilewati']) . ' hari sudah ada presensi hadirnya dan tidak diubah.' : '');
        $sesi = $v['keputusan'] === 'DISETUJUI' ? Izin::sesiTerdampak($i->fresh('user'))->where('ditangani', false)->count() : 0;
        if ($sesi) $pesan .= " {$sesi} sesi mengajar perlu guru pengganti.";
        return response()->json(['message' => $pesan, 'sesi_perlu_pengganti' => $sesi] + $hasil);
    }

    public function batal(Request $request, int $id)
    {
        $i = $this->ambil($request, $id);
        Izin::batalkan($i, $request->user());
        return response()->json(['message' => 'Pengajuan dibatalkan.']);
    }

    public function lampiran(Request $request, int $id, int $n)
    {
        $i = $this->ambil($request, $id);
        $l = ($i->lampiran ?? [])[$n] ?? null;
        abort_unless($l && Storage::disk('local')->exists($l['path']), 404, 'Lampiran tidak ditemukan.');
        return response()->file(Storage::disk('local')->path($l['path']), ['Content-Type' => $l['mime'], 'Cache-Control' => 'private, max-age=600',
            'Content-Disposition' => 'inline; filename="' . str_replace('"', '', $l['nama']) . '"']);
    }

    // ============================== GURU PENGGANTI ==============================
    public function calon(Request $request, string $idJadwal)
    {
        abort_unless(Hadir::bolehKelola($request->user()), 403, 'Guru pengganti ditunjuk kepala sekolah atau petugas Kepegawaian.');
        $s = TransJadwal::findOrFail($idJadwal);
        return response()->json(['data' => Izin::calon($s)]);
    }

    public function tunjuk(Request $request)
    {
        $v = $request->validate(['id_jadwal' => 'required|string|exists:trans_jadwal,id_jadwal', 'id_guru_pengganti' => 'nullable|string|max:50', 'catatan' => 'nullable|string|max:500']);
        $s = TransJadwal::findOrFail($v['id_jadwal']);
        $p = Izin::tunjuk($request->user(), $s, $v['id_guru_pengganti'] ?? null, $v['catatan'] ?? null);
        return response()->json(['message' => $p->id_guru_pengganti ? 'Guru pengganti ditunjuk.' : 'Sesi ditandai tugas mandiri tanpa guru pengganti.']);
    }

    public function hapusPengganti(Request $request, string $idJadwal)
    {
        abort_unless(Hadir::bolehKelola($request->user()), 403, 'Guru pengganti diatur kepala sekolah atau petugas Kepegawaian.');
        KehadiranStafPengganti::where('id_jadwal', $idJadwal)->delete();
        return response()->json(['message' => 'Penunjukan dihapus.']);
    }

    public function rekap(Request $request)
    {
        abort_unless(Hadir::bolehLihat($request->user()), 403, 'Rekap izin untuk kepala sekolah dan petugas Kepegawaian.');
        $v = $request->validate(['mulai' => 'nullable|date_format:Y-m-d', 'selesai' => 'nullable|date_format:Y-m-d']);
        [$a, $b] = $this->rentangBawaan();
        $mulai = $v['mulai'] ?? $a;
        $selesai = $v['selesai'] ?? $b;
        abort_if($selesai < $mulai, 422, 'Tanggal selesai sebelum tanggal mulai.');
        return response()->json(Izin::rekap($mulai, $selesai));
    }
}
