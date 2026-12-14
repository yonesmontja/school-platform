<?php

namespace Tests\Feature;

use App\Models\AdmPengaturan;
use App\Models\OperatorSekolah;
use App\Models\SpmbGelombang;
use App\Models\SpmbPendaftar;
use App\Models\Student;
use App\Models\SuratKeluar;
use App\Models\User;
use App\Services\NotifikasiService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Mutasi siswa Tahap B (mutasi masuk): SPMB jalur Pindahan → verifikasi → surat persetujuan kepala sekolah → Tarik Data Dapodik → siswa. */
class MutasiMasukTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private User $op;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->buatSekolah();
        $this->op = User::create(['name' => 'Operator TU', 'username' => 'op_' . uniqid(), 'password' => 'rahasia123', 'role' => 'operator', 'aktif' => true]);
        OperatorSekolah::create(['id_user' => $this->op->id, 'submodul' => ['SPMB'], 'ditunjuk_oleh' => $this->sekolah->kepsek->id]);
    }

    private function pdf(string $nama = 'berkas.pdf'): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($nama, "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
    }

    private function gelombang(): SpmbGelombang
    {
        return SpmbGelombang::create(['nama' => 'Pindahan 2026/2027', 'jalur' => 'PINDAHAN', 'tahun_ajaran' => '2026/2027',
            'tgl_buka' => now()->subMonth()->toDateString(), 'tgl_tutup' => now()->addMonths(6)->toDateString(), 'berkas_wajib' => ['RAPOR']]);
    }

    private function isian(SpmbGelombang $g, array $x = []): array
    {
        return $x + ['id_gelombang' => $g->id, 'nama_siswa' => 'Melkias Wonda', 'jenis_kelamin' => 'L', 'tempat_lahir' => 'Wamena', 'tgl_lahir' => '2017-05-06',
            'alamat' => 'Jl. Pepera 3, Nabire', 'nama_ayah' => 'Yonas Wonda', 'no_wa' => '081299990000', 'nisn' => '3171234567',
            'sekolah_asal' => 'SD Inpres Wamena 1', 'kelas_asal' => 'Kelas 4', 'kecamatan_asal' => 'Wamena', 'kabupaten_asal' => 'Jayawijaya',
            'provinsi_asal' => 'Papua Pegunungan', 'antar_kabupaten' => true, 'alasan_pindah' => 'Orang tua pindah tugas ke Nabire'];
    }

    public function test_alur_mutasi_masuk_sampai_menjadi_siswa(): void
    {
        $s = $this->sekolah;
        $jenis = fn(User $u) => collect((new NotifikasiService($u))->semua())->pluck('jenis')->all();
        $g = $this->gelombang();

        // Jalur pindahan: NISN dan data sekolah asal wajib
        $this->postJson('/api/spmb/daftar', $this->isian($g, ['nisn' => null, 'kelas_asal' => null]))->assertStatus(422)->assertJsonValidationErrors(['nisn', 'kelas_asal']);
        $d = $this->postJson('/api/spmb/daftar', $this->isian($g))->assertCreated()->json('data');
        $a = ['nomor_daftar' => $d['nomor_daftar'], 'kode_akses' => $d['kode_akses']];
        $st = $this->postJson('/api/spmb/status', $a)->assertOk()->assertJsonPath('data.pindahan', true)->assertJsonPath('data.gelombang.jalur', 'PINDAHAN')->json('data');
        // Berkas wajib: rapor (gelombang) + permohonan + surat pindah + rekomendasi dinas (antar kabupaten, bawaan wajib)
        $this->assertEqualsCanonicalizing(['RAPOR', 'PERMOHONAN_PINDAH', 'SURAT_PINDAH', 'REKOMENDASI'], collect($st['berkas'])->where('wajib', true)->pluck('jenis')->all());
        foreach (['RAPOR', 'PERMOHONAN_PINDAH', 'SURAT_PINDAH'] as $j) {
            $this->post('/api/spmb/berkas', $a + ['jenis' => $j, 'berkas' => $this->pdf()], ['Accept' => 'application/json'])->assertCreated();
        }
        $id = SpmbPendaftar::where('nomor_daftar', $d['nomor_daftar'])->value('id');

        // Operator: rekomendasi belum ada → belum bisa diverifikasi; pengaturan membuat rekomendasi tidak wajib
        Sanctum::actingAs($this->op);
        $berkas = fn() => collect($this->getJson("/api/administrasi/spmb/pendaftar/{$id}")->assertOk()->json('data.berkas'))->map(fn($b) => ['id' => $b['id'], 'status' => 'SAH'])->all();
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/verifikasi", ['keputusan' => 'TERVERIFIKASI', 'berkas' => $berkas()])->assertStatus(422)->assertJsonValidationErrors('keputusan');
        AdmPengaturan::simpan('mutasi', ['rekomendasi_masuk_antar_kab' => false]);
        // Nomor & tanggal surat pindah wajib sebelum verifikasi (dasar surat persetujuan)
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/verifikasi", ['keputusan' => 'TERVERIFIKASI', 'berkas' => $berkas()])->assertStatus(422)
            ->assertJsonFragment(['Lengkapi dulu nomor dan tanggal surat keterangan pindah dari sekolah asal (menu ⋮ → Rapikan data).']);
        $this->putJson("/api/administrasi/spmb/pendaftar/{$id}", ['nomor_surat_pindah' => '421.2/045/SD-W1/2026', 'tgl_surat_pindah' => now()->subDays(2)->toDateString()])->assertOk();
        // Pendaftar pindahan tidak memakai hasil seleksi/pengumuman
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/hasil", ['hasil' => 'DITERIMA'])->assertStatus(422);
        $this->postJson("/api/administrasi/spmb/gelombang/{$g->id}/umumkan", ['umumkan' => true])->assertStatus(422);
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/verifikasi", ['keputusan' => 'TERVERIFIKASI', 'berkas' => $berkas()])->assertOk();
        $p = SpmbPendaftar::findOrFail($id);
        $this->assertSame('TERVERIFIKASI', $p->status);
        $surat = SuratKeluar::findOrFail($p->id_surat);
        $this->assertSame(['DIAJUKAN', 'KETERANGAN'], [$surat->status, $surat->bentuk]);
        $this->assertStringContainsString('421.2/045/SD-W1/2026', $surat->isi);
        $this->assertStringContainsString('Telah diterima untuk melanjutkan pendidikan', $surat->isi);
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/setujui")->assertForbidden();

        // Surat tidak bisa diterbitkan dari Surat & Arsip; kepala sekolah menyetujui dari SPMB
        Sanctum::actingAs($s->kepsek);
        $this->postJson("/api/administrasi/surat/keluar/{$surat->id}/terbitkan")->assertStatus(422);
        $this->assertContains('mutasi-masuk-setujui', $jenis($s->kepsek));
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/setujui")->assertOk();
        $surat->refresh();
        $this->assertSame('TERBIT', $surat->status);
        $this->assertNotNull($surat->ditandatangani_at);
        $this->assertStringContainsString('421.2', $surat->nomor);
        $this->getJson("/api/administrasi/spmb/pendaftar/{$id}/surat")->assertOk()->assertJsonPath('data.nomor', $surat->nomor);
        // Menu Mutasi Siswa → tab Mutasi masuk menampilkan ringkasannya
        $this->getJson('/api/administrasi/mutasi/masuk')->assertOk()->assertJsonPath('data.daftar.0.nomor_surat', $surat->nomor)
            ->assertJsonPath('data.daftar.0.nama_status', 'Diterima, menunggu Dapodik')->assertJsonPath('data.ada_gelombang', true);

        // Pendaftar langsung melihat hasil (tanpa pengumuman) dan nomor surat + kode verifikasi; tidak ada daftar ulang
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/spmb/status', $a)->assertOk()->assertJsonPath('data.status', 'DITERIMA')->assertJsonPath('data.surat.nomor', $surat->nomor)
            ->assertJsonPath('data.surat.kode_verifikasi', $surat->kode_verifikasi)->assertJsonPath('data.boleh_daftar_ulang', false);
        $this->postJson('/api/spmb/daftar-ulang', $a)->assertStatus(422);

        // Tarik Data Dapodik: kelas, tanggal masuk, dan konfirmasi wajib → siswa aktif di kelas
        Sanctum::actingAs($this->op);
        $this->assertContains('mutasi-masuk-dapodik', $jenis($this->op));
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/selesaikan", ['id_kelas' => 'KLS-A'])->assertStatus(422)->assertJsonValidationErrors(['dapodik_tarik', 'tanggal_masuk']);
        $idSiswa = $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/selesaikan", ['id_kelas' => 'KLS-A', 'dapodik_tarik' => true, 'tanggal_masuk' => now()->toDateString()])
            ->assertOk()->json('data.id_siswa');
        $siswa = Student::findOrFail($idSiswa);
        $this->assertSame(['KLS-A', '3171234567'], [$siswa->id_kelas, $siswa->nisn]);
        $this->assertStringContainsString('Pindahan dari SD Inpres Wamena 1', $siswa->keterangan_status);
        $this->assertTrue(SpmbPendaftar::findOrFail($id)->dapodik_tarik);
    }

    public function test_kepala_sekolah_menolak_pindahan_dan_surat_terbit_ikut_batal(): void
    {
        AdmPengaturan::simpan('mutasi', ['rekomendasi_masuk_antar_kab' => false]);
        $g = $this->gelombang();
        $d = $this->postJson('/api/spmb/daftar', $this->isian($g, ['antar_kabupaten' => false, 'nomor_surat_pindah' => 'SP-01', 'tgl_surat_pindah' => now()->subDay()->toDateString()]))->assertCreated()->json('data');
        $a = ['nomor_daftar' => $d['nomor_daftar'], 'kode_akses' => $d['kode_akses']];
        // Berkas khusus pindahan tidak ditawarkan di gelombang murid baru
        foreach (['RAPOR', 'PERMOHONAN_PINDAH', 'SURAT_PINDAH'] as $j) {
            $this->post('/api/spmb/berkas', $a + ['jenis' => $j, 'berkas' => $this->pdf()], ['Accept' => 'application/json'])->assertCreated();
        }
        $id = SpmbPendaftar::where('nomor_daftar', $d['nomor_daftar'])->value('id');
        Sanctum::actingAs($this->op);
        $berkas = collect($this->getJson("/api/administrasi/spmb/pendaftar/{$id}")->json('data.berkas'))->map(fn($b) => ['id' => $b['id'], 'status' => 'SAH'])->all();
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/verifikasi", ['keputusan' => 'TERVERIFIKASI', 'berkas' => $berkas])->assertOk();
        // Minta perbaikan setelah verifikasi → draf surat dilepas
        $idSurat = SpmbPendaftar::findOrFail($id)->id_surat;
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/verifikasi", ['keputusan' => 'PERLU_PERBAIKAN', 'catatan' => 'Rapor kurang jelas', 'berkas' => $berkas])->assertOk();
        $this->assertNull(SuratKeluar::find($idSurat));
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/verifikasi", ['keputusan' => 'TERVERIFIKASI', 'berkas' => $berkas])->assertOk();

        Sanctum::actingAs($this->sekolah->kepsek);
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/setujui")->assertOk();
        $surat = SpmbPendaftar::findOrFail($id)->surat;
        $this->postJson("/api/administrasi/spmb/pendaftar/{$id}/tolak-pindahan", ['alasan' => 'Rombel kelas 4 sudah penuh'])->assertOk();
        $this->assertSame('BATAL', $surat->fresh()->status);
        $this->assertSame('TIDAK_DITERIMA', SpmbPendaftar::findOrFail($id)->status);
        // Murid baru tidak bisa mengunggah berkas khusus pindahan
        $reg = SpmbGelombang::create(['nama' => 'Gelombang 1', 'tahun_ajaran' => '2027/2028', 'tgl_buka' => now()->subDay()->toDateString(), 'tgl_tutup' => now()->addWeek()->toDateString(), 'berkas_wajib' => []]);
        $this->app['auth']->forgetGuards();
        $d2 = $this->postJson('/api/spmb/daftar', $this->isian($reg, ['nisn' => null, 'nama_siswa' => 'Anak Baru']))->assertCreated()->json('data');
        $this->post('/api/spmb/berkas', ['nomor_daftar' => $d2['nomor_daftar'], 'kode_akses' => $d2['kode_akses'], 'jenis' => 'SURAT_PINDAH', 'berkas' => $this->pdf()], ['Accept' => 'application/json'])
            ->assertJsonValidationErrors('jenis');
        $this->assertNull(SpmbPendaftar::where('nomor_daftar', $d2['nomor_daftar'])->value('kelas_asal')); // isian pindahan dibuang di jalur murid baru
    }
}
