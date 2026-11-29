<?php

namespace Tests\Feature;

use App\Models\TransNilai;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Tab Penilaian di Pusat Rapor (GET /api/rapor/rekap-penilaian): nilai reguler siswa rombel beserta mapel, jenis,
 * materi, dan tanggal; remedial dihitung terpisah; hanya wali kelas, kepala sekolah, dan admin.
 */
class RekapPenilaianKelasTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
    }

    private function alamat(): string
    {
        return '/api/rapor/rekap-penilaian?' . http_build_query(['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T']);
    }

    public function test_wali_kelas_melihat_nilai_reguler_per_lembar_dan_remedial(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        $meta = $this->sekolah->meta;
        $this->postJson('/api/nilai/batch', $meta + ['tanggal' => '2030-01-05', 'records' => [['id_siswa' => 'SIS-1', 'nilai' => 40], ['id_siswa' => 'SIS-2', 'nilai' => 90]]])->assertOk();
        $this->postJson('/api/nilai/batch', $meta + ['tanggal' => '2030-01-12', 'records' => [['id_siswa' => 'SIS-2', 'nilai' => 80]]])->assertOk();
        $asal = TransNilai::where('id_siswa', 'SIS-1')->value('id_nilai');
        $this->postJson('/api/remedial', ['id_nilai' => [$asal], 'opsi_tindakan' => 'Tes Ulang', 'tanggal_rencana' => '2030-01-08'])->assertOk();
        $this->postJson('/api/nilai/batch', $meta + ['tanggal' => '2030-01-09', 'tipe_nilai' => 'REMEDIAL', 'records' => [['id_siswa' => 'SIS-1', 'nilai' => 80]]])->assertOk();

        $res = $this->getJson($this->alamat())->assertOk();
        $nilai = collect($res->json('nilai'));
        // Remedial tidak dihitung sebagai lembar
        $this->assertCount(3, $nilai);
        $this->assertEqualsCanonicalizing(['2030-01-05', '2030-01-12'], $nilai->pluck('tanggal')->unique()->values()->all());
        $this->assertSame(['SIS-2'], $nilai->where('tanggal', '2030-01-12')->pluck('id_siswa')->values()->all());
        $this->assertSame('MTR-T', $nilai->first()['id_materi']);
        $this->assertSame([['id_siswa' => 'SIS-1', 'id_mapel' => 'MPL-A', 'jumlah' => 1]], array_map(fn($r) => ['id_siswa' => $r['id_siswa'], 'id_mapel' => $r['id_mapel'], 'jumlah' => (int) $r['jumlah']], $res->json('remedial')));
        $this->assertSame(['JNS-T'], array_column($res->json('jenis'), 'id_jenis'));
    }

    public function test_hanya_wali_kelas_kepsek_admin(): void
    {
        Sanctum::actingAs($this->sekolah->guruB);
        $this->getJson($this->alamat())->assertForbidden();
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->getJson($this->alamat())->assertOk();
    }
}
