<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    // Cadangan API key Jurnal Anekdotal; key dari halaman Pengaturan diutamakan
    'ai_services' => [
        'gemini_key' => env('GEMINI_API_KEY'),
        'openrouter_key' => env('OPENROUTER_API_KEY'),
        'claude_key' => env('CLAUDE_API_KEY'),
        'deepseek_key' => env('DEEPSEEK_API_KEY'),
        'openkey_key' => env('OPENKEY_API_KEY'),
    ],

    // Layanan render video (services/video-render): kunci bersama untuk endpoint /api/internal/render
    'video_render' => [
        'secret' => env('RENDER_SECRET'),
        // Layanan cetak PDF di wadah yang sama (Chrome headless), dipakai Dokumen Teknis
        'pdf_url' => env('VIDEO_RENDER_PDF_URL', 'http://video-render:9124'),
    ],

    // Impor Google Drive ke Pustaka Dokumen (Google Picker, izin drive.file). Nilai publik (dipakai di browser);
    // admin juga bisa mengisinya di aplikasi (AdmPengaturan "google_drive"), yang diutamakan.
    'google_drive' => [
        'client_id' => env('GOOGLE_DRIVE_CLIENT_ID'),
        'api_key' => env('GOOGLE_DRIVE_API_KEY'),
        'app_id' => env('GOOGLE_DRIVE_APP_ID'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
