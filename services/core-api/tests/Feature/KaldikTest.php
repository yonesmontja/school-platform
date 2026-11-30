<?php

namespace Tests\Feature;

use App\Models\HariLibur;
use App\Models\Kaldik;
use App\Models\MasterPeriode;
use App\Rules\BukanHariMinggu;
use App\Services\ProgramAjarService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Kalender Akademik: draf dari data yang ada, hitungan minggu efektif, penetapan oleh kepala sekolah, sinkron ke
 * semester / hari libur / aturan hari sekolah, revisi dengan alasan, konflik dengan nilai, dan penyunting lama dikunci.
 * PER-T = Genap 2029/2030 (Januari–Juni 2030).
 */
class KaldikTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        HariLibur::lupakan();
    }

    /** Draf tanpa agenda baku, semester genap 7–25 Januari 2030 (3 minggu). */
    private function drafSederhana(): string
    {
        Sanctum::actingAs($this->sekolah->admin);
        $id = $this->postJson('/api/kaldik', ['tahun_ajaran' => '2029/2030', 'standar' => false])->assertCreated()->json('data.id_kaldik');
        $this->putJson("/api/kaldik/{$id}", [
            'ganjil_mulai' => '2029-07-16', 'ganjil_selesai' => '2029-12-14', 'genap_mulai' => '2030-01-07', 'genap_selesai' => '2030-01-25',
            'hari_sekolah' => [1, 2, 3, 4, 5], 'target_minggu' => 18,
        ])->assertOk();
        $this->postJson("/api/kaldik/{$id}/agenda", ['nama' => 'Asesmen sumatif', 'kategori' => 'ASESMEN_AKHIR', 'mulai' => '2030-01-14', 'selesai' => '2030-01-18'])->assertCreated();
        $this->postJson("/api/kaldik/{$id}/agenda", ['nama' => 'Libur khusus', 'kategori' => 'LIBUR_SEKOLAH', 'mulai' => '2030-01-21', 'selesai' => '2030-01-23'])->assertCreated();
        return $id;
    }

    public function test_draf_dari_data_yang_ada_dan_agenda_baku(): void
    {
        HariLibur::create(['tanggal' => '2030-01-01', 'nama' => 'Tahun Baru 2030', 'jenis' => 'NASIONAL']);
        Sanctum::actingAs($this->sekolah->kepsek);
        $res = $this->postJson('/api/kaldik', ['tahun_ajaran' => '2029/2030'])->assertCreated();
        $k = Kaldik::with('agenda')->find($res->json('data.id_kaldik'));
        $this->assertSame('DRAF', $k->status);
        $this->assertSame([1, 2, 3, 4, 5], $k->hari_sekolah);
        $this->assertTrue($k->agenda->contains(fn($g) => $g->nama === 'Tahun Baru 2030' && $g->kategori === 'LIBUR_NASIONAL' && $g->sumber === 'NASIONAL'));
        $this->assertTrue($k->agenda->contains(fn($g) => $g->kategori === 'MPLS' && $g->perlu_cek));
        $injil = $k->agenda->firstWhere('kategori', 'LIBUR_DAERAH');
        $this->assertSame('2030-02-05', $injil->mulai->format('Y-m-d'));
        $this->assertTrue($injil->perlu_cek);
        $this->assertTrue($k->agenda->contains(fn($g) => $g->kategori === 'LIBUR_SEMESTER'));

        // Draf belum berlaku: Sabtu masih hari sekolah, semester tidak berubah
        $this->assertNull(BukanHariMinggu::alasan(Carbon::parse('2030-01-12')));
        $this->assertNull(MasterPeriode::find('PER-T')->tanggal_mulai);
        $this->postJson('/api/kaldik', ['tahun_ajaran' => '2029/2030'])->assertStatus(422);
    }

    public function test_ringkasan_minggu_efektif(): void
    {
        $id = $this->drafSederhana();
        $r = $this->getJson("/api/kaldik/{$id}")->assertOk()->json('ringkasan.Genap');
        $this->assertSame(3, $r['jumlah_minggu']);
        $this->assertSame(1, $r['minggu_efektif']); // minggu 2 asesmen, minggu 3 tinggal 2 hari sekolah
        $this->assertSame(5 + 2, $r['hari_efektif']);
        $this->assertSame('Asesmen sumatif', $r['minggu'][1]['ditandai']);
        $this->assertTrue($r['kurang_target']);
    }

    public function test_hanya_kepsek_menetapkan_lalu_sistem_mengikuti(): void
    {
        $id = $this->drafSederhana();
        $this->postJson("/api/kaldik/{$id}/tetapkan", [])->assertForbidden();

        Sanctum::actingAs($this->sekolah->kepsek);
        $d = $this->getJson("/api/kaldik/{$id}/dampak")->assertOk();
        $this->assertContains('2030-01-21', array_column($d->json('libur_baru'), 'tanggal'));
        $this->assertContains('2030-01-12', array_column($d->json('libur_baru'), 'tanggal')); // Sabtu
        $this->postJson("/api/kaldik/{$id}/tetapkan", ['nomor_sk' => '421/01/SAP/2029'])->assertOk()->assertJsonPath('versi', 1);

        $p = MasterPeriode::find('PER-T');
        $this->assertSame('2030-01-07', $p->tanggal_mulai->format('Y-m-d'));
        $this->assertSame('2030-01-25', $p->tanggal_selesai->format('Y-m-d'));
        $this->assertSame([['mulai' => '2030-01-14', 'keterangan' => 'Asesmen sumatif']], $p->minggu_tidak_efektif);
        $this->assertSame(3, HariLibur::where('id_kaldik', $id)->whereBetween('tanggal', ['2030-01-21', '2030-01-23'])->count());
        $this->assertNotNull(BukanHariMinggu::alasan(Carbon::parse('2030-01-22')));
        $this->assertStringContainsString('Sabtu', BukanHariMinggu::alasan(Carbon::parse('2030-01-12')));
        $this->assertNull(BukanHariMinggu::alasan(Carbon::parse('2030-01-10')));
        // Promes membaca hasil sinkron dengan hitungan yang sama
        $this->assertSame(1, collect(app(ProgramAjarService::class)->kalender($p->fresh()))->where('efektif', true)->count());

        $k = Kaldik::find($id);
        $this->assertSame('DITETAPKAN', $k->status);
        $this->assertSame('421/01/SAP/2029', $k->riwayat()->first()->nomor_sk);
        $this->assertSame($this->sekolah->kepsek->name, $k->riwayat()->first()->penetap['akun']);
        $this->assertDatabaseHas('log_aktivitas', ['aksi' => 'TETAPKAN_KALDIK']);
        $this->postJson("/api/kaldik/{$id}/tetapkan", [])->assertStatus(422); // tidak ada perubahan
    }

    /** Akun punya tanda tangan digital Blok TTE dengan PIN 482915. */
    private function beriPin(\App\Models\User $u): void
    {
        \App\Models\TteProfil::create(['id_user' => $u->id, 'bentuk' => 'BLOK', 'pin_hash' => \Illuminate\Support\Facades\Hash::make('482915'), 'pin_diatur_pada' => now()]);
    }

    public function test_penetapan_dengan_pin_dan_stempel(): void
    {
        $id = $this->drafSederhana();
        $this->beriPin($this->sekolah->kepsek);
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->postJson("/api/kaldik/{$id}/tetapkan", ['pin' => '000001'])->assertUnprocessable();
        $this->assertSame(0, \App\Models\KaldikVersi::count());
        $this->postJson("/api/kaldik/{$id}/tetapkan", ['nomor_sk' => '421/01/SAP/2029', 'pin' => '482915'])->assertOk()->assertJsonPath('versi', 1);
        $t = \App\Models\TtePengesahan::first();
        $this->assertSame(['KALDIK', true], [$t->jenis, $t->stempel]);
        $this->assertStringContainsString('SK 421/01/SAP/2029', $t->judul);
        $this->assertSame($t->kode, $this->getJson("/api/kaldik/{$id}/ekspor?versi=1")->assertOk()->json('versi.tte.kode'));
    }

    public function test_revisi_wajib_alasan_dan_sistem_baru_berubah_setelah_ditetapkan(): void
    {
        $id = $this->drafSederhana();
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->postJson("/api/kaldik/{$id}/tetapkan", [])->assertOk();

        $libur = Kaldik::find($id)->agenda()->where('kategori', 'LIBUR_SEKOLAH')->first();
        $this->deleteJson("/api/kaldik-agenda/{$libur->id}")->assertOk();
        $this->assertSame('DIUBAH', Kaldik::find($id)->status);
        $this->assertNotNull(BukanHariMinggu::alasan(Carbon::parse('2030-01-22'))); // masih versi 1

        $this->postJson("/api/kaldik/{$id}/tetapkan", [])->assertStatus(422);
        $this->postJson("/api/kaldik/{$id}/tetapkan", ['alasan' => 'Libur khusus dibatalkan Dinas'])->assertOk()->assertJsonPath('versi', 2);
        $this->assertNull(BukanHariMinggu::alasan(Carbon::parse('2030-01-22')));
        $this->assertSame(0, HariLibur::whereBetween('tanggal', ['2030-01-21', '2030-01-23'])->count());
        $this->assertDatabaseHas('log_aktivitas', ['aksi' => 'REVISI_KALDIK']);
    }

    public function test_tanggal_berisi_nilai_tidak_bisa_menjadi_libur(): void
    {
        DB::table('trans_nilai')->insert(['id_nilai' => 'NIL-K1', 'id_siswa' => 'SIS-1', 'id_mapel' => 'MPL-A', 'id_periode' => 'PER-T', 'id_jenis' => 'JNS-T',
            'id_materi' => 'MTR-T', 'id_kelas' => 'KLS-A', 'nilai' => 80, 'tanggal' => '2030-01-22', 'created_at' => now(), 'updated_at' => now()]);
        $id = $this->drafSederhana();
        Sanctum::actingAs($this->sekolah->kepsek);
        $d = $this->getJson("/api/kaldik/{$id}/dampak")->assertOk();
        $this->assertSame(['2030-01-22'], array_column($d->json('menghalangi'), 'tanggal'));
        $this->postJson("/api/kaldik/{$id}/tetapkan", [])->assertStatus(422);
        $this->assertSame(0, Kaldik::find($id)->versi);
    }

    public function test_simulasi_geser_agenda_tanpa_menyimpan(): void
    {
        DB::table('trans_nilai')->insert(['id_nilai' => 'NIL-K2', 'id_siswa' => 'SIS-1', 'id_mapel' => 'MPL-A', 'id_periode' => 'PER-T', 'id_jenis' => 'JNS-T',
            'id_materi' => 'MTR-T', 'id_kelas' => 'KLS-A', 'nilai' => 80, 'tanggal' => '2030-01-08', 'created_at' => now(), 'updated_at' => now()]);
        $id = $this->drafSederhana();
        $libur = Kaldik::find($id)->agenda()->where('kategori', 'LIBUR_SEKOLAH')->first();

        // Geser libur khusus (21–23 Jan) ke 7–9 Jan: minggu 1 tinggal 2 hari, minggu 3 kembali penuh
        $r = $this->postJson("/api/kaldik/{$id}/simulasi", ['id' => $libur->id, 'mulai' => '2030-01-07', 'selesai' => '2030-01-09'])->assertOk();
        $this->assertSame(1, $r->json('semester.Genap.minggu_efektif_sebelum'));
        $this->assertSame(1, $r->json('semester.Genap.minggu_efektif_sesudah'));
        $this->assertSame(7, $r->json('semester.Genap.hari_efektif_sebelum'));
        $this->assertSame(7, $r->json('semester.Genap.hari_efektif_sesudah'));
        $this->assertSame(['2030-01-07', '2030-01-08', '2030-01-09'], array_column($r->json('libur_baru'), 'tanggal'));
        $this->assertSame(['2030-01-21', '2030-01-22', '2030-01-23'], array_column($r->json('kembali_sekolah'), 'tanggal'));
        $this->assertSame(['2030-01-08'], array_column($r->json('menghalangi'), 'tanggal'));
        $this->assertCount(2, $r->json('minggu_berubah'));
        // Tidak tersimpan
        $this->assertSame('2030-01-21', $libur->fresh()->mulai->format('Y-m-d'));

        // Agenda baru (asesmen) di minggu pertama: minggu itu jadi tidak efektif
        $r = $this->postJson("/api/kaldik/{$id}/simulasi", ['kategori' => 'ASESMEN_AKHIR', 'mulai' => '2030-01-07', 'selesai' => '2030-01-11'])->assertOk();
        $this->assertSame(0, $r->json('semester.Genap.minggu_efektif_sesudah'));
        $this->assertSame([], $r->json('libur_baru'));

        // Hapus libur: hari efektif bertambah
        $r = $this->postJson("/api/kaldik/{$id}/simulasi", ['id' => $libur->id, 'mulai' => '2030-01-21', 'selesai' => '2030-01-23', 'hapus' => true])->assertOk();
        $this->assertSame(10, $r->json('semester.Genap.hari_efektif_sesudah'));
        $this->assertSame(2, $r->json('semester.Genap.minggu_efektif_sesudah'));

        // Data per tanggal untuk penanda kalender; guru tidak boleh
        $this->assertSame(1, $this->getJson("/api/kaldik/{$id}/isi-tanggal")->assertOk()->json('data.2030-01-08.nilai'));
        $this->postJson("/api/kaldik/{$id}/simulasi", ['id' => 999999, 'mulai' => '2030-01-07', 'selesai' => '2030-01-09'])->assertNotFound();
        Sanctum::actingAs($this->sekolah->guruA);
        $this->getJson("/api/kaldik/{$id}/isi-tanggal")->assertForbidden();
    }

    public function test_ekspor_salinan_kerja_dan_versi_dengan_penetap_beku(): void
    {
        \App\Models\SchoolSetting::query()->delete();
        \App\Models\SchoolSetting::create(['nama_sekolah' => 'SD Uji', 'nama_kepsek' => 'Kepsek Lama', 'nip_kepsek' => '197001012000011001', 'tampilkan_nip' => true]);
        $id = $this->drafSederhana();

        // Salinan kerja (draf): ringkasan, agenda urut tanggal, belum ada versi
        $d = $this->getJson("/api/kaldik/{$id}/ekspor")->assertOk();
        $this->assertSame('DRAF', $d->json('status'));
        $this->assertNull($d->json('versi'));
        $this->assertSame(['Asesmen sumatif', 'Libur khusus'], array_column($d->json('agenda'), 'nama'));
        $this->assertSame(1, $d->json('ringkasan.Genap.minggu_efektif'));
        $this->assertSame('2030-01-07', $d->json('kaldik.genap_mulai'));

        Sanctum::actingAs($this->sekolah->kepsek);
        $this->postJson("/api/kaldik/{$id}/tetapkan", ['nomor_sk' => 'SK-1'])->assertOk();

        // Kepala sekolah berganti dan salinan kerja direvisi: versi 1 tetap memakai penetap & isi saat itu
        \App\Models\SchoolSetting::first()->update(['nama_kepsek' => 'Kepsek Baru']);
        $libur = Kaldik::find($id)->agenda()->where('kategori', 'LIBUR_SEKOLAH')->first();
        $this->deleteJson("/api/kaldik-agenda/{$libur->id}")->assertOk();

        Sanctum::actingAs($this->sekolah->guruA); // semua akun boleh mengunduh Kaldik
        $v = $this->getJson("/api/kaldik/{$id}/ekspor?versi=1")->assertOk();
        $this->assertSame('DITETAPKAN', $v->json('status'));
        $this->assertSame('Kepsek Lama', $v->json('versi.penetap.nama'));
        $this->assertSame('197001012000011001', $v->json('versi.penetap.nip'));
        $this->assertSame('SK-1', $v->json('versi.nomor_sk'));
        $this->assertCount(2, $v->json('agenda'));
        $this->assertSame(1, $v->json('ringkasan.Genap.minggu_efektif'));

        $w = $this->getJson("/api/kaldik/{$id}/ekspor")->assertOk();
        $this->assertSame('DIUBAH', $w->json('status'));
        $this->assertCount(1, $w->json('agenda'));
        $this->assertSame(1, $w->json('versi_berlaku'));
        $this->getJson("/api/kaldik/{$id}/ekspor?versi=9")->assertNotFound();
    }

    public function test_salin_ke_tahun_berikutnya_dari_versi_berlaku(): void
    {
        $id = $this->drafSederhana();
        $this->postJson("/api/kaldik/{$id}/agenda", ['nama' => 'Hari Kemerdekaan RI', 'kategori' => 'LIBUR_NASIONAL', 'mulai' => '2029-08-17'])->assertCreated();
        $this->postJson("/api/kaldik/{$id}/agenda", ['nama' => 'Idul Fitri', 'kategori' => 'LIBUR_NASIONAL', 'mulai' => '2030-03-05', 'selesai' => '2030-03-06'])->assertCreated();
        $this->postJson("/api/kaldik/{$id}/agenda", ['nama' => 'Nyepi', 'kategori' => 'LIBUR_NASIONAL', 'mulai' => '2030-03-12'])->assertCreated();
        $this->postJson("/api/kaldik/{$id}/agenda", ['nama' => 'Hari Guru Nasional', 'kategori' => 'PERINGATAN', 'mulai' => '2029-11-26'])->assertCreated();
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->postJson("/api/kaldik/{$id}/tetapkan", [])->assertOk();
        // Perubahan sesudah penetapan tidak ikut disalin (sumber = versi yang berlaku)
        $this->postJson("/api/kaldik/{$id}/agenda", ['nama' => 'Rapat belum tetap', 'kategori' => 'RAPAT', 'mulai' => '2030-02-04'])->assertCreated();
        // Hari libur tahun tujuan yang sudah ada di menu Hari Libur diutamakan
        HariLibur::create(['tanggal' => '2031-03-24', 'nama' => 'Idul Fitri', 'jenis' => 'NASIONAL']);

        Sanctum::actingAs($this->sekolah->guruA);
        $this->postJson("/api/kaldik/{$id}/salin", ['tahun_ajaran' => '2030/2031'])->assertForbidden();
        Sanctum::actingAs($this->sekolah->admin);
        $this->postJson("/api/kaldik/{$id}/salin", ['tahun_ajaran' => '2028/2029'])->assertStatus(422);
        $this->postJson("/api/kaldik/{$id}/salin", ['tahun_ajaran' => '2030/2031'])->assertCreated()->assertJsonPath('data.id_kaldik', 'KDK-2030-2031');

        $k = Kaldik::with('agenda')->find('KDK-2030-2031');
        $this->assertSame('DRAF', $k->status);
        $this->assertSame(0, $k->versi);
        // 52 minggu: Senin tetap Senin
        $this->assertSame('2030-07-15', $k->ganjil_mulai->format('Y-m-d'));
        $this->assertSame('2031-01-06', $k->genap_mulai->format('Y-m-d'));
        $g = fn($nama) => $k->agenda->firstWhere('nama', $nama);
        $this->assertSame('2031-01-13', $g('Asesmen sumatif')->mulai->format('Y-m-d'));
        $this->assertTrue($g('Asesmen sumatif')->perlu_cek);
        $this->assertSame('2030-08-17', $g('Hari Kemerdekaan RI')->mulai->format('Y-m-d')); // tanggal tetap
        $this->assertFalse($g('Hari Kemerdekaan RI')->perlu_cek);
        $this->assertSame('2030-11-26', $g('Hari Guru Nasional')->mulai->format('Y-m-d'));
        $this->assertSame('2031-03-12', $g('Nyepi')->mulai->format('Y-m-d')); // libur bergerak: ditandai
        $this->assertTrue($g('Nyepi')->perlu_cek);
        $this->assertStringContainsString('SKB 3 Menteri', $g('Nyepi')->keterangan);
        $this->assertSame(1, $k->agenda->where('nama', 'Idul Fitri')->count());
        $this->assertSame('2031-03-24', $g('Idul Fitri')->mulai->format('Y-m-d')); // dari Hari Libur, bukan salinan
        $this->assertNull($g('Rapat belum tetap'));
        $this->assertStringContainsString('versi 1', $k->catatan);
        $this->assertDatabaseHas('log_aktivitas', ['aksi' => 'SALIN_KALDIK']);
        $this->postJson("/api/kaldik/{$id}/salin", ['tahun_ajaran' => '2030/2031'])->assertStatus(422);
    }

    public function test_portal_hanya_melihat_versi_berlaku(): void
    {
        $id = $this->drafSederhana();
        Sanctum::actingAs($this->sekolah->siswa);
        $this->assertSame([], $this->getJson('/api/kaldik')->assertOk()->json('data'));
        $this->assertNull($this->getJson('/api/kaldik/berlaku?tahun=2029/2030')->assertOk()->json('data'));
        $this->getJson("/api/kaldik/{$id}")->assertForbidden();

        Sanctum::actingAs($this->sekolah->kepsek);
        $this->postJson("/api/kaldik/{$id}/tetapkan", ['nomor_sk' => 'SK-9'])->assertOk();
        $this->postJson("/api/kaldik/{$id}/agenda", ['nama' => 'Draf baru', 'kategori' => 'RAPAT', 'mulai' => '2030-01-09'])->assertCreated();

        Sanctum::actingAs($this->sekolah->siswa);
        $this->assertCount(1, $this->getJson('/api/kaldik')->json('data'));
        $b = $this->getJson('/api/kaldik/berlaku')->assertOk(); // tahun ajaran aktif = 2029/2030
        $this->assertSame(1, $b->json('data.versi.versi'));
        $this->assertSame('SK-9', $b->json('data.versi.nomor_sk'));
        $this->assertNotContains('Draf baru', array_column($b->json('data.agenda'), 'nama'));
        $this->assertSame(1, $b->json('data.ringkasan.Genap.minggu_efektif'));
        $this->getJson("/api/kaldik/{$id}/ekspor")->assertForbidden();
        $this->getJson("/api/kaldik/{$id}/ekspor?versi=1")->assertOk();
        $this->getJson("/api/kaldik/{$id}")->assertForbidden();
    }

    public function test_notifikasi_kaldik(): void
    {
        $id = $this->drafSederhana();
        $jenis = fn() => array_column($this->getJson('/api/notifikasi')->assertOk()->json('data'), 'jenis');
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->assertContains('kaldik-belum-tetap', $jenis());

        Carbon::setTestNow(Carbon::parse('2030-01-16 08:00', config('app.zona_sekolah')));
        try {
            $this->postJson("/api/kaldik/{$id}/tetapkan", [])->assertOk();
            $this->assertNotContains('kaldik-belum-tetap', $jenis());

            // Orang tua/siswa: Kaldik ditetapkan + libur khusus 21–23 Januari dalam 7 hari ke depan
            Sanctum::actingAs($this->sekolah->siswa);
            $n = collect($this->getJson('/api/notifikasi')->json('data'))->keyBy('jenis');
            $this->assertSame('Kalender Akademik 2029/2030 sudah ditetapkan', $n['kaldik-tetap']['judul']);
            $this->assertStringStartsWith('/dashboard/portal?tab=kalender', $n['kaldik-tetap']['tautan']);
            $this->assertStringContainsString('Libur khusus', $n['kaldik-agenda']['judul']);
            $this->assertStringContainsString('Sekolah libur', $n['kaldik-agenda']['pesan']);

            // Revisi: notifikasi baru (kunci berbeda) untuk semua akun, staf ditautkan ke halaman Kaldik
            Sanctum::actingAs($this->sekolah->kepsek);
            $libur = Kaldik::find($id)->agenda()->where('kategori', 'LIBUR_SEKOLAH')->first();
            $this->deleteJson("/api/kaldik-agenda/{$libur->id}")->assertOk();
            $this->assertContains('kaldik-belum-tetap', $jenis());
            $this->postJson("/api/kaldik/{$id}/tetapkan", ['alasan' => 'Libur khusus dibatalkan'])->assertOk();
            Sanctum::actingAs($this->sekolah->guruA);
            $n = collect($this->getJson('/api/notifikasi')->json('data'))->keyBy('jenis');
            $this->assertSame('Kalender Akademik 2029/2030 direvisi (versi 2)', $n['kaldik-tetap']['judul']);
            $this->assertStringContainsString('Libur khusus dibatalkan', $n['kaldik-tetap']['pesan']);
            $this->assertSame('/dashboard/kaldik?tahun=2029%2F2030', $n['kaldik-tetap']['tautan']);
            $this->assertFalse(isset($n['kaldik-agenda'])); // libur sudah dihapus

            // Admin, mulai April: Kaldik tahun ajaran berikutnya belum ada
            Carbon::setTestNow(Carbon::parse('2030-04-02 08:00', config('app.zona_sekolah')));
            Sanctum::actingAs($this->sekolah->admin);
            $this->assertContains('kaldik-tahun-depan', $jenis());
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_penyunting_lama_mengikuti_kaldik(): void
    {
        $id = $this->drafSederhana();
        // Tahun ajaran yang punya Kaldik (meski draf): hari libur diatur di Kaldik
        $this->postJson('/api/hari-libur', ['tanggal' => '2030-03-04', 'nama' => 'Libur', 'jenis' => 'SEKOLAH'])->assertStatus(409);
        $this->postJson('/api/hari-libur', ['tanggal' => '2031-03-04', 'nama' => 'Libur', 'jenis' => 'SEKOLAH'])->assertCreated();

        Sanctum::actingAs($this->sekolah->kepsek);
        $this->putJson('/api/program-ajar/kalender/PER-T', ['tanggal_mulai' => '2030-01-07', 'tanggal_selesai' => '2030-06-20'])->assertOk(); // belum ditetapkan
        $this->postJson("/api/kaldik/{$id}/tetapkan", [])->assertOk();
        $this->putJson('/api/program-ajar/kalender/PER-T', ['tanggal_mulai' => '2030-01-07', 'tanggal_selesai' => '2030-06-20'])->assertStatus(409);
        $this->assertTrue(collect($this->getJson('/api/program-ajar/referensi')->json('periode'))->firstWhere('id_periode', 'PER-T')['kaldik']);

        // Menu Semester: tanggal tetap mengikuti Kaldik
        Sanctum::actingAs($this->sekolah->admin);
        $this->putJson('/api/periodes/PER-T', ['tahun_ajaran' => '2029/2030', 'semester' => 'Genap', 'status_aktif' => 'AKTIF', 'tanggal_mulai' => '2030-02-01', 'tanggal_selesai' => '2030-06-01'])->assertOk();
        $this->assertSame('2030-01-07', MasterPeriode::find('PER-T')->tanggal_mulai->format('Y-m-d'));
    }

    public function test_semester_terkunci_dilewati_sinkron(): void
    {
        $id = $this->drafSederhana();
        MasterPeriode::where('id_periode', 'PER-T')->update(['terkunci' => true, 'tanggal_mulai' => '2030-01-06', 'tanggal_selesai' => '2030-06-20']);
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->postJson("/api/kaldik/{$id}/tetapkan", [])->assertOk();
        $p = MasterPeriode::find('PER-T');
        $this->assertSame('2030-01-06', $p->tanggal_mulai->format('Y-m-d'));
        $this->assertSame(0, HariLibur::whereBetween('tanggal', ['2030-01-21', '2030-01-23'])->count());
    }
}
