<?php

namespace Tests\Feature;

use App\Models\MasterPeriode;
use App\Models\Supervisi;
use App\Models\TransJadwal;
use App\Models\TteProfil;
use App\Models\TtePengesahan;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Supervisi akademik: jadwal oleh kepala sekolah, supervisor guru senior, pra-observasi, hasil tersembunyi, nilai & predikat, refleksi, TTE, instrumen. */
class SupervisiTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private function png(): UploadedFile
    {
        $potongan = fn(string $j, string $isi) => pack('N', strlen($isi)) . $j . $isi . pack('N', crc32($j . $isi));
        $png = "\x89PNG\r\n\x1a\n" . $potongan('IHDR', pack('NNCCCCC', 20, 20, 8, 2, 0, 0, 0)) . $potongan('IDAT', gzcompress(str_repeat("\0" . str_repeat("\x40\x80\xc0", 20), 20))) . $potongan('IEND', '');
        return UploadedFile::fake()->createWithContent('bukti.png', $png);
    }

    private function pin(User $u): void
    {
        TteProfil::create(['id_user' => $u->id, 'bentuk' => 'BLOK', 'pin_hash' => Hash::make('482915'), 'pin_diatur_pada' => now()]);
    }

    /** Skor semua butir instrumen dengan satu nilai, kecuali butir pertama. */
    private function skorSemua(array $instrumen, int $nilai, ?int $pertama = null): array
    {
        $skor = [];
        foreach ($instrumen as $ins) foreach ($ins['butir'] as $i => $b) $skor[$ins['kode']][$b['kode']] = $i === 0 && $pertama ? $pertama : $nilai;
        return $skor;
    }

    public function test_alur_supervisi_dari_jadwal_sampai_tanda_tangan(): void
    {
        Storage::fake('local');
        $this->buatSekolah();
        $s = $this->sekolah;
        TransJadwal::unguarded(fn() => TransJadwal::create(['id_jadwal' => 'JDW-S', 'id_guru' => 'GR-A', 'id_mapel' => 'MPL-A', 'id_kelas' => 'KLS-A', 'id_periode' => 'PER-T',
            'mulai' => '2030-03-05 08:00:00', 'selesai' => '2030-03-05 09:10:00', 'status_sesi' => 'Menunggu']));

        // Hanya kepala sekolah yang menjadwalkan; admin & guru ditolak
        Sanctum::actingAs($s->admin);
        $this->postJson('/api/supervisi', ['id_guru' => 'GR-A', 'id_supervisor' => $s->guruB->id, 'tanggal' => '2030-03-05'])->assertForbidden();
        Sanctum::actingAs($s->guruB);
        $this->postJson('/api/supervisi', ['id_guru' => 'GR-A', 'id_supervisor' => $s->guruB->id, 'tanggal' => '2030-03-05'])->assertForbidden();

        Sanctum::actingAs($s->kepsek);
        $this->getJson('/api/supervisi/sesi?id_guru=GR-A&tanggal=2030-03-05')->assertOk()->assertJsonPath('data.0.id_jadwal', 'JDW-S')->assertJsonPath('data.0.jam_mulai', '08:00');
        // Guru tidak menyupervisi dirinya sendiri; supervisor harus kepala sekolah/guru
        $this->postJson('/api/supervisi', ['id_guru' => 'GR-A', 'id_supervisor' => $s->guruA->id, 'tanggal' => '2030-03-05'])->assertStatus(422);
        $this->postJson('/api/supervisi', ['id_guru' => 'GR-A', 'id_supervisor' => $s->admin->id, 'tanggal' => '2030-03-05'])->assertStatus(422);
        // Sesi lain guru → ditolak
        $id = $this->postJson('/api/supervisi', ['id_guru' => 'GR-A', 'id_supervisor' => $s->guruB->id, 'tanggal' => '2030-03-01', 'id_jadwal' => 'JDW-S'])
            ->assertCreated()->json('data.id');
        $sv = Supervisi::find($id);
        $this->assertSame('2030-03-05', $sv->tanggal->format('Y-m-d')); // tanggal & jam mengikuti sesi jadwal
        $this->assertSame('08:00', $sv->jam_mulai);
        $this->assertSame('KLS-A', $sv->id_kelas);
        $this->assertCount(3, $sv->instrumen);
        // Supervisi lain (guru B oleh kepala sekolah) tidak terlihat oleh guru A
        $lain = $this->postJson('/api/supervisi', ['id_guru' => 'GR-B', 'id_supervisor' => $s->kepsek->id, 'tanggal' => '2030-03-06', 'instrumen' => ['OBSERVASI']])->assertCreated()->json('data.id');

        // Kepala sekolah mengubah instrumen: supervisi yang sudah dijadwalkan tetap memakai butir lama
        $this->putJson('/api/supervisi/instrumen/PASCA', ['nama' => 'Refleksi', 'butir' => [['kelompok' => 'Refleksi', 'uraian' => 'Butir tunggal']]])->assertOk();
        $this->assertCount(4, Supervisi::find($id)->instrumen[2]['butir']);
        $this->putJson('/api/supervisi/instrumen/PASCA', ['bawaan' => true])->assertOk()->assertJsonPath('data.nama', 'Pasca-Observasi dan Refleksi');
        Sanctum::actingAs($s->guruB);
        $this->putJson('/api/supervisi/instrumen/PASCA', ['nama' => 'X', 'butir' => [['kelompok' => 'A', 'uraian' => 'B']]])->assertForbidden();

        // Guru A: melihat supervisinya saja, mengisi pra-observasi; belum boleh menilai
        Sanctum::actingAs($s->guruA);
        $this->getJson('/api/supervisi')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $id);
        $this->getJson("/api/supervisi/{$lain}")->assertForbidden();
        $this->putJson("/api/supervisi/{$id}/pra", ['tujuan' => 'Siswa membandingkan pecahan', 'fokus' => 'Diferensiasi'])->assertOk();
        $this->putJson("/api/supervisi/{$id}/penilaian", ['skor' => []])->assertForbidden();

        // Supervisor (guru B): skor tidak sah ditolak, simpan sebagian, foto bukti, selesai butuh semua butir + kesimpulan
        Sanctum::actingAs($s->guruB);
        $this->getJson("/api/supervisi/{$id}")->assertOk()->assertJsonPath('data.pra.tujuan', 'Siswa membandingkan pecahan')->assertJsonPath('data.peran.menilai', true);
        $ins = $sv->instrumen;
        $this->putJson("/api/supervisi/{$id}/penilaian", ['skor' => ['OBSERVASI' => ['OB1' => 5]]])->assertStatus(422);
        $this->putJson("/api/supervisi/{$id}/penilaian", ['skor' => ['OBSERVASI' => ['OB1' => 4, 'ZZ9' => 1]], 'catatan' => ['OBSERVASI' => 'Pembukaan menarik']])->assertOk()
            ->assertJsonPath('nilai', null);
        $this->post("/api/supervisi/{$id}/foto", ['berkas' => $this->png()], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('jumlah_foto', 1);
        $this->putJson("/api/supervisi/{$id}/penilaian", ['skor' => $this->skorSemua($ins, 3), 'selesai' => true])->assertStatus(422); // kesimpulan kosong

        // Guru A belum melihat skor & foto sebelum selesai
        Sanctum::actingAs($s->guruA);
        $this->getJson("/api/supervisi/{$id}")->assertOk()->assertJsonPath('data.skor', null)->assertJsonPath('data.nilai', null)->assertJsonPath('data.hasil_terbuka', false);
        $this->get("/api/supervisi/{$id}/foto/0")->assertForbidden();
        $this->putJson("/api/supervisi/{$id}/refleksi", ['refleksi' => 'Terlalu cepat'])->assertStatus(422);

        // Selesai: TM 10 butir semua 3 → 75; OB 14 butir (1 butir 4, sisanya 3) → 76,79; PO 4 butir 4 → 100. Rata-rata 83,93 → Baik
        Sanctum::actingAs($s->guruB);
        $skor = $this->skorSemua($ins, 3);
        $skor['OBSERVASI']['OB1'] = 4;
        $skor['PASCA'] = array_fill_keys(array_column($ins[2]['butir'], 'kode'), 4);
        $this->putJson("/api/supervisi/{$id}/penilaian", ['skor' => $skor, 'catatan' => ['OBSERVASI' => 'Pembukaan menarik'],
            'kekuatan' => 'Apersepsi kontekstual', 'perbaikan' => 'Manajemen waktu', 'rekomendasi' => 'Coaching diferensiasi', 'selesai' => true])
            ->assertOk()->assertJsonPath('predikat', 'Baik')->assertJsonPath('nilai', 83.93);
        $this->putJson("/api/supervisi/{$id}/penilaian", ['skor' => $skor])->assertStatus(422); // terkunci setelah selesai

        // Guru A: hasil terbuka, refleksi, lalu tanda tangan
        $this->pin($s->guruA);
        $this->pin($s->guruB);
        Sanctum::actingAs($s->guruA);
        $this->getJson("/api/supervisi/{$id}")->assertOk()->assertJsonPath('data.predikat', 'Baik')->assertJsonPath('data.skor.OBSERVASI.OB1', 4)
            ->assertJsonPath('data.diisi_oleh.id_guru', 'GR-B');
        $this->get("/api/supervisi/{$id}/foto/0")->assertOk();
        $this->postJson("/api/supervisi/{$id}/tandatangan", ['pin' => '482915'])->assertStatus(422); // refleksi belum ditulis
        $this->putJson("/api/supervisi/{$id}/refleksi", ['refleksi' => 'Saya akan membagi waktu kegiatan inti lebih rapi.'])->assertOk();
        $this->postJson("/api/supervisi/{$id}/tandatangan", ['pin' => '000000'])->assertStatus(422);
        $this->postJson("/api/supervisi/{$id}/tandatangan", ['pin' => '482915'])->assertOk()->assertJsonPath('data.jabatan', 'Guru yang Disupervisi');
        $this->putJson("/api/supervisi/{$id}/refleksi", ['refleksi' => 'ubah'])->assertStatus(422); // terkunci setelah tanda tangan

        Sanctum::actingAs($s->guruB);
        $this->postJson("/api/supervisi/{$id}/tandatangan", ['pin' => '482915'])->assertOk()->assertJsonPath('data.jabatan', 'Supervisor');
        $this->postJson("/api/supervisi/{$id}/tandatangan", ['pin' => '482915'])->assertStatus(422);
        $this->getJson("/api/supervisi/{$id}")->assertJsonPath('data.ttd_guru', true)->assertJsonPath('data.ttd_supervisor', true);

        // Peninjau melihat tetapi tidak mengubah; yang selesai tidak bisa dihapus; buka kembali mencabut TTE
        $wakakur = User::create(['name' => 'Wakakur', 'username' => 'wk_' . uniqid(), 'password' => 'rahasia123', 'role' => 'wakakur', 'aktif' => true]);
        Sanctum::actingAs($wakakur);
        $this->getJson('/api/supervisi')->assertOk()->assertJsonCount(2, 'data');
        $this->postJson("/api/supervisi/{$id}/buka", ['alasan' => 'x'])->assertForbidden();
        Sanctum::actingAs($s->kepsek);
        $this->deleteJson("/api/supervisi/{$id}")->assertStatus(422);
        $this->postJson("/api/supervisi/{$id}/buka", ['alasan' => 'Skor OB5 perlu ditinjau'])->assertOk();
        $this->assertSame(2, TtePengesahan::where('jenis', 'SUPERVISI')->whereNotNull('dicabut_pada')->count());
        $this->assertSame('DIJADWALKAN', Supervisi::find($id)->status);
        $this->deleteJson("/api/supervisi/{$lain}")->assertOk();

        // Semester dikunci: kepala sekolah tidak bisa mengubah
        MasterPeriode::where('id_periode', 'PER-T')->update(['terkunci' => true]);
        $this->putJson("/api/supervisi/{$id}", ['id_guru' => 'GR-A', 'id_supervisor' => $s->guruB->id, 'tanggal' => '2030-03-07'])->assertStatus(423);
    }

    public function test_hitung_predikat(): void
    {
        $this->assertSame('Amat Baik', \App\Services\SupervisiService::predikat(91));
        $this->assertSame('Baik', \App\Services\SupervisiService::predikat(90.99));
        $this->assertSame('Cukup', \App\Services\SupervisiService::predikat(71));
        $this->assertSame('Kurang', \App\Services\SupervisiService::predikat(70.99));
        $h = \App\Services\SupervisiService::hitung([['kode' => 'A', 'butir' => [['kode' => 'A1'], ['kode' => 'A2']]], ['kode' => 'B', 'butir' => [['kode' => 'B1']]]], ['A' => ['A1' => 4, 'A2' => 2]]);
        $this->assertEquals(75, $h['per']['A']);
        $this->assertNull($h['per']['B']);
        $this->assertSame(['B' => 1], $h['kurang']);
        $this->assertEquals(75, $h['nilai']);
    }
}
