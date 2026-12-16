<?php

namespace Tests\Feature;

use App\Models\Atp;
use App\Models\AtpBaris;
use App\Models\CapaianPembelajaran;
use App\Models\MasterIndikator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * UR-44 Keselarasan PBPM ↔ kurikulum nasional: minggu tema menandai TP/IKTP (hanya TP cabang spider web), lalu laporan
 * per kelas × semester memetakan IKTP yang dicapai lewat tema ke elemen CP (lewat baris ATP) beserta ketuntasannya.
 */
class PbpmNasionalTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        MasterIndikator::create(['id_indikator' => 'IND-1', 'id_materi' => 'MTR-T', 'deskripsi' => 'Membandingkan pecahan', 'urutan' => 1]);
        MasterIndikator::create(['id_indikator' => 'IND-2', 'id_materi' => 'MTR-T', 'deskripsi' => 'Menjumlahkan pecahan', 'urutan' => 2]);
        CapaianPembelajaran::create(['id_cp' => 'CP-1', 'id_mapel' => 'MPL-A', 'fase' => 'B', 'elemen' => 'Bilangan', 'teks' => 'Peserta didik memahami pecahan', 'urutan' => 1]);
        CapaianPembelajaran::create(['id_cp' => 'CP-2', 'id_mapel' => 'MPL-A', 'fase' => 'B', 'elemen' => 'Pengukuran', 'teks' => 'Peserta didik mengukur', 'urutan' => 2]);
        Atp::create(['id_atp' => 'ATP-1', 'judul' => 'ATP Matematika', 'id_mapel' => 'MPL-A', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'status' => 'DISETUJUI']);
        AtpBaris::create(['id_atp' => 'ATP-1', 'urutan' => 1, 'id_cp' => 'CP-1', 'id_materi' => 'MTR-T', 'id_indikator' => 'IND-1']);
        AtpBaris::create(['id_atp' => 'ATP-1', 'urutan' => 2, 'id_cp' => 'CP-1', 'id_materi' => 'MTR-T', 'id_indikator' => 'IND-2']);
    }

    public function test_minggu_tema_menandai_tp_cabang_dan_laporan_memetakan_ke_cp(): void
    {
        $s = $this->sekolah;
        Sanctum::actingAs($s->kepsek);
        $peta = $this->postJson('/api/perangkat-ajar/tema', [
            'judul' => 'Kebun Mama', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'jumlah_minggu' => 3,
            'jaring' => ['mapel' => [['id_mapel' => 'MPL-A', 'nama' => 'Matematika', 'tp' => ['IND-1']]]],
            // IND-2 tidak tertaut ke cabang mana pun → dibuang dari minggu; minggu tanpa tp tetap punya daftar kosong
            'minggu' => [['ke' => 1, 'judul' => 'Kebun', 'tp' => []], ['ke' => 2, 'judul' => 'Panen', 'tp' => ['IND-1', 'IND-2', 'IND-1']]],
        ])->assertCreated()
            ->assertJsonPath('data.minggu.0.tp', [])
            ->assertJsonPath('data.minggu.1.tp', ['IND-1'])
            ->assertJsonPath('data.minggu.2.tp', [])
            ->json('data');

        // Melepas TP dari cabang ikut melepasnya dari minggu
        $this->putJson("/api/perangkat-ajar/tema/{$peta['id_peta']}", ['jaring' => ['mapel' => [['id_mapel' => 'MPL-A', 'nama' => 'Matematika', 'tp' => []]]], 'minggu' => $peta['minggu']])
            ->assertOk()->assertJsonPath('data.minggu.1.tp', []);
        $this->putJson("/api/perangkat-ajar/tema/{$peta['id_peta']}", ['jaring' => $peta['jaring'], 'minggu' => $peta['minggu']])->assertOk()
            ->assertJsonPath('data.minggu.1.tp', ['IND-1']);

        $d = $this->getJson('/api/perangkat-ajar/tema/keselarasan-nasional?id_periode=PER-T&id_kelas=KLS-A')->assertOk()->json('data');
        $this->assertSame('B', $d['fase']);
        $this->assertSame(['jumlah_tema' => 1, 'jumlah_iktp' => 2, 'tertaut_tema' => 1, 'persen_tertaut' => 50, 'elemen_cp' => 2, 'elemen_tersentuh' => 1], $d['ringkasan']);
        $m = collect($d['mapel'])->firstWhere('id_mapel', 'MPL-A');
        $this->assertSame(1, $m['tertaut_minggu']);
        $this->assertSame([['elemen' => 'Bilangan', 'tersentuh' => true], ['elemen' => 'Pengukuran', 'tersentuh' => false]], $m['elemen_cp']);
        $ind1 = collect($m['iktp'])->firstWhere('id_indikator', 'IND-1');
        $this->assertSame('Bilangan', $ind1['elemen']);
        $this->assertSame([2], $ind1['tema'][0]['minggu']);
        $this->assertSame('Kebun Mama', $ind1['tema'][0]['judul']);
        $this->assertSame([], collect($m['iktp'])->firstWhere('id_indikator', 'IND-2')['tema']);

        // Guru hanya melihat tema yang sudah ditetapkan
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/perangkat-ajar/tema/keselarasan-nasional?id_periode=PER-T&id_kelas=KLS-A')->assertOk()
            ->assertJsonPath('data.ringkasan.jumlah_tema', 0)->assertJsonPath('data.ringkasan.tertaut_tema', 0);
        $this->getJson('/api/perangkat-ajar/tema/keselarasan-nasional?id_kelas=KLS-A')->assertStatus(422);
    }

    /** UR-43: karya & portofolio tertaut otomatis ke tema yang berjalan; data rapor memuat perjalanan tema + produk anak. */
    public function test_karya_dan_portofolio_tertaut_tema_lalu_muncul_di_data_rapor(): void
    {
        $s = $this->sekolah;
        // Tema ditetapkan: mulai Rabu 2030-03-06 → minggu tema dihitung dari Senin 2030-03-04, 2 minggu
        \App\Models\PetaTema::create(['id_peta' => 'PTM-1', 'judul' => 'Kebun Mama', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'status' => 'DISETUJUI',
            'tanggal_mulai' => '2030-03-06', 'jumlah_minggu' => 2, 'jaring' => ['kategori' => 'ALAM', 'mapel' => [['id' => 'c1', 'id_mapel' => 'MPL-A', 'nama' => 'Matematika', 'tp' => []]], 'konsep' => []],
            'minggu' => [['ke' => 1, 'judul' => 'Kebun', 'realita' => 'Anak ikut mama ke kebun', 'imajinasi' => 'Menggambar denah kebun', 'makna' => 'Bersyukur', 'produk' => 'Denah kebun'], ['ke' => 2]]]);
        // Tema draf tidak menautkan apa pun
        \App\Models\PetaTema::create(['id_peta' => 'PTM-2', 'judul' => 'Draf', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'status' => 'DRAF', 'tanggal_mulai' => '2030-04-01', 'jumlah_minggu' => 2, 'jaring' => [], 'minggu' => []]);

        $karya = \App\Models\PenilaianKarya::create(['judul' => 'Denah kebun', 'id_kelas' => 'KLS-A', 'id_mapel' => 'MPL-A', 'id_periode' => 'PER-T', 'tanggal' => '2030-03-12']);
        $this->assertSame(['PTM-1', 2], [$karya->id_peta, $karya->minggu_ke]);
        \App\Models\PenilaianKaryaSiswa::create(['id_penilaian' => $karya->id, 'id_siswa' => 'SIS-1', 'status' => 'DISETUJUI', 'umpan_balik' => 'Denahmu rapi dan lengkap.', 'nilai' => 88]);
        \App\Models\PenilaianKaryaSiswa::create(['id_penilaian' => $karya->id, 'id_siswa' => 'SIS-2', 'status' => 'USULAN_AI', 'umpan_balik' => 'belum disetujui']);
        $porto = fn($tgl, $judul) => \App\Models\TransPortofolio::create(['id_siswa' => 'SIS-1', 'id_periode' => 'PER-T', 'id_kelas' => 'KLS-A', 'kategori' => 'KARYA', 'judul' => $judul,
            'tanggal' => $tgl, 'jenis' => 'FOTO', 'path' => 'portofolio/x.jpg', 'mime' => 'image/jpeg', 'status' => 'DISETUJUI', 'unggulan' => true]);
        $this->assertSame(['PTM-1', 1], [$porto('2030-03-04', 'Foto panen')->id_peta, \App\Models\TransPortofolio::latest('id')->first()->minggu_ke]);
        $this->assertNull($porto('2030-03-18', 'Sesudah tema')->id_peta); // di luar 2 minggu tema
        $this->assertNull($porto('2030-04-02', 'Tema draf')->id_peta);

        Sanctum::actingAs($s->kepsek);
        $d = $this->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->json('pbpm');
        $this->assertCount(1, $d['tema']);
        $this->assertSame(['Kebun Mama', 'ALAM', ['Matematika']], [$d['tema'][0]['judul'], $d['tema'][0]['kategori'], $d['tema'][0]['mapel']]);
        $this->assertSame('Anak ikut mama ke kebun', $d['tema'][0]['minggu'][0]['realita']);
        $this->assertArrayNotHasKey('tp', $d['tema'][0]['minggu'][0]);
        // Produk: karya disetujui (umpan balik, tanpa nilai) + portofolio tertaut; karya belum disetujui tidak ikut
        $this->assertSame([['SIS-1', 'PORTOFOLIO', 'Foto panen', 1, true], ['SIS-1', 'KARYA', 'Denah kebun', 2, false]],
            collect($d['produk'])->map(fn($p) => [$p['id_siswa'], $p['sumber'], $p['judul'], $p['minggu_ke'], $p['unggulan']])->all());
        $this->assertArrayNotHasKey('nilai', $d['produk'][1]);
    }

    public function test_pengaturan_rapor_menyimpan_sakelar_halaman_pbpm(): void
    {
        \Carbon\Carbon::setTestNow(\Carbon\Carbon::parse('2030-06-10 09:00', config('app.zona_sekolah')));
        \App\Models\MasterPeriode::whereKey('PER-T')->update(['tanggal_mulai' => '2030-01-06', 'tanggal_selesai' => '2030-06-22']);
        Sanctum::actingAs($this->sekolah->kepsek);
        $isi = ['tanggal_rapor' => '2030-06-20', 'mode_kalkulasi' => '2', 'tampilan_kokurikuler' => 'deskripsi'];
        $this->getJson('/api/rapor/pengaturan?id_periode=PER-T')->assertOk()->assertJsonPath('data.tampilkan_pbpm', true);
        $this->putJson('/api/rapor/pengaturan/PER-T', $isi)->assertOk()->assertJsonPath('data.tampilkan_pbpm', true);
        // Menyembunyikan halaman PBPM = perubahan yang perlu alasan
        $this->putJson('/api/rapor/pengaturan/PER-T', $isi + ['tampilkan_pbpm' => false])->assertStatus(422);
        $this->putJson('/api/rapor/pengaturan/PER-T', $isi + ['tampilkan_pbpm' => false, 'alasan' => 'Rapor dinas saja'])->assertOk()
            ->assertJsonPath('data.tampilkan_pbpm', false);
        \Carbon\Carbon::setTestNow();
    }
}
