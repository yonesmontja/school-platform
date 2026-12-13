<?php

namespace Tests\Feature;

use App\Models\KehadiranStaf;
use App\Models\KehadiranStafIzin;
use App\Models\KehadiranStafPengganti;
use App\Models\OperatorSekolah;
use App\Models\Teacher;
use App\Models\TransJadwal;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Kehadiran staf Tahap B: pengajuan izin, keputusan kepala sekolah, penerapan ke kehadiran, guru pengganti, presensi mapel oleh pengganti, rekap. */
class IzinStafTest extends TestCase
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

    private function sesi(string $id, string $guru, string $kelas, string $mapel, string $mulai, string $selesai): void
    {
        TransJadwal::unguarded(fn() => TransJadwal::create(['id_jadwal' => $id, 'id_guru' => $guru, 'id_mapel' => $mapel, 'id_kelas' => $kelas, 'id_periode' => 'PER-T',
            'mulai' => $mulai, 'selesai' => $selesai, 'status_sesi' => 'Menunggu']));
    }

    public function test_pengajuan_keputusan_penerapan_dan_pembatalan(): void
    {
        Storage::fake('local');
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->jam('2030-03-04 08:00'); // Senin

        // Guru A mengajukan sakit Rabu–Senin (6–11 Maret) dengan surat dokter: 4 hari kerja (Rab, Kam, Jum, Sen)
        Sanctum::actingAs($s->guruA);
        $pdf = UploadedFile::fake()->createWithContent('surat-dokter.pdf', "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
        $r = $this->post('/api/kehadiran-staf/izin', ['jenis' => 'SAKIT', 'mulai' => '2030-03-06', 'selesai' => '2030-03-11', 'alasan' => 'Demam tinggi, istirahat dokter', 'lampiran' => [$pdf]], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('data.status', 'DIAJUKAN')->assertJsonPath('data.hari_kerja', 4)->assertJsonPath('data.jumlah_lampiran', 1);
        $id = $r->json('data.id');
        // Lampiran bukan foto/PDF ditolak; rentang beririsan ditolak; selesai sebelum mulai ditolak
        $this->post('/api/kehadiran-staf/izin', ['jenis' => 'IZIN', 'mulai' => '2030-03-20', 'selesai' => '2030-03-20', 'alasan' => 'Urusan', 'lampiran' => [UploadedFile::fake()->createWithContent('a.txt', 'teks')]], ['Accept' => 'application/json'])->assertStatus(422);
        $this->postJson('/api/kehadiran-staf/izin', ['jenis' => 'IZIN', 'mulai' => '2030-03-11', 'selesai' => '2030-03-12', 'alasan' => 'Urusan keluarga'])->assertStatus(422);
        $this->postJson('/api/kehadiran-staf/izin', ['jenis' => 'IZIN', 'mulai' => '2030-03-12', 'selesai' => '2030-03-11', 'alasan' => 'Urusan keluarga'])->assertStatus(422);
        // Guru tidak bisa memutuskan, guru lain tidak melihat
        $this->postJson("/api/kehadiran-staf/izin/{$id}/putuskan", ['keputusan' => 'DISETUJUI'])->assertForbidden();
        Sanctum::actingAs($s->guruB);
        $this->getJson("/api/kehadiran-staf/izin/{$id}")->assertForbidden();
        $this->get("/api/kehadiran-staf/izin/{$id}/lampiran/0")->assertForbidden();
        $this->assertSame([], $this->getJson('/api/kehadiran-staf/izin?mulai=2030-03-01&selesai=2030-03-31')->json('data'));

        // Kepala sekolah melihat pengajuan + lampiran, Perlu Tindakan mengingatkan, lalu menyetujui
        Sanctum::actingAs($s->kepsek);
        $this->get("/api/kehadiran-staf/izin/{$id}/lampiran/0")->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertContains('izin-menunggu', collect($this->getJson('/api/notifikasi')->json('data'))->pluck('jenis'));
        $this->postJson("/api/kehadiran-staf/izin/{$id}/putuskan", ['keputusan' => 'DITOLAK'])->assertStatus(422); // tolak wajib alasan
        // Guru A sudah presensi hadir Senin 11 Maret? belum; tetapi Rabu 6 Maret diisi hadir lebih dulu oleh petugas → dilewati
        $this->putJson('/api/kehadiran-staf/catat', ['id_user' => $s->guruA->id, 'tanggal' => '2030-03-04', 'jam_masuk' => '07:00'])->assertOk();
        $this->postJson("/api/kehadiran-staf/izin/{$id}/putuskan", ['keputusan' => 'DISETUJUI', 'catatan' => 'Lekas sembuh'])
            ->assertOk()->assertJsonPath('diterapkan', 4)->assertJsonPath('dilewati', []);
        $this->postJson("/api/kehadiran-staf/izin/{$id}/putuskan", ['keputusan' => 'DISETUJUI'])->assertStatus(422); // sudah diputuskan
        $this->assertSame(4, KehadiranStaf::where('id_izin', $id)->where('keterangan_status', 'SAKIT')->count());
        $this->assertFalse(KehadiranStaf::where('id_user', $s->guruA->id)->where('tanggal', '2030-03-09')->exists()); // Sabtu tidak

        // Status harian Rabu mengikuti izin; guru A tidak bisa menekan Hadir pada hari itu
        $this->jam('2030-03-06 08:00');
        $h = $this->getJson('/api/kehadiran-staf/harian')->assertOk();
        $this->assertSame('SAKIT', collect($h->json('staf'))->firstWhere('id_user', $s->guruA->id)['status']['kode']);
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/kehadiran-staf/saya', ['aksi' => 'MASUK'])->assertStatus(422);
        $this->assertContains('izin-diputuskan', collect($this->getJson('/api/notifikasi')->json('data'))->pluck('jenis'));
        // Izin yang sudah disetujui tidak bisa dibatalkan pengaju sendiri
        $this->postJson("/api/kehadiran-staf/izin/{$id}/batal")->assertForbidden();

        // Kepala sekolah membatalkan: catatan keterangan dihapus
        Sanctum::actingAs($s->kepsek);
        $this->postJson("/api/kehadiran-staf/izin/{$id}/batal")->assertOk();
        $this->assertSame(0, KehadiranStaf::where('id_user', $s->guruA->id)->whereNotNull('keterangan_status')->count());
        $this->assertSame('DIBATALKAN', KehadiranStafIzin::find($id)->status);

        // Izin kepala sekolah sendiri langsung tercatat; petugas Kepegawaian mengajukan atas nama guru B (tetap menunggu)
        $this->postJson('/api/kehadiran-staf/izin', ['jenis' => 'DINAS_LUAR', 'mulai' => '2030-03-07', 'selesai' => '2030-03-07', 'alasan' => 'Rapat dinas pendidikan'])
            ->assertCreated()->assertJsonPath('data.status', 'DISETUJUI');
        $op = User::create(['name' => 'Op', 'username' => 'op_' . uniqid(), 'password' => 'rahasia123', 'role' => 'operator', 'aktif' => true]);
        OperatorSekolah::create(['id_user' => $op->id, 'submodul' => ['KEPEGAWAIAN'], 'ditunjuk_oleh' => $s->kepsek->id]);
        Sanctum::actingAs($op);
        $this->postJson('/api/kehadiran-staf/izin', ['id_user' => $s->guruB->id, 'jenis' => 'SAKIT', 'mulai' => '2030-03-06', 'selesai' => '2030-03-06', 'alasan' => 'Telepon: sakit perut'])
            ->assertCreated()->assertJsonPath('data.status', 'DIAJUKAN')->assertJsonPath('data.nama', 'Guru B');
        $this->postJson('/api/kehadiran-staf/izin/' . KehadiranStafIzin::latest('id')->value('id') . '/putuskan', ['keputusan' => 'DISETUJUI'])->assertForbidden();
        // Guru biasa tidak bisa mengajukan atas nama orang lain
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/kehadiran-staf/izin', ['id_user' => $s->guruB->id, 'jenis' => 'IZIN', 'mulai' => '2030-03-20', 'selesai' => '2030-03-20', 'alasan' => 'Titip'])->assertForbidden();
    }

    public function test_guru_pengganti_calon_bentrok_hari_ini_dan_presensi_mapel(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        Teacher::create(['id_guru' => 'GR-C', 'nama_guru' => 'Guru C']);
        $guruC = User::create(['name' => 'Guru C', 'username' => 'gc_' . uniqid(), 'password' => 'rahasia123', 'role' => 'guru', 'aktif' => true, 'id_guru' => 'GR-C']);
        $this->jam('2030-03-05 06:30'); // Selasa
        // Guru A mengajar Matematika 4A 08.00–09.10; guru B mengajar IPA 4B 08.30–09.30 (bentrok); guru C kosong
        $this->sesi('JDW-A1', 'GR-A', 'KLS-A', 'MPL-A', '2030-03-05 08:00:00', '2030-03-05 09:10:00');
        $this->sesi('JDW-B1', 'GR-B', 'KLS-B', 'MPL-B', '2030-03-05 08:30:00', '2030-03-05 09:30:00');

        // Belum ada izin → tidak bisa menunjuk pengganti
        Sanctum::actingAs($s->kepsek);
        $this->putJson('/api/kehadiran-staf/pengganti', ['id_jadwal' => 'JDW-A1', 'id_guru_pengganti' => 'GR-C'])->assertStatus(422);
        Sanctum::actingAs($s->guruA);
        $id = $this->postJson('/api/kehadiran-staf/izin', ['jenis' => 'IZIN', 'mulai' => '2030-03-05', 'selesai' => '2030-03-05', 'alasan' => 'Mengantar anak berobat'])->assertCreated()->json('data.id');
        Sanctum::actingAs($s->kepsek);
        $this->postJson("/api/kehadiran-staf/izin/{$id}/putuskan", ['keputusan' => 'DISETUJUI'])->assertOk()->assertJsonPath('sesi_perlu_pengganti', 1);
        $this->getJson("/api/kehadiran-staf/izin/{$id}")->assertOk()->assertJsonPath('data.sesi.0.id_jadwal', 'JDW-A1')->assertJsonPath('data.sesi.0.ditangani', false);
        $this->assertContains('izin-pengganti', collect($this->getJson('/api/notifikasi')->json('data'))->pluck('jenis'));

        // Calon: guru C bebas di urutan pertama; guru B bentrok
        $c = collect($this->getJson('/api/kehadiran-staf/calon-pengganti/JDW-A1')->assertOk()->json('data'));
        $this->assertSame('GR-C', $c->first()['id_guru']);
        $this->assertFalse($c->firstWhere('id_guru', 'GR-B')['bebas']);
        $this->assertStringContainsString('IPA', $c->firstWhere('id_guru', 'GR-B')['alasan']);
        $this->putJson('/api/kehadiran-staf/pengganti', ['id_jadwal' => 'JDW-A1', 'id_guru_pengganti' => 'GR-B'])->assertStatus(422);
        $this->putJson('/api/kehadiran-staf/pengganti', ['id_jadwal' => 'JDW-A1', 'id_guru_pengganti' => 'GR-A'])->assertStatus(422);
        // Guru biasa tidak bisa menunjuk
        Sanctum::actingAs($s->guruB);
        $this->putJson('/api/kehadiran-staf/pengganti', ['id_jadwal' => 'JDW-A1', 'id_guru_pengganti' => 'GR-C'])->assertForbidden();
        Sanctum::actingAs($s->kepsek);
        $this->putJson('/api/kehadiran-staf/pengganti', ['id_jadwal' => 'JDW-A1', 'id_guru_pengganti' => 'GR-C', 'catatan' => 'Lanjutkan latihan pecahan hal. 24'])->assertOk();
        $this->getJson("/api/kehadiran-staf/izin/{$id}")->assertJsonPath('data.sesi.0.nama_pengganti', 'Guru C');
        $this->assertNotContains('izin-pengganti', collect($this->getJson('/api/notifikasi')->json('data'))->pluck('jenis'));

        // Guru C melihat sesi pengganti di Hari Ini (tanpa alasan izin) & Perlu Tindakan, lalu mengisi presensi mapel Matematika 4A
        Sanctum::actingAs($guruC);
        $hi = $this->getJson('/api/hari-ini')->assertOk();
        $hi->assertJsonPath('sesi_pengganti.0.id_jadwal', 'JDW-A1')->assertJsonPath('sesi_pengganti.0.guru_asal', 'Guru A')->assertJsonPath('sesi_pengganti.0.catatan', 'Lanjutkan latihan pecahan hal. 24');
        $this->assertStringNotContainsString('berobat', $hi->getContent());
        $this->assertContains('pengganti-saya', collect($this->getJson('/api/notifikasi')->json('data'))->pluck('jenis'));
        $this->getJson('/api/presensi/mapel?id_kelas=KLS-A&id_mapel=MPL-A&tanggal=2030-03-05')->assertOk();
        $this->getJson('/api/presensi/mapel?id_kelas=KLS-A&id_mapel=MPL-A&tanggal=2030-03-06')->assertForbidden(); // bukan tanggal penggantian
        $this->postJson('/api/presensi/mapel', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'id_mapel' => 'MPL-A', 'id_jadwal' => 'JDW-A1', 'tanggal' => '2030-03-05',
            'records' => [['id_siswa' => 'SIS-1', 'status_kehadiran' => 'HADIR'], ['id_siswa' => 'SIS-2', 'status_kehadiran' => 'HADIR'], ['id_siswa' => 'SIS-3', 'status_kehadiran' => 'SAKIT', 'keterangan' => 'Demam']]])->assertOk();

        // Guru B pun akan bentrok bila C sudah menggantikan sesi yang beririsan: calon untuk sesi B kini menandai C bentrok setelah B izin
        Sanctum::actingAs($s->guruB);
        $idB = $this->postJson('/api/kehadiran-staf/izin', ['jenis' => 'CUTI', 'mulai' => '2030-03-05', 'selesai' => '2030-03-05', 'alasan' => 'Cuti tahunan'])->json('data.id');
        Sanctum::actingAs($s->kepsek);
        $this->postJson("/api/kehadiran-staf/izin/{$idB}/putuskan", ['keputusan' => 'DISETUJUI'])->assertOk();
        $c = collect($this->getJson('/api/kehadiran-staf/calon-pengganti/JDW-B1')->json('data'));
        $this->assertFalse($c->firstWhere('id_guru', 'GR-C')['bebas']);
        $this->assertSame('Sedang izin', $c->firstWhere('id_guru', 'GR-A')['alasan']);
        // Tugas mandiri tanpa pengganti
        $this->putJson('/api/kehadiran-staf/pengganti', ['id_jadwal' => 'JDW-B1', 'id_guru_pengganti' => null, 'catatan' => 'Kerjakan LKPD IPA'])->assertOk();
        $this->assertNull(KehadiranStafPengganti::where('id_jadwal', 'JDW-B1')->value('id_guru_pengganti'));

        // Rekap izin: hari kerja per keterangan
        $r = collect($this->getJson('/api/kehadiran-staf/izin-rekap?mulai=2030-03-01&selesai=2030-03-31')->assertOk()->json('staf'));
        $this->assertSame(1, $r->firstWhere('id_user', $s->guruA->id)['hari']['IZIN']);
        $this->assertSame(1, $r->firstWhere('id_user', $s->guruB->id)['hari']['CUTI']);

        // Membatalkan izin guru A menghapus penunjukan pengganti
        $this->postJson("/api/kehadiran-staf/izin/{$id}/batal")->assertOk();
        $this->assertFalse(KehadiranStafPengganti::where('id_jadwal', 'JDW-A1')->exists());
    }
}
