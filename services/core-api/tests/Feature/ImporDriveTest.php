<?php

namespace Tests\Feature;

use App\Models\AdmPengaturan;
use App\Models\DokumenRujukan;
use App\Models\Student;
use App\Models\User;
use App\Services\ImporDriveService;
use App\Services\PustakaDokumenService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Impor Google Drive ke Pustaka Dokumen: admin/kepsek saja, token Google tidak disimpan,
 * nama siswa disamarkan sebelum teks dipakai AI, "Perbarui dari Drive" hanya mengambil berkas yang berubah.
 */
class ImporDriveTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private const TOKEN = 'ya29.token-uji';
    private string $diubah = '2026-12-01T10:00:00.000Z';
    private string $isiDoc = "Visi sekolah: Mencintai dan Memiliki Daerahnya.\n\nCatatan kunjungan: Maria Kabes Wonda dan Yohanes   Wenda belajar memetakan kebun kampung.";
    private array $minta = [];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->buatSekolah();
        Model::unguarded(function () {
            Student::create(['id_siswa' => 'SIS-5', 'nama_siswa' => 'Maria Kabes Wonda', 'id_kelas' => 'KLS-A']);
            Student::create(['id_siswa' => 'SIS-6', 'nama_siswa' => 'Yohanes Wenda', 'id_kelas' => 'KLS-A']);
        });
        Http::fake(function (HttpRequest $r) {
            $this->minta[] = $r->url();
            if ($r->header('Authorization')[0] !== 'Bearer ' . self::TOKEN) return Http::response(['error' => 'invalid'], 401);
            $path = parse_url($r->url(), PHP_URL_PATH);
            if (str_ends_with($path, '/files/DOC1234567890')) {
                return Http::response(['id' => 'DOC1234567890', 'name' => 'Filosofi SAP', 'mimeType' => 'application/vnd.google-apps.document',
                    'modifiedTime' => $this->diubah, 'webViewLink' => 'https://docs.google.com/document/d/DOC1234567890/edit']);
            }
            if (str_ends_with($path, '/files/DOC1234567890/export')) return Http::response($this->isiDoc);
            if (str_ends_with($path, '/files/TXT1234567890')) {
                return str_contains($r->url(), 'alt=media')
                    ? Http::response('Catatan teks biasa tentang Ruang Tornado.')
                    : Http::response(['id' => 'TXT1234567890', 'name' => 'catatan.txt', 'mimeType' => 'text/plain', 'size' => '42', 'modifiedTime' => $this->diubah]);
            }
            if (str_ends_with($path, '/files/VID1234567890')) {
                return Http::response(['id' => 'VID1234567890', 'name' => 'rekaman.mp4', 'mimeType' => 'video/mp4', 'modifiedTime' => $this->diubah]);
            }
            return Http::response(['error' => 'notFound'], 404);
        });
    }

    private function sebagai(User $u): static
    {
        Sanctum::actingAs($u);
        return $this;
    }

    private function impor(array $berkas, array $extra = [])
    {
        return $this->postJson('/api/dokumen-rujukan/drive/impor', $extra + ['token' => self::TOKEN, 'berkas' => $berkas, 'jenis' => 'KURIKULUM']);
    }

    public function test_impor_menyamarkan_nama_siswa_dan_tidak_menyimpan_token(): void
    {
        $r = $this->sebagai($this->sekolah->kepsek)->impor(['DOC1234567890', 'TXT1234567890', 'VID1234567890', 'HILANG1234567'])->assertOk();
        $this->assertSame(['DIIMPOR', 'DIIMPOR', 'GAGAL', 'GAGAL'], array_column($r->json('data'), 'status'));
        $this->assertStringContainsString('2 diimpor, 2 gagal', $r->json('message'));
        $this->assertStringContainsString('belum bisa dibaca', $r->json('data.2.pesan'));
        $this->assertStringContainsString('tidak ditemukan', $r->json('data.3.pesan'));

        $d = DokumenRujukan::where('drive_file_id', 'DOC1234567890')->first();
        $this->assertSame(['DRIVE', 'AKTIF', 'TERBACA', 'Filosofi SAP'], [$d->sumber_tipe, $d->status, $d->status_teks, $d->judul]);
        $this->assertStringContainsString('Siswa-01 dan Siswa-02 belajar', $d->teks);
        $this->assertStringNotContainsString('Maria', $d->teks);
        $this->assertStringNotContainsString('Wenda', $d->potongan()->pluck('teks')->implode(' '));
        // "Ani" (3 huruf) tidak ikut tertukar dengan kata biasa
        $this->assertStringContainsString('Mencintai', $d->teks);
        $this->assertSame('catatan', DokumenRujukan::where('drive_file_id', 'TXT1234567890')->value('judul'));

        // token tidak tersimpan di mana pun
        $this->assertSame(0, \DB::table('adm_pengaturan')->whereRaw('nilai::text like ?', ['%ya29%'])->count());
        $this->assertSame(0, DokumenRujukan::where('teks', 'like', '%ya29%')->count());

        $k = app(PustakaDokumenService::class)->konteks('visi mencintai memiliki daerahnya kebun kampung');
        $this->assertStringContainsString('Siswa-01', $k['teks']);
    }

    public function test_samarkan_kolom_nama_dan_ejaan_lain(): void
    {
        $teks = "## Data Nilai\nNama Sekolah | : Sekolah Anak Papua\nNo. | Nama Siswa | Nilai\n"
            . "1 | Maria Kabes Wonda | 90\n2 | Roberth Yohanes Zonggonau | 80\n3 | Autianus | 75\n4 | 12 | 70\n\n"
            . "## Biodata\nNama Lengkap | : Petrus Tabuni\nKelas | : 2A\n\n"
            . "Catatan: Yohanis Wenda Kogoya dan WONDA hadir. Maria membaca dengan baik.";
        $hasil = ImporDriveService::samarkan($teks);

        foreach (['Maria', 'Roberth', 'Yohanes', 'Zonggonau', 'Autianus', 'Petrus', 'Tabuni', 'Wenda', 'Kogoya', 'WONDA'] as $n) {
            $this->assertStringNotContainsString($n, $hasil, $n);
        }
        // yang bukan nama tetap utuh
        $this->assertStringContainsString('Nama Sekolah | : Sekolah Anak Papua', $hasil);
        $this->assertStringContainsString('No. | Nama Siswa | Nilai', $hasil);
        $this->assertStringContainsString("4 | 12 | 70", $hasil);
        $this->assertStringContainsString('Kelas | : 2A', $hasil);
        $this->assertStringContainsString('hadir', $hasil);
        $this->assertMatchesRegularExpression('/^2 \| Siswa-\d+ \| 80$/m', $hasil);
    }

    public function test_perbarui_hanya_mengambil_berkas_yang_berubah(): void
    {
        $this->sebagai($this->sekolah->admin)->impor(['DOC1234567890'])->assertOk();
        $d = DokumenRujukan::where('drive_file_id', 'DOC1234567890')->first();
        $d->update(['ringkasan' => 'ringkasan lama']);

        $r = $this->postJson('/api/dokumen-rujukan/drive/perbarui', ['token' => self::TOKEN])->assertOk();
        $this->assertSame('TETAP', $r->json('data.0.status'));
        $this->assertSame(1, $d->fresh()->versi);

        $this->diubah = '2026-12-05T08:00:00.000Z';
        $this->isiDoc = 'Versi baru: Rumah Ide dan Musyawarah (RIM).';
        $r = $this->postJson('/api/dokumen-rujukan/drive/perbarui', ['token' => self::TOKEN])->assertOk();
        $this->assertSame('DIPERBARUI', $r->json('data.0.status'));
        $d->refresh();
        $this->assertSame([2, null], [$d->versi, $d->ringkasan]);
        $this->assertStringContainsString('Versi baru', $d->teks);

        // Impor ulang berkas yang sama tidak membuat dokumen kembar
        $this->impor(['DOC1234567890'])->assertOk()->assertJsonPath('data.0.status', 'TETAP');
        $this->assertSame(1, DokumenRujukan::where('drive_file_id', 'DOC1234567890')->count());

        // Token kedaluwarsa → pesan jelas; Baca ulang biasa ditolak untuk dokumen Drive
        $this->postJson('/api/dokumen-rujukan/drive/perbarui', ['token' => 'kedaluwarsa'])->assertOk()
            ->assertJsonPath('data.0.status', 'GAGAL')->assertJsonPath('data.0.pesan', 'Izin Google sudah kedaluwarsa. Hubungkan Google Drive lagi.');
        $this->postJson("/api/dokumen-rujukan/{$d->id_dokumen}/baca-ulang")->assertStatus(422);
    }

    public function test_hanya_admin_dan_kepsek_dan_konfig_oleh_admin(): void
    {
        $this->sebagai($this->sekolah->guruA)->impor(['DOC1234567890'])->assertForbidden();
        $this->getJson('/api/dokumen-rujukan/drive/konfig')->assertForbidden();
        $this->assertSame([], $this->minta);

        $this->sebagai($this->sekolah->kepsek)->getJson('/api/dokumen-rujukan/drive/konfig')->assertOk()
            ->assertJsonPath('data.aktif', false)->assertJsonPath('data.atur', false);
        $this->putJson('/api/dokumen-rujukan/drive/konfig', ['client_id' => 'x'])->assertForbidden();

        $this->sebagai($this->sekolah->admin)->putJson('/api/dokumen-rujukan/drive/konfig', ['client_id' => 'salah'])->assertStatus(422);
        $this->putJson('/api/dokumen-rujukan/drive/konfig', [
            'client_id' => '123456789012-abcdef123.apps.googleusercontent.com',
            'api_key' => 'AIzaSyD-contohKunciUjiCobaYangCukupPanjang12', 'app_id' => '123456789012',
        ])->assertOk();
        $this->getJson('/api/dokumen-rujukan/drive/konfig')->assertOk()->assertJsonPath('data.aktif', true)
            ->assertJsonPath('data.app_id', '123456789012');
        $this->assertContains('application/vnd.google-apps.spreadsheet', $this->getJson('/api/dokumen-rujukan/drive/konfig')->json('data.mime'));
        $this->assertSame('123456789012', AdmPengaturan::ambil('google_drive')['app_id']);

        // berkas lebih dari 10 sekali impor ditolak
        $this->impor(array_fill(0, 11, 'DOC1234567890'))->assertStatus(422);
    }

    public function test_pembaca_xlsx_dan_pptx(): void
    {
        $xlsx = self::zip('xlsx', [
            'xl/workbook.xml' => '<workbook><sheets><sheet name="Aset Kampung" sheetId="1" r:id="rId1"/></sheets></workbook>',
            'xl/sharedStrings.xml' => '<sst><si><t>Aset</t></si><si><t>Sagu &amp; ikan</t></si></sst>',
            'xl/worksheets/sheet1.xml' => '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1"><v>12</v></c></row></sheetData></worksheet>',
        ]);
        $pptx = self::zip('pptx', [
            'ppt/slides/slide2.xml' => '<p:sld><a:t>STES</a:t></p:sld>',
            'ppt/slides/slide1.xml' => '<p:sld><a:p><a:t>Ruang Tornado</a:t></a:p></p:sld>',
        ]);

        $s = app(PustakaDokumenService::class);
        $tx = $s->teksBerkas($xlsx, 'xlsx');
        $this->assertStringContainsString('## Aset Kampung', $tx);
        $this->assertStringContainsString('Aset | Sagu & ikan | 12', $tx);
        $tp = $s->teksBerkas($pptx, 'pptx');
        $this->assertStringContainsString('Slide 1', $tp);
        $this->assertStringContainsString('Ruang Tornado', $tp);
        $this->assertLessThan(strpos($tp, 'Slide 2'), strpos($tp, 'Slide 1'));
        @unlink($xlsx);
        @unlink($pptx);
    }

    public function test_docx_bom_zip_tidak_dibaca_utuh_ke_memori(): void
    {
        $s = app(PustakaDokumenService::class);
        $biasa = self::zip('docx', ['word/document.xml' => '<w:document><w:p><w:t>Mencintai daerahnya</w:t></w:p></w:document>']);
        $this->assertStringContainsString('Mencintai daerahnya', $s->teksBerkas($biasa, 'docx'));

        // Isi XML melebihi batas setelah dibuka (zip-nya sendiri kecil karena dimampatkan)
        $bom = self::zip('docx', ['word/document.xml' => '<w:document><w:p><w:t>' . str_repeat('A', PustakaDokumenService::MAKS_XML_ZIP) . '</w:t></w:p></w:document>'], true);
        $this->assertLessThan(1024 * 1024, filesize($bom));
        $this->assertNull($s->teksBerkas($bom, 'docx'));
        @unlink($biasa);
        @unlink($bom);
    }

    /** Zip buatan PharData (ekstensi zip PHP tidak terpasang di container). */
    private static function zip(string $ext, array $isi, bool $mampat = false): string
    {
        $dasar = sys_get_temp_dir() . '/uji_' . uniqid();
        $z = new \PharData("{$dasar}.zip", 0, null, \Phar::ZIP);
        foreach ($isi as $nama => $xml) $z->addFromString($nama, $xml);
        if ($mampat) $z->compressFiles(\Phar::GZ);
        unset($z);
        rename("{$dasar}.zip", "{$dasar}.{$ext}");
        return "{$dasar}.{$ext}";
    }
}
