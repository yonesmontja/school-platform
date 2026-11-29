<?php

namespace App\Services;

use App\Models\TransNilai;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Mapel gabungan (mis. PJOK): mapel yang materinya diambil dari materi mapel lain, sesuai lembar verifikasi yang dicentang
 * kepala sekolah/admin (tabel mapel_sumber_materi).
 *
 * Setiap materi yang dicentang mendapat SALINAN sebagai materi mapel gabungan (master_materi.id_materi_sumber), lengkap
 * dengan indikatornya (master_indikator.id_indikator_sumber), dan setiap nilai materi asal (kecuali diagnostik) disalin
 * menjadi nilai mapel gabungan (trans_nilai.id_nilai_sumber) atas nama guru pengampunya, beserta rencana tindak lanjut
 * dan nilai remedialnya (trans_rencana_remedial.id_rencana_sumber). Mapel gabungan lalu dihitung persis seperti
 * mapel lain (Input Nilai, rapor, buku induk, kenaikan, peringatan dini). Nilai asal TIDAK dipindahkan: tetap dihitung di
 * mapel asalnya.
 *
 * Salinan nilai mengikuti nilai asalnya (ikut_sumber = true) sampai guru mapel gabungan mengubahnya lewat Input Nilai;
 * sejak itu nilai tersebut milik mapel gabungan. Penyelarasan berjalan saat lembar verifikasi disimpan, setelah nilai
 * materi asal berubah (lihat tandai()), dan setiap malam lewat perintah mapel-gabungan:selaraskan.
 */
class MapelGabungan
{
    private const KOLOM_NILAI = ['tanggal', 'id_siswa', 'id_periode', 'id_jenis', 'id_kelas', 'nilai', 'poin_S', 'poin_T', 'poin_N', 'poin_K', 'poin_M', 'metode_stnkm', 'tipe_nilai'];

    /** @var array<string, true> materi asal yang nilainya berubah selama permintaan ini */
    private static array $antrean = [];

    /** Sidik isi lembar verifikasi (untuk tanda "data berubah" di rapor terbit); null bila belum ada mapel gabungan. */
    public static function sidik(): ?string
    {
        $baris = DB::table('mapel_sumber_materi')->orderBy('id_mapel')->orderBy('id_materi')->get(['id_mapel', 'id_materi']);
        return $baris->isEmpty() ? null : hash('sha256', $baris->map(fn($r) => "{$r->id_mapel}|{$r->id_materi}")->implode(','));
    }

    /**
     * Dipanggil saat nilai disimpan/dihapus. Nilai materi asal yang dicentang di lembar verifikasi dicatat, lalu salinannya
     * diselaraskan sekali setelah respons selesai (bukan per baris).
     */
    public static function tandai(TransNilai $n): void
    {
        if ($n->id_nilai_sumber) return; // salinan sendiri tidak memicu penyelarasan
        $materi = array_filter(array_unique([$n->id_materi, $n->getOriginal('id_materi')]));
        $dicentang = DB::table('mapel_sumber_materi')->whereIn('id_materi', $materi)->pluck('id_materi')->unique();
        if ($dicentang->isEmpty()) return;
        if (!self::$antrean) app()->terminating(fn() => self::jalankanAntrean());
        foreach ($dicentang as $m) self::$antrean[$m] = true;
    }

    public static function jalankanAntrean(): void
    {
        $materi = array_keys(self::$antrean);
        self::$antrean = [];
        if ($materi) self::selaraskan(null, $materi);
    }

    /**
     * Selaraskan salinan materi, indikator, dan nilai mapel gabungan dengan materi asalnya.
     * $idMapel = satu mapel gabungan (null = semua); $idMateri = hanya materi asal tertentu.
     * @return array{materi:int, indikator:int, nilai_baru:int, nilai_diperbarui:int, nilai_dihapus:int}
     */
    public static function selaraskan(?string $idMapel = null, ?array $idMateri = null): array
    {
        $stat = ['materi' => 0, 'indikator' => 0, 'nilai_baru' => 0, 'nilai_diperbarui' => 0, 'nilai_dihapus' => 0];
        $pasangan = DB::table('mapel_sumber_materi')
            ->when($idMapel, fn($q) => $q->where('id_mapel', $idMapel))
            ->when($idMateri !== null, fn($q) => $q->whereIn('id_materi', $idMateri))
            ->orderBy('id')->get(['id_mapel', 'id_materi']);
        $guru = DB::table('subjects')->whereIn('id_mapel', $pasangan->pluck('id_mapel')->unique())->pluck('id_guru', 'id_mapel');
        foreach ($pasangan as $p) {
            DB::transaction(function () use ($p, $guru, &$stat) {
                self::selaraskanSatu($p->id_mapel, $p->id_materi, $guru[$p->id_mapel] ?? null, $stat);
            });
        }
        return $stat;
    }

    /** Salinan materi $idMateri di mapel gabungan $idMapel (null bila belum dibuat). */
    public static function salinanMateri(string $idMapel, string $idMateri): ?object
    {
        return DB::table('master_materi')->where('id_mapel', $idMapel)->where('id_materi_sumber', $idMateri)->first();
    }

    private static function selaraskanSatu(string $idMapel, string $idMateri, ?string $idGuru, array &$stat): void
    {
        $asal = DB::table('master_materi')->where('id_materi', $idMateri)->first();
        if (!$asal || $asal->id_mapel === $idMapel) return;
        $kini = now();

        // 1. Salinan materi (dibuat sekali; sesudahnya boleh diubah di Master Materi tanpa ditimpa)
        $salinan = self::salinanMateri($idMapel, $idMateri);
        if (!$salinan) {
            $idSalinan = 'MAT-' . Str::random(8);
            DB::table('master_materi')->insert([
                'id_materi' => $idSalinan, 'id_mapel' => $idMapel, 'id_materi_sumber' => $idMateri,
                'id_kelas' => $asal->id_kelas, 'id_periode' => $asal->id_periode, 'id_kategori' => $asal->id_kategori,
                'nama_materi' => $asal->nama_materi, 'deskripsi_kompetensi' => $asal->deskripsi_kompetensi,
                'mat_S' => $asal->mat_S, 'mat_T' => $asal->mat_T, 'mat_N' => $asal->mat_N, 'mat_K' => $asal->mat_K, 'mat_M' => $asal->mat_M,
                'created_at' => $kini, 'updated_at' => $kini,
            ]);
            $stat['materi']++;
        } else {
            $idSalinan = $salinan->id_materi;
        }

        // 2. Salinan indikator (indikator asal yang baru ikut disalin)
        $indAda = DB::table('master_indikator')->where('id_materi', $idSalinan)->whereNotNull('id_indikator_sumber')->pluck('id_indikator', 'id_indikator_sumber');
        $petaInd = $indAda->all();
        foreach (DB::table('master_indikator')->where('id_materi', $idMateri)->orderBy('urutan')->get() as $i) {
            if (isset($petaInd[$i->id_indikator])) {
                // Deskripsi salinan selalu mengikuti indikator asal
                DB::table('master_indikator')->where('id_indikator', $petaInd[$i->id_indikator])->where('deskripsi', '!=', $i->deskripsi)
                    ->update(['deskripsi' => $i->deskripsi, 'deskripsi_diubah_pada' => $kini, 'updated_at' => $kini]);
                continue;
            }
            $baru = 'IND-' . Str::upper(Str::random(8));
            DB::table('master_indikator')->insert([
                'id_indikator' => $baru, 'id_materi' => $idSalinan, 'id_indikator_sumber' => $i->id_indikator,
                'deskripsi' => $i->deskripsi, 'urutan' => $i->urutan, 'aktif' => $i->aktif, 'created_at' => $kini, 'updated_at' => $kini,
            ]);
            $petaInd[$i->id_indikator] = $baru;
            $stat['indikator']++;
        }

        // 3. Nilai: salin seluruh nilai materi asal (kecuali diagnostik) beserta rantai remedialnya (nilai asli -> rencana
        //    tindak lanjut -> nilai remedial), sehingga nilai efektif mapel gabungan sama persis dengan nilai efektif asalnya
        $sumber = TransNilai::bukanDiagnostik()->where('id_materi', $idMateri)->where('id_mapel', '!=', $idMapel)->toBase()
            ->orderBy('tanggal')->get(['id_nilai', 'id_rencana', ...self::KOLOM_NILAI])->keyBy('id_nilai');
        $kolomInd = ['id_nilai', 'id_indikator', 'nilai', 'poin_S', 'poin_T', 'poin_N', 'poin_K', 'poin_M'];
        $indSumber = DB::table('trans_nilai_indikator')->whereIn('id_nilai', $sumber->keys())->get($kolomInd)->groupBy('id_nilai');
        $ada = DB::table('trans_nilai')->where('id_mapel', $idMapel)->where('id_materi', $idSalinan)->whereNotNull('id_nilai_sumber')
            ->get(['id_nilai', 'id_nilai_sumber', 'id_rencana', 'ikut_sumber', ...self::KOLOM_NILAI])->keyBy('id_nilai_sumber');
        $indAdaNilai = DB::table('trans_nilai_indikator')->whereIn('id_nilai', $ada->pluck('id_nilai'))->get($kolomInd)->groupBy('id_nilai');

        // Nilai per indikator beserta poin STNKM-nya (poin per IKTP ikut disalin agar rata-rata STNKM materi tetap sama)
        $isiInd = fn($r) => ['nilai' => round((float) $r->nilai, 2)]
            + collect(['S', 'T', 'N', 'K', 'M'])->mapWithKeys(fn($d) => ["poin_{$d}" => $r->{"poin_{$d}"} === null ? null : round((float) $r->{"poin_{$d}"}, 2)])->all();
        $petakanInd = fn($baris) => collect($baris)->filter(fn($r) => isset($petaInd[$r->id_indikator]))
            ->mapWithKeys(fn($r) => [$petaInd[$r->id_indikator] => $isiInd($r)])->sortKeys()->all();
        $tulisInd = function (string $idNilai, array $nilaiInd) use ($kini) {
            DB::table('trans_nilai_indikator')->where('id_nilai', $idNilai)->delete();
            foreach ($nilaiInd as $idInd => $v) {
                DB::table('trans_nilai_indikator')->insert(['id_nilai' => $idNilai, 'id_indikator' => $idInd, ...$v, 'created_at' => $kini, 'updated_at' => $kini]);
            }
        };
        $sama = function ($a, $b, array $kolom): bool {
            foreach ($kolom as $k) {
                $x = $a->$k ?? null; $y = $b->$k ?? null;
                if (is_numeric($x) && is_numeric($y) ? abs((float) $x - (float) $y) > 0.004 : substr((string) $x, 0, 10) !== substr((string) $y, 0, 10)) return false;
            }
            return true;
        };

        $dipakai = []; // id_nilai salinan yang masih punya nilai asal
        // Tulis satu salinan nilai; mengembalikan [id salinan, masih mengikuti asal?]
        $tulis = function (object $s, ?string $idRencana) use ($ada, $indSumber, $indAdaNilai, $isiInd, $petakanInd, $tulisInd, $sama, $idMapel, $idSalinan, $idGuru, $kini, &$stat, &$dipakai) {
            $data = collect(self::KOLOM_NILAI)->mapWithKeys(fn($k) => [$k => $s->$k])->all();
            $data['tanggal'] = substr((string) $s->tanggal, 0, 10);
            $data['id_rencana'] = $idRencana;
            $nilaiInd = $petakanInd($indSumber->get($s->id_nilai, []));
            $e = $ada->get($s->id_nilai);
            if ($e) {
                $dipakai[$e->id_nilai] = true;
                if (!$e->ikut_sumber) return [$e->id_nilai, false]; // sudah diubah guru mapel gabungan
                $indLama = collect($indAdaNilai->get($e->id_nilai, []))->mapWithKeys(fn($r) => [$r->id_indikator => $isiInd($r)])->sortKeys()->all();
                if (!$sama($e, (object) $data, [...self::KOLOM_NILAI, 'id_rencana']) || $indLama != $nilaiInd) {
                    DB::table('trans_nilai')->where('id_nilai', $e->id_nilai)->update($data + ['updated_at' => $kini]);
                    $tulisInd($e->id_nilai, $nilaiInd);
                    $stat['nilai_diperbarui']++;
                }
                return [$e->id_nilai, true];
            }
            $idBaru = 'NIL-' . Str::uuid();
            DB::table('trans_nilai')->insert($data + [
                'id_nilai' => $idBaru, 'id_mapel' => $idMapel, 'id_materi' => $idSalinan, 'id_guru' => $idGuru, 'diisi_oleh' => null,
                'id_nilai_sumber' => $s->id_nilai, 'ikut_sumber' => true, 'created_at' => $kini, 'updated_at' => $kini,
            ]);
            if ($nilaiInd) $tulisInd($idBaru, $nilaiInd);
            $stat['nilai_baru']++;
            $dipakai[$idBaru] = true;
            return [$idBaru, true];
        };

        // 3a. Nilai reguler
        $petaNilai = [];
        foreach ($sumber->where('tipe_nilai', '!=', 'REMEDIAL') as $s) {
            $petaNilai[$s->id_nilai] = $tulis($s, null);
        }

        // 3b. Rencana tindak lanjut nilai reguler yang salinannya masih mengikuti asal (tanpa sesi jadwal & bukti guru asal)
        $rencanaSumber = DB::table('trans_rencana_remedial')->whereIn('id_nilai_asal', array_keys($petaNilai))->get()->keyBy('id_rencana');
        $rencanaAda = DB::table('trans_rencana_remedial')->where('id_mapel', $idMapel)->whereNotNull('id_rencana_sumber')
            ->whereIn('id_nilai_asal', collect($petaNilai)->pluck(0))->get()->keyBy('id_rencana_sumber');
        $petaRencana = [];
        foreach ($rencanaSumber as $r) {
            [$idAsal, $ikut] = $petaNilai[$r->id_nilai_asal];
            $e = $rencanaAda->get($r->id_rencana);
            if (!$ikut) {
                if ($e) $petaRencana[$r->id_rencana] = $e->id_rencana;
                continue;
            }
            $data = ['id_nilai_asal' => $idAsal, 'id_siswa' => $r->id_siswa, 'opsi_tindakan' => $r->opsi_tindakan, 'catatan' => $r->catatan,
                'tanggal_rencana' => substr((string) $r->tanggal_rencana, 0, 10), 'status' => $r->status,
                'tanggal_selesai' => $r->tanggal_selesai ? substr((string) $r->tanggal_selesai, 0, 10) : null];
            if ($e) {
                if (!$sama($e, (object) $data, array_keys($data))) {
                    DB::table('trans_rencana_remedial')->where('id_rencana', $e->id_rencana)->update($data + ['updated_at' => $kini]);
                }
                $petaRencana[$r->id_rencana] = $e->id_rencana;
            } else {
                $id = 'RMD-' . Str::uuid();
                DB::table('trans_rencana_remedial')->insert($data + ['id_rencana' => $id, 'id_mapel' => $idMapel, 'id_rencana_sumber' => $r->id_rencana,
                    'created_at' => $kini, 'updated_at' => $kini]);
                $petaRencana[$r->id_rencana] = $id;
            }
        }
        // Rencana salinan yang rencana asalnya sudah tidak ada
        DB::table('trans_rencana_remedial')->where('id_mapel', $idMapel)->whereNotNull('id_rencana_sumber')
            ->whereIn('id_nilai_asal', collect($petaNilai)->filter(fn($x) => $x[1])->pluck(0))
            ->whereNotIn('id_rencana_sumber', $rencanaSumber->keys())->delete();

        // 3c. Nilai remedial (tertaut ke salinan rencananya)
        foreach ($sumber->where('tipe_nilai', 'REMEDIAL') as $s) {
            $idR = $s->id_rencana ? ($petaRencana[$s->id_rencana] ?? null) : null;
            if ($s->id_rencana && !$idR) continue; // rantai remedialnya tidak ikut disalin
            $tulis($s, $idR);
        }

        // 4. Salinan yang nilai asalnya sudah tidak ada: dihapus, kecuali sudah dipakai guru mapel gabungan
        foreach ($ada as $e) {
            if (isset($dipakai[$e->id_nilai]) || !$e->ikut_sumber) continue;
            $rencanaSendiri = DB::table('trans_rencana_remedial')->where('id_nilai_asal', $e->id_nilai)->whereNull('id_rencana_sumber')->exists();
            if ($rencanaSendiri) {
                DB::table('trans_nilai')->where('id_nilai', $e->id_nilai)->update(['ikut_sumber' => false, 'updated_at' => $kini]);
                continue;
            }
            DB::table('trans_nilai')->where('id_nilai', $e->id_nilai)->delete();
            $stat['nilai_dihapus']++;
        }
    }

    /**
     * Data milik mapel gabungan pada salinan materi $idMateri: nilai yang dibuat/diubah gurunya sendiri atau rencana tindak
     * lanjut yang dibuat gurunya sendiri. Bila ada, centang materi itu tidak boleh dilepas.
     */
    public static function dataSendiri(string $idMapel, string $idMateri): int
    {
        $salinan = self::salinanMateri($idMapel, $idMateri);
        if (!$salinan) return 0;
        $nilai = DB::table('trans_nilai')->where('id_mapel', $idMapel)->where('id_materi', $salinan->id_materi);
        $sendiri = (clone $nilai)->where(fn($q) => $q->whereNull('id_nilai_sumber')->orWhere('ikut_sumber', false))->count();
        $rencana = DB::table('trans_rencana_remedial')->whereIn('id_nilai_asal', (clone $nilai)->pluck('id_nilai'))->whereNull('id_rencana_sumber')->count();
        return $sendiri + $rencana;
    }

    /** Lepas centang: hapus salinan materi beserta indikator dan nilai salinannya (pemanggil sudah memeriksa dataSendiri). */
    public static function lepas(string $idMapel, string $idMateri): int
    {
        $salinan = self::salinanMateri($idMapel, $idMateri);
        if (!$salinan) return 0;
        $ids = DB::table('trans_nilai')->where('id_materi', $salinan->id_materi)->pluck('id_nilai');
        DB::table('trans_nilai_indikator')->whereIn('id_nilai', $ids)->delete();
        DB::table('trans_nilai')->whereIn('id_nilai', $ids)->delete();
        DB::table('master_indikator')->where('id_materi', $salinan->id_materi)->delete();
        DB::table('master_materi')->where('id_materi', $salinan->id_materi)->delete();
        return $ids->count();
    }
}
