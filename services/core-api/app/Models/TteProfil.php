<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Profil tanda tangan digital satu akun (kepala sekolah/guru): bentuk, goresan privat, PIN tanda tangan. */
class TteProfil extends Model
{
    protected $table = 'tte_profil';
    protected $primaryKey = 'id_user';
    public $incrementing = false;

    protected $fillable = ['id_user', 'bentuk', 'goresan_url', 'pin_hash', 'pin_gagal', 'pin_kunci_sampai', 'pin_diatur_pada'];
    protected $hidden = ['pin_hash'];
    protected $casts = ['pin_kunci_sampai' => 'datetime', 'pin_diatur_pada' => 'datetime', 'pin_gagal' => 'integer'];

    public function user(): BelongsTo { return $this->belongsTo(User::class, 'id_user'); }
}
