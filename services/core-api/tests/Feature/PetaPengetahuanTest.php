<?php

namespace Tests\Feature;

use App\Models\MasterIndikator;
use App\Models\MasterMateri;
use App\Models\PetaTema;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Peta Pengetahuan: filosofi → tema → cabang mapel → materi → IKTP, warna ketuntasan kelas berjenjang (pasangan
 * siswa × IKTP mencapai KKM), materi ke cabang yang memuat IKTP-nya lalu tema ditetapkan, materi tanpa cabang ke
 * "Belum masuk tema", IKTP nonaktif tidak tampil, dan lingkup guru.
 */
class PetaPengetahuanTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        MasterIndikator::create(['id_indikator' => 'IND-1', 'id_materi' => 'MTR-T', 'deskripsi' => 'Indikator 2 - Menyebutkan pembilang', 'urutan' => 1]);
        MasterIndikator::create(['id_indikator' => 'IND-2', 'id_materi' => 'MTR-T', 'deskripsi' => 'Membandingkan pecahan', 'urutan' => 2]);
        MasterIndikator::create(['id_indikator' => 'IND-4', 'id_materi' => 'MTR-T', 'deskripsi' => 'Lama', 'urutan' => 3, 'aktif' => false]);
        Model::unguarded(function () {
            MasterMateri::create(['id_materi' => 'MTR-2', 'nama_materi' => 'Desimal', 'id_mapel' => 'MPL-A', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'deskripsi_kompetensi' => 'Mengenal desimal']);
            MasterMateri::create(['id_materi' => 'MTR-IPA', 'nama_materi' => 'Tumbuhan', 'id_mapel' => 'MPL-B', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T']);
        });
        MasterIndikator::create(['id_indikator' => 'IND-3', 'id_materi' => 'MTR-2', 'deskripsi' => 'Membaca desimal', 'urutan' => 1]);

        $tema = fn(string $id, string $judul, string $status, array $tp) => PetaTema::create([
            'id_peta' => $id, 'judul' => $judul, 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'jumlah_minggu' => 2, 'status' => $status,
            'jaring' => PetaTema::normalJaring(['mapel' => [['id_mapel' => 'MPL-A', 'nama' => 'Matematika kebun', 'tp' => $tp, 'stes' => ['SAINS'], 'aset' => ['ALAM']]]]),
            'minggu' => [], 'pola' => [],
        ]);
        $tema('PT-DRAF', 'Pasar', 'DRAF', ['IND-2']);   // memuat IKTP MTR-T → MTR-T masuk sini walau draf
        $tema('PT-TETAP', 'Kebun', 'DISETUJUI', []);   // MTR-2 (IKTP tidak dimuat siapa pun) → tema ditetapkan
    }

    public function test_pohon_dan_ketuntasan_berjenjang(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        $this->postJson('/api/nilai/batch', $this->sekolah->meta + ['tanggal' => '2030-01-05', 'records' => [
            ['id_siswa' => 'SIS-1', 'nilai_indikator' => ['IND-1' => 80, 'IND-2' => 60]],
            ['id_siswa' => 'SIS-2', 'nilai_indikator' => ['IND-1' => 90, 'IND-2' => 50]],
            ['id_siswa' => 'SIS-3', 'nilai_indikator' => ['IND-1' => 40]],
        ]])->assertOk();

        $d = $this->getJson('/api/analitik/peta-pengetahuan?id_periode=PER-T')->assertOk()->json('data');
        $this->assertSame('KLS-A', $d['kelas']['id_kelas'], 'tanpa id_kelas: kelas pertama yang terjangkau');
        $s = collect($d['simpul'])->keyBy('id');

        $this->assertSame('Mencintai dan Memiliki Daerahnya', $s['akar']['label']);
        $this->assertSame('cabang:PT-DRAF:MPL-A', $s['materi:MTR-T']['induk'], 'cabang yang memuat IKTP materi diutamakan');
        $this->assertSame('cabang:PT-TETAP:MPL-A', $s['materi:MTR-2']['induk'], 'lalu tema yang ditetapkan');
        $this->assertSame('cabang:tanpa:MPL-B', $s['materi:MTR-IPA']['induk']);
        $this->assertSame('tema:tanpa', $s['cabang:tanpa:MPL-B']['induk']);
        $this->assertFalse($s->has('iktp:IND-4'), 'IKTP nonaktif tidak tampil');
        $this->assertSame('Menyebutkan pembilang', $s['iktp:IND-1']['label']);
        $this->assertSame('Mengenal desimal', $s['materi:MTR-2']['rincian']['tp']);
        $this->assertSame(['SAINS'], $s['materi:MTR-T']['rincian']['stes'], 'penanda efektif ikut cabang');

        // IND-1: 2 dari 3 tuntas (KKM 75) = 66,7% sebagian; IND-2: 0 dari 2 = rendah; IND-3 belum dinilai
        $this->assertSame(['tuntas' => 2, 'dinilai' => 3, 'persen' => 66.7, 'status' => 'sebagian', 'iktp' => 1], $s['iktp:IND-1']['ketuntasan']);
        $this->assertSame('rendah', $s['iktp:IND-2']['ketuntasan']['status']);
        $this->assertSame('belum', $s['iktp:IND-3']['ketuntasan']['status']);
        $this->assertEquals(['tuntas' => 2, 'dinilai' => 5, 'persen' => 40.0, 'status' => 'rendah', 'iktp' => 2], $s['materi:MTR-T']['ketuntasan']);
        $this->assertSame('belum', $s['tema:PT-TETAP']['ketuntasan']['status']);
        $this->assertEquals(['tuntas' => 2, 'dinilai' => 5, 'persen' => 40.0, 'status' => 'rendah', 'iktp' => 3], $s['akar']['ketuntasan']);

        $this->assertSame(2, $d['ringkas']['tema']);
        $this->assertSame(3, $d['ringkas']['materi']);
        $this->assertSame(1, $d['ringkas']['tanpa_tema']);
        $this->assertSame(['tuntas' => 0, 'sebagian' => 1, 'rendah' => 1, 'belum' => 1], $d['ringkas']['status']);
    }

    public function test_lingkup_guru_dan_siswa(): void
    {
        \App\Models\PengampuMapel::create(['id_periode' => 'PER-T', 'id_kelas' => 'KLS-B', 'id_mapel' => 'MPL-A', 'id_guru' => 'GR-B']);
        Sanctum::actingAs($this->sekolah->guruA);
        $d = $this->getJson('/api/analitik/peta-pengetahuan?id_periode=PER-T')->assertOk()->json('data');
        $this->assertSame(['KLS-A'], collect($d['daftar_kelas'])->pluck('id_kelas')->all());
        $this->getJson('/api/analitik/peta-pengetahuan?id_periode=PER-T&id_kelas=KLS-B')->assertForbidden();

        Sanctum::actingAs($this->sekolah->kepsek);
        $this->getJson('/api/analitik/peta-pengetahuan?id_periode=PER-T&id_kelas=KLS-B')->assertOk()->assertJsonPath('data.kelas.id_kelas', 'KLS-B');

        Sanctum::actingAs($this->sekolah->siswa);
        $this->getJson('/api/analitik/peta-pengetahuan?id_periode=PER-T')->assertForbidden();
    }
}
