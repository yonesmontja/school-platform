<?php

namespace Tests\Feature;

use App\Models\LogAktivitas;
use App\Models\SchoolSetting;
use App\Models\Teacher;
use App\Models\TteProfil;
use App\Services\TteService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Menu Tanda Tangan Digital: goresan sendiri tanpa unggah, PIN 6 angka dengan penguncian, stempel, verifikasi publik. */
class TandaTanganDigitalTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        $this->buatSekolah();
        SchoolSetting::create(['nama_sekolah' => 'SD Uji', 'nama_kepsek' => 'Ibu Kepala', 'nip_kepsek' => '1970', 'kota' => 'Nabire']);
    }

    private function png(int $warna = 0x10): string
    {
        $potongan = fn(string $jenis, string $isi) => pack('N', strlen($isi)) . $jenis . $isi . pack('N', crc32($jenis . $isi));
        $baris = "\0" . str_repeat(chr($warna) . "\x20\x30", 40);
        return 'data:image/png;base64,' . base64_encode("\x89PNG\r\n\x1a\n" . $potongan('IHDR', pack('NNCCCCC', 40, 40, 8, 2, 0, 0, 0))
            . $potongan('IDAT', gzcompress(str_repeat($baris, 40))) . $potongan('IEND', ''));
    }

    public function test_goresan_kepsek_dan_guru_dicerminkan_ke_dokumen_lama(): void
    {
        $s = $this->sekolah;
        Sanctum::actingAs($s->kepsek);
        $d = $this->getJson('/api/tte/saya')->assertOk()->json('data');
        $this->assertSame(['nama' => 'Ibu Kepala', 'jabatan' => 'Kepala Sekolah', 'nip' => null], $d['identitas']); // sakelar NIP mati
        $this->assertNull($d['goresan_url']);
        $this->assertFalse($d['pin_diatur']);
        $this->assertTrue($d['stempel']);

        $url = $this->postJson('/api/tte/saya/goresan', ['gambar' => $this->png()])->assertOk()->json('data.goresan_url');
        Storage::disk('local')->assertExists('signatures/' . basename($url));
        $this->assertSame($url, SchoolSetting::first()->ttd_kepsek_url); // rapor, surat, Kaldik, dll. ikut tanpa unggah

        // Goresan diganti: berkas lama dihapus
        $baru = $this->postJson('/api/tte/saya/goresan', ['gambar' => $this->png(0x40)])->assertOk()->json('data.goresan_url');
        Storage::disk('local')->assertMissing('signatures/' . basename($url));
        $this->assertSame($baru, SchoolSetting::first()->ttd_kepsek_url);
        $this->putJson('/api/tte/saya', ['bentuk' => 'BLOK'])->assertOk()->assertJsonPath('data.bentuk', 'BLOK');
        $this->putJson('/api/tte/saya', ['bentuk' => 'LAIN'])->assertUnprocessable();

        // Guru: goresan ke teachers.ttd_guru_url, tanpa stempel
        Sanctum::actingAs($s->guruA);
        $g = $this->postJson('/api/tte/saya/goresan', ['gambar' => $this->png()])->assertOk()->json('data');
        $this->assertFalse($g['stempel']);
        $this->assertSame('Guru A', $g['identitas']['nama']);
        $this->assertSame($g['goresan_url'], Teacher::find('GR-A')->ttd_guru_url);
        $this->deleteJson('/api/tte/saya/goresan')->assertOk()->assertJsonPath('data.goresan_url', null);
        $this->assertNull(Teacher::find('GR-A')->ttd_guru_url);
        Storage::disk('local')->assertMissing('signatures/' . basename($g['goresan_url']));

        // Admin & siswa tidak punya tanda tangan digital
        Sanctum::actingAs($s->admin);
        $this->getJson('/api/tte/saya')->assertForbidden();
        Sanctum::actingAs($s->siswa);
        $this->getJson('/api/tte/saya')->assertForbidden();
    }

    public function test_formulir_lama_tidak_mengembalikan_alamat_goresan_lama(): void
    {
        $s = $this->sekolah;
        Sanctum::actingAs($s->kepsek);
        $url = $this->postJson('/api/tte/saya/goresan', ['gambar' => $this->png()])->assertOk()->json('data.goresan_url');
        Sanctum::actingAs($s->guruA);
        $urlGuru = $this->postJson('/api/tte/saya/goresan', ['gambar' => $this->png()])->assertOk()->json('data.goresan_url');

        // Admin menyimpan Pengaturan Sekolah / Master Guru dari formulir yang dibuka sebelum goresan dibuat
        Sanctum::actingAs($s->admin);
        $this->postJson('/api/settings', ['nama_sekolah' => 'SD Uji', 'ttd_kepsek_url' => '/storage/signatures/lama.png', 'stempel_warna' => '#000000'])->assertOk();
        $this->assertSame($url, SchoolSetting::first()->ttd_kepsek_url);
        $this->assertNull(SchoolSetting::first()->stempel_warna); // stempel hanya lewat menu Tanda Tangan Digital
        $this->putJson('/api/teachers/GR-A', ['nama_guru' => 'Guru A', 'ttd_guru_url' => '/storage/signatures/lama.png'])->assertOk();
        $this->assertSame($urlGuru, Teacher::find('GR-A')->ttd_guru_url);

        // Mengosongkan lewat Pengaturan (cara lama) ikut mengosongkan goresan kepala sekolah
        $this->postJson('/api/settings', ['ttd_kepsek_url' => ''])->assertOk();
        Sanctum::actingAs($s->kepsek);
        $this->getJson('/api/tte/saya')->assertJsonPath('data.goresan_url', null);
    }

    public function test_gambar_unggahan_lama_jadi_goresan_awal(): void
    {
        $s = $this->sekolah;
        Teacher::where('id_guru', 'GR-B')->update(['ttd_guru_url' => '/storage/signatures/ttd_guru_lama.png']);
        Sanctum::actingAs($s->admin);
        $baris = collect($this->getJson('/api/tte/kelola')->assertOk()->json('data'))->keyBy('id');
        $this->assertTrue($baris[$s->guruB->id]['ada_goresan']);
        $this->assertTrue($baris[$s->guruB->id]['goresan_lama']);
        $this->assertFalse($baris[$s->guruA->id]['ada_goresan']);
        $this->assertSame(0, TteProfil::count()); // daftar kelola tidak membuat profil

        Sanctum::actingAs($s->guruB);
        $this->getJson('/api/tte/saya')->assertOk()->assertJsonPath('data.goresan_url', '/storage/signatures/ttd_guru_lama.png');
    }

    public function test_pin_enam_angka_dikonfirmasi_sandi_dan_terkunci_setelah_salah_lima_kali(): void
    {
        $s = $this->sekolah;
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/tte/saya/cek-pin', ['pin' => '482915'])->assertUnprocessable()->assertJsonPath('errors.pin.0', fn($m) => str_contains($m, 'belum dibuat'));
        $this->postJson('/api/tte/saya/pin', ['pin' => '482915', 'pin_confirmation' => '482915', 'sandi' => 'salah'])->assertUnprocessable()->assertJsonValidationErrors('sandi');
        foreach (['12345', '111111', '123456', '987654', 'abcdef'] as $lemah) {
            $this->postJson('/api/tte/saya/pin', ['pin' => $lemah, 'pin_confirmation' => $lemah, 'sandi' => 'rahasia123'])->assertUnprocessable()->assertJsonValidationErrors('pin');
        }
        $this->postJson('/api/tte/saya/pin', ['pin' => '482915', 'pin_confirmation' => '482916', 'sandi' => 'rahasia123'])->assertUnprocessable();
        $this->postJson('/api/tte/saya/pin', ['pin' => '482915', 'pin_confirmation' => '482915', 'sandi' => 'rahasia123'])
            ->assertOk()->assertJsonPath('message', 'PIN tanda tangan dibuat.')->assertJsonPath('data.pin_diatur', true);
        $this->postJson('/api/tte/saya/cek-pin', ['pin' => '482915'])->assertOk();

        // PIN tidak pernah tercatat di Log Aktivitas
        $this->assertFalse(LogAktivitas::query()->get()->contains(fn($l) => str_contains(json_encode($l->meta), '482915')));

        for ($i = 1; $i <= 4; $i++) {
            $this->postJson('/api/tte/saya/cek-pin', ['pin' => '000001'])->assertUnprocessable()->assertJsonPath('errors.pin.0', 'PIN salah. Sisa ' . (5 - $i) . ' kali percobaan sebelum dikunci.');
        }
        $this->postJson('/api/tte/saya/cek-pin', ['pin' => '000001'])->assertUnprocessable()->assertJsonPath('errors.pin.0', fn($m) => str_contains($m, 'dikunci 15 menit'));
        // Saat terkunci, PIN benar pun ditolak
        $this->postJson('/api/tte/saya/cek-pin', ['pin' => '482915'])->assertUnprocessable()->assertJsonPath('errors.pin.0', fn($m) => str_contains($m, 'terkunci'));
        $this->assertNotNull($this->getJson('/api/tte/saya')->json('data.pin_terkunci_sampai'));

        // Admin mereset; pemilik membuat PIN baru
        Sanctum::actingAs($s->admin);
        $this->postJson("/api/tte/kelola/{$s->guruA->id}/reset-pin")->assertOk();
        $this->postJson("/api/tte/kelola/{$s->siswa->id}/reset-pin")->assertUnprocessable();
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/tte/saya')->assertJsonPath('data.pin_diatur', false)->assertJsonPath('data.pin_terkunci_sampai', null);
        Sanctum::actingAs($s->guruB);
        $this->postJson("/api/tte/kelola/{$s->guruA->id}/reset-pin")->assertForbidden();
    }

    public function test_tandatangani_dan_verifikasi_publik(): void
    {
        $s = $this->sekolah;
        Sanctum::actingAs($s->kepsek);
        $this->postJson('/api/tte/saya/pin', ['pin' => '482915', 'pin_confirmation' => '482915', 'sandi' => 'rahasia123'])->assertOk();

        // Bentuk goresan tanpa goresan → ditolak; blok TTE boleh tanpa goresan
        try {
            TteService::tandatangani($s->kepsek, '482915', 'UJI', 'DOK-1', 'Dokumen uji', hash('sha256', 'isi'));
            $this->fail('Harus ditolak tanpa goresan');
        } catch (ValidationException $e) {
            $this->assertStringContainsString('Goresan', $e->errors()['pin'][0]);
        }
        $this->putJson('/api/tte/saya', ['bentuk' => 'BLOK'])->assertOk();
        $t = TteService::tandatangani($s->kepsek, '482915', 'UJI', 'DOK-1', 'Dokumen uji', hash('sha256', 'isi'));
        $this->assertMatchesRegularExpression('/^[A-HJ-NP-Z2-9]{10}$/', $t->kode);
        $this->assertTrue($t->stempel);
        $this->assertSame('Kepala Sekolah', $t->jabatan);

        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/tte/saya/pin', ['pin' => '730518', 'pin_confirmation' => '730518', 'sandi' => 'rahasia123'])->assertOk();
        $this->putJson('/api/tte/saya', ['bentuk' => 'BLOK'])->assertOk();
        $g = TteService::tandatangani($s->guruA, '730518', 'UJI', 'DOK-1', 'Dokumen uji', hash('sha256', 'isi'), ['jabatan' => 'Wali Kelas 4A']);
        $this->assertFalse($g->stempel); // stempel hanya pengesahan kepala sekolah
        $this->assertSame('Wali Kelas 4A', $g->jabatan);
        $this->getJson('/api/tte/saya')->assertJsonPath('data.riwayat.0.kode', $g->kode);

        $this->app['auth']->forgetGuards();
        $this->getJson('/api/verifikasi-tte/' . strtolower($t->kode))->assertOk()
            ->assertJsonPath('data.nama', 'Ibu Kepala')->assertJsonPath('data.stempel', true)->assertJsonPath('data.dicabut', false)
            ->assertJsonPath('data.sekolah', 'SD Uji');
        $this->getJson('/api/verifikasi-tte/ZZZZZZZZZZ')->assertNotFound();

        TteService::cabut($t, 'Salah dokumen');
        $this->getJson('/api/verifikasi-tte/' . $t->kode)->assertJsonPath('data.dicabut', true)->assertJsonPath('data.alasan_cabut', 'Salah dokumen');
    }

    public function test_tandatangani_dokumen_ekspor_dengan_pin(): void
    {
        $s = $this->sekolah;
        $sidik = hash('sha256', 'isi leger');
        $isi = ['jenis' => 'LEGER', 'id_dokumen' => 'KLS-A|PER-T', 'judul' => 'Leger 4A', 'sidik' => $sidik, 'jabatan' => 'Wali Kelas 4A'];
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/tte/saya/ekspor', $isi + ['pin' => '482915'])->assertUnprocessable()->assertJsonPath('errors.pin.0', fn($m) => str_contains($m, 'belum dibuat'));
        $this->postJson('/api/tte/saya/pin', ['pin' => '482915', 'pin_confirmation' => '482915', 'sandi' => 'rahasia123'])->assertOk();
        $this->putJson('/api/tte/saya', ['bentuk' => 'BLOK'])->assertOk();
        $this->postJson('/api/tte/saya/ekspor', ['sidik' => 'bukan'] + $isi + ['pin' => '482915'])->assertUnprocessable();
        $g = $this->postJson('/api/tte/saya/ekspor', $isi + ['pin' => '482915'])->assertOk()->json('data');
        $this->assertSame(['Wali Kelas 4A', false, 'BLOK'], [$g['jabatan'], $g['stempel'], $g['bentuk']]);
        $this->assertSame('EKSPOR_LEGER', \App\Models\TtePengesahan::where('kode', $g['kode'])->value('jenis'));

        // Kepala sekolah selalu sebagai Kepala Sekolah dan berstempel, apa pun jabatan yang dikirim
        Sanctum::actingAs($s->kepsek);
        $this->postJson('/api/tte/saya/pin', ['pin' => '730518', 'pin_confirmation' => '730518', 'sandi' => 'rahasia123'])->assertOk();
        $this->putJson('/api/tte/saya', ['bentuk' => 'BLOK'])->assertOk();
        $k = $this->postJson('/api/tte/saya/ekspor', $isi + ['pin' => '730518'])->assertOk()->json('data');
        $this->assertSame(['Kepala Sekolah', true], [$k['jabatan'], $k['stempel']]);
        Sanctum::actingAs($s->admin);
        $this->postJson('/api/tte/saya/ekspor', $isi + ['pin' => '730518'])->assertForbidden();
    }

    public function test_stempel_diatur_admin_atau_kepsek(): void
    {
        $s = $this->sekolah;
        Sanctum::actingAs($s->admin);
        $this->getJson('/api/tte/kelola')->assertOk()->assertJsonPath('stempel.warna', '#1e3a8a')->assertJsonPath('stempel.teks_bawaan', 'Nabire');
        $this->putJson('/api/tte/stempel', ['warna' => 'biru'])->assertUnprocessable();
        $this->putJson('/api/tte/stempel', ['warna' => '#6D28D9', 'teks' => 'Kabupaten Nabire'])->assertOk()->assertJsonPath('stempel.warna', '#6d28d9');
        Sanctum::actingAs($s->kepsek);
        $this->putJson('/api/tte/stempel', ['warna' => '#1e3a8a', 'teks' => ''])->assertOk()->assertJsonPath('stempel.teks', null);
        Sanctum::actingAs($s->guruA);
        $this->putJson('/api/tte/stempel', ['warna' => '#000000'])->assertForbidden();
        $this->getJson('/api/tte/kelola')->assertForbidden();
    }

    public function test_cap_unggahan_sakelar_dan_cap_dibekukan(): void
    {
        $s = $this->sekolah;
        $isi = ['jenis' => 'LEGER', 'id_dokumen' => 'KLS-A|PER-T', 'judul' => 'Leger 4A', 'sidik' => hash('sha256', 'x')];
        Sanctum::actingAs($s->kepsek);
        $this->postJson('/api/tte/saya/pin', ['pin' => '730518', 'pin_confirmation' => '730518', 'sandi' => 'rahasia123'])->assertOk();
        $gores = $this->postJson('/api/tte/saya/goresan', ['gambar' => $this->png()])->assertOk()->json('data.goresan_url');

        // Bawaan: cap otomatis dari logo, goresan ikut dibekukan pada pengesahan
        $a = $this->postJson('/api/tte/saya/ekspor', $isi + ['pin' => '730518'])->assertOk()->json('data');
        $this->assertSame([true, null, false, $gores], [$a['stempel'], $a['stempel_url'], $a['stempel_unggah'], $a['goresan_url']]);

        // Unggah cap: wajib ada gambar; tersimpan privat dan dibekukan pada pengesahan berikutnya
        $this->putJson('/api/tte/stempel', ['warna' => '#1e3a8a', 'sumber' => 'UNGGAH'])->assertStatus(422);
        $cap1 = $this->putJson('/api/tte/stempel', ['warna' => '#1e3a8a', 'sumber' => 'UNGGAH', 'gambar' => $this->png(0x30)])->assertOk()
            ->assertJsonPath('stempel.sumber', 'UNGGAH')->json('stempel.gambar_url');
        $this->assertStringContainsString('/signatures/stempel_', $cap1);
        $b = $this->postJson('/api/tte/saya/ekspor', $isi + ['pin' => '730518'])->assertOk()->json('data');
        $this->assertSame([true, $cap1, true], [$b['stempel'], $b['stempel_url'], $b['stempel_unggah']]);

        // Cap diganti: berkas lama tetap ada karena dirujuk dokumen yang sudah ditandatangani
        $cap2 = $this->putJson('/api/tte/stempel', ['warna' => '#1e3a8a', 'sumber' => 'UNGGAH', 'gambar' => $this->png(0x50)])->assertOk()->json('stempel.gambar_url');
        $this->assertNotSame($cap1, $cap2);
        $this->assertNotNull(\App\Services\BerkasTtd::path(basename($cap1)));
        $this->assertSame($cap1, \App\Models\TtePengesahan::where('kode', $b['kode'])->value('stempel_url'));

        // Akun portal tidak menerima alamat cap unggahan maupun goresan
        $this->assertSame(['kode', 'stempel', 'stempel_unggah'], array_values(array_intersect(array_keys(\App\Services\TteService::tanpaBerkas($b)), ['kode', 'stempel', 'stempel_url', 'stempel_unggah', 'goresan_url'])));

        // Sakelar dimatikan: tanda tangan berikutnya tanpa cap, yang lama tetap bercap
        $this->putJson('/api/tte/stempel', ['warna' => '#1e3a8a', 'aktif' => false])->assertOk()->assertJsonPath('stempel.aktif', false);
        $this->getJson('/api/tte/saya')->assertJsonPath('data.stempel', false);
        $c = $this->postJson('/api/tte/saya/ekspor', $isi + ['pin' => '730518'])->assertOk()->json('data');
        $this->assertSame([false, null], [$c['stempel'], $c['stempel_url']]);
        $this->assertTrue((bool) \App\Models\TtePengesahan::where('kode', $b['kode'])->value('stempel'));

        // Hapus gambar cap: kembali otomatis; berkas yang tidak dirujuk dihapus
        $this->putJson('/api/tte/stempel', ['warna' => '#1e3a8a', 'aktif' => true, 'hapus_gambar' => true])->assertOk()
            ->assertJsonPath('stempel.sumber', 'OTOMATIS')->assertJsonPath('stempel.gambar_url', null);
        $this->assertNull(\App\Services\BerkasTtd::path(basename($cap2)));
        $this->assertNotNull(\App\Services\BerkasTtd::path(basename($cap1)));

        // Formulir Pengaturan Sekolah tidak bisa mengubah cap
        Sanctum::actingAs($s->admin);
        $this->postJson('/api/settings', ['stempel_url' => '/storage/signatures/x.png', 'stempel_sumber' => 'UNGGAH'])->assertOk();
        $this->assertSame([null, 'OTOMATIS'], [SchoolSetting::value('stempel_url'), SchoolSetting::value('stempel_sumber')]);
    }
}
