<?php

namespace App\Console\Commands;

use App\Services\SitusDemo;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Menyamarkan salinan basis data produksi menjadi templat situs uji coba (school_platform_demo_awal).
 *
 * Nilai, STNKM, jurnal, jadwal, materi, TP/IKTP, dan pengaturan dipertahankan apa adanya agar penguji bisa menelusuri
 * perhitungan yang sungguhan. Identitas diganti nama rekaan (siswa, orang tua, wali, guru, kepala sekolah), dan nama
 * asli yang muncul di teks mana pun (narasi jurnal, catatan, arsip rapor JSON) ikut diganti. Data pribadi lain dihapus:
 * NISN/NIK/NIP, nomor WA, alamat, foto, tanda tangan/cap/PIN, berkas privat, catatan BK/UKS, token & kunci layanan.
 */
class DemoAnonimkan extends Command
{
    protected $signature = 'demo:anonimkan {--paksa : Lewati konfirmasi} {--tampilkan-kata : Tampilkan kata tunggal yang dipetakan (pemeriksaan)}';
    protected $description = 'Samarkan salinan produksi menjadi templat situs uji coba (hanya pada basis data school_platform_demo_awal)';

    private const DEPAN_L = ['Andreas', 'Benyamin', 'Daniel', 'Elias', 'Fransiskus', 'Gabriel', 'Hendrik', 'Imanuel', 'Yohanes', 'Kornelis', 'Lukas', 'Markus', 'Natanael', 'Otniel', 'Petrus', 'Rafael', 'Samuel', 'Timotius', 'Yakobus', 'Zakarias', 'Agustinus', 'Bartolomeus', 'Kristian', 'Matias', 'Stefanus', 'Yosua', 'Filipus', 'Aleksander', 'Dominikus', 'Leonardus'];
    private const DEPAN_P = ['Agnes', 'Beatriks', 'Debora', 'Elisabet', 'Febiola', 'Grasela', 'Hana', 'Imelda', 'Yohana', 'Karolina', 'Lidia', 'Maria', 'Naomi', 'Oktavia', 'Priska', 'Rahel', 'Sara', 'Tabita', 'Veronika', 'Yuliana', 'Anastasia', 'Bernadeta', 'Kristina', 'Magdalena', 'Selvina', 'Yemima', 'Fransiska', 'Adelina', 'Dorkas', 'Lusia'];
    private const BELAKANG = ['Wenda', 'Kogoya', 'Tabuni', 'Wonda', 'Murib', 'Yikwa', 'Enumbi', 'Telenggen', 'Kossay', 'Mabel', 'Pigai', 'Douw', 'Tebay', 'Gobai', 'Mote', 'Rumbiak', 'Mansoben', 'Wanma', 'Sawaki', 'Rumere', 'Kafiar', 'Ayomi', 'Hamadi', 'Itaar', 'Sroyer', 'Yoku', 'Ohee', 'Merauje', 'Sanggenafa', 'Waromi'];

    /** Kata yang juga dipakai sebagai kata biasa: tidak dipetakan walau muncul sebagai nama depan/panggilan. */
    private const KATA_UMUM = ['guru', 'admin', 'kepala', 'kepsek', 'sekolah', 'bapak', 'ibu', 'kakak', 'adik', 'anak', 'siswa', 'operator', 'wali', 'kelas',
        'putri', 'putra', 'indah', 'bunga', 'kasih', 'cinta', 'bintang', 'mutiara', 'intan', 'permata', 'damai', 'sejahtera', 'setia', 'jaya', 'agung',
        'mulia', 'murni', 'suci', 'ayu', 'manis', 'bahagia', 'harapan', 'iman', 'kudus', 'rahmat', 'selamat', 'sinar', 'terang', 'pelangi', 'mawar', 'melati',
        'tuan', 'deep', 'junior', 'samurai', 'ola', 'nona', 'angel', 'grace', 'joy', 'faith', 'hope', 'love', 'victory', 'bulan', 'matahari', 'emas', 'perak', 'raja', 'ratu', 'tuhan', 'allah', 'yesus', 'kristus'];
    /** Kolom teknis yang tidak pernah diubah oleh penggantian nama (kode, peran, status, kunci). */
    private const KOLOM_TEKNIS = '/^(id|id_.*|.*_id|role|username|password|remember_token|email|kode.*|status.*|tipe.*|jenis.*|mode.*|metode.*|peran.*|aksi|kategori|modul|metode|rute|ip|user_agent|token.*|sidik|mime|.*_hash|.*_path|.*_url|path|semester|tahun.*|nisn|nip.*|npsn)$/';

    /** nama asli (huruf kecil) => nama rekaan */
    private array $peta = [];
    private array $terpakai = [];
    /** Semua kata dari nama asli (huruf kecil): nama rekaan tidak boleh memakainya, agar penggantian tidak berantai. */
    private array $kataAsli = [];

    public function handle(): int
    {
        $db = DB::connection()->getDatabaseName();
        if ($db !== SitusDemo::dbAwal()) {
            $this->error("Ditolak: perintah ini hanya untuk basis data " . SitusDemo::dbAwal() . " (sekarang: {$db}).");
            return self::FAILURE;
        }
        if (!$this->option('paksa') && !$this->confirm("Samarkan basis data {$db}? Isinya diubah permanen.")) return self::FAILURE;

        DB::transaction(function () {
            $this->susunPeta();
            $this->line('Peta nama: ' . count($this->peta) . ' nama asli.');
            $this->gantiIdentitas();
            $this->bersihkanPribadi();
            $this->kosongkanTabel();
            $this->gantiNamaDiTeks();
            $this->akunUjiCoba();
            $this->tabelStatus();
        });
        DB::statement('VACUUM ANALYZE');
        $this->info('Templat uji coba siap: identitas disamarkan, data pribadi dihapus, akun uji coba dibuat (nonaktif).');
        return self::SUCCESS;
    }

    // ---------------------------------------------------------------- peta nama

    private function rekaan(string $jk, int $urut): string
    {
        $depan = $jk === 'P' ? self::DEPAN_P : self::DEPAN_L;
        for ($i = 0; $i < 900; $i++) {
            $k = $urut + $i * 7;
            $d = $depan[$k % count($depan)];
            $b = self::BELAKANG[($k * 11 + intdiv($k, count($depan))) % count(self::BELAKANG)];
            $n = "{$d} {$b}";
            if (!isset($this->terpakai[$n]) && !isset($this->kataAsli[mb_strtolower($d)]) && !isset($this->kataAsli[mb_strtolower($b)])) {
                $this->terpakai[$n] = true;
                return $n;
            }
        }
        return 'Nama ' . Str::upper(Str::random(4));
    }

    private function petakan(?string $asli, string $jk, int &$urut): ?string
    {
        $asli = trim((string) $asli);
        if ($asli === '' || mb_strlen($asli) < 3) return null;
        $kunci = mb_strtolower($asli);
        if (!isset($this->peta[$kunci])) $this->peta[$kunci] = $this->rekaan($jk, $urut++);
        $baru = $this->peta[$kunci];
        // Nama depan saja juga sering dipakai di narasi/catatan: petakan ke nama depan rekaan
        $kataAsli = preg_split('/\s+/u', $asli);
        $kataBaru = preg_split('/\s+/u', $baru);
        if (count($kataAsli) > 1 && mb_strlen($kataAsli[0]) >= 3) {
            $k = mb_strtolower($kataAsli[0]);
            $this->peta[$k] ??= $kataBaru[0];
        }
        return $baru;
    }

    private function susunPeta(): void
    {
        $sumber = array_merge(
            DB::table('students')->pluck('nama_siswa')->all(), DB::table('students')->pluck('panggilan')->all(),
            DB::table('teachers')->pluck('nama_guru')->all(), DB::table('master_ortu')->pluck('nama_ayah')->all(),
            DB::table('master_ortu')->pluck('nama_ibu')->all(), DB::table('master_wali')->pluck('nama_wali')->all(),
            DB::table('users')->pluck('name')->all(), [DB::table('school_settings')->value('nama_kepsek')],
        );
        foreach ($sumber as $nama) {
            foreach (preg_split('/[^\p{L}]+/u', mb_strtolower((string) $nama), -1, PREG_SPLIT_NO_EMPTY) as $kata) $this->kataAsli[$kata] = true;
        }
        $u = 0;
        foreach (DB::table('students')->orderBy('id_siswa')->get() as $s) {
            $jk = strtoupper((string) $s->jenis_kelamin) === 'P' ? 'P' : 'L';
            $this->petakan($s->nama_siswa, $jk, $u);
            if ($s->panggilan && !isset($this->peta[mb_strtolower(trim($s->panggilan))])) {
                $baru = explode(' ', $this->peta[mb_strtolower(trim($s->nama_siswa))] ?? 'Ani')[0];
                if (mb_strlen(trim($s->panggilan)) >= 3) $this->peta[mb_strtolower(trim($s->panggilan))] = $baru;
            }
        }
        foreach (DB::table('teachers')->orderBy('id_guru')->get() as $g) $this->petakan($this->tanpaGelar($g->nama_guru), 'L', $u);
        foreach (DB::table('master_ortu')->orderBy('id_ortu')->get() as $o) {
            $this->petakan($o->nama_ayah, 'L', $u);
            $this->petakan($o->nama_ibu, 'P', $u);
        }
        foreach (DB::table('master_wali')->orderBy('id_wali')->get() as $w) $this->petakan($w->nama_wali, 'L', $u);
        foreach (DB::table('users')->orderBy('id')->get() as $a) {
            // Nama akun yang hanya kata peran ("Admin", "Kepsek", "Operator TU") bukan nama orang
            if (preg_match('/\b(admin|administrator|kepsek|kepala|operator|guru|wali|ortu|siswa|tu|sekolah|demo|uji)\b/iu', (string) $a->name)) continue;
            $this->petakan($this->tanpaGelar($a->name), 'L', $u);
        }
        $ks = DB::table('school_settings')->value('nama_kepsek');
        $this->petakan($this->tanpaGelar((string) $ks), 'L', $u);
        // Kata yang terlalu umum jangan dipetakan (mis. nama depan yang juga kata biasa)
        foreach (self::KATA_UMUM as $kata) unset($this->peta[$kata]);
        if ($this->option('tampilkan-kata')) $this->line('Kata tunggal: ' . implode(', ', array_filter(array_keys($this->peta), fn($k) => !str_contains($k, ' '))));
        // Nama panjang diganti lebih dulu
        uksort($this->peta, fn($a, $b) => mb_strlen($b) <=> mb_strlen($a));
    }

    private function tanpaGelar(?string $nama): string
    {
        $nama = (string) $nama;
        $nama = preg_replace('/,\s*[A-Za-z.\s]+$/u', '', $nama);           // ", S.Pd", ", M.Pd"
        $nama = preg_replace('/^(Drs?|Ir|Hj?|Bpk|Bapak|Ibu|Bu|Pak)\.?\s+/iu', '', $nama);
        return trim($nama);
    }

    private function samarkan(?string $teks): ?string
    {
        if ($teks === null || $teks === '') return $teks;
        // Nomor telepon/WA Indonesia (08…, 628…, +62 8…) di teks mana pun
        $teks = preg_replace('/(?<!\d)(?:\+?62|0)\s?8\d(?:[\s.-]?\d){6,11}(?!\d)/', '0800-0000-0000', $teks);
        if (!$this->peta) return $teks;
        static $pola = null;
        if ($pola === null) {
            $alt = implode('|', array_map(fn($n) => preg_quote($n, '/'), array_keys($this->peta)));
            $pola = '/(?<![\p{L}\p{N}])(' . $alt . ')(?![\p{L}\p{N}])/iu';
        }
        return preg_replace_callback($pola, function ($m) {
            $baru = $this->peta[mb_strtolower($m[1])] ?? $m[1];
            if ($m[1] === mb_strtoupper($m[1]) && mb_strlen($m[1]) > 1) return mb_strtoupper($baru);
            return $baru;
        }, $teks);
    }

    private const KUNCI_PRIBADI = '/^(nisn|nik|nip|nip_.*|.*_nip|nip_nik|no_wa|no_wa_.*|no_hp|telepon|alamat|alamat_.*|jalan_.*|tempat_lahir|foto.*|ttd.*|.*_ttd|goresan.*|stempel_url|email)$/i';

    /** Hapus nilai berkunci data pribadi di dalam JSON (mis. arsip rapor terbit), di semua kedalaman. */
    private function bersihkanJson(?string $json): ?string
    {
        if ($json === null || $json === '') return $json;
        $data = json_decode($json, true);
        if (!is_array($data)) return $json;
        $ubah = false;
        $jalan = function (&$v) use (&$jalan, &$ubah) {
            if (!is_array($v)) return;
            foreach ($v as $k => &$isi) {
                if (is_string($k) && preg_match(self::KUNCI_PRIBADI, $k) && $isi !== null && $isi !== '') {
                    $isi = null;
                    $ubah = true;
                } else {
                    $jalan($isi);
                }
            }
        };
        $jalan($data);
        return $ubah ? json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : $json;
    }

    // ---------------------------------------------------------------- identitas

    private function gantiIdentitas(): void
    {
        foreach (DB::table('students')->get() as $s) {
            $baru = $this->peta[mb_strtolower(trim((string) $s->nama_siswa))] ?? $s->nama_siswa;
            DB::table('students')->where('id_siswa', $s->id_siswa)->update([
                'nama_siswa' => $baru,
                'panggilan' => $s->panggilan ? explode(' ', $baru)[0] : null,
                'nisn' => $s->nisn ? '99' . str_pad((string) random_int(0, 99999999), 8, '0', STR_PAD_LEFT) : $s->nisn,
                'tempat_lahir' => $s->tempat_lahir ? 'Jayapura' : null,
                'jalan_siswa' => null, 'no_wa' => null, 'foto_path' => null, 'foto_asli_path' => null, 'foto_diperbarui' => null,
            ]);
        }
        foreach (DB::table('teachers')->get() as $g) {
            $inti = $this->tanpaGelar($g->nama_guru);
            $baru = $this->peta[mb_strtolower($inti)] ?? $inti;
            $gelar = preg_match('/(,\s*[A-Za-z.\s]+)$/u', (string) $g->nama_guru, $m) ? $m[1] : '';
            DB::table('teachers')->where('id_guru', $g->id_guru)->update(['nama_guru' => $baru . $gelar, 'nip_nik' => null, 'ttd_guru_url' => null, 'no_wa' => null]);
        }
        foreach (DB::table('master_ortu')->get() as $o) {
            DB::table('master_ortu')->where('id_ortu', $o->id_ortu)->update([
                'nama_ayah' => $this->samarkan($o->nama_ayah), 'nama_ibu' => $this->samarkan($o->nama_ibu), 'jalan_ortu' => null, 'no_wa' => null,
            ]);
        }
        foreach (DB::table('master_wali')->get() as $w) {
            DB::table('master_wali')->where('id_wali', $w->id_wali)->update(['nama_wali' => $this->samarkan($w->nama_wali), 'jalan_wali' => null, 'no_wa' => null]);
        }
        $ks = DB::table('school_settings')->first();
        if ($ks) {
            DB::table('school_settings')->where('id', $ks->id)->update([
                'nama_kepsek' => $this->samarkan($ks->nama_kepsek),
                'nip_kepsek' => null, 'ttd_kepsek_url' => null, 'no_wa_kepsek' => null, 'id_wa_group_guru' => null,
                'wa_api_token' => null, 'status_wa_api' => false, 'no_wa_admin' => null,
                'api_key_elevenlabs' => null, 'elevenlabs_voice_klon' => null, 'canva_client_id' => null, 'canva_client_secret' => null,
                'azure_speech_key' => null, 'stempel_url' => null, 'stempel_aktif' => false,
            ]);
        }
        DB::table('keu_tujuan_bayar')->update(['nomor' => '0800-0000-0000', 'atas_nama' => 'Bendahara Sekolah (contoh)']);
        $this->enkripsiUlangKunciAi();
    }

    /**
     * Situs demo memakai APP_KEY sendiri (DEMO_APP_KEY) agar tautan bertanda tangan dari demo tidak berlaku di situs
     * asli. Kunci AI (terenkripsi APP_KEY) dibuka dengan kunci situs asli lalu dienkripsi ulang dengan kunci demo.
     */
    private function enkripsiUlangKunciAi(): void
    {
        $kunci = (string) env('DEMO_APP_KEY', '');
        if ($kunci === '') {
            $this->warn('DEMO_APP_KEY kosong: kunci AI dikosongkan (AI tidak aktif di situs uji coba).');
        }
        $baru = $kunci !== '' ? new \Illuminate\Encryption\Encrypter(base64_decode(Str::after($kunci, 'base64:')), config('app.cipher')) : null;
        $kolom = ['api_key_gemini', 'api_key_qwen', 'api_key_claude', 'api_key_deepseek', 'api_key_openkey'];
        $ubah = [];
        $baris = DB::table('school_settings')->first();
        if (!$baris) return;
        foreach ($kolom as $k) {
            $nilai = $baris->{$k} ?? null;
            if (!$nilai) continue;
            try {
                $polos = \Illuminate\Support\Facades\Crypt::decryptString($nilai);
            } catch (\Throwable) {
                $polos = null;
            }
            $ubah[$k] = ($baru && $polos) ? $baru->encryptString($polos) : null;
        }
        // Kolom terenkripsi lain sudah dikosongkan di atas (WA, ElevenLabs, Canva, Azure)
        if ($ubah) DB::table('school_settings')->where('id', $baris->id)->update($ubah);
    }

    private function bersihkanPribadi(): void
    {
        $nol = [
            'tte_pengesahan' => ['goresan_url', 'stempel_url', 'nip'],
            'trans_jurnal' => ['lampiran_url'],
            'trans_jadwal' => ['lampiran_url', 'lampiran_nama'],
            'trans_rencana_remedial' => ['bukti_url'],
            'surat_masuk' => ['berkas_path', 'berkas_nama', 'berkas_mime'],
            'arsip_dokumen' => ['berkas_path', 'berkas_nama', 'berkas_mime', 'berkas_ukuran'],
            'render_api' => ['file_path', 'poster_path'],
            'penilaian_karya_siswa' => ['foto'],
            'paket_soal_jawaban' => ['foto'],
            'supervisi' => ['foto'],
            'tugas_kiriman' => ['berkas'],
            'tugas' => ['lampiran'],
            'pengumuman' => ['lampiran'],
            'kehadiran_staf_izin' => ['lampiran'],
        ];
        foreach ($nol as $tabel => $kolom) {
            if (!Schema::hasTable($tabel)) continue;
            DB::table($tabel)->update(array_fill_keys(array_filter($kolom, fn($k) => Schema::hasColumn($tabel, $k)), null));
        }
        // Catatan jurnal yang ditandai sensitif tidak ikut disalin isinya
        DB::table('trans_jurnal')->where('sensitif', true)->update(['narasi_kejadian' => '(Catatan sensitif — isi tidak disertakan di situs uji coba.)', 'ai_raw_response' => null]);
        if (Schema::hasColumn('kar_catatan', 'sensitif')) {
            DB::table('kar_catatan')->where('sensitif', true)->update(['keterangan' => '(Catatan sensitif — isi tidak disertakan.)', 'tindak_lanjut' => null]);
        }
        // Lokasi presensi staf (koordinat) dihapus
        if (Schema::hasTable('kehadiran_staf')) {
            DB::table('kehadiran_staf')->update(['lokasi_masuk' => null, 'lokasi_pulang' => null]);
        }
    }

    private function kosongkanTabel(): void
    {
        $tabel = [
            'personal_access_tokens', 'sessions', 'cache', 'cache_locks', 'jobs', 'failed_jobs', 'job_batches', 'password_reset_tokens',
            'log_aktivitas', 'log_perubahan', 'notifikasi_dibaca',
            'asisten_mcp', 'asisten_pemakaian', 'asisten_pesan', 'asisten_percakapan', 'api_klien', 'canva_token', 'render_api',
            'tte_profil', 'trans_kirim_akses', 'bk_sesi', 'bk_panggilan', 'bk_kasus',
            'uks_kunjungan', 'uks_pemeriksaan', 'uks_profil', 'trans_diagnostik_nonkognitif', 'trans_lampiran',
            'spmb_berkas', 'mutasi_berkas', 'trans_portofolio',
        ];
        $ada = array_values(array_filter($tabel, fn($t) => Schema::hasTable($t)));
        if ($ada) DB::statement('TRUNCATE ' . implode(', ', $ada) . ' RESTART IDENTITY CASCADE');
        // Calon siswa SPMB: dihapus kecuali yang sudah menjadi siswa (supaya riwayat mutasi masuk tetap utuh)
        DB::table('spmb_pendaftar')->whereNull('id_siswa')->delete();
        DB::table('spmb_pendaftar')->update(['no_wa' => '080000000000', 'alamat' => null, 'nisn' => null]);
    }

    /** Ganti nama asli di semua kolom teks/JSON seluruh tabel (narasi, catatan, arsip rapor, dst.). */
    private function gantiNamaDiTeks(): void
    {
        $kolom = DB::select("
            select table_name t, string_agg(quote_ident(column_name), ',') k
            from information_schema.columns c
            join pg_tables p on p.tablename = c.table_name and p.schemaname = 'public'
            where c.table_schema = 'public' and data_type in ('text', 'character varying', 'json', 'jsonb')
              and table_name not in ('migrations')
            group by table_name order by table_name");
        $total = 0;
        foreach ($kolom as $baris) {
            $daftar = array_values(array_filter(explode(',', $baris->k), fn($k) => !preg_match(self::KOLOM_TEKNIS, trim($k, '"'))));
            if (!$daftar) continue;
            $tipe = collect(DB::select("select quote_ident(column_name) k, data_type d from information_schema.columns where table_schema='public' and table_name = ?", [$baris->t]))->pluck('d', 'k');
            $pilih = implode(', ', array_map(fn($k) => "{$k}::text as {$k}", $daftar));
            foreach (DB::cursor("select ctid::text as _ctid, {$pilih} from \"{$baris->t}\"") as $r) {
                $ubah = [];
                foreach ($daftar as $k) {
                    $nama = trim($k, '"');
                    $lama = $r->{$nama} ?? null;
                    if ($lama === null) continue;
                    $baru = $this->samarkan($lama);
                    if (in_array($tipe[$k] ?? '', ['json', 'jsonb'], true)) $baru = $this->bersihkanJson($baru);
                    if ($baru !== $lama) $ubah[$k] = [$baru, $tipe[$k] ?? 'text'];
                }
                if (!$ubah) continue;
                $set = implode(', ', array_map(fn($k, $v) => "{$k} = ?::" . ($v[1] === 'character varying' ? 'varchar' : $v[1]), array_keys($ubah), $ubah));
                DB::update("update \"{$baris->t}\" set {$set} where ctid = ?::tid", [...array_column($ubah, 0), $r->_ctid]);
                $total++;
            }
        }
        $this->line("Nama di teks diganti pada {$total} baris.");
    }

    // ---------------------------------------------------------------- akun

    private function akunUjiCoba(): void
    {
        // Semua akun asli dinonaktifkan dengan sandi acak; email diganti
        foreach (DB::table('users')->get() as $a) {
            DB::table('users')->where('id', $a->id)->update([
                'name' => $this->samarkan($a->name),
                'email' => 'akun' . $a->id . '@uji.saprapor.invalid',
                'password' => Hash::make(Str::random(40)), 'remember_token' => null, 'aktif' => false, 'login_terakhir' => null,
            ]);
        }

        // Kelas contoh: yang nilainya paling banyak; wali kelasnya dan guru mapel lain di kelas itu
        $kelas = DB::table('trans_nilai')->join('students', 'students.id_siswa', '=', 'trans_nilai.id_siswa')
            ->select('students.id_kelas', DB::raw('count(*) n'))->groupBy('students.id_kelas')->orderByDesc('n')->value('students.id_kelas');
        $wali = DB::table('wali_kelas_periode')->where('id_kelas', $kelas)->orderByDesc('id')->value('id_guru')
            ?? DB::table('classes')->where('id_kelas', $kelas)->value('wali_kelas');
        $guru = DB::table('trans_nilai')->join('students', 'students.id_siswa', '=', 'trans_nilai.id_siswa')
            ->where('students.id_kelas', $kelas)->whereNotNull('trans_nilai.id_guru')->where('trans_nilai.id_guru', '!=', $wali)
            ->select('trans_nilai.id_guru', DB::raw('count(*) n'))->groupBy('trans_nilai.id_guru')->orderByDesc('n')->value('trans_nilai.id_guru')
            ?? DB::table('teachers')->where('id_guru', '!=', $wali)->value('id_guru');
        $ortu = DB::table('students')->where('id_kelas', $kelas)->whereNotNull('id_ortu')->orderBy('nama_siswa')->value('id_ortu');

        $tautan = [
            'catrina' => [],
            'demo_kepsek' => [],
            'demo_wali' => ['id_guru' => $wali],
            'demo_guru' => ['id_guru' => $guru],
            'demo_ortu' => ['id_ortu' => $ortu],
        ];
        $nama = [
            'catrina' => 'Bu Catrina (Penguji TDU)',
            'demo_kepsek' => DB::table('school_settings')->value('nama_kepsek') ?: 'Kepala Sekolah (contoh)',
            'demo_wali' => $wali ? DB::table('teachers')->where('id_guru', $wali)->value('nama_guru') : 'Wali Kelas (contoh)',
            'demo_guru' => $guru ? DB::table('teachers')->where('id_guru', $guru)->value('nama_guru') : 'Guru (contoh)',
            'demo_ortu' => 'Orang Tua (contoh)',
        ];
        foreach (SitusDemo::AKUN as $username => [$peran]) {
            DB::table('users')->updateOrInsert(['username' => $username], [
                'name' => $nama[$username], 'email' => $username . '@uji.saprapor.invalid', 'role' => $peran,
                'password' => Hash::make(Str::random(40)), 'aktif' => false, 'wajib_ganti_password' => false,
                'id_guru' => $tautan[$username]['id_guru'] ?? null, 'id_ortu' => $tautan[$username]['id_ortu'] ?? null,
                'id_siswa' => null, 'id_wali' => null, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->line("Akun uji coba: kelas contoh {$kelas}, wali {$wali}, guru {$guru}, ortu {$ortu}.");
    }

    private function tabelStatus(): void
    {
        Schema::dropIfExists('demo_status');
        Schema::create('demo_status', function ($t) {
            $t->unsignedSmallInteger('id')->primary();
            $t->string('status', 12)->default('BELUM'); // BELUM, SIAP, BERJALAN, SELESAI
            $t->string('akun_utama', 60)->default(SitusDemo::AKUN_UTAMA);
            $t->timestamp('templat_dibuat')->nullable();
            $t->timestamp('diaktifkan_pada')->nullable();
            $t->timestamp('mulai_pada')->nullable();
            $t->timestamp('berakhir_pada')->nullable();
            $t->timestamp('selesai_pada')->nullable();
            $t->unsignedSmallInteger('jam_uji')->default(SitusDemo::JAM_UJI);
            $t->unsignedSmallInteger('batas_ai_harian')->default(SitusDemo::BATAS_AI);
            $t->timestamps();
        });
        DB::table('demo_status')->insert(['id' => 1, 'status' => 'BELUM', 'templat_dibuat' => now(), 'created_at' => now(), 'updated_at' => now()]);
    }
}
