<?php

namespace Tests\Feature;

use App\Models\TransPresensi;
use App\Models\UksKunjungan;
use App\Models\User;
use App\Services\NotifikasiService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** UKS (fitur D Tahap A): kunjungan oleh guru, izin obat, profil kesehatan dari portal, presensi Sakit, kabar orang tua, rekap, hak akses. */
class UksTest extends TestCase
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

    private function kunjungan(array $x = []): array
    {
        return $x + ['id_siswa' => 'SIS-1', 'tanggal' => '2030-03-04', 'jam' => '08:30', 'keluhan_kategori' => 'PUSING', 'keluhan' => 'Pusing sejak pagi', 'hasil' => 'KEMBALI'];
    }

    public function test_kunjungan_profil_presensi_kabar_dan_akses(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->jam('2030-03-04 09:00');
        $jenis = fn(User $u) => collect((new NotifikasiService($u))->semua())->pluck('jenis')->all();
        $guruC = User::create(['name' => 'Guru C', 'username' => 'gc_' . uniqid(), 'password' => 'rahasia123', 'role' => 'guru', 'aktif' => true]);

        // Guru biasa (bukan wali, tanpa submodul) mencatat kunjungan; obat tanpa izin orang tua perlu konfirmasi
        Sanctum::actingAs($guruC);
        $this->getJson('/api/uks/pilihan')->assertOk()->assertJsonPath('data.boleh.catat', true)->assertJsonPath('data.boleh.petugas', false);
        $this->getJson('/api/uks/siswa?q=Ani')->assertOk()->assertJsonPath('data.0.label.ada_profil', false);
        $id1 = $this->postJson('/api/uks/kunjungan', $this->kunjungan())->assertCreated()->assertJsonPath('data.lengkap', false)->json('data.id');
        $this->postJson('/api/uks/kunjungan', $this->kunjungan(['obat' => 'Parasetamol 1 tablet']))->assertStatus(422)->assertJsonValidationErrors('obat_konfirmasi_ortu');
        $this->postJson('/api/uks/kunjungan', $this->kunjungan(['jam' => '10:00']))->assertStatus(422)->assertJsonValidationErrors('jam');
        $this->postJson('/api/uks/kunjungan', $this->kunjungan(['obat' => 'Parasetamol 1 tablet', 'obat_konfirmasi_ortu' => true]))->assertCreated()
            ->assertJsonPath('data.obat_konfirmasi_ortu', true);
        $this->getJson('/api/uks/rincian/SIS-1')->assertForbidden();
        $this->getJson('/api/uks/kunjungan')->assertOk()->assertJsonCount(2, 'data');

        // Orang tua/siswa mengisi profil kesehatan + izin obat di portal → menunggu diperiksa
        Sanctum::actingAs($s->siswa);
        $this->postJson('/api/portal/uks/profil', ['id_siswa' => 'SIS-1', 'golongan_darah' => 'O', 'alergi' => 'Udang', 'kondisi' => 'Asma ringan',
            'darurat_nama' => 'Ibu Ani', 'darurat_wa' => '081234567890', 'izin_obat' => true])->assertOk()->assertJsonPath('data.profil.status', 'MENUNGGU');
        $this->getJson('/api/portal/uks?id_siswa=SIS-1')->assertOk()->assertJsonCount(2, 'data.kunjungan')->assertJsonPath('data.profil.alergi', 'Udang');
        $this->postJson('/api/portal/uks/profil', ['id_siswa' => 'SIS-4', 'alergi' => 'X'])->assertForbidden();
        $this->getJson('/api/uks/pilihan')->assertForbidden();

        // Pencatat melihat label peringatan; obat kini boleh tanpa konfirmasi
        Sanctum::actingAs($guruC);
        $this->getJson('/api/uks/siswa?q=Ani')->assertOk()->assertJsonPath('data.0.label.alergi', 'Udang')->assertJsonPath('data.0.label.izin_obat', true);
        $this->postJson('/api/uks/kunjungan', $this->kunjungan(['obat' => 'Minyak kayu putih']))->assertCreated();

        // Kepala sekolah = petugas: Perlu Tindakan profil & kunjungan perlu dilengkapi; periksa profil
        $this->assertContains('uks-profil', $jenis($s->kepsek));
        $this->assertContains('uks-lengkapi', $jenis($s->kepsek));
        Sanctum::actingAs($s->kepsek);
        $this->putJson('/api/uks/profil/SIS-1/periksa', ['catatan_petugas' => 'Inhaler dibawa di tas'])->assertOk()->assertJsonPath('data.status', 'DIPERIKSA');
        $this->putJson("/api/uks/kunjungan/{$id1}", $this->kunjungan(['tindakan' => 'Istirahat 15 menit, minum air']))->assertOk()->assertJsonPath('data.lengkap', true);
        $this->assertNotContains('uks-profil', $jenis($s->kepsek));

        // Wali kelas A: rincian siswa kelasnya + uks-sering (3 kunjungan dalam 14 hari)
        $this->assertContains('uks-sering', $jenis($s->guruA));
        $this->assertNotContains('uks-sering', $jenis($s->guruB));
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/uks/rincian/SIS-1')->assertOk()->assertJsonPath('data.profil.kondisi', 'Asma ringan')->assertJsonCount(3, 'data.kunjungan');
        $this->getJson('/api/uks/profil?id_kelas=KLS-A')->assertOk()->assertJsonCount(3, 'data');
        $this->getJson('/api/uks/profil?id_kelas=KLS-B')->assertForbidden();

        // Dipulangkan: presensi Hadir menjadi Sakit, kabar WA disiapkan (nomor kontak darurat, WA API belum aktif)
        TransPresensi::create(['id_presensi' => 'PRS-' . Str::uuid(), 'tanggal' => '2030-03-04', 'id_siswa' => 'SIS-1', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'status_kehadiran' => 'HADIR', 'sumber' => 'HARIAN']);
        $r = $this->postJson('/api/uks/kunjungan', $this->kunjungan(['keluhan_kategori' => 'DEMAM', 'keluhan' => 'Badan panas', 'suhu' => 38.4, 'hasil' => 'PULANG',
            'dijemput' => 'Ibu Ani', 'tandai_sakit' => true]))->assertCreated();
        $r->assertJsonPath('presensi.dicatat', true)->assertJsonPath('wa.status', 'SIAP')->assertJsonPath('data.presensi_sakit', true);
        $this->assertStringContainsString('wa.me/6281234567890', $r->json('wa.tautan'));
        $this->assertStringContainsString('dipulangkan', $r->json('wa.pesan'));
        $p = TransPresensi::where('id_siswa', 'SIS-1')->whereDate('tanggal', '2030-03-04')->first();
        $this->assertSame('SAKIT', $p->status_kehadiran);
        $this->assertSame('UKS', $p->sumber);
        $this->assertStringNotContainsString('panas', (string) $p->keterangan);
        // Rujuk wajib tempat; siswa tanpa nomor → TANPA_NOMOR; sudah Izin → presensi tidak diubah
        $this->postJson('/api/uks/kunjungan', $this->kunjungan(['id_siswa' => 'SIS-2', 'hasil' => 'RUJUK']))->assertStatus(422)->assertJsonValidationErrors('rujukan');
        TransPresensi::create(['id_presensi' => 'PRS-' . Str::uuid(), 'tanggal' => '2030-03-04', 'id_siswa' => 'SIS-2', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'status_kehadiran' => 'IZIN', 'sumber' => 'HARIAN']);
        $this->postJson('/api/uks/kunjungan', $this->kunjungan(['id_siswa' => 'SIS-2', 'hasil' => 'RUJUK', 'rujukan' => 'Puskesmas', 'tandai_sakit' => true]))->assertCreated()
            ->assertJsonPath('wa.status', 'TANPA_NOMOR')->assertJsonPath('presensi.dicatat', false);

        // Jam tenang: kabari ulang ditahan
        $idPulang = $r->json('data.id');
        $this->jam('2030-03-04 21:30');
        $this->postJson("/api/uks/kunjungan/{$idPulang}/kabari")->assertOk()->assertJsonPath('wa.status', 'TENANG');
        $this->postJson("/api/uks/kunjungan/{$idPulang}/kabari", ['tandai_terkirim' => true])->assertOk()->assertJsonPath('data.wa_status', 'TERKIRIM');

        // Portal menampilkan kunjungan tanpa status WA internal
        Sanctum::actingAs($s->siswa);
        $k = collect($this->getJson('/api/portal/uks?id_siswa=SIS-1')->json('data.kunjungan'));
        $this->assertSame(4, $k->count());
        $this->assertArrayNotHasKey('wa_status', $k->first());

        // Esok hari: pencatat tidak bisa mengubah lagi, petugas bisa; hapus oleh petugas
        $this->jam('2030-03-05 08:00');
        Sanctum::actingAs($guruC);
        $this->putJson("/api/uks/kunjungan/{$id1}", $this->kunjungan())->assertForbidden();
        Sanctum::actingAs($s->kepsek);
        $this->deleteJson("/api/uks/kunjungan/{$id1}")->assertOk();

        // Rekap bulanan; peninjau melihat angka tanpa daftar siswa dan tidak bisa membuka daftar kunjungan
        $rk = $this->getJson('/api/uks/rekap?bulan=2030-03')->assertOk();
        $this->assertSame(4, $rk->json('data.jumlah'));
        $this->assertSame(2, collect($rk->json('data.per_hasil'))->whereIn('kode', ['PULANG', 'RUJUK'])->sum('jumlah'));
        $this->assertNotNull($rk->json('data.sering'));
        $yys = User::create(['name' => 'Yayasan', 'username' => 'yys_' . uniqid(), 'password' => 'rahasia123', 'role' => 'yayasan', 'aktif' => true]);
        Sanctum::actingAs($yys);
        $this->assertNull($this->getJson('/api/uks/rekap?bulan=2030-03')->assertOk()->json('data.sering'));
        $this->getJson('/api/uks/kunjungan')->assertForbidden();
        $this->postJson('/api/uks/kunjungan', $this->kunjungan())->assertForbidden();
        $this->assertSame(4, UksKunjungan::count());
        Sanctum::actingAs($s->guruA);
        $this->deleteJson('/api/uks/profil/SIS-1')->assertForbidden();
        Sanctum::actingAs($s->kepsek);
        $this->deleteJson('/api/uks/profil/SIS-1')->assertOk();
        $this->assertSame(0, \App\Models\UksProfil::count());
    }
}
