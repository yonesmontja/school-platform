<?php

namespace App\Services;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Mapel gabungan (mis. PJOK): mapel tanpa materi sendiri yang nilainya diambil dari materi mapel lain, sesuai lembar
 * verifikasi yang dicentang kepala sekolah/admin (tabel mapel_sumber_materi).
 *
 * Nilai materi sumber TIDAK dipindahkan: tetap dihitung di mapel asalnya. Untuk perhitungan rapor, setiap baris nilai
 * materi sumber diberi salinan dengan id_mapel = mapel gabungan, sehingga mapel gabungan dihitung persis seperti mapel
 * lain (mode kalkulasi, KKM, deskripsi capaian dari indikator).
 */
class MapelGabungan
{
    /** @return array<string, string[]> id_materi => id_mapel gabungan */
    public static function peta(): array
    {
        return DB::table('mapel_sumber_materi')->get(['id_mapel', 'id_materi'])
            ->groupBy('id_materi')->map(fn($g) => $g->pluck('id_mapel')->all())->all();
    }

    /**
     * Tambahkan salinan baris nilai untuk mapel gabungan. Setiap baris wajib punya id_materi & id_mapel
     * (model Eloquent atau stdClass). Salinan diberi sumber_mapel = mapel asalnya.
     * $sesuaikan (opsional) dipanggil untuk setiap salinan, mis. memasang relasi mapel yang baru.
     */
    public static function tambahkan(Collection $baris, ?\Closure $sesuaikan = null): Collection
    {
        $peta = self::peta();
        if (!$peta) return $baris;
        $salinan = [];
        foreach ($baris as $b) {
            foreach ($peta[$b->id_materi ?? ''] ?? [] as $idMapel) {
                if ($idMapel === $b->id_mapel) continue;
                $c = clone $b;
                $c->sumber_mapel = $b->id_mapel;
                $c->id_mapel = $idMapel;
                if ($sesuaikan) $sesuaikan($c);
                $salinan[] = $c;
            }
        }
        return $salinan ? $baris->concat($salinan)->values() : $baris;
    }

    /** Sidik isi lembar verifikasi (untuk tanda "data berubah" di rapor terbit); null bila belum ada mapel gabungan. */
    public static function sidik(): ?string
    {
        $baris = DB::table('mapel_sumber_materi')->orderBy('id_mapel')->orderBy('id_materi')->get(['id_mapel', 'id_materi']);
        return $baris->isEmpty() ? null : hash('sha256', $baris->map(fn($r) => "{$r->id_mapel}|{$r->id_materi}")->implode(','));
    }
}
