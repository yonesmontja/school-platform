<?php

namespace Tests\Feature;

use App\Models\AsistenPemakaian;
use App\Models\AsistenPercakapan;
use App\Models\LogAktivitas;
use App\Models\SchoolSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Asisten AI (roadmap baris 43, Tahap A): chat Claude pribadi, riwayat dikirim ulang apa adanya, kuota biaya,
 * batas 30 percakapan, isi percakapan tidak terbaca kepala sekolah maupun Log Aktivitas.
 */
class AsistenTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private array $terkirim = [];
    private bool $gangguan = false;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        SchoolSetting::query()->delete();
        SchoolSetting::create(['nama_sekolah' => 'SD Uji', 'api_key_claude' => 'kunci-uji', 'asisten_kuota_usd' => 5]);
        Storage::fake('local');
        $this->terkirim = [];
        Http::fake(['api.anthropic.com/*' => function (HttpRequest $r) {
            $this->terkirim[] = $r->data();
            if ($this->gangguan) return Http::response(['error' => ['message' => 'overloaded']], 529);
            return Http::response([
                'model' => 'claude-sonnet-5-5', 'stop_reason' => 'end_turn',
                'content' => [
                    ['type' => 'thinking', 'thinking' => '', 'signature' => 'sig-' . count($this->terkirim)],
                    ['type' => 'text', 'text' => 'Jawaban ke-' . count($this->terkirim)],
                ],
                'usage' => ['input_tokens' => 1000, 'output_tokens' => 500, 'cache_read_input_tokens' => 2000, 'cache_creation_input_tokens' => 0],
            ]);
        }]);
    }

    public function test_guru_bercakap_dan_riwayat_dikirim_ulang_apa_adanya(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        $r = $this->postJson('/api/asisten/kirim', ['pesan' => 'Buatkan ide tema Kebun Mama untuk kelas 4', 'model' => 'SONNET'])->assertOk();
        $id = $r->json('percakapan.id');
        $r->assertJsonPath('pesan.1.isi', 'Jawaban ke-1')->assertJsonMissingPath('pesan.1.konten');
        // biaya: (1000×2 + 500×10 + 2000×0,10) / 1 juta
        $this->assertEqualsWithDelta(0.0072, $r->json('pesan.1.biaya_usd'), 0.00001);
        $this->assertSame('claude-sonnet-5-5', $this->terkirim[0]['model']);
        $this->assertSame(['type' => 'ephemeral'], $this->terkirim[0]['cache_control']);
        $this->assertStringContainsString('PBPM', $this->terkirim[0]['system']);

        $this->postJson('/api/asisten/kirim', ['pesan' => 'Tambahkan rubriknya', 'model' => 'OPUS', 'id_percakapan' => $id])->assertOk();
        $kedua = $this->terkirim[1];
        $this->assertSame('claude-opus-5-5', $kedua['model']);
        $this->assertCount(3, $kedua['messages']);
        // Jawaban pertama (termasuk blok thinking bertanda tangan) dikirim ulang persis
        $this->assertSame('sig-1', $kedua['messages'][1]['content'][0]['signature']);

        $this->getJson("/api/asisten/{$id}")->assertOk()->assertJsonCount(4, 'data.pesan')->assertJsonMissingPath('data.pesan.1.konten');
        $p = AsistenPemakaian::where('id_user', $this->sekolah->guruA->id)->first();
        $this->assertSame(2, $p->jumlah_giliran);
        $this->assertSame(6000, (int) $p->token_masuk);
    }

    public function test_isi_percakapan_pribadi_dan_tidak_masuk_log(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        $id = $this->postJson('/api/asisten/kirim', ['pesan' => 'Rahasia kelas 4A soal Budi', 'model' => 'SONNET'])->assertOk()->json('percakapan.id');

        $log = LogAktivitas::where('modul', 'Asisten AI')->latest('id')->first();
        $this->assertNotNull($log);
        $this->assertStringNotContainsString('Budi', json_encode($log->toArray()) . json_encode($log->perubahan()->get()->toArray()));

        Sanctum::actingAs($this->sekolah->kepsek);
        $this->getJson("/api/asisten/{$id}")->assertNotFound();
        $this->getJson('/api/asisten/pemakaian')->assertOk()
            ->assertJsonPath('data.0.name', 'Guru')->assertJsonPath('data.0.jumlah_giliran', 1)->assertJsonMissing(['isi' => 'Rahasia kelas 4A soal Budi']);

        Sanctum::actingAs($this->sekolah->guruB);
        $this->getJson("/api/asisten/{$id}")->assertNotFound();
        $this->getJson('/api/asisten/pemakaian')->assertForbidden();

        Sanctum::actingAs($this->sekolah->siswa);
        $this->getJson('/api/asisten')->assertForbidden();
    }

    public function test_kuota_habis_dan_asisten_nonaktif_ditolak(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        AsistenPemakaian::create(['id_user' => $this->sekolah->guruA->id, 'bulan' => AsistenPemakaian::bulanIni(), 'jumlah_giliran' => 9, 'biaya_usd' => 5]);
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Halo', 'model' => 'SONNET'])->assertStatus(422)->assertJsonPath('message', fn($m) => str_contains($m, 'Kuota'));

        Sanctum::actingAs($this->sekolah->kepsek);
        $this->putJson('/api/asisten/pengaturan', ['aktif' => false, 'kuota_usd' => 10])->assertOk();
        Sanctum::actingAs($this->sekolah->guruA);
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Halo', 'model' => 'SONNET'])->assertForbidden();
        $this->assertCount(0, $this->terkirim);
    }

    public function test_batas_tiga_puluh_percakapan_dan_pembersihan_semester(): void
    {
        $u = $this->sekolah->guruA;
        Sanctum::actingAs($u);
        for ($i = 1; $i <= 30; $i++) {
            $p = AsistenPercakapan::create(['id_user' => $u->id, 'judul' => "P{$i}", 'disematkan' => $i === 1]);
            $p->timestamps = false;
            $p->forceFill(['updated_at' => now()->subDays(40 - $i)])->save();
        }
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Baru', 'model' => 'SONNET'])->assertOk();
        // P1 disematkan tetap; P2 (paling lama tidak disematkan) terhapus
        $this->assertTrue(AsistenPercakapan::where('judul', 'P1')->exists());
        $this->assertFalse(AsistenPercakapan::where('judul', 'P2')->exists());
        $this->assertSame(30, AsistenPercakapan::where('id_user', $u->id)->count());

        AsistenPercakapan::where('id_user', $u->id)->update(['disematkan' => true]);
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Lagi', 'model' => 'SONNET'])->assertStatus(422);

        AsistenPercakapan::where('judul', 'P3')->update(['disematkan' => false, 'updated_at' => now()->subDays(200)]);
        AsistenPercakapan::where('judul', 'P4')->update(['updated_at' => now()->subDays(200)]); // disematkan → aman
        $this->artisan('asisten:bersihkan')->assertSuccessful();
        $this->assertFalse(AsistenPercakapan::where('judul', 'P3')->exists());
        $this->assertTrue(AsistenPercakapan::where('judul', 'P4')->exists());
    }

    public function test_lampiran_teks_ikut_dikirim_dan_bisa_diunduh_pemiliknya(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        $berkas = UploadedFile::fake()->createWithContent('nilai.csv', "siswa,nilai\nS-01,80\n");
        $r = $this->post('/api/asisten/kirim', ['pesan' => 'Analisis nilai ini', 'model' => 'SONNET', 'lampiran' => [$berkas]], ['Accept' => 'application/json'])->assertOk();
        $blok = $this->terkirim[0]['messages'][0]['content'];
        $this->assertSame('text', $blok[0]['type']);
        $this->assertStringContainsString('S-01,80', $blok[0]['text']);
        $r->assertJsonPath('pesan.0.lampiran.0.nama', 'nilai.csv')->assertJsonMissingPath('pesan.0.lampiran.0.path');

        $idPesan = $r->json('pesan.0.id');
        $this->get("/api/asisten/lampiran/{$idPesan}/0")->assertOk();
        Sanctum::actingAs($this->sekolah->guruB);
        $this->getJson("/api/asisten/lampiran/{$idPesan}/0")->assertNotFound();

        Sanctum::actingAs($this->sekolah->guruA);
        $this->post('/api/asisten/kirim', ['pesan' => 'x', 'model' => 'SONNET', 'lampiran' => [UploadedFile::fake()->create('a.exe', 5, 'application/x-msdownload')]], ['Accept' => 'application/json'])
            ->assertStatus(422);
    }

    public function test_gagal_dari_claude_tidak_menyimpan_apa_pun(): void
    {
        $this->gangguan = true;
        Sanctum::actingAs($this->sekolah->guruA);
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Halo', 'model' => 'SONNET'])->assertStatus(422)
            ->assertJsonPath('message', fn($m) => str_contains($m, 'gangguan'));
        $this->assertSame(0, AsistenPercakapan::count());
        $this->assertSame(0, AsistenPemakaian::count());
    }
}
