<?php

namespace Tests\Feature;

use App\Support\BerkasPrivat;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Semua respons API membawa X-Content-Type-Options: nosniff, termasuk berkas unggahan yang disajikan dari disk privat. */
class HeaderAmanTest extends TestCase
{
    use RefreshDatabase;

    public function test_nosniff_di_json_dan_berkas(): void
    {
        $this->getJson('/api/sekolah-publik')->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->getJson('/api/tidak-ada')->assertNotFound()->assertHeader('X-Content-Type-Options', 'nosniff');

        Storage::fake('local');
        Storage::disk('local')->put('uji/berkas.txt', '<html><script>alert(1)</script></html>');
        $res = $this->app->make(\App\Http\Middleware\HeaderAman::class)
            ->handle(request(), fn() => BerkasPrivat::respons('uji/berkas.txt', 'berkas.txt', 'text/plain'));
        $this->assertSame('nosniff', $res->headers->get('X-Content-Type-Options'));
    }
}
