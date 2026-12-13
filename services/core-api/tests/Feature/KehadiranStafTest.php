<?php

namespace Tests\Feature;

use App\Models\KehadiranStaf;
use App\Models\OperatorSekolah;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Kehadiran guru & staf (Tahap A): Hadir/Pulang dari HP dengan radius, status otomatis, tinjauan, koreksi, rekap, aturan, Perlu Tindakan. */
class KehadiranStafTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private const LAT = -2.5330000;
    private const LNG = 140.7170000;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function jam(string $waktu): void
    {
        Carbon::setTestNow(Carbon::parse($waktu, config('app.zona_sekolah')));
    }

    private function operator(array $submodul = []): User
    {
        $u = User::create(['name' => 'Operator TU', 'username' => 'op_' . uniqid(), 'password' => 'rahasia123', 'role' => 'operator', 'aktif' => true]);
        if ($submodul) OperatorSekolah::create(['id_user' => $u->id, 'submodul' => $submodul, 'ditunjuk_oleh' => $this->sekolah->kepsek->id]);
        return $u;
    }

    private function aturLokasi(): void
    {
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->putJson('/api/kehadiran-staf/aturan', ['lintang' => self::LAT, 'bujur' => self::LNG, 'radius_m' => 150, 'toleransi_menit' => 15,
            'jam' => ['1' => ['masuk' => '07:00', 'pulang' => '13:00'], '2' => ['masuk' => '07:00', 'pulang' => '13:00'], '3' => ['masuk' => '07:00', 'pulang' => '13:00'],
                '4' => ['masuk' => '07:00', 'pulang' => '13:00'], '5' => ['masuk' => '07:00', 'pulang' => '11:30']]])->assertOk();
    }

    public function test_hadir_pulang_radius_status_dan_tinjauan(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        // Aturan hanya admin/kepala sekolah; guru ditolak
        Sanctum::actingAs($s->guruA);
        $this->putJson('/api/kehadiran-staf/aturan', ['radius_m' => 100, 'toleransi_menit' => 10, 'jam' => ['1' => ['masuk' => '07:00', 'pulang' => '13:00']]])->assertForbidden();
        $this->aturLokasi();

        // Senin 4 Maret 2030, 07.10: guru A di sekolah (± 40 m) → Hadir, dalam radius
        $this->jam('2030-03-04 07:10');
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'MASUK', 'lintang' => self::LAT + 0.0003, 'bujur' => self::LNG, 'akurasi' => 12])
            ->assertOk()->assertJsonPath('status.kode', 'HADIR')->assertJsonPath('catatan.lokasi_masuk', 'DALAM')->assertJsonPath('catatan.jam_masuk', '07:10');
        $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'MASUK'])->assertStatus(422);
        // Koordinat orangnya tidak disimpan, hanya jarak
        $this->assertFalse(Schema::hasColumn('kehadiran_staf', 'lintang'));
        $this->assertLessThan(60, KehadiranStaf::where('id_user', $s->guruA->id)->value('jarak_masuk'));

        // 07.30: guru B ± 1 km dari sekolah → Terlambat 30 menit, luar radius, menunggu tinjauan
        $this->jam('2030-03-04 07:30');
        Sanctum::actingAs($s->guruB);
        $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'PULANG'])->assertStatus(422); // belum masuk
        $r = $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'MASUK', 'lintang' => self::LAT + 0.009, 'bujur' => self::LNG, 'akurasi' => 20])->assertOk();
        $r->assertJsonPath('status.kode', 'TERLAMBAT')->assertJsonPath('status.terlambat_menit', 30)->assertJsonPath('catatan.lokasi_masuk', 'LUAR')->assertJsonPath('catatan.perlu_tinjau', true);
        $this->assertStringContainsString('ditinjau kepala sekolah', $r->json('message'));

        // Guru A pulang 12.30 → pulang cepat
        $this->jam('2030-03-04 12:30');
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'PULANG', 'lintang' => self::LAT, 'bujur' => self::LNG])->assertOk()->assertJsonPath('status.pulang_cepat', true);

        // Pantauan harian: guru & operator tanpa submodul ditolak; kepala sekolah melihat semua (kepala sekolah sendiri belum presensi)
        $this->getJson('/api/kehadiran-staf/harian?tanggal=2030-03-04')->assertForbidden();
        $op = $this->operator();
        Sanctum::actingAs($op);
        $this->getJson('/api/kehadiran-staf/harian?tanggal=2030-03-04')->assertForbidden();
        Sanctum::actingAs($s->kepsek);
        $h = $this->getJson('/api/kehadiran-staf/harian?tanggal=2030-03-04')->assertOk();
        $h->assertJsonPath('hitung.HADIR', 1)->assertJsonPath('hitung.TERLAMBAT', 1)->assertJsonPath('hitung.BELUM', 2)->assertJsonPath('perlu_tinjau', 1);
        $this->assertSame(['kepsek', 'guru', 'guru', 'operator'], collect($h->json('staf'))->pluck('role')->all()); // admin tidak diabsen

        // Tinjauan: hanya kepala sekolah; menolak wajib beralasan → hari itu tanpa keterangan
        $idB = KehadiranStaf::where('id_user', $s->guruB->id)->value('id');
        Sanctum::actingAs($s->admin);
        $this->postJson("/api/kehadiran-staf/{$idB}/tinjau", ['keputusan' => 'DITERIMA'])->assertForbidden();
        Sanctum::actingAs($s->kepsek);
        $this->postJson("/api/kehadiran-staf/{$idB}/tinjau", ['keputusan' => 'DITOLAK'])->assertStatus(422);
        $this->postJson("/api/kehadiran-staf/{$idB}/tinjau", ['keputusan' => 'DITOLAK', 'catatan' => 'Tidak di sekolah'])->assertOk()->assertJsonPath('status.kode', 'TANPA_KETERANGAN');

        // Setelah jam pulang: yang belum presensi menjadi tanpa keterangan; guru A tidak "belum pulang"
        $this->jam('2030-03-04 14:00');
        $h = $this->getJson('/api/kehadiran-staf/harian?tanggal=2030-03-04')->assertOk();
        $this->assertSame('TANPA_KETERANGAN', collect($h->json('staf'))->firstWhere('role', 'kepsek')['status']['kode']);
        $this->assertFalse(collect($h->json('staf'))->firstWhere('id_user', $s->guruA->id)['status']['belum_pulang']);

        // Minggu bukan hari kerja
        $h = $this->getJson('/api/kehadiran-staf/harian?tanggal=2030-03-03')->assertOk()->assertJsonPath('bukan_hari_kerja', 'Hari Minggu');
        $this->assertSame('LIBUR', $h->json('staf.0.status.kode'));
    }

    public function test_presensi_offline_memakai_jam_dari_hp_dengan_batas(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->jam('2030-03-05 09:00');
        Sanctum::actingAs($s->guruA);
        // Lokasi sekolah belum diatur: lokasi tidak dicek & tidak perlu tinjauan; jam dari antrean HP (07.05) dipakai
        $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'MASUK', 'waktu' => Carbon::parse('2030-03-05 07:05', config('app.zona_sekolah'))->toIso8601String()])
            ->assertOk()->assertJsonPath('catatan.jam_masuk', '07:05')->assertJsonPath('catatan.offline_masuk', true)
            ->assertJsonPath('catatan.lokasi_masuk', null)->assertJsonPath('catatan.perlu_tinjau', false)->assertJsonPath('status.kode', 'HADIR');
        // Jam masa depan diabaikan → jam server
        Sanctum::actingAs($s->guruB);
        $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'MASUK', 'waktu' => '2030-03-05T11:00:00+09:00'])
            ->assertOk()->assertJsonPath('catatan.jam_masuk', '09:00')->assertJsonPath('catatan.offline_masuk', false);
        // Admin tidak diabsen
        Sanctum::actingAs($s->admin);
        $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'MASUK'])->assertForbidden();
    }

    public function test_koreksi_manual_rekap_bulanan_dan_hak_petugas_kepegawaian(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->aturLokasi();
        $petugas = $this->operator(['KEPEGAWAIAN']);
        $this->jam('2030-03-06 08:00');

        // Petugas Kepegawaian mencatat izin guru A hari ini; guru A tidak bisa lagi menekan Hadir
        Sanctum::actingAs($petugas);
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruA->id, 'tanggal' => '2030-03-06', 'keterangan_status' => 'IZIN', 'jam_masuk' => '07:00'])->assertStatus(422);
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->admin->id, 'tanggal' => '2030-03-06', 'keterangan_status' => 'IZIN'])->assertStatus(422);
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruA->id, 'tanggal' => '2030-03-06', 'keterangan_status' => 'IZIN', 'keterangan' => 'Urusan keluarga'])
            ->assertOk()->assertJsonPath('status.kode', 'IZIN');
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'MASUK'])->assertStatus(422);
        // Guru biasa tidak bisa mengoreksi
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruB->id, 'tanggal' => '2030-03-04', 'jam_masuk' => '07:00'])->assertForbidden();

        // Petugas mencatat manual guru B Senin 07.40 (terlambat 40 menit) dan Selasa 07.00–13.00; jam masa depan ditolak
        Sanctum::actingAs($petugas);
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruB->id, 'tanggal' => '2030-03-04', 'jam_masuk' => '07:40', 'jam_pulang' => '13:00'])->assertOk()->assertJsonPath('status.kode', 'TERLAMBAT');
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruB->id, 'tanggal' => '2030-03-05', 'jam_masuk' => '07:00', 'jam_pulang' => '13:00'])->assertOk()->assertJsonPath('status.kode', 'HADIR');
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruB->id, 'tanggal' => '2030-03-07', 'jam_masuk' => '07:00'])->assertStatus(422);
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruB->id, 'tanggal' => '2030-03-04', 'jam_masuk' => '07:40', 'jam_pulang' => '07:00'])->assertStatus(422);
        // Cuti ke depan boleh
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruB->id, 'tanggal' => '2030-03-08', 'keterangan_status' => 'CUTI'])->assertOk();

        // Rekap Maret (sampai Rabu 6 Maret): 4 hari kerja (Jumat 1, Senin 4, Selasa 5, Rabu 6)
        $r = $this->getJson('/api/kehadiran-staf/rekap?bulan=2030-03')->assertOk();
        $this->assertSame(4, $r->json('hari_kerja'));
        $b = collect($r->json('staf'))->firstWhere('id_user', $s->guruB->id);
        $this->assertSame(1, $b['jumlah']['HADIR']);
        $this->assertSame(1, $b['jumlah']['TERLAMBAT']);
        $this->assertSame(40, $b['menit_terlambat']);
        // Jumat 1 tanpa keterangan; Rabu 6 masih "belum" (sebelum jam pulang) dan tidak dihitung
        $this->assertSame(1, $b['jumlah']['TANPA_KETERANGAN']);
        $this->assertSame(3, $b['hari_kerja']);
        $this->assertEqualsWithDelta(66.7, $b['persen_hadir'], 0.01);
        $this->assertNull($b['harian']['2030-03-08']); // tanggal yang belum tiba tidak dihitung
        $this->assertSame(0, $b['jumlah']['CUTI']);
        $a = collect($r->json('staf'))->firstWhere('id_user', $s->guruA->id);
        $this->assertSame(1, $a['jumlah']['IZIN']);

        // Peninjau membaca, tidak mengubah
        $yayasan = User::create(['name' => 'Yayasan', 'username' => 'yys_' . uniqid(), 'password' => 'rahasia123', 'role' => 'yayasan', 'aktif' => true]);
        Sanctum::actingAs($yayasan);
        $this->getJson('/api/kehadiran-staf/rekap?bulan=2030-03')->assertOk();
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruB->id, 'tanggal' => '2030-03-05', 'keterangan_status' => 'SAKIT'])->assertForbidden();

        // Semua isian kosong menghapus catatan
        Sanctum::actingAs($s->kepsek);
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruB->id, 'tanggal' => '2030-03-05'])->assertOk();
        $this->assertFalse(KehadiranStaf::where('id_user', $s->guruB->id)->where('tanggal', '2030-03-05')->exists());
    }

    public function test_hari_ini_dan_perlu_tindakan(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->aturLokasi();
        $this->jam('2030-03-04 07:30');
        Sanctum::actingAs($s->guruB);
        $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'MASUK'])->assertOk()->assertJsonPath('catatan.lokasi_masuk', 'TANPA');

        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/hari-ini')->assertOk()->assertJsonPath('kehadiran_staf.wajib', true)->assertJsonPath('kehadiran_staf.status.kode', 'BELUM')
            ->assertJsonPath('kehadiran_staf.jadwal.masuk', '07:00')->assertJsonMissingPath('kehadiran_staf.sekolah');
        $jenis = collect($this->getJson('/api/notifikasi')->assertOk()->json('data') ?? $this->getJson('/api/notifikasi')->json())->pluck('jenis');
        $this->assertContains('kehadiran-saya', $jenis);

        Sanctum::actingAs($s->kepsek);
        $this->getJson('/api/hari-ini')->assertOk()->assertJsonPath('kehadiran_staf.sekolah.perlu_tinjau', 1)->assertJsonPath('kehadiran_staf.sekolah.jumlah_staf', 3);
        $jenis = collect($this->getJson('/api/notifikasi')->json('data') ?? $this->getJson('/api/notifikasi')->json())->pluck('jenis');
        $this->assertContains('kehadiran-sekolah', $jenis);
        $this->assertContains('kehadiran-tinjau', $jenis);

        // Sebelum jam masuk + toleransi tidak ada pengingat
        $this->jam('2030-03-04 07:10');
        Sanctum::actingAs($s->guruA);
        $jenis = collect($this->getJson('/api/notifikasi')->json('data') ?? $this->getJson('/api/notifikasi')->json())->pluck('jenis');
        $this->assertNotContains('kehadiran-saya', $jenis);
    }
}
