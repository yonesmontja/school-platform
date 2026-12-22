<?php

namespace Tests\Feature;

use App\Http\Controllers\Api\RaporTerbitController;
use App\Models\MasterPeriode;
use App\Models\MasterOrtu;
use App\Models\Student;
use App\Models\TransNilai;
use App\Models\TransRaporTerbit;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Rapor digital terverifikasi: terbit (versi, kode QR, sidik data), terbit ulang hanya bila berubah, pengesahan kepala
 * sekolah, verifikasi publik (berlaku/berubah/diganti), tanda terima orang tua, kunci semester, dan akses.
 */
class RaporTerbitTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        // Pengaturan rapor resmi semester (tanggal & kalkulasi yang sama dengan kiriman)
        \App\Models\PengaturanRapor::create(['id_periode' => 'PER-T', 'tanggal_rapor' => '2030-06-20', 'mode_kalkulasi' => '2']);
        Model::unguarded(fn() => TransNilai::create(['id_nilai' => 'N1', 'tanggal' => '2030-02-10', 'id_siswa' => 'SIS-1', 'id_mapel' => 'MPL-A',
            'id_periode' => 'PER-T', 'id_jenis' => 'JNS-T', 'id_materi' => 'MTR-T', 'id_kelas' => 'KLS-A', 'nilai' => 80]));
    }

    private function sebagai(User $user): static
    {
        Sanctum::actingAs($user);
        return $this;
    }

    private function kiriman(float $nilai = 80): array
    {
        return [
            'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'mode_kalkulasi' => '2', 'tanggal_rapor' => '2030-06-20',
            'siswa' => [
                ['id_siswa' => 'SIS-1', 'rata_umum' => $nilai, 'mapel' => [['nama' => 'Matematika', 'kkm' => 75, 'nilai' => $nilai]]],
                ['id_siswa' => 'SIS-2', 'rata_umum' => null, 'mapel' => [['nama' => 'Matematika', 'kkm' => 75, 'nilai' => null]]],
            ],
        ];
    }

    /** Akun punya tanda tangan digital Blok TTE dengan PIN 482915. */
    private function beriPin(\App\Models\User $u): void
    {
        \App\Models\TteProfil::create(['id_user' => $u->id, 'bentuk' => 'BLOK', 'pin_hash' => \Illuminate\Support\Facades\Hash::make('482915'), 'pin_diatur_pada' => now()]);
    }

    public function test_wali_dan_kepsek_menandatangani_dengan_pin(): void
    {
        $s = $this->sekolah;
        $this->beriPin($s->guruA);
        $this->beriPin($s->kepsek);

        // Tampilan baru selalu mengirim kolom pin: kosong -> diminta PIN tanpa menerbitkan apa pun; salah -> ditolak
        $this->sebagai($s->guruA)->postJson('/api/rapor/terbit', $this->kiriman() + ['pin' => ''])->assertUnprocessable()->assertJsonPath('errors.pin.0', 'Masukkan PIN tanda tangan Anda.');
        $this->postJson('/api/rapor/terbit', $this->kiriman() + ['pin' => '000001'])->assertUnprocessable();
        $this->assertSame(0, TransRaporTerbit::count());
        $this->assertSame(1, \App\Models\TteProfil::find($s->guruA->id)->pin_gagal); // PIN kosong tidak dihitung salah

        $this->postJson('/api/rapor/terbit', $this->kiriman() + ['pin' => '482915'])->assertOk()->assertJsonPath('hasil.baru', 2);
        $rapor = TransRaporTerbit::all();
        $this->assertCount(1, $rapor->pluck('id_tte_wali')->unique()->filter());
        $tteWali = \App\Models\TtePengesahan::find($rapor->first()->id_tte_wali);
        $this->assertSame(['RAPOR_TERBIT', 'Wali Kelas 4A', 'Guru A', false], [$tteWali->jenis, $tteWali->jabatan, $tteWali->nama, $tteWali->stempel]);
        $status = $this->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertOk();
        $this->assertSame($tteWali->kode, $status->json('data.0.terbit.tte_wali.kode'));
        $this->assertTrue($status->json('perlu_pin'));

        // Kepala sekolah mengesahkan dengan PIN -> stempel; data rapor memuat keduanya
        $this->sebagai($s->kepsek)->postJson('/api/rapor/terbit/sahkan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'pin' => ''])->assertUnprocessable();
        $this->postJson('/api/rapor/terbit/sahkan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'pin' => '482915'])->assertOk()->assertJsonPath('jumlah', 2);
        $tteKepsek = \App\Models\TtePengesahan::find(TransRaporTerbit::first()->id_tte_kepsek);
        $this->assertSame(['RAPOR_SAH', 'Kepala Sekolah', true], [$tteKepsek->jenis, $tteKepsek->jabatan, $tteKepsek->stempel]);
        $data = collect($this->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->json('terbit'))->firstWhere('id_siswa', 'SIS-1');
        $this->assertSame([$tteWali->kode, $tteKepsek->kode, true], [$data['tte_wali']['kode'], $data['tte_kepsek']['kode'], $data['tte_kepsek']['stempel']]);

        // Verifikasi publik rapor memuat kode tanda tangan elektronik tanpa berkas goresan
        $this->app['auth']->forgetGuards();
        $tte = $this->getJson('/api/verifikasi-rapor/' . TransRaporTerbit::first()->kode_verifikasi)->json('data.tte');
        $this->assertSame([$tteWali->kode, $tteKepsek->kode], array_column($tte, 'kode'));
        $this->assertArrayNotHasKey('goresan_url', $tte[0]);

        // Batal sahkan -> tanda tangan kepala sekolah dicabut
        $this->sebagai($s->kepsek)->postJson('/api/rapor/terbit/sahkan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'batal' => true, 'pin' => ''])->assertOk();
        $this->assertNotNull($tteKepsek->fresh()->dicabut_pada);
        $this->assertNull(TransRaporTerbit::first()->id_tte_kepsek);
    }

    public function test_akun_ber_pin_wajib_pin_tanpa_pengecualian(): void
    {
        // Mode peralihan sudah dihapus: permintaan tanpa kolom pin pun dimintai PIN bila akun sudah membuat PIN
        $s = $this->sekolah;
        $this->beriPin($s->guruA);
        $this->sebagai($s->guruA)->postJson('/api/rapor/terbit', $this->kiriman())->assertUnprocessable()->assertJsonPath('errors.pin.0', 'Masukkan PIN tanda tangan Anda.');
        $this->assertSame(0, TransRaporTerbit::count());
        // Akun tanpa PIN tetap menerbitkan tanpa tanda tangan elektronik
        $this->sebagai($s->guruB)->postJson('/api/rapor/terbit', array_replace($this->kiriman(), ['id_kelas' => 'KLS-B', 'siswa' => [['id_siswa' => 'SIS-4', 'rata_umum' => null, 'mapel' => []]]]))->assertOk();
        $this->assertNull(TransRaporTerbit::first()->id_tte_wali);
    }

    public function test_terbit_sahkan_verifikasi_dan_terbit_ulang(): void
    {
        $s = $this->sekolah;
        // Wali kelas 4A menerbitkan
        $this->sebagai($s->guruA)->postJson('/api/rapor/terbit', $this->kiriman())->assertOk()->assertJsonPath('hasil.baru', 2);
        $t = TransRaporTerbit::where('id_siswa', 'SIS-1')->first();
        $this->assertSame(['BERLAKU', 1, 'Guru A'], [$t->status, $t->versi, $t->nama_wali]);
        $this->assertSame(10, strlen($t->kode_verifikasi));

        // Terbit lagi tanpa perubahan → tetap
        $this->postJson('/api/rapor/terbit', $this->kiriman())->assertOk()->assertJsonPath('hasil.tetap', 2);

        // Verifikasi publik
        $v = $this->getJson("/api/verifikasi-rapor/{$t->kode_verifikasi}")->assertOk();
        $v->assertJsonPath('data.status', 'BERLAKU')->assertJsonPath('data.berubah', false)->assertJsonPath('data.nama_siswa', null)->assertJsonPath('data.nisn', null)->assertJsonPath('data.nama_kelas', '4A')
            ->assertJsonPath('data.disahkan_pada', null)->assertJsonPath('data.kode', $t->kode_verifikasi)->assertJsonPath('data.kop.nama', \App\Models\SchoolSetting::first()?->nama_sekolah)
            // Nilai disembunyikan sampai dua huruf awal nama siswa cocok
            ->assertJsonPath('data.perlu_inisial', true)->assertJsonPath('data.mapel', [])->assertJsonPath('data.rata_umum', null)->assertJsonPath('data.inisial_salah', false);
        $this->assertArrayNotHasKey('sidik', $v->json('data'));
        $this->assertNotNull($v->json('data.diperiksa_pada'));
        $this->getJson("/api/verifikasi-rapor/{$t->kode_verifikasi}?inisial=BU")->assertJsonPath('data.inisial_salah', true)->assertJsonPath('data.mapel', []);
        $this->getJson("/api/verifikasi-rapor/{$t->kode_verifikasi}?inisial=a")->assertJsonPath('data.perlu_inisial', true);
        $this->getJson("/api/verifikasi-rapor/{$t->kode_verifikasi}?inisial=BU")->assertJsonPath('data.nama_siswa', null);
        $this->getJson("/api/verifikasi-rapor/{$t->kode_verifikasi}?inisial=an")->assertJsonPath('data.perlu_inisial', false)
            ->assertJsonPath('data.nama_siswa', 'Ani')->assertJsonPath('data.inisial_terkunci', null)
            ->assertJsonPath('data.mapel.0.nilai', 80)->assertJsonPath('data.nip_kepsek', null);
        // Salah tebak dibatasi per kode: setelah batas, huruf awal yang benar pun ditolak sementara
        for ($i = 2; $i < RaporTerbitController::BATAS_SALAH_INISIAL; $i++) {
            $this->getJson("/api/verifikasi-rapor/{$t->kode_verifikasi}?inisial=Z" . chr(64 + $i))->assertJsonPath('data.inisial_salah', true);
        }
        $this->getJson("/api/verifikasi-rapor/{$t->kode_verifikasi}?inisial=an")->assertJsonPath('data.perlu_inisial', true)
            ->assertJsonPath('data.nama_siswa', null)->assertJsonPath('data.mapel', [])->assertJsonPath('data.inisial_salah', false)
            ->assertJsonPath('data.inisial_terkunci', 30);
        \Illuminate\Support\Facades\RateLimiter::clear('verifikasi-rapor-inisial:' . $t->kode_verifikasi);
        $this->getJson('/api/verifikasi-rapor/ZZZZZZZZZZ')->assertNotFound();

        // Wali kelas tidak bisa mengesahkan; kepala sekolah bisa
        $this->postJson('/api/rapor/terbit/sahkan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T'])->assertForbidden();
        $this->sebagai($s->kepsek)->postJson('/api/rapor/terbit/sahkan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T'])->assertOk()->assertJsonPath('jumlah', 2);
        $this->assertNotNull($t->fresh()->disahkan_pada);
        $this->getJson("/api/verifikasi-rapor/{$t->kode_verifikasi}")->assertJsonPath('data.nama_kepsek', $t->fresh()->nama_kepsek)->assertJsonPath('data.mapel', []);

        // Nilai berubah setelah terbit → terdeteksi di status kelas & verifikasi
        TransNilai::whereKey('N1')->update(['nilai' => 60]);
        $this->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->assertJsonPath('ringkas.berubah', 1)->assertJsonPath('ringkas.disahkan', 2);
        $this->getJson("/api/verifikasi-rapor/{$t->kode_verifikasi}")->assertJsonPath('data.berubah', true);

        // Terbit ulang: versi 2, kode baru, pengesahan perlu diulang; kode lama berstatus DIGANTI
        $this->sebagai($s->guruA)->postJson('/api/rapor/terbit', $this->kiriman(60))->assertOk()->assertJsonPath('hasil.ulang', 1)->assertJsonPath('hasil.tetap', 1);
        $baru = TransRaporTerbit::berlaku()->where('id_siswa', 'SIS-1')->first();
        $this->assertSame(2, $baru->versi);
        $this->assertNotSame($t->kode_verifikasi, $baru->kode_verifikasi);
        $this->assertNull($baru->disahkan_pada);
        $this->getJson("/api/verifikasi-rapor/{$t->kode_verifikasi}")->assertJsonPath('data.status', 'DIGANTI');

        // Data rapor (dipakai halaman Rapor & portal) membawa rapor berlaku
        $this->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->assertJsonCount(2, 'terbit');
    }

    public function test_tanda_terima_orang_tua(): void
    {
        $s = $this->sekolah;
        Model::unguarded(fn() => MasterOrtu::create(['id_ortu' => 'ORT-1', 'nama_ayah' => 'Pak Ani']));
        Student::whereKey('SIS-1')->update(['id_ortu' => 'ORT-1']);
        $ortu = User::create(['name' => 'Ortu Ani', 'username' => 'ortu_ani', 'password' => 'rahasia123', 'role' => 'ortu', 'aktif' => true, 'id_ortu' => 'ORT-1']);

        // Belum terbit → 404
        $this->sebagai($ortu)->postJson('/api/portal/rapor/terima', ['id_siswa' => 'SIS-1', 'id_periode' => 'PER-T'])->assertNotFound();
        $this->sebagai($s->guruA)->postJson('/api/rapor/terbit', $this->kiriman())->assertOk();

        // Belum disahkan kepala sekolah → tanda terima ditolak dan orang tua belum diberi notifikasi
        $notif = fn(User $u) => collect($this->sebagai($u)->getJson('/api/notifikasi')->assertOk()->json('data'))->pluck('jenis');
        $this->sebagai($ortu)->postJson('/api/portal/rapor/terima', ['id_siswa' => 'SIS-1', 'id_periode' => 'PER-T'])->assertStatus(422);
        $this->assertNotContains('portal-rapor', $notif($ortu)->all());
        $this->assertContains('rapor-sahkan', $notif($s->kepsek)->all());
        $this->postJson('/api/rapor/terbit/sahkan', ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T'])->assertOk();
        $this->assertContains('portal-rapor', $notif($ortu)->all());

        $this->sebagai($ortu)->postJson('/api/portal/rapor/terima', ['id_siswa' => 'SIS-1', 'id_periode' => 'PER-T', 'tanggapan' => 'Terima kasih, Bu.'])->assertOk();
        $this->postJson('/api/portal/rapor/terima', ['id_siswa' => 'SIS-2', 'id_periode' => 'PER-T'])->assertForbidden(); // bukan anaknya
        $this->sebagai($s->guruA)->postJson('/api/portal/rapor/terima', ['id_siswa' => 'SIS-1', 'id_periode' => 'PER-T'])->assertForbidden(); // staf tidak mengisi

        $st = collect($this->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertOk()->json('data'))->keyBy('id_siswa');
        $this->assertSame('Terima kasih, Bu.', $st['SIS-1']['terbit']['tanggapan_ortu']);
        $this->assertSame('ortu', $st['SIS-1']['terbit']['penerima']['role']);
        $this->assertNull($st['SIS-2']['terbit']['diterima_pada']);

        // Notifikasi portal hilang setelah diterima
        $this->assertNotContains('portal-rapor', $notif($ortu)->all());

        // Pembatalan tanda terima: wali kelas tidak boleh; kepala sekolah dengan alasan; orang tua bisa menerima lagi
        $batal = ['id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'id_siswa' => 'SIS-1', 'alasan' => 'Uji coba alur validasi rapor'];
        $this->sebagai($s->guruA)->postJson('/api/rapor/terbit/batal-terima', $batal)->assertForbidden();
        $this->sebagai($s->kepsek)->postJson('/api/rapor/terbit/batal-terima', ['alasan' => ''] + $batal)->assertStatus(422);
        $this->postJson('/api/rapor/terbit/batal-terima', $batal)->assertOk();
        $t = TransRaporTerbit::berlaku()->where('id_siswa', 'SIS-1')->first();
        $this->assertNull($t->diterima_pada);
        $this->assertNull($t->tanggapan_ortu);
        $log = \App\Models\LogAktivitas::where('aksi', 'BATAL_TERIMA_RAPOR')->first();
        $this->assertSame('Terima kasih, Bu.', $log->meta['sebelumnya']['tanggapan_ortu']);
        $this->postJson('/api/rapor/terbit/batal-terima', $batal)->assertStatus(422); // sudah tidak berstatus diterima
        $this->postJson('/api/rapor/terbit/batal-terima', ['id_siswa' => 'SIS-4'] + $batal)->assertStatus(422); // bukan anggota rombel
        $this->sebagai($ortu)->postJson('/api/portal/rapor/terima', ['id_siswa' => 'SIS-1', 'id_periode' => 'PER-T'])->assertOk();
        $this->assertNotNull($t->fresh()->diterima_pada);
    }

    public function test_akses_dan_kunci_semester(): void
    {
        $s = $this->sekolah;
        // Guru B bukan wali 4A
        $this->sebagai($s->guruB)->postJson('/api/rapor/terbit', $this->kiriman())->assertForbidden();
        $this->sebagai($s->guruB)->getJson('/api/rapor/terbit?id_kelas=KLS-A&id_periode=PER-T')->assertForbidden();
        // Siswa di luar rombel ditolak
        $k = $this->kiriman();
        $k['siswa'][] = ['id_siswa' => 'SIS-4', 'mapel' => []];
        $this->sebagai($s->guruA)->postJson('/api/rapor/terbit', $k)->assertStatus(422);
        // Semester terkunci: hanya admin
        MasterPeriode::whereKey('PER-T')->update(['terkunci' => true]);
        $this->postJson('/api/rapor/terbit', $this->kiriman())->assertStatus(423);
        // Admin pun hanya sebagai versi pengganti yang beralasan
        $this->sebagai($s->admin)->postJson('/api/rapor/terbit', $this->kiriman())->assertStatus(422);
        $this->postJson('/api/rapor/terbit', $this->kiriman() + ['alasan' => 'Koreksi data setelah semester dikunci'])->assertOk();
    }
}
