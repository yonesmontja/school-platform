<?php

namespace Tests\Feature;

use App\Models\MasterKategoriPenilaian;
use App\Models\MasterMateri;
use App\Models\PetaTema;
use App\Models\SchoolSetting;
use App\Models\TransNilai;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * STES × Aset (kurikulum PBPM): penanda materi & cabang Peta Tema, warisan penanda tema, heatmap cakupan + capaian
 * kelas (dimensi 0 = tidak dinilai, remedial tidak dihitung), lingkup guru, saran AI, dan Filosofi lembaga.
 */
class StesAsetTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private int $n = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        MasterKategoriPenilaian::create(['id_kategori' => 'KTG-T', 'nama_kategori' => 'Bilangan']);
    }

    private function sebagai(User $user): static
    {
        Sanctum::actingAs($user);
        return $this;
    }

    private function isianMateri(array $lain = []): array
    {
        return $lain + [
            'id_mapel' => 'MPL-A', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'id_kategori' => 'KTG-T', 'nama_materi' => 'Kebun sekolah',
            'mat_S' => 0.5, 'mat_T' => 0.5, 'mat_N' => 0.5, 'mat_K' => 0.5, 'mat_M' => 0.5,
        ];
    }

    private function nilai(string $materi, array $poin, string $tipe = 'NORMAL', string $kelas = 'KLS-A', string $siswa = 'SIS-1'): void
    {
        Model::unguarded(fn() => TransNilai::create([
            'id_nilai' => 'NS-' . (++$this->n), 'tanggal' => '2030-02-10', 'id_siswa' => $siswa, 'id_mapel' => 'MPL-A', 'id_periode' => 'PER-T',
            'id_jenis' => 'JNS-T', 'id_materi' => $materi, 'id_kelas' => $kelas, 'nilai' => 80, 'tipe_nilai' => $tipe,
            'poin_S' => $poin[0] ?? 0, 'poin_T' => $poin[1] ?? 0, 'poin_N' => $poin[2] ?? 0, 'poin_K' => $poin[3] ?? 0, 'poin_M' => $poin[4] ?? 0,
        ]));
    }

    public function test_penanda_materi_disimpan_dirapikan_dan_kosong_berarti_ikut_tema(): void
    {
        $r = $this->sebagai($this->sekolah->guruA)->postJson('/api/materi', $this->isianMateri([
            'tag_stes' => ['SOSIAL', 'SAINS', 'SAINS'], 'tag_aset' => ['ALAM'],
        ]))->assertCreated();
        $id = $r->json('data.id_materi');
        $this->assertSame(['SAINS', 'SOSIAL'], MasterMateri::find($id)->tag_stes, 'urutan baku, tanpa ganda');
        $this->assertSame(['ALAM'], MasterMateri::find($id)->tag_aset);

        // Kode di luar daftar ditolak
        $this->postJson('/api/materi', $this->isianMateri(['tag_stes' => ['SIHIR']]))->assertStatus(422)->assertJsonValidationErrors('tag_stes.0');

        // Formulir lama tanpa penanda: penanda tidak berubah
        $this->putJson("/api/materi/$id", $this->isianMateri(['nama_materi' => 'Kebun sekolah 2']))->assertOk();
        $this->assertSame(['ALAM'], MasterMateri::find($id)->tag_aset);

        // Daftar kosong = belum ditandai sendiri (null) → analitik ikut cabang Peta Tema
        $this->putJson("/api/materi/$id", $this->isianMateri(['tag_stes' => [], 'tag_aset' => []]))->assertOk();
        $this->assertNull(MasterMateri::find($id)->tag_stes);
        $this->assertNull(MasterMateri::find($id)->tag_aset);
    }

    public function test_cabang_peta_tema_menyimpan_penanda_yang_sah(): void
    {
        $jaring = PetaTema::normalJaring(['kategori' => 'HOBI', 'mapel' => [
            ['id_mapel' => 'MPL-A', 'nama' => 'Matematika', 'stes' => ['teknologi', 'Sains', 'X'], 'aset' => 'budaya, alam'],
            ['id_mapel' => 'MPL-B', 'nama' => 'IPA'],
        ]]);
        $this->assertSame(['SAINS', 'TEKNOLOGI'], $jaring['mapel'][0]['stes']);
        $this->assertSame(['BUDAYA', 'ALAM'], $jaring['mapel'][0]['aset']);
        $this->assertSame([], $jaring['mapel'][1]['stes']);

        // High Level untuk formulir Materi ikut membawa penanda cabang mapel itu
        PetaTema::create(['id_peta' => 'PT-1', 'judul' => 'Kebun', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'jumlah_minggu' => 2,
            'status' => 'DISETUJUI', 'id_kategori' => 'KTG-T', 'jaring' => $jaring, 'minggu' => [], 'pola' => []]);
        $this->sebagai($this->sekolah->guruA)->getJson('/api/perangkat-ajar/tema/high-level?id_kelas=KLS-A&id_mapel=MPL-A&id_periode=PER-T')
            ->assertOk()->assertJsonPath('data.0.stes', ['SAINS', 'TEKNOLOGI'])->assertJsonPath('data.0.aset', ['BUDAYA', 'ALAM']);
    }

    public function test_heatmap_cakupan_capaian_dan_warisan_penanda_tema(): void
    {
        // MTR-T (fixture) belum ditandai → mewarisi cabang Matematika di tema KLS-A
        PetaTema::create(['id_peta' => 'PT-1', 'judul' => 'Kebun', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'jumlah_minggu' => 2, 'status' => 'DISETUJUI',
            'jaring' => PetaTema::normalJaring(['mapel' => [['id_mapel' => 'MPL-A', 'nama' => 'Matematika', 'stes' => ['SAINS'], 'aset' => ['ALAM']]]]), 'minggu' => [], 'pola' => []]);
        Model::unguarded(function () {
            MasterMateri::create(['id_materi' => 'MTR-E', 'nama_materi' => 'Jual hasil kebun', 'id_mapel' => 'MPL-A', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T',
                'tag_stes' => ['ENTREPRENEURSHIP'], 'tag_aset' => ['BUDAYA', 'ALAM']]);
            MasterMateri::create(['id_materi' => 'MTR-B', 'nama_materi' => 'Ekosistem', 'id_mapel' => 'MPL-B', 'id_kelas' => 'KLS-B', 'id_periode' => 'PER-T']);
        });
        // Dimensi 0 = tidak dinilai: (80 + 60) / 2 = 70 dan 90 → rata 80; remedial tidak dihitung; baris tanpa dimensi dinilai diabaikan
        $this->nilai('MTR-T', [80, 0, 60]);
        $this->nilai('MTR-T', [90, 90, 90, 90, 90], 'NORMAL', 'KLS-A', 'SIS-2');
        $this->nilai('MTR-T', [10, 10], 'REMEDIAL');
        $this->nilai('MTR-T', [0, 0, 0]);

        $d = $this->sebagai($this->sekolah->kepsek)->getJson('/api/analitik/stes-aset?id_periode=PER-T')->assertOk()->json('data');
        $this->assertSame(1, $d['sel']['SAINS']['ALAM']['materi']);
        $this->assertEquals(80.0, $d['sel']['SAINS']['ALAM']['capaian']);
        $this->assertSame(2, $d['sel']['SAINS']['ALAM']['entri']);
        $this->assertSame(1, $d['sel']['ENTREPRENEURSHIP']['BUDAYA']['materi'], 'materi bertanda ganda dihitung di setiap selnya');
        $this->assertSame(1, $d['sel']['ENTREPRENEURSHIP']['ALAM']['materi']);
        $this->assertNull($d['sel']['ENTREPRENEURSHIP']['BUDAYA']['capaian'], 'belum ada nilai = tanpa capaian, bukan 0');
        $this->assertSame(2, $d['total_aset']['ALAM']['materi']);
        $this->assertSame(['materi' => 3, 'ditandai' => 2, 'dari_materi' => 1, 'dari_tema' => 1, 'belum' => 1], $d['ringkas']);
        $mtr = collect($d['materi'])->keyBy('id_materi');
        $this->assertSame('tema', $mtr['MTR-T']['sumber']);
        $this->assertSame('Kebun', $mtr['MTR-T']['tema']);
        $this->assertNull($mtr['MTR-B']['sumber']);

        // Guru hanya kelas yang diampu & dibina (Matematika 4B dibagi ke guru B, jadi guru A tidak menjangkau 4B)
        \App\Models\PengampuMapel::create(['id_periode' => 'PER-T', 'id_kelas' => 'KLS-B', 'id_mapel' => 'MPL-A', 'id_guru' => 'GR-B']);
        $g = $this->sebagai($this->sekolah->guruA)->getJson('/api/analitik/stes-aset?id_periode=PER-T')->assertOk()->json('data');
        $this->assertEqualsCanonicalizing(['MTR-T', 'MTR-E'], collect($g['materi'])->pluck('id_materi')->all());
        $this->sebagai($this->sekolah->guruA)->getJson('/api/analitik/stes-aset?id_periode=PER-T&id_kelas=KLS-B')->assertForbidden();
        $this->sebagai($this->sekolah->siswa)->getJson('/api/analitik/stes-aset?id_periode=PER-T')->assertForbidden();
    }

    public function test_ai_mengisi_penanda_cabang_kosong_dan_materi(): void
    {
        config(['services.ai_services.gemini_key' => 'uji']);
        $jawab = fn(array $json) => ['candidates' => [['content' => ['parts' => [['text' => json_encode($json)]]]]]];
        Http::fake(['generativelanguage.googleapis.com/*' => Http::sequence()
            ->push($jawab(['nama_materi' => 'Kebun', 'tp' => 'Peserta didik mampu menanam.', 'iktp' => [['deskripsi' => 'Menanam bibit', 'dimensi' => 'S']],
                'bobot' => ['S' => 1, 'T' => 0.5, 'N' => 0.5, 'K' => 0.3, 'M' => 0.5], 'stes' => ['Sains', 'teknologi'], 'aset' => ['alam', 'laut'], 'alasan' => 'ok']))]);
        $this->sebagai($this->sekolah->guruA)->postJson('/api/materi/asisten-ai', [
            'ai_mode' => 'GEMINI', 'bagian' => 'semua', 'id_mapel' => 'MPL-A', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'nama_materi' => 'Kebun',
        ])->assertOk()->assertJsonPath('data.stes', ['SAINS', 'TEKNOLOGI'])->assertJsonPath('data.aset', ['ALAM']);
    }

    public function test_filosofi_bawaan_diubah_kepsek_dan_tampil_di_beranda_bila_dinyalakan(): void
    {
        $this->sebagai($this->sekolah->guruA)->getJson('/api/filosofi')->assertOk()
            ->assertJsonPath('data.filosofi.visi', 'Mencintai dan Memiliki Daerahnya')->assertJsonPath('data.tampilkan', false);
        $this->getJson('/api/sekolah-publik')->assertOk()->assertJsonPath('data.filosofi', null);

        $isi = ['filosofi' => ['visi' => '  Mencintai   dan Memiliki Daerahnya ', 'misi' => [['judul' => 'Keimanan', 'nilai' => 'Melakukan yang benar'], ['judul' => ' ', 'nilai' => 'x']],
            'rumus' => 'Aset + STES = Abad 21'], 'tampilkan' => true];
        $this->sebagai($this->sekolah->guruA)->putJson('/api/filosofi', $isi)->assertForbidden();
        $this->sebagai($this->sekolah->kepsek)->putJson('/api/filosofi', $isi)->assertOk()
            ->assertJsonPath('data.filosofi.visi', 'Mencintai dan Memiliki Daerahnya')
            ->assertJsonCount(1, 'data.filosofi.misi');
        // Bagian yang dikosongkan kembali ke bawaan
        $this->assertSame(SchoolSetting::filosofiBawaan()['uraian'], SchoolSetting::filosofi()['uraian']);

        $this->getJson('/api/sekolah-publik')->assertOk()->assertJsonPath('data.filosofi.rumus', 'Aset + STES = Abad 21');

        // Formulir pengaturan admin tidak bisa mengubah filosofi lewat jalur lain
        $this->sebagai($this->sekolah->admin)->postJson('/api/settings', ['nama_sekolah' => 'SAP', 'filosofi_lembaga' => ['visi' => 'lain'], 'tampilkan_filosofi' => false])->assertOk();
        $this->assertSame('Mencintai dan Memiliki Daerahnya', SchoolSetting::filosofi()['visi']);
        $this->assertTrue(SchoolSetting::first()->tampilkan_filosofi);
    }
}
