<?php

namespace Tests\Feature;

use App\Models\TransJurnal;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Rincian Laporan STNKM satu siswa: nilai & jurnal lengkap, narasi jurnal sensitif disamarkan bagi yang tidak berhak. */
class LaporanStnkmSiswaTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        Sanctum::actingAs($this->sekolah->guruA);
        $this->postJson('/api/nilai/batch', $this->sekolah->meta + ['tanggal' => '2030-01-07', 'records' => [
            ['id_siswa' => 'SIS-1', 'nilai' => 80], ['id_siswa' => 'SIS-2', 'nilai' => 70],
        ]])->assertOk();
        Model::unguarded(function () {
            foreach ([['JR-1', false, 'Ani menolong teman yang jatuh.'], ['JR-2', true, 'Catatan keluarga Ani yang sensitif.']] as [$id, $sensitif, $narasi]) {
                TransJurnal::create(['id_jurnal' => $id, 'tanggal' => '2030-01-08', 'id_siswa' => 'SIS-1', 'id_kelas' => 'KLS-A', 'id_guru' => 'GR-A',
                    'narasi_kejadian' => $narasi, 'mode_dampak' => 'PISAH', 'sensitif' => $sensitif, 'val_S' => 3, 'dicatat_oleh' => $this->sekolah->guruA->id]);
            }
        });
    }

    private function rincian(string $siswa = 'SIS-1')
    {
        return $this->getJson('/api/laporan/stnkm/siswa?' . http_build_query(['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'id_siswa' => $siswa]));
    }

    public function test_rincian_memuat_nilai_dan_jurnal_satu_siswa_beserta_pengisi(): void
    {
        $res = $this->rincian()->assertOk();
        $this->assertSame('Ani', $res->json('students.0.nama_siswa'));
        $this->assertCount(1, $res->json('nilai'));
        $this->assertSame('Matematika', $res->json('nilai.0.mapel.nama_mapel'));
        $this->assertSame('Pecahan', $res->json('nilai.0.materi.nama_materi'));
        $this->assertSame('Guru A', $res->json('nilai.0.guru.nama_guru'));
        $this->assertCount(2, $res->json('jurnal'));
        $this->assertSame('Ani menolong teman yang jatuh.', $res->json('jurnal.0.narasi_kejadian'));
        // Penulis jurnal sensitif tetap bisa membaca
        $this->assertSame('Catatan keluarga Ani yang sensitif.', $res->json('jurnal.1.narasi_kejadian'));
    }

    public function test_narasi_sensitif_disamarkan_dan_siswa_luar_kelas_ditolak(): void
    {
        Sanctum::actingAs($this->sekolah->guruB);
        $res = $this->rincian()->assertOk();
        $this->assertSame('Ani menolong teman yang jatuh.', $res->json('jurnal.0.narasi_kejadian'));
        $this->assertNull($res->json('jurnal.1.narasi_kejadian'));
        $this->assertTrue($res->json('jurnal.1.tersembunyi'));
        // Skor jurnal tetap ada agar rekap tidak berubah
        $this->assertEquals(3, $res->json('jurnal.1.val_S'));

        $this->rincian('SIS-4')->assertStatus(404);
    }

    public function test_jurnal_dibatasi_ke_rentang_periode_dan_libur_ikut_semester_berjalan(): void
    {
        // PER-T = Genap 2029/2030 (bawaan mulai 7 Jan 2030); tambah semester sebelum & sesudahnya
        \App\Models\MasterPeriode::create(['id_periode' => 'PER-G', 'tahun_ajaran' => '2029/2030', 'semester' => 'Ganjil', 'status_aktif' => 'TUTUP']);
        \App\Models\MasterPeriode::create(['id_periode' => 'PER-N', 'tahun_ajaran' => '2030/2031', 'semester' => 'Ganjil', 'status_aktif' => 'TUTUP']);
        Model::unguarded(function () {
            foreach (['JR-LIBUR-DES' => '2029-12-28', 'JR-LIBUR-JUL' => '2030-07-01', 'JR-BERIKUT' => '2030-07-22'] as $id => $tgl) {
                TransJurnal::create(['id_jurnal' => $id, 'tanggal' => $tgl, 'id_siswa' => 'SIS-1', 'id_kelas' => 'KLS-A', 'id_guru' => 'GR-A',
                    'narasi_kejadian' => 'Catatan.', 'mode_dampak' => 'PISAH', 'sensitif' => false, 'val_K' => 2, 'dicatat_oleh' => $this->sekolah->guruA->id]);
            }
        });

        $per = \App\Models\MasterPeriode::find('PER-T');
        [$dari, $sampai] = $per->rentangJurnal();
        $this->assertSame('2030-01-07', $dari);
        $this->assertSame(\App\Models\MasterPeriode::find('PER-N')->rentang()[0]->copy()->subDay()->toDateString(), $sampai);
        // Periode paling awal tanpa batas bawah, paling akhir tanpa batas atas
        $this->assertNull(\App\Models\MasterPeriode::find('PER-G')->rentangJurnal()[0]);
        $this->assertNull(\App\Models\MasterPeriode::find('PER-N')->rentangJurnal()[1]);

        $harap = ['JR-1', 'JR-2', 'JR-LIBUR-JUL'];
        $this->assertEqualsCanonicalizing($harap, array_column($this->rincian()->assertOk()->json('jurnal'), 'id_jurnal'));
        $laporan = $this->getJson('/api/laporan/stnkm?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->json('jurnal');
        $this->assertCount(3, $laporan);
        $this->assertEqualsCanonicalizing(['2030-01-08', '2030-01-08', '2030-07-01'], array_map(fn($j) => substr($j['tanggal'], 0, 10), $laporan));
        $dasbor = $this->getJson('/api/dashboard?id_periode=PER-T&id_kelas=KLS-A')->assertOk()->json('jurnal');
        $this->assertCount(3, $dasbor);
        // Libur Desember milik semester Ganjil sebelumnya
        $ganjil = $this->getJson('/api/dashboard?id_periode=PER-G&id_kelas=KLS-A')->assertOk()->json('jurnal');
        $this->assertSame(['2029-12-28'], array_map(fn($j) => substr($j['tanggal'], 0, 10), $ganjil));
    }
}
