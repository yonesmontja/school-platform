<?php

namespace Tests\Feature;

use App\Models\MasterOrtu;
use App\Models\MutasiSiswa;
use App\Models\OperatorSekolah;
use App\Models\Student;
use App\Models\SuratKeluar;
use App\Models\User;
use App\Services\NotifikasiService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Mutasi siswa Tahap A (mutasi keluar): pengajuan orang tua, berkas, verifikasi, persetujuan + surat, Dapodik, portal baca saja. */
class MutasiTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function pdf(string $nama = 'berkas.pdf'): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($nama, "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
    }

    private function isian(array $x = []): array
    {
        return $x + ['id_siswa' => 'SIS-1', 'sekolah_tujuan' => 'SD Negeri 2 Wanggar', 'kecamatan_tujuan' => 'Wanggar', 'kabupaten_tujuan' => 'Nabire',
            'provinsi_tujuan' => 'Papua Tengah', 'alasan' => 'Ikut orang tua pindah tugas', 'nama_pemohon' => 'Yakob', 'hubungan_pemohon' => 'AYAH', 'alamat_pemohon' => 'Jl. Merdeka 1'];
    }

    public function test_alur_mutasi_keluar_dari_portal_sampai_dapodik(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        Carbon::setTestNow(Carbon::parse('2030-03-04 09:00', config('app.zona_sekolah')));
        $jenis = fn(User $u) => collect((new NotifikasiService($u))->semua())->pluck('jenis')->all();

        MasterOrtu::create(['id_ortu' => 'ORT-1', 'nama_ayah' => 'Yakob', 'nama_ibu' => 'Maria']);
        Student::where('id_siswa', 'SIS-1')->update(['id_ortu' => 'ORT-1', 'nisn' => '0123456789']);
        $ortu = User::create(['name' => 'Yakob', 'username' => 'ortu_' . uniqid(), 'password' => 'rahasia123', 'role' => 'ortu', 'aktif' => true, 'id_ortu' => 'ORT-1']);
        $op = User::create(['name' => 'Operator TU', 'username' => 'op_' . uniqid(), 'password' => 'rahasia123', 'role' => 'operator', 'aktif' => true]);
        OperatorSekolah::create(['id_user' => $op->id, 'submodul' => ['MUTASI'], 'ditunjuk_oleh' => $s->kepsek->id]);

        // Orang tua mengajukan dari portal (hanya untuk anaknya, satu pengajuan berjalan)
        Sanctum::actingAs($ortu);
        $this->getJson('/api/portal/mutasi?id_siswa=SIS-1')->assertOk()->assertJsonPath('data.boleh_ajukan', true)->assertJsonPath('data.bawaan.nama_pemohon', 'Yakob');
        $id = $this->postJson('/api/portal/mutasi', $this->isian())->assertCreated()->assertJsonPath('data.mutasi.0.status', 'DIAJUKAN')->json('data.mutasi.0.id');
        $this->postJson('/api/portal/mutasi', $this->isian())->assertStatus(422)->assertJsonValidationErrors('id_siswa');
        $this->postJson('/api/portal/mutasi', $this->isian(['id_siswa' => 'SIS-4']))->assertForbidden();
        $this->post("/api/portal/mutasi/{$id}/berkas", ['jenis' => 'PERMOHONAN', 'berkas' => $this->pdf('permohonan.pdf')], ['Accept' => 'application/json'])->assertCreated();
        $this->post("/api/portal/mutasi/{$id}/berkas", ['jenis' => 'SK_DAPODIK', 'berkas' => $this->pdf()], ['Accept' => 'application/json'])->assertJsonValidationErrors('jenis');
        $this->getJson("/api/portal/mutasi/{$id}/cetak")->assertOk()->assertJsonPath('data.siswa.nama', 'Ani')->assertJsonPath('data.tujuan.sekolah', 'SD Negeri 2 Wanggar');
        $this->getJson("/api/portal/mutasi/{$id}/surat")->assertNotFound();

        // Guru biasa tidak bisa membuka menu mutasi; operator yang ditunjuk bisa
        Sanctum::actingAs($s->guruB);
        $this->getJson('/api/administrasi/mutasi')->assertForbidden();
        $this->assertContains('mutasi-periksa', $jenis($op));
        Sanctum::actingAs($op);
        $this->getJson("/api/administrasi/mutasi/{$id}")->assertOk()->assertJsonPath('data.kelengkapan.0.sah', false)->assertJsonPath('data.kelengkapan.1.ada', false);
        // Berkas wajib kurang (kesediaan sekolah tujuan ATAU pernyataan orang tua) → tidak bisa diverifikasi
        $this->postJson("/api/administrasi/mutasi/{$id}/verifikasi")->assertStatus(422)->assertJsonValidationErrors('berkas');
        $this->postJson("/api/administrasi/mutasi/{$id}/perbaikan", ['catatan' => 'Lampirkan surat pernyataan bermaterai Rp10.000.'])->assertOk()->assertJsonPath('data.status', 'PERLU_PERBAIKAN');

        // Orang tua melihat Perlu Tindakan, melengkapi, mengirim ulang
        $this->assertContains('portal-mutasi', $jenis($ortu));
        Sanctum::actingAs($ortu);
        $this->post("/api/portal/mutasi/{$id}/berkas", ['jenis' => 'PERNYATAAN', 'berkas' => $this->pdf('pernyataan.pdf')], ['Accept' => 'application/json'])->assertCreated();
        $this->postJson("/api/portal/mutasi/{$id}/kirim-ulang")->assertOk()->assertJsonPath('data.mutasi.0.status', 'DIAJUKAN');

        // Operator menolak pernyataan (tidak bermaterai), lalu menerima surat kesediaan sekolah tujuan langsung → verifikasi
        Sanctum::actingAs($op);
        $berkas = collect($this->getJson("/api/administrasi/mutasi/{$id}")->json('data.berkas'));
        $this->postJson('/api/administrasi/mutasi/berkas/' . $berkas->firstWhere('jenis', 'PERNYATAAN')['id'] . '/periksa', ['status' => 'DITOLAK'])->assertJsonValidationErrors('catatan');
        $this->postJson('/api/administrasi/mutasi/berkas/' . $berkas->firstWhere('jenis', 'PERNYATAAN')['id'] . '/periksa', ['status' => 'DITOLAK', 'catatan' => 'Tanpa materai'])->assertOk();
        $this->postJson("/api/administrasi/mutasi/{$id}/verifikasi")->assertStatus(422);
        $this->post("/api/administrasi/mutasi/{$id}/berkas", ['jenis' => 'KESEDIAAN_TUJUAN', 'berkas' => $this->pdf('kesediaan.pdf')], ['Accept' => 'application/json'])->assertCreated();
        $this->postJson("/api/administrasi/mutasi/{$id}/verifikasi")->assertOk()->assertJsonPath('data.status', 'DIVERIFIKASI')->assertJsonPath('data.surat.status', 'DIAJUKAN');
        $this->postJson("/api/administrasi/mutasi/{$id}/setujui")->assertForbidden();
        $surat = SuratKeluar::findOrFail(MutasiSiswa::findOrFail($id)->id_surat);
        $this->assertSame('KETERANGAN', $surat->bentuk);
        $this->assertStringContainsString('SD Negeri 2 Wanggar', $surat->isi);
        $this->assertStringContainsString('Kabupaten/Kota Nabire', $surat->isi);
        $this->assertStringContainsString('Surat keterangan bersedia menerima', $surat->isi);
        $this->assertStringNotContainsString('Surat Pernyataan Orang Tua', $surat->isi); // pernyataan ditolak → bukan dasar surat

        // Surat mutasi tidak bisa diterbitkan/diubah dari Surat & Arsip; kepala sekolah menyetujui dari menu Mutasi
        Sanctum::actingAs($s->kepsek);
        $this->postJson("/api/administrasi/surat/keluar/{$surat->id}/terbitkan")->assertStatus(422);
        $this->assertContains('mutasi-setujui', $jenis($s->kepsek));
        $this->postJson("/api/administrasi/mutasi/{$id}/setujui")->assertOk()->assertJsonPath('data.status', 'DISETUJUI')
            ->assertJsonPath('data.surat.status', 'TERBIT')->assertJsonPath('data.surat.ditandatangani', true);
        $nomor = $surat->fresh()->nomor;
        $this->assertNotNull($nomor);
        $this->assertStringContainsString('421.2', $nomor);

        // Orang tua mencetak surat persetujuan
        Sanctum::actingAs($ortu);
        $this->getJson("/api/portal/mutasi/{$id}/surat")->assertOk()->assertJsonPath('data.nomor', $nomor);
        $this->postJson("/api/portal/mutasi/{$id}/batal", ['alasan' => 'Tidak jadi'])->assertStatus(422);

        // Dapodik: SK wajib sebelum selesai; siswa lalu berstatus mutasi dan lepas dari rombel
        Sanctum::actingAs($op);
        $this->assertContains('mutasi-dapodik', $jenis($op));
        $this->postJson("/api/administrasi/mutasi/{$id}/selesaikan", ['tanggal_keluar' => '2030-03-05', 'dapodik_keluar' => true])->assertStatus(422)->assertJsonValidationErrors('berkas');
        $this->post("/api/administrasi/mutasi/{$id}/berkas", ['jenis' => 'SK_DAPODIK', 'berkas' => $this->pdf('sk.pdf')], ['Accept' => 'application/json'])->assertCreated();
        $this->postJson("/api/administrasi/mutasi/{$id}/selesaikan", ['tanggal_keluar' => '2030-03-05'])->assertJsonValidationErrors('dapodik_keluar');
        $this->postJson("/api/administrasi/mutasi/{$id}/selesaikan", ['tanggal_keluar' => '2030-03-05', 'dapodik_keluar' => true, 'nomor_sk_dapodik' => 'SKM-001'])
            ->assertOk()->assertJsonPath('data.status', 'SELESAI');
        $ani = Student::findOrFail('SIS-1');
        $this->assertSame('mutasi', $ani->status_siswa);
        $this->assertNull($ani->id_kelas);
        $this->assertStringContainsString('SD Negeri 2 Wanggar', $ani->keterangan_status);

        // Portal tetap terbuka 30 hari tetapi hanya dibaca; setelah itu tertutup
        Sanctum::actingAs($ortu);
        $this->getJson('/api/portal/mutasi?id_siswa=SIS-1')->assertOk()->assertJsonPath('data.aktif', false)->assertJsonPath('data.batas_portal', '2030-04-04');
        $this->postJson('/api/portal/uks/profil', ['id_siswa' => 'SIS-1', 'alergi' => 'Udang'])->assertForbidden();
        Carbon::setTestNow(Carbon::parse('2030-04-10 09:00', config('app.zona_sekolah')));
        $this->app['auth']->forgetGuards();
        Sanctum::actingAs(User::findOrFail($ortu->id));
        $this->getJson('/api/portal/mutasi?id_siswa=SIS-1')->assertForbidden();
    }

    public function test_staf_mengajukan_atas_nama_orang_tua_lalu_batal_dan_hapus(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        Sanctum::actingAs($s->admin);
        $this->getJson('/api/administrasi/mutasi/siswa?q=Bu')->assertOk()->assertJsonPath('data.0.nama_siswa', 'Budi');
        $id = $this->postJson('/api/administrasi/mutasi', $this->isian(['id_siswa' => 'SIS-2', 'antar_kabupaten' => true, 'kabupaten_tujuan' => 'Jayapura']))
            ->assertCreated()->json('data.id');
        $this->assertSame('STAF', MutasiSiswa::findOrFail($id)->sumber);
        $this->deleteJson("/api/administrasi/mutasi/{$id}")->assertStatus(422); // masih berjalan
        // Rekomendasi dinas wajib untuk antar kabupaten bila diatur
        $this->putJson('/api/administrasi/mutasi/pengaturan', ['kode_klasifikasi' => '400.3', 'rekomendasi_keluar_antar_kab' => true, 'rekomendasi_masuk_antar_kab' => true])->assertOk();
        $this->getJson("/api/administrasi/mutasi/{$id}")->assertOk()->assertJsonCount(3, 'data.kelengkapan');
        $this->postJson("/api/administrasi/mutasi/{$id}/batal", ['alasan' => 'Salah input'])->assertOk()->assertJsonPath('data.status', 'DIBATALKAN');
        $this->deleteJson("/api/administrasi/mutasi/{$id}")->assertOk();
        $this->assertDatabaseMissing('mutasi_siswa', ['id' => $id]);
        // Siswa yang tidak aktif tidak bisa diajukan
        Student::where('id_siswa', 'SIS-3')->update(['status_siswa' => 'lulus']);
        $this->postJson('/api/administrasi/mutasi', $this->isian(['id_siswa' => 'SIS-3']))->assertStatus(422);
    }
}
