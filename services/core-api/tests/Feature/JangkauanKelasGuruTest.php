<?php

namespace Tests\Feature;

use App\Models\MasterOrtu;
use App\Models\MasterWali;
use App\Models\PengampuMapel;
use App\Models\Student;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * HIGH-6: guru hanya melihat data penuh kelas yang diampu + kelas binaan; data orang tua/wali hanya untuk pengelola
 * dan wali kelas (keluarga siswa binaannya). Kelas lain yang diminta satu per satu hanya berupa daftar nama.
 */
class JangkauanKelasGuruTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        // Pembagian mengajar: MPL-A di KLS-B diampu Guru B, MPL-B di KLS-A diampu Guru B
        // → Guru A hanya mengampu di KLS-A (juga kelas binaannya).
        PengampuMapel::create(['id_periode' => 'PER-T', 'id_kelas' => 'KLS-B', 'id_mapel' => 'MPL-A', 'id_guru' => 'GR-B']);
        PengampuMapel::create(['id_periode' => 'PER-T', 'id_kelas' => 'KLS-A', 'id_mapel' => 'MPL-B', 'id_guru' => 'GR-B']);
        MasterOrtu::create(['id_ortu' => 'ORT-1', 'nama_ayah' => 'Ayah Satu', 'no_wa' => '0811111']);
        MasterOrtu::create(['id_ortu' => 'ORT-4', 'nama_ayah' => 'Ayah Empat', 'no_wa' => '0814444']);
        MasterWali::create(['id_wali' => 'WAL-4', 'nama_wali' => 'Wali Empat', 'no_wa' => '0819999']);
        Student::whereKey('SIS-1')->update(['id_ortu' => 'ORT-1', 'jalan_siswa' => 'Jalan Rahasia 1']);
        Student::whereKey('SIS-4')->update(['id_ortu' => 'ORT-4', 'id_wali' => 'WAL-4', 'jalan_siswa' => 'Jalan Rahasia 4']);
    }

    private function sebagai(User $u): static
    {
        Sanctum::actingAs($u);
        return $this;
    }

    public function test_kelas_terjangkau_guru_adalah_diampu_dan_binaan(): void
    {
        $s = $this->sekolah;
        $this->assertSame(['KLS-A'], $s->guruA->kelasTerjangkau());
        $this->assertEqualsCanonicalizing(['KLS-A', 'KLS-B'], $s->guruB->fresh()->kelasTerjangkau());
        $this->assertNull($s->kepsek->kelasTerjangkau());
        $this->sebagai($s->guruA)->getJson('/api/me')->assertOk()->assertJsonPath('data.kelas_terjangkau', ['KLS-A']);
    }

    public function test_daftar_siswa_guru_hanya_kelas_terjangkau(): void
    {
        $s = $this->sekolah;
        $ids = collect($this->sebagai($s->guruA)->getJson('/api/students')->assertOk()->json('data'))->pluck('id_siswa')->sort()->values()->all();
        $this->assertSame(['SIS-1', 'SIS-2', 'SIS-3'], $ids);

        $semua = collect($this->sebagai($s->admin)->getJson('/api/students')->assertOk()->json('data'))->pluck('id_siswa');
        $this->assertCount(4, $semua);
    }

    public function test_kelas_lain_hanya_daftar_nama(): void
    {
        $data = $this->sebagai($this->sekolah->guruA)->getJson('/api/students?id_kelas=KLS-B')->assertOk()->json('data');
        $this->assertSame('SIS-4', $data[0]['id_siswa']);
        $this->assertSame('Dodi', $data[0]['nama_siswa']);
        foreach (['jalan_siswa', 'id_ortu', 'id_wali', 'no_wa', 'tgl_lahir', 'nisn', 'foto_url'] as $kolom) {
            $this->assertArrayNotHasKey($kolom, $data[0], "Kolom $kolom tidak boleh dikirim untuk kelas di luar jangkauan");
        }
        // Kelas sendiri tetap lengkap
        $milik = $this->getJson('/api/students?id_kelas=KLS-A')->assertOk()->json('data');
        $this->assertArrayHasKey('jalan_siswa', $milik[0]);
    }

    public function test_master_data_ortu_wali_dibatasi(): void
    {
        $s = $this->sekolah;
        $res = $this->sebagai($s->guruA)->getJson('/api/students/master-data')->assertOk();
        $this->assertSame(['ORT-1'], collect($res->json('ortu'))->pluck('id_ortu')->all());
        $this->assertSame([], $res->json('wali'));

        $res = $this->sebagai($s->kepsek)->getJson('/api/students/master-data')->assertOk();
        $this->assertCount(2, $res->json('ortu'));
        $this->assertCount(1, $res->json('wali'));
    }

    public function test_dasbor_guru_dibatasi(): void
    {
        $s = $this->sekolah;
        $res = $this->sebagai($s->guruA)->getJson('/api/dashboard?id_periode=PER-T')->assertOk();
        $this->assertSame(['KLS-A'], collect($res->json('classes'))->pluck('id_kelas')->all());
        $this->assertNotContains('SIS-4', collect($res->json('students'))->pluck('id_siswa')->all());

        $this->getJson('/api/dashboard?id_periode=PER-T&id_kelas=KLS-B')->assertForbidden();
        $this->sebagai($s->kepsek)->getJson('/api/dashboard?id_periode=PER-T&id_kelas=KLS-B')->assertOk();
    }

    public function test_laporan_stnkm_guru_dibatasi(): void
    {
        $s = $this->sekolah;
        $this->sebagai($s->guruA)->getJson('/api/laporan/stnkm?id_periode=PER-T&id_kelas=KLS-B')->assertForbidden();
        $this->getJson('/api/laporan/stnkm/siswa?id_periode=PER-T&id_kelas=KLS-B&id_siswa=SIS-4')->assertForbidden();
        $this->getJson('/api/laporan/stnkm?id_periode=PER-T&id_kelas=KLS-A')->assertOk();
        $this->sebagai($s->guruB)->getJson('/api/laporan/stnkm?id_periode=PER-T&id_kelas=KLS-A')->assertOk();
    }
}
