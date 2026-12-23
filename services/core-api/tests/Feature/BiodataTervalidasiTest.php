<?php

namespace Tests\Feature;

use App\Models\Student;
use App\Models\Teacher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MembuatDataSekolah;
use Tests\TestCase;

/** Biodata siswa & guru (admin): hanya kolom tervalidasi yang disimpan; ID utama tidak bisa diganti lewat formulir ubah. */
class BiodataTervalidasiTest extends TestCase
{
    use RefreshDatabase, MembuatDataSekolah;

    public function test_siswa_id_tetap_dan_rujukan_diperiksa(): void
    {
        $this->buatSekolah();
        Sanctum::actingAs($this->sekolah->admin);

        $this->putJson('/api/students/SIS-1', ['id_siswa' => 'SIS-BARU', 'panggilan' => 'Kobus', 'foto_path' => 'x/y.jpg'])->assertOk();
        $s = Student::find('SIS-1');
        $this->assertSame('Kobus', $s->panggilan);
        $this->assertNull(Student::find('SIS-BARU'));
        $this->assertNotSame('x/y.jpg', $s->getRawOriginal('foto_path'));

        $this->putJson('/api/students/SIS-1', ['id_kelas' => 'KELAS-FIKTIF'])->assertUnprocessable()->assertJsonValidationErrors('id_kelas');
        $this->putJson('/api/students/SIS-1', ['id_ortu' => 'ORTU-FIKTIF'])->assertUnprocessable()->assertJsonValidationErrors('id_ortu');

        // Menambah: ID boleh diisi asal unik dan berformat wajar; kosong → dibuat otomatis
        $this->postJson('/api/students', ['nama_siswa' => 'Baru', 'jenis_kelamin' => 'L', 'id_siswa' => 'SIS-1'])->assertUnprocessable()->assertJsonValidationErrors('id_siswa');
        $this->postJson('/api/students', ['nama_siswa' => 'Baru', 'jenis_kelamin' => 'L', 'id_siswa' => "SIS-'1"])->assertUnprocessable()->assertJsonValidationErrors('id_siswa');
        $this->postJson('/api/students', ['nama_siswa' => 'Baru', 'jenis_kelamin' => 'P'])->assertCreated()->assertJsonPath('data.nama_siswa', 'Baru');
    }

    public function test_guru_id_tetap(): void
    {
        $this->buatSekolah();
        Sanctum::actingAs($this->sekolah->admin);
        $this->putJson('/api/teachers/GR-A', ['id_guru' => 'GR-BARU', 'nip_nik' => '1987', 'ttd_guru_url' => '/storage/luar.png'])->assertOk();
        $g = Teacher::find('GR-A');
        $this->assertSame('1987', $g->nip_nik);
        $this->assertNotSame('/storage/luar.png', $g->ttd_guru_url);
        $this->assertNull(Teacher::find('GR-BARU'));
    }
}
