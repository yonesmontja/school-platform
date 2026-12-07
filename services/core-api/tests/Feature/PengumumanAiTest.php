<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\PengumumanAIService;
use App\Services\PengumumanService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/**
 * Perapi teks pengumuman (Tahap B): validasi input, hak pemakai, dan keluaran HTML yang aman.
 * Penyedia AI diganti stub agar tes tidak memanggil layanan luar.
 */
class PengumumanAiTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    private function sebagai(User $u): void
    {
        PengumumanService::lupakanCache();
        Sanctum::actingAs(User::find($u->id));
    }

    private function stubAi(?array $hasil): void
    {
        $this->app->instance(PengumumanAIService::class, new class($hasil) extends PengumumanAIService {
            public function __construct(private ?array $hasil) {}

            public function rapikan(string $judul, string $isi, string $kategori, string $sasaran, string $mode): ?array
            {
                return $this->hasil;
            }
        });
    }

    public function test_perapi_ai_validasi_hak_dan_keluaran_aman(): void
    {
        $this->buatSekolah();
        $s = $this->sekolah;

        // Mode penyedia tidak dikenal ditolak
        $this->sebagai($s->kepsek);
        $this->postJson('/api/pengumuman/0/ai', ['ai_mode' => 'TIDAK_ADA', 'judul' => 'X', 'isi' => '<p>x</p>'])
            ->assertStatus(422)->assertJsonValidationErrors('ai_mode');

        // Isi kosong (setelah dibersihkan dari HTML) ditolak
        $this->postJson('/api/pengumuman/0/ai', ['ai_mode' => 'GEMINI', 'judul' => 'X', 'isi' => '<p> </p>'])
            ->assertStatus(422);

        // Siswa tidak boleh merapikan pengumuman milik orang lain
        $p = $this->postJson('/api/pengumuman', ['judul' => 'Rapat', 'isi' => '<p>Hadir.</p>', 'kategori' => 'UMUM',
            'sasaran' => 'SEMUA'])->assertCreated()->json('data');
        $this->sebagai($s->siswa);
        $this->postJson("/api/pengumuman/{$p['id']}/ai", ['ai_mode' => 'GEMINI', 'judul' => 'Rapat', 'isi' => '<p>Hadir.</p>'])
            ->assertStatus(403);

        // Jalur sukses: keluaran AI dibungkus HTML dan karakter HTML dari AI di-escape
        $this->stubAi([
            'judul' => 'Rapat Orang Tua',
            'isi' => "Assalamualaikum.\n\nKami mengundang <b>Bapak/Ibu</b> hadir Sabtu.",
            'catatan' => ['Sebutkan jam rapat.'],
            'mode' => 'GEMINI',
        ]);
        $this->sebagai($s->kepsek);
        $this->postJson('/api/pengumuman/0/ai', ['ai_mode' => 'GEMINI', 'judul' => 'Rapat', 'isi' => '<p>Hadir Sabtu.</p>',
            'kategori' => 'KEGIATAN', 'sasaran' => 'SEMUA'])
            ->assertOk()
            ->assertJsonPath('data.judul', 'Rapat Orang Tua')
            ->assertJsonPath('data.catatan.0', 'Sebutkan jam rapat.')
            ->assertJsonFragment(['isi_html' => '<p>Assalamualaikum.</p><p>Kami mengundang &lt;b&gt;Bapak/Ibu&lt;/b&gt; hadir Sabtu.</p>']);
    }
}
