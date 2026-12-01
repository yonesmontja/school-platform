<?php

namespace Tests\Feature;

use App\Models\LogAktivitas;
use App\Models\MasterPeriode;
use App\Models\PengaturanRapor;
use App\Models\TransNilai;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Pengaturan rapor resmi per semester: ditetapkan kepala sekolah/admin, draf dari semester sebelumnya, perubahan beralasan,
 * terkunci setelah semester dikunci atau lewat akhir bulan terakhir semester; rapor resmi wajib mengikutinya.
 */
class PengaturanRaporTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        Carbon::setTestNow(Carbon::parse('2030-06-10 09:00', config('app.zona_sekolah')));
        MasterPeriode::whereKey('PER-T')->update(['tanggal_mulai' => '2030-01-06', 'tanggal_selesai' => '2030-06-22']);
        Model::unguarded(fn() => TransNilai::create(['id_nilai' => 'N1', 'tanggal' => '2030-02-11', 'id_siswa' => 'SIS-1', 'id_mapel' => 'MPL-A',
            'id_periode' => 'PER-T', 'id_jenis' => 'JNS-T', 'id_materi' => 'MTR-T', 'id_kelas' => 'KLS-A', 'nilai' => 80]));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function sebagai(User $u): static
    {
        Sanctum::actingAs($u);
        return $this;
    }

    private function atur(array $isi = []): \Illuminate\Testing\TestResponse
    {
        return $this->putJson('/api/rapor/pengaturan/PER-T', $isi + ['tanggal_rapor' => '2030-06-20', 'mode_kalkulasi' => '2', 'tampilan_kokurikuler' => 'deskripsi']);
    }

    private function terbit(string $tanggal = '2030-06-20', string $mode = '2'): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/rapor/terbit', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'mode_kalkulasi' => $mode, 'tanggal_rapor' => $tanggal,
            'siswa' => [['id_siswa' => 'SIS-1', 'rata_umum' => 80, 'mapel' => [['nama' => 'Matematika', 'kkm' => 75, 'nilai' => 80]]]]]);
    }

    public function test_ditetapkan_kepsek_atau_admin_dan_diikuti_rapor_resmi(): void
    {
        $s = $this->sekolah;
        // Belum ditetapkan: draf bawaan; wali kelas belum bisa menerbitkan rapor resmi
        $this->sebagai($s->guruA)->getJson('/api/rapor/pengaturan?id_periode=PER-T')->assertOk()
            ->assertJsonPath('data.tersimpan', false)->assertJsonPath('data.tanggal_rapor', null)->assertJsonPath('data.mode_kalkulasi', '2')
            ->assertJsonPath('data.batas_ubah', '2030-06-30')->assertJsonPath('boleh_ubah', false);
        $this->terbit()->assertStatus(422)->assertJsonFragment(['message' => 'Tanggal rapor semester ini belum ditetapkan kepala sekolah atau admin. Rapor resmi bisa diterbitkan setelah pengaturan rapor semester ditetapkan.']);

        // Wali kelas tidak boleh menetapkan; kepala sekolah boleh tanpa alasan untuk penetapan pertama
        $this->atur()->assertForbidden();
        $this->sebagai($s->kepsek)->atur(['tanggal_rapor' => '2030-07-15'])->assertStatus(422); // lewat akhir bulan terakhir semester
        $this->atur(['tanggal_rapor' => '2029-12-20'])->assertStatus(422); // sebelum semester dimulai
        $this->atur()->assertOk()->assertJsonPath('data.tersimpan', true)->assertJsonPath('data.tanggal_rapor', '2030-06-20')->assertJsonPath('data.ditetapkan_oleh', $s->kepsek->name);
        $this->assertSame('TETAPKAN_PENGATURAN_RAPOR', LogAktivitas::latest('id')->value('aksi'));

        // Rapor resmi wajib memakai pengaturan semester
        $this->sebagai($s->guruA)->terbit('2030-06-21')->assertStatus(422);
        $this->terbit('2030-06-20', '1')->assertStatus(422);
        $this->terbit()->assertOk();
        $this->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertJsonPath('ringkas.berubah', 0)->assertJsonPath('pengaturan.tanggal_rapor', '2030-06-20');
        $this->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->assertJsonPath('pengaturan.mode_kalkulasi', '2');

        // Perubahan oleh admin wajib beralasan; rapor terbit jadi berubah dan tidak bisa disahkan sebelum diterbitkan ulang
        $this->sebagai($s->admin)->atur(['tanggal_rapor' => '2030-06-27'])->assertStatus(422);
        $this->atur(['tanggal_rapor' => '2030-06-27', 'alasan' => 'Pembagian rapor dimundurkan rapat dewan guru'])->assertOk()
            ->assertJsonFragment(['message' => 'Pengaturan rapor diubah. 1 rapor yang sudah terbit kini bertanda berubah dan perlu diterbitkan ulang oleh wali kelas.']);
        $log = LogAktivitas::latest('id')->first();
        $this->assertSame('UBAH_PENGATURAN_RAPOR', $log->aksi);
        $this->assertStringContainsString('tanggal 2030-06-20 → 2030-06-27', $log->deskripsi);
        $this->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertJsonPath('ringkas.berubah', 1);
        $this->sebagai($s->kepsek)->postJson('/api/rapor/terbit/sahkan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T'])->assertStatus(422);
        $this->sebagai($s->guruA)->terbit('2030-06-27')->assertOk()->assertJsonPath('hasil.ulang', 1);
        $this->sebagai($s->kepsek)->postJson('/api/rapor/terbit/sahkan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T'])->assertOk()->assertJsonPath('jumlah', 1);

        // Tidak ada perubahan: tidak perlu alasan, tidak tercatat
        $this->atur(['tanggal_rapor' => '2030-06-27'])->assertOk()->assertJsonPath('message', 'Tidak ada perubahan.');
    }

    public function test_tetap_setelah_dikunci_atau_lewat_batas(): void
    {
        $s = $this->sekolah;
        $this->sebagai($s->kepsek)->atur()->assertOk();
        // Lewat akhir bulan terakhir semester (30 Juni 2030): tidak bisa diubah siapa pun
        Carbon::setTestNow(Carbon::parse('2030-07-01 08:00', config('app.zona_sekolah')));
        $this->sebagai($s->admin)->atur(['tanggal_rapor' => '2030-06-25', 'alasan' => 'koreksi tanggal'])->assertStatus(423);
        $this->getJson('/api/rapor/pengaturan?id_periode=PER-T')->assertJsonPath('data.tanggal_rapor', '2030-06-20');
        $this->assertNotNull($this->getJson('/api/rapor/pengaturan?id_periode=PER-T')->json('data.tertutup'));

        // Semester dikunci: tetap, walau masih sebelum batas
        Carbon::setTestNow(Carbon::parse('2030-06-25 08:00', config('app.zona_sekolah')));
        MasterPeriode::whereKey('PER-T')->update(['terkunci' => true]);
        $this->atur(['tanggal_rapor' => '2030-06-25', 'alasan' => 'koreksi tanggal'])->assertStatus(423);
    }

    public function test_arsip_rapor_final_dan_versi_pengganti_di_semester_terkunci(): void
    {
        $s = $this->sekolah;
        $this->sebagai($s->kepsek)->atur()->assertOk();
        $kiriman = fn(?array $arsip = null, array $tambah = []) => $tambah + ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'mode_kalkulasi' => '2', 'tanggal_rapor' => '2030-06-20',
            'siswa' => [['id_siswa' => 'SIS-1', 'rata_umum' => 80, 'mapel' => [['nama' => 'Matematika', 'kkm' => 75, 'nilai' => 80]]] + ($arsip ? ['arsip' => $arsip] : [])]];
        $arsip = ['mapelRows' => [['nama' => 'Matematika', 'kkm' => 75, 'nilai' => 80, 'deskripsi' => [['t' => 'Baik.']]]], 'sek' => ['nama_kepsek' => 'Kepala Lama'], 'meta' => ['tanggal' => '2030-06-20']];

        // Rapor lama tanpa arsip dilengkapi arsipnya tanpa versi baru (kode QR tetap)
        $this->sebagai($s->guruA)->postJson('/api/rapor/terbit', $kiriman())->assertOk();
        $t1 = \App\Models\TransRaporTerbit::berlaku()->where('id_siswa', 'SIS-1')->first();
        $this->postJson('/api/rapor/terbit', $kiriman($arsip))->assertOk()->assertJsonPath('hasil.tetap', 1);
        $t1->refresh();
        $this->assertSame(1, $t1->versi);
        $this->assertSame(80, $t1->arsip['mapelRows'][0]['nilai']);

        // Semester berjalan: data rapor tidak mengirim arsip; sesudah semester dikunci, arsip ikut terkirim
        $this->sebagai($s->kepsek)->postJson('/api/rapor/terbit/sahkan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T'])->assertOk();
        $this->assertArrayNotHasKey('arsip', $this->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->json('terbit.0'));
        MasterPeriode::whereKey('PER-T')->update(['terkunci' => true]);
        $terbit = $this->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->json('terbit.0');
        $this->assertSame('Kepala Lama', $terbit['arsip']['sek']['nama_kepsek']);

        // Semester dikunci: wali kelas tidak bisa menerbitkan; admin hanya versi pengganti beralasan
        $this->sebagai($s->guruA)->postJson('/api/rapor/terbit', $kiriman($arsip))->assertStatus(423);
        $ubah = $arsip; $ubah['mapelRows'][0]['nilai'] = 82;
        $this->sebagai($s->admin)->postJson('/api/rapor/terbit', $kiriman($ubah, ['alasan' => 'singkat']))->assertStatus(422);
        $this->postJson('/api/rapor/terbit', $kiriman($ubah, ['alasan' => 'Koreksi nilai Matematika hasil rapat dewan guru']))->assertOk()->assertJsonPath('hasil.ulang', 1);
        $baru = \App\Models\TransRaporTerbit::berlaku()->where('id_siswa', 'SIS-1')->first();
        $this->assertSame([2, 'Koreksi nilai Matematika hasil rapat dewan guru', 82], [$baru->versi, $baru->alasan_ganti, $baru->arsip['mapelRows'][0]['nilai']]);
        $this->assertSame('DIGANTI', $t1->fresh()->status);
        $this->assertSame(80, $t1->fresh()->arsip['mapelRows'][0]['nilai']); // arsip versi lama tetap tersimpan
    }

    public function test_rekam_jejak_mengikuti_kalkulasi_rapor_semester(): void
    {
        $s = $this->sekolah;
        // Jurnal BONUS +10 untuk Ani; mapel yang berlaku di rapor Ani: Matematika & IPA (bonus 5 per mapel)
        Model::unguarded(fn() => \App\Models\TransJurnal::create(['id_jurnal' => 'JR-B', 'tanggal' => '2030-03-04', 'id_siswa' => 'SIS-1', 'id_kelas' => 'KLS-A',
            'id_guru' => 'GR-A', 'narasi_kejadian' => 'Memimpin kerja kelompok.', 'mode_dampak' => 'BONUS', 'val_S' => 4, 'val_K' => 6, 'dicatat_oleh' => $s->guruA->id]));
        $mapelBerlaku = count(\App\Services\NilaiRapor::semester('PER-T', ['SIS-1'], false)['SIS-1']);
        $bonus = 10 / $mapelBerlaku;
        $mtk = fn() => collect($this->sebagai($s->admin)->getJson('/api/siswa/SIS-1/rekam-jejak')->assertOk()->json('semester.0.mapel'))->firstWhere('id_mapel', 'MPL-A')['rata'];

        $this->sebagai($s->kepsek)->atur(['mode_kalkulasi' => '2'])->assertOk();
        $this->assertSame((int) floor(80 + $bonus + 0.5), $mtk()); // Hibrida: rata-rata + bonus jurnal per mapel
        $this->sebagai($s->kepsek)->atur(['mode_kalkulasi' => '1', 'alasan' => 'Kembali ke kalkulasi konvensional'])->assertOk();
        $this->assertSame(80, $mtk()); // Konvensional: tanpa bonus jurnal
    }

    public function test_semester_baru_memakai_draf_dari_semester_sebelumnya(): void
    {
        $s = $this->sekolah;
        $this->sebagai($s->kepsek)->atur(['mode_kalkulasi' => '3', 'bobot' => ['S' => 1, 'T' => 0.5, 'N' => 1, 'K' => 1, 'M' => 0.2], 'tampilan_kokurikuler' => 'tidak'])->assertOk();
        MasterPeriode::create(['id_periode' => 'PER-U', 'tahun_ajaran' => '2030/2031', 'semester' => 'Ganjil', 'status_aktif' => 'TUTUP']);
        $d = $this->getJson('/api/rapor/pengaturan?id_periode=PER-U')->assertOk()->json('data');
        $this->assertFalse($d['tersimpan']);
        $this->assertNull($d['tanggal_rapor']);
        $this->assertSame(['3', 'tidak', 0.5, 0.2], [$d['mode_kalkulasi'], $d['tampilan_kokurikuler'], $d['bobot']['T'], $d['bobot']['M']]);
        // Semester lalu tetap dengan pengaturannya sendiri
        $this->assertSame('2030-06-20', PengaturanRapor::find('PER-T')->tanggal_rapor->toDateString());
        // Portal & staf lain tidak bisa membaca endpoint pengaturan langsung (portal memakai data rapor)
        $this->sebagai($s->siswa)->getJson('/api/rapor/pengaturan?id_periode=PER-T')->assertForbidden();
    }

    public function test_nomor_sk_dibekukan_saat_terbit_atau_disahkan(): void
    {
        $s = $this->sekolah;
        $this->sebagai($s->kepsek)->atur()->assertOk()->assertJsonPath('data.nomor_sk', null);
        // Terbit sebelum nomor SK diisi: tanpa nomor SK
        $this->sebagai($s->guruA)->terbit()->assertOk();
        $this->assertNull(\App\Models\TransRaporTerbit::berlaku()->value('nomor_sk'));

        // Mengisi nomor SK yang kosong tidak perlu alasan dan tidak menandai rapor berubah
        $this->sebagai($s->kepsek)->atur(['nomor_sk' => ' 421.2/015/SAP/VI/2030 '])->assertOk()
            ->assertJsonPath('data.nomor_sk', '421.2/015/SAP/VI/2030')->assertJsonPath('message', 'Pengaturan rapor diubah.');
        $this->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertJsonPath('ringkas.berubah', 0);
        // Disahkan: rapor yang terbit tanpa nomor SK mendapat nomor SK saat itu
        $this->postJson('/api/rapor/terbit/sahkan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T'])->assertOk();
        $this->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertJsonPath('data.0.terbit.nomor_sk', '421.2/015/SAP/VI/2030');

        // Mengganti nomor SK perlu alasan; rapor yang sudah punya nomor SK tidak berubah
        $this->atur(['nomor_sk' => '421.2/099/SAP/VI/2030'])->assertStatus(422);
        $this->atur(['nomor_sk' => '421.2/099/SAP/VI/2030', 'alasan' => 'salah ketik nomor SK'])->assertOk();
        $t = \App\Models\TransRaporTerbit::berlaku()->first();
        $this->assertSame('421.2/015/SAP/VI/2030', $t->nomor_sk);
        $this->getJson('/api/verifikasi-rapor/' . $t->kode_verifikasi)->assertOk()->assertJsonPath('data.nomor_sk', '421.2/015/SAP/VI/2030');
        // Pengaturan tanpa field nomor_sk (formulir lama) tidak menghapus nomor SK
        $this->atur()->assertOk()->assertJsonPath('message', 'Tidak ada perubahan.');
    }
}
