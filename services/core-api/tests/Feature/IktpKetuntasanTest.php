<?php

namespace Tests\Feature;

use App\Models\MasterIndikator;
use App\Models\MasterMateri;
use App\Models\MasterPeriode;
use App\Services\IktpService;
use App\Services\RaporTerbit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Halaman IKTP & Ketuntasan: peta nilai IKTP efektif (seperti rapor), edit deskripsi oleh admin/guru pengampu,
 * rapikan awalan "Indikator N -", salinan mapel gabungan mengikuti asal, semester tetap hanya admin dengan alasan,
 * dan perubahan deskripsi ikut sidik rapor terbit.
 */
class IktpKetuntasanTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        MasterIndikator::create(['id_indikator' => 'IND-1', 'id_materi' => 'MTR-T', 'deskripsi' => 'Indikator 18 - Menyebutkan pembilang', 'urutan' => 1]);
        MasterIndikator::create(['id_indikator' => 'IND-2', 'id_materi' => 'MTR-T', 'deskripsi' => 'Membandingkan pecahan', 'urutan' => 2]);
        MasterIndikator::create(['id_indikator' => 'IND-3', 'id_materi' => 'MTR-T', 'deskripsi' => 'Indikator 1', 'urutan' => 3]);
    }

    private function petaQuery(): string
    {
        return '/api/iktp/peta?' . http_build_query(['id_periode' => 'PER-T', 'id_kelas' => 'KLS-A']);
    }

    public function test_rapikan_awalan_nomor(): void
    {
        $this->assertSame('Menyebutkan pembilang', IktpService::rapikan('Indikator 18 - Menyebutkan pembilang'));
        $this->assertSame('Membaca kata', IktpService::rapikan('indikator ke-2: membaca kata'));
        $this->assertSame('Menulis huruf', IktpService::rapikan('IKTP 3. Menulis huruf'));
        $this->assertNull(IktpService::rapikan('Membandingkan pecahan'));
        $this->assertNull(IktpService::rapikan('Indikator 1'));
        $this->assertTrue(IktpService::hanyaNomor('Indikator 1'));
    }

    public function test_peta_memakai_nilai_efektif_seperti_rapor(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        $meta = $this->sekolah->meta;
        $this->postJson('/api/nilai/batch', $meta + ['tanggal' => '2030-01-05', 'records' => [
            ['id_siswa' => 'SIS-1', 'nilai_indikator' => ['IND-1' => 60, 'IND-2' => 70]],
            ['id_siswa' => 'SIS-2', 'nilai_indikator' => ['IND-1' => 80]],
        ]])->assertOk();
        $asal = \App\Models\TransNilai::where('id_siswa', 'SIS-1')->value('id_nilai');
        $this->postJson('/api/remedial', ['id_nilai' => [$asal], 'opsi_tindakan' => 'Tes Ulang', 'tanggal_rencana' => '2030-01-08'])->assertOk();
        $this->postJson('/api/nilai/batch', $meta + ['tanggal' => '2030-01-09', 'tipe_nilai' => 'REMEDIAL', 'records' => [
            ['id_siswa' => 'SIS-1', 'nilai_indikator' => ['IND-1' => 75]],
        ]])->assertOk();

        $res = $this->getJson($this->petaQuery())->assertOk();
        $this->assertEquals(75, $res->json('nilai.IND-1.SIS-1')); // remedial menggantikan 60
        $this->assertEquals(80, $res->json('nilai.IND-1.SIS-2'));
        $ind = collect($res->json('materi.0.indikator'))->keyBy('id_indikator');
        $this->assertSame(2, $ind['IND-1']['dinilai']);
        $this->assertSame(2, $ind['IND-1']['tuntas']); // KKM 75
        $this->assertSame('Menyebutkan pembilang', $ind['IND-1']['rapi']);
        $this->assertTrue($ind['IND-3']['hanya_nomor']);
        $this->assertNull($ind['IND-1']['alasan_kunci']);
        $this->assertSame([1, 2, 3], $ind->pluck('nomor')->values()->all());
    }

    public function test_rapikan_pratinjau_lalu_terapkan_dan_menandai_rapor_berubah(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        $this->postJson('/api/nilai/batch', $this->sekolah->meta + ['tanggal' => '2030-01-05', 'records' => [['id_siswa' => 'SIS-1', 'nilai_indikator' => ['IND-1' => 80]]]])->assertOk();
        $sidikAwal = RaporTerbit::sidikKelas('KLS-A', 'PER-T', ['SIS-1'])['SIS-1'];

        $pra = $this->postJson('/api/iktp/rapikan', ['id_periode' => 'PER-T', 'id_kelas' => 'KLS-A'])->assertOk();
        $this->assertSame(['IND-1'], array_column($pra->json('ubah'), 'id_indikator'));
        $this->assertSame(['IND-3'], array_column($pra->json('hanya_nomor'), 'id_indikator'));
        $this->assertSame('Indikator 18 - Menyebutkan pembilang', MasterIndikator::find('IND-1')->deskripsi);
        // Pratinjau tidak mengubah sidik
        $this->assertSame($sidikAwal, RaporTerbit::sidikKelas('KLS-A', 'PER-T', ['SIS-1'])['SIS-1']);

        $this->postJson('/api/iktp/rapikan', ['id_periode' => 'PER-T', 'id_kelas' => 'KLS-A', 'terapkan' => true])->assertOk();
        $i = MasterIndikator::find('IND-1');
        $this->assertSame('Menyebutkan pembilang', $i->deskripsi);
        $this->assertNotNull($i->deskripsi_diubah_pada);
        $this->assertNotSame($sidikAwal, RaporTerbit::sidikKelas('KLS-A', 'PER-T', ['SIS-1'])['SIS-1']);
        // Nilai tetap terikat ke indikatornya
        $this->assertSame(1, DB::table('trans_nilai_indikator')->where('id_indikator', 'IND-1')->count());
    }

    public function test_salinan_mapel_gabungan_mengikuti_asal_dan_tidak_bisa_diedit(): void
    {
        MasterMateri::create(['id_materi' => 'MTR-SALIN', 'id_mapel' => 'MPL-B', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'id_kategori' => MasterMateri::find('MTR-T')->id_kategori, 'nama_materi' => 'Salinan', 'mat_S' => 1, 'mat_T' => 1, 'mat_N' => 1, 'mat_K' => 1, 'mat_M' => 1]);
        DB::table('master_indikator')->insert(['id_indikator' => 'IND-S', 'id_materi' => 'MTR-SALIN', 'id_indikator_sumber' => 'IND-2', 'deskripsi' => 'Membandingkan pecahan', 'urutan' => 1, 'aktif' => true]);

        Sanctum::actingAs($this->sekolah->admin);
        $this->putJson('/api/indikator/IND-S', ['deskripsi' => 'Teks lain'])->assertStatus(422);
        $this->putJson('/api/indikator/IND-2', ['deskripsi' => 'Membandingkan dua pecahan'])->assertOk();
        $this->assertSame('Membandingkan dua pecahan', MasterIndikator::find('IND-S')->deskripsi);
    }

    public function test_guru_mapel_lain_ditolak(): void
    {
        Sanctum::actingAs($this->sekolah->guruB);
        $this->putJson('/api/indikator/IND-2', ['deskripsi' => 'Ubahan'])->assertForbidden();
    }

    public function test_semester_tetap_hanya_admin_dengan_alasan(): void
    {
        MasterPeriode::where('id_periode', 'PER-T')->update(['terkunci' => true]);
        Sanctum::actingAs($this->sekolah->guruA);
        $this->putJson('/api/indikator/IND-2', ['deskripsi' => 'Ubahan guru'])->assertStatus(423);
        $res = $this->getJson($this->petaQuery())->assertOk();
        $this->assertNotNull($res->json('tertutup'));
        $this->assertNotNull(collect($res->json('materi.0.indikator'))->firstWhere('id_indikator', 'IND-2')['alasan_kunci']);

        Sanctum::actingAs($this->sekolah->admin);
        $this->putJson('/api/indikator/IND-2', ['deskripsi' => 'Ubahan admin'])->assertStatus(422);
        $this->putJson('/api/indikator/IND-2', ['deskripsi' => 'Ubahan admin', 'alasan' => 'Perbaikan salah ketik'])->assertOk();
        $this->assertSame('Ubahan admin', MasterIndikator::find('IND-2')->deskripsi);
        $this->assertDatabaseHas('log_aktivitas', ['aksi' => 'UBAH_IKTP_SEMESTER_TETAP']);
    }
}
