<?php

namespace Tests\Feature;

use App\Models\MasterPeriode;
use App\Models\RubrikStnkm;
use App\Models\TransNilai;
use App\Models\TugasKiriman;
use App\Services\SoalAIService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Tugas/PR online: akses guru, lampiran privat, kiriman portal (terlambat, ganti, dikembalikan), dikumpulkan di kelas, nilai, kirim ke Input Nilai, kunci semester. */
class TugasTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private function png(): UploadedFile
    {
        $potongan = fn(string $j, string $isi) => pack('N', strlen($isi)) . $j . $isi . pack('N', crc32($j . $isi));
        $png = "\x89PNG\r\n\x1a\n" . $potongan('IHDR', pack('NNCCCCC', 20, 20, 8, 2, 0, 0, 0)) . $potongan('IDAT', gzcompress(str_repeat("\0" . str_repeat("\x40\x80\xc0", 20), 20))) . $potongan('IEND', '');
        return UploadedFile::fake()->createWithContent('kerja.png', $png);
    }

    public function test_alur_tugas_dari_guru_sampai_input_nilai(): void
    {
        Storage::fake('local');
        Carbon::setTestNow(Carbon::parse('2030-03-02 01:00', 'UTC')); // Sabtu 2 Mar 2030 10.00 WIT
        $this->buatSekolah();
        $s = $this->sekolah;
        $dasar = ['judul' => 'Latihan pecahan', 'id_kelas' => 'KLS-A', 'id_mapel' => 'MPL-A', 'tanggal_beri' => '2030-03-02', 'tenggat' => '2030-03-04 07:00'];

        // Guru B bukan pengampu MPL-A dan bukan wali 4A
        Sanctum::actingAs($s->guruB);
        $this->postJson('/api/tugas', $dasar)->assertForbidden();
        // Tenggat sebelum tanggal diberikan ditolak
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/tugas', ['tenggat' => '2030-03-01 07:00'] + $dasar)->assertStatus(422);
        $t = $this->postJson('/api/tugas', $dasar + ['petunjuk' => 'Kerjakan halaman 12.'])->assertCreated()
            ->assertJsonPath('data.tenggat_lokal', '2030-03-04 07:00')->assertJsonPath('data.id_periode', 'PER-T')->json('data');
        $this->assertSame('2030-03-03T22:00:00.000000Z', $t['tenggat']);

        // Lampiran privat dengan tautan bertanda tangan
        $lampiran = $this->post("/api/tugas/{$t['id']}/lampiran", ['berkas' => $this->png()], ['Accept' => 'application/json'])->assertOk()->json('data.lampiran');
        $this->assertCount(1, $lampiran);
        $this->post("/api/tugas/{$t['id']}/lampiran", ['berkas' => UploadedFile::fake()->createWithContent('a.txt', 'halo')], ['Accept' => 'application/json'])->assertStatus(422);
        $this->get($lampiran[0]['url'])->assertOk();
        $this->get(preg_replace('/signature=\w+/', 'signature=palsu', $lampiran[0]['url']))->assertForbidden();

        // Siswa (portal) melihat tugas kelasnya dan mengumpulkan: kosong ditolak, siswa lain ditolak
        Sanctum::actingAs($s->siswa);
        $this->getJson('/api/portal/tugas?id_siswa=SIS-1')->assertOk()->assertJsonPath('boleh_kirim', true)
            ->assertJsonPath('data.0.status', 'BELUM')->assertJsonPath('data.0.lampiran.0.n', 0);
        $this->getJson('/api/portal/tugas?id_siswa=SIS-2')->assertForbidden();
        $this->post("/api/portal/tugas/{$t['id']}/kirim", ['id_siswa' => 'SIS-1'], ['Accept' => 'application/json'])->assertStatus(422);
        $this->post("/api/portal/tugas/{$t['id']}/kirim", ['id_siswa' => 'SIS-2', 'jawaban' => 'x'], ['Accept' => 'application/json'])->assertForbidden();
        $k = $this->post("/api/portal/tugas/{$t['id']}/kirim", ['id_siswa' => 'SIS-1', 'jawaban' => '1/2 lebih besar', 'berkas' => [$this->png(), $this->png()]], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.status', 'TERKUMPUL')->assertJsonPath('data.terlambat', false)->assertJsonCount(2, 'data.berkas')->json('data');
        $this->get($k['berkas'][1]['url'])->assertOk();
        // Ganti kiriman: pertahankan berkas pertama saja, berkas kedua terhapus dari disk
        $path = TugasKiriman::find($k['id'])->berkas;
        $this->post("/api/portal/tugas/{$t['id']}/kirim", ['id_siswa' => 'SIS-1', 'jawaban' => '1/2 lebih besar dari 1/3', 'pertahankan' => [0]], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonCount(1, 'data.berkas');
        Storage::disk('local')->assertExists($path[0]['path']);
        Storage::disk('local')->assertMissing($path[1]['path']);

        // Guru: daftar & detail, kembalikan dengan catatan (wajib), dikumpulkan di kelas untuk SIS-2, nilai
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/tugas')->assertOk()->assertJsonPath('data.0.terkumpul', 1)->assertJsonPath('data.0.perlu_periksa', 1)->assertJsonPath('data.0.jumlah_siswa', 3);
        Sanctum::actingAs($s->guruB);
        $this->assertCount(0, $this->getJson('/api/tugas')->assertOk()->json('data'));
        $this->getJson("/api/tugas/{$t['id']}")->assertForbidden();
        Sanctum::actingAs($s->guruA);
        $this->putJson("/api/tugas/{$t['id']}/siswa/SIS-1", ['aksi' => 'KEMBALIKAN'])->assertStatus(422);
        $this->putJson("/api/tugas/{$t['id']}/siswa/SIS-1", ['aksi' => 'KEMBALIKAN', 'komentar' => 'Tulis caranya juga.'])->assertOk()->assertJsonPath('data.status', 'DIKEMBALIKAN');
        $this->putJson("/api/tugas/{$t['id']}/siswa/SIS-4", ['aksi' => 'NILAI', 'nilai' => 80])->assertNotFound();
        $this->post("/api/tugas/{$t['id']}/siswa/SIS-2/kelas", ['berkas' => [$this->png()]], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.lewat', 'KELAS')->assertJsonCount(1, 'data.berkas');
        $this->putJson("/api/tugas/{$t['id']}/siswa/SIS-2", ['aksi' => 'NILAI', 'nilai' => 85, 'komentar' => 'Rapi.'])->assertOk()->assertJsonPath('data.status', 'DINILAI')->assertJsonPath('data.nama_penilai', 'Guru');

        // Siswa memperbaiki setelah tenggat: terlambat, catatan guru tetap terlihat
        Carbon::setTestNow(Carbon::parse('2030-03-04 00:00', 'UTC')); // Senin 09.00 WIT, lewat 07.00
        Sanctum::actingAs($s->siswa);
        $this->post("/api/portal/tugas/{$t['id']}/kirim", ['id_siswa' => 'SIS-1', 'jawaban' => '1/2 > 1/3 karena …', 'pertahankan' => [0]], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.terlambat', true)->assertJsonPath('data.komentar', 'Tulis caranya juga.');

        // Kirim ke Input Nilai: perlu materi; lalu lembar jenis Tugas pada tanggal pilihan
        Sanctum::actingAs($s->guruA);
        $this->putJson("/api/tugas/{$t['id']}/siswa/SIS-1", ['aksi' => 'NILAI', 'nilai' => 70])->assertOk();
        $this->postJson("/api/tugas/{$t['id']}/kirim", ['tanggal' => '2030-03-04'])->assertStatus(422);
        $this->putJson("/api/tugas/{$t['id']}", ['id_materi' => 'MTR-T', 'id_jenis' => 'JNS-T'])->assertOk();
        $this->postJson("/api/tugas/{$t['id']}/kirim", ['tanggal' => '2030-03-04'])->assertOk();
        $this->assertEquals(85, TransNilai::where('id_siswa', 'SIS-2')->where('id_materi', 'MTR-T')->where('tanggal', '2030-03-04')->value('nilai'));
        $this->assertEquals(70, TransNilai::where('id_siswa', 'SIS-1')->where('tanggal', '2030-03-04')->value('nilai'));
        $this->assertNotNull($this->getJson("/api/tugas/{$t['id']}")->json('data.terkirim_pada'));

        // Tugas dinilai tidak bisa diganti siswa; ditutup menolak kiriman; tidak bisa dihapus
        Sanctum::actingAs($s->siswa);
        $this->post("/api/portal/tugas/{$t['id']}/kirim", ['id_siswa' => 'SIS-1', 'jawaban' => 'lagi'], ['Accept' => 'application/json'])->assertStatus(422);
        Sanctum::actingAs($s->guruA);
        $this->deleteJson("/api/tugas/{$t['id']}")->assertStatus(422);
        $t2 = $this->postJson('/api/tugas', ['judul' => 'Bawa daun', 'cara' => 'KELAS'] + $dasar)->assertCreated()->json('data.id');
        Sanctum::actingAs($s->siswa);
        $this->post("/api/portal/tugas/{$t2}/kirim", ['id_siswa' => 'SIS-1', 'jawaban' => 'x'], ['Accept' => 'application/json'])->assertStatus(422);
        Sanctum::actingAs($s->guruA);
        $this->putJson("/api/tugas/{$t2}", ['cara' => 'FOTO_TEKS', 'ditutup' => true])->assertOk();
        Sanctum::actingAs($s->siswa);
        $this->post("/api/portal/tugas/{$t2}/kirim", ['id_siswa' => 'SIS-1', 'jawaban' => 'x'], ['Accept' => 'application/json'])->assertStatus(422);
        Sanctum::actingAs($s->guruA);
        $this->deleteJson("/api/tugas/{$t2}")->assertOk();

        // Semester terkunci: guru tidak bisa membuat tugas di semester itu
        MasterPeriode::whereKey('PER-T')->update(['terkunci' => true]);
        $this->postJson('/api/tugas', $dasar)->assertStatus(423);
        Carbon::setTestNow();
    }

    public function test_wali_kelas_bisa_memberi_tugas_mapel_lain_di_kelasnya(): void
    {
        $this->buatSekolah();
        Sanctum::actingAs($this->sekolah->guruB); // wali 4B, bukan pengampu MPL-A
        $this->postJson('/api/tugas', ['judul' => 'PR', 'id_kelas' => 'KLS-B', 'id_mapel' => 'MPL-A', 'tanggal_beri' => '2030-03-02', 'tenggat' => '2030-03-04 07:00'])->assertCreated();
    }

    public function test_tahap_b_kalender_rekap_ai_wa_dan_pengingat(): void
    {
        Storage::fake('local');
        Carbon::setTestNow(Carbon::parse('2030-03-04 00:00', 'UTC')); // Senin 4 Mar 2030 09.00 WIT
        $this->buatSekolah();
        $s = $this->sekolah;
        $lv = fn($n) => collect([1, 2, 3, 4])->map(fn($x) => ['skor' => $x, 'deskriptor' => "{$n} level {$x}"])->all();
        $rubrik = RubrikStnkm::create(['judul' => 'Rubrik pecahan', 'id_mapel' => 'MPL-A', 'jenis_karya' => 'TULISAN', 'sumber' => 'MANUAL', 'kriteria' => RubrikStnkm::rapikan([
            ['kode' => 'U-S', 'kelompok' => 'UMUM', 'dimensi' => 'S', 'nama' => 'Keterampilan', 'level' => $lv('S')],
            ['kode' => 'P1', 'kelompok' => 'SPESIFIK', 'dimensi' => 'T', 'nama' => 'Konsep pecahan', 'level' => $lv('T')],
        ])]);
        $this->mock(SoalAIService::class, function ($m) {
            $m->shouldReceive('nilaiKarya')->once()->withArgs(fn($r, $tugas, $berkas, $mode) => !str_contains(json_encode($tugas), 'Siswa') && count($berkas) === 1 && $mode === 'GEMINI')
                ->andReturn(['kriteria' => [['kode' => 'U-S', 'level' => 4, 'alasan' => 'rapi'], ['kode' => 'P1', 'level' => 2, 'alasan' => 'belum tepat'], ['kode' => 'ZZ', 'level' => 1]],
                    'umpan_balik' => 'Bagus, cek lagi pembandingnya.', 'transkrip' => '1/2 < 1/3']);
        });

        Sanctum::actingAs($s->guruA);
        $dasar = ['id_kelas' => 'KLS-A', 'id_mapel' => 'MPL-A', 'tanggal_beri' => '2030-03-04'];
        $t1 = $this->postJson('/api/tugas', ['judul' => 'PR pecahan', 'tenggat' => '2030-03-04 15:00'] + $dasar)->assertCreated()->json('data.id');
        $t2 = $this->postJson('/api/tugas', ['judul' => 'Latihan desimal', 'tenggat' => '2030-03-06 07:00'] + $dasar)->assertCreated()->json('data.id');

        // Kalender beban: rentang sehari / seminggu, kelas yang boleh dilihat
        $this->getJson('/api/tugas/beban?dari=2030-03-04&sampai=2030-03-04&id_kelas=KLS-A')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.tenggat_lokal', '2030-03-04 15:00')->assertJsonPath('data.0.boleh', true);
        $this->getJson('/api/tugas/beban?dari=2030-03-02&sampai=2030-03-08')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson('/api/tugas/beban?dari=2030-03-08&sampai=2030-03-02')->assertStatus(422);

        // Siswa mengumpulkan t1 dengan foto
        Sanctum::actingAs($s->siswa);
        $this->post("/api/portal/tugas/{$t1}/kirim", ['id_siswa' => 'SIS-1', 'jawaban' => '1/2 < 1/3', 'berkas' => [$this->png()]], ['Accept' => 'application/json'])->assertOk();
        // Portal: pengingat tugas t2 (tenggat 2 hari lagi, belum dikumpulkan)
        $notif = collect($this->getJson('/api/notifikasi')->assertOk()->json('data'));
        $this->assertTrue($notif->contains(fn($n) => $n['jenis'] === 'portal-tugas' && str_contains($n['judul'], 'Latihan desimal')));
        $this->assertFalse($notif->contains(fn($n) => $n['jenis'] === 'portal-tugas' && str_contains($n['judul'], 'PR pecahan')));

        // Guru: Hari Ini dan Perlu Tindakan
        Sanctum::actingAs($s->guruA);
        $hari = collect($this->getJson('/api/hari-ini')->assertOk()->json('tugas'));
        $this->assertSame('hari ini 15.00', $hari->firstWhere('id', $t1)['tenggat_teks']);
        $this->assertSame(1, $hari->firstWhere('id', $t1)['perlu_periksa']);
        $this->assertTrue(collect($this->getJson('/api/notifikasi')->json('data'))->contains(fn($n) => $n['jenis'] === 'tugas-periksa' && $n['jumlah'] === 1));

        // Usulan AI: tanpa nama siswa, kode asing diabaikan, rubrik diingat di tugas
        $this->postJson("/api/tugas/{$t1}/siswa/SIS-1/ai", ['id_rubrik' => $rubrik->id, 'ai_mode' => 'QWEN'])->assertStatus(422);
        $this->postJson("/api/tugas/{$t1}/siswa/SIS-2/ai", ['id_rubrik' => $rubrik->id, 'ai_mode' => 'GEMINI'])->assertNotFound();
        $this->postJson("/api/tugas/{$t1}/siswa/SIS-1/ai", ['id_rubrik' => $rubrik->id, 'ai_mode' => 'GEMINI'])->assertOk()
            ->assertJsonPath('data.skor.U-S', 4)->assertJsonPath('data.skor.P1', 2)->assertJsonPath('data.nilai', 75)
            ->assertJsonPath('data.umpan_balik', 'Bagus, cek lagi pembandingnya.');
        $this->assertEquals($rubrik->id, $this->getJson("/api/tugas/{$t1}")->json('data.id_rubrik'));
        Sanctum::actingAs($s->guruB);
        $this->postJson("/api/tugas/{$t1}/siswa/SIS-1/ai", ['id_rubrik' => $rubrik->id, 'ai_mode' => 'GEMINI'])->assertForbidden();

        // Nilai, lalu pesan WA: DINILAI hanya yang sudah dinilai, BELUM hanya yang belum/dikembalikan
        Sanctum::actingAs($s->guruA);
        $this->putJson("/api/tugas/{$t1}/siswa/SIS-1", ['aksi' => 'NILAI', 'nilai' => 75, 'komentar' => 'Cek pembandingnya.'])->assertOk();
        $wa = $this->postJson("/api/tugas/{$t1}/notifikasi", ['jenis' => 'DINILAI', 'id_siswa' => ['SIS-1', 'SIS-2']])->assertOk()->assertJsonCount(1, 'data')->json('data.0');
        $this->assertSame('SIS-1', $wa['id_siswa']);
        $this->assertStringContainsString('Nilai: *75*', $wa['message']);
        $belum = $this->postJson("/api/tugas/{$t1}/notifikasi", ['jenis' => 'BELUM', 'id_siswa' => ['SIS-1', 'SIS-2']])->assertOk()->json('data');
        $this->assertSame(['SIS-2'], array_column($belum, 'id_siswa'));
        $this->assertStringContainsString('belum mengumpulkan', $belum[0]['message']);
        $this->postJson("/api/tugas/{$t1}/notifikasi", ['jenis' => 'LAIN', 'id_siswa' => ['SIS-1']])->assertStatus(422);

        // Portal: kabar nilai
        Sanctum::actingAs($s->siswa);
        $this->assertTrue(collect($this->getJson('/api/notifikasi')->json('data'))->contains(fn($n) => $n['jenis'] === 'portal-tugas-nilai'));

        // Rekap kelas: siswa × tugas; guru B (bukan pengampu, bukan wali 4A) tidak melihat tugas guru A
        Sanctum::actingAs($s->guruA);
        $r = $this->getJson('/api/tugas/rekap?id_kelas=KLS-A')->assertOk()->assertJsonCount(2, 'tugas')->assertJsonCount(3, 'siswa')->json();
        $sis1 = collect($r['siswa'])->firstWhere('id_siswa', 'SIS-1');
        $this->assertSame('DINILAI', $sis1['sel'][(string) $t1]['status']);
        $this->assertEquals(75, $sis1['sel'][(string) $t1]['nilai']);
        $this->assertArrayNotHasKey((string) $t2, $sis1['sel']);
        Sanctum::actingAs($s->guruB);
        $this->getJson('/api/tugas/rekap?id_kelas=KLS-A')->assertOk()->assertJsonCount(0, 'tugas'); // hanya tugas yang dikelolanya
        Carbon::setTestNow();
    }
}
