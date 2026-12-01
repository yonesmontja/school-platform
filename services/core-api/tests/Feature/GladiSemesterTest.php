<?php

namespace Tests\Feature;

use App\Models\GladiSemester;
use App\Models\GladiSemesterItem;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Gladi Tutup Semester dari aplikasi: hanya admin & kepala sekolah, satu gladi sekaligus, dijalankan pada salinan database
 * (dibuat lalu dihapus), setiap pemeriksaan tersimpan dengan tindak lanjut, berita acara disahkan kepala sekolah dengan PIN.
 */
class GladiSemesterTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    public function test_hak_akses_antrean_dan_peringatan_di_wizard(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/gladi-semester')->assertForbidden();
        $this->postJson('/api/gladi-semester', [])->assertForbidden();

        Sanctum::actingAs($s->admin);
        $this->getJson('/api/semester/tutup')->assertOk()->assertJsonFragment(['jenis' => 'gladi']);
        $this->postJson('/api/gladi-semester', ['tanggal_mulai' => '2030-07-15', 'tanggal_selesai' => '2030-07-01'])->assertUnprocessable();
        $g = $this->postJson('/api/gladi-semester', ['salin_jadwal' => false])->assertCreated()->assertJsonPath('data.status', 'ANTRE')->json('data');
        $this->postJson('/api/gladi-semester', [])->assertStatus(409);
        Sanctum::actingAs($s->kepsek);
        $this->getJson('/api/gladi-semester')->assertOk()->assertJsonPath('data.0.kode', $g['kode'])->assertJsonPath('aktif.id_periode', 'PER-T');

        // Gladi lulus dalam 7 hari terakhir menghapus peringatan di wizard
        GladiSemester::whereKey($g['id'])->update(['status' => 'LULUS', 'selesai_pada' => now()]);
        Sanctum::actingAs($s->admin);
        $this->getJson('/api/semester/tutup')->assertOk()->assertJsonMissing(['jenis' => 'gladi']);
    }

    public function test_antrean_membuat_salinan_menjalankan_gladi_dan_menghapus_salinan(): void
    {
        $this->buatSekolah();
        Sanctum::actingAs($this->sekolah->admin);
        $id = $this->postJson('/api/gladi-semester', [])->assertCreated()->json('data.id');

        // Salinan dibuat dari data yang sudah tersimpan (data tes di dalam transaksi tidak ikut), lalu dihapus
        Artisan::call('semester:gladi-antrean');
        $g = GladiSemester::with('item')->find($id);
        $this->assertContains($g->status, ['LULUS', 'TEMUAN'], (string) $g->pesan_galat);
        $this->assertGreaterThan(100, $g->sumber['tabel']);
        $this->assertNotNull($g->selesai_pada);
        $this->assertNotEmpty($g->item);
        $this->assertSame(0, count(DB::select('select 1 from pg_database where datname = ?', [DB::connection()->getDatabaseName() . '_gladi'])));
    }

    public function test_tindak_lanjut_dan_pengesahan_berita_acara(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $g = GladiSemester::create(['kode' => 'GLUJI00001', 'id_periode_asal' => 'PER-T', 'label_asal' => '2029/2030 Genap', 'status' => 'TEMUAN',
            'jumlah_ok' => 1, 'jumlah_gagal' => 1, 'potret' => ['sebelum' => ['siswa' => 4]], 'selesai_pada' => now(), 'nama_user' => 'Admin']);
        $ok = GladiSemesterItem::create(['id_gladi' => $g->id, 'urutan' => 1, 'bagian' => 'Periode', 'status' => 'OK', 'pesan' => 'tepat satu semester aktif']);
        $gagal = GladiSemesterItem::create(['id_gladi' => $g->id, 'urutan' => 2, 'bagian' => 'Jadwal', 'status' => 'GAGAL', 'pesan' => 'sesi bentrok', 'tindak_lanjut' => 'BELUM']);

        Sanctum::actingAs($s->admin);
        $this->patchJson("/api/gladi-semester/{$g->id}/item/{$ok->id}", ['selesai' => true])->assertUnprocessable();
        $this->patchJson("/api/gladi-semester/{$g->id}/item/{$gagal->id}", ['selesai' => true, 'catatan' => 'jadwal Kamis diperbaiki'])->assertOk()
            ->assertJsonPath('data.tindak_lanjut', 'SELESAI')->assertJsonPath('data.ditindaklanjuti_oleh', $s->admin->name);
        $this->postJson("/api/gladi-semester/{$g->id}/sahkan", ['pin' => '730518'])->assertForbidden();

        Sanctum::actingAs($s->kepsek);
        $this->postJson('/api/tte/saya/pin', ['pin' => '730518', 'pin_confirmation' => '730518', 'sandi' => 'rahasia123'])->assertOk();
        $this->putJson('/api/tte/saya', ['bentuk' => 'BLOK'])->assertOk();
        $this->postJson("/api/gladi-semester/{$g->id}/sahkan", ['pin' => '000000'])->assertUnprocessable();
        $kode = $this->postJson("/api/gladi-semester/{$g->id}/sahkan", ['pin' => '730518'])->assertOk()->json('data.kode');
        $this->getJson("/api/gladi-semester/{$g->id}")->assertOk()->assertJsonPath('data.tte.kode', $kode)->assertJsonPath('data.tte.stempel', true)
            ->assertJsonPath('data.item.1.catatan_tindak_lanjut', 'jadwal Kamis diperbaiki');
        $this->postJson("/api/gladi-semester/{$g->id}/sahkan", ['pin' => '730518'])->assertUnprocessable();
        $this->assertSame('GLADI_SEMESTER', \App\Models\TtePengesahan::where('kode', $kode)->value('jenis'));
    }
}
