<?php

namespace Tests\Feature;

use App\Models\KaldikAgenda;
use App\Models\Pengumuman;
use App\Models\User;
use App\Services\PengumumanService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Pengumuman Tahap B2 — beranda publik (tanpa login, hanya yang sudah tayang dan belum lewat) dan
 * asal pengumuman dari agenda Kaldik. Hak: hanya kepala sekolah/admin yang menampilkan di beranda.
 */
class PengumumanPublikTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private function sebagai(User $u): void
    {
        PengumumanService::lupakanCache();
        Sanctum::actingAs(User::find($u->id));
    }

    private function tanpaLogin(): void
    {
        $this->app['auth']->forgetGuards();
        PengumumanService::lupakanCache();
    }

    public function test_beranda_publik_hak_sasaran_dan_daftar_tayang(): void
    {
        Carbon::setTestNow(Carbon::parse('2030-03-04 01:00', 'UTC')); // Senin 4 Mar 2030 10.00 WIT
        $this->buatSekolah();
        $s = $this->sekolah;

        // Guru (wali kelas) tidak boleh menampilkan pengumuman di beranda publik
        $this->sebagai($s->guruA);
        $this->postJson('/api/pengumuman', ['judul' => 'Kerja bakti', 'isi' => '<p>x</p>', 'kategori' => 'UMUM',
            'sasaran' => 'KELAS', 'target' => ['KLS-A'], 'publik' => true])->assertStatus(403);

        // Kepala sekolah: hanya sasaran Semua warga sekolah yang boleh tampil di beranda
        $this->sebagai($s->kepsek);
        $this->postJson('/api/pengumuman', ['judul' => 'Kerja bakti', 'isi' => '<p>x</p>', 'kategori' => 'UMUM',
            'sasaran' => 'KELAS', 'target' => ['KLS-A'], 'publik' => true])->assertStatus(422)->assertJsonValidationErrors('publik');
        $tampil = $this->postJson('/api/pengumuman', ['judul' => 'Libur sekolah', 'isi' => '<p>Libur <b>Jumat</b> depan.</p>',
            'kategori' => 'LIBUR', 'sasaran' => 'SEMUA', 'publik' => true])->assertCreated()->json('data');
        $this->assertTrue((bool) Pengumuman::find($tampil['id'])->publik);
        // Terjadwal dan sudah lewat kedaluwarsa tidak tampil
        $this->postJson('/api/pengumuman', ['judul' => 'Nanti', 'isi' => 'x', 'kategori' => 'UMUM', 'sasaran' => 'SEMUA',
            'publik' => true, 'tayang_mulai' => '2030-03-10 08:00'])->assertCreated();
        $this->postJson('/api/pengumuman', ['judul' => 'Lama', 'isi' => 'x', 'kategori' => 'UMUM', 'sasaran' => 'SEMUA',
            'publik' => true, 'tayang_mulai' => '2030-03-01 08:00', 'kedaluwarsa' => '2030-03-02 08:00'])->assertCreated();

        // Publik (tanpa login): hanya yang tampil; tanpa lampiran, konfirmasi, atau sasaran
        $this->tanpaLogin();
        $this->getJson('/api/pengumuman-publik')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.judul', 'Libur sekolah')
            ->assertJsonPath('data.0.kategori', 'Libur')
            ->assertJsonPath('data.0.ringkas', 'Libur Jumat depan.')
            ->assertJsonMissingPath('data.0.lampiran')
            ->assertJsonMissingPath('data.0.perlu_konfirmasi')
            ->assertJsonMissingPath('data.0.target');

        // Dimatikan dari beranda oleh kepala sekolah: tidak lagi keluar di beranda publik
        $this->sebagai($s->kepsek);
        $this->putJson("/api/pengumuman/{$tampil['id']}", ['judul' => 'Libur sekolah', 'isi' => '<p>Libur.</p>', 'kategori' => 'LIBUR',
            'sasaran' => 'SEMUA', 'publik' => false])->assertOk();
        $this->tanpaLogin();
        $this->getJson('/api/pengumuman-publik')->assertJsonCount(0, 'data');
    }

    public function test_asal_kaldik_disimpan_dan_agenda_harus_ada(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $kaldik = \App\Models\Kaldik::create(['id_kaldik' => 'KAL-T1', 'tahun_ajaran' => '2030/2031', 'hari_sekolah' => 5, 'target_minggu' => 18, 'status' => 'DRAF', 'versi' => 1]);
        $agenda = KaldikAgenda::create(['id_kaldik' => $kaldik->id_kaldik, 'nama' => 'Libur Natal', 'kategori' => 'LIBUR',
            'pengaruh' => 'TIDAK_EFEKTIF', 'mulai' => '2030-12-24', 'selesai' => '2030-12-26', 'sumber' => 'SEKOLAH']);

        $this->sebagai($s->kepsek);
        $this->postJson('/api/pengumuman', ['judul' => 'Libur Natal', 'isi' => '<p>Libur.</p>', 'kategori' => 'LIBUR', 'sasaran' => 'SEMUA',
            'sumber' => ['jenis' => 'KALDIK', 'id_agenda' => 999999]])->assertStatus(422)->assertJsonValidationErrors('sumber.id_agenda');

        $p = $this->postJson('/api/pengumuman', ['judul' => 'Libur Natal', 'isi' => '<p>Libur.</p>', 'kategori' => 'LIBUR', 'sasaran' => 'SEMUA',
            'sumber' => ['jenis' => 'KALDIK', 'id_agenda' => $agenda->id]])->assertCreated()
            ->assertJsonPath('data.sumber.jenis', 'KALDIK')
            ->assertJsonPath('data.sumber.id_agenda', $agenda->id)
            ->assertJsonPath('data.sumber.id_kaldik', 'KAL-T1')
            ->json('data');

        // Pembaruan tanpa kiriman sumber mempertahankan asal yang sudah ada
        $this->putJson("/api/pengumuman/{$p['id']}", ['judul' => 'Libur Natal', 'isi' => '<p>Libur.</p>', 'kategori' => 'LIBUR',
            'sasaran' => 'SEMUA'])->assertOk()->assertJsonPath('data.sumber.id_agenda', $agenda->id);
    }
}
