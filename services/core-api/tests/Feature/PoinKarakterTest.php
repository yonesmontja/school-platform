<?php

namespace Tests\Feature;

use App\Models\KarButir;
use App\Models\KarCatatan;
use App\Models\TransJurnal;
use App\Models\User;
use App\Services\NotifikasiService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Poin karakter (fitur C Tahap A): katalog, catat banyak siswa, jurnal anekdotal, ambang perlu bimbingan, sensitif, portal, rekap. */
class PoinKarakterTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_catat_rekap_ambang_sensitif_dan_portal(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        Carbon::setTestNow(Carbon::parse('2030-03-04 09:00', config('app.zona_sekolah')));
        $bantu = KarButir::where('nama', 'like', 'Membantu teman%')->firstOrFail();
        $terlambat = KarButir::where('nama', 'Terlambat masuk kelas')->firstOrFail();
        $kasar = KarButir::where('nama', 'like', 'Berkata kasar%')->firstOrFail();
        $this->assertGreaterThanOrEqual(20, KarButir::count());

        // Guru B (bukan wali kelas A) mencatat apresiasi untuk dua siswa kelas A, sekalian jurnal anekdotal (STNKM, bukan nilai rapor)
        Sanctum::actingAs($s->guruB);
        $this->getJson('/api/karakter/pilihan')->assertOk()->assertJsonPath('data.boleh.catat', true)->assertJsonPath('data.boleh.katalog', false);
        $this->getJson('/api/karakter/siswa?id_kelas=KLS-A')->assertOk()->assertJsonCount(3, 'data');
        $this->postJson('/api/karakter/catat', ['id_siswa' => ['SIS-1', 'SIS-2'], 'id_butir' => $bantu->id, 'tanggal' => '2030-03-04', 'keterangan' => 'Membantu membereskan buku', 'jurnal' => true])
            ->assertCreated()->assertJsonCount(2, 'data');
        $j = TransJurnal::where('id_siswa', 'SIS-1')->firstOrFail();
        $this->assertSame('PISAH', $j->mode_dampak);
        $this->assertEquals(2.0, $j->val_K);
        $this->assertStringStartsWith('[Poin karakter]', $j->narasi_kejadian);
        $this->assertSame('GR-B', $j->id_guru);
        // Guru B tidak bisa membuka rekap kelas A, tetapi melihat catatan buatannya sendiri
        $this->getJson('/api/karakter/rekap?id_kelas=KLS-A')->assertForbidden();
        $this->getJson('/api/karakter/catatan?saya=1')->assertOk()->assertJsonCount(2, 'data');
        // Validasi
        $this->postJson('/api/karakter/catat', ['id_siswa' => ['SIS-1'], 'id_butir' => $bantu->id, 'tanggal' => '2030-03-05'])->assertStatus(422);
        $this->postJson('/api/karakter/catat', ['id_siswa' => ['TIDAK-ADA'], 'id_butir' => $bantu->id, 'tanggal' => '2030-03-04'])->assertStatus(422);

        // Tiga catatan pembinaan untuk SIS-1 (satu sensitif) → mencapai ambang 3 dalam 30 hari
        $this->postJson('/api/karakter/catat', ['id_siswa' => ['SIS-1'], 'id_butir' => $terlambat->id, 'tanggal' => '2030-03-02'])->assertCreated();
        $this->postJson('/api/karakter/catat', ['id_siswa' => ['SIS-1'], 'id_butir' => $terlambat->id, 'tanggal' => '2030-03-03'])->assertCreated();
        $idSensitif = $this->postJson('/api/karakter/catat', ['id_siswa' => ['SIS-1'], 'id_butir' => $kasar->id, 'tanggal' => '2030-03-04',
            'keterangan' => 'Masalah keluarga, dibicarakan pribadi', 'sensitif' => true, 'jurnal' => true])->assertCreated()->json('data.0.id');
        $this->assertTrue(TransJurnal::where('narasi_kejadian', 'like', '%Berkata kasar%')->value('sensitif'));

        // Perlu Tindakan wali kelas A
        $butir = collect((new NotifikasiService($s->guruA))->semua())->firstWhere('jenis', 'karakter-bimbingan');
        $this->assertNotNull($butir);
        $this->assertSame(1, $butir['jumlah']);
        $this->assertNull(collect((new NotifikasiService($s->guruB))->semua())->firstWhere('jenis', 'karakter-bimbingan'));

        // Wali kelas A: rekap urut nama, perlu bimbingan, keterangan sensitif terbaca; tindak lanjut
        Sanctum::actingAs($s->guruA);
        $rk = $this->getJson('/api/karakter/rekap?id_kelas=KLS-A')->assertOk();
        $this->assertSame(['Ani', 'Budi', 'Citra'], array_column($rk->json('data.siswa'), 'nama_siswa'));
        $ani = $rk->json('data.siswa.0');
        $this->assertSame([3, 1, 3, true], [$ani['poin_apresiasi'], $ani['apresiasi'], $ani['pembinaan'], $ani['perlu_bimbingan']]);
        $this->assertStringContainsString('membantu teman', $ani['kalimat']);
        $this->assertSame('Masalah keluarga, dibicarakan pribadi', collect($this->getJson('/api/karakter/catatan?id_kelas=KLS-A&jenis=PEMBINAAN')->json('data'))->firstWhere('id', $idSensitif)['keterangan']);
        foreach (KarCatatan::where('jenis', 'PEMBINAAN')->pluck('id') as $id) {
            $this->putJson("/api/karakter/catatan/{$id}", ['tindak_lanjut' => 'Dinasihati dan orang tua diberi tahu'])->assertOk();
        }
        $this->assertNull(collect((new NotifikasiService($s->guruA))->semua())->firstWhere('jenis', 'karakter-bimbingan'));

        // Kepala sekolah boleh baca; peninjau tidak membaca keterangan sensitif
        $peninjau = User::create(['name' => 'Yayasan', 'username' => 'yys_' . uniqid(), 'password' => 'rahasia123', 'role' => 'yayasan', 'aktif' => true]);
        Sanctum::actingAs($peninjau);
        $c = collect($this->getJson('/api/karakter/catatan?id_kelas=KLS-A')->assertOk()->json('data'))->firstWhere('id', $idSensitif);
        $this->assertNull($c['keterangan']);
        $this->assertTrue($c['tersembunyi']);
        $this->postJson('/api/karakter/catat', ['id_siswa' => ['SIS-1'], 'id_butir' => $bantu->id, 'tanggal' => '2030-03-04'])->assertForbidden();

        // Portal siswa: apresiasi dan pembinaan tidak sensitif (dengan tindak lanjut); sensitif tidak tampil
        Sanctum::actingAs($s->siswa);
        $p = $this->getJson('/api/portal/karakter?id_siswa=SIS-1')->assertOk();
        $this->assertCount(3, $p->json('data'));
        $this->assertNull(collect($p->json('data'))->firstWhere('id', $idSensitif));
        $this->assertSame('Dinasihati dan orang tua diberi tahu', collect($p->json('data'))->firstWhere('jenis', 'PEMBINAAN')['tindak_lanjut']);
        $p->assertJsonPath('ringkas.poin_apresiasi', 3);
        $this->getJson('/api/portal/karakter?id_siswa=SIS-4')->assertForbidden();
        $this->getJson('/api/karakter/pilihan')->assertForbidden();

        // Ubah/hapus: guru B (pencatat) dalam 7 hari boleh; lewat 7 hari tidak; wali kelas tetap boleh. Jurnal otomatis ikut terhapus.
        $idBantu = KarCatatan::where('id_siswa', 'SIS-2')->value('id');
        Sanctum::actingAs($s->guruB);
        $this->putJson("/api/karakter/catatan/{$idBantu}", ['keterangan' => 'Diperbarui'])->assertOk();
        $this->putJson("/api/karakter/catatan/{$idBantu}", ['tindak_lanjut' => 'x'])->assertForbidden();
        Carbon::setTestNow(Carbon::parse('2030-03-20 09:00', config('app.zona_sekolah')));
        $this->deleteJson("/api/karakter/catatan/{$idBantu}")->assertForbidden();
        Sanctum::actingAs($s->guruA);
        $this->deleteJson("/api/karakter/catatan/{$idBantu}")->assertOk();
        $this->assertSame(0, TransJurnal::where('id_siswa', 'SIS-2')->count());

        // Katalog & aturan hanya admin/kepsek
        $this->postJson('/api/karakter/butir', ['nama' => 'X', 'jenis' => 'APRESIASI', 'kategori' => 'Kreativitas', 'poin' => 2, 'dimensi' => 'K'])->assertForbidden();
        Sanctum::actingAs($s->kepsek);
        $this->postJson('/api/karakter/butir', ['nama' => 'Menulis puisi', 'jenis' => 'APRESIASI', 'kategori' => 'Kreativitas', 'poin' => 4, 'dimensi' => 'S'])->assertCreated();
        $this->putJson("/api/karakter/butir/{$bantu->id}", ['nama' => $bantu->nama, 'jenis' => 'APRESIASI', 'kategori' => $bantu->kategori, 'poin' => 9, 'dimensi' => 'K', 'aktif' => false])->assertOk();
        $this->assertSame(3, KarCatatan::where('id_siswa', 'SIS-1')->where('jenis', 'APRESIASI')->value('poin'));
        $this->putJson('/api/karakter/aturan', ['ambang_pembinaan' => 5, 'rentang_hari' => 30, 'ubah_hari' => 7])->assertOk();
        $this->getJson('/api/karakter/pilihan')->assertJsonPath('data.aturan.ambang_pembinaan', 5)->assertJsonMissing(['nama' => $bantu->nama]);
    }
}
