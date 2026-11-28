<?php

namespace Tests\Feature;

use App\Models\MasterIndikator;
use App\Models\TransNilai;
use App\Models\TransNilaiIndikator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * STNKM per IKTP: pada materi ber-IKTP, metode manual mengisi poin S, T, N, K, M per indikator.
 * Nilai IKTP = rata-rata kelima poinnya; poin materi = rata-rata poin IKTP per dimensi; nilai materi = rata-rata nilai IKTP.
 */
class StnkmPerIndikatorTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        MasterIndikator::create(['id_indikator' => 'IND-1', 'id_materi' => 'MTR-T', 'deskripsi' => 'Menyebutkan pembilang', 'urutan' => 1]);
        MasterIndikator::create(['id_indikator' => 'IND-2', 'id_materi' => 'MTR-T', 'deskripsi' => 'Membandingkan pecahan', 'urutan' => 2]);
        MasterIndikator::create(['id_indikator' => 'IND-3', 'id_materi' => 'MTR-T', 'deskripsi' => 'Mengurutkan pecahan', 'urutan' => 3]);
        Sanctum::actingAs($this->sekolah->guruA);
    }

    private function simpan(array $records, array $tambahan = [])
    {
        return $this->postJson('/api/nilai/batch', array_merge($this->sekolah->meta + ['tanggal' => '2030-01-05', 'metode_stnkm' => 'MANUAL', 'records' => $records], $tambahan));
    }

    private function p(int $s, int $t, int $n, int $k, int $m): array
    {
        return ['S' => $s, 'T' => $t, 'N' => $n, 'K' => $k, 'M' => $m];
    }

    public function test_poin_materi_rata_rata_poin_iktp_dan_nilai_konsisten(): void
    {
        // IKTP 3 belum dinilai: dihitung dari IKTP yang terisi saja
        $this->simpan([['id_siswa' => 'SIS-1', 'nilai' => 10, 'poin_indikator' => [
            'IND-1' => $this->p(80, 70, 90, 80, 80),
            'IND-2' => $this->p(70, 80, 70, 60, 70),
        ]]])->assertOk();

        $n = TransNilai::first();
        $this->assertSame('MANUAL', $n->metode_stnkm);
        $this->assertEquals(75, $n->nilai);
        $this->assertEquals([75, 75, 80, 70, 75], [$n->poin_S, $n->poin_T, $n->poin_N, $n->poin_K, $n->poin_M]);

        $ind = TransNilaiIndikator::orderBy('id_indikator')->get();
        $this->assertEquals([80, 70], $ind->pluck('nilai')->all());
        $this->assertEquals(70, $ind[0]->poin_T);

        $res = $this->getJson('/api/nilai/students?' . http_build_query($this->sekolah->meta + ['tanggal' => '2030-01-05']))->assertOk();
        $siswa = collect($res->json('students'))->firstWhere('id_siswa', 'SIS-1');
        $this->assertEquals($this->p(70, 80, 70, 60, 70), $siswa['poin_indikator']['IND-2']);
        $this->assertEquals(['IND-1' => 80, 'IND-2' => 70], $siswa['nilai_indikator']);
    }

    public function test_manual_dengan_iktp_wajib_poin_per_iktp_lengkap(): void
    {
        // Nilai IKTP tanpa poin per IKTP ditolak pada metode manual
        $this->simpan([['id_siswa' => 'SIS-1', 'nilai_indikator' => ['IND-1' => 80], 'poin_S' => 80]])->assertUnprocessable();
        // Poin per IKTP harus lengkap kelimanya
        $this->simpan([['id_siswa' => 'SIS-1', 'poin_indikator' => ['IND-1' => ['S' => 80, 'T' => 70]]]])->assertUnprocessable();
        // Poin per IKTP hanya untuk metode manual
        $this->simpan([['id_siswa' => 'SIS-1', 'poin_indikator' => ['IND-1' => $this->p(80, 80, 80, 80, 80)]]], ['metode_stnkm' => 'OTOMATIS'])->assertUnprocessable();
        $this->assertSame(0, TransNilai::count());
    }

    public function test_otomatis_menyimpan_poin_iktp_dari_bobot_tanpa_mengubah_poin_materi(): void
    {
        $this->simpan([['id_siswa' => 'SIS-1', 'nilai_indikator' => ['IND-1' => 80, 'IND-2' => 60]]], ['metode_stnkm' => 'OTOMATIS'])->assertOk();

        $n = TransNilai::first();
        $ind = TransNilaiIndikator::all();
        $this->assertNotNull($ind[0]->poin_S);
        // Rata-rata poin IKTP per dimensi sama dengan poin materi (nilai x bobot bersifat linear)
        foreach (['S', 'T', 'N', 'K', 'M'] as $d) {
            $this->assertEqualsWithDelta($n->{"poin_{$d}"}, $ind->avg("poin_{$d}"), 0.011);
        }
    }

    public function test_remedial_manual_per_iktp_memakai_poin_asal_untuk_iktp_tuntas(): void
    {
        $this->simpan([['id_siswa' => 'SIS-1', 'poin_indikator' => [
            'IND-1' => $this->p(90, 90, 90, 90, 90),
            'IND-2' => $this->p(40, 40, 40, 40, 40),
        ]]])->assertOk();
        $asal = TransNilai::value('id_nilai');
        $this->postJson('/api/remedial', ['id_nilai' => [$asal], 'opsi_tindakan' => 'Tes Ulang', 'tanggal_rencana' => '2030-01-08'])->assertOk();

        $this->postJson('/api/nilai/batch', $this->sekolah->meta + ['tanggal' => '2030-01-09', 'metode_stnkm' => 'MANUAL', 'tipe_nilai' => 'REMEDIAL', 'records' => [
            ['id_siswa' => 'SIS-1', 'poin_indikator' => ['IND-2' => $this->p(80, 70, 80, 90, 80)]],
        ]])->assertOk();

        $r = TransNilai::where('tipe_nilai', 'REMEDIAL')->first();
        $this->assertEquals(85, $r->nilai);
        $this->assertEquals([85, 80, 85, 90, 85], [$r->poin_S, $r->poin_T, $r->poin_N, $r->poin_K, $r->poin_M]);
        $this->assertSame(['IND-2'], $r->nilaiIndikator()->pluck('id_indikator')->all());
    }
}
