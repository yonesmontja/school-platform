<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\KehadiranStaf;
use App\Models\KehadiranStafAturan;
use App\Models\User;
use App\Services\KehadiranStafService as Svc;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Kehadiran guru & staf (Tahap A): presensi Hadir/Pulang milik sendiri dari HP, pantauan harian, koreksi/catatan
 * manual, tinjauan presensi di luar radius, rekap bulanan, dan aturan (lokasi, radius, jam kerja). Hak akses di Svc.
 */
class KehadiranStafController extends Controller
{
    private function bulan(Request $request): string
    {
        $b = $request->input('bulan') ?: Svc::sekarang()->format('Y-m');
        abort_unless(preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $b), 422, 'Bulan harus berformat YYYY-MM.');
        return $b;
    }

    // ============================== MILIK SENDIRI ==============================
    public function saya(Request $request)
    {
        $u = $request->user();
        $aturan = KehadiranStafAturan::sekarang();
        $bulan = $this->bulan($request);
        $sekarang = Svc::sekarang();
        $awal = Carbon::createFromFormat('Y-m-d', "{$bulan}-01", Svc::zona());
        $catatan = KehadiranStaf::where('id_user', $u->id)->whereBetween('tanggal', [$awal->toDateString(), $awal->copy()->endOfMonth()->toDateString()])
            ->get()->keyBy(fn($k) => $k->tanggal->format('Y-m-d'));
        $riwayat = [];
        for ($d = $awal->copy(); $d->month === $awal->month; $d->addDay()) {
            $t = $d->toDateString();
            if ($t > $sekarang->toDateString()) break;
            $st = Svc::status($catatan[$t] ?? null, $t, $aturan, $sekarang);
            if (($st['kode'] ?? null) === 'LIBUR' && !isset($catatan[$t])) continue;
            $riwayat[] = ['tanggal' => $t, 'status' => $st, 'catatan' => Svc::bentuk($catatan[$t] ?? null)];
        }
        return response()->json([
            'bulan' => $bulan,
            'hari_ini' => Svc::untukHariIni($u),
            'riwayat' => array_reverse($riwayat),
            'aturan' => Svc::bentukAturan($aturan),
            'boleh' => ['lihat' => Svc::bolehLihat($u), 'kelola' => Svc::bolehKelola($u), 'tinjau' => Svc::bolehTinjau($u), 'aturan' => Svc::bolehAturan($u)],
        ]);
    }

    public function catatSaya(Request $request)
    {
        $v = $request->validate([
            'aksi' => ['required', Rule::in(['MASUK', 'PULANG'])],
            'lintang' => ['nullable', 'numeric', 'between:-90,90'],
            'bujur' => ['nullable', 'numeric', 'between:-180,180'],
            'akurasi' => ['nullable', 'numeric', 'min:0', 'max:100000'],
            'waktu' => ['nullable', 'string', 'max:40'],
        ]);
        $lat = isset($v['lintang'], $v['bujur']) ? (float) $v['lintang'] : null;
        $lng = isset($v['lintang'], $v['bujur']) ? (float) $v['bujur'] : null;
        $k = Svc::catat($request->user(), $v['aksi'], $lat, $lng, isset($v['akurasi']) ? (float) $v['akurasi'] : null, $v['waktu'] ?? null);
        $aturan = KehadiranStafAturan::sekarang();
        $status = Svc::status($k, $k->tanggal->format('Y-m-d'), $aturan);
        $jam = substr($v['aksi'] === 'MASUK' ? $k->jam_masuk : $k->jam_pulang, 0, 5);
        $lokasi = $v['aksi'] === 'MASUK' ? $k->lokasi_masuk : $k->lokasi_pulang;
        $pesan = ($v['aksi'] === 'MASUK' ? 'Hadir tercatat pukul ' : 'Pulang tercatat pukul ') . $jam
            . ($v['aksi'] === 'MASUK' && $status['kode'] === 'TERLAMBAT' ? " (terlambat {$status['terlambat_menit']} menit)" : '')
            . match ($lokasi) {
                'LUAR' => '. Lokasi Anda di luar radius sekolah, presensi ini akan ditinjau kepala sekolah.',
                'TANPA' => '. Lokasi tidak terbaca, presensi ini akan ditinjau kepala sekolah.',
                default => '.',
            };
        return response()->json(['message' => $pesan, 'catatan' => Svc::bentuk($k), 'status' => $status]);
    }

    // ============================== PANTAUAN ==============================
    public function harian(Request $request)
    {
        abort_unless(Svc::bolehLihat($request->user()), 403, 'Pantauan kehadiran staf untuk kepala sekolah dan petugas Kepegawaian.');
        $t = $request->input('tanggal') ?: Svc::sekarang()->toDateString();
        abort_unless(preg_match('/^\d{4}-\d{2}-\d{2}$/', $t) && strtotime($t), 422, 'Tanggal tidak valid.');
        return response()->json(Svc::harian($t) + ['boleh' => ['kelola' => Svc::bolehKelola($request->user()), 'tinjau' => Svc::bolehTinjau($request->user())],
            'keterangan' => KehadiranStaf::KETERANGAN]);
    }

    public function rekap(Request $request)
    {
        abort_unless(Svc::bolehLihat($request->user()), 403, 'Rekap kehadiran staf untuk kepala sekolah dan petugas Kepegawaian.');
        return response()->json(Svc::rekap($this->bulan($request)));
    }

    /** Catat atau koreksi manual satu staf pada satu tanggal; semua isian kosong menghapus catatannya. */
    public function koreksi(Request $request)
    {
        $u = $request->user();
        abort_unless(Svc::bolehKelola($u), 403, 'Koreksi kehadiran staf oleh kepala sekolah atau petugas Kepegawaian.');
        $v = $request->validate([
            'id_user' => ['required', 'integer'],
            'tanggal' => ['required', 'date_format:Y-m-d'],
            'jam_masuk' => ['nullable', 'date_format:H:i'],
            'jam_pulang' => ['nullable', 'date_format:H:i'],
            'keterangan_status' => ['nullable', Rule::in(array_keys(KehadiranStaf::KETERANGAN))],
            'keterangan' => ['nullable', 'string', 'max:500'],
        ]);
        $staf = User::findOrFail($v['id_user']);
        abort_unless(Svc::wajib($staf), 422, 'Akun ini tidak termasuk staf yang wajib presensi.');
        $sekarang = Svc::sekarang();
        $jamAda = !empty($v['jam_masuk']) || !empty($v['jam_pulang']);
        abort_if($jamAda && $v['tanggal'] > $sekarang->toDateString(), 422, 'Jam hadir tidak bisa dicatat untuk tanggal yang belum tiba.');
        abort_if($v['tanggal'] > $sekarang->copy()->addDays(60)->toDateString(), 422, 'Keterangan paling jauh 60 hari ke depan.');
        abort_if($jamAda && !empty($v['keterangan_status']), 422, 'Pilih salah satu: jam hadir, atau keterangan tidak hadir.');
        abort_if(!empty($v['jam_pulang']) && empty($v['jam_masuk']), 422, 'Isi jam masuk bila mengisi jam pulang.');
        abort_if(!empty($v['jam_pulang']) && $v['jam_pulang'] < $v['jam_masuk'], 422, 'Jam pulang tidak boleh sebelum jam masuk.');

        $k = KehadiranStaf::firstOrNew(['id_user' => $staf->id, 'tanggal' => $v['tanggal']]);
        if (!$jamAda && empty($v['keterangan_status'])) {
            if ($k->exists) $k->delete();
            return response()->json(['message' => 'Catatan kehadiran dihapus.', 'catatan' => null]);
        }
        $aturan = KehadiranStafAturan::sekarang();
        $jam = $aturan->jamHari(Carbon::parse($v['tanggal'], Svc::zona())->dayOfWeekIso);
        $detik = fn($baru, $lama) => $baru ? ($lama && substr($lama, 0, 5) === $baru ? $lama : "{$baru}:00") : null;
        $k->fill([
            'jam_masuk' => $detik($v['jam_masuk'] ?? null, $k->jam_masuk),
            'jam_pulang' => $detik($v['jam_pulang'] ?? null, $k->jam_pulang),
            'keterangan_status' => $v['keterangan_status'] ?? null,
            'keterangan' => $v['keterangan'] ?? null,
            'jadwal_masuk' => $k->jadwal_masuk ?? ($jam['masuk'] ?? null),
            'jadwal_pulang' => $k->jadwal_pulang ?? ($jam['pulang'] ?? null),
            'toleransi_menit' => $k->toleransi_menit ?? $aturan->toleransi_menit,
            'sumber' => 'MANUAL', 'diubah_oleh' => $u->id,
        ]);
        // Dikoreksi petugas: tidak perlu tinjauan lagi
        if ($k->perlu_tinjau && !$k->tinjauan) {
            $k->fill(['tinjauan' => 'DITERIMA', 'ditinjau_oleh' => $u->id, 'ditinjau_pada' => now(), 'catatan_tinjauan' => 'Dikoreksi manual.']);
        }
        if (!empty($v['keterangan_status'])) $k->fill(['lokasi_masuk' => null, 'lokasi_pulang' => null, 'jarak_masuk' => null, 'jarak_pulang' => null]);
        $k->save();
        return response()->json(['message' => 'Kehadiran disimpan.', 'catatan' => Svc::bentuk($k), 'status' => Svc::status($k, $v['tanggal'], $aturan)]);
    }

    public function tinjau(Request $request, int $id)
    {
        $u = $request->user();
        abort_unless(Svc::bolehTinjau($u), 403, 'Presensi di luar radius ditinjau kepala sekolah.');
        $v = $request->validate(['keputusan' => ['required', Rule::in(['DITERIMA', 'DITOLAK'])], 'catatan' => ['nullable', 'string', 'max:500']]);
        abort_if($v['keputusan'] === 'DITOLAK' && blank($v['catatan'] ?? null), 422, 'Tuliskan alasan penolakan.');
        $k = KehadiranStaf::findOrFail($id);
        abort_unless($k->perlu_tinjau, 422, 'Presensi ini tidak memerlukan tinjauan.');
        $k->update(['tinjauan' => $v['keputusan'], 'catatan_tinjauan' => $v['catatan'] ?? null, 'ditinjau_oleh' => $u->id, 'ditinjau_pada' => now()]);
        return response()->json(['message' => $v['keputusan'] === 'DITERIMA' ? 'Presensi diterima.' : 'Presensi ditolak; hari itu dihitung tanpa keterangan.',
            'catatan' => Svc::bentuk($k), 'status' => Svc::status($k, $k->tanggal->format('Y-m-d'), KehadiranStafAturan::sekarang())]);
    }

    // ============================== ATURAN ==============================
    public function aturan()
    {
        return response()->json(Svc::bentukAturan(KehadiranStafAturan::sekarang()));
    }

    public function simpanAturan(Request $request)
    {
        abort_unless(Svc::bolehAturan($request->user()), 403, 'Aturan kehadiran staf diatur admin atau kepala sekolah.');
        $v = $request->validate([
            'lintang' => ['nullable', 'numeric', 'between:-90,90', 'required_with:bujur'],
            'bujur' => ['nullable', 'numeric', 'between:-180,180', 'required_with:lintang'],
            'radius_m' => ['required', 'integer', 'min:20', 'max:5000'],
            'toleransi_menit' => ['required', 'integer', 'min:0', 'max:180'],
            'jam' => ['required', 'array'],
            'jam.*' => ['nullable', 'array'],
            'jam.*.masuk' => ['nullable', 'date_format:H:i'],
            'jam.*.pulang' => ['nullable', 'date_format:H:i'],
        ]);
        $jam = [];
        foreach (range(1, 6) as $h) {
            $j = $v['jam'][$h] ?? $v['jam'][(string) $h] ?? null;
            if (!$j || empty($j['masuk']) || empty($j['pulang'])) continue;
            abort_if($j['pulang'] <= $j['masuk'], 422, 'Jam pulang harus setelah jam masuk.');
            $jam[$h] = ['masuk' => $j['masuk'], 'pulang' => $j['pulang']];
        }
        abort_if(!$jam, 422, 'Atur jam kerja minimal satu hari.');
        $a = KehadiranStafAturan::sekarang();
        $a->update(['lintang' => $v['lintang'] ?? null, 'bujur' => $v['bujur'] ?? null, 'radius_m' => $v['radius_m'],
            'toleransi_menit' => $v['toleransi_menit'], 'jam' => $jam, 'diubah_oleh' => $request->user()->id]);
        return response()->json(['message' => 'Aturan kehadiran disimpan. Berlaku untuk presensi berikutnya.', 'aturan' => Svc::bentukAturan($a->fresh())]);
    }
}
