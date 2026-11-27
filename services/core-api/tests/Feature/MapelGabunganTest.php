<?php

namespace Tests\Feature;

use App\Models\MasterMateri;
use App\Models\Subject;
use App\Models\TransNilai;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Mapel gabungan (PJOK): kepala sekolah/admin mencentang materi mapel lain di lembar verifikasi; nilai materi itu menjadi
 * nilai proses & nilai rapor PJOK, tanpa mengurangi nilai di mapel asalnya.
 */
class MapelGabunganTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        Model::unguarded(function () {
            Subject::create(['id_mapel' => 'MPL-PJOK', 'nama_mapel' => 'PJOK', 'kelompok' => 'Wajib', 'kkm' => 75, 'id_guru' => 'GR-B']);
            MasterMateri::create(['id_materi' => 'MTR-BOLA', 'nama_materi' => 'Menjumlahkan skor sepak bola', 'id_mapel' => 'MPL-A', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T']);
            foreach ([['N1', 'MTR-T', 70], ['N2', 'MTR-BOLA', 90], ['N3', 'MTR-BOLA', 80]] as [$id, $materi, $nilai]) {
                TransNilai::create(['id_nilai' => $id, 'tanggal' => '2030-02-10', 'id_siswa' => 'SIS-1', 'id_mapel' => 'MPL-A',
                    'id_periode' => 'PER-T', 'id_jenis' => 'JNS-T', 'id_materi' => $materi, 'id_kelas' => 'KLS-A', 'nilai' => $nilai]);
            }
        });
    }

    private function sebagai(User $u): static
    {
        Sanctum::actingAs($u);
        return $this;
    }

    public function test_lembar_verifikasi_dan_nilai_rapor_pjok(): void
    {
        $s = $this->sekolah;
        // Lembar verifikasi: materi mapel lain dengan tanda usulan; materi PJOK sendiri tidak ikut
        $lembar = collect($this->sebagai($s->guruB)->getJson('/api/mapel-gabungan/MPL-PJOK/materi')->assertOk()
            ->assertJsonPath('boleh_ubah', false)->json('materi'))->keyBy('id_materi');
        $this->assertTrue($lembar['MTR-BOLA']['usulan']);
        $this->assertFalse($lembar['MTR-T']['usulan']);
        $this->assertFalse($lembar['MTR-BOLA']['dipilih']);
        $this->assertSame(2, $lembar['MTR-BOLA']['jumlah_nilai']);

        // Guru tidak boleh mencentang; kepala sekolah boleh
        $this->putJson('/api/mapel-gabungan/MPL-PJOK/materi', ['id_materi' => ['MTR-BOLA']])->assertForbidden();
        $this->sebagai($s->kepsek)->putJson('/api/mapel-gabungan/MPL-PJOK/materi', ['id_materi' => ['MTR-BOLA']])->assertOk()->assertJsonPath('jumlah', 1);
        $this->assertDatabaseHas('mapel_sumber_materi', ['id_mapel' => 'MPL-PJOK', 'id_materi' => 'MTR-BOLA', 'disetujui_oleh' => $s->kepsek->id]);
        $this->assertTrue(collect($this->getJson('/api/mapel-gabungan/MPL-PJOK/materi')->json('materi'))->firstWhere('id_materi', 'MTR-BOLA')['dipilih']);

        // Data rapor: nilai materi bola juga tercatat sebagai nilai PJOK; nilai Matematika tetap utuh
        $per = collect($this->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->json('nilai'))->groupBy('id_mapel');
        $this->assertCount(3, $per['MPL-A']);
        $this->assertSame(['MTR-BOLA', 'MTR-BOLA'], $per['MPL-PJOK']->pluck('id_materi')->all());
        $this->assertSame('MPL-A', $per['MPL-PJOK'][0]['sumber_mapel']);

        // Nilai proses: siswa × materi sumber, rata-rata 85 (tuntas KKM 75)
        $np = $this->sebagai($s->guruA)->getJson('/api/mapel-gabungan/MPL-PJOK/nilai?id_kelas=KLS-A&id_periode=PER-T')->assertOk();
        $ani = collect($np->json('siswa'))->firstWhere('id_siswa', 'SIS-1');
        $this->assertEquals(85, $ani['rata']);
        $this->assertTrue($ani['tuntas']);
        $this->assertEquals(85, $ani['nilai']['MTR-BOLA']);
        $this->assertSame('MTR-BOLA', $np->json('materi.0.id_materi'));

        // Rekam jejak (buku induk) ikut menampilkan PJOK
        $rj = $this->sebagai($s->admin)->getJson('/api/siswa/SIS-1/rekam-jejak')->assertOk()->json('semester.0.mapel');
        $this->assertEquals(85, collect($rj)->firstWhere('id_mapel', 'MPL-PJOK')['rata']);

        // Melepas centang: PJOK kembali tanpa nilai
        $this->putJson('/api/mapel-gabungan/MPL-PJOK/materi', ['id_materi' => []])->assertOk();
        $this->assertNotContains('MPL-PJOK', collect($this->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->json('nilai'))->pluck('id_mapel')->all());
    }

    public function test_materi_sendiri_ditolak_dan_portal_dilarang(): void
    {
        $s = $this->sekolah;
        Model::unguarded(fn() => MasterMateri::create(['id_materi' => 'MTR-PJ', 'nama_materi' => 'Lari', 'id_mapel' => 'MPL-PJOK', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T']));
        $this->sebagai($s->admin)->putJson('/api/mapel-gabungan/MPL-PJOK/materi', ['id_materi' => ['MTR-PJ']])->assertStatus(422);
        $this->sebagai($s->siswa)->getJson('/api/mapel-gabungan/MPL-PJOK/materi')->assertForbidden();
    }

    public function test_lembar_verifikasi_menandai_rapor_terbit_berubah(): void
    {
        $s = $this->sekolah;
        $kiriman = ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'mode_kalkulasi' => '1', 'tanggal_rapor' => '2030-06-20',
            'siswa' => [['id_siswa' => 'SIS-1', 'rata_umum' => 80, 'mapel' => [['nama' => 'Matematika', 'kkm' => 75, 'nilai' => 80]]]]];
        $this->sebagai($s->guruA)->postJson('/api/rapor/terbit', $kiriman)->assertOk();
        $this->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertJsonPath('ringkas.berubah', 0);
        $this->sebagai($s->kepsek)->putJson('/api/mapel-gabungan/MPL-PJOK/materi', ['id_materi' => ['MTR-BOLA']])->assertOk();
        $this->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertJsonPath('ringkas.berubah', 1);
    }
}
