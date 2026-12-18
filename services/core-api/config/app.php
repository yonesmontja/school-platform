<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Application Name
    |--------------------------------------------------------------------------
    |
    | This value is the name of your application, which will be used when the
    | framework needs to place the application's name in a notification or
    | other UI elements where an application name needs to be displayed.
    |
    */

    'name' => env('APP_NAME', 'Laravel'),

    /*
    |--------------------------------------------------------------------------
    | Application Environment
    |--------------------------------------------------------------------------
    |
    | This value determines the "environment" your application is currently
    | running in. This may determine how you prefer to configure various
    | services the application utilizes. Set this in your ".env" file.
    |
    */

    'env' => env('APP_ENV', 'production'),

    /*
    |--------------------------------------------------------------------------
    | Application Debug Mode
    |--------------------------------------------------------------------------
    |
    | When your application is in debug mode, detailed error messages with
    | stack traces will be shown on every error that occurs within your
    | application. If disabled, a simple generic error page is shown.
    |
    */

    'debug' => (bool) env('APP_DEBUG', false),

    /*
    |--------------------------------------------------------------------------
    | Application URL
    |--------------------------------------------------------------------------
    |
    | This URL is used by the console to properly generate URLs when using
    | the Artisan command line tool. You should set this to the root of
    | the application so that it's available within Artisan commands.
    |
    */

    'url' => env('APP_URL', 'http://localhost'),

    /*
    |--------------------------------------------------------------------------
    | Application Timezone
    |--------------------------------------------------------------------------
    |
    | Here you may specify the default timezone for your application, which
    | will be used by the PHP date and date-time functions. The timezone
    | is set to "UTC" by default as it is suitable for most use cases.
    |
    */

    'timezone' => 'UTC',

    // Zona waktu sekolah untuk aturan "hari ini" (notifikasi, jadwal, presensi); data tanggal/jam disimpan dalam waktu lokal
    'zona_sekolah' => env('ZONA_SEKOLAH', 'Asia/Jayapura'),

    // Situs uji coba (demo.saprapor.com): true hanya di wadah core-api-demo. Lihat App\Services\SitusDemo.
    'situs_demo' => (bool) env('SITUS_DEMO', false),
    // Volume penyimpanan situs demo yang dipasang di wadah situs asli (untuk mengosongkannya saat uji coba diulang)
    'demo_storage' => env('DEMO_STORAGE', '/demo-storage'),
    // Alamat situs demo yang ditampilkan ke admin
    'demo_url' => env('DEMO_URL', 'https://demo.saprapor.com'),
    // Alamat publik situs (lewat tunnel) yang diperiksa pemantau uptime (situs:pantau)
    'url_publik' => env('APP_URL_PUBLIK', 'https://web.saprapor.com'),
    // Pesan akses WhatsApp hanya bisa disiapkan pada jam efektif; true hanya untuk API tes e2e (jamnya tidak bisa dibekukan)
    'akses_wa_selalu_buka' => (bool) env('AKSES_WA_SELALU_BUKA', false),

    // Log Aktivitas lebih tua dari ini dipindah ke file arsip (php artisan log:arsipkan, dijadwalkan harian)
    'log_aktivitas_simpan_bulan' => (int) env('LOG_AKTIVITAS_SIMPAN_BULAN', 12),

    /*
    |--------------------------------------------------------------------------
    | Application Locale Configuration
    |--------------------------------------------------------------------------
    |
    | The application locale determines the default locale that will be used
    | by Laravel's translation / localization methods. This option can be
    | set to any locale for which you plan to have translation strings.
    |
    */

    'locale' => env('APP_LOCALE', 'en'),

    'fallback_locale' => env('APP_FALLBACK_LOCALE', 'en'),

    'faker_locale' => env('APP_FAKER_LOCALE', 'en_US'),

    /*
    |--------------------------------------------------------------------------
    | Encryption Key
    |--------------------------------------------------------------------------
    |
    | This key is utilized by Laravel's encryption services and should be set
    | to a random, 32 character string to ensure that all encrypted values
    | are secure. You should do this prior to deploying the application.
    |
    */

    'cipher' => 'AES-256-CBC',

    'key' => env('APP_KEY'),

    'previous_keys' => [
        ...array_filter(
            explode(',', (string) env('APP_PREVIOUS_KEYS', ''))
        ),
    ],

    /*
    |--------------------------------------------------------------------------
    | Maintenance Mode Driver
    |--------------------------------------------------------------------------
    |
    | These configuration options determine the driver used to determine and
    | manage Laravel's "maintenance mode" status. The "cache" driver will
    | allow maintenance mode to be controlled across multiple machines.
    |
    | Supported drivers: "file", "cache", "array"
    |
    */

    'maintenance' => [
        'driver' => env('APP_MAINTENANCE_DRIVER', 'file'),
        'store' => env('APP_MAINTENANCE_STORE', 'database'),
    ],

];
