<?php

namespace App\Services;

use App\Models\User;
use Carbon\Carbon;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Promise\Create;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Psr\Http\Message\RequestInterface;

/**
 * Situs uji coba (demo.saprapor.com) untuk pihak luar, mis. supervisor Test & Ukur.
 *
 * - Basis data school_platform_demo dibuat dari templat school_platform_demo_awal (salinan produksi yang dianonimkan
 *   oleh perintah demo:anonimkan). Mengulang uji coba = membuat ulang basis data dari templat, jadi semua yang diinput
 *   atau diubah penguji terhapus bersih, termasuk berkas unggahan di volume penyimpanan demo.
 * - Status uji coba disimpan di tabel demo_status milik basis data demo: BELUM (templat, akun nonaktif) → SIAP
 *   (diaktifkan admin, sandi dibuat) → BERJALAN (akun utama login pertama kali; batas = +168 jam) → SELESAI.
 * - Situs asli mengendalikannya lewat koneksi 'demo' & 'pemeliharaan'; penjadwal memeriksa batas waktu tiap menit.
 * - Di wadah demo (SITUS_DEMO=true): semua panggilan HTTP keluar diblokir kecuali penyedia AI, yang dibatasi per hari.
 */
class SitusDemo
{
    /** Nama basis data demo (config database.connections.demo.database); templatnya = nama itu + '_awal'. */
    public static function db(): string
    {
        return (string) config('database.connections.demo.database', 'school_platform_demo');
    }

    public static function dbAwal(): string
    {
        return self::db() . '_awal';
    }

    public const JAM_UJI = 168;
    public const BATAS_AI = 30;
    /** Akun uji coba: username => [peran, label]. Akun utama memulai hitungan waktu. */
    public const AKUN_UTAMA = 'catrina';
    public const AKUN = [
        'catrina' => ['admin', 'Penguji (Admin)'],
        'demo_kepsek' => ['kepsek', 'Contoh Kepala Sekolah'],
        'demo_wali' => ['guru', 'Contoh Wali Kelas'],
        'demo_guru' => ['guru', 'Contoh Guru Mapel'],
        'demo_ortu' => ['ortu', 'Contoh Orang Tua'],
    ];
    /** Penyedia AI yang boleh dipanggil dari situs demo (dihitung terhadap batas harian). */
    public const HOST_AI = ['api.anthropic.com', 'generativelanguage.googleapis.com', 'api.deepseek.com', 'openrouter.ai', 'dashscope.aliyuncs.com', 'dashscope-intl.aliyuncs.com'];

    public static function aktif(): bool
    {
        return (bool) config('app.situs_demo');
    }

    // ===================================================================
    // Di dalam situs demo (koneksi bawaan = basis data demo)
    // ===================================================================

    /** Baris demo_status pada koneksi itu, atau null bila tabelnya belum ada. */
    public static function status(?string $koneksi = null): ?object
    {
        try {
            if (!Schema::connection($koneksi)->hasTable('demo_status')) return null;
            return DB::connection($koneksi)->table('demo_status')->where('id', 1)->first();
        } catch (\Throwable) {
            return null;
        }
    }

    /** Status untuk banner di situs demo (GET /api/demo/status). */
    public static function ringkasPublik(): array
    {
        if (!self::aktif()) return ['demo' => false];
        $s = self::status();
        $akhir = $s?->berakhir_pada ? Carbon::parse($s->berakhir_pada) : null;
        return [
            'demo' => true,
            'status' => $s?->status ?? 'BELUM',
            'mulai_pada' => $s?->mulai_pada,
            'berakhir_pada' => $akhir?->toIso8601String(),
            'sisa_detik' => $akhir ? max(0, now()->diffInSeconds($akhir, false)) : null,
            'jam_uji' => (int) ($s->jam_uji ?? self::JAM_UJI),
            'ai_terpakai' => (int) Cache::get(self::kunciAi(), 0),
            'ai_batas' => (int) ($s->batas_ai_harian ?? self::BATAS_AI),
            'akun_utama' => $s?->akun_utama ?? self::AKUN_UTAMA,
        ];
    }

    /** Pesan penolakan login di situs demo, atau null bila boleh masuk. */
    public static function tolakLogin(User $user): ?string
    {
        if (!self::aktif()) return null;
        $s = self::status();
        if (!$s || $s->status === 'BELUM') return 'Situs uji coba belum diaktifkan. Hubungi admin SAPrapor.';
        if ($s->status === 'SELESAI' || ($s->berakhir_pada && now()->greaterThanOrEqualTo(Carbon::parse($s->berakhir_pada)))) {
            return 'Masa uji coba sudah berakhir dan data uji coba sudah dihapus. Terima kasih telah mencoba SAPrapor.';
        }
        return null;
    }

    /** Login pertama akun utama memulai hitungan 7×24 jam. */
    public static function catatLogin(User $user): void
    {
        if (!self::aktif()) return;
        $s = self::status();
        if (!$s || $s->status !== 'SIAP' || $user->username !== ($s->akun_utama ?? self::AKUN_UTAMA)) return;
        $jam = (int) ($s->jam_uji ?: self::JAM_UJI);
        DB::table('demo_status')->where('id', 1)->update([
            'status' => 'BERJALAN', 'mulai_pada' => now(), 'berakhir_pada' => now()->addHours($jam), 'updated_at' => now(),
        ]);
    }

    /** Uji coba sedang berjalan atau siap (permintaan API boleh dilayani). */
    public static function terbuka(): bool
    {
        return self::tolakLogin(new User()) === null;
    }

    private static function kunciAi(): string
    {
        return 'demo-ai:' . now(config('app.zona_sekolah'))->toDateString();
    }

    /**
     * Penjaga HTTP keluar di situs demo (dipasang di AppServiceProvider): hanya penyedia AI yang boleh, dengan batas
     * harian; WhatsApp (Fonnte), suara, Canva, layanan internal situs asli, dan lainnya ditolak sebelum terkirim.
     */
    public static function penjagaHttp(): callable
    {
        return function (callable $handler) {
            return function (RequestInterface $request, array $options) use ($handler) {
                $host = strtolower($request->getUri()->getHost());
                $openkey = parse_url((string) (DB::table('school_settings')->value('openkey_base_url') ?? ''), PHP_URL_HOST);
                $ai = in_array($host, self::HOST_AI, true) || ($openkey && $host === strtolower($openkey));
                if (!$ai) {
                    return Create::rejectionFor(new ConnectException("Situs uji coba: panggilan ke {$host} dinonaktifkan (WhatsApp, email, dan layanan luar lain tidak dikirim).", $request));
                }
                $batas = (int) (self::status()->batas_ai_harian ?? self::BATAS_AI);
                $kunci = self::kunciAi();
                Cache::add($kunci, 0, now()->addDays(2));
                if (Cache::increment($kunci) > $batas) {
                    return Create::rejectionFor(new ConnectException("Situs uji coba: batas {$batas} permintaan AI per hari sudah habis. Coba lagi besok.", $request));
                }
                return $handler($request, $options);
            };
        };
    }

    // ===================================================================
    // Pengendali di situs asli (koneksi 'demo' dan 'pemeliharaan')
    // ===================================================================

    private static function adaDb(string $nama): bool
    {
        try {
            return (bool) DB::connection('pemeliharaan')->selectOne('select 1 as ada from pg_database where datname = ?', [$nama]);
        } catch (\Throwable) {
            return false;
        }
    }

    /** Ringkasan untuk halaman Uji Coba di situs asli. */
    public static function ringkasAdmin(): array
    {
        $templat = self::adaDb(self::dbAwal());
        $ada = self::adaDb(self::db());
        $s = $ada ? self::status('demo') : null;
        $perubahan = null;
        $terakhir = null;
        if ($s && in_array($s->status, ['BERJALAN', 'SIAP'], true)) {
            $akun = array_keys(self::AKUN);
            $idAkun = DB::connection('demo')->table('users')->whereIn('username', $akun)->pluck('id');
            $q = DB::connection('demo')->table('log_aktivitas')->whereIn('user_id', $idAkun)->where('kategori', 'DATA');
            $perubahan = (clone $q)->count();
            $terakhir = (clone $q)->max('waktu');
        }
        return [
            'templat_ada' => $templat,
            'demo_ada' => $ada,
            'url' => config('app.demo_url'),
            'status' => $s?->status ?? ($ada ? 'BELUM' : null),
            'akun_utama' => $s?->akun_utama ?? self::AKUN_UTAMA,
            'akun' => collect(self::AKUN)->map(fn($v, $k) => ['username' => $k, 'peran' => $v[0], 'label' => $v[1]])->values(),
            'diaktifkan_pada' => $s?->diaktifkan_pada,
            'mulai_pada' => $s?->mulai_pada,
            'berakhir_pada' => $s?->berakhir_pada ? Carbon::parse($s->berakhir_pada)->toIso8601String() : null,
            'selesai_pada' => $s?->selesai_pada,
            'jam_uji' => (int) ($s->jam_uji ?? self::JAM_UJI),
            'batas_ai_harian' => (int) ($s->batas_ai_harian ?? self::BATAS_AI),
            'perubahan' => $perubahan,
            'perubahan_terakhir' => $terakhir,
            'templat_dibuat' => $templat ? self::waktuTemplat() : null,
        ];
    }

    private static function waktuTemplat(): ?string
    {
        try {
            return DB::connection('pemeliharaan')->selectOne(
                "select (pg_stat_file('base/' || oid || '/PG_VERSION')).modification as t from pg_database where datname = ?", [self::dbAwal()]
            )?->t;
        } catch (\Throwable) {
            return null;
        }
    }

    /** Buat ulang basis data demo dari templat dan kosongkan penyimpanan demo (kembali ke berkas awal). */
    public static function buatUlangDariTemplat(): void
    {
        if (self::aktif()) throw new \RuntimeException('Perintah ini hanya dijalankan dari situs asli.');
        if (!self::adaDb(self::dbAwal())) throw new \RuntimeException('Templat data demo belum dibuat (jalankan infra/demo/siapkan-demo.sh).');
        DB::purge('demo');
        $p = DB::connection('pemeliharaan');
        $p->statement('DROP DATABASE IF EXISTS ' . self::db() . ' WITH (FORCE)');
        $p->statement('CREATE DATABASE ' . self::db() . ' TEMPLATE ' . self::dbAwal());
        DB::purge('demo');
        self::pulihkanPenyimpanan();
    }

    /** Penyimpanan demo: app/ dikosongkan lalu diisi lagi dari salinan awal (.awal/app), cache tampilan dibersihkan. */
    public static function pulihkanPenyimpanan(): void
    {
        $akar = rtrim((string) config('app.demo_storage'), '/');
        if (!$akar || !is_dir($akar)) return;
        if (is_dir("$akar/app")) File::deleteDirectory("$akar/app", true);
        if (is_dir("$akar/.awal/app")) File::copyDirectory("$akar/.awal/app", "$akar/app");
        foreach (['app/public', 'app/private', 'framework/cache/data', 'framework/sessions', 'framework/views', 'logs'] as $d) {
            File::ensureDirectoryExists("$akar/$d", 0777);
        }
        @chmod("$akar/app", 0777);
        @chmod("$akar/app/public", 0777);
    }

    /**
     * Aktifkan (atau ulang) uji coba: data dikembalikan ke awal, akun uji coba diaktifkan dengan sandi baru.
     * @return array<string, string> username => sandi (ditampilkan sekali kepada admin)
     */
    public static function aktifkan(?int $jam = null, ?int $batasAi = null): array
    {
        self::buatUlangDariTemplat();
        $db = DB::connection('demo');
        $sandi = [];
        foreach (self::AKUN as $username => $_) {
            $sandi[$username] = self::sandiBaru();
            $db->table('users')->where('username', $username)->update([
                'password' => Hash::make($sandi[$username]), 'aktif' => true, 'wajib_ganti_password' => false, 'updated_at' => now(),
            ]);
        }
        $db->table('demo_status')->where('id', 1)->update([
            'status' => 'SIAP', 'diaktifkan_pada' => now(), 'mulai_pada' => null, 'berakhir_pada' => null, 'selesai_pada' => null,
            'jam_uji' => $jam ?: self::JAM_UJI, 'batas_ai_harian' => $batasAi ?: self::BATAS_AI, 'updated_at' => now(),
        ]);
        return $sandi;
    }

    /** Tambah (atau kurangi) masa uji coba yang sedang berjalan. */
    public static function perpanjang(int $jam): void
    {
        $s = self::status('demo');
        if (!$s || $s->status !== 'BERJALAN') throw new \RuntimeException('Perpanjangan hanya untuk uji coba yang sedang berjalan.');
        DB::connection('demo')->table('demo_status')->where('id', 1)->update([
            'berakhir_pada' => Carbon::parse($s->berakhir_pada)->addHours($jam), 'jam_uji' => (int) $s->jam_uji + $jam, 'updated_at' => now(),
        ]);
    }

    public static function aturBatasAi(int $batas): void
    {
        DB::connection('demo')->table('demo_status')->where('id', 1)->update(['batas_ai_harian' => $batas, 'updated_at' => now()]);
    }

    /** Akhiri uji coba: semua data penguji dihapus (basis data dibuat ulang), akun tetap nonaktif. */
    public static function akhiri(): void
    {
        $s = self::status('demo');
        self::buatUlangDariTemplat();
        DB::connection('demo')->table('demo_status')->where('id', 1)->update([
            'status' => 'SELESAI', 'diaktifkan_pada' => $s?->diaktifkan_pada, 'mulai_pada' => $s?->mulai_pada,
            'berakhir_pada' => $s?->berakhir_pada, 'selesai_pada' => now(), 'updated_at' => now(),
        ]);
    }

    /** Dipanggil penjadwal situs asli tiap menit: uji coba yang lewat batas waktunya diakhiri otomatis. */
    public static function periksa(): ?string
    {
        if (self::aktif() || !self::adaDb(self::db())) return null;
        $s = self::status('demo');
        if (!$s || $s->status !== 'BERJALAN' || !$s->berakhir_pada || now()->lessThan(Carbon::parse($s->berakhir_pada))) return null;
        self::akhiri();
        return "Uji coba berakhir ({$s->berakhir_pada}); data demo dikembalikan ke awal dan akun dinonaktifkan.";
    }

    private static function sandiBaru(): string
    {
        // Mudah dibaca dan diketik: tanpa huruf/angka yang mirip (0/O, 1/l/I)
        $huruf = 'abcdefghjkmnpqrstuvwxyz';
        $angka = '23456789';
        $s = '';
        for ($i = 0; $i < 6; $i++) $s .= $huruf[random_int(0, strlen($huruf) - 1)];
        $s .= '-';
        for ($i = 0; $i < 4; $i++) $s .= $angka[random_int(0, strlen($angka) - 1)];
        return Str::ucfirst($s);
    }
}
