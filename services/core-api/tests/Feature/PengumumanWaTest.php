<?php

namespace Tests\Feature;

use App\Models\Pengumuman;
use App\Models\SchoolSetting;
use App\Models\Student;
use App\Models\Teacher;
use App\Models\User;
use App\Services\PengumumanService;
use App\Services\PengumumanWaService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Pengumuman Tahap B — Kabari WhatsApp orang tua:
 * pesan disusun per siswa (nama ortu, judul, kategori, pertanyaan konfirmasi), jam tenang 21.00–06.00 WIT menahan
 * pengiriman kecuali Darurat atau paksa, pengiriman otomatis lewat Fonnte dicatat di riwayat_wa, dan hak akses.
 */
class PengumumanWaTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private function sebagai(User $u): void
    {
        PengumumanService::lupakanCache();
        Sanctum::actingAs(User::find($u->id));
    }

    private function akun(string $role, array $extra = []): User
    {
        return User::create($extra + ['name' => ucfirst($role) . ' ' . uniqid(), 'username' => $role . '_' . uniqid(),
            'password' => 'rahasia123', 'role' => $role, 'aktif' => true]);
    }

    /** Orang tua ber-NO WA untuk Ani (SIS-1) dan Budi (SIS-2). */
    private function siapkanOrangTua(): void
    {
        \App\Models\MasterOrtu::create(['id_ortu' => 'ORT-1', 'nama_ayah' => 'Pak Ani', 'no_wa' => '0811000001']);
        \App\Models\MasterOrtu::create(['id_ortu' => 'ORT-2', 'nama_ibu' => 'Bu Budi', 'no_wa' => '0811000002']);
        Student::whereKey('SIS-1')->update(['id_ortu' => 'ORT-1']);
        Student::whereKey('SIS-2')->update(['id_ortu' => 'ORT-2']);
    }

    public function test_jam_tenang_menahan_kirim_kecuali_darurat_dan_paksa(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->siapkanOrangTua();
        SchoolSetting::create(['nama_sekolah' => 'SD Uji', 'status_wa_api' => true, 'wa_api_token' => 'tok']);
        Http::fake(['api.fonnte.com/*' => Http::response(['status' => true])]);

        // Rabu 4 Mar 2030 10.00 WIT: di luar jam tenang
        $jendela = PengumumanWaService::jendela(Carbon::parse('2030-03-04 01:00', 'UTC'));
        $this->assertFalse($jendela['tenang']);
        // 22.00 WIT: jam tenang
        $this->assertTrue(PengumumanWaService::jendela(Carbon::parse('2030-03-04 13:00', 'UTC'))['tenang']);
        // 05.00 WIT: masih jam tenang
        $this->assertTrue(PengumumanWaService::jendela(Carbon::parse('2030-03-03 20:00', 'UTC'))['tenang']);
        // 06.00 WIT: sudah lewat
        $this->assertFalse(PengumumanWaService::jendela(Carbon::parse('2030-03-03 21:00', 'UTC'))['tenang']);

        Carbon::setTestNow(Carbon::parse('2030-03-04 01:00', 'UTC'));
        $this->sebagai($s->guruA);
        $p = $this->postJson('/api/pengumuman', ['judul' => 'Rapat orang tua', 'isi' => '<p>Hadir Sabtu.</p>', 'kategori' => 'KEGIATAN',
            'sasaran' => 'KELAS', 'target' => ['KLS-A'], 'perlu_konfirmasi' => true, 'pertanyaan_konfirmasi' => 'Bisa hadir?'])
            ->assertCreated()->json('data');

        // Mode siapkan: pesan berisi nama ortu, judul, dan pertanyaan konfirmasi
        $r = $this->postJson("/api/pengumuman/{$p['id']}/kabari", ['mode' => 'siapkan'])->assertOk();
        $this->assertFalse($r->json('jendela.tenang'));
        $data = collect($r->json('data'));
        $this->assertCount(3, $data);
        $ani = $data->firstWhere('id_siswa', 'SIS-1');
        $this->assertSame('Pak Ani', $ani['nama_ortu']);
        $this->assertStringContainsString('Rapat orang tua', $ani['pesan']);
        $this->assertStringContainsString('Bisa hadir?', $ani['pesan']);
        $this->assertStringContainsString('Setuju/Tidak setuju', $ani['pesan']);
        $this->assertStringContainsString('https://wa.me/62811000001', $ani['tautan_wa']);
        // Citra (SIS-3) tanpa nomor WA
        $this->assertNull($data->firstWhere('id_siswa', 'SIS-3')['no_wa']);

        // Jam tenang: kirim ditolak
        Carbon::setTestNow(Carbon::parse('2030-03-04 13:00', 'UTC')); // 22.00 WIT
        $this->postJson("/api/pengumuman/{$p['id']}/kabari", ['mode' => 'kirim'])->assertStatus(422)
            ->assertJsonPath('jendela.tenang', true);
        Http::assertNothingSent();

        // paksa=1 menembus jam tenang
        $this->postJson("/api/pengumuman/{$p['id']}/kabari", ['mode' => 'kirim', 'paksa' => true])->assertOk()
            ->assertJsonPath('riwayat.kali', 1);
        Http::assertSentCount(1);
        $this->assertSame('PAKSA', Pengumuman::find($p['id'])->riwayat_wa[0]['mode']);

        // Darurat boleh kapan saja tanpa paksa
        $this->sebagai($s->kepsek);
        $d = $this->postJson('/api/pengumuman', ['judul' => 'Sekolah ditutup', 'isi' => 'Banjir.', 'kategori' => 'DARURAT', 'sasaran' => 'KELAS', 'target' => ['KLS-A']])
            ->assertCreated()->json('data');
        $this->postJson("/api/pengumuman/{$d['id']}/kabari", ['mode' => 'kirim'])->assertOk();
        $this->assertSame('DARURAT', Pengumuman::find($d['id'])->riwayat_wa[0]['mode']);

        // Sasaran staf tidak dikabarkan ke orang tua
        $this->sebagai($s->kepsek);
        $staf = $this->postJson('/api/pengumuman', ['judul' => 'Dinas', 'isi' => 'x', 'kategori' => 'UMUM', 'sasaran' => 'STAF'])->assertCreated()->json('data');
        $this->postJson("/api/pengumuman/{$staf['id']}/kabari", ['mode' => 'siapkan'])->assertStatus(422);
        // Guru lain tidak boleh mengabari pengumuman milik wali kelas lain
        $this->sebagai($s->guruB);
        $this->postJson("/api/pengumuman/{$p['id']}/kabari", ['mode' => 'siapkan'])->assertForbidden();
    }

    public function test_kirim_otomatis_dicatat_dan_siswa_tertentu_saja(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->siapkanOrangTua();
        SchoolSetting::create(['nama_sekolah' => 'SD Uji', 'status_wa_api' => true, 'wa_api_token' => 'tok']);
        Http::fake(['api.fonnte.com/*' => Http::response(['status' => true])]);

        Carbon::setTestNow(Carbon::parse('2030-03-04 01:00', 'UTC')); // 10.00 WIT
        $this->sebagai($s->guruA);
        $p = $this->postJson('/api/pengumuman', ['judul' => 'Ujian praktik', 'isi' => '<p>Bawa alat.</p>', 'kategori' => 'AKADEMIK',
            'sasaran' => 'KELAS', 'target' => ['KLS-A']])->assertCreated()->json('data');

        // Kirim hanya ke Ani
        $r = $this->postJson("/api/pengumuman/{$p['id']}/kabari", ['mode' => 'kirim', 'id_siswa' => ['SIS-1']])->assertOk();
        $this->assertStringContainsString('1 pesan WhatsApp dikirim', $r->json('message'));
        Http::assertSent(fn($req) => str_contains($req['data'], '62811000001') && str_contains($req['data'], 'Ujian praktik'));
        $riwayat = Pengumuman::find($p['id'])->riwayat_wa;
        $this->assertCount(1, $riwayat);
        $this->assertSame('OTOMATIS', $riwayat[0]['mode']);
        $this->assertSame(1, $riwayat[0]['jumlah']);
        $this->assertSame($s->guruA->name, $riwayat[0]['oleh']);

        // Tanpa Fonnte aktif: kirim ditolak dengan alasan, mode siapkan tetap tersedia
        SchoolSetting::first()->update(['status_wa_api' => false]);
        $this->postJson("/api/pengumuman/{$p['id']}/kabari", ['mode' => 'kirim'])->assertStatus(422);
        $this->postJson("/api/pengumuman/{$p['id']}/kabari", ['mode' => 'siapkan'])->assertOk()->assertJsonPath('wa_otomatis', false);

        // Pengumuman tanpa penerima bernomor: ditolak
        $this->sebagai($s->guruB);
        $b = $this->postJson('/api/pengumuman', ['judul' => 'Kelas 4B', 'isi' => 'x', 'kategori' => 'UMUM', 'sasaran' => 'KELAS', 'target' => ['KLS-B']])
            ->assertCreated()->json('data');
        SchoolSetting::first()->update(['status_wa_api' => true]);
        $this->postJson("/api/pengumuman/{$b['id']}/kabari", ['mode' => 'kirim'])->assertStatus(422)
            ->assertJsonPath('message', 'Tidak ada nomor WhatsApp orang tua/wali untuk penerima pengumuman ini.');
    }

    public function test_pesan_memakai_teks_isi_tanpa_html(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $this->siapkanOrangTua();
        SchoolSetting::create(['nama_sekolah' => 'SD Uji']);
        Carbon::setTestNow(Carbon::parse('2030-03-04 01:00', 'UTC'));
        $this->sebagai($s->guruA);
        $p = $this->postJson('/api/pengumuman', ['judul' => 'Kegiatan', 'isi' => '<p>Bawa <b>sapu</b>.</p><script>alert(1)</script>',
            'kategori' => 'KEGIATAN', 'sasaran' => 'KELAS', 'target' => ['KLS-A']])->assertCreated()->json('data');

        $data = collect($this->postJson("/api/pengumuman/{$p['id']}/kabari", ['mode' => 'siapkan'])->json('data'));
        $pesan = $data->firstWhere('id_siswa', 'SIS-1')['pesan'];
        $this->assertStringContainsString('Bawa sapu', $pesan);
        $this->assertStringNotContainsString('<p>', $pesan);
        $this->assertStringNotContainsString('script', $pesan);
        $this->assertStringContainsString('SD Uji', $pesan);
    }
}
