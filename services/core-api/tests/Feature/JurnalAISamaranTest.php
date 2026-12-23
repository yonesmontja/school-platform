<?php

namespace Tests\Feature;

use App\Models\Student;
use App\Services\JurnalAIService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Analisis jurnal dengan AI luar: nama siswa di narasi disamarkan jadi Siswa-NN sebelum dikirim; heuristik lokal memakai narasi asli. */
class JurnalAISamaranTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    public function test_nama_siswa_tidak_terkirim_ke_ai_luar(): void
    {
        $this->buatSekolah();
        Student::where('id_siswa', 'SIS-1')->update(['nama_siswa' => 'Yakobus Ayomi Wenda']);
        config(['services.ai_services.gemini_key' => 'kunci-uji']);
        Http::fake(['generativelanguage.googleapis.com/*' => Http::response(['candidates' => [['content' => ['parts' => [['text' => '{"S":1,"T":0,"N":0,"K":3,"M":0}']]]]]])]);

        $narasi = 'Hari ini Yakobus Ayomi Wenda membantu teman merapikan kelas, lalu Yakobus memimpin doa.';
        $hasil = app(JurnalAIService::class)->analyze($narasi, 'GEMINI');
        $this->assertSame('GEMINI', $hasil['mode']);
        $this->assertEquals(3, $hasil['K']);

        Http::assertSent(function (Request $r) {
            $isi = json_encode($r->data(), JSON_UNESCAPED_UNICODE);
            return str_contains($isi, 'Siswa-01') && !str_contains($isi, 'Yakobus') && !str_contains($isi, 'Wenda')
                && str_contains($isi, 'membantu teman merapikan kelas');
        });

        // Mode lokal tidak mengirim apa pun ke luar
        Http::fake();
        app(JurnalAIService::class)->analyze($narasi, 'LOKAL');
        Http::assertNothingSent();
    }
}
