<?php

namespace Tests\Feature;

use App\Models\MasterIndikator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Tabel Materi (GET /api/materi) membawa ringkasan penilaian per materi: jumlah lembar, penilaian terakhir,
 * cakupan siswa rombel, cakupan IKTP, dan remedial.
 */
class RingkasanPenilaianMateriTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        MasterIndikator::create(['id_indikator' => 'IND-1', 'id_materi' => 'MTR-T', 'deskripsi' => 'Menyebutkan pembilang', 'urutan' => 1]);
        MasterIndikator::create(['id_indikator' => 'IND-2', 'id_materi' => 'MTR-T', 'deskripsi' => 'Membandingkan pecahan', 'urutan' => 2]);
        Sanctum::actingAs($this->sekolah->guruA);
    }

    private function ringkasan(): array
    {
        $res = $this->getJson('/api/materi')->assertOk();
        return collect($res->json('data'))->firstWhere('id_materi', 'MTR-T')['penilaian'];
    }

    public function test_belum_dinilai(): void
    {
        $p = $this->ringkasan();
        $this->assertSame(0, $p['lembar']);
        $this->assertNull($p['terakhir']);
        $this->assertSame(0, $p['siswa_dinilai']);
        $this->assertGreaterThan(0, $p['jumlah_siswa']);
        $this->assertSame([0, 0], array_column($p['iktp'], 'siswa'));
    }

    public function test_nilai_tanpa_iktp_lalu_per_iktp_dan_lembar_terakhir(): void
    {
        $meta = $this->sekolah->meta;
        // Lembar lama tanpa IKTP
        $this->postJson('/api/nilai/batch', $meta + ['tanggal' => '2030-01-05', 'records' => [['id_siswa' => 'SIS-1', 'nilai' => 70]]])->assertOk();
        $p = $this->ringkasan();
        $this->assertSame(1, $p['lembar']);
        $this->assertSame(1, $p['siswa_dinilai']);
        $this->assertSame(0, $p['siswa_iktp']);

        // Lembar berikutnya per IKTP (hanya IKTP 1)
        $this->postJson('/api/nilai/batch', $meta + ['tanggal' => '2030-01-09', 'records' => [
            ['id_siswa' => 'SIS-1', 'nilai_indikator' => ['IND-1' => 80]],
            ['id_siswa' => 'SIS-2', 'nilai_indikator' => ['IND-1' => 60]],
        ]])->assertOk();
        $p = $this->ringkasan();
        $this->assertSame(2, $p['lembar']);
        $this->assertSame('2030-01-09', substr($p['terakhir']['tanggal'], 0, 10));
        $this->assertSame($meta['id_jenis'], $p['terakhir']['id_jenis']);
        $this->assertSame(2, $p['siswa_dinilai']);
        $this->assertSame(2, $p['siswa_iktp']);
        $this->assertSame([['IND-1', 1, 2], ['IND-2', 2, 0]], array_map(fn($i) => [$i['id_indikator'], $i['nomor'], $i['siswa']], $p['iktp']));
    }

    public function test_remedial_dan_rencana_terbuka(): void
    {
        $this->postJson('/api/nilai/batch', $this->sekolah->meta + ['tanggal' => '2030-01-05', 'records' => [['id_siswa' => 'SIS-1', 'nilai' => 40]]])->assertOk();
        $asal = \App\Models\TransNilai::value('id_nilai');
        $this->postJson('/api/remedial', ['id_nilai' => [$asal], 'opsi_tindakan' => 'Tes Ulang', 'tanggal_rencana' => '2030-01-08'])->assertOk();
        $p = $this->ringkasan();
        $this->assertSame(0, $p['remedial']);
        $this->assertSame(1, $p['rencana_terbuka']);
    }
}
