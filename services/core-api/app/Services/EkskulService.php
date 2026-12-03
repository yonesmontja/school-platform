<?php

namespace App\Services;

use App\Models\Classes;
use App\Models\Ekskul;
use App\Models\EkskulAnggota;
use App\Models\EkskulNilai;
use App\Models\EkskulPertemuan;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Anggota dan hak akses ekstrakurikuler.
 * Anggota ekskul WAJIB = seluruh siswa rombel tingkat sasaran pada semester itu (dihitung, tidak disimpan),
 * sehingga siswa baru atau pindah rombel langsung ikut. Anggota ekskul PILIHAN disimpan per semester.
 */
class EkskulService
{
    /** @var array<string, Collection> */
    private static array $cacheSiswa = [];

    /**
     * Seluruh siswa rombel pada semester itu: id_siswa => [id_siswa, nama_siswa, jenis_kelamin, id_kelas, nama_kelas, tingkat].
     */
    public static function siswaPeriode(string $idPeriode): Collection
    {
        return self::$cacheSiswa[$idPeriode] ??= (function () use ($idPeriode) {
            $hasil = collect();
            foreach (Classes::orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas', 'tingkat']) as $k) {
                $tingkat = (int) ($k->tingkat ?: RiwayatRombel::tingkatDariNama((string) $k->nama_kelas));
                foreach (RiwayatRombel::anggota($k->id_kelas, $idPeriode)->orderBy('nama_siswa')->get(['students.id_siswa', 'nama_siswa', 'jenis_kelamin']) as $s) {
                    $hasil[$s->id_siswa] = ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'jenis_kelamin' => $s->jenis_kelamin,
                        'id_kelas' => $k->id_kelas, 'nama_kelas' => $k->nama_kelas, 'tingkat' => $tingkat];
                }
            }
            return $hasil;
        })();
    }

    public static function lupakanCache(): void
    {
        self::$cacheSiswa = [];
    }

    /** Anggota ekskul pada semester itu, urut kelas lalu nama. */
    public static function anggota(Ekskul $e, string $idPeriode): Collection
    {
        $semua = self::siswaPeriode($idPeriode);
        if ($e->jenis === 'WAJIB') {
            $tingkat = array_map('intval', $e->tingkat ?: []);
            $hasil = $semua->filter(fn($s) => !$tingkat || in_array($s['tingkat'], $tingkat, true));
        } else {
            $id = EkskulAnggota::where('id_ekskul', $e->id)->where('id_periode', $idPeriode)->pluck('id_siswa')->flip();
            $hasil = $semua->filter(fn($s) => $id->has($s['id_siswa']));
        }
        return $hasil->sortBy([['nama_kelas', 'asc'], ['nama_siswa', 'asc']])->values();
    }

    /** Banyak anggota tiap ekskul (satu kali hitung untuk daftar). */
    public static function jumlahAnggota(Collection $ekskul, string $idPeriode): array
    {
        $semua = self::siswaPeriode($idPeriode);
        $pilihan = EkskulAnggota::where('id_periode', $idPeriode)->whereIn('id_siswa', $semua->keys())
            ->selectRaw('id_ekskul, count(*) as n')->groupBy('id_ekskul')->pluck('n', 'id_ekskul');
        return $ekskul->mapWithKeys(function (Ekskul $e) use ($semua, $pilihan) {
            if ($e->jenis !== 'WAJIB') return [$e->id => (int) ($pilihan[$e->id] ?? 0)];
            $tingkat = array_map('intval', $e->tingkat ?: []);
            return [$e->id => $semua->filter(fn($s) => !$tingkat || in_array($s['tingkat'], $tingkat, true))->count()];
        })->all();
    }

    /** Mengelola data ekskul (membuat, mengubah, menghapus): admin & kepala sekolah. */
    public static function bolehKelola(User $u): bool
    {
        return $u->isAdmin() || $u->isKepsek();
    }

    /**
     * Mengisi pertemuan, presensi, anggota, dan nilai: admin, kepala sekolah, guru pembinanya.
     * Ekskul berpelatih luar (tanpa guru pembina): wali kelas untuk siswa di kelas binaannya.
     * Mengembalikan true (semua siswa), daftar id_kelas yang boleh (wali kelas), atau false.
     */
    public static function bolehIsi(User $u, Ekskul $e): bool|array
    {
        if (self::bolehKelola($u)) return true;
        if (!$u->isGuru() || !$u->id_guru) return false;
        if ($e->id_guru) return $e->id_guru === $u->id_guru;
        return $u->kelasBinaan() ?: false;
    }

    /** Batasi daftar siswa sesuai hak isi (true = semua). */
    public static function saring(Collection $siswa, bool|array $boleh): Collection
    {
        if ($boleh === true) return $siswa;
        if ($boleh === false) return collect();
        return $siswa->filter(fn($s) => in_array($s['id_kelas'], $boleh, true))->values();
    }

    /** Rekap kehadiran per siswa: id_siswa => [H, S, I, A, total]. */
    public static function rekapHadir(Ekskul $e, string $idPeriode): array
    {
        $baris = DB::table('ekskul_presensi as p')->join('ekskul_pertemuan as t', 't.id', '=', 'p.id_pertemuan')
            ->where('t.id_ekskul', $e->id)->where('t.id_periode', $idPeriode)
            ->selectRaw('p.id_siswa, p.status, count(*) as n')->groupBy('p.id_siswa', 'p.status')->get();
        $hasil = [];
        foreach ($baris as $b) {
            $hasil[$b->id_siswa] ??= ['H' => 0, 'S' => 0, 'I' => 0, 'A' => 0, 'total' => 0];
            $hasil[$b->id_siswa][$b->status] = (int) $b->n;
            $hasil[$b->id_siswa]['total'] += (int) $b->n;
        }
        return $hasil;
    }

    /**
     * Ekskul yang tercetak di rapor: hanya yang sudah bernilai (siswa tanpa nilai ekskul tidak dicetak barisnya).
     * Ekskul wajib lebih dulu, lalu nama.
     */
    public static function untukRapor(string $idPeriode, array $idSiswa): Collection
    {
        if (!$idSiswa) return collect();
        return EkskulNilai::query()->join('ekskul as e', 'e.id', '=', 'ekskul_nilai.id_ekskul')
            ->where('ekskul_nilai.id_periode', $idPeriode)->whereIn('ekskul_nilai.id_siswa', $idSiswa)
            ->orderByRaw("CASE WHEN e.jenis = 'WAJIB' THEN 0 ELSE 1 END")->orderBy('e.nama')
            ->get(['ekskul_nilai.id_siswa', 'ekskul_nilai.id_ekskul', 'e.nama', 'e.jenis', 'ekskul_nilai.predikat', 'ekskul_nilai.keterangan'])
            ->map(fn($r) => ['id_siswa' => $r->id_siswa, 'id_ekskul' => $r->id_ekskul, 'nama' => $r->nama, 'jenis' => $r->jenis,
                'predikat' => $r->predikat, 'keterangan' => $r->keterangan]);
    }

    /** Untuk sidik rapor terbit: [id_siswa => [[id_ekskul, predikat, keterangan], …]]. */
    public static function sidik(string $idPeriode, array $idSiswa): array
    {
        return self::untukRapor($idPeriode, $idSiswa)->sortBy('id_ekskul')->groupBy('id_siswa')
            ->map(fn($g) => $g->map(fn($r) => [$r['id_ekskul'], $r['predikat'], $r['keterangan']])->values()->all())->all();
    }
    /**
     * Ekskul aktif yang dijadwalkan hari ini dan boleh diisi akun ini (Hari Ini & Perlu Tindakan).
     * @return Collection<int, array{id:int,nama:string,jam_mulai:?string,jam_selesai:?string,tempat:?string,anggota:int,sudah_diisi:bool}>
     */
    public static function jadwalHariIni(User $u, \Carbon\CarbonInterface $hari, ?string $idPeriode): Collection
    {
        if (!$idPeriode || $u->isPeninjau()) return collect();
        $ekskul = Ekskul::where('aktif', true)->where('hari', $hari->isoWeekday())->orderBy('jam_mulai')->orderBy('nama')->get();
        $sudah = EkskulPertemuan::whereIn('id_ekskul', $ekskul->pluck('id'))->whereDate('tanggal', $hari->toDateString())->pluck('id_ekskul')->flip();
        $hasil = collect();
        foreach ($ekskul as $e) {
            $boleh = self::bolehIsi($u, $e);
            // Pengelola tanpa peran pembina tidak diingatkan tiap ekskul; hanya pembina & wali kelas (pelatih luar)
            if ($boleh === false || ($boleh === true && !($e->id_guru && $e->id_guru === $u->id_guru))) continue;
            $anggota = self::saring(self::anggota($e, $idPeriode), $boleh)->count();
            if (!$anggota) continue;
            $hasil->push(['id' => $e->id, 'nama' => $e->nama, 'jam_mulai' => $e->jam_mulai, 'jam_selesai' => $e->jam_selesai, 'tempat' => $e->tempat,
                'anggota' => $anggota, 'sudah_diisi' => $sudah->has($e->id)]);
        }
        return $hasil;
    }

    /**
     * Anggota yang belum punya nilai ekskul semester itu, per ekskul aktif yang boleh diisi akun ini.
     * $semua = true: semua ekskul (daftar periksa Tutup Semester / pengelola).
     * @return Collection<int, array{id:int,nama:string,belum:int,anggota:int}>
     */
    public static function belumDinilai(?User $u, string $idPeriode, bool $semua = false): Collection
    {
        $hasil = collect();
        foreach (Ekskul::where('aktif', true)->orderBy('nama')->get() as $e) {
            $boleh = $semua ? true : self::bolehIsi($u, $e);
            if ($boleh === false) continue;
            if (!$semua && $boleh === true && !($e->id_guru && $e->id_guru === $u->id_guru)) continue; // pengelola: lewat daftar periksa
            $anggota = self::saring(self::anggota($e, $idPeriode), $boleh)->pluck('id_siswa');
            if ($anggota->isEmpty()) continue;
            $dinilai = EkskulNilai::where('id_ekskul', $e->id)->where('id_periode', $idPeriode)->whereIn('id_siswa', $anggota)->count();
            if ($dinilai < $anggota->count()) $hasil->push(['id' => $e->id, 'nama' => $e->nama, 'belum' => $anggota->count() - $dinilai, 'anggota' => $anggota->count()]);
        }
        return $hasil;
    }

    /** Salin anggota ekskul PILIHAN ke semester berikutnya (tahun ajaran sama), hanya siswa yang masih aktif. */
    public static function salinAnggota(string $dari, string $ke): int
    {
        $aktif = \App\Models\Student::where('status_siswa', 'aktif')->orWhereNull('status_siswa')->pluck('id_siswa')->flip();
        $ada = EkskulAnggota::where('id_periode', $ke)->get(['id_ekskul', 'id_siswa'])->map(fn($r) => "{$r->id_ekskul}|{$r->id_siswa}")->flip();
        $n = 0;
        $pilihan = Ekskul::where('jenis', 'PILIHAN')->where('aktif', true)->pluck('id');
        foreach (EkskulAnggota::where('id_periode', $dari)->whereIn('id_ekskul', $pilihan)->get() as $r) {
            if (!$aktif->has($r->id_siswa) || $ada->has("{$r->id_ekskul}|{$r->id_siswa}")) continue;
            EkskulAnggota::create(['id_ekskul' => $r->id_ekskul, 'id_periode' => $ke, 'id_siswa' => $r->id_siswa]);
            $n++;
        }
        return $n;
    }
}
