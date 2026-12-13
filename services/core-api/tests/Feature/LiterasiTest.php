<?php

namespace Tests\Feature;

use App\Models\PusBuku;
use App\Models\PusJurnal;
use App\Services\NotifikasiService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Perpustakaan Tahap B: jurnal membaca dari portal, pemeriksaan wali kelas, target per kelas, rekap tanpa peringkat. */
class LiterasiTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_jurnal_portal_periksa_wali_target_dan_rekap(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        Carbon::setTestNow(Carbon::parse('2030-03-04 19:00', config('app.zona_sekolah')));
        $buku = PusBuku::create(['judul' => 'Si Kancil dan Buaya', 'penulis' => 'Anonim', 'kategori' => 'CERITA', 'aktif' => true]);

        // Siswa mencatat dari portal: dari katalog (judul/penulis terisi otomatis) dan judul bebas
        Sanctum::actingAs($s->siswa);
        $this->getJson('/api/portal/literasi/buku?q=kancil')->assertOk()->assertJsonPath('data.0.id', $buku->id);
        $this->postJson('/api/portal/literasi', ['id_siswa' => 'SIS-1', 'tanggal' => '2030-03-04', 'id_buku' => $buku->id, 'menit' => 20, 'selesai' => true])
            ->assertOk()->assertJsonPath('data.judul', 'Si Kancil dan Buaya')->assertJsonPath('data.penulis', 'Anonim');
        $id2 = $this->postJson('/api/portal/literasi', ['id_siswa' => 'SIS-1', 'tanggal' => '2030-03-03', 'judul' => 'Majalah Bobo', 'halaman' => 12])->assertOk()->json('data.id');
        // Validasi: tanggal depan, tanpa menit/halaman, tanpa judul, anak orang lain
        $this->postJson('/api/portal/literasi', ['id_siswa' => 'SIS-1', 'tanggal' => '2030-03-05', 'judul' => 'X', 'menit' => 5])->assertStatus(422);
        $this->postJson('/api/portal/literasi', ['id_siswa' => 'SIS-1', 'tanggal' => '2030-03-04', 'judul' => 'X'])->assertStatus(422)->assertJsonValidationErrors('menit');
        $this->postJson('/api/portal/literasi', ['id_siswa' => 'SIS-1', 'tanggal' => '2030-03-04', 'menit' => 5])->assertStatus(422)->assertJsonValidationErrors('judul');
        $this->postJson('/api/portal/literasi', ['id_siswa' => 'SIS-2', 'tanggal' => '2030-03-04', 'judul' => 'X', 'menit' => 5])->assertForbidden();
        $this->putJson("/api/portal/literasi/{$id2}", ['tanggal' => '2030-03-03', 'judul' => 'Majalah Bobo', 'halaman' => 15, 'selesai' => true])->assertOk()->assertJsonPath('data.halaman', 15);

        $r = $this->getJson('/api/portal/literasi?id_siswa=SIS-1')->assertOk();
        $r->assertJsonPath('boleh_isi', true)->assertJsonPath('target', null)->assertJsonPath('kemajuan.buku_selesai', 2)
            ->assertJsonPath('kemajuan.catatan', 2)->assertJsonPath('kemajuan.menit', 20)->assertJsonCount(2, 'data');
        // Siswa tidak bisa membuka rekap kelas
        $this->getJson('/api/perpustakaan/literasi/rekap?id_kelas=KLS-A')->assertForbidden();

        // Perlu Tindakan wali kelas
        $butir = collect((new NotifikasiService($s->guruA))->semua())->firstWhere('jenis', 'pustaka-jurnal');
        $this->assertNotNull($butir);
        $this->assertSame(2, $butir['jumlah']);

        // Guru B (wali kelas lain) tidak boleh melihat/memeriksa kelas A; guru A boleh
        Sanctum::actingAs($s->guruB);
        $this->getJson('/api/perpustakaan/literasi/rekap?id_kelas=KLS-A')->assertForbidden();
        $this->postJson('/api/perpustakaan/literasi/periksa', ['id' => [$id2]])->assertForbidden();
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/perpustakaan/literasi/pilihan')->assertOk()->assertJsonPath('data.semua', false)->assertJsonCount(1, 'data.kelas');
        $this->putJson('/api/perpustakaan/literasi/target', ['id_kelas' => 'KLS-A', 'target_buku' => 2])->assertOk();
        $this->getJson('/api/perpustakaan/literasi/jurnal?id_kelas=KLS-A&status=BELUM')->assertOk()->assertJsonCount(2, 'data');
        $this->postJson('/api/perpustakaan/literasi/periksa', ['id' => [$id2], 'tanggapan' => 'Bagus, lanjutkan!'])->assertOk();

        $rk = $this->getJson('/api/perpustakaan/literasi/rekap?id_kelas=KLS-A')->assertOk();
        $rk->assertJsonPath('data.target', 2)->assertJsonPath('data.boleh_periksa', true)->assertJsonPath('data.ringkas.tercapai', 1)
            ->assertJsonPath('data.ringkas.aktif_membaca', 1)->assertJsonPath('data.ringkas.belum_diperiksa', 1);
        // Urut nama, bukan menurut banyaknya bacaan (tanpa peringkat)
        $this->assertSame(['Ani', 'Budi', 'Citra'], array_column($rk->json('data.siswa'), 'nama_siswa'));

        // Catatan yang sudah diperiksa terkunci bagi siswa; tanggapan wali tampil di portal
        Sanctum::actingAs($s->siswa);
        $this->putJson("/api/portal/literasi/{$id2}", ['tanggal' => '2030-03-03', 'judul' => 'Ubah', 'halaman' => 1])->assertStatus(422);
        $this->deleteJson("/api/portal/literasi/{$id2}")->assertStatus(422);
        $p = $this->getJson('/api/portal/literasi?id_siswa=SIS-1')->assertOk();
        $p->assertJsonPath('target', 2);
        $this->assertSame('Bagus, lanjutkan!', collect($p->json('data'))->firstWhere('id', $id2)['tanggapan']);

        // Staf membuka dashboard pribadi siswa: boleh lihat, tidak boleh mengisi
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/portal/literasi?id_siswa=SIS-1')->assertOk()->assertJsonPath('boleh_isi', false);
        $this->postJson('/api/portal/literasi', ['id_siswa' => 'SIS-1', 'tanggal' => '2030-03-04', 'judul' => 'X', 'menit' => 5])->assertForbidden();

        // Kepala sekolah: ringkasan semua kelas; batal periksa
        Sanctum::actingAs($s->kepsek);
        $sek = $this->getJson('/api/perpustakaan/literasi/rekap')->assertOk();
        $this->assertSame(2, collect($sek->json('data.kelas'))->firstWhere('id_kelas', 'KLS-A')['buku_selesai']);
        $this->postJson('/api/perpustakaan/literasi/periksa', ['id' => [$id2], 'batal' => true])->assertOk();
        $this->assertNull(PusJurnal::find($id2)->diperiksa_pada);
        $this->putJson('/api/perpustakaan/literasi/target', ['id_kelas' => 'KLS-A', 'target_buku' => null])->assertOk();
        $this->getJson('/api/perpustakaan/literasi/rekap?id_kelas=KLS-A')->assertJsonPath('data.target', null);
    }
}
