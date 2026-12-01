<?php

namespace Tests\Feature;

use App\Models\Subject;
use App\Models\TransRaporCetak;
use App\Models\TransRaporTerbit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Kelompok mapel (Mata Pelajaran Umum / Muatan Lokal) dan riwayat cetak rapor per siswa: dicatat dari Pusat Rapor dan portal,
 * ringkasan untuk kartu, daftar lengkap untuk admin/kepala sekolah (semua kelas) dan wali kelas (kelas binaan saja).
 */
class RaporCetakTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    public function test_kelompok_mapel_dinormalkan(): void
    {
        $this->buatSekolah();
        Sanctum::actingAs($this->sekolah->admin);
        $this->postJson('/api/subjects', ['nama_mapel' => 'Komsos', 'kelompok' => 'mulok', 'nama_rapor' => ' Komunitas Sosial (Komsos) '])->assertOk();
        $this->postJson('/api/subjects', ['nama_mapel' => 'IPAS', 'kelompok' => 'Wajib'])->assertOk();
        $this->assertSame(['Muatan Lokal', 'Komunitas Sosial (Komsos)'], array_values(Subject::where('nama_mapel', 'Komsos')->first(['kelompok', 'nama_rapor'])->only(['kelompok', 'nama_rapor'])));
        $this->assertSame('Mata Pelajaran Umum', Subject::where('nama_mapel', 'IPAS')->value('kelompok'));
        $this->getJson('/api/rapor/data?id_kelas=KLS-A&id_periode=PER-T')->assertOk()
            ->assertJsonFragment(['nama_mapel' => 'Komsos', 'nama_rapor' => 'Komunitas Sosial (Komsos)', 'kelompok' => 'Muatan Lokal']);
    }

    public function test_riwayat_cetak_rapor(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;
        $t = TransRaporTerbit::create([
            'id_siswa' => 'SIS-1', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T', 'versi' => 2, 'kode_verifikasi' => 'KODEUJI123', 'status' => 'BERLAKU',
            'mode_kalkulasi' => '2', 'tanggal_rapor' => '2030-06-20', 'ringkasan' => [], 'sidik' => str_repeat('a', 64),
            'nama_wali' => 'Bu Wali', 'diterbitkan_pada' => now()->subDay(), 'nama_kepsek' => 'Ibu Kepala', 'disahkan_pada' => now(),
        ]);

        // Wali kelas mencetak rapor resmi kelasnya; tidak boleh mencatat untuk kelas lain
        Sanctum::actingAs($s->guruA);
        $this->postJson('/api/rapor/cetak', ['id_siswa' => 'SIS-1', 'id_periode' => 'PER-T', 'id_terbit' => $t->id, 'jenis_dokumen' => 'lengkap'])->assertOk()
            ->assertJsonPath('data.jumlah', 1)->assertJsonPath('data.terakhir_versi', 2)->assertJsonPath('data.terakhir_resmi', true);
        $this->postJson('/api/rapor/cetak', ['id_siswa' => 'SIS-4', 'id_periode' => 'PER-T'])->assertForbidden();
        // id_terbit milik siswa lain dicatat sebagai rapor sementara
        $this->postJson('/api/rapor/cetak', ['id_siswa' => 'SIS-2', 'id_periode' => 'PER-T', 'id_terbit' => $t->id])->assertOk()->assertJsonPath('data.terakhir_resmi', false);
        $this->assertSame('CETAK_RAPOR', \App\Models\LogAktivitas::latest('id')->value('aksi'));

        // Portal siswa: hanya rapornya sendiri, tercatat sebagai PORTAL
        Sanctum::actingAs($s->siswa);
        $this->postJson('/api/portal/rapor/cetak', ['id_siswa' => 'SIS-1', 'id_periode' => 'PER-T', 'id_terbit' => $t->id])->assertOk()->assertJsonPath('data.jumlah', 2);
        $this->postJson('/api/portal/rapor/cetak', ['id_siswa' => 'SIS-2', 'id_periode' => 'PER-T'])->assertForbidden();
        $this->getJson('/api/rapor/cetak?id_periode=PER-T')->assertForbidden();
        $this->assertSame('PORTAL', TransRaporCetak::latest('id')->value('sumber'));

        // Ringkasan kartu & daftar untuk wali kelas (kelas binaan saja)
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/rapor/cetak/ringkas?id_siswa=SIS-1&id_periode=PER-T')->assertOk()->assertJsonPath('data.jumlah', 2)->assertJsonPath('data.terakhir_oleh', $s->siswa->name);
        $r = $this->getJson('/api/rapor/cetak?id_periode=PER-T')->assertOk()->json();
        $this->assertSame(['KLS-A'], collect($r['ringkasan'])->pluck('id_kelas')->unique()->values()->all());
        $this->assertSame([3, 2], [$r['total']['cetak'], $r['total']['siswa_dicetak']]);
        $baris = collect($r['daftar'])->firstWhere('sumber', 'PORTAL');
        $this->assertSame([true, 2, 'KODEUJI123', 'Bu Wali', 'Ibu Kepala'], [$baris['resmi'], $baris['versi'], $baris['kode_verifikasi'], $baris['nama_wali'], $baris['nama_kepsek']]);
        $this->getJson('/api/rapor/cetak?id_periode=PER-T&id_kelas=KLS-B')->assertForbidden();
        $this->getJson('/api/rapor/cetak/ringkas?id_siswa=SIS-4&id_periode=PER-T')->assertForbidden();

        // Kepala sekolah: semua kelas, saring per siswa dan tanggal
        Sanctum::actingAs($s->kepsek);
        $k = $this->getJson('/api/rapor/cetak?id_periode=PER-T')->assertOk()->json();
        $this->assertContains('KLS-B', collect($k['ringkasan'])->pluck('id_kelas')->all());
        $this->getJson('/api/rapor/cetak?id_periode=PER-T&id_siswa=SIS-1')->assertJsonPath('total.cetak', 2)->assertJsonCount(1, 'ringkasan');
        $this->getJson('/api/rapor/cetak?id_periode=PER-T&dari=2099-01-01')->assertJsonPath('total.cetak', 0);
    }
}
