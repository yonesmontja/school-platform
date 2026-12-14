<?php

namespace App\Services;

use App\Models\SuratKeluar;
use App\Models\User;
use App\Support\Surat;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Menerbitkan surat keluar: nomor urut tahun berjalan, kode verifikasi publik, dan tanda tangan. Kepala sekolah yang
 * menerbitkan sekaligus menandatangani secara digital (dengan PIN bila sudah dibuat); akun lain menerbitkan untuk
 * ditandatangani basah. Dipakai Surat & Arsip dan Mutasi Siswa.
 */
class SuratTerbitService
{
    public static function terbitkan(SuratKeluar $s, User $user, ?string $pin): SuratKeluar
    {
        if (!in_array($s->status, ['DRAF', 'DIAJUKAN'], true)) {
            throw ValidationException::withMessages(['status' => 'Surat ini sudah terbit atau dibatalkan.']);
        }
        $tandatangan = $user->isKepsek();
        // Kepala sekolah yang sudah membuat PIN menandatangani dengan PIN (tanda tangan elektronik + stempel)
        $profilTtd = $tandatangan && TteService::siap($user) ? TteService::verifikasiPin($user, $pin) : null;
        $atur = Surat::pengaturan();
        $tahun = (int) substr($s->tanggal->toDateString(), 0, 4);

        for ($coba = 0; ; $coba++) {
            try {
                DB::transaction(function () use ($s, $user, $tandatangan, $atur, $tahun, $profilTtd) {
                    $urut = (int) SuratKeluar::where('tahun', $tahun)->max('urut') + 1;
                    $s->update([
                        'urut' => $urut, 'tahun' => $tahun, 'nomor' => Surat::susunNomor($urut, $s->kode_klasifikasi, $s->tanggal->toDateString(), $atur),
                        'kode_verifikasi' => strtoupper(Str::random(10)), 'status' => 'TERBIT',
                        'diterbitkan_oleh' => $user->id, 'diterbitkan_at' => now(),
                        'ditandatangani_oleh' => $tandatangan ? $user->id : null, 'ditandatangani_at' => $tandatangan ? now() : null,
                    ]);
                    if ($profilTtd) $s->update(['id_tte' => self::catatTte($user, $profilTtd, $s)->id]);
                });
                break;
            } catch (QueryException $e) {
                if ($coba >= 4) throw $e;
                $s->refresh();
            }
        }
        return $s->fresh();
    }

    /** Kepala sekolah menandatangani surat yang sudah terbit tanpa tanda tangan digital. */
    public static function tandatangani(SuratKeluar $s, User $user, ?string $pin): SuratKeluar
    {
        $profilTtd = TteService::siap($user) ? TteService::verifikasiPin($user, $pin) : null;
        DB::transaction(function () use ($s, $user, $profilTtd) {
            $s->update(['ditandatangani_oleh' => $user->id, 'ditandatangani_at' => now()]);
            if ($profilTtd) $s->update(['id_tte' => self::catatTte($user, $profilTtd, $s)->id]);
        });
        return $s->fresh();
    }

    /** Tanda tangan elektronik surat: sidik dari nomor, tanggal, perihal, tujuan, dan isi surat. */
    private static function catatTte(User $user, $profil, SuratKeluar $s)
    {
        return TteService::catat($user, $profil, 'SURAT', (string) $s->id, "Surat {$s->nomor}: " . Str::limit($s->perihal, 150),
            hash('sha256', implode('|', [$s->nomor, $s->tanggal->toDateString(), $s->perihal, $s->tujuan, $s->isi])),
            ['meta' => ['nomor' => $s->nomor, 'kode_surat' => $s->kode_verifikasi]]);
    }

    /** Batalkan surat terbit: nomor tetap tercatat, tanda tangan elektronik dicabut. */
    public static function batalkan(SuratKeluar $s, string $alasan): void
    {
        $s->update(['status' => 'BATAL', 'alasan_batal' => $alasan]);
        TteService::cabutBanyak([$s->id_tte], 'Surat dibatalkan: ' . $alasan);
    }
}
