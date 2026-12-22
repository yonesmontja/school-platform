<?php

namespace Tests\Feature;

use App\Services\PustakaDokumenService;
use App\Services\UnduhAman;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Tests\TestCase;

/** HIGH-2: unduhan URL kiriman pengguna/penyedia hanya ke alamat publik, IP terpaku, pengalihan dicek ulang. */
class UnduhAmanTest extends TestCase
{
    protected function tearDown(): void
    {
        UnduhAman::$resolver = null;
        parent::tearDown();
    }

    public function test_alamat_internal_dan_port_aneh_ditolak(): void
    {
        foreach ([
            'https://127.0.0.1/', 'https://10.1.2.3/', 'https://169.254.169.254/latest/meta-data', 'https://100.64.0.1/',
            'https://0.0.0.0/', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://[::ffff:a9fe:a9fe]/', 'https://[fd00::1]/',
            'https://[fe80::1]/', 'https://[64:ff9b::a00:1]/', 'https://93.184.216.34:22/', 'http://93.184.216.34/',
            'https://user:sandi@93.184.216.34/', 'ftp://93.184.216.34/', 'gopher://93.184.216.34/',
        ] as $url) {
            $this->assertFalse(UnduhAman::boleh($url), "Seharusnya ditolak: {$url}");
        }
        $this->assertTrue(UnduhAman::boleh('https://93.184.216.34/a.png'));
        $this->assertTrue(UnduhAman::boleh('http://93.184.216.34/', ['http', 'https']));
        $this->assertTrue(UnduhAman::boleh('https://[2606:2800:220:1:248:1893:25c8:1946]/'));
    }

    public function test_nama_host_yang_menunjuk_ke_ip_internal_ditolak(): void
    {
        // Salah satu IP internal sudah cukup untuk menolak (DNS bisa bergiliran)
        UnduhAman::$resolver = fn($h) => $h === 'campur.contoh' ? ['93.184.216.34', '10.0.0.1'] : ['127.0.0.1'];
        $this->assertFalse(UnduhAman::boleh('https://campur.contoh/'));
        $this->assertFalse(UnduhAman::boleh('https://localhost.contoh/'));
        UnduhAman::$resolver = fn() => [];
        $this->assertFalse(UnduhAman::boleh('https://tidak-ada.contoh/'));
    }

    public function test_pengalihan_ke_jaringan_internal_ditolak(): void
    {
        UnduhAman::$resolver = fn($h) => $h === 'dalam.contoh' ? ['192.168.1.10'] : ['93.184.216.34'];
        Http::fake([
            'https://luar.contoh/alih-ip' => Http::response('', 302, ['Location' => 'http://169.254.169.254/latest/meta-data']),
            'https://luar.contoh/alih-nama' => Http::response('', 301, ['Location' => 'https://dalam.contoh/rahasia']),
            'https://luar.contoh/alih-baik' => Http::response('', 302, ['Location' => '/akhir']),
            'https://luar.contoh/akhir' => Http::response('isi publik', 200),
            'https://luar.contoh/putar' => Http::response('', 302, ['Location' => '/putar']),
        ]);
        foreach (['alih-ip', 'alih-nama'] as $jalur) {
            try {
                UnduhAman::get("https://luar.contoh/{$jalur}");
                $this->fail("Pengalihan {$jalur} seharusnya ditolak");
            } catch (RuntimeException $e) {
                $this->assertMatchesRegularExpression('/tidak diizinkan|Hanya URL https/', $e->getMessage());
            }
        }
        $this->assertSame('isi publik', UnduhAman::get('https://luar.contoh/alih-baik')->body());
        $this->expectExceptionMessage('Terlalu banyak pengalihan');
        UnduhAman::get('https://luar.contoh/putar');
    }

    public function test_tautan_pustaka_yang_dialihkan_ke_dalam_ditolak(): void
    {
        UnduhAman::$resolver = fn() => ['93.184.216.34'];
        Http::fake(['https://contoh.go.id/*' => Http::response('', 302, ['Location' => 'http://10.0.0.5/admin'])]);
        $hasil = app(PustakaDokumenService::class)->teksTautan('https://contoh.go.id/kurikulum');
        $this->assertNull($hasil['teks']);
        $this->assertSame('Tautan dialihkan ke alamat yang tidak diizinkan.', $hasil['pesan']);
        Http::assertNotSent(fn($r) => str_contains($r->url(), '10.0.0.5'));
    }

    public function test_gambar_soal_ai_dari_alamat_internal_tidak_diunduh(): void
    {
        Http::fake(['*' => Http::response('rahasia', 200)]);
        $svc = app(\App\Services\SoalAIService::class);
        $unduh = (new \ReflectionClass($svc))->getMethod('unduhGambar');
        $this->assertNull($unduh->invoke($svc, 'https://169.254.169.254/latest/meta-data'));
        $this->assertNull($unduh->invoke($svc, 'http://93.184.216.34/gambar.png'));
        Http::assertNothingSent();
        $this->assertSame('rahasia', $unduh->invoke($svc, 'https://93.184.216.34/gambar.png'));
    }
}
