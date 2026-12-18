<?php

namespace App\Services;

use App\Models\Classes;
use App\Models\MasterPeriode;
use App\Models\PetaTema;
use App\Models\Student;
use App\Models\Subject;
use App\Models\User;

/**
 * Alat baca data SAPrapor untuk Asisten AI (roadmap baris 43, Tahap B). Semua alat hanya membaca dan mengikuti hak akses
 * pengguna: pengelola (admin/kepala sekolah) semua kelas; wali kelas seluruh data kelas binaannya; guru mapel hanya mapel
 * yang ia ampu di rombel itu. Nama siswa tidak pernah keluar: setiap siswa diganti samaran tetap per percakapan
 * (Siswa-01, Siswa-02, …) yang dikembalikan ke nama asli hanya di layar pemiliknya.
 * Daftar alat yang sama akan dipakai server MCP (Tahap D).
 */
class AsistenAlat
{
    /** @var array<string,string> id_siswa => samaran */
    private array $samaran;

    public function __construct(private User $user, array $samaran = [])
    {
        $this->samaran = $samaran;
    }

    public function samaran(): array { return $this->samaran; }

    /** Definisi alat untuk Messages API. */
    public static function definisi(): array
    {
        $obj = fn(array $prop, array $wajib) => ['type' => 'object', 'properties' => (object) $prop, 'required' => $wajib, 'additionalProperties' => false];
        $kelas = ['type' => 'string', 'description' => 'id_kelas dari daftar_akses, mis. KLS-4A'];
        return [
            [
                'name' => 'daftar_akses',
                'description' => 'Semester aktif serta daftar kelas dan mata pelajaran yang boleh dianalisis pengguna ini (beserta id-nya). '
                    . 'Panggil lebih dulu bila id kelas/mapel belum diketahui.',
                'strict' => true,
                'input_schema' => $obj([], []),
            ],
            [
                'name' => 'ringkasan_kelas',
                'description' => 'Ringkasan tiap siswa di satu kelas pada semester aktif: persen hadir & alpa 30 hari terakhir, rata-rata nilai, '
                    . 'jumlah mapel di bawah KKM, tes online terlewat, dan tingkat peringatan dini beserta alasannya. '
                    . 'Hanya untuk wali kelas tersebut, kepala sekolah, dan admin. Nama siswa disamarkan (Siswa-01, …).',
                'strict' => true,
                'input_schema' => $obj(['id_kelas' => $kelas], ['id_kelas']),
            ],
            [
                'name' => 'ketuntasan_iktp',
                'description' => 'Materi, IKTP (indikator ketercapaian TP), KKM, rata-rata dan jumlah siswa tuntas per IKTP, serta nilai IKTP tiap siswa '
                    . '(disamarkan) untuk satu kelas dan satu mapel pada semester aktif. Untuk menemukan TP yang belum tuntas dan siswa yang perlu remedial.',
                'strict' => true,
                'input_schema' => $obj(['id_kelas' => $kelas, 'id_mapel' => ['type' => 'string', 'description' => 'id_mapel dari daftar_akses']], ['id_kelas', 'id_mapel']),
            ],
            [
                'name' => 'peta_tema',
                'description' => 'Tema PBPM (spider web) sebuah kelas pada semester aktif: judul, status, konteks lokal, cabang mapel beserta TP-nya, '
                    . 'dan rencana tiap minggu (realita, imajinasi, makna, produk).',
                'strict' => true,
                'input_schema' => $obj(['id_kelas' => $kelas], ['id_kelas']),
            ],
        ];
    }

    /** Jalankan satu alat. Hasil: [isi (array), galat (bool)]. */
    public function jalankan(string $nama, array $input): array
    {
        try {
            $hasil = match ($nama) {
                'daftar_akses' => $this->daftarAkses(),
                'ringkasan_kelas' => $this->ringkasanKelas((string) ($input['id_kelas'] ?? '')),
                'ketuntasan_iktp' => $this->ketuntasanIktp((string) ($input['id_kelas'] ?? ''), (string) ($input['id_mapel'] ?? '')),
                'peta_tema' => $this->petaTema((string) ($input['id_kelas'] ?? '')),
                default => throw new \InvalidArgumentException("Alat {$nama} tidak dikenal."),
            };
            return [$hasil, false];
        } catch (\InvalidArgumentException $e) {
            return [['galat' => $e->getMessage()], true];
        } catch (\Throwable $e) {
            report($e);
            return [['galat' => 'Data belum bisa dibaca karena kesalahan server.'], true];
        }
    }

    private function pengelola(): bool { return $this->user->isAdmin() || $this->user->isKepsek(); }

    private function periode(): MasterPeriode
    {
        $p = MasterPeriode::where('status_aktif', 'AKTIF')->first();
        if (!$p) throw new \InvalidArgumentException('Belum ada semester aktif.');
        return $p;
    }

    /** Kelas → mapel yang boleh dianalisis ('*' = semua mapel kelas itu). */
    private function cakupan(): array
    {
        $aktif = Classes::query()->whereNotIn('id_kelas', Classes::idNonaktif())->pluck('id_kelas')->all();
        if ($this->pengelola()) return array_fill_keys($aktif, '*');
        $c = array_fill_keys(array_intersect($this->user->kelasBinaan(), $aktif), '*');
        if ($this->user->id_guru) {
            foreach ($this->user->mapelDiampu() as $idMapel) {
                foreach (Pengampu::kelasGuru($this->user->id_guru, $idMapel) as $idKelas) {
                    if (($c[$idKelas] ?? null) === '*') continue;
                    $c[$idKelas][] = $idMapel;
                }
            }
        }
        return $c;
    }

    private function wajibKelas(string $idKelas, bool $seluruhKelas = false): array
    {
        $c = $this->cakupan();
        if (!isset($c[$idKelas])) throw new \InvalidArgumentException("Kelas {$idKelas} tidak ada atau bukan kelas yang Anda ajar/bina. Panggil daftar_akses.");
        if ($seluruhKelas && $c[$idKelas] !== '*') throw new \InvalidArgumentException('Ringkasan seluruh kelas hanya untuk wali kelas, kepala sekolah, dan admin. Pakai ketuntasan_iktp untuk mapel yang Anda ampu.');
        return $c;
    }

    private function sebut(string $idSiswa): string
    {
        return $this->samaran[$idSiswa] ??= sprintf('Siswa-%02d', count($this->samaran) + 1);
    }

    /** Nama lengkap siswa di kelas yang boleh diakses → samaran (yang terpanjang dulu agar nama bertumpuk tidak terpotong). */
    public function samarkanTeks(string $teks): string
    {
        $siswa = Student::whereIn('id_kelas', array_keys($this->cakupan()))->get(['id_siswa', 'nama_siswa'])
            ->filter(fn($s) => mb_strlen(trim((string) $s->nama_siswa)) >= 3)->sortByDesc(fn($s) => mb_strlen($s->nama_siswa));
        foreach ($siswa as $s) {
            $pola = '/(?<![\p{L}\p{N}])' . preg_quote(trim($s->nama_siswa), '/') . '(?![\p{L}\p{N}])/iu';
            if (preg_match($pola, $teks)) $teks = preg_replace($pola, $this->sebut($s->id_siswa), $teks);
        }
        return $teks;
    }

    private function daftarAkses(): array
    {
        $p = $this->periode();
        $c = $this->cakupan();
        $kelas = Classes::whereIn('id_kelas', array_keys($c))->orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas', 'wali_kelas']);
        $mapelSemua = Subject::orderBy('nama_mapel')->get(['id_mapel', 'nama_mapel', 'kkm']);
        return [
            'semester' => "{$p->tahun_ajaran} {$p->semester}",
            'peran' => $this->user->role,
            'kelas' => $kelas->map(fn($k) => [
                'id_kelas' => $k->id_kelas, 'nama_kelas' => $k->nama_kelas,
                'akses' => $c[$k->id_kelas] === '*' ? 'seluruh kelas' : 'mapel diampu',
                'jumlah_siswa' => Student::where('id_kelas', $k->id_kelas)->count(),
                'mapel' => $mapelSemua->when($c[$k->id_kelas] !== '*', fn($m) => $m->whereIn('id_mapel', $c[$k->id_kelas]))
                    ->map(fn($m) => ['id_mapel' => $m->id_mapel, 'nama_mapel' => $m->nama_mapel, 'kkm' => (float) $m->kkm])->values(),
            ])->values(),
        ];
    }

    private function ringkasanKelas(string $idKelas): array
    {
        $this->wajibKelas($idKelas, true);
        $svc = new PeringatanDiniService();
        $siswa = Student::with('kelas:id_kelas,nama_kelas')->where('id_kelas', $idKelas)->orderBy('nama_siswa')
            ->get(['id_siswa', 'nama_siswa', 'id_kelas', 'foto_path', 'foto_diperbarui']);
        $hasil = $svc->hitung($siswa);
        return [
            'kelas' => Classes::whereKey($idKelas)->value('nama_kelas'),
            'periode_presensi' => PeringatanDiniService::HARI_PRESENSI . ' hari terakhir',
            'tingkat' => 'TINGGI ≥ 6 poin, SEDANG 3–5, PERHATIAN 1–2, AMAN 0',
            'siswa' => $hasil->map(fn($h) => [
                'siswa' => $this->sebut($h['id_siswa']),
                'tingkat' => $h['tingkat'], 'skor' => $h['skor'],
                'hadir_persen' => $h['ringkas']['hadir_persen'], 'alpa' => $h['ringkas']['alpa'],
                'rata_nilai' => $h['ringkas']['rata_nilai'], 'mapel_bawah_kkm' => $h['ringkas']['mapel_bawah_kkm'],
                'tes_terlewat' => $h['ringkas']['tes_terlewat'],
                'alasan' => collect($h['alasan'])->map(fn($a) => trim(($a['label'] ?? '') . ': ' . ($a['detail'] ?? ''), ': '))->values(),
                'sudah_ditindaklanjuti' => (bool) ($h['tindak_lanjut']['masih_berlaku'] ?? false),
            ])->values(),
        ];
    }

    private function ketuntasanIktp(string $idKelas, string $idMapel): array
    {
        $c = $this->wajibKelas($idKelas);
        if ($c[$idKelas] !== '*' && !in_array($idMapel, $c[$idKelas], true)) {
            throw new \InvalidArgumentException("Anda tidak mengampu mapel {$idMapel} di kelas {$idKelas}. Panggil daftar_akses.");
        }
        $p = $this->periode();
        $d = IktpService::peta($this->user, $p->id_periode, $idKelas, $idMapel);
        $nilai = (array) $d['nilai'];
        return [
            'kelas' => $d['kelas']?->nama_kelas,
            'semester' => "{$p->tahun_ajaran} {$p->semester}",
            'jumlah_siswa' => $d['siswa']->count(),
            'materi' => collect($d['materi'])->map(fn($m) => [
                'materi' => $m['nama_materi'], 'mapel' => $m['nama_mapel'], 'kkm' => $m['kkm'],
                'iktp' => collect($m['indikator'])->where('aktif', true)->map(fn($i) => [
                    'id' => $i['id_indikator'], 'nomor' => $i['nomor'], 'deskripsi' => $i['rapi'] ?? $i['deskripsi'],
                    'siswa_dinilai' => $i['dinilai'], 'rata' => $i['rata'], 'tuntas' => $i['tuntas'],
                ])->values(),
            ])->values(),
            // Nilai IKTP efektif (remedial terakhir menang) per siswa; IKTP yang belum dinilai tidak muncul
            'nilai_siswa' => $d['siswa']->map(fn($s) => [
                'siswa' => $this->sebut($s->id_siswa),
                'nilai' => (object) collect($nilai)->map(fn($perSiswa) => $perSiswa[$s->id_siswa] ?? null)->filter(fn($v) => $v !== null)->all(),
            ])->values(),
        ];
    }

    private function petaTema(string $idKelas): array
    {
        $this->wajibKelas($idKelas);
        $p = $this->periode();
        $tema = PetaTema::where('id_kelas', $idKelas)->where('id_periode', $p->id_periode)->orderBy('tanggal_mulai')->get();
        $namaTp = \App\Models\MasterIndikator::whereIn('id_indikator', $tema->flatMap(fn($t) => PetaTema::tpJaring($t->jaring ?? []))->unique()->all())
            ->pluck('deskripsi', 'id_indikator');
        return [
            'kelas' => Classes::whereKey($idKelas)->value('nama_kelas'),
            'tema' => $tema->map(fn($t) => [
                'judul' => $t->judul, 'status' => $t->status, 'fase' => $t->fase,
                'mulai' => $t->tanggal_mulai?->toDateString(), 'jumlah_minggu' => $t->jumlah_minggu,
                'konteks_lokal' => $t->konteks_lokal,
                'pendekatan' => $t->pendekatan,
                'konsep' => collect($t->jaring['konsep'] ?? [])->map(fn($k) => array_filter([
                    'konsep' => trim(($k['label'] ?? '') . ': ' . ($k['detail'] ?? ''), ': '),
                    'layer_bawah' => PetaTema::kerangka($k['anak'] ?? []), // sub-cabang bertingkat (daftar menjorok)
                ]))->values(),
                'cabang_mapel' => collect($t->jaring['mapel'] ?? [])->map(fn($m) => array_filter([
                    'mapel' => $m['nama'] ?? $m['id_mapel'] ?? null,
                    'kalibrasi' => $m['kalibrasi'] ?? null,
                    'jp_minggu' => $m['jp_minggu'] ?? null,
                    'tp' => collect($m['tp'] ?? [])->map(fn($id) => $namaTp[$id] ?? $id)->values()->all(),
                    'layer_bawah' => PetaTema::kerangka($m['anak'] ?? []),
                ], fn($v) => $v !== null && $v !== []))->values(),
                'minggu' => collect($t->minggu ?? [])->map(fn($w) => collect($w)->only(['ke', ...PetaTema::KOLOM_MINGGU])->all()
                    + ['tp' => collect($w['tp'] ?? [])->map(fn($id) => $namaTp[$id] ?? $id)->values()->all()])->values(),
            ])->values(),
        ];
    }
}
