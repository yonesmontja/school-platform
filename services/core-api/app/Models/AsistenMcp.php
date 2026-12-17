<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Akses MCP SAPrapor (Asisten AI Tahap D): hanya satu pengguna yang ditunjuk. Menunjuk pengguna baru atau membuat token
 * baru mencabut token lama. Samaran nama siswa disimpan di sini agar Siswa-NN sama di setiap percakapan Claude.
 */
class AsistenMcp extends Model
{
    protected $table = 'asisten_mcp';
    public bool $tanpaAudit = true; // samaran memuat id siswa; tindakan dicatat manual tanpa isi

    protected $fillable = ['id_user', 'awalan', 'token_hash', 'samaran', 'jumlah_panggilan', 'terakhir_dipakai', 'dibuat_oleh'];
    protected $hidden = ['token_hash', 'samaran'];
    protected $casts = ['samaran' => 'array', 'terakhir_dipakai' => 'datetime'];

    public const AWALAN = 'smcp_';

    public function user(): BelongsTo { return $this->belongsTo(User::class, 'id_user'); }

    /**
     * Tunjuk pengguna dan buat token baru (token lama siapa pun tidak berlaku lagi). Samaran dipertahankan bila penggunanya sama.
     * @return array{0: self, 1: string} akses dan token aslinya
     */
    public static function tunjuk(User $u, ?int $oleh): array
    {
        $token = self::AWALAN . Str::random(40);
        $akses = DB::transaction(function () use ($u, $oleh, $token) {
            $lama = static::where('id_user', $u->id)->first();
            static::where('id_user', '!=', $u->id)->delete();
            $data = ['awalan' => substr($token, 0, 10), 'token_hash' => hash('sha256', $token), 'dibuat_oleh' => $oleh];
            return $lama ? tap($lama)->update($data) : static::create(['id_user' => $u->id] + $data);
        });
        return [$akses, $token];
    }

    public static function dariToken(?string $token): ?self
    {
        if (!$token || !str_starts_with($token, self::AWALAN) || strlen($token) > 100) return null;
        return static::with('user')->where('token_hash', hash('sha256', $token))->first();
    }
}
