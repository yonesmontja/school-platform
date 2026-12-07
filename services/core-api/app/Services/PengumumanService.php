<?php

namespace App\Services;

use App\Models\Classes;
use App\Models\Ekskul;
use App\Models\Pengumuman;
use App\Models\PengumumanKonfirmasi;
use App\Models\Student;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Aturan akses, sasaran, penerima, dan tanda dibaca Pengumuman.
 * - Pengumuman sekolah (semua sasaran): admin, kepala sekolah, dan akun yang diberi submodul Administrasi PENGUMUMAN.
 * - Pengumuman kelas: wali kelas untuk kelas binaannya. Pengumuman ekskul: guru pembina untuk ekskulnya.
 * - Peninjau melihat semuanya tanpa mengubah. Guru mapel tanpa kelas binaan/ekskul hanya menerima.
 */
class PengumumanService
{
    public const MAKS_LAMPIRAN = 5;
    public const PERAN_STAF = ['admin', 'kepsek', 'guru', 'operator', 'wakakur', 'wakasis', 'yayasan'];

    /** @var array<string, array> */
    private static array $cacheAnggotaEkskul = [];

    public static function bolehSekolah(User $u): bool
    {
        if ($u->isPortal() || $u->isPeninjau()) return false;
        return $u->isAdmin() || $u->isKepsek() || $u->bolehAdministrasi('PENGUMUMAN');
    }

    /** id ekskul aktif yang pembinanya guru akun ini. */
    public static function ekskulBinaan(User $u): array
    {
        if (!$u->isGuru() || !$u->id_guru) return [];
        return Ekskul::where('id_guru', $u->id_guru)->where('aktif', true)->pluck('id')->map(fn($v) => (int) $v)->all();
    }

    public static function bolehBuat(User $u): bool
    {
        return self::bolehSekolah($u) || ($u->isGuru() && ($u->kelasBinaan() || self::ekskulBinaan($u)));
    }

    /** Melihat semua pengumuman di daftar kelola (termasuk terjadwal & sasaran lain). */
    public static function bolehLihatSemua(User $u): bool
    {
        return $u->isAdmin() || $u->isKepsek() || $u->isPeninjau() || self::bolehSekolah($u);
    }

    /** Mengubah/menghapus: pembuatnya, atau admin & kepala sekolah. */
    public static function bolehKelola(User $u, Pengumuman $p): bool
    {
        if ($u->isPortal() || $u->isPeninjau()) return false;
        return $u->isAdmin() || $u->isKepsek() || ($p->dibuat_oleh && (int) $p->dibuat_oleh === (int) $u->id);
    }

    /** Rekap dibaca: yang boleh mengelola, peninjau, dan pengelola pengumuman sekolah. */
    public static function bolehRekap(User $u, Pengumuman $p): bool
    {
        return self::bolehKelola($u, $p) || $u->isPeninjau() || self::bolehSekolah($u);
    }

    /** Pilihan sasaran untuk formulir. */
    public static function pilihan(User $u): array
    {
        $sekolah = self::bolehSekolah($u);
        $kelas = Classes::orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas', 'tingkat'])
            ->when(!$sekolah, fn($c) => $c->whereIn('id_kelas', $u->kelasBinaan()));
        $ekskul = Ekskul::where('aktif', true)->orderBy('nama')->get(['id', 'nama'])
            ->when(!$sekolah, fn($c) => $c->whereIn('id', self::ekskulBinaan($u)));
        $tingkat = $sekolah ? Classes::get(['nama_kelas', 'tingkat'])->map(fn($k) => self::tingkatKelas($k))->filter()->unique()->sort()->values()->all() : [];
        $sasaran = $sekolah ? Pengumuman::SASARAN : array_keys(array_filter(['KELAS' => $kelas->isNotEmpty(), 'EKSKUL' => $ekskul->isNotEmpty()]));
        return [
            'sekolah' => $sekolah, 'sasaran' => $sasaran, 'tingkat' => $tingkat,
            'kelas' => $kelas->map(fn($k) => ['id_kelas' => $k->id_kelas, 'nama_kelas' => $k->nama_kelas])->values(),
            'ekskul' => $ekskul->map(fn($e) => ['id' => (int) $e->id, 'nama' => $e->nama])->values(),
            'kategori' => Pengumuman::KATEGORI,
        ];
    }

    private static function tingkatKelas($k): ?int
    {
        $t = (int) ($k->tingkat ?: RiwayatRombel::tingkatDariNama((string) $k->nama_kelas));
        return $t ?: null;
    }

    /**
     * Periksa sasaran sesuai hak akun. @return array{0: ?array, 1: string} target yang dirapikan dan peran pembuat.
     */
    public static function periksaSasaran(User $u, string $sasaran, array $target): array
    {
        $sekolah = self::bolehSekolah($u);
        $teks = array_values(array_unique(array_map('strval', $target)));
        $angka = array_values(array_unique(array_map('intval', $target)));
        if (!$sekolah) {
            if ($sasaran === 'KELAS') {
                abort_unless($teks && !array_diff($teks, $u->kelasBinaan()), 422, 'Wali kelas hanya bisa mengumumkan ke kelas binaannya.');
                return [$teks, 'WALI_KELAS'];
            }
            if ($sasaran === 'EKSKUL') {
                abort_unless($angka && !array_diff($angka, self::ekskulBinaan($u)), 422, 'Pembina hanya bisa mengumumkan ke anggota ekskul yang dibinanya.');
                return [$angka, 'PEMBINA'];
            }
            abort(403, 'Pengumuman untuk seluruh sekolah dibuat kepala sekolah, admin, atau operator yang ditunjuk.');
        }
        return match ($sasaran) {
            'TINGKAT' => [self::wajibAda(array_values(array_filter($angka, fn($t) => $t > 0)), 'Pilih minimal satu tingkat.'), 'SEKOLAH'],
            'KELAS' => [self::wajibAda(Classes::whereIn('id_kelas', $teks)->pluck('id_kelas')->all(), 'Pilih minimal satu kelas.'), 'SEKOLAH'],
            'EKSKUL' => [self::wajibAda(Ekskul::whereIn('id', $angka)->pluck('id')->map(fn($v) => (int) $v)->all(), 'Pilih minimal satu ekskul.'), 'SEKOLAH'],
            default => [null, 'SEKOLAH'],
        };
    }

    private static function wajibAda(array $daftar, string $pesan): array
    {
        abort_unless($daftar, 422, $pesan);
        return $daftar;
    }

    /** Siswa anggota ekskul pada semester itu (dicache per permintaan). */
    private static function anggotaEkskul(int $id, string $periode): array
    {
        return self::$cacheAnggotaEkskul["{$id}|{$periode}"] ??= ($e = Ekskul::find($id))
            ? EkskulService::anggota($e, $periode)->pluck('id_siswa')->all() : [];
    }

    public static function lupakanCache(): void
    {
        self::$cacheAnggotaEkskul = [];
    }

    /** Fungsi penguji: apakah akun ini termasuk penerima sebuah pengumuman (tidak termasuk pembuatnya). */
    public static function pencocok(User $u): \Closure
    {
        if ($u->isPortal()) {
            $anak = $u->siswaTerjangkau();
            $aktif = RiwayatRombel::periodeAktif();
            $cache = [];
            $info = function (?string $periode) use ($anak, $aktif, &$cache) {
                $periode = $periode ?: $aktif;
                return $cache[$periode ?? '-'] ??= (function () use ($anak, $periode) {
                    $kelas = array_values(array_unique(array_filter(array_map(fn($s) => RiwayatRombel::kelasSiswa($s, $periode), $anak))));
                    $tingkat = Classes::whereIn('id_kelas', $kelas)->get(['nama_kelas', 'tingkat'])->map(fn($k) => self::tingkatKelas($k))->filter()->unique()->values()->all();
                    return ['kelas' => $kelas, 'tingkat' => $tingkat, 'periode' => $periode];
                })();
            };
            return function (Pengumuman $p) use ($anak, $info): bool {
                if (in_array($p->sasaran, ['SEMUA', 'PORTAL'], true)) return true;
                if (!$anak) return false;
                $i = $info($p->id_periode);
                return match ($p->sasaran) {
                    'TINGKAT' => (bool) array_intersect(array_map('intval', $p->target ?? []), $i['tingkat']),
                    'KELAS' => (bool) array_intersect(array_map('strval', $p->target ?? []), $i['kelas']),
                    'EKSKUL' => $i['periode'] && collect($p->target ?? [])->contains(fn($id) => (bool) array_intersect($anak, self::anggotaEkskul((int) $id, $i['periode']))),
                    default => false,
                };
            };
        }
        $binaan = $u->kelasBinaan();
        $eks = null;
        return function (Pengumuman $p) use ($u, $binaan, &$eks): bool {
            return match ($p->sasaran) {
                'SEMUA', 'STAF' => true,
                'KELAS' => (bool) array_intersect(array_map('strval', $p->target ?? []), $binaan),
                'EKSKUL' => (bool) array_intersect(array_map('intval', $p->target ?? []), $eks ??= self::ekskulBinaan($u)),
                default => false,
            };
        };
    }

    /** Query pengumuman yang sedang tayang. */
    public static function queryAktif()
    {
        return Pengumuman::where('tayang_mulai', '<=', now())->where(fn($q) => $q->whereNull('kedaluwarsa')->orWhere('kedaluwarsa', '>', now()));
    }

    /** Pengumuman tayang (atau arsip setahun terakhir) yang diterima akun ini, ditambah buatannya sendiri. */
    public static function untukAkun(User $u, bool $arsip = false): Collection
    {
        $q = $arsip
            ? Pengumuman::whereNotNull('kedaluwarsa')->where('kedaluwarsa', '<=', now())->where('kedaluwarsa', '>=', now()->subYear())
            : self::queryAktif();
        $cocok = self::pencocok($u);
        return $q->orderByDesc('disematkan')->orderByDesc('tayang_mulai')->orderByDesc('id')->limit(300)->get()
            ->filter(fn($p) => (int) $p->dibuat_oleh === (int) $u->id || $cocok($p))->values();
    }

    /** id_pengumuman => dibaca_pada untuk akun ini. */
    public static function dibaca(User $u, Collection $ids): Collection
    {
        if ($ids->isEmpty()) return collect();
        return DB::table('pengumuman_dibaca')->where('user_id', $u->id)->whereIn('id_pengumuman', $ids)->pluck('dibaca_pada', 'id_pengumuman');
    }

    /** Pengumuman tayang yang diterima akun ini dan belum dibacanya (bukan buatannya sendiri). */
    public static function belumDibaca(User $u): Collection
    {
        $daftar = self::untukAkun($u)->filter(fn($p) => (int) $p->dibuat_oleh !== (int) $u->id);
        $sudah = self::dibaca($u, $daftar->pluck('id'));
        return $daftar->reject(fn($p) => $sudah->has($p->id))->values();
    }

    public static function tandaiDibaca(User $u, Pengumuman $p): void
    {
        DB::table('pengumuman_dibaca')->insertOrIgnore(['id_pengumuman' => $p->id, 'user_id' => $u->id, 'dibaca_pada' => now()]);
    }

    /** "Semua warga sekolah", "Kelas 4A, 4B", "Anggota ekskul Pramuka", dst. */
    public static function teksSasaran(Pengumuman $p): string
    {
        $t = $p->target ?? [];
        return match ($p->sasaran) {
            'SEMUA' => 'Semua warga sekolah',
            'STAF' => 'Guru & staf',
            'PORTAL' => 'Semua orang tua & siswa',
            'TINGKAT' => 'Orang tua & siswa kelas ' . implode(', ', $t),
            'KELAS' => self::kataKelas(Classes::whereIn('id_kelas', $t)->orderBy('nama_kelas')->pluck('nama_kelas')->implode(', ')),
            'EKSKUL' => 'Anggota ekskul ' . Ekskul::whereIn('id', $t)->orderBy('nama')->pluck('nama')->implode(', '),
            default => $p->sasaran,
        };
    }

    private static function kataKelas(string $nama): string
    {
        return str_starts_with(mb_strtolower($nama), 'kelas') ? $nama : "Kelas {$nama}";
    }

    public static function waktuLokal($t): ?string
    {
        return $t?->copy()->setTimezone(config('app.zona_sekolah'))->format('Y-m-d H:i');
    }

    /** Pengumuman + atribut tampilan. */
    public static function ringkas(Pengumuman $p, ?User $u = null, $dibacaPada = null): array
    {
        return $p->toArray() + [
            'kategori_label' => Pengumuman::KATEGORI[$p->kategori] ?? $p->kategori,
            'status' => $p->status(),
            'sasaran_teks' => self::teksSasaran($p),
            'tayang_lokal' => self::waktuLokal($p->tayang_mulai),
            'kedaluwarsa_lokal' => self::waktuLokal($p->kedaluwarsa),
            'lampiran' => $p->daftarLampiran(),
            'milik_saya' => $u && (int) $p->dibuat_oleh === (int) $u->id,
            'dibaca_pada' => $dibacaPada ? \Illuminate\Support\Carbon::parse($dibacaPada)->toIso8601String() : null,
            'boleh_kelola' => $u ? self::bolehKelola($u, $p) : false,
            'boleh_rekap' => $u ? self::bolehRekap($u, $p) : false,
            'tenggat_konfirmasi_lokal' => self::waktuLokal($p->tenggat_konfirmasi),
        ];
    }

    /**
     * Rekap tanda dibaca: staf penerima per akun, dan orang tua/siswa per siswa (dibaca bila salah satu akun siswa
     * atau orang tuanya sudah membuka).
     */
    public static function rekap(Pengumuman $p): array
    {
        $dibaca = DB::table('pengumuman_dibaca as d')->join('users as u', 'u.id', '=', 'd.user_id')->where('d.id_pengumuman', $p->id)
            ->get(['d.user_id', 'd.dibaca_pada', 'u.name', 'u.role'])->keyBy('user_id');
        $t = $p->target ?? [];

        // ---- Staf penerima
        $staf = collect();
        if (in_array($p->sasaran, ['SEMUA', 'STAF'], true)) {
            $staf = User::where('aktif', true)->whereIn('role', self::PERAN_STAF)->orderBy('name')->get(['id', 'name', 'role']);
        } elseif ($p->sasaran === 'KELAS') {
            $guru = Classes::whereIn('id_kelas', $t)->pluck('wali_kelas')->filter()->unique();
            $staf = User::where('aktif', true)->where('role', 'guru')->whereIn('id_guru', $guru)->orderBy('name')->get(['id', 'name', 'role']);
        } elseif ($p->sasaran === 'EKSKUL') {
            $guru = Ekskul::whereIn('id', $t)->pluck('id_guru')->filter()->unique();
            $staf = User::where('aktif', true)->where('role', 'guru')->whereIn('id_guru', $guru)->orderBy('name')->get(['id', 'name', 'role']);
        }
        $staf = $staf->reject(fn($x) => (int) $x->id === (int) $p->dibuat_oleh)->values()->map(fn($x) => [
            'user_id' => $x->id, 'nama' => $x->name, 'role' => $x->role,
            'dibaca_pada' => isset($dibaca[$x->id]) ? \Illuminate\Support\Carbon::parse($dibaca[$x->id]->dibaca_pada)->toIso8601String() : null,
        ]);

        // ---- Orang tua & siswa penerima (per siswa)
        $siswa = collect();
        if ($p->sasaran !== 'STAF' && ($periode = $p->id_periode ?: RiwayatRombel::periodeAktif())) {
            $semua = EkskulService::siswaPeriode($periode);
            $siswa = match ($p->sasaran) {
                'SEMUA', 'PORTAL' => $semua,
                'TINGKAT' => $semua->filter(fn($s) => in_array($s['tingkat'], array_map('intval', $t), true)),
                'KELAS' => $semua->filter(fn($s) => in_array($s['id_kelas'], array_map('strval', $t), true)),
                'EKSKUL' => $semua->only(collect($t)->flatMap(fn($id) => self::anggotaEkskul((int) $id, $periode))->unique()->all()),
                default => collect(),
            };
            $siswa = $siswa->sortBy([['nama_kelas', 'asc'], ['nama_siswa', 'asc']])->values();
        }
        $hasilSiswa = collect();
        if ($siswa->isNotEmpty()) {
            $ids = $siswa->pluck('id_siswa');
            $keluarga = Student::whereIn('id_siswa', $ids)->get(['id_siswa', 'id_ortu', 'id_wali'])->keyBy('id_siswa');
            $akunSiswa = User::where('aktif', true)->where('role', 'siswa')->whereIn('id_siswa', $ids)->get(['id', 'name', 'role', 'id_siswa'])->groupBy('id_siswa');
            $ortuId = $keluarga->pluck('id_ortu')->filter()->unique();
            $waliId = $keluarga->pluck('id_wali')->filter()->unique();
            $akunOrtu = User::where('aktif', true)->where('role', 'ortu')
                ->where(fn($q) => $q->whereIn('id_ortu', $ortuId)->orWhereIn('id_wali', $waliId))->get(['id', 'name', 'role', 'id_ortu', 'id_wali']);
            $hasilSiswa = $siswa->map(function ($s) use ($keluarga, $akunSiswa, $akunOrtu, $dibaca) {
                $k = $keluarga[$s['id_siswa']] ?? null;
                $akun = collect($akunSiswa[$s['id_siswa']] ?? [])->merge($akunOrtu->filter(fn($o) => $k && (($o->id_ortu && $o->id_ortu === $k->id_ortu) || ($o->id_wali && $o->id_wali === $k->id_wali))));
                $baca = $akun->filter(fn($a) => isset($dibaca[$a->id]))->map(fn($a) => ['nama' => $a->name, 'role' => $a->role, 'pada' => $dibaca[$a->id]->dibaca_pada])
                    ->sortBy('pada')->values();
                return [
                    'id_siswa' => $s['id_siswa'], 'nama_siswa' => $s['nama_siswa'], 'nama_kelas' => $s['nama_kelas'], 'akun' => $akun->count(),
                    'dibaca_pada' => $baca->isNotEmpty() ? \Illuminate\Support\Carbon::parse($baca[0]['pada'])->toIso8601String() : null,
                    'dibaca_oleh' => $baca->map(fn($b) => $b['nama'] . ' (' . ($b['role'] === 'ortu' ? 'orang tua' : 'siswa') . ')')->unique()->implode(', ') ?: null,
                ];
            });
        }

        return [
            'staf' => $staf->values(), 'siswa' => $hasilSiswa->values(),
            'ringkas' => [
                'staf' => $staf->count(), 'staf_dibaca' => $staf->whereNotNull('dibaca_pada')->count(),
                'siswa' => $hasilSiswa->count(), 'siswa_dibaca' => $hasilSiswa->whereNotNull('dibaca_pada')->count(),
                'siswa_tanpa_akun' => $hasilSiswa->where('akun', 0)->count(),
            ],
        ];
    }

    // ===================== KONFIRMASI (Tahap B) =====================

    /** Siswa penerima pengumuman ini (id_siswa => ['id_siswa','nama_siswa','nama_kelas']). */
    public static function siswaPenerima(Pengumuman $p): Collection
    {
        $periode = $p->id_periode ?: RiwayatRombel::periodeAktif();
        if (!$periode || $p->sasaran === 'STAF') return collect();
        $semua = EkskulService::siswaPeriode($periode);
        $t = $p->target ?? [];
        return match ($p->sasaran) {
            'SEMUA', 'PORTAL' => $semua,
            'TINGKAT' => $semua->filter(fn($s) => in_array($s['tingkat'], array_map('intval', $t), true)),
            'KELAS' => $semua->filter(fn($s) => in_array($s['id_kelas'], array_map('strval', $t), true)),
            'EKSKUL' => $semua->only(collect($t)->flatMap(fn($id) => self::anggotaEkskul((int) $id, $periode))->unique()->all()),
            default => collect(),
        };
    }

    /** Akun (siswa atau orang tua/wali) yang boleh menjawab konfirmasi untuk satu siswa. */
    public static function akunPenjawab(string $idSiswa, ?User $u = null): Collection
    {
        $s = Student::whereKey($idSiswa)->first(['id_siswa', 'id_ortu', 'id_wali']);
        if (!$s) return collect();
        $akun = User::where('aktif', true)
            ->where(fn($q) => $q->where(fn($w) => $w->where('role', 'siswa')->where('id_siswa', $idSiswa))
                ->orWhere(fn($w) => $w->where('role', 'ortu')->where(fn($x) => $x->where('id_ortu', $s->id_ortu)->orWhere('id_wali', $s->id_wali))))
            ->get(['id', 'name', 'role']);
        return $u ? $akun->where('id', $u->id)->values() : $akun;
    }

    /**
     * Pengumuman yang perlu dikonfirmasi akun portal ini: yang meminta konfirmasi, menerimanya, dan siswa anaknya
     * tercakup. Dikembalikan sebagai [id_pengumuman => ['id_siswa','nama_siswa', ...]] per siswa yang belum dijawab.
     */
    public static function perluKonfirmasi(User $u): Collection
    {
        if (!$u->isPortal()) return collect();
        $daftar = self::untukAkun($u)->filter(fn($p) => $p->mintaKonfirmasi());
        if ($daftar->isEmpty()) return collect();
        $jawab = DB::table('pengumuman_konfirmasi')->whereIn('id_pengumuman', $daftar->pluck('id'))
            ->whereIn('id_siswa', $u->siswaTerjangkau())->pluck('jawaban', 'id_siswa');
        return $daftar->mapWithKeys(function ($p) use ($u, $jawab) {
            $anak = self::siswaPenerima($p)->filter(fn($s) => in_array($s['id_siswa'], $u->siswaTerjangkau(), true))
                ->reject(fn($s) => $jawab->has($s['id_siswa']));
            return $anak->isEmpty() ? [] : [$p->id => ['pengumuman' => $p, 'siswa' => $anak->values()]];
        });
    }

    /** Jawaban konfirmasi sebuah pengumuman: [id_siswa => PengumumanKonfirmasi]. */
    public static function jawaban(Pengumuman $p): Collection
    {
        return PengumumanKonfirmasi::where('id_pengumuman', $p->id)->get()->keyBy('id_siswa');
    }

    /**
     * Jawaban akun portal ini untuk beberapa pengumuman sekaligus:
     * [id_pengumuman => [id_siswa => PengumumanKonfirmasi]] (hanya untuk siswa yang terjangkau akun ini).
     */
    public static function jawabanSaya(User $u, Collection $ids): Collection
    {
        if (!$u->isPortal() || $ids->isEmpty()) return collect();
        return PengumumanKonfirmasi::whereIn('id_pengumuman', $ids)->whereIn('id_siswa', $u->siswaTerjangkau())
            ->get()->groupBy('id_pengumuman')->map(fn($g) => $g->keyBy('id_siswa'));
    }

    /**
     * Rekap konfirmasi: per siswa penerima, jawaban (atau belum), waktu, alasan, dan siapa yang menjawab.
     * Menyertakan ringkasan jumlah setuju/tidak/belum dan siswa tanpa akun.
     */
    public static function rekapKonfirmasi(Pengumuman $p): array
    {
        $siswa = self::siswaPenerima($p)->sortBy([['nama_kelas', 'asc'], ['nama_siswa', 'asc']])->values();
        $jawab = self::jawaban($p);
        $ids = $siswa->pluck('id_siswa');
        $akunPerSiswa = [];
        if ($ids->isNotEmpty()) {
            $keluarga = Student::whereIn('id_siswa', $ids)->get(['id_siswa', 'id_ortu', 'id_wali'])->keyBy('id_siswa');
            $akunSiswa = User::where('aktif', true)->where('role', 'siswa')->whereIn('id_siswa', $ids)->get(['id', 'id_siswa'])->groupBy('id_siswa');
            $akunOrtu = User::where('aktif', true)->where('role', 'ortu')
                ->where(fn($q) => $q->whereIn('id_ortu', $keluarga->pluck('id_ortu')->filter()->unique())->orWhereIn('id_wali', $keluarga->pluck('id_wali')->filter()->unique()))
                ->get(['id', 'id_ortu', 'id_wali']);
            foreach ($ids as $id) {
                $k = $keluarga[$id] ?? null;
                $akunPerSiswa[$id] = collect($akunSiswa[$id] ?? [])->count()
                    + $akunOrtu->filter(fn($o) => $k && (($o->id_ortu && $o->id_ortu === $k->id_ortu) || ($o->id_wali && $o->id_wali === $k->id_wali)))->count();
            }
        }
        $baris = $siswa->map(function ($s) use ($jawab, $akunPerSiswa, $p) {
            $j = $jawab[$s['id_siswa']] ?? null;
            return [
                'id_siswa' => $s['id_siswa'], 'nama_siswa' => $s['nama_siswa'], 'nama_kelas' => $s['nama_kelas'],
                'akun' => $akunPerSiswa[$s['id_siswa']] ?? 0,
                'jawaban' => $j?->jawaban, 'jawaban_label' => $j ? (Pengumuman::JAWABAN[$j->jawaban] ?? $j->jawaban) : null,
                'alasan' => $j?->alasan, 'nama_penjawab' => $j?->nama_penjawab,
                'dijawab_pada' => $j?->dijawab_pada?->toIso8601String(),
                'terlambat' => (bool) ($j && $p->tenggat_konfirmasi && $j->dijawab_pada && $j->dijawab_pada->gt($p->tenggat_konfirmasi)),
            ];
        });
        $jawabJam = $baris->whereNotNull('dijawab_pada');
        return [
            'pertanyaan' => $p->pertanyaan_konfirmasi,
            'tenggat_lokal' => self::waktuLokal($p->tenggat_konfirmasi),
            'tutup' => $p->konfirmasiTutup(),
            'siswa' => $baris->values(),
            'ringkas' => [
                'siswa' => $baris->count(),
                'setuju' => $baris->where('jawaban', 'SETUJU')->count(),
                'tidak' => $baris->where('jawaban', 'TIDAK')->count(),
                'belum' => $baris->whereNull('jawaban')->count(),
                'terlambat' => $baris->where('terlambat', true)->count(),
                'tanpa_akun' => $baris->where('akun', 0)->count(),
                'pertama' => $jawabJam->min('dijawab_pada'), 'terakhir' => $jawabJam->max('dijawab_pada'),
            ],
        ];
    }

    /** Ringkasan singkat untuk daftar: x dari y siswa sudah menjawab. */
    public static function ringkasKonfirmasi(Pengumuman $p): ?array
    {
        if (!$p->mintaKonfirmasi()) return null;
        $total = self::siswaPenerima($p)->count();
        $jawab = self::jawaban($p);
        return [
            'pertanyaan' => $p->pertanyaan_konfirmasi,
            'tenggat_lokal' => self::waktuLokal($p->tenggat_konfirmasi),
            'tutup' => $p->konfirmasiTutup(),
            'total' => $total, 'dijawab' => $jawab->count(),
            'setuju' => $jawab->where('jawaban', 'SETUJU')->count(), 'tidak' => $jawab->where('jawaban', 'TIDAK')->count(),
            'belum' => max($total - $jawab->count(), 0),
        ];
    }
}

