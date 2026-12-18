<?php

namespace Tests\Feature;

use App\Models\MasterMBK;
use App\Models\TransJurnal;
use App\Models\TransNilai;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Panduan Penilaian STNKM (tab Dokumen Teknis, Excel): khusus admin, data telusur dianonimkan, nilai diagnostik
 * dikeluarkan beserta alasannya, jurnal BONUS dibagi rata ke mapel, dan angka rapor sama dengan mesin rapor.
 */
class DokumenPenilaianTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        Model::unguarded(function () {
            MasterMBK::create(['id_jenis' => 'JNS-D', 'kategori_penilaian' => 'Diagnostik awal', 'jenis_asesmen' => 'DIAGNOSTIK']);
            $nilai = fn(string $id, string $siswa, float $n, string $jenis = 'JNS-T') => TransNilai::create([
                'id_nilai' => $id, 'tanggal' => '2030-02-04', 'id_siswa' => $siswa, 'id_mapel' => 'MPL-A', 'id_kelas' => 'KLS-A',
                'id_periode' => 'PER-T', 'id_jenis' => $jenis, 'id_materi' => 'MTR-T', 'id_guru' => 'GR-A', 'nilai' => $n,
                'tipe_nilai' => 'NORMAL', 'metode_stnkm' => 'OTOMATIS', 'poin_S' => $n, 'poin_T' => $n, 'poin_N' => $n, 'poin_K' => $n, 'poin_M' => $n,
            ]);
            $nilai('NIL-1', 'SIS-1', 80);
            $nilai('NIL-2', 'SIS-2', 60);
            $nilai('NIL-3', 'SIS-3', 90);
            $nilai('NIL-4', 'SIS-1', 20, 'JNS-D'); // diagnostik: tidak direkap
            $jurnal = fn(string $id, string $siswa, string $mode, float $k) => TransJurnal::create([
                'id_jurnal' => $id, 'tanggal' => '2030-02-05', 'id_siswa' => $siswa, 'id_kelas' => 'KLS-A', 'id_guru' => 'GR-A',
                'narasi_kejadian' => 'Narasi rahasia yang tidak boleh ikut', 'mode_dampak' => $mode, 'val_S' => 0, 'val_T' => 0, 'val_N' => 0, 'val_K' => $k, 'val_M' => 0,
            ]);
            $jurnal('JR-1', 'SIS-1', 'BONUS', 2);
            $jurnal('JR-2', 'SIS-2', 'PISAH', -3);
        });
    }

    public function test_admin_mendapat_parameter_dan_telusur_yang_dianonimkan_dan_cocok_dengan_rapor(): void
    {
        Sanctum::actingAs($this->sekolah->admin);
        $res = $this->getJson('/api/dokumen-teknis/penilaian?id_kelas=KLS-A&id_periode=PER-T');
        $this->assertSame(200, $res->getStatusCode(), mb_substr((string) $res->getContent(), 0, 1500));

        // Anonim: tidak ada nama siswa, nama guru, atau narasi jurnal
        $isi = $res->getContent();
        foreach (['Ani', 'Budi', 'Citra', 'Guru A', 'Narasi rahasia'] as $rahasia) $this->assertStringNotContainsString($rahasia, $isi);
        $this->assertSame(['Siswa-01', 'Siswa-02', 'Siswa-03'], collect($res->json('telusur.siswa'))->pluck('alias')->all());
        $this->assertSame('Guru-01', $res->json('telusur.nilai.0.guru'));

        // Parameter hidup
        $this->assertSame('2', $res->json('parameter.rapor.mode_kalkulasi'));
        $this->assertSame('KKM', $res->json('parameter.batas_nilai_remedial'));
        $this->assertSame(['n' => 1, 'positif' => 1, 'negatif' => 0, 'nol' => 0], $res->json('parameter.jurnal.BONUS'));
        $this->assertSame(['n' => 1, 'positif' => 0, 'negatif' => 1, 'nol' => 0], $res->json('parameter.jurnal.PISAH'));
        $this->assertArrayHasKey('jujur', $res->json('parameter.kamus_heuristik.kata'));
        $this->assertContains('DIAGNOSTIK', collect($res->json('parameter.aktivitas'))->pluck('jenis_asesmen')->all());

        // Telusur: nilai diagnostik tercatat tetapi tidak ikut rapor, dengan alasan
        $nilai = collect($res->json('telusur.nilai'));
        $this->assertCount(4, $nilai);
        $diag = $nilai->firstWhere('nilai', 20);
        $this->assertFalse($diag['ikut_rapor']);
        $this->assertSame('Asesmen diagnostik (tidak direkap)', $diag['alasan']);
        $this->assertCount(2, $res->json('telusur.jurnal'));

        // Rapor Hibrida: Siswa-01 = 80 + bonus 2 dibagi 2 mapel berlaku (Matematika, IPA) = 81; Siswa-02 tanpa BONUS = 60
        $rapor = collect($res->json('telusur.rapor'));
        $mtk = fn(string $s) => $rapor->first(fn($r) => $r['siswa'] === $s && $r['mapel'] === 'Matematika');
        $this->assertSame(81, $mtk('Siswa-01')['nilai_aplikasi']);
        $this->assertSame(60, $mtk('Siswa-02')['nilai_aplikasi']);
        $this->assertSame(2, collect($res->json('telusur.siswa'))->firstWhere('alias', 'Siswa-01')['jumlah_mapel']);
        $this->assertNull($rapor->first(fn($r) => $r['siswa'] === 'Siswa-01' && $r['mapel'] === 'IPA')['nilai_aplikasi']);
    }

    public function test_hanya_admin(): void
    {
        foreach ([$this->sekolah->kepsek, $this->sekolah->guruA, $this->sekolah->siswa] as $akun) {
            Sanctum::actingAs($akun);
            $this->getJson('/api/dokumen-teknis/penilaian')->assertForbidden();
        }
    }
}
