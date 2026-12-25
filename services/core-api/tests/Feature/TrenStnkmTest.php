<?php

namespace Tests\Feature;

use App\Models\AtlasWilayah;
use App\Models\MasterIndikator;
use App\Models\MasterMateri;
use App\Models\MasterSuku;
use App\Models\Student;
use App\Models\TransNilai;
use App\Services\TrenStnkmService;
use App\Support\StatistikTren;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as PermintaanHttp;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Tren STNKM: Theil-Sen + Mann-Kendall (angka acuan dihitung manual), nol diabaikan, minimal 5 hari, tab Tren per kelas,
 * alasan "STNKM menurun" di Peringatan Dini, analisis AI hanya melihat Siswa-NN, catatan tersimpan, dan lingkup guru.
 */
class TrenStnkmTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private int $n = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
    }

    private function nilai(string $siswa, string $tanggal, array $poin, string $kelas = 'KLS-A'): void
    {
        Model::unguarded(fn() => TransNilai::create([
            'id_nilai' => 'NT-' . (++$this->n), 'tanggal' => $tanggal, 'id_siswa' => $siswa, 'id_mapel' => 'MPL-A', 'id_periode' => 'PER-T',
            'id_jenis' => 'JNS-T', 'id_materi' => 'MTR-T', 'id_kelas' => $kelas, 'nilai' => 80, 'tipe_nilai' => 'NORMAL',
            'poin_S' => $poin[0] ?? 0, 'poin_T' => $poin[1] ?? 0, 'poin_N' => $poin[2] ?? 0, 'poin_K' => $poin[3] ?? 0, 'poin_M' => $poin[4] ?? 0,
        ]));
    }

    public function test_theil_sen_dan_mann_kendall(): void
    {
        // Naik 2 poin/hari: S = 10, Var = 5·4·15/18 = 16,67, Z = 9/4,082 = 2,205 → p = 0,0275
        $a = TrenStnkmService::analisis(['2030-01-01', '2030-01-02', '2030-01-03', '2030-01-04', '2030-01-05'], [60, 62, 64, 66, 68]);
        $this->assertSame('naik', $a['status']);
        $this->assertEquals(60.0, $a['laju_bulan']);
        $this->assertEquals(1.0, $a['tau']);
        $this->assertEqualsWithDelta(0.0275, $a['p'], 0.0005);
        $this->assertEquals(60.0, $a['awal']);
        $this->assertEquals(68.0, $a['akhir']);

        // Satu pencilan tidak membalik kemiringan Theil-Sen, tetapi tren tidak lagi nyata
        $b = TrenStnkmService::analisis(['2030-01-01', '2030-01-02', '2030-01-03', '2030-01-04', '2030-01-05'], [60, 62, 10, 66, 68]);
        $this->assertGreaterThan(0, $b['laju_bulan']);
        $this->assertSame('stabil', $b['status']);

        // Kurang dari 5 titik: tidak dihitung
        $c = TrenStnkmService::analisis(['2030-01-01', '2030-01-02', '2030-01-03', '2030-01-04'], [60, 62, 64, 66]);
        $this->assertSame('kurang', $c['status']);
        $this->assertNull($c['laju_bulan']);
    }

    public function test_tren_kelas_peringatan_dini_dan_lingkup(): void
    {
        \App\Models\PengampuMapel::create(['id_periode' => 'PER-T', 'id_kelas' => 'KLS-B', 'id_mapel' => 'MPL-A', 'id_guru' => 'GR-B']);
        // SIS-1 turun nyata (S & T), dimensi bernilai 0 diabaikan; SIS-2 hanya 3 hari; dua nilai sehari dirata-rata
        foreach ([[90, 88], [85, 84], [80, 79], [74, 75], [70, 69], [65, 64]] as $i => [$s, $t]) {
            $this->nilai('SIS-1', sprintf('2030-02-%02d', 3 + $i * 3), [$s, $t, 0, 0, 0]);
        }
        $this->nilai('SIS-1', '2030-02-03', [92, 90, 0, 0, 0]); // hari yang sama → rata dengan 90/88
        foreach (['2030-02-03', '2030-02-06', '2030-02-09'] as $tgl) $this->nilai('SIS-2', $tgl, [70, 70, 70, 70, 70]);

        Sanctum::actingAs($this->sekolah->guruA);
        $d = $this->getJson('/api/laporan/stnkm/tren?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->json('data');
        $s = collect($d['siswa'])->keyBy('id_siswa');
        $this->assertSame('turun', $s['SIS-1']['status']);
        $this->assertSame(6, $s['SIS-1']['n'], 'satu titik per hari');
        $this->assertEquals(90.0, $s['SIS-1']['titik'][0]['nilai'], 'rata (92+90+90+88)/4');
        $this->assertLessThan(0, $s['SIS-1']['laju_bulan']);
        $this->assertSame('turun', $s['SIS-1']['dimensi']['S']['status']);
        $this->assertSame(0, $s['SIS-1']['dimensi']['N']['n'], 'nol bukan titik data');
        $this->assertSame('kurang', $s['SIS-2']['status']);
        $this->assertSame(['naik' => 0, 'turun' => 1, 'stabil' => 0, 'kurang' => 2], $d['ringkas']);

        // Peringatan Dini memuat alasan STNKM menurun dengan tautan ke tab Tren
        Sanctum::actingAs($this->sekolah->kepsek);
        $pd = collect($this->getJson('/api/peringatan-dini')->assertOk()->json('data'))->keyBy('id_siswa');
        $alasan = collect($pd['SIS-1']['alasan'])->firstWhere('kode', 'stnkm-turun');
        $this->assertNotNull($alasan);
        $this->assertStringContainsString('tab=tren', $alasan['tautan']);
        $this->assertNull(collect($pd['SIS-2']['alasan'] ?? [])->firstWhere('kode', 'stnkm-turun'));

        // Lingkup: guru A tidak mengampu maupun membina KLS-B, siswa ditolak
        Sanctum::actingAs($this->sekolah->guruA);
        $this->getJson('/api/laporan/stnkm/tren?id_kelas=KLS-B&id_periode=PER-T')->assertForbidden();
        Sanctum::actingAs($this->sekolah->siswa);
        $this->getJson('/api/laporan/stnkm/tren?id_kelas=KLS-A&id_periode=PER-T')->assertForbidden();
    }

    public function test_lima_metode_dengan_angka_acuan(): void
    {
        $t = []; $y = [];
        // Naik 0,5 poin/hari (15/bulan) dengan derau tetap, 12 titik mingguan
        foreach ([3, -2, 1, -4, 2, 0, -1, 3, -3, 1, 2, -2] as $i => $e) { $t[] = gmdate('Y-m-d', strtotime('2030-01-06 UTC') + $i * 7 * 86400); $y[] = 50 + 0.5 * $i * 7 + $e; }

        // Fungsi distribusi: nilai kritis buku teks
        $this->assertEqualsWithDelta(2.2281, StatistikTren::tKritis(0.05, 10), 0.0005);
        $this->assertEqualsWithDelta(0.05, StatistikTren::fAtas(4.9646, 1, 10), 0.0005);

        $ols = StatistikTren::analisis($t, $y, 'OLS');
        $this->assertSame('naik', $ols['status']);
        $this->assertEqualsWithDelta(14.82, $ols['laju_bulan'], 0.05);
        $this->assertGreaterThan(0.95, $ols['rinci']['r2']);
        $this->assertTrue($ols['rinci']['ci_bawah'] < 15 && $ols['rinci']['ci_atas'] > 15, 'selang 95% memuat laju sebenarnya');

        $kuad = StatistikTren::analisis($t, $y, 'OLS', ['derajat' => 2]);
        $this->assertFalse($kuad['rinci']['lengkung_bermakna'], 'data lurus: suku kuadrat tidak bermakna');
        $this->assertSame('hampir lurus (naik)', $kuad['rinci']['bentuk']);
        $acak = StatistikTren::analisis($t, array_map(fn($e) => 70 + $e, [3, -2, 1, -4, 2, 0, -1, 3, -3, 1, 2, -2]), 'OLS', ['derajat' => 2]);
        $this->assertSame('tanpa pola nyata', $acak['rinci']['bentuk'], 'derau tidak dibaca sebagai lengkung');
        $this->assertSame('kurang', StatistikTren::analisis(array_slice($t, 0, 6), array_slice($y, 0, 6), 'OLS', ['derajat' => 2])['status'], 'derajat 2 butuh ≥ 8 titik');

        // Lengkung nyata: naik lalu turun
        $yL = array_map(fn($i) => 50 + 6 * $i - 0.5 * $i * $i, range(0, 11));
        $lengkung = StatistikTren::analisis($t, $yL, 'OLS', ['derajat' => 2]);
        $this->assertSame('naik lalu turun', $lengkung['rinci']['bentuk']);
        $this->assertNotNull($lengkung['rinci']['puncak_tanggal']);

        $loess = StatistikTren::analisis($t, $y, 'LOESS');
        $this->assertSame('naik', $loess['status']);
        $this->assertNull($loess['p'], 'LOESS deskriptif, tanpa uji');
        $this->assertCount(12, $loess['kurva']);

        $ewma = StatistikTren::analisis($t, $y, 'EWMA');
        $this->assertSame('naik', $ewma['status'], 'nilai akhir bergeser di atas batas kendali kebiasaan awal');
        $this->assertGreaterThan(0, $ewma['rinci']['sinyal']);
        $this->assertArrayHasKey('atas', $ewma['kurva'][0]);
        $datar = StatistikTren::analisis($t, array_map(fn($e) => 70 + $e, [3, -2, 1, -4, 2, 0, -1, 3, -3, 1, 2, -2]), 'EWMA');
        $this->assertSame('stabil', $datar['status']);

        $holt = StatistikTren::analisis($t, $y, 'HOLT', ['skala' => [0, 100]]);
        $this->assertSame('naik', $holt['status']);
        $this->assertLessThanOrEqual(100, $holt['prakiraan']['atas'], 'prakiraan dipotong ke skala');
        $this->assertSame('kurang', StatistikTren::analisis(array_slice($t, 0, 7), array_slice($y, 0, 7), 'HOLT')['status']);

        $s = StatistikTren::sebaran([40, 55, 60, 62, 70, 71, 72, 75, 78, 80, 81, 85, 90, 92], 0, 100, 10);
        $this->assertEqualsWithDelta(72.214, $s['rata'], 0.001);
        $this->assertEqualsWithDelta(14.262, $s['sd'], 0.001);
        $this->assertLessThan(0, $s['kemencengan'], 'ekor kiri');
        $this->assertSame(14, array_sum(array_column($s['kelas'], 'jumlah')));
        $this->assertCount(61, $s['kde']);
    }

    public function test_metode_pilihan_dan_profil_suku_stes(): void
    {
        MasterSuku::create(['id_suku' => 'SK-A', 'nama_suku' => 'Suku Pesisir']);
        MasterSuku::create(['id_suku' => 'SK-B', 'nama_suku' => 'Suku Gunung']);
        foreach (['SIS-5' => 'Eka', 'SIS-6' => 'Fani', 'SIS-7' => 'Gita'] as $id => $nama) Student::create(['id_siswa' => $id, 'nama_siswa' => $nama, 'id_kelas' => 'KLS-A']);
        Student::whereIn('id_siswa', ['SIS-1', 'SIS-2', 'SIS-3', 'SIS-5', 'SIS-6'])->update(['id_suku' => 'SK-A']);
        Student::where('id_siswa', 'SIS-7')->update(['id_suku' => 'SK-B']); // 1 siswa: disembunyikan
        AtlasWilayah::create(['kode' => 'kab:Nabire', 'suku' => [['id_suku' => 'SK-A', 'nama' => 'Suku Pesisir']], 'potensi_alam' => 'Pesisir dan hutan sagu.']);

        MasterMateri::where('id_materi', 'MTR-T')->update(['tag_stes' => ['SAINS'], 'tag_aset' => ['ALAM']]);
        MasterIndikator::create(['id_indikator' => 'IND-1', 'id_materi' => 'MTR-T', 'deskripsi' => 'Mengukur panjang', 'urutan' => 1]);
        MasterIndikator::create(['id_indikator' => 'IND-2', 'id_materi' => 'MTR-T', 'deskripsi' => 'Membaca grafik', 'urutan' => 2]);
        foreach (['SIS-1', 'SIS-2', 'SIS-3', 'SIS-5', 'SIS-6', 'SIS-7'] as $k => $sis) {
            foreach ([60, 64, 66, 70, 75, 79, 82, 85] as $i => $v) $this->nilai($sis, sprintf('2030-02-%02d', 2 + $i * 3), [$v + $k, $v + $k, 0, 0, 0]);
            DB::table('trans_nilai_indikator')->insert([
                ['id_nilai' => 'NT-' . ($this->n - 7), 'id_indikator' => 'IND-1', 'nilai' => 80],
                ['id_nilai' => 'NT-' . ($this->n - 6), 'id_indikator' => 'IND-2', 'nilai' => $sis === 'SIS-1' ? 60 : 90],
            ]);
        }

        Sanctum::actingAs($this->sekolah->guruA);
        foreach (['THEIL_SEN', 'OLS', 'LOESS', 'EWMA', 'HOLT'] as $m) {
            $d = $this->getJson("/api/laporan/stnkm/tren?id_kelas=KLS-A&id_periode=PER-T&metode={$m}")->assertOk()->json('data');
            $this->assertSame($m, $d['metode']['kode']);
            $s1 = collect($d['siswa'])->firstWhere('id_siswa', 'SIS-1');
            $this->assertSame('naik', $s1['status'], "metode {$m}");
            $this->assertNotEmpty($s1['kurva']);
        }
        $this->getJson('/api/laporan/stnkm/tren?id_kelas=KLS-A&id_periode=PER-T&metode=ACAK')->assertStatus(422);
        $d2 = $this->getJson('/api/laporan/stnkm/tren?id_kelas=KLS-A&id_periode=PER-T&metode=OLS&derajat=2')->assertOk()->json('data');
        $this->assertSame(2, collect($d2['siswa'])->firstWhere('id_siswa', 'SIS-1')['rinci']['derajat']);

        $p = $this->getJson('/api/laporan/stnkm/tren/profil?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->json('data');
        $this->assertSame(6, $p['sebaran']['n']);
        $kelompok = collect($p['suku']['kelompok']);
        $this->assertCount(1, $kelompok, 'hanya suku ≥ 5 siswa; 1 siswa sisanya disembunyikan');
        $this->assertSame('Suku Pesisir', $kelompok[0]['nama']);
        $this->assertSame(5, $kelompok[0]['jumlah']);
        $this->assertSame(1, $p['suku']['disembunyikan']);
        $this->assertSame('Nabire', $kelompok[0]['aset_atlas'][0]['wilayah']);
        $this->assertEquals(['dinilai' => 2, 'tuntas' => 1, 'persen' => 50, 'rata' => 70], $p['stes']['siswa']['SIS-1']['SAINS']);
        $this->assertEquals(100, $p['stes']['siswa']['SIS-2']['ALAM']['persen']);
        $this->assertNull($p['stes']['siswa']['SIS-2']['TEKNOLOGI']);
        $this->assertSame(2, $p['stes']['kelas']['SAINS']['iktp']);
        $this->assertEquals(90.0, $kelompok[0]['penguasaan']['SAINS'], '(50 + 4×100) / 5');

        // AI menerima metode & profil tanpa nama
        $jawaban = json_encode(['ringkasan' => 'EWMA: Siswa-01 bergeser naik.', 'sorotan' => [], 'saran' => ['Pakai sagu sebagai konteks sains.'], 'keterbatasan' => 'Data 8 hari.']);
        Http::fake(['api.deepseek.com/*' => Http::response(['choices' => [['message' => ['content' => $jawaban]]]])]);
        config(['services.ai_services.deepseek_key' => 'uji']);
        $r = $this->postJson('/api/laporan/stnkm/tren/analisis', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'ai_mode' => 'DEEPSEEK', 'metode' => 'EWMA'])->assertOk()->json('data');
        $this->assertSame('EWMA', $r['angka']['metode']);
        Http::assertSent(function (PermintaanHttp $req) {
            $isi = json_encode($req->data(), JSON_UNESCAPED_UNICODE);
            return str_contains($isi, 'EWMA (bagan kendali)') && str_contains($isi, 'Suku Pesisir') && str_contains($isi, 'penguasaan_stes_aset')
                && !str_contains($isi, 'Ani') && !str_contains($isi, 'Gita') && !str_contains($isi, 'Suku Gunung');
        });
    }

    public function test_analisis_ai_disamarkan_dan_catatan(): void
    {
        foreach ([60, 64, 66, 70, 75, 79] as $i => $v) $this->nilai('SIS-2', sprintf('2030-02-%02d', 3 + $i * 2), [$v, $v, 0, 0, 0]);
        $jawaban = json_encode(['ringkasan' => 'Siswa-02 naik nyata pada Skill.', 'sorotan' => ['Siswa-02: +30 poin/bulan'], 'saran' => ['Pertahankan praktik.'], 'keterbatasan' => 'Data 6 hari.']);
        Http::fake(['api.deepseek.com/*' => Http::response(['choices' => [['message' => ['content' => $jawaban]]]])]);
        config(['services.ai_services.deepseek_key' => 'uji']);

        Sanctum::actingAs($this->sekolah->guruA);
        $r = $this->postJson('/api/laporan/stnkm/tren/analisis', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'ai_mode' => 'DEEPSEEK'])->assertOk()->json('data');
        $this->assertSame('Budi naik nyata pada Skill.', $r['isi']['ringkasan'], 'kode dipulihkan ke nama asli');

        Http::assertSent(function (PermintaanHttp $req) {
            $isi = json_encode($req->data());
            return str_contains($isi, 'Siswa-02') && !str_contains($isi, 'Budi') && !str_contains($isi, 'Ani') && !str_contains($isi, 'SIS-2');
        });

        $c = $this->postJson('/api/laporan/stnkm/tren/catatan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'ai_mode' => 'DEEPSEEK', 'isi' => $r['isi'], 'angka' => $r['angka']])
            ->assertCreated()->json('data');
        $this->assertSame(1, count($this->getJson('/api/laporan/stnkm/tren/catatan?id_kelas=KLS-A&id_periode=PER-T')->json('data')));

        // Data kurang → AI tidak dipanggil
        Sanctum::actingAs($this->sekolah->guruB);
        $this->deleteJson("/api/laporan/stnkm/tren/catatan/{$c['id']}")->assertForbidden();
        $this->postJson('/api/laporan/stnkm/tren/analisis', ['id_kelas' => 'KLS-B', 'id_periode' => 'PER-T', 'ai_mode' => 'DEEPSEEK'])->assertStatus(422);

        Sanctum::actingAs($this->sekolah->guruA);
        $this->deleteJson("/api/laporan/stnkm/tren/catatan/{$c['id']}")->assertOk();
    }
}
