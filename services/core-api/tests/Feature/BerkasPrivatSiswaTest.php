<?php

namespace Tests\Feature;

use App\Models\Teacher;
use App\Models\TransJurnal;
use App\Models\User;
use App\Support\TautanPrivat;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * HIGH-3: berkas siswa (rekaman, lembar, lampiran, jurnal) di disk privat. Database menyimpan url kanonik /storage/…,
 * respons JSON memberi tautan bertanda tangan, permintaan masuk dikembalikan ke bentuk kanonik.
 */
class BerkasPrivatSiswaTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Storage::fake('public');
        $this->buatSekolah();
    }

    public function test_lampiran_jurnal_privat_dan_tautan_bertanda_tangan(): void
    {
        Teacher::create(['id_guru' => 'GR-C', 'nama_guru' => 'Guru C']);
        Sanctum::actingAs(User::create(['name' => 'g', 'username' => 'g_' . uniqid(), 'password' => 'rahasia123', 'role' => 'guru', 'aktif' => true, 'id_guru' => 'GR-C']));
        $res = $this->postJson('/api/jurnal/store', [
            'tanggal' => '2030-01-07', 'id_siswa' => 'SIS-1', 'id_kelas' => 'KLS-A', 'mode_dampak' => 'PISAH', 'val_K' => 1,
            'narasi_kejadian' => 'Ani membantu teman membereskan kelas setelah pelajaran.', 'lampiran_base64' => 'data:image/png;base64,' . self::PNG,
        ])->assertCreated();

        $j = TransJurnal::findOrFail($res->json('data.id_jurnal'));
        $this->assertStringStartsWith('/storage/jurnal/', $j->lampiran_url);
        $path = Str::after($j->lampiran_url, '/storage/');
        Storage::disk('local')->assertExists($path);
        Storage::disk('public')->assertMissing($path);

        $url = $res->json('data.lampiran_url');
        $this->assertStringStartsWith('/api/berkas-privat/jurnal/', $url);
        $this->get($url)->assertOk()->assertHeader('Content-Type', 'image/png')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString('sandbox', $this->get($url)->headers->get('Content-Security-Policy'));
        $this->get(Str::before($url, '?'))->assertForbidden();
    }

    public function test_tukar_dua_arah_tanpa_merusak_data(): void
    {
        $kanonik = '<p>Foto</p><img src="/storage/lampiran/2030/01/a.jpg"><video src="/storage/rekaman/x.webm"></video>';
        $bertanda = TautanPrivat::tandai($kanonik);
        $this->assertStringNotContainsString('/storage/', $bertanda);
        $this->assertSame($kanonik, TautanPrivat::normalkan($bertanda));
        // Editor menyimpan & sebagai &amp; di atribut
        $this->assertSame($kanonik, TautanPrivat::normalkan(str_replace('&', '&amp;', $bertanda)));
        // Folder publik dan path aneh tidak disentuh
        $this->assertSame('/storage/logo/a.png', TautanPrivat::tandai('/storage/logo/a.png'));
        $this->assertSame('/storage/rekaman/../x', TautanPrivat::tandai('/storage/rekaman/../x'));
        // Tanda tangan palsu tidak dikembalikan ke bentuk kanonik
        $palsu = '/api/berkas-privat/rekaman/x.webm?expires=1&signature=zz';
        $this->assertSame($palsu, TautanPrivat::normalkan($palsu));
    }

    public function test_middleware_menjaga_objek_kosong_dan_menormalkan_masukan(): void
    {
        Route::middleware('api')->post('/api/_uji-berkas', fn(\Illuminate\Http\Request $r) => response()->json([
            // Bentuk kanonik dikirim balik tanpa awalan /storage agar tidak ditandai lagi saat keluar
            'masuk' => str_replace('/storage/', 'KANONIK:', (string) $r->input('url')), 'kosong' => new \stdClass(), 'daftar' => [], 'keluar' => '/storage/lembar/b.png',
        ]));
        $tautan = TautanPrivat::tautan('lembar/a.png');
        $res = $this->postJson('/api/_uji-berkas', ['url' => $tautan])->assertOk();
        $this->assertSame('KANONIK:lembar/a.png', $res->json('masuk'));
        $this->assertStringStartsWith('/api/berkas-privat/lembar/b.png?', $res->json('keluar'));
        $this->assertStringContainsString('"kosong":{}', $res->getContent());
        $this->assertStringContainsString('"daftar":[]', $res->getContent());
    }

    public function test_berkas_lama_di_disk_publik_tetap_tersaji_lalu_dipindahkan(): void
    {
        Storage::disk('public')->put('rekaman/lama.webm', 'isi-lama');
        Storage::disk('public')->put('logo/sekolah.png', 'logo');
        $this->get(TautanPrivat::tautan('rekaman/lama.webm'))->assertOk();

        $this->artisan('berkas:privatkan --uji')->assertSuccessful();
        Storage::disk('public')->assertExists('rekaman/lama.webm');

        $this->artisan('berkas:privatkan')->assertSuccessful();
        Storage::disk('public')->assertMissing('rekaman/lama.webm');
        $this->assertSame('isi-lama', Storage::disk('local')->get('rekaman/lama.webm'));
        Storage::disk('public')->assertExists('logo/sekolah.png'); // folder publik tidak disentuh
        $this->get(TautanPrivat::tautan('rekaman/lama.webm'))->assertOk();
        $this->get(TautanPrivat::tautan('logo/sekolah.png'))->assertNotFound();
    }
}
