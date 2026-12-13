<?php

namespace Tests\Feature;

use App\Models\OperatorSekolah;
use App\Models\PusEksemplar;
use App\Models\Student;
use App\Models\User;
use App\Services\NotifikasiService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Perpustakaan Tahap A: katalog & salinan berlabel, pindai, pinjam/kembali/perpanjang, batas, kelas, hilang, laporan, Perlu Tindakan. */
class PerpustakaanTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function jam(string $waktu): void
    {
        Carbon::setTestNow(Carbon::parse($waktu, config('app.zona_sekolah')));
    }

    private function petugas(): User
    {
        $u = User::create(['name' => 'Petugas Pustaka', 'username' => 'pus_' . uniqid(), 'password' => 'rahasia123', 'role' => 'operator', 'aktif' => true]);
        OperatorSekolah::create(['id_user' => $u->id, 'submodul' => ['PERPUSTAKAAN'], 'ditunjuk_oleh' => $this->sekolah->kepsek->id]);
        return $u;
    }

    public function test_katalog_pinjam_kembali_perpanjang_dan_batas(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->jam('2030-03-04 08:00');

        // Guru biasa tanpa submodul tidak bisa melihat katalog; petugas bisa
        Sanctum::actingAs($s->guruB);
        $this->getJson('/api/perpustakaan/buku')->assertForbidden();
        $petugas = $this->petugas();
        Sanctum::actingAs($petugas);
        $id = $this->postJson('/api/perpustakaan/buku', ['judul' => 'Si Kancil', 'penulis' => 'Anonim', 'kategori' => 'CERITA', 'jenjang' => '1-2', 'jumlah' => 3])
            ->assertCreated()->json('data.id');
        $kode = PusEksemplar::where('id_buku', $id)->orderBy('id')->pluck('kode')->all();
        $this->assertCount(3, $kode);
        $this->assertMatchesRegularExpression('/^BK-\d{6}$/', $kode[0]);
        $id2 = $this->postJson('/api/perpustakaan/buku', ['judul' => 'Atlas Indonesia', 'kategori' => 'REFERENSI', 'jumlah' => 1])->json('data.id');
        $kode2 = PusEksemplar::where('id_buku', $id2)->value('kode');
        $this->getJson('/api/perpustakaan/buku?q=kancil')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.tersedia', 3);
        $this->getJson('/api/perpustakaan/label?id_buku[]=' . $id)->assertJsonCount(3, 'data');

        // Pindai QR kartu pelajar (tautan verifikasi) dan label buku
        $kartu = Student::find('SIS-1')->kodeKartu();
        $this->postJson('/api/perpustakaan/pindai', ['kode' => "https://web.saprapor.com/verifikasi/siswa/{$kartu}"])
            ->assertOk()->assertJsonPath('data.jenis', 'SISWA')->assertJsonPath('data.peminjam.id', 'SIS-1')->assertJsonPath('data.peminjam.maks', 2);
        $this->postJson('/api/perpustakaan/pindai', ['kode' => strtolower($kode[0])])->assertOk()->assertJsonPath('data.jenis', 'BUKU')->assertJsonPath('data.eksemplar.judul', 'Si Kancil');
        $this->postJson('/api/perpustakaan/pindai', ['kode' => 'apa ini'])->assertStatus(422);

        // Pinjam 2 buku: jatuh tempo +7 hari, kelas siswa ikut tercatat
        $r = $this->postJson('/api/perpustakaan/pinjam', ['jenis' => 'SISWA', 'id' => 'SIS-1', 'kode' => [$kode[0], $kode2]])->assertCreated();
        $r->assertJsonPath('data.0.jatuh_tempo', '2030-03-11')->assertJsonPath('data.0.id_kelas', 'KLS-A');
        // Batas 2 buku per siswa; salinan yang sedang dipinjam tidak bisa dipinjam orang lain
        $this->postJson('/api/perpustakaan/pinjam', ['jenis' => 'SISWA', 'id' => 'SIS-1', 'kode' => [$kode[1]]])->assertStatus(422)->assertJsonPath('errors.kode.0', fn($m) => str_contains($m, 'batasnya 2'));
        $this->postJson('/api/perpustakaan/pinjam', ['jenis' => 'SISWA', 'id' => 'SIS-2', 'kode' => [$kode[0]]])->assertStatus(422);
        $this->getJson('/api/perpustakaan/buku?q=kancil')->assertJsonPath('data.0.tersedia', 2)->assertJsonPath('data.0.dipinjam', 1);

        // Peninjau/guru tanpa submodul tidak bisa mencatat
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/perpustakaan/pinjam', ['jenis' => 'SISWA', 'id' => 'SIS-2', 'kode' => [$kode[1]]])->assertForbidden();

        // Perpanjang satu kali saja
        Sanctum::actingAs($petugas);
        $pid = $r->json('data.0.id');
        $this->postJson("/api/perpustakaan/pinjam/{$pid}/perpanjang")->assertOk()->assertJsonPath('data.jatuh_tempo', '2030-03-18');
        $this->postJson("/api/perpustakaan/pinjam/{$pid}/perpanjang")->assertStatus(422);

        // 12 Maret: Atlas terlambat 1 hari → muncul di Perlu Tindakan petugas dan wali kelas
        $this->jam('2030-03-12 08:00');
        $this->getJson('/api/perpustakaan/pinjam?status=TERLAMBAT')->assertJsonCount(1, 'data')->assertJsonPath('data.0.terlambat', 1)->assertJsonPath('data.0.peminjam', 'Ani');
        $jenis = fn(User $u) => collect((new NotifikasiService($u))->semua())->pluck('jenis')->all();
        $this->assertContains('pustaka-terlambat', $jenis($petugas));
        $this->assertContains('pustaka-kelas', $jenis($s->guruA));
        $this->assertNotContains('pustaka-kelas', $jenis($s->guruB));
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/perpustakaan/kelas')->assertOk()->assertJsonCount(2, 'data');

        // Kembali dengan memindai label; kondisi rusak ikut ke salinan
        Sanctum::actingAs($petugas);
        $this->postJson('/api/perpustakaan/kembali', ['kode' => $kode2, 'kondisi' => 'RUSAK'])->assertOk();
        $this->assertSame('RUSAK', PusEksemplar::where('kode', $kode2)->value('kondisi'));
        $this->postJson('/api/perpustakaan/kembali', ['kode' => $kode2])->assertStatus(422);
        $this->getJson('/api/perpustakaan/laporan?bulan=2030-03')->assertOk()
            ->assertJsonPath('data.sirkulasi.pinjam', 2)->assertJsonPath('data.sirkulasi.kembali_terlambat', 1)->assertJsonPath('data.per_kelas.0.kelas', '4A');
    }

    public function test_pinjam_kelas_guru_hilang_dan_impor(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->jam('2030-03-04 08:00');
        Sanctum::actingAs($s->admin);
        $this->putJson('/api/perpustakaan/aturan', ['lama_pinjam' => 7, 'lama_pinjam_kelas' => 30, 'maks_siswa' => 2, 'maks_guru' => 1, 'maks_perpanjang' => 1])->assertOk();

        // Impor: kategori boleh nama Indonesia; satu baris salah → tidak ada yang disimpan
        $this->postJson('/api/perpustakaan/buku/impor', ['baris' => [
            ['judul' => 'Matematika 4', 'kategori' => 'Buku pelajaran', 'jenjang' => '3-4', 'jumlah' => 4],
            ['judul' => '', 'kategori' => 'Cerita'],
        ]])->assertStatus(422)->assertJsonPath('galat.0', fn($m) => str_starts_with($m, 'Baris 3'));
        $this->postJson('/api/perpustakaan/buku/impor', ['baris' => [
            ['judul' => 'Matematika 4', 'kategori' => 'Buku pelajaran', 'jenjang' => '3-4', 'jumlah' => 4],
            ['judul' => 'Kamus Bahasa', 'kategori' => 'referensi', 'jumlah' => 1],
        ]])->assertOk();
        $paket = PusEksemplar::whereHas('buku', fn($q) => $q->where('judul', 'Matematika 4'))->pluck('kode')->all();
        $kamus = PusEksemplar::whereHas('buku', fn($q) => $q->where('judul', 'Kamus Bahasa'))->value('kode');
        $this->assertCount(4, $paket);

        // Pinjam kelas: tanpa batas jumlah, jatuh tempo memakai lama pinjam kelas
        $this->postJson('/api/perpustakaan/pinjam', ['jenis' => 'KELAS', 'id' => 'KLS-A', 'kode' => array_slice($paket, 0, 3)])
            ->assertCreated()->assertJsonCount(3, 'data')->assertJsonPath('data.0.jatuh_tempo', '2030-04-03')->assertJsonPath('data.0.peminjam', 'Kelas 4A');

        // Guru: batas 1 buku
        $this->postJson('/api/perpustakaan/pinjam', ['jenis' => 'GURU', 'id' => 'GR-B', 'kode' => [$paket[3], $kamus]])->assertStatus(422);
        $g = $this->postJson('/api/perpustakaan/pinjam', ['jenis' => 'GURU', 'id' => 'GR-B', 'kode' => [$kamus]])->assertCreated()->json('data.0.id');
        Sanctum::actingAs($s->guruB);
        $this->getJson('/api/perpustakaan/saya')->assertJsonCount(1, 'data')->assertJsonPath('data.0.judul', 'Kamus Bahasa');

        // Hilang: menunggu penggantian → salinan hilang dan tak bisa dipinjam; lalu diganti → kembali tersedia
        Sanctum::actingAs($s->admin);
        $this->postJson("/api/perpustakaan/pinjam/{$g}/hilang", ['tindak_lanjut' => 'MENUNGGU'])->assertOk()->assertJsonPath('data.status', 'HILANG');
        $this->assertSame('HILANG', PusEksemplar::where('kode', $kamus)->value('kondisi'));
        $this->postJson('/api/perpustakaan/pinjam', ['jenis' => 'SISWA', 'id' => 'SIS-4', 'kode' => [$kamus]])->assertStatus(422);
        $this->getJson('/api/perpustakaan/laporan?bulan=2030-03')->assertJsonCount(1, 'data.hilang');
        $this->postJson("/api/perpustakaan/pinjam/{$g}/hilang", ['tindak_lanjut' => 'DIGANTI', 'catatan' => 'Diganti buku baru'])->assertOk();
        $this->assertSame('BAIK', PusEksemplar::where('kode', $kamus)->value('kondisi'));
        $this->postJson('/api/perpustakaan/pinjam', ['jenis' => 'SISWA', 'id' => 'SIS-4', 'kode' => [$kamus]])->assertCreated();

        // Buku yang salinannya masih dipinjam tidak bisa dikeluarkan dari katalog
        $idPaket = PusEksemplar::where('kode', $paket[0])->value('id_buku');
        $this->postJson("/api/perpustakaan/buku/{$idPaket}/aktif", ['aktif' => false])->assertStatus(422);
        // Peninjau hanya membaca
        $this->getJson('/api/perpustakaan/ringkasan')->assertOk()->assertJsonPath('data.dipinjam', 4);
    }
}
