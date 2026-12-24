<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SchoolSetting extends Model
{
    // Kolom rahasia (API key AI & token WhatsApp): disimpan terenkripsi dan tidak pernah dikirim ke frontend
    public const API_KEY_FIELDS = [
        'api_key_gemini',
        'api_key_qwen',
        'api_key_claude',
        'api_key_deepseek',
        'api_key_openkey',
        'wa_api_token',
        'api_key_elevenlabs',
        'canva_client_secret',
        'azure_speech_key',
    ];

    protected $fillable = [
        'nama_sekolah',
        'alamat_sekolah',
        'kota',
        'nama_kepsek',
        'nip_kepsek',
        'tampilkan_nip',
        'tampilkan_nisn',
        'npsn',
        'ttd_kepsek_url',
        'logo_sekolah_url',
        'stempel_warna',
        'stempel_teks',
        'stempel_sumber',
        'stempel_aktif',
        'stempel_url',
        'ikon_dari_logo',
        'api_key_gemini',
        'ai_model_name',
        'api_key_qwen',
        'api_key_claude',
        'api_key_deepseek',
        'api_key_openkey',
        'openkey_base_url',
        'openkey_model_name',
        'no_wa_kepsek',
        'no_wa_admin',
        'id_wa_group_guru',
        'status_wa_api',
        'wa_api_token',
        'kktp_cukup',
        'kktp_baik',
        'kktp_sangat_baik',
        'skala_kokurikuler',
        'batas_nilai_remedial',
        'api_key_elevenlabs',
        'elevenlabs_voice_netral',
        'elevenlabs_voice_klon',
        'gemini_tts_voice',
        'guru_boleh_unggah_dokumen',
        'id_pembuat_video',
        'mesin_video',
        'merek_video',
        'canva_client_id',
        'canva_client_secret',
        'azure_speech_key',
        'azure_speech_region',
        'asisten_aktif',
        'asisten_kuota_usd',
    ];

    protected $hidden = self::API_KEY_FIELDS;

    // Frontend cukup tahu status sudah diisi atau belum
    protected $appends = [
        'has_api_key_gemini',
        'has_api_key_qwen',
        'has_api_key_claude',
        'has_api_key_deepseek',
        'has_api_key_openkey',
        'has_wa_api_token',
        'has_api_key_elevenlabs',
        'has_canva_client_secret',
        'has_azure_speech_key',
    ];

    protected $casts = [
        'ikon_dari_logo' => 'boolean',
        'tampilkan_nip' => 'boolean',
        'tampilkan_nisn' => 'boolean',
        'filosofi_lembaga' => 'array',
        'tampilkan_filosofi' => 'boolean',
        'stempel_aktif' => 'boolean',
        'api_key_gemini' => 'encrypted',
        'api_key_qwen' => 'encrypted',
        'api_key_claude' => 'encrypted',
        'api_key_deepseek' => 'encrypted',
        'api_key_openkey' => 'encrypted',
        'wa_api_token' => 'encrypted',
        'api_key_elevenlabs' => 'encrypted',
        'canva_client_secret' => 'encrypted',
        'azure_speech_key' => 'encrypted',
        'status_wa_api' => 'boolean',
        'guru_boleh_unggah_dokumen' => 'boolean',
        'asisten_aktif' => 'boolean',
        'asisten_kuota_usd' => 'float',
        'id_pembuat_video' => 'integer',
        'merek_video' => 'array',
        'kktp_cukup' => 'integer',
        'kktp_baik' => 'integer',
        'kktp_sangat_baik' => 'integer',
    ];

    /** Apakah sekolah memakai NIP (sekolah negeri/ASN). Sekolah swasta mematikannya: label jadi NIK dan NIP tidak dicetak. */
    public static function nipAktif(): bool
    {
        return (bool) static::query()->value('tampilkan_nip');
    }

    /**
     * Apakah NISN boleh tampil di dokumen dan ke luar (portal, verifikasi publik). Bawaan mati: NISN yang tersimpan
     * belum NISN resmi. Dihitung sekali per permintaan.
     */
    public static function nisnAktif(): bool
    {
        $r = request();
        if (!$r->attributes->has('nisn_aktif')) $r->attributes->set('nisn_aktif', (bool) static::query()->value('tampilkan_nisn'));
        return (bool) $r->attributes->get('nisn_aktif');
    }

    /** NISN untuk dicetak di dokumen: apa adanya bila sakelar NISN menyala, selain itu kosong (null). */
    public static function nisnDokumen(?string $nisn): ?string
    {
        return static::nisnAktif() ? $nisn : null;
    }

    /**
     * Data sekolah untuk dokumen (kop & tanda tangan): kolom yang diminta, ditambah sakelar NIP.
     * NIP kepala sekolah dikosongkan bila sakelar NIP mati, agar dokumen apa pun tidak mencetaknya.
     */
    public static function untukDokumen(array $kolom): ?array
    {
        $s = static::first();
        if (!$s) return null;
        $data = $s->only([...$kolom, 'tampilkan_nip', 'tampilkan_nisn']);
        if (array_key_exists('nip_kepsek', $data) && !$s->tampilkan_nip) $data['nip_kepsek'] = null;
        return $data;
    }

    /**
     * Filosofi Yayasan Pendidikan Alirena (bawaan, dari dokumen konsultasi kurikulum PBPM). Kepala sekolah/admin
     * mengubahnya di Pengaturan → Filosofi; dipakai sebagai akar Peta Pengetahuan dan bagian singkat beranda.
     */
    public static function filosofiBawaan(): array
    {
        return [
            'lembaga' => 'Yayasan Pendidikan Alirena',
            'visi' => 'Mencintai dan Memiliki Daerahnya',
            'misi' => [
                ['judul' => 'Keimanan', 'nilai' => 'Melakukan yang benar'],
                ['judul' => 'Kecendekiawanan', 'nilai' => 'Mandiri, menjadi praktisi kehidupan'],
                ['judul' => 'Keterampilan', 'nilai' => 'Melayani sesama'],
                ['judul' => 'Imajinasi', 'nilai' => 'Cerita masa depan'],
            ],
            'rumus' => 'Aset + STES = Abad 21',
            'uraian' => 'Kurikulum Pengkajian Budaya Papua dan Modernisasi (PBPM): anak mengkaji aset daerahnya (manusia, budaya, alam) '
                . 'dan mengembangkannya lewat Sains, Teknologi, Entrepreneurship, dan Sosial, berangkat dari realita menuju imajinasi dan makna.',
        ];
    }

    /** Filosofi yang berlaku: isian sekolah, dilengkapi bawaan untuk bagian yang kosong. */
    public static function filosofi(): array
    {
        $isi = static::query()->value('filosofi_lembaga');
        $isi = is_string($isi) ? json_decode($isi, true) : $isi;
        return array_merge(static::filosofiBawaan(), array_filter(is_array($isi) ? $isi : [], fn($v) => $v !== null && $v !== '' && $v !== []));
    }

    private function hasKey(string $field): bool
    {
        return !empty($this->attributes[$field]);
    }

    public function getHasApiKeyGeminiAttribute(): bool { return $this->hasKey('api_key_gemini'); }
    public function getHasApiKeyQwenAttribute(): bool { return $this->hasKey('api_key_qwen'); }
    public function getHasApiKeyClaudeAttribute(): bool { return $this->hasKey('api_key_claude'); }
    public function getHasApiKeyDeepseekAttribute(): bool { return $this->hasKey('api_key_deepseek'); }
    public function getHasApiKeyOpenkeyAttribute(): bool { return $this->hasKey('api_key_openkey'); }
    public function getHasWaApiTokenAttribute(): bool { return $this->hasKey('wa_api_token'); }
    public function getHasApiKeyElevenlabsAttribute(): bool { return $this->hasKey('api_key_elevenlabs'); }
    public function getHasCanvaClientSecretAttribute(): bool { return $this->hasKey('canva_client_secret'); }
    public function getHasAzureSpeechKeyAttribute(): bool { return $this->hasKey('azure_speech_key'); }
}
