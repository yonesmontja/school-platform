<?php

namespace App\Services;

use App\Models\MutasiBerkas;
use App\Models\MutasiSiswa;
use App\Models\SchoolSetting;
use App\Models\Student;
use App\Models\SuratKeluar;
use App\Models\User;
use App\Support\BerkasPrivat;
use App\Support\Keuangan;
use App\Support\Mutasi;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

/**
 * Mutasi siswa (roadmap baris 41) Tahap A — mutasi keluar, mengikuti alur: orang tua/TU mengakses sistem → isi
 * formulir & berkas → diproses (pemeriksaan operator, persetujuan kepala sekolah, Dapodik) → selesai.
 *
 * Surat Keterangan Mutasi resmi terbit dari Dapodik (sp.datadik); aplikasi ini mencatat langkah Dapodik dan menyimpan
 * suratnya sebagai berkas wajib sebelum status siswa berubah menjadi Mutasi. Surat Persetujuan Mutasi sekolah terbit
 * lewat Surat & Arsip (nomor otomatis, tanda tangan elektronik kepala sekolah, kode verifikasi/QR).
 */
class MutasiService
{
    private static function tolak(string $kolom, string $pesan): never
    {
        throw ValidationException::withMessages([$kolom => $pesan]);
    }

    public static function hariIni(): string
    {
        return now(config('app.zona_sekolah'))->toDateString();
    }

    /** Operator/TU yang ditunjuk (submodul MUTASI), admin, kepala sekolah. Peninjau hanya membaca. */
    public static function bolehKelola(User $u): bool
    {
        return $u->bolehAdministrasi(Mutasi::KODE) && !$u->isPeninjau();
    }

    /** Persetujuan: kepala sekolah (menandatangani digital); admin menyetujui untuk ditandatangani basah. */
    public static function bolehSetujui(User $u): bool
    {
        return $u->isKepsek() || $u->isAdmin();
    }

    public static function aktif(?Student $s): bool
    {
        return $s && in_array($s->status_siswa, [null, 'aktif'], true);
    }

    private static function nomorBaru(): string
    {
        $tahun = substr(self::hariIni(), 0, 4);
        $akhir = MutasiSiswa::where('nomor', 'like', "MUT-{$tahun}-%")->orderByDesc('nomor')->value('nomor');
        return sprintf('MUT-%s-%04d', $tahun, $akhir ? (int) substr($akhir, -4) + 1 : 1);
    }

    // ============================== PENGAJUAN ==============================

    public static function ajukan(User $u, Student $s, array $v, string $sumber): MutasiSiswa
    {
        if (!self::aktif($s)) self::tolak('id_siswa', 'Siswa ini sudah tidak aktif di sekolah.');
        if (MutasiSiswa::where('id_siswa', $s->id_siswa)->whereIn('status', Mutasi::BERJALAN)->exists()) {
            self::tolak('id_siswa', 'Masih ada pengajuan mutasi yang berjalan untuk siswa ini.');
        }
        for ($coba = 0; ; $coba++) {
            try {
                return MutasiSiswa::create(self::isian($v) + [
                    'nomor' => self::nomorBaru(), 'jenis' => 'KELUAR', 'id_siswa' => $s->id_siswa, 'id_kelas' => $s->id_kelas,
                    'id_periode' => RiwayatRombel::periodeAktif(), 'status' => 'DIAJUKAN', 'sumber' => $sumber,
                    'diajukan_oleh' => $u->id, 'diajukan_pada' => now(),
                ]);
            } catch (QueryException $e) {
                if ($coba >= 4) throw $e;
            }
        }
    }

    /** Kolom isian formulir (orang tua/TU). */
    private static function isian(array $v): array
    {
        $kolom = ['sekolah_tujuan', 'npsn_tujuan', 'kecamatan_tujuan', 'kabupaten_tujuan', 'provinsi_tujuan', 'antar_kabupaten', 'alasan', 'rencana_pindah',
            'nama_pemohon', 'hubungan_pemohon', 'alamat_pemohon', 'wa_pemohon'];
        $d = array_intersect_key($v, array_flip($kolom));
        if (array_key_exists('antar_kabupaten', $d)) $d['antar_kabupaten'] = (bool) $d['antar_kabupaten'];
        return array_map(fn($x) => is_string($x) ? (trim($x) === '' ? null : trim($x)) : $x, $d);
    }

    public static function ubah(MutasiSiswa $m, array $v): MutasiSiswa
    {
        if (!in_array($m->status, Mutasi::BOLEH_UBAH, true)) self::tolak('status', 'Pengajuan ini sudah diproses dan tidak bisa diubah.');
        $m->update(self::isian($v));
        return $m->fresh();
    }

    /** Orang tua mengirim ulang setelah memperbaiki data/berkas. */
    public static function kirimUlang(MutasiSiswa $m): void
    {
        if ($m->status !== 'PERLU_PERBAIKAN') self::tolak('status', 'Pengajuan ini tidak sedang menunggu perbaikan.');
        $m->update(['status' => 'DIAJUKAN']);
    }

    // ============================== BERKAS ==============================

    public static function unggah(User $u, MutasiSiswa $m, string $jenis, UploadedFile $file): MutasiBerkas
    {
        $operator = self::bolehKelola($u);
        $bolehStatus = $jenis === 'SK_DAPODIK' ? ['DISETUJUI'] : ($operator ? Mutasi::BERJALAN : Mutasi::BOLEH_UBAH);
        if (!in_array($m->status, $bolehStatus, true)) {
            self::tolak('berkas', $jenis === 'SK_DAPODIK' ? 'Surat Keterangan Mutasi Dapodik diunggah setelah pengajuan disetujui kepala sekolah.' : 'Berkas tidak bisa diubah pada tahap ini.');
        }
        $b = BerkasPrivat::simpan($file, "mutasi/{$m->id}");
        return DB::transaction(function () use ($u, $m, $jenis, $b, $operator) {
            // Satu berkas per jenis (kecuali "lainnya"): unggahan baru menggantikan yang lama
            if ($jenis !== 'LAINNYA') {
                foreach ($m->berkas()->where('jenis', $jenis)->get() as $lama) { BerkasPrivat::hapus($lama->path); $lama->delete(); }
            }
            // Unggahan operator dianggap sudah diperiksa
            return $m->berkas()->create(['jenis' => $jenis, 'path' => $b['path'], 'nama' => $b['nama'], 'mime' => $b['mime'], 'ukuran' => $b['ukuran'],
                'status' => $operator ? 'SAH' : 'MENUNGGU', 'diunggah_oleh' => $u->id,
                'diperiksa_oleh' => $operator ? $u->id : null, 'diperiksa_pada' => $operator ? now() : null]);
        });
    }

    public static function hapusBerkas(User $u, MutasiBerkas $b): void
    {
        $m = $b->mutasi;
        $boleh = self::bolehKelola($u) ? in_array($m->status, Mutasi::BERJALAN, true) : in_array($m->status, Mutasi::BOLEH_UBAH, true) && $b->diunggah_oleh === $u->id;
        if (!$boleh) self::tolak('berkas', 'Berkas ini tidak bisa dihapus pada tahap ini.');
        BerkasPrivat::hapus($b->path);
        $b->delete();
    }

    public static function periksaBerkas(User $u, MutasiBerkas $b, string $status, ?string $catatan): void
    {
        if (!in_array($b->mutasi->status, Mutasi::BERJALAN, true)) self::tolak('status', 'Pengajuan ini sudah selesai diproses.');
        $b->update(['status' => $status, 'catatan' => $catatan, 'diperiksa_oleh' => $u->id, 'diperiksa_pada' => now()]);
    }

    /** Kelengkapan berkas wajib: tiap butir terpenuhi bila ada berkas berstatus SAH (opsi "salah satu" cukup satu). */
    public static function kelengkapan(MutasiSiswa $m): array
    {
        $berkas = $m->relationLoaded('berkas') ? $m->berkas : $m->berkas()->get();
        $status = fn($j) => $berkas->where('jenis', $j)->pluck('status')->all();
        return collect(Mutasi::berkasWajib($m->antar_kabupaten))->map(function ($w) use ($status) {
            $pilihan = (array) $w;
            $semua = collect($pilihan)->flatMap($status);
            return [
                'jenis' => $pilihan, 'nama' => collect($pilihan)->map(fn($j) => Mutasi::BERKAS[$j])->implode(' atau '),
                'ada' => $semua->isNotEmpty(), 'sah' => $semua->contains('SAH'),
                'ditolak' => $semua->isNotEmpty() && $semua->every(fn($x) => $x === 'DITOLAK'),
            ];
        })->values()->all();
    }

    public static function mintaPerbaikan(User $u, MutasiSiswa $m, string $catatan): void
    {
        if ($m->status !== 'DIAJUKAN') self::tolak('status', 'Hanya pengajuan yang menunggu pemeriksaan yang bisa dikembalikan.');
        $m->update(['status' => 'PERLU_PERBAIKAN', 'catatan_perbaikan' => $catatan]);
    }

    // ============================== VERIFIKASI & PERSETUJUAN ==============================

    /**
     * Operator memverifikasi: berkas yang belum diperiksa dianggap sah, berkas wajib harus lengkap; draf Surat
     * Persetujuan Mutasi disiapkan di Surat & Arsip dan diajukan ke kepala sekolah.
     */
    public static function verifikasi(User $u, MutasiSiswa $m): MutasiSiswa
    {
        // Operator boleh memverifikasi pengajuan yang dikembalikan bila berkas perbaikannya ia terima langsung di sekolah
        if (!in_array($m->status, ['DIAJUKAN', 'PERLU_PERBAIKAN'], true)) self::tolak('status', 'Hanya pengajuan yang menunggu pemeriksaan yang bisa diverifikasi.');
        return DB::transaction(function () use ($u, $m) {
            $m->berkas()->where('status', 'MENUNGGU')->update(['status' => 'SAH', 'diperiksa_oleh' => $u->id, 'diperiksa_pada' => now()]);
            $m->load('berkas');
            $kurang = collect(self::kelengkapan($m))->reject(fn($k) => $k['sah'])->pluck('nama');
            if ($kurang->isNotEmpty()) self::tolak('berkas', 'Berkas wajib belum lengkap: ' . $kurang->implode('; ') . '.');
            $atur = Mutasi::pengaturan();
            $surat = SuratKeluar::create([
                'tanggal' => self::hariIni(), 'kode_klasifikasi' => $atur['kode_klasifikasi'] ?: null, 'perihal' => 'Surat Persetujuan Mutasi Siswa',
                'tujuan' => "Kepala {$m->sekolah_tujuan}", 'sifat' => 'Biasa', 'isi' => self::isiSurat($m), 'status' => 'DIAJUKAN',
                'bentuk' => 'KETERANGAN', 'dibuat_oleh' => $u->id,
            ]);
            $m->update(['status' => 'DIVERIFIKASI', 'catatan_perbaikan' => null, 'diverifikasi_oleh' => $u->id, 'diverifikasi_pada' => now(), 'id_surat' => $surat->id]);
            return $m->fresh();
        });
    }

    public static function setujui(User $u, MutasiSiswa $m, ?string $pin): MutasiSiswa
    {
        if ($m->status !== 'DIVERIFIKASI' || !$m->surat) self::tolak('status', 'Pengajuan ini belum diverifikasi operator.');
        $surat = $m->surat;
        // Data siswa/sekolah tujuan bisa berubah sejak diverifikasi: isi surat disusun ulang tepat sebelum terbit
        $surat->update(['isi' => self::isiSurat($m->load('berkas')), 'tanggal' => self::hariIni(), 'tujuan' => "Kepala {$m->sekolah_tujuan}"]);
        SuratTerbitService::terbitkan($surat, $u, $pin);
        $m->update(['status' => 'DISETUJUI', 'disetujui_oleh' => $u->id, 'disetujui_pada' => now()]);
        return $m->fresh();
    }

    public static function tolakPengajuan(User $u, MutasiSiswa $m, string $alasan): void
    {
        if (!in_array($m->status, ['DIAJUKAN', 'PERLU_PERBAIKAN', 'DIVERIFIKASI'], true)) self::tolak('status', 'Pengajuan ini tidak bisa ditolak pada tahap ini.');
        DB::transaction(function () use ($m, $alasan) {
            self::lepasDraf($m);
            $m->update(['status' => 'DITOLAK', 'alasan_tolak' => $alasan]);
        });
    }

    /** Draf surat yang belum terbit dihapus agar tidak menggantung di Surat & Arsip. */
    private static function lepasDraf(MutasiSiswa $m): void
    {
        $s = $m->surat;
        if ($s && in_array($s->status, ['DRAF', 'DIAJUKAN'], true)) {
            $m->update(['id_surat' => null]);
            $s->delete();
        }
    }

    /** Batalkan pengajuan (orang tua sebelum diproses; operator selama berjalan). Surat yang sudah terbit ikut dibatalkan. */
    public static function batalkan(User $u, MutasiSiswa $m, string $alasan): void
    {
        $operator = self::bolehKelola($u);
        if (!in_array($m->status, $operator ? Mutasi::BERJALAN : Mutasi::BOLEH_UBAH, true)) {
            self::tolak('status', $operator ? 'Pengajuan ini sudah selesai.' : 'Pengajuan sudah diproses sekolah; hubungi tata usaha untuk membatalkan.');
        }
        DB::transaction(function () use ($m, $alasan) {
            self::lepasDraf($m);
            if ($m->surat?->status === 'TERBIT') SuratTerbitService::batalkan($m->surat, 'Pengajuan mutasi dibatalkan: ' . $alasan);
            $m->update(['status' => 'DIBATALKAN', 'alasan_batal' => $alasan]);
        });
    }

    /** Hapus pengajuan yang batal/ditolak tanpa surat terbit (salah input). */
    public static function hapus(MutasiSiswa $m): void
    {
        if (!in_array($m->status, ['DIBATALKAN', 'DITOLAK'], true) || ($m->surat && $m->surat->status !== 'DRAF' && $m->surat->status !== 'DIAJUKAN')) {
            self::tolak('status', 'Hanya pengajuan yang dibatalkan/ditolak tanpa surat terbit yang bisa dihapus.');
        }
        DB::transaction(function () use ($m) {
            self::lepasDraf($m);
            foreach ($m->berkas as $b) BerkasPrivat::hapus($b->path);
            $m->delete();
        });
    }

    // ============================== DAPODIK & SELESAI ==============================

    /**
     * Operator sudah mengeluarkan siswa di Dapodik (jenis keluar: Mutasi) dan mengunggah Surat Keterangan Mutasi dari
     * Dapodik → pengajuan selesai, status siswa menjadi Mutasi (lepas dari rombel; riwayat rapor tetap).
     */
    public static function selesaikan(User $u, MutasiSiswa $m, array $v): MutasiSiswa
    {
        if ($m->status !== 'DISETUJUI') self::tolak('status', 'Pengajuan belum disetujui kepala sekolah.');
        if (!$m->berkas()->where('jenis', 'SK_DAPODIK')->exists()) self::tolak('berkas', 'Unggah dulu Surat Keterangan Mutasi dari Dapodik.');
        return DB::transaction(function () use ($u, $m, $v) {
            $m->update([
                'status' => 'SELESAI', 'dapodik_keluar' => true, 'nomor_sk_dapodik' => $v['nomor_sk_dapodik'] ?? null, 'dapodik_oleh' => $u->id, 'dapodik_pada' => now(),
                'tanggal_keluar' => $v['tanggal_keluar'], 'diselesaikan_oleh' => $u->id, 'diselesaikan_pada' => now(),
            ]);
            $s = $m->siswa;
            if ($s && self::aktif($s)) {
                $s->update(['status_siswa' => 'mutasi', 'tanggal_status' => $v['tanggal_keluar'], 'keterangan_status' => mb_substr("Pindah ke {$m->sekolah_tujuan} ({$m->nomor})", 0, 255)]);
            }
            return $m->fresh();
        });
    }

    // ============================== SURAT ==============================

    private static function tgl(?string $ymd): string
    {
        return $ymd ? Keuangan::tanggal($ymd) : '…';
    }

    /** Isi Surat Persetujuan Mutasi Siswa (pindah keluar), mengikuti templat dinas: dasar, identitas siswa, persetujuan. */
    public static function isiSurat(MutasiSiswa $m): string
    {
        $s = $m->siswa()->with(['kelas', 'ortu', 'wali'])->first();
        $sek = SchoolSetting::first();
        $berkas = $m->relationLoaded('berkas') ? $m->berkas : $m->berkas()->get();
        $tglBerkas = fn($j) => ($b = $berkas->where('jenis', $j)->where('status', '!=', 'DITOLAK')->sortByDesc('id')->first()) ? self::tgl($b->created_at->timezone(config('app.zona_sekolah'))->toDateString()) : null;
        $e = fn($x) => e((string) ($x ?: '…'));
        $pemohon = $e($m->nama_pemohon);
        $dasar = ["Surat Permohonan Pindah Sekolah dari Sdr. {$pemohon}, selaku orang tua/wali siswa, tanggal " . ($tglBerkas('PERMOHONAN') ?? self::tgl($m->diajukan_pada?->timezone(config('app.zona_sekolah'))->toDateString())) . ';'];
        if ($t = $tglBerkas('PERNYATAAN')) $dasar[] = "Surat Pernyataan Orang Tua Sdr. {$pemohon}, selaku orang tua/wali siswa, tanggal {$t};";
        if ($t = $tglBerkas('KESEDIAAN_TUJUAN')) $dasar[] = 'Surat keterangan bersedia menerima siswa dari ' . $e($m->sekolah_tujuan) . ", diterima tanggal {$t};";
        if ($t = $tglBerkas('REKOMENDASI_DINAS')) $dasar[] = "Surat Rekomendasi Mutasi Siswa dari Dinas Pendidikan, diterima tanggal {$t};";
        $kelas = $m->kelas?->nama_kelas ?? $s?->kelas?->nama_kelas;
        $ortu = $s?->wali?->nama_wali && $m->hubungan_pemohon === 'WALI' ? $s->wali->nama_wali : $m->nama_pemohon;
        $baris = [
            'Nama' => $s?->nama_siswa, 'Kelas' => $kelas, 'Sekolah Asal' => $sek?->nama_sekolah, 'Nama orang tua/wali' => $ortu,
            'Alamat orang tua/wali' => $m->alamat_pemohon ?: $s?->jalan_siswa, 'NISN' => SchoolSetting::nisnDokumen($s?->nisn), 'Sekolah Tujuan' => $m->sekolah_tujuan,
        ];
        $wilayah = collect(['Kecamatan' => $m->kecamatan_tujuan, 'Kabupaten/Kota' => $m->kabupaten_tujuan, 'Provinsi' => $m->provinsi_tujuan])
            ->filter()->map(fn($v, $k) => "{$k} " . e($v))->implode(', ');
        return '<p>Berdasarkan:</p><ol>' . collect($dasar)->map(fn($d) => "<li>{$d}</li>")->implode('') . '</ol>'
            . '<p>Dengan memperhatikan hal tersebut di atas, maka dengan ini siswa:</p><table><tbody>'
            . collect($baris)->map(fn($v, $k) => '<tr><td>' . $k . '</td><td>: ' . $e($v) . '</td></tr>')->implode('') . '</tbody></table>'
            . '<p>Telah diberikan persetujuan untuk pindah dan melanjutkan pendidikan di ' . $e($m->sekolah_tujuan) . ($wilayah ? ", {$wilayah}" : '') . '.</p>'
            . '<p>Demikian surat persetujuan mutasi siswa ini dibuat untuk dapat dipergunakan sebagaimana mestinya.</p>';
    }

    /** Data cetak Surat Permohonan (templat 1) dan Surat Pernyataan Orang Tua (templat 2) yang ditandatangani orang tua. */
    public static function dataCetak(MutasiSiswa $m): array
    {
        $s = $m->siswa()->with('kelas')->first();
        $sek = SchoolSetting::first();
        return [
            'nomor' => $m->nomor, 'tanggal' => self::hariIni(),
            'sekolah' => ['nama' => $sek?->nama_sekolah, 'kota' => $sek?->kota],
            'siswa' => ['nama' => $s?->nama_siswa, 'nisn' => SchoolSetting::nisnDokumen($s?->nisn), 'tempat_lahir' => $s?->tempat_lahir,
                'tgl_lahir' => $s?->tgl_lahir ? self::tgl((string) $s->tgl_lahir) : null, 'kelas' => $m->kelas?->nama_kelas ?? $s?->kelas?->nama_kelas],
            'pemohon' => ['nama' => $m->nama_pemohon, 'hubungan' => Mutasi::HUBUNGAN[$m->hubungan_pemohon] ?? $m->hubungan_pemohon, 'alamat' => $m->alamat_pemohon],
            'tujuan' => ['sekolah' => $m->sekolah_tujuan, 'kecamatan' => $m->kecamatan_tujuan, 'kabupaten' => $m->kabupaten_tujuan, 'provinsi' => $m->provinsi_tujuan],
            'alasan' => $m->alasan,
        ];
    }

    // ============================== TAMPILAN ==============================

    /** Tunggakan keuangan siswa: informasi saja, tidak menahan surat. */
    public static function tunggakan(string $idSiswa): ?array
    {
        if (!Schema::hasTable('keu_tagihan')) return null;
        $t = \App\Models\KeuTagihan::where('id_siswa', $idSiswa)->whereIn('status', ['BELUM', 'SEBAGIAN'])->get();
        return $t->isEmpty() ? null : ['jumlah' => $t->count(), 'total' => (int) $t->sum('sisa')];
    }

    public static function bentuk(MutasiSiswa $m, User $u, bool $rinci = false): array
    {
        $m->loadMissing(['siswa:id_siswa,nama_siswa,nisn,status_siswa', 'kelas:id_kelas,nama_kelas', 'surat', 'pengaju:id,name']);
        $staf = !$u->isPortal();
        $d = [
            'id' => $m->id, 'nomor' => $m->nomor, 'jenis' => $m->jenis, 'status' => $m->status, 'nama_status' => Mutasi::STATUS[$m->status] ?? $m->status,
            'id_siswa' => $m->id_siswa, 'nama_siswa' => $m->siswa?->nama_siswa, 'nama_kelas' => $m->kelas?->nama_kelas,
            'sekolah_tujuan' => $m->sekolah_tujuan, 'npsn_tujuan' => $m->npsn_tujuan, 'kecamatan_tujuan' => $m->kecamatan_tujuan, 'kabupaten_tujuan' => $m->kabupaten_tujuan,
            'provinsi_tujuan' => $m->provinsi_tujuan, 'antar_kabupaten' => $m->antar_kabupaten, 'alasan' => $m->alasan, 'rencana_pindah' => $m->rencana_pindah?->toDateString(),
            'nama_pemohon' => $m->nama_pemohon, 'hubungan_pemohon' => $m->hubungan_pemohon, 'alamat_pemohon' => $m->alamat_pemohon, 'wa_pemohon' => $m->wa_pemohon,
            'sumber' => $m->sumber, 'nama_pengaju' => $m->pengaju?->name, 'diajukan_pada' => $m->diajukan_pada?->toIso8601String(),
            'catatan_perbaikan' => $m->catatan_perbaikan, 'alasan_tolak' => $m->alasan_tolak, 'alasan_batal' => $m->alasan_batal,
            'disetujui_pada' => $m->disetujui_pada?->toIso8601String(), 'tanggal_keluar' => $m->tanggal_keluar?->toDateString(),
            'dapodik_keluar' => $m->dapodik_keluar, 'nomor_sk_dapodik' => $m->nomor_sk_dapodik,
            'surat' => $m->surat ? ['id' => $m->surat->id, 'nomor' => $m->surat->nomor, 'status' => $m->surat->status, 'ditandatangani' => (bool) $m->surat->ditandatangani_at,
                'kode_verifikasi' => $m->surat->kode_verifikasi] : null,
        ];
        if ($rinci) {
            $m->loadMissing(['berkas.pengunggah:id,name']);
            $d['berkas'] = $m->berkas->sortBy('id')->map(fn($b) => ['id' => $b->id, 'jenis' => $b->jenis, 'nama_jenis' => Mutasi::BERKAS[$b->jenis] ?? $b->jenis,
                'nama' => $b->nama, 'mime' => $b->mime, 'ukuran' => $b->ukuran, 'status' => $b->status, 'catatan' => $b->catatan,
                'diunggah' => $b->created_at?->toIso8601String(), 'pengunggah' => $b->pengunggah?->name, 'milik_saya' => $b->diunggah_oleh === $u->id])->values();
            $d['kelengkapan'] = self::kelengkapan($m);
            if ($staf) $d['tunggakan'] = self::tunggakan($m->id_siswa);
        }
        return $d;
    }

    /** Portal: pengajuan mutasi anak + boleh mengajukan baru. */
    public static function untukSiswa(User $u, Student $s): array
    {
        $daftar = MutasiSiswa::where('id_siswa', $s->id_siswa)->orderByDesc('id')->limit(10)->get();
        $s->loadMissing(['ortu', 'wali']);
        $berjalan = $daftar->contains(fn($m) => in_array($m->status, Mutasi::BERJALAN, true));
        return ['data' => [
            'mutasi' => $daftar->map(fn($m) => self::bentuk($m, $u, true))->values(),
            'boleh_ajukan' => $u->role === 'ortu' && self::aktif($s) && !$berjalan,
            'aktif' => self::aktif($s),
            'batas_portal' => !self::aktif($s) && $s->status_siswa === 'mutasi' && $s->tanggal_status
                ? \Illuminate\Support\Carbon::parse($s->tanggal_status)->addDays(Mutasi::HARI_PORTAL)->toDateString() : null,
            'bawaan' => [
                'nama_pemohon' => $s->ortu?->nama_ayah ?: ($s->ortu?->nama_ibu ?: $s->wali?->nama_wali),
                'hubungan_pemohon' => $s->ortu?->nama_ayah ? 'AYAH' : ($s->ortu?->nama_ibu ? 'IBU' : ($s->wali ? 'WALI' : 'AYAH')),
                'alamat_pemohon' => $s->jalan_siswa,
            ],
            'pilihan' => self::pilihan(),
        ]];
    }

    public static function pilihan(): array
    {
        $opsi = fn($a) => collect($a)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n])->values();
        return ['status' => $opsi(Mutasi::STATUS), 'berkas' => $opsi(Mutasi::BERKAS), 'berkas_ortu' => Mutasi::BERKAS_ORTU, 'hubungan' => $opsi(Mutasi::HUBUNGAN),
            'hari_portal' => Mutasi::HARI_PORTAL, 'aturan' => Mutasi::pengaturan(),
            'berkas_wajib' => collect(Mutasi::berkasWajib(false))->map(fn($w) => collect((array) $w)->map(fn($j) => Mutasi::BERKAS[$j])->implode(' atau '))->values()];
    }

    // ============================== PERLU TINDAKAN ==============================

    public static function perhatian(User $u): array
    {
        $hasil = [];
        $tautan = fn($status) => '/dashboard/administrasi/mutasi?status=' . $status;
        if (self::bolehKelola($u)) {
            $periksa = MutasiSiswa::where('status', 'DIAJUKAN')->count();
            if ($periksa) $hasil[] = ['jenis' => 'mutasi-periksa', 'kunci' => [$periksa, MutasiSiswa::where('status', 'DIAJUKAN')->max('updated_at')], 'tingkat' => 'warning',
                'judul' => "{$periksa} pengajuan mutasi menunggu pemeriksaan", 'pesan' => 'Periksa berkas permohonan orang tua, lalu verifikasi atau minta perbaikan.', 'jumlah' => $periksa, 'tautan' => $tautan('DIAJUKAN')];
            $dapodik = MutasiSiswa::where('status', 'DISETUJUI')->count();
            if ($dapodik) $hasil[] = ['jenis' => 'mutasi-dapodik', 'kunci' => [$dapodik, MutasiSiswa::where('status', 'DISETUJUI')->max('updated_at')], 'tingkat' => 'warning',
                'judul' => "{$dapodik} mutasi disetujui menunggu Dapodik", 'pesan' => 'Keluarkan siswa di Dapodik (jenis keluar: Mutasi), unggah Surat Keterangan Mutasi, lalu selesaikan.', 'jumlah' => $dapodik, 'tautan' => $tautan('DISETUJUI')];
        }
        if (self::bolehSetujui($u)) {
            $setujui = MutasiSiswa::where('status', 'DIVERIFIKASI')->count();
            if ($setujui) $hasil[] = ['jenis' => 'mutasi-setujui', 'kunci' => [$setujui, MutasiSiswa::where('status', 'DIVERIFIKASI')->max('updated_at')], 'tingkat' => 'warning',
                'judul' => "{$setujui} mutasi siswa menunggu persetujuan", 'pesan' => 'Berkas sudah diverifikasi operator. Setujui untuk menerbitkan Surat Persetujuan Mutasi.', 'jumlah' => $setujui, 'tautan' => $tautan('DIVERIFIKASI')];
        }
        return $hasil;
    }

    /** Perlu Tindakan orang tua: pengajuan perlu diperbaiki, atau surat persetujuan siap dicetak. */
    public static function perhatianPortal(array $idSiswa): array
    {
        $hasil = [];
        $m = MutasiSiswa::with('siswa:id_siswa,nama_siswa')->whereIn('id_siswa', $idSiswa)->whereIn('status', ['PERLU_PERBAIKAN', 'DISETUJUI'])->get();
        foreach ($m as $x) {
            $nama = $x->siswa?->nama_siswa;
            $tautan = '/dashboard/portal?' . http_build_query(['tab' => 'mutasi', 'siswa' => $x->id_siswa]);
            $hasil[] = $x->status === 'PERLU_PERBAIKAN'
                ? ['jenis' => 'portal-mutasi', 'kunci' => [$x->id, $x->status, $x->catatan_perbaikan], 'tingkat' => 'warning', 'judul' => "{$nama}: pengajuan pindah sekolah perlu diperbaiki",
                    'pesan' => $x->catatan_perbaikan ?: 'Periksa catatan tata usaha, perbaiki berkas, lalu kirim ulang.', 'tautan' => $tautan]
                : ['jenis' => 'portal-mutasi', 'kunci' => [$x->id, $x->status], 'tingkat' => 'success', 'judul' => "{$nama}: pindah sekolah disetujui",
                    'pesan' => 'Surat Persetujuan Mutasi dapat dicetak dari portal. Sekolah sedang memproses Dapodik.', 'tautan' => $tautan];
        }
        return $hasil;
    }
}
