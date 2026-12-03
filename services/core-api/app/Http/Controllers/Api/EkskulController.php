<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ekskul;
use App\Models\EkskulAnggota;
use App\Models\EkskulNilai;
use App\Models\EkskulPertemuan;
use App\Models\EkskulPresensi;
use App\Models\MasterPeriode;
use App\Models\Teacher;
use App\Models\User;
use App\Services\EkskulService;
use App\Services\RiwayatRombel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Ekstrakurikuler: daftar kegiatan & pembina (admin/kepsek), anggota per semester, pertemuan + presensi H/S/I/A,
 * dan predikat + keterangan akhir semester yang tercetak di rapor bagian Ekstrakurikuler.
 * Pengisian: admin, kepala sekolah, guru pembina; ekskul berpelatih luar diisi wali kelas untuk siswa kelasnya.
 * Wali kelas lain dan guru lain hanya melihat.
 */
class EkskulController extends Controller
{
    private function periode(Request $request): string
    {
        $id = $request->input('id_periode') ?: RiwayatRombel::periodeAktif();
        abort_unless($id && MasterPeriode::whereKey($id)->exists(), 422, 'Semester tidak ditemukan. Atur semester aktif di Master Periode.');
        return $id;
    }

    private function aturan(): array
    {
        return [
            'nama' => 'required|string|max:120', 'jenis' => ['required', Rule::in(Ekskul::JENIS)],
            'tingkat' => 'nullable|array|max:12', 'tingkat.*' => 'integer|min:1|max:12',
            'id_guru' => 'nullable|exists:teachers,id_guru', 'nama_pembina_luar' => 'nullable|string|max:150',
            'hari' => 'nullable|integer|min:1|max:7', 'jam_mulai' => 'nullable|date_format:H:i', 'jam_selesai' => 'nullable|date_format:H:i',
            'tempat' => 'nullable|string|max:120', 'deskripsi' => 'nullable|string|max:2000', 'aktif' => 'sometimes|boolean',
        ];
    }

    private function bentuk(Ekskul $e, ?int $anggota = null, bool|array|null $boleh = null): array
    {
        return $e->toArray() + [
            'nama_pembina' => $e->namaPembina(),
            'pembina_luar' => !$e->id_guru && (bool) $e->nama_pembina_luar,
            'jumlah_anggota' => $anggota,
            // true = semua anggota; array = hanya siswa di kelas-kelas ini (wali kelas, ekskul berpelatih luar)
            'boleh_isi' => $boleh === null ? null : ($boleh === false ? false : ($boleh === true ? true : $boleh)),
        ];
    }

    public function index(Request $request)
    {
        $idPeriode = $this->periode($request);
        $u = $request->user();
        $ekskul = Ekskul::with('pembina:id_guru,nama_guru')->orderByDesc('aktif')->orderByRaw("CASE WHEN jenis = 'WAJIB' THEN 0 ELSE 1 END")->orderBy('nama')->get();
        $jumlah = EkskulService::jumlahAnggota($ekskul, $idPeriode);
        $pertemuan = EkskulPertemuan::where('id_periode', $idPeriode)->selectRaw('id_ekskul, count(*) as n, max(tanggal) as terakhir')->groupBy('id_ekskul')->get()->keyBy('id_ekskul');
        $dinilai = EkskulNilai::where('id_periode', $idPeriode)->selectRaw('id_ekskul, count(*) as n')->groupBy('id_ekskul')->pluck('n', 'id_ekskul');
        return response()->json([
            'id_periode' => $idPeriode,
            'boleh_kelola' => EkskulService::bolehKelola($u),
            'data' => $ekskul->map(fn($e) => $this->bentuk($e, $jumlah[$e->id] ?? 0, EkskulService::bolehIsi($u, $e)) + [
                'jumlah_pertemuan' => (int) ($pertemuan[$e->id]->n ?? 0),
                'pertemuan_terakhir' => $pertemuan[$e->id]->terakhir ?? null,
                'jumlah_dinilai' => (int) ($dinilai[$e->id] ?? 0),
            ])->values(),
            'guru' => Teacher::orderBy('nama_guru')->get(['id_guru', 'nama_guru']),
            'periodes' => MasterPeriode::orderByDesc('tahun_ajaran')->orderByDesc('semester')->get(['id_periode', 'tahun_ajaran', 'semester', 'status_aktif', 'terkunci']),
        ]);
    }

    public function store(Request $request)
    {
        abort_unless(EkskulService::bolehKelola($request->user()), 403, 'Ekskul dikelola admin atau kepala sekolah.');
        $v = $request->validate($this->aturan());
        $e = Ekskul::create($this->rapikan($v) + ['dibuat_oleh' => $request->user()->id]);
        return response()->json(['message' => 'Ekskul ditambahkan.', 'data' => $this->bentuk($e->load('pembina:id_guru,nama_guru'))], 201);
    }

    public function update(Request $request, int $id)
    {
        abort_unless(EkskulService::bolehKelola($request->user()), 403, 'Ekskul dikelola admin atau kepala sekolah.');
        $e = Ekskul::findOrFail($id);
        $v = $request->validate($this->aturan());
        $e->update($this->rapikan($v));
        return response()->json(['message' => 'Ekskul disimpan.', 'data' => $this->bentuk($e->load('pembina:id_guru,nama_guru'))]);
    }

    /** Ekskul yang sudah punya pertemuan atau nilai tidak dihapus (riwayat rapor); dinonaktifkan saja. */
    public function destroy(Request $request, int $id)
    {
        abort_unless(EkskulService::bolehKelola($request->user()), 403, 'Ekskul dikelola admin atau kepala sekolah.');
        $e = Ekskul::findOrFail($id);
        if ($e->pertemuan()->exists() || $e->nilai()->exists()) {
            $e->update(['aktif' => false]);
            return response()->json(['message' => 'Ekskul ini sudah punya pertemuan atau nilai, jadi dinonaktifkan (riwayatnya tetap tersimpan).', 'nonaktif' => true]);
        }
        $e->delete();
        return response()->json(['message' => 'Ekskul dihapus.']);
    }

    private function rapikan(array $v): array
    {
        $v['nama'] = trim($v['nama']);
        $v['tingkat'] = array_values(array_unique(array_map('intval', $v['tingkat'] ?? [])));
        sort($v['tingkat']);
        if (!empty($v['id_guru'])) $v['nama_pembina_luar'] = null;
        foreach (['nama_pembina_luar', 'tempat', 'deskripsi'] as $k) {
            if (array_key_exists($k, $v)) $v[$k] = trim((string) $v[$k]) ?: null;
        }
        return $v;
    }

    /** Detail satu ekskul pada satu semester: anggota (+ calon anggota), pertemuan, rekap hadir, nilai. */
    public function show(Request $request, int $id)
    {
        $e = Ekskul::with('pembina:id_guru,nama_guru')->findOrFail($id);
        $idPeriode = $this->periode($request);
        $u = $request->user();
        $boleh = EkskulService::bolehIsi($u, $e);
        $anggota = EkskulService::anggota($e, $idPeriode);
        // Wali kelas (bukan pembina) hanya melihat siswa kelas binaannya
        if (!$u->isPengelola() && $boleh !== true) {
            $kelas = $u->kelasBinaan();
            $anggota = $anggota->filter(fn($s) => in_array($s['id_kelas'], $kelas, true))->values();
        }
        $idAnggota = $anggota->pluck('id_siswa')->all();
        $pertemuan = EkskulPertemuan::with(['presensi' => fn($q) => $q->whereIn('id_siswa', $idAnggota)->select('id', 'id_pertemuan', 'id_siswa', 'status')])
            ->where('id_ekskul', $e->id)->where('id_periode', $idPeriode)->orderByDesc('tanggal')->get();
        $periode = MasterPeriode::find($idPeriode);
        $nilai = EkskulNilai::where('id_ekskul', $e->id)->where('id_periode', $idPeriode)->whereIn('id_siswa', $idAnggota)
            ->get(['id_siswa', 'predikat', 'keterangan', 'diisi_oleh', 'nama_pengisi', 'updated_at'])->keyBy('id_siswa');
        // Akun pengisi (nama + id_guru) untuk penulisan seragam "diisi …"
        $akun = User::whereIn('id', $pertemuan->pluck('dibuat_oleh')->merge($nilai->pluck('diisi_oleh'))->filter()->unique())->get(['id', 'name', 'id_guru'])->keyBy('id');
        return response()->json([
            'ekskul' => $this->bentuk($e, $anggota->count(), $boleh),
            'periode' => $periode,
            'terkunci' => (bool) $periode?->terkunci,
            'anggota' => $anggota,
            // Calon anggota untuk ekskul pilihan (pengelola & pembina)
            'kandidat' => $e->jenis === 'PILIHAN' && $boleh !== false ? EkskulService::saring(EkskulService::siswaPeriode($idPeriode)->values(), $boleh)->values() : [],
            'pertemuan' => $pertemuan,
            'rekap' => (object) array_intersect_key(EkskulService::rekapHadir($e, $idPeriode), array_flip($idAnggota)),
            'nilai' => (object) $nilai->all(),
            'akun' => (object) $akun->all(),
            'predikat' => Ekskul::PREDIKAT,
        ]);
    }

    /** Anggota ekskul pilihan: daftar lengkap id siswa yang dicentang (dalam jangkauan pengisi). */
    public function simpanAnggota(Request $request, int $id)
    {
        $e = Ekskul::findOrFail($id);
        $v = $request->validate(['id_periode' => 'required|exists:master_periode,id_periode', 'id_siswa' => 'present|array', 'id_siswa.*' => 'string|max:50']);
        abort_if($e->jenis === 'WAJIB', 422, 'Anggota ekskul wajib mengikuti seluruh siswa tingkat sasarannya; ubah tingkat sasaran bila perlu.');
        $boleh = EkskulService::bolehIsi($request->user(), $e);
        abort_if($boleh === false, 403, 'Anggota ekskul ini diatur pembinanya, kepala sekolah, atau admin.');
        $jangkauan = EkskulService::saring(EkskulService::siswaPeriode($v['id_periode'])->values(), $boleh)->pluck('id_siswa');
        $pilih = collect($v['id_siswa'])->intersect($jangkauan)->unique()->values();
        DB::transaction(function () use ($e, $v, $jangkauan, $pilih) {
            EkskulAnggota::where('id_ekskul', $e->id)->where('id_periode', $v['id_periode'])->whereIn('id_siswa', $jangkauan)->whereNotIn('id_siswa', $pilih)->get()->each->delete();
            $ada = EkskulAnggota::where('id_ekskul', $e->id)->where('id_periode', $v['id_periode'])->pluck('id_siswa')->flip();
            foreach ($pilih as $idSiswa) {
                if (!$ada->has($idSiswa)) EkskulAnggota::create(['id_ekskul' => $e->id, 'id_periode' => $v['id_periode'], 'id_siswa' => $idSiswa]);
            }
        });
        return response()->json(['message' => "Anggota disimpan ({$pilih->count()} siswa).", 'jumlah' => $pilih->count()]);
    }

    /**
     * Simpan pertemuan (baru atau tanggal yang sama ditimpa) beserta presensinya. Bisa dikirim dari antrean offline:
     * presensi hanya untuk anggota dalam jangkauan pengisi, siswa lain diabaikan.
     */
    public function simpanPertemuan(Request $request, int $id)
    {
        $e = Ekskul::findOrFail($id);
        $v = $request->validate([
            'id_periode' => 'required|exists:master_periode,id_periode', 'tanggal' => 'required|date_format:Y-m-d',
            'kegiatan' => 'required|string|max:300', 'catatan' => 'nullable|string|max:3000',
            'presensi' => 'present|array', 'presensi.*' => ['required', Rule::in(Ekskul::STATUS_HADIR)],
        ]);
        $boleh = EkskulService::bolehIsi($request->user(), $e);
        abort_if($boleh === false, 403, 'Pertemuan ekskul ini diisi pembinanya, kepala sekolah, atau admin.');
        [$mulai, $selesai] = MasterPeriode::find($v['id_periode'])->rentang();
        abort_if($v['tanggal'] < $mulai->toDateString() || $v['tanggal'] > $selesai->toDateString(), 422, 'Tanggal pertemuan berada di luar rentang semester ini.');
        $anggota = EkskulService::saring(EkskulService::anggota($e, $v['id_periode']), $boleh)->pluck('id_siswa')->flip();
        $u = $request->user();
        $p = DB::transaction(function () use ($e, $v, $anggota, $u) {
            $p = EkskulPertemuan::firstOrNew(['id_ekskul' => $e->id, 'tanggal' => $v['tanggal']]);
            abort_if($p->exists && $p->id_periode !== $v['id_periode'], 422, 'Tanggal ini sudah tercatat di semester lain.');
            $p->fill(['id_periode' => $v['id_periode'], 'kegiatan' => trim($v['kegiatan']), 'catatan' => trim((string) ($v['catatan'] ?? '')) ?: null]);
            if (!$p->exists) $p->fill(['dibuat_oleh' => $u->id, 'nama_pengisi' => $u->name]);
            $p->updated_at = now(); // selalu disimpan agar kunci semester ikut diperiksa walau hanya presensi yang berubah
            $p->save();
            foreach ($v['presensi'] as $idSiswa => $status) {
                if (!$anggota->has($idSiswa)) continue;
                EkskulPresensi::updateOrCreate(['id_pertemuan' => $p->id, 'id_siswa' => (string) $idSiswa], ['status' => $status]);
            }
            return $p;
        });
        return response()->json(['message' => 'Pertemuan disimpan.', 'data' => $p->load('presensi:id,id_pertemuan,id_siswa,status')]);
    }

    public function hapusPertemuan(Request $request, int $idPertemuan)
    {
        $p = EkskulPertemuan::with('ekskul')->findOrFail($idPertemuan);
        abort_unless(EkskulService::bolehIsi($request->user(), $p->ekskul) === true, 403, 'Pertemuan dihapus oleh pembinanya, kepala sekolah, atau admin.');
        $p->delete();
        return response()->json(['message' => 'Pertemuan dihapus.']);
    }

    /** Predikat & keterangan akhir semester (batch). Predikat kosong = nilai siswa itu dihapus. */
    public function simpanNilai(Request $request, int $id)
    {
        $e = Ekskul::findOrFail($id);
        $v = $request->validate([
            'id_periode' => 'required|exists:master_periode,id_periode',
            'nilai' => 'required|array|max:500', 'nilai.*.id_siswa' => 'required|string|max:50',
            'nilai.*.predikat' => ['nullable', Rule::in(array_keys(Ekskul::PREDIKAT))], 'nilai.*.keterangan' => 'nullable|string|max:500',
        ]);
        $boleh = EkskulService::bolehIsi($request->user(), $e);
        abort_if($boleh === false, 403, 'Nilai ekskul ini diisi pembinanya, kepala sekolah, atau admin.');
        $anggota = EkskulService::saring(EkskulService::anggota($e, $v['id_periode']), $boleh)->pluck('id_siswa')->flip();
        $u = $request->user();
        $n = 0;
        DB::transaction(function () use ($e, $v, $anggota, $u, &$n) {
            foreach ($v['nilai'] as $b) {
                if (!$anggota->has($b['id_siswa'])) continue;
                $kunci = ['id_ekskul' => $e->id, 'id_periode' => $v['id_periode'], 'id_siswa' => $b['id_siswa']];
                if (empty($b['predikat'])) {
                    EkskulNilai::where($kunci)->get()->each->delete();
                    continue;
                }
                $baris = EkskulNilai::firstOrNew($kunci);
                $baris->fill(['predikat' => $b['predikat'], 'keterangan' => trim((string) ($b['keterangan'] ?? '')) ?: null]);
                if ($baris->isDirty()) {
                    $baris->fill(['diisi_oleh' => $u->id, 'nama_pengisi' => $u->name])->save();
                    $n++;
                }
            }
        });
        return response()->json(['message' => $n ? "Nilai ekskul disimpan ({$n} siswa)." : 'Tidak ada perubahan.', 'diubah' => $n]);
    }

    /** Portal & dashboard pribadi siswa: ekskul yang diikuti, jadwal, kehadiran, dan nilai semester itu. */
    public function portal(Request $request)
    {
        $request->validate(['id_siswa' => 'required|string|max:50', 'id_periode' => 'nullable|string|max:50']);
        $siswa = \App\Models\Student::find($request->id_siswa);
        abort_unless($siswa && $request->user()->bolehDashboardSiswa($siswa), 403, 'Data siswa ini tidak dapat diakses dari akun Anda.');
        $idPeriode = $this->periode($request);
        return response()->json(['id_periode' => $idPeriode, 'data' => self::ringkasSiswa($siswa->id_siswa, $idPeriode), 'predikat' => Ekskul::PREDIKAT]);
    }

    /** Ekskul seorang siswa pada semester itu (dashboard pribadi siswa & portal): nilai + rekap kehadiran. */
    public static function ringkasSiswa(string $idSiswa, string $idPeriode): array
    {
        $hasil = [];
        foreach (Ekskul::with('pembina:id_guru,nama_guru')->get() as $e) {
            if (!EkskulService::anggota($e, $idPeriode)->contains('id_siswa', $idSiswa)) continue;
            $nilai = EkskulNilai::where(['id_ekskul' => $e->id, 'id_periode' => $idPeriode, 'id_siswa' => $idSiswa])->first(['predikat', 'keterangan']);
            $hasil[] = ['id' => $e->id, 'nama' => $e->nama, 'jenis' => $e->jenis, 'pembina' => $e->namaPembina(), 'hari' => $e->hari, 'jam_mulai' => $e->jam_mulai,
                'jam_selesai' => $e->jam_selesai, 'tempat' => $e->tempat, 'hadir' => EkskulService::rekapHadir($e, $idPeriode)[$idSiswa] ?? null,
                'predikat' => $nilai?->predikat, 'keterangan' => $nilai?->keterangan];
        }
        return $hasil;
    }
}
