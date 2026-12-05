<?php

namespace Tests\Feature;

use App\Models\Ekskul;
use App\Models\EkskulAnggota;
use App\Models\OperatorSekolah;
use App\Models\Student;
use App\Models\Teacher;
use App\Models\User;
use App\Services\PengumumanService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Pengumuman Tahap A: hak membuat & sasaran, penerima, terjadwal/arsip, tanda dibaca & rekap, versi, lampiran, notifikasi. */
class PengumumanTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private function akun(string $role, array $extra = []): User
    {
        return User::create($extra + ['name' => ucfirst($role) . ' ' . uniqid(), 'username' => $role . '_' . uniqid(), 'password' => 'rahasia123', 'role' => $role, 'aktif' => true]);
    }

    private function sebagai(User $u): void
    {
        PengumumanService::lupakanCache();
        Sanctum::actingAs(User::find($u->id));
    }

    private function png(): UploadedFile
    {
        $potongan = fn(string $j, string $isi) => pack('N', strlen($isi)) . $j . $isi . pack('N', crc32($j . $isi));
        $png = "\x89PNG\r\n\x1a\n" . $potongan('IHDR', pack('NNCCCCC', 20, 20, 8, 2, 0, 0, 0)) . $potongan('IDAT', gzcompress(str_repeat("\0" . str_repeat("\x40\x80\xc0", 20), 20))) . $potongan('IEND', '');
        return UploadedFile::fake()->createWithContent('edaran.png', $png);
    }

    public function test_hak_membuat_sasaran_penerima_dan_tanda_dibaca(): void
    {
        Storage::fake('local');
        Carbon::setTestNow(Carbon::parse('2030-03-04 01:00', 'UTC')); // Senin 4 Mar 2030 10.00 WIT
        $this->buatSekolah();
        $s = $this->sekolah;
        Teacher::create(['id_guru' => 'GR-C', 'nama_guru' => 'Guru C']);
        $guruC = $this->akun('guru', ['id_guru' => 'GR-C']); // guru mapel tanpa kelas binaan / ekskul
        $siswa4 = $this->akun('siswa', ['id_siswa' => 'SIS-4']);
        $wakakur = $this->akun('wakakur');
        $kelas = ['judul' => 'Kerja bakti kelas', 'isi' => '<p>Bawa sapu.</p><script>alert(1)</script>', 'kategori' => 'KEGIATAN', 'sasaran' => 'KELAS', 'target' => ['KLS-A']];

        // Guru mapel tanpa kelas binaan/ekskul tidak boleh membuat
        $this->sebagai($guruC);
        $this->getJson('/api/pengumuman')->assertOk()->assertJsonPath('boleh_buat', false)->assertJsonPath('pilihan', null);
        $this->postJson('/api/pengumuman', $kelas)->assertForbidden();
        // Peninjau hanya membaca
        $this->sebagai($wakakur);
        $this->postJson('/api/pengumuman', $kelas)->assertForbidden();

        // Wali kelas 4A: hanya kelas binaannya
        $this->sebagai($s->guruA);
        $this->getJson('/api/pengumuman')->assertJsonPath('boleh_buat', true)->assertJsonPath('pilihan.sasaran', ['KELAS'])->assertJsonPath('pilihan.kelas.0.id_kelas', 'KLS-A');
        $this->postJson('/api/pengumuman', ['target' => ['KLS-B']] + $kelas)->assertStatus(422);
        $this->postJson('/api/pengumuman', ['sasaran' => 'SEMUA'] + $kelas)->assertForbidden();
        $p = $this->postJson('/api/pengumuman', $kelas)->assertCreated()->assertJsonPath('data.status', 'AKTIF')
            ->assertJsonPath('data.peran_pembuat', 'WALI_KELAS')->assertJsonPath('data.sasaran_teks', 'Kelas 4A')->json('data');
        $this->assertStringNotContainsString('script', $p['isi']);

        // Siswa 4A menerima; siswa 4B dan guru B tidak
        $this->sebagai($s->siswa);
        $this->getJson('/api/pengumuman')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('belum', 1)->assertJsonPath('data.0.dibaca_pada', null);
        $this->getJson('/api/pengumuman/belum')->assertJsonPath('jumlah', 1)->assertJsonCount(0, 'darurat');
        $this->sebagai($siswa4);
        $this->getJson('/api/pengumuman')->assertJsonCount(0, 'data');
        $this->getJson("/api/pengumuman/{$p['id']}")->assertNotFound();
        $this->sebagai($s->guruB);
        $this->getJson('/api/pengumuman')->assertJsonCount(0, 'data');

        // Membuka = dibaca
        $this->sebagai($s->siswa);
        $this->getJson("/api/pengumuman/{$p['id']}")->assertOk()->assertJsonPath('data.versi', []);
        $this->getJson('/api/pengumuman')->assertJsonPath('belum', 0);
        $this->assertNotNull($this->getJson('/api/pengumuman')->json('data.0.dibaca_pada'));
        $this->getJson("/api/pengumuman/{$p['id']}/rekap")->assertForbidden();

        // Rekap pembuat: 3 siswa 4A, 1 sudah membaca; pembuat (wali) tidak dihitung sebagai staf penerima
        $this->sebagai($s->guruA);
        $this->getJson("/api/pengumuman/{$p['id']}/rekap")->assertOk()->assertJsonPath('data.ringkas.siswa', 3)->assertJsonPath('data.ringkas.siswa_dibaca', 1)
            ->assertJsonPath('data.ringkas.staf', 0)->assertJsonPath('data.ringkas.siswa_tanpa_akun', 2)->assertJsonPath('data.siswa.0.nama_siswa', 'Ani');

        // Ubah setelah tayang: ditandai diperbarui + versi 2; guru lain tidak boleh mengubah
        $this->putJson("/api/pengumuman/{$p['id']}", ['judul' => 'Kerja bakti kelas (diundur)', 'isi' => '<p>Bawa sapu dan kain lap.</p>'] + $kelas)->assertOk()
            ->assertJsonPath('data.judul', 'Kerja bakti kelas (diundur)');
        $this->assertNotNull(\App\Models\Pengumuman::find($p['id'])->diperbarui_pada);
        $this->getJson("/api/pengumuman/{$p['id']}")->assertJsonCount(2, 'data.versi');
        $this->sebagai($s->guruB);
        $this->putJson("/api/pengumuman/{$p['id']}", $kelas)->assertForbidden();
        $this->deleteJson("/api/pengumuman/{$p['id']}")->assertForbidden();

        // Lampiran privat
        $this->sebagai($s->guruA);
        $lamp = $this->post("/api/pengumuman/{$p['id']}/lampiran", ['berkas' => $this->png()], ['Accept' => 'application/json'])->assertOk()->json('data.lampiran');
        $this->get($lamp[0]['url'])->assertOk();
        $this->get(preg_replace('/signature=\w+/', 'signature=palsu', $lamp[0]['url']))->assertForbidden();

        // Peninjau melihat semua di daftar kelola dan rekapnya
        $this->sebagai($wakakur);
        $this->getJson('/api/pengumuman?kelola=1')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.jumlah_dibaca', 1);
        $this->getJson("/api/pengumuman/{$p['id']}/rekap")->assertOk();
    }

    public function test_sekolah_darurat_terjadwal_arsip_ekskul_dan_operator(): void
    {
        Carbon::setTestNow(Carbon::parse('2030-03-04 01:00', 'UTC'));
        $this->buatSekolah();
        $s = $this->sekolah;
        $siswa4 = $this->akun('siswa', ['id_siswa' => 'SIS-4']);

        // Admin: Darurat untuk semua → lonceng merah & pita untuk guru B dan siswa
        $this->sebagai($s->admin);
        $d = $this->postJson('/api/pengumuman', ['judul' => 'Sekolah libur banjir', 'isi' => '<p>Tetap di rumah.</p>', 'kategori' => 'DARURAT', 'sasaran' => 'SEMUA'])
            ->assertCreated()->json('data');
        // Terjadwal besok 07.00 WIT dan tingkat 4
        $j = $this->postJson('/api/pengumuman', ['judul' => 'Rapat orang tua', 'kategori' => 'UMUM', 'sasaran' => 'TINGKAT', 'target' => [4], 'tayang_mulai' => '2030-03-05 07:00'])
            ->assertCreated()->assertJsonPath('data.status', 'TERJADWAL')->json('data');
        $this->postJson('/api/pengumuman', ['judul' => 'x', 'kategori' => 'UMUM', 'sasaran' => 'SEMUA', 'tayang_mulai' => '2030-03-05 07:00', 'kedaluwarsa' => '2030-03-05 06:00'])->assertStatus(422);

        $this->sebagai($s->guruB);
        $this->getJson('/api/pengumuman/belum')->assertJsonPath('jumlah', 1)->assertJsonPath('darurat.0.id', $d['id']);
        $notif = collect($this->getJson('/api/notifikasi')->assertOk()->json('data'));
        $this->assertTrue($notif->contains(fn($n) => $n['jenis'] === 'pengumuman-darurat' && $n['tingkat'] === 'danger'));
        $this->getJson('/api/hari-ini')->assertOk()->assertJsonPath('pengumuman.0.id', $d['id']);

        $this->sebagai($s->siswa);
        $this->getJson('/api/pengumuman')->assertJsonCount(1, 'data');
        $this->getJson("/api/pengumuman/{$j['id']}")->assertNotFound();
        $notif = collect($this->getJson('/api/notifikasi')->json('data'));
        $this->assertTrue($notif->contains(fn($n) => $n['jenis'] === 'pengumuman-darurat' && str_contains($n['tautan'], 'tab=pengumuman')));

        // Besok terjadwal tayang untuk tingkat 4 (siswa 4A & 4B), tidak untuk guru
        Carbon::setTestNow(Carbon::parse('2030-03-05 00:00', 'UTC'));
        $this->getJson('/api/pengumuman')->assertJsonCount(2, 'data');
        $this->sebagai($s->guruB);
        $this->getJson('/api/pengumuman')->assertJsonCount(1, 'data');

        // Sematkan lalu arsipkan
        $this->sebagai($s->admin);
        $this->putJson("/api/pengumuman/{$j['id']}/sematkan", ['disematkan' => true])->assertOk()->assertJsonPath('data.disematkan', true);
        $this->sebagai($siswa4);
        $this->getJson('/api/pengumuman')->assertJsonPath('data.0.id', $j['id']);
        $this->sebagai($s->admin);
        $this->putJson("/api/pengumuman/{$d['id']}/arsip", ['arsip' => true])->assertOk()->assertJsonPath('data.status', 'ARSIP');
        $this->sebagai($siswa4);
        $this->getJson('/api/pengumuman')->assertJsonCount(1, 'data');
        $this->getJson('/api/pengumuman?arsip=1')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $d['id']);

        // Pembina ekskul (guru B) ke anggotanya
        $e = Ekskul::create(['nama' => 'Pramuka', 'jenis' => 'PILIHAN', 'id_guru' => 'GR-B', 'aktif' => true]);
        EkskulAnggota::create(['id_ekskul' => $e->id, 'id_periode' => 'PER-T', 'id_siswa' => 'SIS-4']);
        $this->sebagai($s->guruB);
        $this->getJson('/api/pengumuman')->assertJsonPath('pilihan.sasaran', ['KELAS', 'EKSKUL']);
        $k = $this->postJson('/api/pengumuman', ['judul' => 'Latihan Sabtu', 'kategori' => 'KEGIATAN', 'sasaran' => 'EKSKUL', 'target' => [$e->id]])
            ->assertCreated()->assertJsonPath('data.peran_pembuat', 'PEMBINA')->assertJsonPath('data.sasaran_teks', 'Anggota ekskul Pramuka')->json('data');
        $this->sebagai($siswa4);
        $this->assertContains($k['id'], array_column($this->getJson('/api/pengumuman')->json('data'), 'id'));
        $this->getJson("/api/pengumuman/{$k['id']}")->assertOk();
        $this->sebagai($s->siswa);
        $this->assertNotContains($k['id'], array_column($this->getJson('/api/pengumuman')->json('data'), 'id'));
        $this->sebagai($s->admin);
        $this->getJson("/api/pengumuman/{$k['id']}/rekap")->assertJsonPath('data.ringkas.siswa', 1)->assertJsonPath('data.ringkas.siswa_dibaca', 1);

        // Operator dengan submodul PENGUMUMAN boleh membuat pengumuman sekolah
        $op = $this->akun('operator');
        $this->sebagai($op);
        $this->postJson('/api/pengumuman', ['judul' => 'Tagihan SPP', 'kategori' => 'KEUANGAN', 'sasaran' => 'PORTAL'])->assertForbidden();
        OperatorSekolah::create(['id_user' => $op->id, 'submodul' => ['PENGUMUMAN'], 'ditunjuk_oleh' => $s->kepsek->id]);
        $this->sebagai($op);
        $this->postJson('/api/pengumuman', ['judul' => 'Tagihan SPP', 'kategori' => 'KEUANGAN', 'sasaran' => 'PORTAL'])->assertCreated()->assertJsonPath('data.peran_pembuat', 'SEKOLAH');
    }
}
