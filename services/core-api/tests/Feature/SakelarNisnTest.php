<?php

namespace Tests\Feature;

use App\Models\SchoolSetting;
use App\Models\Student;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Sakelar NISN: NISN yang tersimpan belum resmi. Selama mati (bawaan), akun portal tidak menerimanya dan dokumen
 * (kartu pelajar, isian surat, verifikasi rapor) mengosongkannya; staf tetap melihatnya di layar internal.
 */
class SakelarNisnTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    public function test_sakelar_nisn(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        Student::whereKey('SIS-1')->update(['nisn' => '0012345678']);
        $siswa = Student::find('SIS-1');

        // Bawaan mati: staf tetap melihat NISN, portal dan dokumen tidak
        Sanctum::actingAs($s->admin);
        $this->assertFalse(SchoolSetting::nisnAktif());
        $this->getJson('/api/portal/anak?id_siswa=SIS-1')->assertOk()->assertJsonPath('siswa.0.nisn', '0012345678');
        $this->getJson('/api/kartu-pelajar?id_siswa[]=SIS-1')->assertOk()->assertJsonPath('data.0.nisn', null);
        $this->assertSame('', \App\Support\Surat::isiTemplat('{{nisn}}', $siswa));
        $this->getJson('/api/settings')->assertJsonPath('tampilkan_nisn', false);

        Sanctum::actingAs($s->siswa);
        $this->getJson('/api/portal/anak')->assertOk()->assertJsonPath('siswa.0.nisn', null);

        // Ringkasan untuk konfirmasi: NISN yang belum diubah sejak sakelar dibuat terhitung belum diperbarui
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/settings/nisn')->assertForbidden();
        Sanctum::actingAs($s->admin);
        $this->getJson('/api/settings/nisn')->assertOk()
            ->assertJsonPath('data.belum_diperbarui', 1)->assertJsonPath('data.bukan_10_angka', 0)->assertJsonPath('data.aktif', false);
        $siswa->update(['nisn' => '0099887766']);
        $this->assertNotNull($siswa->fresh()->nisn_diubah_pada);
        $this->getJson('/api/settings/nisn')->assertJsonPath('data.belum_diperbarui', 0);

        // Dinyalakan admin: NISN tampil di dokumen dan portal
        $this->postJson('/api/settings', ['tampilkan_nisn' => true])->assertOk();
        $this->getJson('/api/kartu-pelajar?id_siswa[]=SIS-1')->assertJsonPath('data.0.nisn', '0099887766');
        $this->assertTrue(SchoolSetting::query()->value('tampilkan_nisn'));
        Sanctum::actingAs($s->siswa);
        $this->getJson('/api/portal/anak')->assertJsonPath('siswa.0.nisn', '0099887766');
    }
}
