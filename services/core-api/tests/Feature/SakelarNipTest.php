<?php

namespace Tests\Feature;

use App\Models\SchoolSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Sakelar NIP: sekolah swasta mematikannya, sehingga NIP tidak dikirim untuk dokumen dan isian surat. */
class SakelarNipTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    public function test_sakelar_nip(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        SchoolSetting::query()->delete();
        SchoolSetting::create(['nama_sekolah' => 'SD Uji', 'nama_kepsek' => 'Bu Kepala', 'nip_kepsek' => '19800101']);

        // Bawaan mati
        Sanctum::actingAs($s->admin);
        $this->assertFalse(SchoolSetting::nipAktif());
        $this->assertNull(SchoolSetting::untukDokumen(['nama_kepsek', 'nip_kepsek'])['nip_kepsek']);
        $this->getJson('/api/siswa/SIS-1/rekam-jejak')->assertOk()->assertJsonPath('sekolah.nip_kepsek', null)->assertJsonPath('sekolah.tampilkan_nip', false);
        $this->assertSame('', \App\Support\Surat::isiTemplat('{{nip_kepsek}}'));

        // Hanya admin yang mengubah pengaturan
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/settings', ['tampilkan_nip' => true])->assertForbidden();
        Sanctum::actingAs($s->admin);
        $this->postJson('/api/settings', ['tampilkan_nip' => true])->assertOk();
        $this->getJson('/api/settings')->assertOk()->assertJsonPath('tampilkan_nip', true);
        $this->getJson('/api/siswa/SIS-1/rekam-jejak')->assertJsonPath('sekolah.nip_kepsek', '19800101');
        $this->assertSame('19800101', \App\Support\Surat::isiTemplat('{{nip_kepsek}}'));

        $this->postJson('/api/settings', ['tampilkan_nip' => false])->assertOk();
        $this->assertFalse(SchoolSetting::nipAktif());
    }
}
