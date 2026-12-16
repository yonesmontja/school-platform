<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\DiagramTeknis;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Dokumen Teknis: khusus admin (peninjau pun ditolak), bab dari repo, diagram SVG, dan data hidup terisi. */
class DokumenTeknisTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        // Folder storage sendiri: tes tidak menghapus/menulis PDF produksi (kode dan storage di-bind-mount bersama)
        // dan tidak bertabrakan dengan e2e yang berjalan bersamaan saat terbit
        $simpan = sys_get_temp_dir() . '/dokumen-teknis-uji-' . getmypid();
        foreach (['app/dokumen-teknis', 'logs', 'framework/views'] as $d) @mkdir("{$simpan}/{$d}", 0777, true);
        $this->app->useStoragePath($simpan);
    }

    public function test_admin_membaca_bab_diagram_dan_data_hidup(): void
    {
        Sanctum::actingAs($this->sekolah->admin);
        $res = $this->getJson('/api/dokumen-teknis');
        // Pesan galat ikut tampil bila sesekali gagal saat terbit (untuk melacak penyebabnya)
        $this->assertSame(200, $res->getStatusCode(), mb_substr((string) $res->getContent(), 0, 1500));

        $bab = collect($res->json('bab'));
        $this->assertGreaterThanOrEqual(8, $bab->count());
        $this->assertSame('Bab I Pendahuluan', $bab->firstWhere('slug', 'pendahuluan')['judul']);

        $semua = $bab->pluck('html')->implode('');
        // Diagram tergambar sebagai SVG, tanpa galat dan tanpa penanda yang tertinggal
        $this->assertGreaterThanOrEqual(20, substr_count($semua, '<figure class="dt-gambar"'));
        $this->assertStringNotContainsString('dt-galat', $semua);
        $this->assertStringContainsString('Diagram use case Guru', $semua);
        // Penanda hanya tersisa sekali, yaitu yang sengaja ditulis apa adanya di Lampiran E
        $this->assertSame(1, substr_count($semua, '{{statistik}}'));
        $this->assertSame(1, substr_count($semua, '{{daftar_endpoint}}'));
        // Data hidup: endpoint dokumen teknis sendiri ada di lampiran, tabel users terdaftar, tes ini terhitung
        $this->assertStringContainsString('/dokumen-teknis', $semua);
        $this->assertStringContainsString('<code>users</code>', $semua);
        $this->assertStringContainsString('DokumenTeknisTest', $semua);

        $statistik = collect($res->json('statistik'))->keyBy('label');
        $this->assertGreaterThan(100, $statistik['Endpoint API']['nilai']);
        $this->assertSame(4, $statistik['Siswa aktif']['nilai']);
        // Daftar isi: subbab punya id yang dipakai untuk melompat
        $this->assertContains('pendahuluan-11-latar-belakang', collect($bab->firstWhere('slug', 'pendahuluan')['bagian'])->pluck('id')->all());
        $this->assertNotEmpty($res->json('meta.judul'));
    }

    public function test_hanya_admin_termasuk_peninjau_ditolak(): void
    {
        foreach ([$this->sekolah->kepsek, $this->sekolah->guruA, $this->sekolah->siswa] as $akun) {
            Sanctum::actingAs($akun);
            $this->getJson('/api/dokumen-teknis')->assertForbidden();
        }
        Sanctum::actingAs(User::create(['name' => 'Yayasan', 'username' => 'yayasan_uji', 'password' => 'rahasia123', 'role' => 'yayasan', 'aktif' => true]));
        $this->getJson('/api/dokumen-teknis')->assertForbidden();
    }

    /** PDF minimal satu halaman berisi teks penanda (cukup untuk pdftotext & pdfunite). */
    private function pdfMini(string $teks = 'QQ0QQ'): string
    {
        $isi = "BT /F1 12 Tf 72 720 Td ({$teks}) Tj ET";
        return "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
            . "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n"
            . '4 0 obj<</Length ' . strlen($isi) . ">>stream\n{$isi}\nendstream endobj\n"
            . "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Size 6/Root 1 0 R>>\n%%EOF\n";
    }

    public function test_admin_mengunduh_pdf_resmi_yang_dicetak_layanan_render(): void
    {
        config(['services.video_render.secret' => 'kunci-uji', 'services.video_render.pdf_url' => 'http://render-uji:9124']);
        foreach (glob(storage_path('app/dokumen-teknis/*.pdf')) ?: [] as $f) @unlink($f);
        \Illuminate\Support\Facades\Http::fake(['render-uji:9124/pdf' => \Illuminate\Support\Facades\Http::response($this->pdfMini(), 200, ['Content-Type' => 'application/pdf'])]);
        Sanctum::actingAs($this->sekolah->admin);

        $res = $this->get('/api/dokumen-teknis/pdf');
        $this->assertSame(200, $res->getStatusCode(), mb_substr((string) $res->getContent(), 0, 1500));
        $this->assertSame('application/pdf', $res->headers->get('Content-Type'));
        $this->assertStringContainsString('Dokumen-Teknis-SAPrapor', $res->headers->get('Content-Disposition'));

        // Empat cetakan: isi berpenanda, bagian depan berpenanda, lalu bagian depan dan isi akhir (tanpa penanda)
        $kiriman = collect(\Illuminate\Support\Facades\Http::recorded())->map(fn($r) => $r[0]);
        $this->assertCount(4, $kiriman);
        $this->assertTrue($kiriman->every(fn($r) => $r->hasHeader('X-Render-Secret', 'kunci-uji')));
        [$isiUji, $depanUji, $depan, $isi] = $kiriman->map(fn($r) => $r['html'])->all();
        $this->assertStringContainsString('BAB I', $isiUji);
        $this->assertStringContainsString('class="pn"', $isiUji);
        $this->assertStringNotContainsString('class="pn"', $isi);
        $this->assertStringNotContainsString('class="pn"', $depan);
        $this->assertStringContainsString('DAFTAR ISI', $depan);
        $this->assertStringContainsString('DAFTAR GAMBAR', $depan);
        $this->assertStringContainsString('lower-roman', $depanUji);
        // Penanda 0 (judul Bab I) terbaca di halaman 1 PDF uji, jadi daftar isi menulis halaman 1 untuk Bab I
        $this->assertMatchesRegularExpression('/BAB I PENDAHULUAN<\/span><span class="ti-titik"><\/span><span class="ti-hal">1</', $depan);
    }

    public function test_pdf_hanya_admin_dan_galat_layanan_render_dijelaskan(): void
    {
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->getJson('/api/dokumen-teknis/pdf')->assertForbidden();

        config(['services.video_render.secret' => 'kunci-uji', 'services.video_render.pdf_url' => 'http://render-uji:9124']);
        foreach (glob(storage_path('app/dokumen-teknis/*.pdf')) ?: [] as $f) @unlink($f);
        \Illuminate\Support\Facades\Http::fake(['render-uji:9124/pdf' => \Illuminate\Support\Facades\Http::response(['message' => 'Chrome berhenti'], 500)]);
        Sanctum::actingAs($this->sekolah->admin);
        $this->getJson('/api/dokumen-teknis/pdf')->assertStatus(503)->assertJsonFragment(['message' => 'PDF belum dapat dibuat: layanan cetak menolak (HTTP 500): Chrome berhenti']);
    }

    public function test_diagram_tidak_valid_ditampilkan_sebagai_galat_bukan_error(): void
    {
        $this->assertStringContainsString('dt-galat', DiagramTeknis::render('{bukan json'));
        $this->assertStringContainsString('dt-galat', DiagramTeknis::render('{"jenis":"lain"}'));
        $svg = DiagramTeknis::render('{"jenis":"alir","nomor":"9.1","judul":"Uji <b>",'
            . '"simpul":[{"id":"a","teks":"A & B","x":0,"y":0},{"id":"b","teks":"C","x":1,"y":0}],"panah":[{"dari":"a","ke":"b","teks":"lanjut"}]}');
        $this->assertStringContainsString('id="gambar-9-1"', $svg);
        $this->assertStringContainsString('A &amp; B', $svg);
        $this->assertStringNotContainsString('<b>', $svg);
    }
}
