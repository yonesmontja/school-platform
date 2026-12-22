<?php

namespace App\Services;

use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Unduhan dari URL kiriman pengguna/penyedia dengan pelindung SSRF yang sama di semua tempat:
 * - hanya skema yang diizinkan, tanpa user:sandi di URL, port terbatas;
 * - setiap alamat IP hasil DNS harus publik (bukan privat, loopback, link-local, cadangan, CGNAT, atau IPv4 dalam IPv6);
 * - alamat yang sudah dicek dipaku ke koneksi (CURLOPT_RESOLVE) sehingga DNS tidak bisa diganti di antara cek dan unduh;
 * - pengalihan tidak diikuti otomatis: tiap tujuan baru dicek ulang dengan aturan yang sama.
 */
class UnduhAman
{
    /** Penerjemah nama host → daftar IP (bisa diganti di tes agar tidak bergantung DNS). */
    public static ?\Closure $resolver = null;

    public const PORT_BAWAAN = ['http' => 80, 'https' => 443];
    public const PORT_BOLEH = [80, 443, 8080, 8443];

    /**
     * @return array{0: string, 1: int, 2: string} host, port, IP yang dipakai
     * @throws RuntimeException bila URL tidak boleh diunduh
     */
    public static function cek(string $url, array $skema = ['https']): array
    {
        $u = parse_url($url);
        $s = strtolower($u['scheme'] ?? '');
        if (!in_array($s, $skema, true) || empty($u['host']) || isset($u['user']) || isset($u['pass'])) {
            throw new RuntimeException('Hanya URL ' . implode('/', $skema) . " yang diterima: {$url}");
        }
        $port = (int) ($u['port'] ?? self::PORT_BAWAAN[$s]);
        if (!in_array($port, self::PORT_BOLEH, true)) throw new RuntimeException("Port URL tidak diizinkan: {$url}");
        $host = strtolower(trim($u['host'], '[]'));
        $ip = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : self::cari($host);
        if (!$ip) throw new RuntimeException("Nama host tidak ditemukan: {$host}");
        foreach ($ip as $a) {
            if (!self::ipPublik($a)) throw new RuntimeException("Alamat jaringan internal tidak diizinkan: {$host}");
        }
        return [$host, $port, $ip[0]];
    }

    public static function boleh(string $url, array $skema = ['https']): bool
    {
        try {
            self::cek($url, $skema);
            return true;
        } catch (RuntimeException) {
            return false;
        }
    }

    /**
     * GET dengan IP terpaku; pengalihan diikuti manual (maks. $maksAlih) dan tiap tujuan dicek ulang.
     * @throws RuntimeException bila URL atau salah satu tujuan pengalihannya tidak boleh
     */
    public static function get(string $url, array $skema = ['https'], int $timeout = 30, array $header = [], int $maksAlih = 3): Response
    {
        $tujuan = $url;
        for ($i = 0; $i <= $maksAlih; $i++) {
            [$host, $port, $ip] = self::cek($tujuan, $skema);
            $res = Http::timeout($timeout)->withHeaders($header)->withOptions([
                'allow_redirects' => false,
                'curl' => [CURLOPT_RESOLVE => ["{$host}:{$port}:" . (str_contains($ip, ':') ? "[{$ip}]" : $ip)]],
            ])->get($tujuan);
            if (!$res->redirect() || !$res->header('Location')) return $res;
            $tujuan = (string) \GuzzleHttp\Psr7\UriResolver::resolve(new \GuzzleHttp\Psr7\Uri($tujuan), new \GuzzleHttp\Psr7\Uri($res->header('Location')));
        }
        throw new RuntimeException('Terlalu banyak pengalihan tautan.');
    }

    /** IP publik saja: tolak privat, cadangan, loopback, link-local, CGNAT (100.64/10), dan IPv4 yang dibungkus IPv6. */
    public static function ipPublik(string $ip): bool
    {
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return false;
        $biner = inet_pton($ip);
        if ($biner === false) return false;
        if (strlen($biner) === 16) {
            // ::ffff:a.b.c.d, ::a.b.c.d, 64:ff9b::a.b.c.d (NAT64) → nilai dengan IPv4 di dalamnya
            $awal = substr($biner, 0, 12);
            if ($awal === str_repeat("\0", 10) . "\xff\xff" || $awal === str_repeat("\0", 12) || str_starts_with($biner, "\x00\x64\xff\x9b")) {
                return self::ipPublik(inet_ntop(substr($biner, 12)));
            }
            return !in_array(ord($biner[0]) & 0xFE, [0xFC], true) && !(ord($biner[0]) === 0xFE && (ord($biner[1]) & 0xC0) === 0x80);
        }
        [$a, $b] = [ord($biner[0]), ord($biner[1])];
        return !($a === 100 && $b >= 64 && $b <= 127) && $a !== 0;
    }

    private static function cari(string $host): array
    {
        if (self::$resolver) return (self::$resolver)($host) ?: [];
        return array_values(array_unique(array_merge(
            array_column(@dns_get_record($host, DNS_A) ?: [], 'ip'),
            array_column(@dns_get_record($host, DNS_AAAA) ?: [], 'ipv6'),
        )));
    }
}
