<?php

namespace Tests\Feature;

use App\Models\Student;
use App\Models\UksObat;
use App\Models\UksPemeriksaan;
use App\Models\User;
use App\Services\NotifikasiService;
use App\Support\WhoImtU;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** UKS Tahap B: pemeriksaan berkala + status gizi IMT/U WHO, rekap skrining, stok obat P3K dan pengurangan otomatis dari kunjungan. */
class UksLanjutTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_rumus_who_sesuai_tabel_referensi(): void
    {
        // Kolom SD tabel WHO 2007 (laki-laki 61 bln; perempuan 108 bln) harus menghasilkan z bulat
        $this->assertSame(0.0, WhoImtU::z(15.264, 61, 'L'));
        $this->assertSame(2.0, WhoImtU::z(18.259, 61, 'L'));
        $this->assertSame(4.0, WhoImtU::z(22.072, 61, 'L'));
        $this->assertSame(-3.0, WhoImtU::z(12.118, 61, 'L'));
        $this->assertSame(-4.0, WhoImtU::z(11.204, 61, 'L'));
        $this->assertSame(1.0, WhoImtU::z(18.326, 108, 'P'));
        $this->assertNull(WhoImtU::z(16, 60, 'L'));
        $this->assertSame('KURANG', WhoImtU::status(-3.0));
        $this->assertSame('BAIK', WhoImtU::status(-2.0));
        $this->assertSame('BAIK', WhoImtU::status(1.0));
        $this->assertSame('LEBIH', WhoImtU::status(2.0));
        $this->assertSame('OBESITAS', WhoImtU::status(2.01));
        $this->assertSame('BURUK', WhoImtU::status(-3.01));
    }

    public function test_pemeriksaan_skrining_dan_stok_obat(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        Carbon::setTestNow(Carbon::parse('2030-03-04 09:00', config('app.zona_sekolah')));
        $jenis = fn(User $u) => collect((new NotifikasiService($u))->semua())->pluck('jenis')->all();
        Student::whereIn('id_siswa', ['SIS-1', 'SIS-2'])->update(['jenis_kelamin' => 'L', 'tgl_lahir' => '2021-03-01']);

        // Wali kelas A mengisi lembar pemeriksaan kelasnya
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/uks/pemeriksaan?id_kelas=KLS-A')->assertOk()->assertJsonCount(3, 'data.siswa');
        $baris = [
            ['id_siswa' => 'SIS-1', 'tinggi_cm' => 130, 'berat_kg' => 27.1, 'mata' => 'BAIK', 'gigi' => 'BAIK'],
            ['id_siswa' => 'SIS-2', 'tinggi_cm' => 130, 'berat_kg' => 36, 'mata' => 'PERLU', 'catatan' => 'Menyipit saat membaca papan'],
            ['id_siswa' => 'SIS-3', 'tinggi_cm' => 125, 'berat_kg' => 25],
        ];
        $this->postJson('/api/uks/pemeriksaan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'tanggal' => '2030-03-04', 'baris' => [['id_siswa' => 'SIS-1', 'tinggi_cm' => 130]]])
            ->assertStatus(422);
        $this->postJson('/api/uks/pemeriksaan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'tanggal' => '2030-03-05', 'baris' => $baris])->assertStatus(422);
        $this->postJson('/api/uks/pemeriksaan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'tanggal' => '2030-03-04', 'baris' => [['id_siswa' => 'SIS-4', 'tinggi_cm' => 130, 'berat_kg' => 30]]])
            ->assertStatus(422);
        $this->postJson('/api/uks/pemeriksaan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'tanggal' => '2030-03-04', 'baris' => $baris])
            ->assertOk()->assertJsonPath('message', 'Pemeriksaan 3 siswa disimpan.');
        $p1 = UksPemeriksaan::where('id_siswa', 'SIS-1')->first();
        $this->assertSame(108, $p1->umur_bulan);
        $this->assertSame('BAIK', $p1->status_gizi);
        $this->assertSame('OBESITAS', UksPemeriksaan::where('id_siswa', 'SIS-2')->value('status_gizi'));
        $p3 = UksPemeriksaan::where('id_siswa', 'SIS-3')->first();
        $this->assertSame(16.0, $p3->imt);
        $this->assertNull($p3->status_gizi); // tanpa tanggal lahir/jenis kelamin
        $this->assertContains('uks-periksa', $jenis($s->guruA));
        // Isi ulang tidak menggandakan; tindak lanjut menghapus pengingat
        $this->postJson('/api/uks/pemeriksaan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'tanggal' => '2030-03-04',
            'baris' => [$baris[1] + ['tindak_lanjut' => 'Disarankan periksa mata ke puskesmas']]])->assertOk();
        $this->assertSame(3, UksPemeriksaan::count());
        $this->assertNotContains('uks-periksa', $jenis($s->guruA));
        Sanctum::actingAs($s->guruB);
        $this->getJson('/api/uks/pemeriksaan?id_kelas=KLS-A')->assertForbidden();

        // Rekap skrining; peninjau tanpa daftar siswa
        Sanctum::actingAs($s->kepsek);
        $rk = $this->getJson('/api/uks/skrining?id_periode=PER-T')->assertOk();
        $this->assertSame(3, $rk->json('data.diperiksa'));
        $this->assertSame(1, collect($rk->json('data.gizi'))->firstWhere('kode', 'OBESITAS')['jumlah']);
        $this->assertSame(1, collect($rk->json('data.skrining'))->firstWhere('kode', 'mata')['perlu']);
        $this->assertSame(['SIS-2'], collect($rk->json('data.perlu'))->pluck('id_siswa')->all());
        $yys = User::create(['name' => 'Yayasan', 'username' => 'yys_' . uniqid(), 'password' => 'rahasia123', 'role' => 'yayasan', 'aktif' => true]);
        Sanctum::actingAs($yys);
        $this->assertNull($this->getJson('/api/uks/skrining?id_periode=PER-T')->assertOk()->json('data.perlu'));

        // Portal: riwayat pemeriksaan tanpa catatan petugas
        Sanctum::actingAs($s->siswa);
        $pm = $this->getJson('/api/portal/uks?id_siswa=SIS-1')->assertOk()->json('data.pemeriksaan');
        $this->assertSame('BAIK', $pm[0]['status_gizi']);
        $this->assertArrayNotHasKey('catatan', $pm[0]);

        // Stok obat: hanya petugas mengelola
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/uks/obat', ['nama' => 'Parasetamol 500 mg', 'satuan' => 'tablet'])->assertForbidden();
        Sanctum::actingAs($s->kepsek);
        $idObat = $this->postJson('/api/uks/obat', ['nama' => 'Parasetamol 500 mg', 'satuan' => 'tablet', 'stok_awal' => 10, 'stok_minimum' => 5, 'kedaluwarsa' => '2031-01-01'])
            ->assertCreated()->assertJsonPath('data.stok', 10)->json('data.id');
        $this->postJson('/api/uks/obat', ['nama' => 'parasetamol 500 mg', 'satuan' => 'tablet'])->assertStatus(422);

        // Kunjungan oleh guru mengambil obat dari stok
        $guruC = User::create(['name' => 'Guru C', 'username' => 'gc_' . uniqid(), 'password' => 'rahasia123', 'role' => 'guru', 'aktif' => true]);
        Sanctum::actingAs($guruC);
        $this->assertSame('Parasetamol 500 mg', collect($this->getJson('/api/uks/pilihan')->json('data.obat'))->first()['nama']);
        $kunjungan = ['id_siswa' => 'SIS-1', 'tanggal' => '2030-03-04', 'jam' => '08:30', 'keluhan_kategori' => 'DEMAM', 'keluhan' => 'Badan hangat', 'hasil' => 'ISTIRAHAT',
            'id_obat' => $idObat, 'jumlah_obat' => 2, 'obat_konfirmasi_ortu' => true];
        $this->postJson('/api/uks/kunjungan', array_merge($kunjungan, ['jumlah_obat' => 20]))->assertStatus(422)->assertJsonValidationErrors('jumlah_obat');
        $this->assertSame(10, UksObat::find($idObat)->stok);
        $idK = $this->postJson('/api/uks/kunjungan', $kunjungan)->assertCreated()->assertJsonPath('data.obat', 'Parasetamol 500 mg 2 tablet')->json('data.id');
        $this->assertSame(8, UksObat::find($idObat)->stok);
        $this->putJson("/api/uks/kunjungan/{$idK}", array_merge($kunjungan, ['jumlah_obat' => 3, 'obat' => null]))->assertOk();
        $this->assertSame(7, UksObat::find($idObat)->stok);
        $this->deleteJson("/api/uks/kunjungan/{$idK}")->assertOk();
        $this->assertSame(10, UksObat::find($idObat)->stok);

        // Buang, opname, pengingat stok menipis & kedaluwarsa
        Sanctum::actingAs($s->kepsek);
        $this->postJson("/api/uks/obat/{$idObat}/mutasi", ['jenis' => 'BUANG', 'jumlah' => 11])->assertStatus(422);
        $this->postJson("/api/uks/obat/{$idObat}/mutasi", ['jenis' => 'BUANG', 'jumlah' => 6, 'keterangan' => 'Rusak'])->assertOk()->assertJsonPath('data.stok', 4);
        $this->assertContains('uks-stok', $jenis($s->kepsek));
        $this->assertNotContains('uks-kedaluwarsa', $jenis($s->kepsek));
        $this->putJson("/api/uks/obat/{$idObat}", ['nama' => 'Parasetamol 500 mg', 'satuan' => 'tablet', 'stok_minimum' => 2, 'kedaluwarsa' => '2030-03-20'])->assertOk();
        $this->assertNotContains('uks-stok', $jenis($s->kepsek));
        $this->assertContains('uks-kedaluwarsa', $jenis($s->kepsek));
        $this->assertNotContains('uks-stok', $jenis($s->guruA));
        $this->postJson("/api/uks/obat/{$idObat}/mutasi", ['jenis' => 'OPNAME', 'jumlah' => 9])->assertOk()->assertJsonPath('data.stok', 9);
        $m = $this->getJson("/api/uks/obat/{$idObat}/riwayat")->assertOk()->json('data.mutasi');
        $this->assertSame(['OPNAME', 5], [$m[0]['jenis'], $m[0]['jumlah']]);
        $this->assertSame(7, count($m)); // awal, keluar, koreksi + keluar, kembali, buang, opname
    }
}
