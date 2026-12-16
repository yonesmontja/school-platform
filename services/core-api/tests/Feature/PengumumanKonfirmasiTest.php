<?php

namespace Tests\Feature;

use App\Models\MasterOrtu;
use App\Models\Pengumuman;
use App\Models\PengumumanKonfirmasi;
use App\Models\SchoolSetting;
use App\Models\Student;
use App\Models\User;
use App\Services\PengumumanService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Pengumuman Tahap B — konfirmasi Setuju/Tidak:
 * pertanyaan & tenggat pada pengumuman bersasaran portal, jawaban per siswa oleh akun siswa atau orang tuanya,
 * hak menjawab, alasan wajib saat tidak setuju, rekap per siswa + ringkasan, dan tampil di daftar penerima.
 */
class PengumumanKonfirmasiTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private function sebagai(User $u): void
    {
        PengumumanService::lupakanCache();
        Sanctum::actingAs(User::find($u->id));
    }

    /** Pengumuman sekolah yang meminta konfirmasi, dibuat kepala sekolah. */
    private function edaran(array $ganti = []): array
    {
        return $this->postJson('/api/pengumuman', $ganti + [
            'judul' => 'Rapat orang tua', 'isi' => '<p>Hadir Sabtu.</p>', 'kategori' => 'KEGIATAN',
            'sasaran' => 'KELAS', 'target' => ['KLS-A'],
            'perlu_konfirmasi' => true, 'pertanyaan_konfirmasi' => 'Apakah Bapak/Ibu bisa hadir?',
            'tenggat_konfirmasi' => '2030-03-06 12:00',
        ])->assertCreated()->json('data');
    }

    public function test_permintaan_konfirmasi_validasi_dan_hak_menjawab(): void
    {
        Carbon::setTestNow(Carbon::parse('2030-03-04 01:00', 'UTC')); // Senin 4 Mar 2030 10.00 WIT
        $this->buatSekolah();
        $s = $this->sekolah;

        // Pertanyaan wajib bila konfirmasi diminta
        $this->sebagai($s->guruA);
        $this->postJson('/api/pengumuman', ['judul' => 'X', 'isi' => 'x', 'kategori' => 'UMUM', 'sasaran' => 'KELAS', 'target' => ['KLS-A'],
            'perlu_konfirmasi' => true])->assertStatus(422)->assertJsonValidationErrors('pertanyaan_konfirmasi');
        // Tenggat konfirmasi harus sesudah waktu tayang (tayang default = sekarang)
        $this->postJson('/api/pengumuman', ['judul' => 'X', 'isi' => 'x', 'kategori' => 'UMUM', 'sasaran' => 'KELAS', 'target' => ['KLS-A'],
            'perlu_konfirmasi' => true, 'pertanyaan_konfirmasi' => 'Hadir?', 'tenggat_konfirmasi' => '2030-03-04 09:00'])->assertStatus(422);
        // Sasaran staf tidak meminta konfirmasi (tidak ada penerima portal): permintaan diabaikan
        $this->sebagai($s->kepsek);
        $staf = $this->postJson('/api/pengumuman', ['judul' => 'Dinas', 'isi' => 'x', 'kategori' => 'UMUM', 'sasaran' => 'STAF',
            'perlu_konfirmasi' => true, 'pertanyaan_konfirmasi' => 'Hadir?'])->assertCreated()->json('data');
        $this->assertFalse((bool) Pengumuman::find($staf['id'])->perlu_konfirmasi);

        // Wali kelas 4A membuat edaran berkonfirmasi
        $this->sebagai($s->guruA);
        $p = $this->edaran();
        $this->assertTrue((bool) $p['perlu_konfirmasi']);
        $this->assertSame('Apakah Bapak/Ibu bisa hadir?', $p['pertanyaan_konfirmasi']);
        $this->assertSame('2030-03-06 12:00', $p['tenggat_konfirmasi_lokal']);

        // Siswa 4A (Ani) melihat pertanyaan untuk dirinya, belum dijawab
        $this->sebagai($s->siswa);
        $this->getJson("/api/pengumuman/{$p['id']}")->assertOk()
            ->assertJsonPath('data.konfirmasi.pertanyaan', 'Apakah Bapak/Ibu bisa hadir?')
            ->assertJsonPath('data.konfirmasi.tutup', false)
            ->assertJsonCount(1, 'data.konfirmasi.siswa')
            ->assertJsonPath('data.konfirmasi.siswa.0.id_siswa', 'SIS-1')
            ->assertJsonMissingPath('data.konfirmasi.siswa.0.jawaban');
        // Menunggu konfirmasi terlihat di /belum
        $this->getJson('/api/pengumuman/belum')->assertJsonPath('konfirmasi', 1)->assertJsonCount(1, 'menunggu')
            ->assertJsonPath('menunggu.0.judul', 'Rapat orang tua')->assertJsonPath('menunggu.0.siswa.0', 'Ani');
        // Pusat notifikasi memuat permintaan konfirmasi (tingkat primary ikut terurut, nama anak tersusun)
        $notif = collect($this->getJson('/api/notifikasi')->assertOk()->json('data'))->firstWhere('jenis', 'pengumuman-konfirmasi');
        $this->assertNotNull($notif);
        $this->assertSame('primary', $notif['tingkat']);
        $this->assertStringContainsString('Ani', $notif['pesan']);

        // Menjawab setuju
        $this->postJson("/api/pengumuman/{$p['id']}/konfirmasi", ['id_siswa' => 'SIS-1', 'jawaban' => 'SETUJU'])->assertCreated()
            ->assertJsonPath('data.jawaban', 'SETUJU')->assertJsonPath('data.jawaban_label', 'Setuju');
        $this->getJson('/api/pengumuman/belum')->assertJsonPath('konfirmasi', 0)->assertJsonCount(0, 'menunggu');
        $this->getJson("/api/pengumuman/{$p['id']}")->assertJsonPath('data.konfirmasi.siswa.0.jawaban.jawaban', 'SETUJU');

        // Jawaban terakhir berlaku: berubah menjadi tidak setuju (alasan wajib)
        $this->postJson("/api/pengumuman/{$p['id']}/konfirmasi", ['id_siswa' => 'SIS-1', 'jawaban' => 'TIDAK'])
            ->assertStatus(422)->assertJsonValidationErrors('alasan');
        $this->postJson("/api/pengumuman/{$p['id']}/konfirmasi", ['id_siswa' => 'SIS-1', 'jawaban' => 'TIDAK', 'alasan' => 'Ada acara keluarga'])
            ->assertCreated()->assertJsonPath('data.jawaban', 'TIDAK')->assertJsonPath('data.alasan', 'Ada acara keluarga');
        $this->assertSame(1, PengumumanKonfirmasi::where('id_pengumuman', $p['id'])->where('id_siswa', 'SIS-1')->count());

        // Siswa 4B (Dodi, bukan penerima) tidak bisa menjawab; begitu juga staf
        $dodi = $this->akun('siswa', ['id_siswa' => 'SIS-4']);
        $this->sebagai($dodi);
        $this->postJson("/api/pengumuman/{$p['id']}/konfirmasi", ['id_siswa' => 'SIS-4', 'jawaban' => 'SETUJU'])->assertForbidden();
        $this->sebagai($s->guruA);
        $this->postJson("/api/pengumuman/{$p['id']}/konfirmasi", ['id_siswa' => 'SIS-1', 'jawaban' => 'SETUJU'])->assertForbidden();
    }

    public function test_rekap_konfirmasi_dan_orang_tua_menjawab(): void
    {
        Carbon::setTestNow(Carbon::parse('2030-03-04 01:00', 'UTC'));
        $this->buatSekolah();
        $s = $this->sekolah;

        // Orang tua Budi (SIS-2) dan wali Citra (SIS-3)
        MasterOrtu::create(['id_ortu' => 'ORT-1', 'nama_ayah' => 'Pak Budi', 'no_wa' => '0811']);
        Student::whereKey('SIS-2')->update(['id_ortu' => 'ORT-1']);
        $ortu = User::create(['name' => 'Pak Budi', 'username' => 'ortu_budi', 'password' => 'rahasia123', 'role' => 'ortu', 'aktif' => true, 'id_ortu' => 'ORT-1']);

        $this->sebagai($s->guruA);
        $p = $this->edaran();

        // Orang tua menjawab untuk anaknya
        $this->sebagai($ortu);
        $this->getJson("/api/pengumuman/{$p['id']}")->assertOk()->assertJsonCount(1, 'data.konfirmasi.siswa')
            ->assertJsonPath('data.konfirmasi.siswa.0.id_siswa', 'SIS-2');
        $this->postJson("/api/pengumuman/{$p['id']}/konfirmasi", ['id_siswa' => 'SIS-2', 'jawaban' => 'SETUJU'])->assertCreated()
            ->assertJsonPath('data.nama_penjawab', 'Pak Budi');
        // Orang tua tidak boleh menjawab untuk anak orang lain
        $this->postJson("/api/pengumuman/{$p['id']}/konfirmasi", ['id_siswa' => 'SIS-1', 'jawaban' => 'SETUJU'])->assertForbidden();

        // Siswa 3 menjawab tidak setuju
        $this->sebagai($s->siswa);
        $this->postJson("/api/pengumuman/{$p['id']}/konfirmasi", ['id_siswa' => 'SIS-1', 'jawaban' => 'TIDAK', 'alasan' => 'Sakit'])->assertCreated();

        // Rekap: 3 siswa penerima — 1 setuju (ortu), 1 tidak (siswa), 1 belum; tanpa akun dihitung
        $this->sebagai($s->guruA);
        $this->getJson("/api/pengumuman/{$p['id']}/rekap-konfirmasi")->assertOk()
            ->assertJsonPath('data.pertanyaan', 'Apakah Bapak/Ibu bisa hadir?')
            ->assertJsonPath('data.ringkas.siswa', 3)->assertJsonPath('data.ringkas.setuju', 1)->assertJsonPath('data.ringkas.tidak', 1)
            ->assertJsonPath('data.ringkas.belum', 1)->assertJsonPath('data.ringkas.tanpa_akun', 1)->assertJsonPath('data.ringkas.terlambat', 0);
        $baris = collect($this->getJson("/api/pengumuman/{$p['id']}/rekap-konfirmasi")->json('data.siswa'))->keyBy('id_siswa');
        $this->assertSame('Setuju', $baris['SIS-2']['jawaban_label']);
        $this->assertSame('Pak Budi', $baris['SIS-2']['nama_penjawab']);
        $this->assertSame('Tidak setuju', $baris['SIS-1']['jawaban_label']);
        $this->assertSame('Sakit', $baris['SIS-1']['alasan']);
        $this->assertNull($baris['SIS-3']['jawaban']);

        // Rekap konfirmasi hanya untuk yang berhak (pembuat/kepsek/admin/peninjau)
        $this->sebagai($s->guruB);
        $this->getJson("/api/pengumuman/{$p['id']}/rekap-konfirmasi")->assertForbidden();
        // Pengumuman tanpa konfirmasi tidak punya rekap konfirmasi
        $this->sebagai($s->guruA);
        $biasa = $this->postJson('/api/pengumuman', ['judul' => 'Biasa', 'isi' => 'x', 'kategori' => 'UMUM', 'sasaran' => 'KELAS', 'target' => ['KLS-A']])
            ->assertCreated()->json('data');
        $this->getJson("/api/pengumuman/{$biasa['id']}/rekap-konfirmasi")->assertNotFound();
        $this->getJson("/api/pengumuman/{$biasa['id']}")->assertOk()->assertJsonPath('data.konfirmasi', null);
    }

    public function test_tenggat_lewat_ditandai_terlambat_dan_jawaban_daftar(): void
    {
        Carbon::setTestNow(Carbon::parse('2030-03-04 01:00', 'UTC'));
        $this->buatSekolah();
        $s = $this->sekolah;

        $this->sebagai($s->guruA);
        $p = $this->edaran(['tenggat_konfirmasi' => '2030-03-05 12:00']);

        // Setelah tenggat: tetap bisa menjawab, ditandai terlambat
        Carbon::setTestNow(Carbon::parse('2030-03-06 01:00', 'UTC'));
        $this->sebagai($s->siswa);
        $this->getJson("/api/pengumuman/{$p['id']}")->assertJsonPath('data.konfirmasi.tutup', true);
        $this->postJson("/api/pengumuman/{$p['id']}/konfirmasi", ['id_siswa' => 'SIS-1', 'jawaban' => 'SETUJU'])->assertCreated();

        $this->sebagai($s->guruA);
        $this->getJson("/api/pengumuman/{$p['id']}/rekap-konfirmasi")->assertJsonPath('data.ringkas.terlambat', 1)
            ->assertJsonPath('data.tutup', true);

        // Daftar penerima memuat jawaban saya; daftar kelola memuat ringkasan konfirmasi
        $this->sebagai($s->siswa);
        $this->getJson('/api/pengumuman')->assertJsonPath('data.0.jawaban_saya.0.jawaban', 'SETUJU')
            ->assertJsonPath('perlu_konfirmasi', 0);
        $this->sebagai($s->guruA);
        $this->getJson('/api/pengumuman?kelola=1')->assertJsonPath('data.0.konfirmasi.total', 3)
            ->assertJsonPath('data.0.konfirmasi.dijawab', 1)->assertJsonPath('data.0.konfirmasi.setuju', 1)
            ->assertJsonPath('data.0.konfirmasi.belum', 2);
    }

    private function akun(string $role, array $extra = []): User
    {
        return User::create($extra + ['name' => ucfirst($role) . ' ' . uniqid(), 'username' => $role . '_' . uniqid(),
            'password' => 'rahasia123', 'role' => $role, 'aktif' => true]);
    }
}
