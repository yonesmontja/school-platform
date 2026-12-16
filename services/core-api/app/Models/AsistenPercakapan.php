<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Storage;

/** Percakapan Asisten AI (baris 43): milik pribadi satu akun; isinya tidak masuk Log Aktivitas. */
class AsistenPercakapan extends Model
{
    protected $table = 'asisten_percakapan';
    public bool $tanpaAudit = true;

    public const MAKS_PER_AKUN = 30;
    public const MAKS_PESAN = 120;     // pesan (user + assistant) per percakapan
    public const SIMPAN_HARI = 183;    // ± satu semester tanpa aktivitas, kecuali disematkan

    protected $fillable = ['id_user', 'judul', 'model', 'disematkan', 'samaran'];
    protected $casts = ['disematkan' => 'boolean', 'samaran' => 'array'];
    protected $hidden = ['samaran'];

    public function pesan(): HasMany { return $this->hasMany(AsistenPesan::class, 'id_percakapan')->orderBy('id'); }

    /** Hapus percakapan beserta berkas lampirannya. */
    public function hapusLengkap(): void
    {
        $berkas = AsistenPesan::where('id_percakapan', $this->id)->whereNotNull('lampiran')->pluck('lampiran')
            ->flatten(1)->pluck('path')->filter()->all();
        if ($berkas) Storage::disk('local')->delete($berkas);
        $this->delete();
    }
}
