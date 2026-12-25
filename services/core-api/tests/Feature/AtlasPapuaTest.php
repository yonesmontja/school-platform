<?php

namespace Tests\Feature;

use App\Models\MasterMateri;
use App\Models\MasterSuku;
use App\Models\Student;
use App\Support\AtlasPapua;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Atlas Papua: pohon 6 provinsi / 42 kabupaten / 14 distrik Nabire, isi diisi kepsek/admin saja, jumlah siswa per suku
 * disembunyikan bila < 5, tautan materi bertanda Aset & Peta Tema terselesaikan, dan siswa tidak bisa membuka.
 */
class AtlasPapuaTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        MasterSuku::create(['id_suku' => 'SK-A', 'nama_suku' => 'Suku A']);
        MasterSuku::create(['id_suku' => 'SK-B', 'nama_suku' => 'Suku B']);
        Model::unguarded(function () {
            Student::whereIn('id_siswa', ['SIS-1', 'SIS-2', 'SIS-3', 'SIS-4'])->update(['id_suku' => 'SK-A']);
            foreach (['SIS-5', 'SIS-6'] as $id) Student::create(['id_siswa' => $id, 'nama_siswa' => $id, 'id_kelas' => 'KLS-A', 'id_suku' => 'SK-A']);
            Student::create(['id_siswa' => 'SIS-7', 'nama_siswa' => 'Tujuh', 'id_kelas' => 'KLS-B', 'id_suku' => 'SK-B']);
            MasterMateri::where('id_materi', 'MTR-T')->update(['tag_aset' => ['ALAM'], 'tag_stes' => ['SAINS']]);
        });
    }

    public function test_pohon_wilayah(): void
    {
        $w = collect(AtlasPapua::wilayah());
        $this->assertSame(6, $w->where('tingkat', 'provinsi')->count());
        $this->assertSame(42, $w->where('tingkat', 'kabupaten')->count());
        $this->assertSame(14, $w->where('tingkat', 'distrik')->count());
        $this->assertSame(8, $w->where('induk', 'prov:PAPUA_TENGAH')->count());
        $this->assertSame('prov:PAPUA_TENGAH', $w->firstWhere('kode', 'kab:Nabire')['induk']);
    }

    public function test_isi_kepsek_jumlah_suku_dan_akses(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        $this->putJson('/api/atlas-papua/kab:Nabire', ['budaya' => 'x'])->assertForbidden();
        $d = $this->getJson('/api/atlas-papua')->assertOk()->json('data');
        $this->assertFalse($d['boleh_ubah']);
        $suku = collect($d['suku'])->keyBy('id_suku');
        $this->assertSame(6, $suku['SK-A']['jumlah']);
        $this->assertNull($suku['SK-B']['jumlah'], '1 siswa: disembunyikan');
        $this->assertTrue($suku['SK-B']['sedikit']);

        Sanctum::actingAs($this->sekolah->kepsek);
        $pil = $this->getJson('/api/atlas-papua/pilihan')->assertOk()->json('data');
        $this->assertSame(['MTR-T'], collect($pil['materi'])->pluck('id_materi')->all(), 'hanya materi bertanda Aset');

        $this->putJson('/api/atlas-papua/kab:Nabire', [
            'suku' => [['id_suku' => 'SK-A', 'nama' => 'Suku A'], ['id_suku' => 'SK-B', 'nama' => 'Suku B'], ['nama' => 'Suku Pesisir']],
            'bahasa' => ['Bahasa X', ' ', 'Bahasa X'],
            'potensi_alam' => 'Hutan sagu dan pesisir.',
            'materi' => ['MTR-T'],
        ])->assertOk();
        $this->putJson('/api/atlas-papua/kab:Tidak Ada', ['budaya' => 'x'])->assertNotFound();

        $nab = collect($this->getJson('/api/atlas-papua')->json('data.wilayah'))->firstWhere('kode', 'kab:Nabire');
        $this->assertSame(['Bahasa X'], $nab['isi']['bahasa']);
        $this->assertSame([6, null, null], array_column($nab['isi']['suku'], 'jumlah_siswa'));
        $this->assertSame('Pecahan', $nab['isi']['materi'][0]['nama_materi']);
        $this->assertSame(['ALAM'], $nab['isi']['materi'][0]['aset']);

        Sanctum::actingAs($this->sekolah->siswa);
        $this->getJson('/api/atlas-papua')->assertForbidden();
    }
}
