<?php

namespace App\Services;

use App\Models\SchoolSetting;
use App\Models\SpmbGelombang;
use App\Models\SpmbPendaftar;
use App\Models\SuratKeluar;
use App\Models\User;
use App\Support\Keuangan;
use App\Support\Mutasi;
use App\Support\Spmb;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Mutasi siswa Tahap B (roadmap baris 41) — mutasi masuk lewat SPMB jalur Pindahan, mengikuti alur Dapodik:
 * orang tua mengisi formulir SPMB pindahan + mengunggah surat permohonan dan surat keterangan pindah dari sekolah asal
 * (+ rekomendasi dinas bila antar kabupaten/kota) → operator memverifikasi → kepala sekolah menyetujui sehingga
 * Surat Persetujuan Mutasi Siswa (menerima) terbit lewat Surat & Arsip → sekolah asal mengeluarkan siswa di Dapodik →
 * operator menarik data siswa ("Tarik Data PD Mutasi", butuh NISN) lalu menyelesaikan → siswa dibuat dan masuk rombel.
 */
class MutasiMasukService
{
    private static function tolak(string $kolom, string $pesan): never
    {
        throw ValidationException::withMessages([$kolom => $pesan]);
    }

    /** Isian tambahan jalur pindahan (semua opsional di aturan; wajibnya diperiksa cekIsian sesuai jalur). */
    public static function aturan(): array
    {
        return [
            'kelas_asal' => 'nullable|string|max:30',
            'npsn_asal' => 'nullable|string|max:20',
            'kecamatan_asal' => 'nullable|string|max:100',
            'kabupaten_asal' => 'nullable|string|max:100',
            'provinsi_asal' => 'nullable|string|max:100',
            'antar_kabupaten' => 'nullable|boolean',
            'alasan_pindah' => 'nullable|string|max:500',
            'nomor_surat_pindah' => 'nullable|string|max:100',
            'tgl_surat_pindah' => 'nullable|date|before_or_equal:today',
            'nomor_rekomendasi' => 'nullable|string|max:100',
            'tgl_rekomendasi' => 'nullable|date|before_or_equal:today',
        ];
    }

    public const KOLOM = ['kelas_asal', 'npsn_asal', 'kecamatan_asal', 'kabupaten_asal', 'provinsi_asal', 'antar_kabupaten', 'alasan_pindah',
        'nomor_surat_pindah', 'tgl_surat_pindah', 'nomor_rekomendasi', 'tgl_rekomendasi'];

    /**
     * Jalur pindahan: NISN wajib (Dapodik menarik data dengan NISN), sekolah asal lengkap, kelas, dan alasan pindah.
     * Jalur murid baru: isian pindahan dibuang.
     */
    public static function cekIsian(array &$data, SpmbGelombang $g, ?SpmbPendaftar $lama = null): void
    {
        if ($g->jalur !== 'PINDAHAN') {
            $data = array_diff_key($data, array_flip(self::KOLOM));
            return;
        }
        $nilai = fn($k) => array_key_exists($k, $data) ? $data[$k] : $lama?->$k;
        $wajib = ['nisn' => 'Isi NISN (10 angka). Dapodik menarik data siswa pindahan dengan NISN.', 'sekolah_asal' => 'Isi nama sekolah asal.',
            'kelas_asal' => 'Isi kelas di sekolah asal.', 'kabupaten_asal' => 'Isi kabupaten/kota sekolah asal.', 'provinsi_asal' => 'Isi provinsi sekolah asal.',
            'alasan_pindah' => 'Tulis alasan pindah.'];
        $galat = collect($wajib)->filter(fn($pesan, $k) => !filled($nilai($k)));
        if ($galat->isNotEmpty()) throw ValidationException::withMessages($galat->map(fn($p) => [$p])->all());
        if (array_key_exists('antar_kabupaten', $data)) $data['antar_kabupaten'] = (bool) $data['antar_kabupaten'];
    }

    /** Sebelum diverifikasi: nomor & tanggal surat pindah (dan rekomendasi bila wajib) terisi — dasar surat persetujuan. */
    public static function cekSiapVerifikasi(SpmbPendaftar $p): void
    {
        $kurang = [];
        if (!filled($p->nomor_surat_pindah) || !$p->tgl_surat_pindah) $kurang[] = 'nomor dan tanggal surat keterangan pindah dari sekolah asal';
        if (in_array('REKOMENDASI', Spmb::wajib($p), true) && (!filled($p->nomor_rekomendasi) || !$p->tgl_rekomendasi)) $kurang[] = 'nomor dan tanggal rekomendasi Dinas Pendidikan';
        if ($kurang) self::tolak('keputusan', 'Lengkapi dulu ' . implode(' serta ', $kurang) . ' (menu ⋮ → Rapikan data).');
    }

    /** Draf Surat Persetujuan Mutasi Siswa (menerima) disiapkan dan diajukan ke kepala sekolah. */
    public static function ajukanSurat(User $u, SpmbPendaftar $p): void
    {
        $atur = Mutasi::pengaturan();
        $isian = ['tanggal' => MutasiService::hariIni(), 'kode_klasifikasi' => $atur['kode_klasifikasi'] ?: null, 'perihal' => 'Surat Persetujuan Mutasi Siswa',
            'tujuan' => 'Kepala ' . ($p->sekolah_asal ?: 'sekolah asal'), 'sifat' => 'Biasa', 'isi' => self::isiSurat($p), 'status' => 'DIAJUKAN', 'bentuk' => 'KETERANGAN'];
        $s = $p->surat;
        if ($s && in_array($s->status, ['DRAF', 'DIAJUKAN'], true)) {
            $s->update($isian);
        } else {
            $s = SuratKeluar::create($isian + ['dibuat_oleh' => $u->id]);
            $p->update(['id_surat' => $s->id]);
        }
    }

    /** Draf surat yang belum terbit dihapus agar tidak menggantung di Surat & Arsip. */
    public static function lepasDraf(SpmbPendaftar $p): void
    {
        $s = $p->surat;
        if ($s && in_array($s->status, ['DRAF', 'DIAJUKAN'], true)) {
            $p->update(['id_surat' => null]);
            $s->delete();
        }
    }

    /** Kepala sekolah menyetujui: surat terbit (PIN = tanda tangan elektronik), pendaftar diterima. Kuota gelombang tetap berlaku. */
    public static function setujui(User $u, SpmbPendaftar $p, ?string $pin): SpmbPendaftar
    {
        if (!$p->pindahan()) self::tolak('status', 'Persetujuan surat hanya untuk pendaftar jalur pindahan.');
        if ($p->status !== 'TERVERIFIKASI' || !$p->surat) self::tolak('status', 'Pendaftar ini belum diverifikasi operator.');
        $g = $p->gelombang;
        if ($g->kuota && SpmbPendaftar::where('id_gelombang', $g->id)->whereIn('status', ['DITERIMA', 'DAFTAR_ULANG', 'SELESAI'])->count() >= $g->kuota) {
            self::tolak('status', "Kuota {$g->nama} ({$g->kuota}) sudah penuh. Naikkan kuotanya bila sekolah masih dapat menerima.");
        }
        // Data bisa dirapikan sejak diverifikasi: isi surat disusun ulang tepat sebelum terbit
        $p->surat->update(['isi' => self::isiSurat($p->load('berkas')), 'tanggal' => MutasiService::hariIni(), 'tujuan' => 'Kepala ' . ($p->sekolah_asal ?: 'sekolah asal')]);
        SuratTerbitService::terbitkan($p->surat, $u, $pin);
        $p->update(['status' => 'DITERIMA', 'disetujui_oleh' => $u->id, 'disetujui_at' => now()]);
        return $p->fresh();
    }

    /** Kepala sekolah/operator menolak; surat yang sudah terbit ikut dibatalkan (nomornya tetap tercatat). */
    public static function tolakPindahan(SpmbPendaftar $p, string $alasan): void
    {
        if (!$p->pindahan()) self::tolak('status', 'Hanya untuk pendaftar jalur pindahan.');
        if (!in_array($p->status, ['DIAJUKAN', 'PERLU_PERBAIKAN', 'TERVERIFIKASI', 'DITERIMA'], true)) self::tolak('status', 'Pendaftar ini tidak bisa ditolak pada tahap ini.');
        DB::transaction(function () use ($p, $alasan) {
            self::lepasDraf($p);
            if ($p->surat?->status === 'TERBIT') SuratTerbitService::batalkan($p->surat, 'Mutasi masuk dibatalkan: ' . $alasan);
            $p->update(['status' => 'TIDAK_DITERIMA', 'catatan_verifikasi' => $alasan]);
        });
    }

    private static function tgl($t): string
    {
        return $t ? Keuangan::tanggal(is_string($t) ? $t : $t->toDateString()) : '…';
    }

    /** Isi Surat Persetujuan Mutasi Siswa (menerima), mengikuti templat dinas: dasar, identitas siswa, diterima. */
    public static function isiSurat(SpmbPendaftar $p): string
    {
        $sek = SchoolSetting::first();
        $e = fn($x) => e((string) ($x ?: '…'));
        $berkas = $p->relationLoaded('berkas') ? $p->berkas : $p->berkas()->get();
        $tglUnggah = fn($j) => ($b = $berkas->firstWhere('jenis', $j)) && $b->status !== 'DITOLAK' ? self::tgl($b->created_at->timezone(config('app.zona_sekolah'))->toDateString()) : null;
        $ortu = $p->nama_ayah ?: ($p->nama_ibu ?: $p->nama_wali);
        $wilayahAsal = collect(['Kecamatan' => $p->kecamatan_asal, 'Kabupaten/Kota' => $p->kabupaten_asal, 'Provinsi' => $p->provinsi_asal])
            ->filter()->map(fn($v, $k) => "{$k} " . e($v))->implode(', ');
        $dasar = ["Surat Permohonan Mutasi Siswa dari Sdr. {$e($ortu)}, selaku orang tua/wali siswa, tanggal " . ($tglUnggah('PERMOHONAN_PINDAH') ?? self::tgl($p->created_at?->timezone(config('app.zona_sekolah'))->toDateString())) . ';',
            'Surat Keterangan Pindah Sekolah dari ' . $e($p->sekolah_asal) . ($wilayahAsal ? ", {$wilayahAsal}" : '') . ', nomor ' . $e($p->nomor_surat_pindah) . ', tanggal ' . self::tgl($p->tgl_surat_pindah) . ';'];
        if (filled($p->nomor_rekomendasi)) {
            $dasar[] = 'Surat Rekomendasi Mutasi Siswa dari Kepala Dinas Pendidikan' . ($p->kabupaten_asal ? ' Kabupaten/Kota ' . e($p->kabupaten_asal) : '')
                . ', nomor ' . e($p->nomor_rekomendasi) . ', tanggal ' . self::tgl($p->tgl_rekomendasi) . ';';
        }
        $baris = [
            'Nama' => $p->nama_siswa, 'Kelas' => $p->kelas_asal, 'Sekolah Asal' => $p->sekolah_asal, 'Nama orang tua/wali' => $ortu,
            'Alamat orang tua/wali' => $p->alamat, 'NISN' => SchoolSetting::nisnDokumen($p->nisn), 'Sekolah Tujuan' => $sek?->nama_sekolah,
        ];
        $wilayahSekolah = $sek?->kota ? e($sek->kota) : '';
        return '<p>Berdasarkan:</p><ol>' . collect($dasar)->map(fn($d) => "<li>{$d}</li>")->implode('') . '</ol>'
            . '<p>Dengan memperhatikan hal tersebut di atas, maka dengan ini siswa:</p><table><tbody>'
            . collect($baris)->map(fn($v, $k) => '<tr><td>' . $k . '</td><td>: ' . $e($v) . '</td></tr>')->implode('') . '</tbody></table>'
            . '<p>Telah diterima untuk melanjutkan pendidikan di ' . $e($sek?->nama_sekolah) . ($wilayahSekolah ? ", {$wilayahSekolah}" : '') . '.</p>'
            . '<p>Demikian surat persetujuan mutasi siswa ini dibuat untuk dapat dipergunakan sebagaimana mestinya.</p>';
    }

    /** Ringkasan surat untuk tampilan staf & pendaftar. */
    public static function suratRingkas(SpmbPendaftar $p, bool $publik = false): ?array
    {
        $s = $p->surat;
        if (!$s || ($publik && $s->status !== 'TERBIT')) return null;
        return ['id' => $s->id, 'nomor' => $s->nomor, 'status' => $s->status, 'tanggal' => $s->tanggal?->toDateString(),
            'ditandatangani' => (bool) $s->ditandatangani_at, 'kode_verifikasi' => $s->status === 'TERBIT' ? $s->kode_verifikasi : null];
    }

    // ============================== PERLU TINDAKAN ==============================

    public static function perhatian(User $u): array
    {
        if (!$u->bolehAdministrasi('SPMB')) return [];
        $hasil = [];
        $q = fn($status) => SpmbPendaftar::where('status', $status)->whereHas('gelombang', fn($g) => $g->where('jalur', 'PINDAHAN'));
        if (MutasiService::bolehSetujui($u)) {
            $n = $q('TERVERIFIKASI')->whereNotNull('id_surat')->count();
            if ($n) $hasil[] = ['jenis' => 'mutasi-masuk-setujui', 'kunci' => [$n, $q('TERVERIFIKASI')->max('updated_at')], 'tingkat' => 'warning',
                'judul' => "{$n} siswa pindahan menunggu persetujuan", 'pesan' => 'Berkas mutasi masuk sudah diverifikasi. Setujui untuk menerbitkan Surat Persetujuan Mutasi Siswa.',
                'jumlah' => $n, 'tautan' => '/dashboard/administrasi/spmb?jalur=PINDAHAN&status=TERVERIFIKASI'];
        }
        if (!$u->isPeninjau()) {
            $n = $q('DITERIMA')->count();
            if ($n) $hasil[] = ['jenis' => 'mutasi-masuk-dapodik', 'kunci' => [$n, $q('DITERIMA')->max('updated_at')], 'tingkat' => 'warning',
                'judul' => "{$n} siswa pindahan menunggu Tarik Data Dapodik", 'pesan' => 'Setelah sekolah asal mengeluarkan siswa di Dapodik, tarik datanya (Tarik Data PD Mutasi), lalu jadikan siswa.',
                'jumlah' => $n, 'tautan' => '/dashboard/administrasi/spmb?jalur=PINDAHAN&status=DITERIMA'];
        }
        return $hasil;
    }
}
