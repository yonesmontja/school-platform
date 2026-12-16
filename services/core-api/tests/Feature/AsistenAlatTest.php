<?php

namespace Tests\Feature;

use App\Models\AsistenPercakapan;
use App\Models\MasterIndikator;
use App\Models\SchoolSetting;
use App\Services\AsistenAlat;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Asisten AI Tahap B: Claude membaca data SAPrapor lewat alat baca-saja sesuai hak akses, nama siswa disamarkan
 * (Siswa-01, …) sebelum keluar dan dikembalikan ke nama asli hanya di layar pemilik percakapan.
 */
class AsistenAlatTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private array $terkirim = [];
    private array $mentah = [];
    /** Antrean respons tiruan; kosong = jawaban teks biasa. */
    private array $antrean = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        SchoolSetting::query()->delete();
        SchoolSetting::create(['nama_sekolah' => 'SD Uji', 'api_key_claude' => 'kunci-uji', 'asisten_kuota_usd' => 5]);
        MasterIndikator::create(['id_indikator' => 'IND-1', 'id_materi' => 'MTR-T', 'deskripsi' => 'Membandingkan pecahan', 'urutan' => 1]);
        Http::fake(['api.anthropic.com/*' => function (HttpRequest $r) {
            $this->terkirim[] = $r->data();
            $this->mentah[] = $r->body();
            $konten = array_shift($this->antrean) ?? [['type' => 'text', 'text' => 'Siswa-01 perlu pendampingan membaca.']];
            $alat = collect($konten)->contains('type', 'tool_use');
            return Http::response(['model' => 'claude-sonnet-5-5', 'stop_reason' => $alat ? 'tool_use' : 'end_turn', 'content' => $konten,
                'usage' => ['input_tokens' => 100, 'output_tokens' => 50]]);
        }]);
    }

    private function panggil(string $nama, array $input, string $id = 'tu_1'): array
    {
        return [['type' => 'text', 'text' => 'Saya cek datanya dulu.'], ['type' => 'tool_use', 'id' => $id, 'name' => $nama, 'input' => $input]];
    }

    private function hasilAlat(int $panggilan): array
    {
        $pesan = $this->terkirim[$panggilan]['messages'];
        return end($pesan)['content'][0];
    }

    public function test_wali_kelas_membaca_ringkasan_kelas_dengan_nama_disamarkan(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        $this->antrean = [$this->panggil('ringkasan_kelas', ['id_kelas' => 'KLS-A'])];
        $r = $this->postJson('/api/asisten/kirim', ['pesan' => 'Siapa yang perlu perhatian di kelas saya?', 'model' => 'SONNET'])->assertOk();

        $this->assertCount(2, $this->terkirim);
        $this->assertSame(array_column(AsistenAlat::definisi(), 'name'), array_column($this->terkirim[0]['tools'], 'name'));
        $hasil = $this->hasilAlat(1);
        $this->assertSame('tool_result', $hasil['type']);
        $this->assertFalse($hasil['is_error']);
        $this->assertStringContainsString('Siswa-01', $hasil['content']);
        foreach (['Ani', 'Budi', 'Citra'] as $nama) $this->assertStringNotContainsString($nama, $hasil['content']);

        // Layar pemilik: samaran kembali menjadi nama asli; tanda alat ikut
        $isi = $r->json('pesan.1.isi');
        $this->assertStringNotContainsString('Siswa-01', $isi);
        $this->assertMatchesRegularExpression('/(Ani|Budi|Citra) perlu pendampingan/', $isi);
        $r->assertJsonPath('pesan.1.alat.0.nama', 'ringkasan_kelas')->assertJsonPath('pesan.1.alat.0.kelas', 'KLS-A')
            ->assertJsonPath('pesan.1.alat.0.nama_kelas', '4A');

        // Giliran berikutnya: seluruh rantai alat dikirim ulang, dan nama yang diketik guru disamarkan
        $id = $r->json('percakapan.id');
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Bagaimana dengan Budi dan budi?', 'model' => 'SONNET', 'id_percakapan' => $id])->assertOk();
        $akhir = end($this->terkirim)['messages'];
        $this->assertCount(5, $akhir); // tanya, tool_use, tool_result, jawaban, tanya baru
        $this->assertSame('tool_use', $akhir[1]['content'][1]['type']);
        $baru = end($akhir)['content'][0]['text'];
        $this->assertStringNotContainsString('Budi', $baru);
        $this->assertStringNotContainsString('budi', $baru);
        $this->assertMatchesRegularExpression('/Siswa-\d\d dan Siswa-\d\d/', $baru);
        $this->assertNotEmpty(AsistenPercakapan::find($id)->samaran);
        // Pesan guru di layar tetap memakai nama asli
        $this->getJson("/api/asisten/{$id}")->assertOk()->assertJsonPath('data.pesan.2.isi', fn($t) => str_contains($t, 'Budi'))
            ->assertJsonMissingPath('data.samaran');
    }

    public function test_alat_mengikuti_hak_akses_guru(): void
    {
        // Guru B (wali KLS-B, mengampu MPL-B) tidak boleh membaca kelas A
        Sanctum::actingAs($this->sekolah->guruB);
        $this->antrean = [$this->panggil('ringkasan_kelas', ['id_kelas' => 'KLS-A'])];
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Ringkas kelas 4A', 'model' => 'SONNET'])->assertOk();
        $hasil = $this->hasilAlat(1);
        $this->assertTrue($hasil['is_error']);
        $this->assertStringNotContainsString('Ani', $hasil['content']);

        $this->antrean = [$this->panggil('ketuntasan_iktp', ['id_kelas' => 'KLS-A', 'id_mapel' => 'MPL-A'])];
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Ketuntasan matematika 4A', 'model' => 'SONNET'])->assertOk();
        $this->assertTrue($this->hasilAlat(3)['is_error']);

        // Daftar akses guru B: kelas B penuh (wali); kelas A hanya mapel IPA yang ia ampu
        $this->antrean = [$this->panggil('daftar_akses', [])];
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Kelas apa saja?', 'model' => 'SONNET'])->assertOk();
        $akses = collect(json_decode($this->hasilAlat(5)['content'], true)['kelas'])->keyBy('id_kelas');
        $this->assertSame('seluruh kelas', $akses['KLS-B']['akses']);
        $this->assertSame('mapel diampu', $akses['KLS-A']['akses']);
        $this->assertSame(['MPL-B'], array_column($akses['KLS-A']['mapel'], 'id_mapel'));

        // Guru A mengampu MPL-A di kelas A: boleh membaca ketuntasan IKTP
        Sanctum::actingAs($this->sekolah->guruA);
        $this->antrean = [$this->panggil('ketuntasan_iktp', ['id_kelas' => 'KLS-A', 'id_mapel' => 'MPL-A'])];
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Ketuntasan matematika', 'model' => 'SONNET'])->assertOk();
        $h = $this->hasilAlat(7);
        $this->assertFalse($h['is_error']);
        $d = json_decode($h['content'], true);
        $this->assertSame('Membandingkan pecahan', $d['materi'][0]['iktp'][0]['deskripsi']);
        $this->assertSame(3, $d['jumlah_siswa']);
        $this->assertStringNotContainsString('Citra', $h['content']);
    }

    public function test_jawaban_disimpan_ke_notebook_untuk_jadikan_tanpa_kembar_dan_tetap_tersamar(): void
    {
        Sanctum::actingAs($this->sekolah->guruA);
        $this->antrean = [$this->panggil('ringkasan_kelas', ['id_kelas' => 'KLS-A'])];
        $r = $this->postJson('/api/asisten/kirim', ['pesan' => 'Siapa yang perlu didampingi?', 'model' => 'SONNET'])->assertOk();
        $this->assertStringContainsString('Unduh', $this->terkirim[0]['system']); // asisten tahu jawabannya bisa jadi berkas
        $idPesan = $r->json('pesan.1.id');
        $r->assertJsonPath('pesan.1.id_catatan_notebook', null);

        $c = $this->postJson("/api/asisten/pesan/{$idPesan}/notebook")->assertOk()->json('data');
        $catatan = \App\Models\NotebookCatatan::with('notebook')->find($c['id']);
        $this->assertSame('ASISTEN', $catatan->jenis);
        $this->assertSame('Asisten AI', $catatan->notebook->judul);
        $this->assertSame('Siapa yang perlu didampingi?', $catatan->judul);
        // Bahan untuk AI lain tetap samaran: tidak ada nama asli siswa
        $this->assertStringContainsString('Siswa-01', $catatan->isi);
        foreach (['Ani', 'Budi', 'Citra'] as $nama) $this->assertStringNotContainsString($nama, $catatan->isi);
        $this->assertSame($c['id'], \App\Models\NotebookCatatan::milik($c['id'], $this->sekolah->guruA)->id); // dipakai Jadikan… soal/ATP/modul/tema

        // Menekan Jadikan… lagi tidak membuat catatan kembar; notebook "Asisten AI" dipakai ulang
        $this->assertSame($c['id'], $this->postJson("/api/asisten/pesan/{$idPesan}/notebook")->assertOk()->json('data.id'));
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Lanjut', 'model' => 'SONNET', 'id_percakapan' => $r->json('percakapan.id')])->assertOk();
        $lain = $this->postJson('/api/asisten/pesan/' . \App\Models\AsistenPesan::max('id') . '/notebook')->assertOk()->json('data');
        $this->assertNotSame($c['id'], $lain['id']);
        $this->assertSame($c['id_notebook'], $lain['id_notebook']);
        $this->assertSame(1, \App\Models\Notebook::where('dibuat_oleh', $this->sekolah->guruA->id)->count());
        $this->getJson('/api/notebook/catatan')->assertOk()->assertJsonFragment(['id' => $c['id'], 'jenis' => 'ASISTEN']);
        $this->getJson('/api/asisten/' . $r->json('percakapan.id'))->assertJsonPath('data.pesan.1.id_catatan_notebook', $c['id']);

        // Log hanya mencatat tindakan, bukan isi jawaban
        $this->assertTrue(\App\Models\LogAktivitas::where('deskripsi', 'Menyimpan jawaban Asisten AI ke Notebook')->exists());
        $this->assertStringNotContainsString('pendampingan', \App\Models\LogAktivitas::all()->toJson());

        // Bukan pesan asisten / bukan milik sendiri → 404
        $this->postJson('/api/asisten/pesan/' . ($idPesan - 1) . '/notebook')->assertNotFound();
        Sanctum::actingAs($this->sekolah->guruB);
        $this->postJson("/api/asisten/pesan/{$idPesan}/notebook")->assertNotFound();

        // Catatan dihapus dari Notebook → Jadikan… membuat catatan baru
        Sanctum::actingAs($this->sekolah->guruA);
        $catatan->delete();
        $this->assertNotSame($c['id'], $this->postJson("/api/asisten/pesan/{$idPesan}/notebook")->assertOk()->json('data.id'));
    }

    public function test_alat_bolak_balik_dibatasi_dan_selalu_berakhir_dengan_jawaban(): void
    {
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->antrean = array_map(fn($i) => $this->panggil('daftar_akses', [], "tu_{$i}"), range(1, 5));
        $this->antrean[] = [['type' => 'text', 'text' => 'Selesai.']];
        $r = $this->postJson('/api/asisten/kirim', ['pesan' => 'Cek terus', 'model' => 'SONNET'])->assertOk();
        $this->assertCount(\App\Services\AsistenAIService::MAKS_PANGGILAN, $this->terkirim);
        $this->assertSame(['type' => 'none'], end($this->terkirim)['tool_choice']);
        $this->assertArrayNotHasKey('tool_choice', $this->terkirim[0]);
        // Input alat kosong dikirim ulang sebagai objek {}, bukan [] (API menolak [])
        $this->assertStringContainsString('"name":"daftar_akses","input":{}', end($this->mentah));
        $this->assertStringNotContainsString('"input":[]', end($this->mentah));
        // Giliran berikutnya (dari riwayat tersimpan jsonb) juga tetap {}
        $this->postJson('/api/asisten/kirim', ['pesan' => 'Lanjut', 'model' => 'SONNET', 'id_percakapan' => $r->json('percakapan.id')])->assertOk();
        $this->assertStringNotContainsString('"input":[]', end($this->mentah));
        $this->assertStringContainsString('Selesai.', $r->json('pesan.1.isi'));
        // Biaya dijumlahkan dari semua panggilan: 6 × (100×2 + 50×10) / 1 juta
        $this->assertEqualsWithDelta(0.0042, $r->json('pesan.1.biaya_usd'), 0.00001);
    }
}
