<?php

namespace Tests\Feature;

use App\Models\BkKasus;
use App\Models\KarButir;
use App\Models\KarCatatan;
use App\Models\OperatorSekolah;
use App\Models\User;
use App\Services\BimbinganService;
use App\Services\NotifikasiService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Bimbingan & konseling (fitur C Tahap B): kasus dari poin karakter, sesi rahasia, panggilan orang tua, hak akses, Perlu Tindakan, rekap. */
class BimbinganTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function jam(string $w): void
    {
        Carbon::setTestNow(Carbon::parse($w, config('app.zona_sekolah')));
    }

    public function test_kasus_sesi_panggilan_rahasia_dan_rekap(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->jam('2030-03-04 09:00');
        $jenis = fn(User $u) => collect((new NotifikasiService($u))->semua())->pluck('jenis')->all();

        // Petugas BK = guru B (wali kelas B) yang diberi submodul BIMBINGAN
        OperatorSekolah::create(['id_user' => $s->guruB->id, 'submodul' => ['BIMBINGAN'], 'ditunjuk_oleh' => $s->kepsek->id]);

        // Wali kelas A mencatat 3 pembinaan untuk Ani → perlu bimbingan
        Sanctum::actingAs($s->guruA);
        $terlambat = KarButir::where('nama', 'Terlambat masuk kelas')->value('id');
        foreach (['2030-03-02', '2030-03-03', '2030-03-04'] as $t) $this->postJson('/api/karakter/catat', ['id_siswa' => ['SIS-1'], 'id_butir' => $terlambat, 'tanggal' => $t])->assertCreated();
        $this->assertContains('karakter-bimbingan', $jenis($s->guruA));

        // Buka kasus dari poin karakter: catatan pembinaan tertaut dan dianggap ditindaklanjuti (teks netral di portal)
        $this->getJson('/api/bimbingan/pilihan')->assertOk()->assertJsonPath('data.boleh.semua', false)->assertJsonCount(1, 'data.kelas');
        $id = $this->postJson('/api/bimbingan/kasus', ['id_siswa' => 'SIS-1', 'judul' => 'Sering terlambat', 'kategori' => 'KEHADIRAN', 'sumber' => 'KARAKTER',
            'latar' => 'Ani tinggal jauh dan sering membantu orang tua di pagi hari.'])->assertCreated()->json('data.id');
        $this->assertSame(3, KarCatatan::where('id_kasus', $id)->whereNotNull('ditindak_pada')->count());
        $this->assertNotContains('karakter-bimbingan', $jenis($s->guruA));
        $this->postJson('/api/bimbingan/kasus', ['id_siswa' => 'SIS-4', 'judul' => 'X', 'kategori' => 'BELAJAR'])->assertForbidden();

        // Sesi & panggilan oleh wali kelas
        $this->postJson("/api/bimbingan/kasus/{$id}/sesi", ['tanggal' => '2030-03-04', 'jenis' => 'INDIVIDU', 'catatan' => 'Ani bercerita harus mengantar adik.', 'rencana' => 'Hubungi orang tua'])->assertCreated();
        $this->postJson("/api/bimbingan/kasus/{$id}/sesi", ['tanggal' => '2030-03-04', 'jenis' => 'ASAL', 'catatan' => 'xxxxx'])->assertStatus(422);
        $this->postJson("/api/bimbingan/kasus/{$id}/sesi", ['tanggal' => '2030-03-05', 'jenis' => 'INDIVIDU', 'catatan' => 'xxxxx'])->assertStatus(422);
        $idP = $this->postJson("/api/bimbingan/kasus/{$id}/panggilan", ['tanggal_surat' => '2030-03-04', 'tanggal_temu' => '2030-03-05', 'jam_temu' => '09:00',
            'tempat' => 'Ruang kepala sekolah', 'keperluan' => 'Membicarakan kehadiran ananda'])->assertCreated()->json('data.panggilan.0.id');
        $this->assertContains('bk-pertemuan', $jenis($s->guruA));
        $this->assertContains('bk-pertemuan', $jenis($s->guruB));

        // Petugas BK (guru B) melihat semua kasus dan isi rahasia
        Sanctum::actingAs($s->guruB);
        $this->getJson('/api/bimbingan/kasus')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.jumlah_sesi', 1);
        $d = $this->getJson("/api/bimbingan/kasus/{$id}")->assertOk();
        $d->assertJsonPath('data.rahasia', true)->assertJsonPath('data.sesi.0.catatan', 'Ani bercerita harus mengantar adik.');

        // Peninjau: melihat ringkasan tanpa isi rahasia, tidak bisa menulis
        $yys = User::create(['name' => 'Yayasan', 'username' => 'yys_' . uniqid(), 'password' => 'rahasia123', 'role' => 'yayasan', 'aktif' => true]);
        Sanctum::actingAs($yys);
        $d = $this->getJson("/api/bimbingan/kasus/{$id}")->assertOk();
        $this->assertFalse($d->json('data.rahasia'));
        $this->assertNull($d->json('data.latar'));
        $this->assertNull($d->json('data.sesi.0.catatan'));
        $this->postJson("/api/bimbingan/kasus/{$id}/sesi", ['tanggal' => '2030-03-04', 'jenis' => 'INDIVIDU', 'catatan' => 'xxxxx'])->assertForbidden();

        // Guru lain tanpa hak (tidak wali kelas, tanpa submodul) tidak bisa membuka
        $guruC = User::create(['name' => 'Guru C', 'username' => 'gc_' . uniqid(), 'password' => 'rahasia123', 'role' => 'guru', 'aktif' => true]);
        Sanctum::actingAs($guruC);
        $this->getJson('/api/bimbingan/kasus')->assertForbidden();
        // Siswa/ortu tidak pernah mengakses bimbingan; portal karakter hanya teks netral
        Sanctum::actingAs($s->siswa);
        $this->getJson("/api/bimbingan/kasus/{$id}")->assertForbidden();
        $tindak = collect($this->getJson('/api/portal/karakter?id_siswa=SIS-1')->json('data'))->pluck('tindak_lanjut')->unique()->values()->all();
        $this->assertSame([BimbinganService::TINDAK_KARAKTER], $tindak);

        // Hasil panggilan, tutup kasus (wajib ringkasan), rekap
        Sanctum::actingAs($s->guruA);
        $this->putJson("/api/bimbingan/panggilan/{$idP}", ['status' => 'HADIR', 'hasil' => 'Ibu datang; sepakat Ani berangkat lebih pagi.'])->assertOk();
        $this->assertNotContains('bk-pertemuan', $jenis($s->guruA));
        $this->putJson("/api/bimbingan/kasus/{$id}", ['status' => 'SELESAI'])->assertStatus(422);
        $this->putJson("/api/bimbingan/kasus/{$id}", ['status' => 'SELESAI', 'ringkasan_akhir' => 'Kehadiran membaik dua pekan terakhir.'])->assertOk()
            ->assertJsonPath('data.tanggal_selesai', '2030-03-04');
        $this->postJson("/api/bimbingan/kasus/{$id}/sesi", ['tanggal' => '2030-03-04', 'jenis' => 'INDIVIDU', 'catatan' => 'xxxxx'])->assertStatus(422);
        $rk = $this->getJson('/api/bimbingan/rekap')->assertOk();
        $this->assertSame(1, collect($rk->json('data.per_status'))->firstWhere('kode', 'SELESAI')['jumlah']);
        $this->assertSame(1, collect($rk->json('data.panggilan'))->firstWhere('kode', 'HADIR')['jumlah']);

        // Kasus dibuka tanpa sesi lebih dari 7 hari → pengingat bagi petugas
        Sanctum::actingAs($s->guruB);
        $id2 = $this->postJson('/api/bimbingan/kasus', ['id_siswa' => 'SIS-2', 'judul' => 'Sulit fokus', 'kategori' => 'BELAJAR'])->assertCreated()->json('data.id');
        $this->assertSame($s->guruB->id, BkKasus::find($id2)->id_konselor);
        $this->jam('2030-03-13 09:00');
        $this->assertContains('bk-sepi', $jenis($s->guruB));
        $this->assertContains('bk-sepi', $jenis($s->guruA));
        // Hapus kasus hanya petugas
        Sanctum::actingAs($s->guruA);
        $this->deleteJson("/api/bimbingan/kasus/{$id2}")->assertForbidden();
        Sanctum::actingAs($s->guruB);
        $this->deleteJson("/api/bimbingan/kasus/{$id2}")->assertOk();
    }
}
