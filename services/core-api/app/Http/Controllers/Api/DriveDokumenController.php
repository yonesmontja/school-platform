<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdmPengaturan;
use App\Models\CapaianPembelajaran;
use App\Models\DokumenRujukan;
use App\Services\ImporDriveService;
use App\Services\PustakaDokumenService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Impor Google Drive ke Pustaka Dokumen (admin & kepala sekolah).
 * Token Google datang dari browser per permintaan dan tidak disimpan; dokumen hasil impor langsung AKTIF.
 */
class DriveDokumenController extends Controller
{
    private const MAKS_PER_PANGGIL = 10;

    public function __construct(private ImporDriveService $drive, private PustakaDokumenService $pustaka) {}

    private static function boleh(Request $request): bool
    {
        $u = $request->user();
        return $u->isAdmin() || $u->isKepsek();
    }

    public function konfig(Request $request)
    {
        abort_unless(self::boleh($request), 403, 'Impor Google Drive hanya untuk admin dan kepala sekolah.');
        $k = ImporDriveService::konfig();
        return response()->json(['data' => $k + ['mime' => ImporDriveService::mimeDidukung(), 'atur' => $request->user()->isAdmin()]]);
    }

    /** Admin mengisi Client ID, API key, dan nomor proyek Google Cloud (nilai publik, bukan rahasia). */
    public function simpanKonfig(Request $request)
    {
        abort_unless($request->user()->isAdmin(), 403, 'Hanya admin.');
        $v = $request->validate([
            'client_id' => ['nullable', 'string', 'max:200', 'regex:/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/'],
            'api_key' => ['nullable', 'string', 'max:100', 'regex:/^AIza[0-9A-Za-z_\-]{30,}$/'],
            'app_id' => ['nullable', 'string', 'max:30', 'regex:/^[0-9]+$/'],
        ], [
            'client_id.regex' => 'Client ID berakhiran .apps.googleusercontent.com.',
            'api_key.regex' => 'API key Google diawali "AIza".',
            'app_id.regex' => 'Nomor proyek berupa angka saja.',
        ]);
        AdmPengaturan::simpan('google_drive', array_map(fn($x) => trim((string) $x), $v));
        return response()->json(['success' => true, 'message' => 'Pengaturan Google Drive disimpan.', 'data' => ImporDriveService::konfig()]);
    }

    public function impor(Request $request)
    {
        abort_unless(self::boleh($request), 403, 'Impor Google Drive hanya untuk admin dan kepala sekolah.');
        $request->validate([
            'token' => 'required|string|max:4096',
            'berkas' => 'required|array|min:1|max:' . self::MAKS_PER_PANGGIL,
            'berkas.*' => ['required', 'string', 'regex:/^[A-Za-z0-9_\-]{10,120}$/'],
            'jenis' => ['required', Rule::in(DokumenRujukan::JENIS)],
            'id_mapel' => 'nullable|exists:subjects,id_mapel',
            'fase' => ['nullable', Rule::in(CapaianPembelajaran::FASE)],
        ]);
        $u = $request->user();
        $hasil = [];
        foreach (array_unique($request->berkas) as $id) {
            $ada = DokumenRujukan::where('drive_file_id', $id)->first();
            try {
                $meta = $this->drive->meta($request->token, $id);
                if ($ada) {
                    $hasil[] = $this->segarkan($request->token, $ada, $meta, $u) + ['id' => $id];
                    continue;
                }
                $d = new DokumenRujukan([
                    'id_dokumen' => 'DOK-' . Str::upper(Str::random(12)), 'versi' => 1, 'diunggah_oleh' => $u->id,
                    'judul' => mb_substr(preg_replace('/\.(pdf|docx?|xlsx?|pptx?|txt|md|csv)$/i', '', $meta['name']), 0, 200),
                    'jenis' => $request->jenis, 'id_mapel' => $request->id_mapel, 'fase' => $request->fase,
                    'keterangan' => 'Diimpor dari Google Drive.',
                    'status' => 'AKTIF', 'disetujui_oleh' => $u->id, 'disetujui_pada' => now(),
                ]);
                $this->isi($request->token, $d, $meta);
                $hasil[] = ['id' => $id, 'judul' => $d->judul, 'status' => $d->status_teks === 'TERBACA' ? 'DIIMPOR' : 'TEKS_KOSONG', 'id_dokumen' => $d->id_dokumen];
            } catch (\RuntimeException $e) {
                $hasil[] = ['id' => $id, 'judul' => $ada?->judul, 'status' => 'GAGAL', 'pesan' => $e->getMessage()];
            }
        }
        return response()->json(['success' => true, 'message' => self::ringkas($hasil), 'data' => $hasil]);
    }

    /** Ambil ulang dokumen Drive yang berubah sejak impor terakhir. */
    public function perbarui(Request $request)
    {
        abort_unless(self::boleh($request), 403, 'Impor Google Drive hanya untuk admin dan kepala sekolah.');
        $request->validate(['token' => 'required|string|max:4096', 'id_dokumen' => 'nullable|array|max:50', 'id_dokumen.*' => 'string|max:40']);
        $dok = DokumenRujukan::where('sumber_tipe', 'DRIVE')->whereNotNull('drive_file_id')
            ->when($request->id_dokumen, fn($q) => $q->whereIn('id_dokumen', $request->id_dokumen))
            ->orderBy('drive_diubah')->limit(50)->get();
        $hasil = [];
        foreach ($dok as $d) {
            try {
                $hasil[] = $this->segarkan($request->token, $d, $this->drive->meta($request->token, $d->drive_file_id), $request->user()) + ['id' => $d->drive_file_id];
            } catch (\RuntimeException $e) {
                $hasil[] = ['id' => $d->drive_file_id, 'judul' => $d->judul, 'status' => 'GAGAL', 'pesan' => $e->getMessage()];
            }
        }
        return response()->json(['success' => true, 'message' => $dok->isEmpty() ? 'Belum ada dokumen dari Google Drive.' : self::ringkas($hasil), 'data' => $hasil]);
    }

    /** Dokumen yang sudah ada: ambil ulang hanya bila berkas di Drive lebih baru. */
    private function segarkan(string $token, DokumenRujukan $d, array $meta, $u): array
    {
        $baru = $meta['modifiedTime'] ? Carbon::parse($meta['modifiedTime']) : null;
        if ($d->drive_diubah && $baru && $baru->lte($d->drive_diubah)) {
            return ['judul' => $d->judul, 'status' => 'TETAP', 'id_dokumen' => $d->id_dokumen];
        }
        $d->versi = $d->versi + 1;
        $d->ringkasan = null;
        $this->isi($token, $d, $meta);
        return ['judul' => $d->judul, 'status' => 'DIPERBARUI', 'id_dokumen' => $d->id_dokumen];
    }

    private function isi(string $token, DokumenRujukan $d, array $meta): void
    {
        $teks = $this->drive->teks($token, $meta);
        $d->fill([
            'sumber_tipe' => 'DRIVE', 'drive_file_id' => $meta['id'],
            'drive_diubah' => $meta['modifiedTime'] ? Carbon::parse($meta['modifiedTime']) : now(),
            'url_tautan' => $meta['webViewLink'] ? mb_substr($meta['webViewLink'], 0, 1000) : null,
            'nama_berkas' => mb_substr($meta['name'], 0, 250), 'file_path' => null,
            'ukuran_kb' => $meta['size'] ? (int) ceil($meta['size'] / 1024) : null,
        ])->save();
        $this->pustaka->simpanTeks($d, $teks === null ? null : ImporDriveService::samarkan(PustakaDokumenService::rapikan($teks)));
    }

    private static function ringkas(array $hasil): string
    {
        $n = fn($s) => count(array_filter($hasil, fn($h) => $h['status'] === $s));
        $bagian = array_filter([
            $n('DIIMPOR') ? $n('DIIMPOR') . ' diimpor' : null,
            $n('DIPERBARUI') ? $n('DIPERBARUI') . ' diperbarui' : null,
            $n('TETAP') ? $n('TETAP') . ' tidak berubah' : null,
            $n('TEKS_KOSONG') ? $n('TEKS_KOSONG') . ' tersimpan tetapi teksnya kosong' : null,
            $n('GAGAL') ? $n('GAGAL') . ' gagal' : null,
        ]);
        return 'Google Drive: ' . implode(', ', $bagian) . '.';
    }
}
