<?php

namespace App\Services;

use App\Models\UksKunjungan;
use App\Models\UksObat;
use App\Models\UksObatMutasi;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Stok obat P3K UKS (fitur D Tahap B). Stok hanya berubah lewat mutasi: masuk, keluar (otomatis dari kunjungan),
 * dibuang (kedaluwarsa/rusak), dan opname (hitung fisik). Pengingat stok menipis dan kedaluwarsa untuk petugas UKS.
 */
class UksObatService
{
    public const SEGERA_HARI = 30;

    public static function bentuk(UksObat $o): array
    {
        $hari = UksService::hariIni();
        $kd = $o->kedaluwarsa?->toDateString();
        return [
            'id' => $o->id, 'nama' => $o->nama, 'satuan' => $o->satuan, 'stok' => $o->stok, 'stok_minimum' => $o->stok_minimum,
            'kedaluwarsa' => $kd, 'keterangan' => $o->keterangan, 'aktif' => $o->aktif,
            'habis' => $o->stok <= 0, 'menipis' => $o->stok > 0 && $o->stok <= $o->stok_minimum,
            'lewat' => $kd && $kd < $hari, 'segera' => $kd && $kd >= $hari && $kd <= Carbon::parse($hari)->addDays(self::SEGERA_HARI)->toDateString(),
        ];
    }

    /** Ubah stok satu obat lewat mutasi; dikunci baris agar dua pencatatan bersamaan tidak menimpa. */
    public static function mutasi(User $u, int $idObat, string $jenis, int $jumlah, ?string $tanggal = null, ?string $ket = null, ?int $idKunjungan = null): UksObatMutasi
    {
        return DB::transaction(function () use ($u, $idObat, $jenis, $jumlah, $tanggal, $ket, $idKunjungan) {
            $o = UksObat::lockForUpdate()->findOrFail($idObat);
            $baru = match ($jenis) {
                'MASUK' => $o->stok + $jumlah,
                'KELUAR', 'BUANG' => $o->stok - $jumlah,
                'OPNAME' => $jumlah, // jumlah = hasil hitung fisik
            };
            if ($baru < 0) throw ValidationException::withMessages(['jumlah_obat' => "Stok {$o->nama} tinggal {$o->stok} {$o->satuan}."]);
            $selisih = $jenis === 'OPNAME' ? $baru - $o->stok : $jumlah;
            $o->update(['stok' => $baru]);
            return UksObatMutasi::create(['id_obat' => $o->id, 'tanggal' => $tanggal ?? UksService::hariIni(), 'jenis' => $jenis, 'jumlah' => $selisih,
                'stok_setelah' => $baru, 'id_kunjungan' => $idKunjungan, 'keterangan' => $ket, 'oleh' => $u->id, 'nama_oleh' => $u->name]);
        });
    }

    /**
     * Sesuaikan stok saat kunjungan disimpan/diubah: obat lama dikembalikan, obat baru dikeluarkan.
     * Dipanggil di dalam transaksi penyimpanan kunjungan.
     */
    public static function sesuaikanKunjungan(User $u, UksKunjungan $k, ?int $lamaObat, ?int $lamaJumlah): void
    {
        if ($lamaObat === $k->id_obat && $lamaJumlah === $k->jumlah_obat) return;
        $nama = $k->siswa?->nama_siswa ?? $k->id_siswa;
        if ($lamaObat && $lamaJumlah) self::mutasi($u, $lamaObat, 'MASUK', $lamaJumlah, null, "Koreksi kunjungan {$nama}", $k->id);
        if ($k->id_obat && $k->jumlah_obat) self::mutasi($u, $k->id_obat, 'KELUAR', $k->jumlah_obat, $k->tanggal?->toDateString(), "Kunjungan UKS {$nama}", $k->id);
    }

    public static function kembalikanKunjungan(User $u, UksKunjungan $k): void
    {
        if ($k->id_obat && $k->jumlah_obat) self::mutasi($u, $k->id_obat, 'MASUK', $k->jumlah_obat, null, 'Kunjungan dihapus: obat dikembalikan', null);
    }

    public static function perhatian(User $u): array
    {
        if (!UksService::petugas($u)) return [];
        $obat = UksObat::where('aktif', true)->get();
        $hari = UksService::hariIni();
        $butir = [];
        $tipis = $obat->filter(fn($o) => $o->stok <= $o->stok_minimum);
        if ($tipis->count()) $butir[] = ['jenis' => 'uks-stok', 'tingkat' => 'warning', 'kunci' => [$tipis->map(fn($o) => "{$o->id}:{$o->stok}")->values()->all()],
            'judul' => "{$tipis->count()} obat UKS habis atau menipis", 'pesan' => $tipis->take(4)->map(fn($o) => "{$o->nama} ({$o->stok} {$o->satuan})")->join(', ') . '.',
            'tautan' => '/dashboard/uks?tab=obat', 'jumlah' => $tipis->count()];
        $batas = Carbon::parse($hari)->addDays(self::SEGERA_HARI)->toDateString();
        $kd = $obat->filter(fn($o) => $o->stok > 0 && $o->kedaluwarsa && $o->kedaluwarsa->toDateString() <= $batas);
        if ($kd->count()) $butir[] = ['jenis' => 'uks-kedaluwarsa', 'tingkat' => $kd->contains(fn($o) => $o->kedaluwarsa->toDateString() < $hari) ? 'danger' : 'info',
            'kunci' => [$kd->map(fn($o) => "{$o->id}:" . $o->kedaluwarsa->toDateString())->values()->all()],
            'judul' => "{$kd->count()} obat UKS kedaluwarsa atau segera kedaluwarsa", 'pesan' => 'Periksa dan buang obat yang sudah lewat tanggal, lalu catat sebagai Dibuang.',
            'tautan' => '/dashboard/uks?tab=obat', 'jumlah' => $kd->count()];
        return $butir;
    }
}
