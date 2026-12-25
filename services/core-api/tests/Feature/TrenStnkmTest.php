<?php

namespace Tests\Feature;

use App\Models\TransNilai;
use App\Services\TrenStnkmService;
use Illuminate\Database\Eloquent\Model;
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
