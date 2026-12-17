<?php

namespace Tests\Feature;

use App\Models\AsistenMcp;
use App\Models\LogAktivitas;
use App\Models\SchoolSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Asisten AI Tahap D: server MCP SAPrapor (JSON-RPC lewat HTTP) untuk satu pengguna yang ditunjuk kepala sekolah/admin.
 * Token rahasia (header Bearer atau URL rahasia), alat baca-saja sesuai hak akses pengguna itu, nama siswa samaran tetap,
 * kamus samaran hanya untuk pengguna itu, log tanpa isi.
 */
class McpTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buatSekolah();
        SchoolSetting::query()->delete();
        SchoolSetting::create(['nama_sekolah' => 'SD Uji', 'asisten_aktif' => true]);
    }

    private function tunjuk($user): string
    {
        Sanctum::actingAs($this->sekolah->kepsek);
        return $this->postJson('/api/asisten/mcp', ['id_user' => $user->id])->assertOk()->json('token');
    }

    private function rpc(string $token, string $metode, array $params = [], $id = 1, bool $diUrl = false)
    {
        $body = ['jsonrpc' => '2.0', 'method' => $metode, 'params' => (object) $params] + ($id === null ? [] : ['id' => $id]);
        return $diUrl ? $this->postJson("/api/mcp/{$token}", $body) : $this->postJson('/api/mcp', $body, ['Authorization' => "Bearer {$token}"]);
    }

    private function teks($res): string
    {
        return $res->json('result.content.0.text');
    }

    public function test_pengguna_ditunjuk_memakai_alat_dengan_hak_aksesnya_dan_nama_tersamar(): void
    {
        $token = $this->tunjuk($this->sekolah->guruA);
        $this->assertStringStartsWith('smcp_', $token);
        $this->getJson('/api/asisten/mcp')->assertOk()->assertJsonPath('data.nama', $this->sekolah->guruA->name)
            ->assertJsonPath('data.awalan', substr($token, 0, 10))->assertJsonMissingPath('data.token');
        $this->assertStringNotContainsString($token, (string) AsistenMcp::first()->toJson());

        // Jabat tangan MCP
        $this->rpc($token, 'initialize', ['protocolVersion' => '2025-06-18', 'capabilities' => (object) [], 'clientInfo' => ['name' => 'uji', 'version' => '1']])
            ->assertOk()->assertJsonPath('result.protocolVersion', '2025-06-18')->assertJsonPath('result.serverInfo.name', 'saprapor')
            ->assertJsonPath('result.capabilities.tools.listChanged', false);
        $this->rpc($token, 'notifications/initialized', [], null)->assertStatus(202);
        $this->rpc($token, 'initialize', ['protocolVersion' => '1999-01-01'])->assertJsonPath('result.protocolVersion', '2025-11-25');
        $alat = $this->rpc($token, 'tools/list')->assertOk()->json('result.tools');
        $this->assertSame(['daftar_akses', 'ringkasan_kelas', 'ketuntasan_iktp', 'peta_tema'], array_column($alat, 'name'));
        $this->assertTrue($alat[1]['annotations']['readOnlyHint']);
        $this->assertSame(['id_kelas'], $alat[1]['inputSchema']['required']);
        $this->rpc($token, 'ping')->assertJsonPath('result', []);
        $this->rpc($token, 'resources/list')->assertJsonPath('error.code', -32601);

        // Wali kelas A: ringkasan kelasnya, nama siswa samaran
        $r = $this->rpc($token, 'tools/call', ['name' => 'ringkasan_kelas', 'arguments' => ['id_kelas' => 'KLS-A']])->assertOk()
            ->assertJsonPath('result.isError', false);
        $isi = $this->teks($r);
        $this->assertStringContainsString('Siswa-01', $isi);
        foreach (['Ani', 'Budi', 'Citra'] as $nama) $this->assertStringNotContainsString($nama, $isi);

        // Samaran tetap antarpanggilan (dan lewat URL rahasia untuk connector claude.ai)
        $lagi = $this->teks($this->rpc($token, 'tools/call', ['name' => 'ringkasan_kelas', 'arguments' => ['id_kelas' => 'KLS-A']], 2, true));
        $label = fn(string $t) => collect(json_decode($t, true)['siswa'])->pluck('samaran')->sort()->values()->all();
        $this->assertSame($label($isi), $label($lagi));
        $this->assertCount(3, AsistenMcp::first()->samaran);

        // Di luar hak akses: kelas B bukan binaannya
        $this->rpc($token, 'tools/call', ['name' => 'ringkasan_kelas', 'arguments' => ['id_kelas' => 'KLS-B']])->assertJsonPath('result.isError', true);
        $this->rpc($token, 'tools/call', ['name' => 'hapus_nilai', 'arguments' => []])->assertJsonPath('error.code', -32602);

        // Log: tindakan dicatat atas nama pengguna MCP, tanpa isi data
        $log = LogAktivitas::where('deskripsi', 'Membaca data lewat MCP: ringkasan_kelas (KLS-A)')->first();
        $this->assertNotNull($log);
        $this->assertSame($this->sekolah->guruA->id, $log->user_id);
        $this->assertStringNotContainsString('Ani', LogAktivitas::whereIn('modul', ['Asisten AI', 'Mcp'])->get()->toJson());
        $this->assertFalse(LogAktivitas::where('rute', 'like', '%/mcp%')->exists()); // pesan JSON-RPC tidak dicatat middleware
        $this->assertSame(3, AsistenMcp::first()->jumlah_panggilan);

        // Kamus samaran: hanya pengguna MCP itu sendiri
        Sanctum::actingAs($this->sekolah->guruA);
        $csv = $this->get('/api/asisten/mcp/kamus')->assertOk()->getContent();
        $this->assertStringContainsString('Siswa-01', $csv);
        $this->assertMatchesRegularExpression('/"Siswa-0\d","(Ani|Budi|Citra)","4A"/', $csv);
        Sanctum::actingAs($this->sekolah->guruB);
        $this->get('/api/asisten/mcp/kamus')->assertNotFound();
    }

    public function test_token_dijaga_dan_hanya_satu_pengguna(): void
    {
        // Tanpa / salah token, dari peramban, atau metode lain
        $this->postJson('/api/mcp', ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/list'])->assertStatus(401)->assertHeader('WWW-Authenticate');
        $this->rpc('smcp_' . str_repeat('x', 40), 'tools/list')->assertStatus(401);
        $token = $this->tunjuk($this->sekolah->guruA);
        $this->postJson('/api/mcp', ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/list'], ['Authorization' => "Bearer {$token}", 'Origin' => 'https://jahat.example'])->assertForbidden();
        $this->get('/api/mcp', ['Authorization' => "Bearer {$token}"])->assertStatus(405);
        $this->postJson('/api/mcp', [['jsonrpc' => '2.0', 'id' => 1, 'method' => 'ping']], ['Authorization' => "Bearer {$token}"])->assertJsonPath('error.code', -32600);

        // Hanya kepala sekolah/admin yang menunjuk; siswa/ortu tidak bisa ditunjuk
        Sanctum::actingAs($this->sekolah->guruA);
        $this->postJson('/api/asisten/mcp', ['id_user' => $this->sekolah->guruA->id])->assertForbidden();
        $this->getJson('/api/asisten/mcp')->assertForbidden();
        Sanctum::actingAs($this->sekolah->kepsek);
        $this->postJson('/api/asisten/mcp', ['id_user' => $this->sekolah->siswa->id])->assertStatus(422);

        // Token baru mencabut token lama; menunjuk orang lain mengganti penggunanya
        $baru = $this->tunjuk($this->sekolah->guruA);
        $this->rpc($token, 'tools/list')->assertStatus(401);
        $this->rpc($baru, 'tools/list')->assertOk();
        $kepsek = $this->tunjuk($this->sekolah->kepsek);
        $this->rpc($baru, 'tools/list')->assertStatus(401);
        $this->assertSame(1, AsistenMcp::count());
        $this->assertSame($this->sekolah->kepsek->id, AsistenMcp::first()->id_user);

        // Asisten dimatikan → alat menolak; akun dinonaktifkan → token tidak berlaku; dicabut → 401
        SchoolSetting::query()->update(['asisten_aktif' => false]);
        $this->rpc($kepsek, 'tools/call', ['name' => 'daftar_akses', 'arguments' => (object) []])->assertJsonPath('result.isError', true);
        SchoolSetting::query()->update(['asisten_aktif' => true]);
        $this->rpc($kepsek, 'tools/call', ['name' => 'daftar_akses', 'arguments' => (object) []])->assertJsonPath('result.isError', false);
        $this->sekolah->kepsek->forceFill(['aktif' => false])->save();
        $this->rpc($kepsek, 'tools/list')->assertStatus(401);
        $this->sekolah->kepsek->forceFill(['aktif' => true])->save();
        Sanctum::actingAs($this->sekolah->admin);
        $this->deleteJson('/api/asisten/mcp')->assertOk();
        $this->rpc($kepsek, 'tools/list')->assertStatus(401);
        $this->getJson('/api/asisten/mcp')->assertOk()->assertJsonPath('data', null);
    }
}
