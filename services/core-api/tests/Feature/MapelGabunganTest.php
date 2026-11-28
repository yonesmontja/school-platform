<?php

namespace Tests\Feature;

use App\Models\MasterIndikator;
use App\Models\MasterMateri;
use App\Models\Subject;
use App\Models\TransNilai;
use App\Models\TransRencanaRemedial;
use App\Models\User;
use App\Services\MapelGabungan;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Mapel gabungan (PJOK): kepala sekolah/admin mencentang materi mapel lain di lembar verifikasi; materi, indikator, dan
 * nilainya disalin menjadi milik PJOK (nilai proses, Input Nilai guru PJOK, rapor), tanpa mengurangi nilai di mapel asalnya.
 */
class MapelGabunganTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private const TANGGAL = '2030-02-11'; // Senin

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        \App\Models\PengaturanRapor::create(['id_periode' => 'PER-T', 'tanggal_rapor' => '2030-06-20', 'mode_kalkulasi' => '1']);
        Model::unguarded(function () {
            Subject::create(['id_mapel' => 'MPL-PJOK', 'nama_mapel' => 'PJOK', 'kelompok' => 'Wajib', 'kkm' => 75, 'id_guru' => 'GR-B']);
            MasterMateri::create(['id_materi' => 'MTR-BOLA', 'nama_materi' => 'Menjumlahkan skor sepak bola', 'id_mapel' => 'MPL-A', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T']);
            MasterIndikator::create(['id_indikator' => 'IND-BOLA', 'id_materi' => 'MTR-BOLA', 'deskripsi' => 'Menjumlahkan skor dua babak', 'urutan' => 1]);
            foreach ([['N1', 'MTR-T', 'SIS-1', 70], ['N2', 'MTR-BOLA', 'SIS-1', 90], ['N3', 'MTR-BOLA', 'SIS-2', 80]] as [$id, $materi, $siswa, $nilai]) {
                TransNilai::create(['id_nilai' => $id, 'tanggal' => self::TANGGAL, 'id_siswa' => $siswa, 'id_mapel' => 'MPL-A',
                    'id_periode' => 'PER-T', 'id_jenis' => 'JNS-T', 'id_materi' => $materi, 'id_kelas' => 'KLS-A', 'nilai' => $nilai]);
            }
        });
    }

    private function sebagai(User $u): static
    {
        Sanctum::actingAs($u);
        return $this;
    }

    private function centang(array $materi): \Illuminate\Testing\TestResponse
    {
        return $this->sebagai($this->sekolah->kepsek)->putJson('/api/mapel-gabungan/MPL-PJOK/materi', ['id_materi' => $materi]);
    }

    private function salinan(): MasterMateri
    {
        return MasterMateri::where('id_mapel', 'MPL-PJOK')->where('id_materi_sumber', 'MTR-BOLA')->firstOrFail();
    }

    private function nilaiPjok(): \Illuminate\Support\Collection
    {
        return TransNilai::where('id_mapel', 'MPL-PJOK')->orderBy('id_siswa')->get();
    }

    public function test_lembar_verifikasi_menyalin_materi_dan_nilai_pjok(): void
    {
        $s = $this->sekolah;
        // Lembar verifikasi: materi mapel lain dengan tanda usulan; materi PJOK sendiri tidak ikut
        $lembar = collect($this->sebagai($s->guruB)->getJson('/api/mapel-gabungan/MPL-PJOK/materi')->assertOk()
            ->assertJsonPath('boleh_ubah', false)->json('materi'))->keyBy('id_materi');
        $this->assertTrue($lembar['MTR-BOLA']['usulan']);
        $this->assertFalse($lembar['MTR-T']['usulan']);
        $this->assertFalse($lembar['MTR-BOLA']['dipilih']);
        $this->assertSame(2, $lembar['MTR-BOLA']['jumlah_nilai']);

        // Guru tidak boleh mencentang; kepala sekolah boleh, dan materi beserta nilainya langsung disalin
        $this->putJson('/api/mapel-gabungan/MPL-PJOK/materi', ['id_materi' => ['MTR-BOLA']])->assertForbidden();
        $this->centang(['MTR-BOLA'])->assertOk()->assertJsonPath('jumlah', 1)->assertJsonPath('salin.nilai_baru', 2);
        $this->assertDatabaseHas('mapel_sumber_materi', ['id_mapel' => 'MPL-PJOK', 'id_materi' => 'MTR-BOLA', 'disetujui_oleh' => $s->kepsek->id]);
        $salinan = $this->salinan();
        $this->assertSame('Menjumlahkan skor sepak bola', $salinan->nama_materi);
        $this->assertSame(['KLS-A', 'PER-T'], [$salinan->id_kelas, $salinan->id_periode]);
        $this->assertDatabaseHas('master_indikator', ['id_materi' => $salinan->id_materi, 'id_indikator_sumber' => 'IND-BOLA', 'deskripsi' => 'Menjumlahkan skor dua babak']);
        $pj = $this->nilaiPjok();
        $this->assertSame([90.0, 80.0], $pj->map(fn($n) => (float) $n->nilai)->all());
        $this->assertSame(['N2', 'N3'], $pj->pluck('id_nilai_sumber')->all());
        $this->assertTrue($pj->every(fn($n) => $n->ikut_sumber && $n->id_guru === 'GR-B' && substr($n->tanggal, 0, 10) === self::TANGGAL && $n->id_materi === $salinan->id_materi));
        // Salinan bukan calon sumber di lembar verifikasi
        $this->assertNull(collect($this->getJson('/api/mapel-gabungan/MPL-PJOK/materi')->json('materi'))->firstWhere('id_materi', $salinan->id_materi));

        // Input Nilai guru PJOK: materi salinan tampil dengan mapel asalnya
        $materi = $this->sebagai($s->guruB)->getJson('/api/nilai/materi?id_mapel=MPL-PJOK&id_kelas=KLS-A&id_periode=PER-T')->assertOk()->json('data');
        $this->assertSame([$salinan->id_materi], array_column($materi, 'id_materi'));
        $this->assertSame('Matematika', $materi[0]['sumber']['mapel']['nama_mapel']);

        // Data rapor: nilai PJOK tersimpan sendiri; nilai Matematika tetap utuh
        $per = collect($this->sebagai($s->kepsek)->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->json('nilai'))->groupBy('id_mapel');
        $this->assertCount(3, $per['MPL-A']);
        $this->assertSame([$salinan->id_materi, $salinan->id_materi], $per['MPL-PJOK']->pluck('id_materi')->all());

        // Nilai proses: siswa × materi PJOK, Ani 90 (tuntas KKM 75), materi menyebut mapel asal
        $np = $this->sebagai($s->guruA)->getJson('/api/mapel-gabungan/MPL-PJOK/nilai?id_kelas=KLS-A&id_periode=PER-T')->assertOk();
        $ani = collect($np->json('siswa'))->firstWhere('id_siswa', 'SIS-1');
        $this->assertEquals(90, $ani['rata']);
        $this->assertTrue($ani['tuntas']);
        $this->assertEquals(90, $ani['nilai'][$salinan->id_materi]);
        $this->assertSame('Matematika', $np->json('materi.0.mapel'));

        // Rekam jejak (buku induk) ikut menampilkan PJOK
        $rj = $this->sebagai($s->admin)->getJson('/api/siswa/SIS-1/rekam-jejak')->assertOk()->json('semester.0.mapel');
        $this->assertEquals(90, collect($rj)->firstWhere('id_mapel', 'MPL-PJOK')['rata']);

        // Menyelaraskan lagi tidak mengubah apa pun
        $this->assertSame(0, array_sum(MapelGabungan::selaraskan()));

        // Melepas centang (belum ada nilai milik PJOK sendiri): salinan materi & nilainya dihapus
        $this->centang([])->assertOk();
        $this->assertSame(0, $this->nilaiPjok()->count());
        $this->assertDatabaseMissing('master_materi', ['id_materi_sumber' => 'MTR-BOLA']);
        $this->assertSame(3, TransNilai::where('id_mapel', 'MPL-A')->count());
    }

    public function test_salinan_mengikuti_nilai_asal_sampai_diubah_guru_pjok(): void
    {
        $s = $this->sekolah;
        $this->centang(['MTR-BOLA'])->assertOk();
        $salinan = $this->salinan();

        // Guru Matematika mengubah nilai Ani lewat Input Nilai: salinan PJOK ikut berubah setelah respons
        $meta = ['id_kelas' => 'KLS-A', 'id_mapel' => 'MPL-A', 'id_periode' => 'PER-T', 'id_jenis' => 'JNS-T', 'id_materi' => 'MTR-BOLA', 'tanggal' => self::TANGGAL];
        $this->sebagai($s->guruA)->postJson('/api/nilai/batch', $meta + ['records' => [['id_siswa' => 'SIS-1', 'nilai' => 60], ['id_siswa' => 'SIS-2', 'nilai' => 80]]])->assertOk();
        $this->assertEquals(60, $this->nilaiPjok()->firstWhere('id_siswa', 'SIS-1')->nilai);

        // Salinan yang masih mengikuti asal tidak bisa dihapus satu per satu
        $budi = $this->nilaiPjok()->firstWhere('id_siswa', 'SIS-2');
        $this->sebagai($s->guruB)->deleteJson("/api/nilai/{$budi->id_nilai}")->assertStatus(422)->assertJsonFragment(['message' => 'Nilai ini salinan otomatis dari Matematika dan selalu mengikuti nilai di sana. Ubah nilainya bila perlu, atau minta kepala sekolah/admin melepas centang materinya di lembar verifikasi mapel gabungan.']);

        // Guru PJOK membuka lembar yang sama lalu mengubah nilai Budi: nilai Budi berhenti mengikuti asal, Ani tetap ikut
        $metaPj = ['id_mapel' => 'MPL-PJOK', 'id_materi' => $salinan->id_materi] + $meta;
        $lembar = collect($this->getJson('/api/nilai/students?' . http_build_query($metaPj))->assertOk()->json('students'))->keyBy('id_siswa');
        $this->assertEquals(60, $lembar['SIS-1']['nilai']);
        $this->postJson('/api/nilai/batch', $metaPj + ['records' => [['id_siswa' => 'SIS-1', 'nilai' => 60], ['id_siswa' => 'SIS-2', 'nilai' => 95]]])->assertOk();
        $pj = $this->nilaiPjok()->keyBy('id_siswa');
        $this->assertTrue($pj['SIS-1']->ikut_sumber);
        $this->assertFalse($pj['SIS-2']->ikut_sumber);

        // Perubahan berikutnya di Matematika: Ani ikut, Budi tetap nilai guru PJOK
        $this->sebagai($s->guruA)->postJson('/api/nilai/batch', $meta + ['records' => [['id_siswa' => 'SIS-1', 'nilai' => 70], ['id_siswa' => 'SIS-2', 'nilai' => 50]]])->assertOk();
        $pj = $this->nilaiPjok()->keyBy('id_siswa');
        $this->assertEquals(70, $pj['SIS-1']->nilai);
        $this->assertEquals(95, $pj['SIS-2']->nilai);
        $this->assertEquals(50, TransNilai::find('N3')->nilai);

        // Centang tidak bisa dilepas lagi karena sudah ada nilai milik guru PJOK
        $this->centang([])->assertStatus(422);
        $this->assertSame(2, $this->nilaiPjok()->count());

        // Nilai asal dihapus: salinan yang masih ikut ikut terhapus, yang sudah diubah guru PJOK tetap
        $this->sebagai($s->guruA)->deleteJson('/api/nilai/N2')->assertOk();
        $this->sebagai($s->guruA)->deleteJson('/api/nilai/N3')->assertOk();
        $this->assertSame(['SIS-2'], $this->nilaiPjok()->pluck('id_siswa')->all());
    }

    public function test_rantai_remedial_ikut_disalin(): void
    {
        Model::unguarded(function () {
            TransNilai::find('N3')->update(['nilai' => 60]);
            TransRencanaRemedial::create(['id_rencana' => 'RMD-1', 'id_nilai_asal' => 'N3', 'id_siswa' => 'SIS-2', 'id_mapel' => 'MPL-A',
                'opsi_tindakan' => 'Tes Ulang', 'tanggal_rencana' => '2030-02-12', 'status' => 'SELESAI', 'tanggal_selesai' => '2030-02-13']);
            TransNilai::create(['id_nilai' => 'N4', 'tanggal' => '2030-02-13', 'id_siswa' => 'SIS-2', 'id_mapel' => 'MPL-A', 'id_periode' => 'PER-T',
                'id_jenis' => 'JNS-T', 'id_materi' => 'MTR-BOLA', 'id_kelas' => 'KLS-A', 'nilai' => 75, 'tipe_nilai' => 'REMEDIAL', 'id_rencana' => 'RMD-1']);
        });
        $this->centang(['MTR-BOLA'])->assertOk()->assertJsonPath('salin.nilai_baru', 3);

        $rencana = TransRencanaRemedial::where('id_mapel', 'MPL-PJOK')->firstOrFail();
        $this->assertSame(['RMD-1', 'SELESAI', 'Tes Ulang'], [$rencana->id_rencana_sumber, $rencana->status, $rencana->opsi_tindakan]);
        $asli = TransNilai::where('id_mapel', 'MPL-PJOK')->where('id_nilai_sumber', 'N3')->firstOrFail();
        $remedial = TransNilai::where('id_mapel', 'MPL-PJOK')->where('id_nilai_sumber', 'N4')->firstOrFail();
        $this->assertSame([$asli->id_nilai, 'REMEDIAL'], [$rencana->id_nilai_asal, $remedial->tipe_nilai]);
        $this->assertSame($rencana->id_rencana, $remedial->id_rencana);

        // Nilai efektif PJOK = nilai efektif materi asal (nilai asli yang sudah diremedial tidak dihitung)
        $efektif = fn(string $mapel) => TransNilai::efektif()->where('id_mapel', $mapel)->where('id_materi', $mapel === 'MPL-A' ? 'MTR-BOLA' : $this->salinan()->id_materi)
            ->orderBy('id_siswa')->get()->map(fn($n) => [$n->id_siswa, $n->tipe_nilai, (float) $n->nilai])->all();
        $this->assertSame($efektif('MPL-A'), $efektif('MPL-PJOK'));
        $this->assertSame([['SIS-1', 'NORMAL', 90.0], ['SIS-2', 'REMEDIAL', 75.0]], $efektif('MPL-PJOK'));
        $this->assertSame(0, MapelGabungan::dataSendiri('MPL-PJOK', 'MTR-BOLA'));
    }

    public function test_menghapus_mapel_gabungan_ikut_menghapus_salinannya(): void
    {
        $this->centang(['MTR-BOLA'])->assertOk();
        $idSalinan = $this->salinan()->id_materi;
        $this->sebagai($this->sekolah->admin)->deleteJson('/api/subjects/MPL-PJOK')->assertOk();
        $this->assertDatabaseMissing('master_materi', ['id_materi' => $idSalinan]);
        $this->assertDatabaseMissing('master_indikator', ['id_materi' => $idSalinan]);
        $this->assertSame(0, TransNilai::where('id_materi', $idSalinan)->count());
        $this->assertSame(2, TransNilai::where('id_materi', 'MTR-BOLA')->count());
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
        $this->centang(['MTR-BOLA'])->assertOk();
        $this->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertJsonPath('ringkas.berubah', 1);
        $this->assertSame(2, DB::table('trans_nilai')->where('id_mapel', 'MPL-PJOK')->count());
    }
}
