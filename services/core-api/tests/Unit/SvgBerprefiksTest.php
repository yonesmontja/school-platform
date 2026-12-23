<?php

namespace Tests\Unit;

use App\Services\BankSoalService;
use App\Services\BersihAset;
use PHPUnit\Framework\TestCase;

/**
 * HIGH-4: pembersih SVG menilai elemen & atribut dari nama lokal + namespace, bukan nodeName.
 * Awalan bebas dipilih pengunggah, jadi xmlns:x="…/xlink" x:href="https://…" tetap harus dikenali sebagai tautan.
 */
class SvgBerprefiksTest extends TestCase
{
    private const SVG = 'xmlns="http://www.w3.org/2000/svg"';

    public function test_tautan_xlink_dengan_awalan_lain_dibuang(): void
    {
        $hasil = BersihAset::svg('<svg ' . self::SVG . ' xmlns:x="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">'
            . '<image x:href="https://luar.example/a.png" width="10" height="10"/><use x:href="https://luar.example/b.svg#a"/></svg>');
        $this->assertStringNotContainsString('luar.example', $hasil);
    }

    public function test_atribut_dan_elemen_namespace_asing_dibuang(): void
    {
        $hasil = BersihAset::svg('<svg ' . self::SVG . ' xmlns:e="http://www.w3.org/2001/xml-events" viewBox="0 0 10 10">'
            . '<rect e:onload="alert(1)" width="5" height="5"/>'
            . '<h:image xmlns:h="http://www.w3.org/1999/xhtml" src="https://luar.example/c.png"/>'
            . '<style xmlns="http://www.w3.org/1999/xhtml">a{}</style></svg>');
        $this->assertStringNotContainsString('alert', $hasil);
        $this->assertStringNotContainsString('h:image', $hasil);
        $this->assertStringNotContainsString('<style', $hasil);
        $this->assertStringContainsString('<rect', $hasil);
    }

    public function test_svg_sah_tetap_utuh(): void
    {
        $hasil = BersihAset::svg('<svg ' . self::SVG . ' xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">'
            . '<defs><circle id="b" r="2"/></defs><use xlink:href="#b" x="5"/>'
            . '<text xml:space="preserve">Hai</text><style>.a{fill:red}</style></svg>');
        $this->assertStringContainsString('xlink:href="#b"', $hasil);
        $this->assertStringContainsString('xml:space="preserve"', $hasil);
        $this->assertStringContainsString('<style>', $hasil);

        // Tanpa xmlns sama sekali (akar & anak tanpa namespace) tetap diterima
        $polos = BersihAset::svg('<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>');
        $this->assertStringContainsString('<rect', $polos);
    }

    public function test_diagram_ai_bank_soal_juga_memakai_namespace(): void
    {
        $hasil = BankSoalService::sanitasiSvg('<svg ' . self::SVG . ' xmlns:x="http://www.w3.org/1999/xlink" xmlns:h="http://www.w3.org/1999/xhtml" viewBox="0 0 10 10">'
            . '<use x:href="https://luar.example/b.svg#a"/><use x:href="#a"/><h:title>asing</h:title><rect h:fill="red" width="5" height="5"/></svg>');
        $this->assertStringNotContainsString('luar.example', $hasil);
        $this->assertStringContainsString('x:href="#a"', $hasil);
        $this->assertStringNotContainsString('asing', $hasil);
        $this->assertStringNotContainsString('h:fill', $hasil);
    }
}
