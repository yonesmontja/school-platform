<?php

namespace Tests\Feature;

use App\Models\PenilaianKaryaSiswa;
use App\Models\RubrikStnkm;
use App\Models\TransNilai;
use App\Models\TransPortofolio;
use App\Services\SoalAIService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Penilaian karya dengan rubrik STNKM: rubrik (AI/manual), foto privat, usulan AI, persetujuan, kirim ke Input Nilai, e-portofolio. */
class PenilaianKaryaTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private function kriteria(): array
    {
        $lv = fn($n) => collect([1, 2, 3, 4])->map(fn($s) => ['skor' => $s, 'deskriptor' => "{$n} level {$s}"])->all();
        return [
            ['kode' => 'U-S', 'kelompok' => 'UMUM', 'dimensi' => 'S', 'nama' => 'Keterampilan', 'level' => $lv('S')],
            ['kode' => 'U-K', 'kelompok' => 'UMUM', 'dimensi' => 'K', 'nama' => 'Kerapian', 'level' => $lv('K')],
            ['kode' => 'P1', 'kelompok' => 'SPESIFIK', 'dimensi' => 'T', 'nama' => 'Konsep pecahan', 'level' => $lv('T')],
        ];
    }

    public function test_rumus_nilai_dan_poin_stnkm(): void
    {
        $k = RubrikStnkm::rapikan($this->kriteria());
        $h = RubrikStnkm::hitung($k, ['U-S' => 4, 'U-K' => 2, 'P1' => 3]);
        $this->assertSame(75.0, $h['nilai']); // 9 / 12 x 100
        $this->assertSame(['S' => 100.0, 'T' => 75.0, 'K' => 50.0], $h['poin']);
        $this->assertSame(['nilai' => null, 'poin' => null], RubrikStnkm::hitung($k, []));
    }

    public function test_alur_penilaian_karya(): void
    {
        Storage::fake('local');
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->mock(SoalAIService::class, function ($m) {
            $m->shouldReceive('rubrikKarya')->andReturn($this->kriteria());
            $m->shouldReceive('nilaiKarya')->once()->andReturn(['kriteria' => [['kode' => 'U-S', 'level' => 3, 'alasan' => 'potongan rapi'], ['kode' => 'U-K', 'level' => 9, 'alasan' => 'x'],
                ['kode' => 'ZZ', 'level' => 1]], 'transkrip' => '1/2 + 1/4', 'umpan_balik' => 'Bagus, rapikan garisnya.']);
        });

        // Guru lain (bukan pengampu MPL-A) ditolak
        Sanctum::actingAs($s->guruB);
        $this->postJson('/api/penilaian-karya', ['judul' => 'x', 'id_kelas' => 'KLS-A', 'id_mapel' => 'MPL-A', 'id_periode' => 'PER-T', 'tanggal' => '2030-06-10'])->assertForbidden();

        Sanctum::actingAs($s->guruA);
        $draf = $this->postJson('/api/penilaian-karya/rubrik/ai', ['id_kelas' => 'KLS-A', 'id_mapel' => 'MPL-A', 'id_materi' => 'MTR-T', 'jenis_karya' => 'GAMBAR', 'ai_mode' => 'GEMINI'])
            ->assertOk()->json('data');
        $this->assertCount(3, $draf);
        $idRubrik = $this->postJson('/api/penilaian-karya/rubrik', ['judul' => 'Rubrik pecahan', 'id_mapel' => 'MPL-A', 'kriteria' => $draf, 'sumber' => 'AI'])->assertOk()->json('data.id');
        $p = $this->postJson('/api/penilaian-karya', ['judul' => 'Gambar pecahan', 'id_rubrik' => $idRubrik, 'id_kelas' => 'KLS-A', 'id_mapel' => 'MPL-A',
            'id_materi' => 'MTR-T', 'id_jenis' => 'JNS-T', 'id_periode' => 'PER-T', 'tanggal' => '2030-06-10'])->assertCreated()->json('data');

        // Foto privat; siswa kelas lain ditolak
        $potongan = fn(string $j, string $isi) => pack('N', strlen($isi)) . $j . $isi . pack('N', crc32($j . $isi));
        $png = "\x89PNG\r\n\x1a\n" . $potongan('IHDR', pack('NNCCCCC', 20, 20, 8, 2, 0, 0, 0)) . $potongan('IDAT', gzcompress(str_repeat("\0" . str_repeat("\x40\x80\xc0", 20), 20))) . $potongan('IEND', '');
        $foto = UploadedFile::fake()->createWithContent('karya.png', $png);
        $this->post("/api/penilaian-karya/{$p['id']}/siswa/SIS-4/foto", ['berkas' => $foto], ['Accept' => 'application/json'])->assertNotFound();
        $this->post("/api/penilaian-karya/{$p['id']}/siswa/SIS-1/foto", ['berkas' => $foto], ['Accept' => 'application/json'])->assertJsonPath("message", "Foto tersimpan.")->assertJsonPath("data.jumlah_foto", 1);
        $this->get("/api/penilaian-karya/{$p['id']}/siswa/SIS-1/foto/0")->assertOk();
        $this->assertStringStartsWith("karya/{$p['id']}/", PenilaianKaryaSiswa::first()->foto[0]);

        // Usulan AI: level di luar 1-4 dibatasi, kode asing diabaikan, kriteria tak terbaca kosong
        $this->postJson("/api/penilaian-karya/{$p['id']}/siswa/SIS-1/baca", ['ai_mode' => 'QWEN'])->assertUnprocessable();
        $u = $this->postJson("/api/penilaian-karya/{$p['id']}/siswa/SIS-1/baca", ['ai_mode' => 'GEMINI'])->assertOk()->json('data');
        $this->assertSame(['USULAN_AI', ['U-S' => 3, 'U-K' => 4], '1/2 + 1/4'], [$u['status'], $u['skor'], $u['transkrip']]);

        // Persetujuan wajib semua kriteria; nilai & poin dihitung server
        $this->putJson("/api/penilaian-karya/{$p['id']}/siswa/SIS-1", ['skor' => ['U-S' => 3, 'U-K' => 4], 'setujui' => true])->assertUnprocessable();
        $ok = $this->putJson("/api/penilaian-karya/{$p['id']}/siswa/SIS-1", ['skor' => ['U-S' => 3, 'U-K' => 4, 'P1' => 2], 'umpan_balik' => 'Mantap', 'setujui' => true])
            ->assertOk()->assertJsonPath('data.status', 'DISETUJUI')->json('data');
        $this->assertEquals(75.0, $ok['nilai']);
        $this->assertEquals(['S' => 75, 'T' => 50, 'K' => 100], $ok['poin']);

        // Kirim ke Input Nilai (STNKM manual) dan simpan ke e-portofolio
        $this->postJson("/api/penilaian-karya/{$p['id']}/kirim")->assertOk();
        $n = TransNilai::where('id_siswa', 'SIS-1')->where('id_materi', 'MTR-T')->where('tanggal', '2030-06-10')->firstOrFail();
        $this->assertSame(['MANUAL', 75.0, 75.0, 50.0, 100.0], [$n->metode_stnkm, (float) $n->nilai, (float) $n->poin_S, (float) $n->poin_T, (float) $n->poin_K]);
        $this->postJson("/api/penilaian-karya/{$p['id']}/siswa/SIS-1/portofolio")->assertOk();
        $this->postJson("/api/penilaian-karya/{$p['id']}/siswa/SIS-1/portofolio")->assertUnprocessable();
        $porto = TransPortofolio::where('id_siswa', 'SIS-1')->firstOrFail();
        $this->assertSame(['KARYA', 'DISETUJUI', 'Mantap'], [$porto->kategori, $porto->status, $porto->deskripsi]);
        $this->assertNotSame(PenilaianKaryaSiswa::first()->foto[0], $porto->path);

        $this->getJson('/api/penilaian-karya?id_periode=PER-T')->assertOk()->assertJsonPath('data.0.dinilai', 1);
        $this->getJson("/api/penilaian-karya/{$p['id']}")->assertOk()->assertJsonCount(3, 'data.siswa')->assertJsonMissingPath('data.siswa.0.foto');
    }
}
