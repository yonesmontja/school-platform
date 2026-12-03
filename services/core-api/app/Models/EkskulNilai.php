<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Predikat dan keterangan ekskul satu siswa pada satu semester (tercetak di rapor bagian Ekstrakurikuler). */
class EkskulNilai extends Model
{
    use \App\Models\Concerns\TerkunciPeriode;

    protected $table = 'ekskul_nilai';
    protected $fillable = ['id_ekskul', 'id_periode', 'id_siswa', 'predikat', 'keterangan', 'diisi_oleh', 'nama_pengisi'];
}
