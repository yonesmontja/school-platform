<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\SitusDemo;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Situs uji coba demo.saprapor.com.
 * - Di situs demo: login pertama akun penguji memulai 7×24 jam; lewat batas → login & API ditolak; MCP ditutup;
 *   HTTP keluar hanya ke penyedia AI dengan batas harian.
 * - Di situs asli: Admin mengaktifkan (basis data demo dibuat ulang dari templat, sandi baru), memperpanjang,
 *   mengakhiri; penjadwal mengakhiri otomatis. Tes memakai basis data school_platform_demo_uji(_awal) sendiri.
 */
class SitusDemoTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private function tabelStatus(string $status = 'SIAP', array $isi = []): void
    {
        Schema::create('demo_status', function (Blueprint $t) {
            $t->unsignedSmallInteger('id')->primary();
            $t->string('status', 12)->default('BELUM');
            $t->string('akun_utama', 60)->default('catrina');
            $t->timestamp('templat_dibuat')->nullable();
            $t->timestamp('diaktifkan_pada')->nullable();
            $t->timestamp('mulai_pada')->nullable();
            $t->timestamp('berakhir_pada')->nullable();
            $t->timestamp('selesai_pada')->nullable();
            $t->unsignedSmallInteger('jam_uji')->default(168);
            $t->unsignedSmallInteger('batas_ai_harian')->default(30);
            $t->timestamps();
        });
        DB::table('demo_status')->insert($isi + ['id' => 1, 'status' => $status]);
    }

    private function akunPenguji(): User
    {
        return User::create(['name' => 'Bu Catrina', 'username' => 'catrina', 'password' => 'Uji-coba-123', 'role' => 'admin', 'aktif' => true]);
    }

    public function test_di_situs_asli_status_demo_false_dan_login_biasa(): void
    {
        $this->getJson('/api/demo/status')->assertOk()->assertJsonPath('data.demo', false);
        $this->akunPenguji();
        $this->postJson('/api/login', ['login' => 'catrina', 'password' => 'Uji-coba-123'])->assertOk();
    }

    public function test_login_pertama_penguji_memulai_hitungan_dan_berakhir_setelah_168_jam(): void
    {
        config(['app.situs_demo' => true]);
        $this->buatSekolah();
        $this->tabelStatus('SIAP');
        $this->akunPenguji();

        // Akun contoh lain login dulu: hitungan belum mulai
        $this->sekolah->guruA->update(['password' => 'rahasia123']);
        $this->postJson('/api/login', ['login' => $this->sekolah->guruA->username, 'password' => 'rahasia123'])->assertOk();
        $this->assertSame('SIAP', DB::table('demo_status')->value('status'));

        $this->travelTo(now()->setTime(9, 0));
        $token = $this->postJson('/api/login', ['login' => 'catrina', 'password' => 'Uji-coba-123'])->assertOk()->json('access_token');
        $s = DB::table('demo_status')->first();
        $this->assertSame('BERJALAN', $s->status);
        $this->assertEquals(now()->addHours(168)->toDateTimeString(), \Carbon\Carbon::parse($s->berakhir_pada)->toDateTimeString());

        $this->getJson('/api/demo/status')->assertOk()
            ->assertJsonPath('data.demo', true)->assertJsonPath('data.status', 'BERJALAN')->assertJsonPath('data.sisa_detik', 168 * 3600);
        $this->withToken($token)->getJson('/api/me')->assertOk();
        // Server MCP & kendali uji coba tidak ada di situs demo
        $this->withToken($token)->getJson('/api/asisten/mcp')->assertNotFound();
        $this->withToken($token)->getJson('/api/uji-coba')->assertNotFound();

        // Login kedua tidak menggeser batas waktu
        $this->travel(3)->days();
        $this->postJson('/api/login', ['login' => 'catrina', 'password' => 'Uji-coba-123'])->assertOk();
        $this->assertEquals($s->berakhir_pada, DB::table('demo_status')->value('berakhir_pada'));

        // Lewat 7×24 jam: API & login ditolak dengan pesan yang jelas
        $this->travelTo(\Carbon\Carbon::parse($s->berakhir_pada)->addMinute());
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/me')->assertForbidden()->assertJsonPath('uji_coba_berakhir', true);
        $this->postJson('/api/login', ['login' => 'catrina', 'password' => 'Uji-coba-123'])
            ->assertUnprocessable()->assertJsonFragment(['Masa uji coba sudah berakhir dan data uji coba sudah dihapus. Terima kasih telah mencoba SAPrapor.']);
        $this->getJson('/api/demo/status')->assertOk()->assertJsonPath('data.sisa_detik', 0);
    }

    public function test_situs_demo_belum_diaktifkan_menolak_login(): void
    {
        config(['app.situs_demo' => true]);
        $this->tabelStatus('BELUM');
        $this->akunPenguji();
        $this->postJson('/api/login', ['login' => 'catrina', 'password' => 'Uji-coba-123'])
            ->assertUnprocessable()->assertJsonFragment(['Situs uji coba belum diaktifkan. Hubungi admin SAPrapor.']);
    }

    public function test_http_keluar_hanya_ke_penyedia_ai_dengan_batas_harian(): void
    {
        config(['app.situs_demo' => true]);
        $this->tabelStatus('BERJALAN', ['batas_ai_harian' => 2]);
        Http::fake(['*' => Http::response(['ok' => true])]);
        Http::globalMiddleware(SitusDemo::penjagaHttp());

        foreach (['https://api.fonnte.com/send', 'https://api.elevenlabs.io/v1/text-to-speech/x', 'http://core-api:8000/api/internal/render/berikut'] as $url) {
            try {
                Http::post($url, ['pesan' => 'x']);
                $this->fail("Panggilan ke {$url} seharusnya ditolak");
            } catch (ConnectionException $e) {
                $this->assertStringContainsString('Situs uji coba', $e->getMessage());
            }
        }
        $this->assertTrue(Http::post('https://api.anthropic.com/v1/messages')->ok());
        $this->assertTrue(Http::post('https://generativelanguage.googleapis.com/v1beta/models/x:generateContent')->ok());
        try {
            Http::post('https://api.deepseek.com/chat/completions');
            $this->fail('Permintaan AI ketiga seharusnya kena batas harian');
        } catch (ConnectionException $e) {
            $this->assertStringContainsString('batas 2 permintaan AI per hari', $e->getMessage());
        }
    }

    public function test_kendali_admin_situs_asli_aktifkan_perpanjang_akhiri(): void
    {
        $this->buatSekolah();
        $db = SitusDemo::db();
        $this->assertSame('school_platform_demo_uji', $db, 'Tes tidak boleh menyentuh basis data demo yang asli');

        // Guru/kepsek tidak boleh
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->getJson('/api/uji-coba')->assertForbidden();

        Sanctum::actingAs($this->sekolah->admin);
        $this->siapkanTemplatUji();
        try {
            $this->getJson('/api/uji-coba')->assertOk()->assertJsonPath('data.templat_ada', true)->assertJsonPath('data.status', null);

            $r = $this->postJson('/api/uji-coba/aktifkan', ['jam' => 48])->assertOk();
            $sandi = collect($r->json('sandi'))->pluck('sandi', 'username');
            $this->assertCount(5, $sandi);
            $catrina = DB::connection('demo')->table('users')->where('username', 'catrina')->first();
            $this->assertTrue((bool) $catrina->aktif);
            $this->assertTrue(Hash::check($sandi['catrina'], $catrina->password));
            $this->assertSame('SIAP', $r->json('data.status'));
            $this->assertSame(48, $r->json('data.jam_uji'));

            // Penguji bekerja: ada data baru & log perubahan di basis data demo
            DB::connection('demo')->table('demo_status')->update(['status' => 'BERJALAN', 'mulai_pada' => now(), 'berakhir_pada' => now()->addHours(48)]);
            DB::connection('demo')->table('catatan_uji')->insert(['isi' => 'diketik penguji']);
            DB::connection('demo')->table('log_aktivitas')->insert(['user_id' => $catrina->id, 'kategori' => 'DATA', 'aksi' => 'TAMBAH', 'waktu' => now()]);
            $this->getJson('/api/uji-coba')->assertOk()->assertJsonPath('data.perubahan', 1)->assertJsonPath('data.status', 'BERJALAN');

            $this->postJson('/api/uji-coba/perpanjang', ['jam' => 24])->assertOk();
            $this->assertEquals(now()->addHours(72)->toDateTimeString(), \Carbon\Carbon::parse(SitusDemo::status('demo')->berakhir_pada)->toDateTimeString());

            // Penjadwal: belum waktunya → tidak terjadi apa-apa; lewat batas → diakhiri & data penguji hilang
            $this->assertNull(SitusDemo::periksa());
            $this->travel(73)->hours();
            $this->assertNotNull(SitusDemo::periksa());
            DB::purge('demo');
            $this->assertSame(0, DB::connection('demo')->table('catatan_uji')->count());
            $this->assertSame('SELESAI', SitusDemo::status('demo')->status);
            $this->assertFalse((bool) DB::connection('demo')->table('users')->where('username', 'catrina')->value('aktif'));

            // Akhiri manual juga tersedia & tercatat
            $this->postJson('/api/uji-coba/akhiri')->assertOk()->assertJsonPath('data.status', 'SELESAI');
            $this->assertDatabaseHas('log_aktivitas', ['modul' => 'Uji Coba', 'aksi' => 'HAPUS']);
        } finally {
            DB::purge('demo');
            $p = DB::connection('pemeliharaan');
            $p->statement("DROP DATABASE IF EXISTS {$db} WITH (FORCE)");
            $p->statement("DROP DATABASE IF EXISTS {$db}_awal WITH (FORCE)");
            DB::purge('pemeliharaan');
        }
    }

    public function test_tanpa_templat_aktifkan_ditolak_dengan_pesan(): void
    {
        $this->buatSekolah();
        Sanctum::actingAs($this->sekolah->admin);
        DB::connection('pemeliharaan')->statement('DROP DATABASE IF EXISTS ' . SitusDemo::dbAwal() . ' WITH (FORCE)');
        $this->postJson('/api/uji-coba/aktifkan')->assertStatus(422)->assertJsonFragment(['message' => 'Templat data demo belum dibuat (jalankan infra/demo/siapkan-demo.sh).']);
    }

    /** Templat kecil: tabel yang dipakai kendali uji coba saja (users, demo_status, log_aktivitas) + satu tabel data. */
    private function siapkanTemplatUji(): void
    {
        $db = SitusDemo::db();
        $p = DB::connection('pemeliharaan');
        $p->statement("DROP DATABASE IF EXISTS {$db} WITH (FORCE)");
        $p->statement("DROP DATABASE IF EXISTS {$db}_awal WITH (FORCE)");
        $p->statement("CREATE DATABASE {$db}_awal");
        $awal = DB::build(array_merge(config('database.connections.demo'), ['database' => "{$db}_awal"]));
        $awal->statement('create table users (id bigserial primary key, username varchar(60) unique, password varchar(255), aktif boolean default false, wajib_ganti_password boolean default false, updated_at timestamp null)');
        $awal->statement('create table log_aktivitas (id bigserial primary key, user_id bigint, kategori varchar(20), aksi varchar(30), waktu timestamp)');
        $awal->statement('create table catatan_uji (id bigserial primary key, isi text)');
        $awal->statement("create table demo_status (id smallint primary key, status varchar(12) default 'BELUM', akun_utama varchar(60) default 'catrina', templat_dibuat timestamp null, diaktifkan_pada timestamp null, mulai_pada timestamp null, berakhir_pada timestamp null, selesai_pada timestamp null, jam_uji smallint default 168, batas_ai_harian smallint default 30, created_at timestamp null, updated_at timestamp null)");
        $awal->table('demo_status')->insert(['id' => 1]);
        foreach (array_keys(SitusDemo::AKUN) as $u) $awal->table('users')->insert(['username' => $u, 'password' => 'x']);
        $awal->disconnect();
    }
}
