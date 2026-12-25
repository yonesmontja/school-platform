<?php

namespace App\Support;

/**
 * Pohon wilayah Atlas Papua: Tanah Papua (6 provinsi sesudah pemekaran 2022) → kabupaten/kota → distrik Nabire.
 * - Provinsi & pembagian kabupaten: UU 14/2022 (Papua Selatan), 15/2022 (Papua Tengah), 16/2022 (Papua Pegunungan),
 *   29/2022 (Papua Barat Daya); sisanya Papua dan Papua Barat.
 * - Distrik Nabire & luasnya: COD-AB Indonesia (BPS, versi 2020-04-01, CC BY-IGO) lewat HDX. Distrik pemekaran sesudah
 *   2020 belum tercakup.
 * - Garis kabupaten di peta (apps/web/public/atlas/papua-kabupaten.json): geoBoundaries IDN ADM2 (BPS 2020, CC BY 3.0 IGO),
 *   disederhanakan.
 * Kode: "tanah-papua", "prov:PAPUA_TENGAH", "kab:Nabire", "distrik:IDN.034.004.008".
 */
class AtlasPapua
{
    public const AKAR = 'tanah-papua';

    public const PROVINSI = [
        'PAPUA' => ['nama' => 'Papua', 'ibu_kota' => 'Jayapura', 'kabupaten' => ['Jayapura', 'Kota Jayapura', 'Keerom', 'Sarmi', 'Mamberamo Raya', 'Biak Numfor', 'Supiori', 'Kepulauan Yapen', 'Waropen']],
        'PAPUA_TENGAH' => ['nama' => 'Papua Tengah', 'ibu_kota' => 'Nabire', 'kabupaten' => ['Nabire', 'Puncak Jaya', 'Paniai', 'Mimika', 'Puncak', 'Dogiyai', 'Intan Jaya', 'Deiyai']],
        'PAPUA_PEGUNUNGAN' => ['nama' => 'Papua Pegunungan', 'ibu_kota' => 'Wamena', 'kabupaten' => ['Jayawijaya', 'Pegunungan Bintang', 'Yahukimo', 'Tolikara', 'Mamberamo Tengah', 'Yalimo', 'Lanny Jaya', 'Nduga']],
        'PAPUA_SELATAN' => ['nama' => 'Papua Selatan', 'ibu_kota' => 'Merauke', 'kabupaten' => ['Merauke', 'Boven Digoel', 'Mappi', 'Asmat']],
        'PAPUA_BARAT' => ['nama' => 'Papua Barat', 'ibu_kota' => 'Manokwari', 'kabupaten' => ['Manokwari', 'Manokwari Selatan', 'Pegunungan Arfak', 'Teluk Bintuni', 'Teluk Wondama', 'Fakfak', 'Kaimana']],
        'PAPUA_BARAT_DAYA' => ['nama' => 'Papua Barat Daya', 'ibu_kota' => 'Sorong', 'kabupaten' => ['Sorong', 'Kota Sorong', 'Raja Ampat', 'Sorong Selatan', 'Maybrat', 'Tambrauw']],
    ];

    public const DISTRIK_NABIRE = [
        ['kode' => 'IDN.034.004.001', 'nama' => 'Uwapa', 'luas_km2' => 619.5],
        ['kode' => 'IDN.034.004.002', 'nama' => 'Menou', 'luas_km2' => 855.6],
        ['kode' => 'IDN.034.004.003', 'nama' => 'Dipa', 'luas_km2' => 958.0],
        ['kode' => 'IDN.034.004.004', 'nama' => 'Yaur', 'luas_km2' => 1622.8],
        ['kode' => 'IDN.034.004.005', 'nama' => 'Teluk Umar', 'luas_km2' => 603.8],
        ['kode' => 'IDN.034.004.006', 'nama' => 'Wanggar', 'luas_km2' => 111.2],
        ['kode' => 'IDN.034.004.007', 'nama' => 'Nabire Barat', 'luas_km2' => 81.7],
        ['kode' => 'IDN.034.004.008', 'nama' => 'Nabire', 'luas_km2' => 123.6],
        ['kode' => 'IDN.034.004.009', 'nama' => 'Teluk Kimi', 'luas_km2' => 199.1],
        ['kode' => 'IDN.034.004.010', 'nama' => 'Napan', 'luas_km2' => 1046.0],
        ['kode' => 'IDN.034.004.011', 'nama' => 'Makimi', 'luas_km2' => 1050.7],
        ['kode' => 'IDN.034.004.012', 'nama' => 'Wapoga', 'luas_km2' => 729.4],
        ['kode' => 'IDN.034.004.013', 'nama' => 'Siriwo', 'luas_km2' => 2019.9],
        ['kode' => 'IDN.034.004.014', 'nama' => 'Yaro', 'luas_km2' => 2243.4],
    ];

    public const SUMBER = [
        ['nama' => 'UU 14, 15, 16, dan 29 Tahun 2022 (pembentukan provinsi di Tanah Papua)', 'url' => 'https://peraturan.go.id'],
        ['nama' => 'COD-AB Indonesia, BPS 2020 (CC BY-IGO), via HDX', 'url' => 'https://data.humdata.org/dataset/cod-ab-idn'],
        ['nama' => 'geoBoundaries IDN ADM2 (BPS 2020, CC BY 3.0 IGO)', 'url' => 'https://www.geoboundaries.org'],
    ];

    /** Semua simpul wilayah datar: {kode, tingkat, nama, induk, ...}. */
    public static function wilayah(): array
    {
        $hasil = [['kode' => self::AKAR, 'tingkat' => 'tanah', 'nama' => 'Tanah Papua', 'induk' => null]];
        foreach (self::PROVINSI as $kp => $p) {
            $hasil[] = ['kode' => "prov:{$kp}", 'tingkat' => 'provinsi', 'nama' => $p['nama'], 'induk' => self::AKAR, 'ibu_kota' => $p['ibu_kota']];
            foreach ($p['kabupaten'] as $k) {
                $hasil[] = ['kode' => "kab:{$k}", 'tingkat' => 'kabupaten', 'nama' => $k, 'induk' => "prov:{$kp}"];
            }
        }
        foreach (self::DISTRIK_NABIRE as $d) {
            $hasil[] = ['kode' => "distrik:{$d['kode']}", 'tingkat' => 'distrik', 'nama' => $d['nama'], 'induk' => 'kab:Nabire', 'luas_km2' => $d['luas_km2']];
        }
        return $hasil;
    }

    public static function ada(string $kode): bool
    {
        return in_array($kode, array_column(self::wilayah(), 'kode'), true);
    }
}
