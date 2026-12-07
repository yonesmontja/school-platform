<?php

namespace App\Services;

use App\Models\Pengumuman;
use App\Models\SchoolSetting;
use App\Models\Student;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Kabari WhatsApp untuk pengumuman (Tahap B).
 * - Penerima: orang tua/wali (nomor dari master ortu/wali; siswa sendiri sebagai cadangan) per siswa sasaran.
 * - Jam tenang 21.00–06.00 waktu sekolah tidak boleh mengirim; kategori Darurat dikecualikan (boleh kapan saja).
 * - Pesan disusun di server; pengiriman otomatis lewat Fonnte bila aktif, atau disalin/dibuka satu per satu.
 * - Setiap pengiriman dicatat di pengumuman.riwayat_wa.
 */
class PengumumanWaService
{
    public const JAM_TENANG_MULAI = '21:00';
    public const JAM_TENANG_SELESAI = '06:00';

    /** Status jam kirim sekarang: tenang atau tidak, beserta keterangan untuk tampilan. */
    public static function jendela(?Carbon $sekarang = null): array
    {
        $zona = config('app.zona_sekolah', 'Asia/Jayapura');
        $now = ($sekarang ?? now())->copy()->setTimezone($zona);
        $menit = (int) $now->format('G') * 60 + (int) $now->format('i');
        $mulai = 21 * 60;      // 21.00
        $selesai = 6 * 60;     // 06.00
        $tenang = $menit >= $mulai || $menit < $selesai;

        // Kapan jam tenang berakhir (kirim berikutnya boleh)
        $berikut = $tenang
            ? ($menit >= $mulai ? $now->copy()->addDay()->setTimeFromTimeString('06:00') : $now->copy()->setTimeFromTimeString('06:00'))
            : null;
        $label = ['Asia/Jayapura' => 'WIT', 'Asia/Makassar' => 'WITA', 'Asia/Jakarta' => 'WIB', 'Asia/Pontianak' => 'WIB'][$zona] ?? $now->format('T');

        return [
            'tenang' => $tenang, 'mulai' => self::JAM_TENANG_MULAI, 'selesai' => self::JAM_TENANG_SELESAI, 'zona' => $label,
            'sekarang' => $now->format('H:i'),
            'berikutnya' => $berikut?->toIso8601String(),
            'keterangan' => $tenang
                ? 'Jam tenang ' . self::JAM_TENANG_MULAI . '–' . self::JAM_TENANG_SELESAI . " {$label}: pesan sebaiknya dikirim setelah " . $berikut->format('H:i') . " (kecuali Darurat)."
                : 'Di luar jam tenang, pesan bisa dikirim sekarang.',
        ];
    }

    /** Boleh kirim sekarang? Darurat selalu boleh. */
    public static function bolehKirim(Pengumuman $p): bool
    {
        if ($p->kategori === 'DARURAT') return true;
        return !self::jendela()['tenang'];
    }

    /** Kontak orang tua/wali/siswa penerima satu pengumuman (per siswa). */
    public static function kontak(Pengumuman $p): \Illuminate\Support\Collection
    {
        $siswa = PengumumanService::siswaPenerima($p);
        if ($siswa->isEmpty()) return collect();
        $keluarga = Student::whereIn('id_siswa', $siswa->pluck('id_siswa'))
            ->with(['ortu:id_ortu,nama_ayah,nama_ibu,no_wa', 'wali:id_wali,nama_wali,no_wa'])
            ->get(['id_siswa', 'nama_siswa', 'id_ortu', 'id_wali', 'no_wa'])->keyBy('id_siswa');
        return $siswa->map(function ($s) use ($keluarga) {
            $k = $keluarga[$s['id_siswa']] ?? null;
            $namaOrtu = $k?->ortu?->nama_ayah ?: ($k?->ortu?->nama_ibu ?: $k?->wali?->nama_wali);
            $nomor = $k?->ortu?->no_wa ?: ($k?->wali?->no_wa ?: $k?->no_wa);
            return [
                'id_siswa' => $s['id_siswa'], 'nama_siswa' => $s['nama_siswa'], 'nama_kelas' => $s['nama_kelas'],
                'nama_ortu' => $namaOrtu, 'no_wa' => $nomor,
                'tautan_wa' => $nomor ? 'https://wa.me/' . WhatsAppService::formatNomor($nomor) : null,
            ];
        })->values();
    }

    /** Pesan WA satu pengumuman untuk satu siswa. */
    public static function pesan(Pengumuman $p, array $kontak, ?string $oleh = null): string
    {
        $sekolah = SchoolSetting::first()?->nama_sekolah ?: 'sekolah';
        $sapaan = $kontak['nama_ortu'] ? "Bapak/Ibu {$kontak['nama_ortu']}" : "Bapak/Ibu Orang Tua/Wali dari {$kontak['nama_siswa']}";
        $zona = config('app.zona_sekolah');
        $tayang = $p->tayang_mulai?->copy()->setTimezone($zona)->locale('id')->translatedFormat('l, j F Y H.i');
        $isi = trim(\App\Support\HtmlAman::teks($p->isi));
        $potongan = \Illuminate\Support\Str::limit($isi, 700);
        $label = \App\Models\Pengumuman::KATEGORI[$p->kategori] ?? $p->kategori;

        $badan = "Kami dari *{$sekolah}* menyampaikan pengumuman:\n\n"
            . "📢 *{$p->judul}*\n"
            . "🗂️ Kategori: {$label}\n"
            . ($tayang ? "🕒 {$tayang}\n" : '')
            . ($potongan ? "\n{$potongan}\n" : '');
        if ($p->mintaKonfirmasi()) {
            $tenggat = $p->tenggat_konfirmasi?->copy()->setTimezone($zona)->locale('id')->translatedFormat('l, j F Y H.i');
            $badan .= "\n❓ *Perlu konfirmasi:* " . ($p->pertanyaan_konfirmasi ?: 'Mohon konfirmasi kehadiran/kesediaan.')
                . ($tenggat ? "\n⏰ Tenggat: {$tenggat}" : '')
                . "\nSilakan jawab Setuju/Tidak setuju lewat Portal → tab Pengumuman.\n";
        }
        $badan .= ($p->lampiran ? "\nLampiran tersedia di Portal → tab Pengumuman.\n" : '')
            . "\nSalam,\n*" . ($oleh ?: $p->nama_pembuat ?: 'Sekolah') . '*';
        return "Selamat pagi/siang {$sapaan},\n\n{$badan}";
    }

    /**
     * Susun daftar pesan untuk pengumuman ini (mode siapkan), atau kirim otomatis (mode kirim).
     * Mengembalikan daftar kontak + pesan; pengiriman otomatis hanya bila mode=kirim dan jam tenang mengizinkan.
     */
    public static function siapkan(Pengumuman $p, ?string $idSiswa = null, ?string $oleh = null): array
    {
        $kontak = self::kontak($p)->when($idSiswa, fn($c) => $c->where('id_siswa', $idSiswa))->values();
        return $kontak->map(fn($k) => $k + ['pesan' => self::pesan($p, $k, $oleh)])->all();
    }

    /** Catat satu pengiriman ke riwayat_wa pengumuman. */
    public static function catat(Pengumuman $p, string $mode, int $jumlah, int $terkirim, string $oleh): void
    {
        $riwayat = $p->riwayat_wa ?? [];
        $riwayat[] = ['waktu' => now()->toIso8601String(), 'mode' => $mode, 'jumlah' => $jumlah, 'terkirim' => $terkirim, 'oleh' => $oleh];
        $p->update(['riwayat_wa' => array_slice($riwayat, -20)]);
    }

    /** Jumlah berapa kali WA dikabarkan (untuk tampilan). */
    public static function ringkasRiwayat(Pengumuman $p): array
    {
        $riwayat = collect($p->riwayat_wa ?? [])->reverse()->values();
        return [
            'kali' => $riwayat->count(),
            'terakhir' => $riwayat->first(),
            'daftar' => $riwayat->take(5)->all(),
        ];
    }
}
