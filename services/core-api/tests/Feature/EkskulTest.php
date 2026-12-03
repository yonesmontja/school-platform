<?php

namespace Tests\Feature;

use App\Models\Classes;
use App\Models\Ekskul;
use App\Models\MasterPeriode;
use App\Models\Student;
use App\Models\User;
use App\Services\EkskulService;
use App\Services\RaporTerbit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Ekstrakurikuler: ekskul wajib (anggota = rombel tingkat sasaran) & pilihan (anggota dicentang), hak isi pembina /
 * wali kelas untuk pelatih luar, pertemuan + presensi, nilai akhir semester, rapor & sidik, kunci semester.
 */
class EkskulTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah(); // PER-T 2029/2030 Genap aktif; 4A (KLS-A): SIS-1..3 wali Guru A; 4B (KLS-B): SIS-4 wali Guru B
        Model::unguarded(function () {
            Classes::create(['id_kelas' => 'KLS-1', 'nama_kelas' => '1A']);
            Student::create(['id_siswa' => 'SIS-9', 'nama_siswa' => 'Zaki', 'id_kelas' => 'KLS-1']);
        });
        EkskulService::lupakanCache();
    }

    private function sebagai(User $user): static
    {
        Sanctum::actingAs($user);
        EkskulService::lupakanCache();
        return $this;
    }

    public function test_kelola_anggota_wajib_dan_pilihan(): void
    {
        $s = $this->sekolah;
        $this->sebagai($s->guruA)->postJson('/api/ekskul', ['nama' => 'Pramuka', 'jenis' => 'WAJIB'])->assertForbidden();

        $pramuka = $this->sebagai($s->kepsek)->postJson('/api/ekskul', ['nama' => 'Pramuka', 'jenis' => 'WAJIB', 'tingkat' => [4, 4, 5], 'id_guru' => 'GR-B',
            'nama_pembina_luar' => 'diabaikan', 'hari' => 5, 'jam_mulai' => '14:00', 'jam_selesai' => '15:30'])
            ->assertCreated()->assertJsonPath('data.tingkat', [4, 5])->assertJsonPath('data.nama_pembina_luar', null)->assertJsonPath('data.nama_pembina', 'Guru B')->json('data.id');
        $tari = $this->postJson('/api/ekskul', ['nama' => 'Tari', 'jenis' => 'PILIHAN', 'nama_pembina_luar' => 'Bu Sanggar'])->assertCreated()->json('data.id');

        // Wajib: seluruh siswa tingkat 4 (SIS-1..4), bukan kelas 1
        $d = $this->getJson("/api/ekskul/{$pramuka}")->assertOk()->assertJsonCount(4, 'anggota')->assertJsonCount(0, 'kandidat');
        $this->assertNotContains('SIS-9', collect($d->json('anggota'))->pluck('id_siswa'));
        $this->putJson("/api/ekskul/{$pramuka}/anggota", ['id_periode' => 'PER-T', 'id_siswa' => []])->assertStatus(422);

        // Pilihan: kepsek mencentang anggota; siswa luar daftar diabaikan
        $this->putJson("/api/ekskul/{$tari}/anggota", ['id_periode' => 'PER-T', 'id_siswa' => ['SIS-1', 'SIS-4', 'SIS-X']])->assertOk()->assertJsonPath('jumlah', 2);
        $daftar = collect($this->getJson('/api/ekskul')->assertOk()->json('data'))->keyBy('nama');
        $this->assertSame(4, $daftar['Pramuka']['jumlah_anggota']);
        $this->assertSame(2, $daftar['Tari']['jumlah_anggota']);

        // Pelatih luar: wali kelas Guru A hanya mengatur siswa kelasnya; anggota kelas lain (SIS-4) tetap
        $this->sebagai($s->guruA)->getJson('/api/ekskul')->assertOk()->assertJsonPath('boleh_kelola', false);
        $d = $this->getJson("/api/ekskul/{$tari}")->assertOk()->assertJsonPath('ekskul.boleh_isi', ['KLS-A']);
        $this->assertSame(['SIS-1'], collect($d->json('anggota'))->pluck('id_siswa')->all());
        $this->assertEqualsCanonicalizing(['SIS-1', 'SIS-2', 'SIS-3'], collect($d->json('kandidat'))->pluck('id_siswa')->all());
        $this->putJson("/api/ekskul/{$tari}/anggota", ['id_periode' => 'PER-T', 'id_siswa' => ['SIS-2', 'SIS-4']])->assertOk()->assertJsonPath('jumlah', 1);
        $this->sebagai($s->kepsek);
        $this->assertEqualsCanonicalizing(['SIS-2', 'SIS-4'], collect($this->getJson("/api/ekskul/{$tari}")->json('anggota'))->pluck('id_siswa')->all());

        // Pramuka berpembina Guru B: Guru A (bukan pembina) hanya melihat siswa kelasnya, tidak bisa mengisi
        $d = $this->sebagai($s->guruA)->getJson("/api/ekskul/{$pramuka}")->assertOk()->assertJsonPath('ekskul.boleh_isi', false);
        $this->assertCount(3, $d->json('anggota'));
        $this->postJson("/api/ekskul/{$pramuka}/pertemuan", ['id_periode' => 'PER-T', 'tanggal' => '2030-02-01', 'kegiatan' => 'Tali temali', 'presensi' => []])->assertForbidden();

        // Hapus: ekskul tanpa riwayat terhapus; yang sudah ada pertemuan dinonaktifkan
        $this->sebagai($s->guruB)->postJson("/api/ekskul/{$pramuka}/pertemuan", ['id_periode' => 'PER-T', 'tanggal' => '2030-02-01', 'kegiatan' => 'Tali temali', 'presensi' => []])->assertOk();
        $this->sebagai($s->admin)->deleteJson("/api/ekskul/{$pramuka}")->assertOk()->assertJsonPath('nonaktif', true);
        $this->assertFalse(Ekskul::find($pramuka)->aktif);
        $this->deleteJson("/api/ekskul/{$tari}")->assertOk();
        $this->assertNull(Ekskul::find($tari));
    }

    public function test_hari_ini_perlu_tindakan_dan_tutup_semester(): void
    {
        $s = $this->sekolah;
        // Akhir semester Ganjil 2029: rapor 15 Des; hari ini Senin 10 Des (lima hari sebelumnya)
        MasterPeriode::whereKey('PER-T')->update(['semester' => 'Ganjil', 'tanggal_mulai' => '2029-07-16', 'tanggal_selesai' => '2029-12-15']);
        \Illuminate\Support\Carbon::setTestNow(\Illuminate\Support\Carbon::parse('2029-12-10 09:00', config('app.zona_sekolah')));
        try {
            $pramuka = Ekskul::create(['nama' => 'Pramuka', 'jenis' => 'WAJIB', 'tingkat' => [4], 'id_guru' => 'GR-B', 'hari' => 1, 'jam_mulai' => '14:00'])->id;
            $tari = Ekskul::create(['nama' => 'Tari', 'jenis' => 'PILIHAN', 'nama_pembina_luar' => 'Bu Sanggar', 'hari' => 3])->id;
            Model::unguarded(fn() => \App\Models\EkskulAnggota::create(['id_ekskul' => $tari, 'id_periode' => 'PER-T', 'id_siswa' => 'SIS-1']));

            // Pembina (Guru B) melihat Pramuka di Hari Ini & Perlu Tindakan; Guru A (wali 4A) tidak (Tari bukan hari Senin)
            $this->sebagai($s->guruB)->getJson('/api/hari-ini')->assertOk()->assertJsonPath('ekskul.0.nama', 'Pramuka')
                ->assertJsonPath('ekskul.0.anggota', 4)->assertJsonPath('ekskul.0.sudah_diisi', false);
            $jenis = fn() => collect($this->getJson('/api/notifikasi')->assertOk()->json('data'))->keyBy('jenis');
            $n = $jenis();
            $this->assertSame('Ekskul Pramuka hari ini', $n['ekskul-hari-ini']['judul']);
            $this->assertSame('Nilai ekskul 4 siswa belum diisi', $n['ekskul-nilai']['judul']);
            $this->sebagai($s->guruA)->getJson('/api/hari-ini')->assertOk()->assertJsonCount(0, 'ekskul');
            // Wali 4A diingatkan nilai Tari (pelatih luar) untuk siswa kelasnya
            $this->assertSame('Nilai ekskul 1 siswa belum diisi', $jenis()['ekskul-nilai']['judul']);

            // Setelah pertemuan dicatat & nilai diisi, pengingat hilang
            $this->sebagai($s->guruB)->postJson("/api/ekskul/{$pramuka}/pertemuan", ['id_periode' => 'PER-T', 'tanggal' => '2029-12-10', 'kegiatan' => 'Sandi', 'presensi' => []])->assertOk();
            $this->putJson("/api/ekskul/{$pramuka}/nilai", ['id_periode' => 'PER-T', 'nilai' => collect(['SIS-1', 'SIS-2', 'SIS-3', 'SIS-4'])->map(fn($id) => ['id_siswa' => $id, 'predikat' => 'B'])->all()])->assertOk();
            $this->getJson('/api/hari-ini')->assertJsonPath('ekskul.0.sudah_diisi', true);
            $this->assertFalse($jenis()->has('ekskul-hari-ini'));
            $this->assertFalse($jenis()->has('ekskul-nilai'));

            // Tutup Semester: Tari belum dinilai masuk daftar periksa; anggota pilihan disalin ke Genap
            $r = $this->sebagai($s->admin)->getJson('/api/semester/tutup')->assertOk()->assertJsonPath('salin.ekskul_anggota', 1);
            $this->assertContains('Ekskul Tari: 1 dari 1 siswa belum dinilai', collect($r->json('periksa'))->where('jenis', 'ekskul')->pluck('judul')->all());
            $this->postJson('/api/semester/tutup', ['tahun_ajaran' => '2029/2030', 'semester' => 'Genap', 'kunci_lama' => true])->assertOk()->assertJsonPath('ringkasan.ekskul_anggota', 1);
            $genap = MasterPeriode::where('semester', 'Genap')->value('id_periode');
            $this->assertDatabaseHas('ekskul_anggota', ['id_ekskul' => $tari, 'id_periode' => $genap, 'id_siswa' => 'SIS-1']);
        } finally {
            \Illuminate\Support\Carbon::setTestNow();
        }
    }

    public function test_pertemuan_presensi_nilai_rapor_dan_kunci(): void
    {
        $s = $this->sekolah;
        $id = Ekskul::create(['nama' => 'Pramuka', 'jenis' => 'WAJIB', 'tingkat' => [4], 'id_guru' => 'GR-B'])->id;

        // Pembina mengisi pertemuan; tanggal yang sama menimpa; siswa bukan anggota diabaikan; tanggal di luar semester ditolak
        $this->sebagai($s->guruB)->postJson("/api/ekskul/{$id}/pertemuan", ['id_periode' => 'PER-T', 'tanggal' => '2029-08-01', 'kegiatan' => 'X', 'presensi' => []])->assertStatus(422);
        $p = ['id_periode' => 'PER-T', 'tanggal' => '2030-02-07', 'kegiatan' => 'Baris-berbaris', 'presensi' => ['SIS-1' => 'H', 'SIS-2' => 'S', 'SIS-9' => 'H']];
        $this->postJson("/api/ekskul/{$id}/pertemuan", $p)->assertOk()->assertJsonCount(2, 'data.presensi');
        $this->postJson("/api/ekskul/{$id}/pertemuan", ['presensi' => ['SIS-2' => 'H', 'SIS-3' => 'A']] + $p)->assertOk();
        $this->postJson("/api/ekskul/{$id}/pertemuan", ['tanggal' => '2030-02-14', 'kegiatan' => 'Sandi', 'presensi' => ['SIS-1' => 'I']] + $p)->assertOk();
        $d = $this->getJson("/api/ekskul/{$id}")->assertOk()->assertJsonCount(2, 'pertemuan');
        $this->assertSame(['H' => 1, 'S' => 0, 'I' => 1, 'A' => 0, 'total' => 2], $d->json('rekap.SIS-1'));
        $this->assertSame(1, $d->json('rekap.SIS-3.A'));

        // Nilai: predikat tak dikenal ditolak; kosong = hapus
        $this->putJson("/api/ekskul/{$id}/nilai", ['id_periode' => 'PER-T', 'nilai' => [['id_siswa' => 'SIS-1', 'predikat' => 'A']]])->assertStatus(422);
        $this->putJson("/api/ekskul/{$id}/nilai", ['id_periode' => 'PER-T', 'nilai' => [
            ['id_siswa' => 'SIS-1', 'predikat' => 'SB', 'keterangan' => 'Aktif dan terampil'], ['id_siswa' => 'SIS-2', 'predikat' => 'B'], ['id_siswa' => 'SIS-9', 'predikat' => 'B'],
        ]])->assertOk()->assertJsonPath('diubah', 2);
        $this->putJson("/api/ekskul/{$id}/nilai", ['id_periode' => 'PER-T', 'nilai' => [['id_siswa' => 'SIS-2', 'predikat' => null]]])->assertOk();

        // Rapor & sidik: hanya siswa bernilai; siswa tanpa nilai ekskul sidiknya tidak berubah
        $sidikSebelum = RaporTerbit::sidikKelas('KLS-A', 'PER-T', ['SIS-2', 'SIS-3']);
        $r = $this->sebagai($s->kepsek)->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->assertJsonCount(1, 'ekskul');
        $this->assertSame(['SIS-1', 'Pramuka', 'SB', 'Aktif dan terampil'], [$r->json('ekskul.0.id_siswa'), $r->json('ekskul.0.nama'), $r->json('ekskul.0.predikat'), $r->json('ekskul.0.keterangan')]);
        $this->assertSame($sidikSebelum, RaporTerbit::sidikKelas('KLS-A', 'PER-T', ['SIS-2', 'SIS-3']));
        $sidik1 = RaporTerbit::sidikKelas('KLS-A', 'PER-T', ['SIS-1'])['SIS-1'];
        $this->sebagai($s->guruB)->putJson("/api/ekskul/{$id}/nilai", ['id_periode' => 'PER-T', 'nilai' => [['id_siswa' => 'SIS-1', 'predikat' => 'B', 'keterangan' => 'Aktif dan terampil']]])->assertOk();
        $this->assertNotSame($sidik1, RaporTerbit::sidikKelas('KLS-A', 'PER-T', ['SIS-1'])['SIS-1']);

        // Portal: orang tua/siswa melihat ekskul anaknya sendiri
        $this->sebagai($s->siswa)->getJson('/api/portal/ekskul?id_siswa=SIS-1')->assertOk()
            ->assertJsonPath('data.0.nama', 'Pramuka')->assertJsonPath('data.0.predikat', 'B')->assertJsonPath('data.0.hadir.total', 2);
        $this->getJson('/api/portal/ekskul?id_siswa=SIS-2')->assertForbidden();
        $this->sebagai($s->kepsek)->getJson('/api/siswa/SIS-1/rekam-jejak')->assertOk()->assertJsonPath('semester.0.ekskul.0.predikat', 'B');

        // Semester terkunci: pembina tidak bisa mengubah; admin bisa
        MasterPeriode::whereKey('PER-T')->update(['terkunci' => true]);
        $this->sebagai($s->guruB)->putJson("/api/ekskul/{$id}/nilai", ['id_periode' => 'PER-T', 'nilai' => [['id_siswa' => 'SIS-1', 'predikat' => 'SB']]])->assertStatus(423);
        $this->postJson("/api/ekskul/{$id}/pertemuan", ['presensi' => ['SIS-1' => 'H']] + $p)->assertStatus(423);
        $this->sebagai($s->admin)->putJson("/api/ekskul/{$id}/nilai", ['id_periode' => 'PER-T', 'nilai' => [['id_siswa' => 'SIS-1', 'predikat' => 'SB']]])->assertOk();
    }
}
