"""FBD SAPrapor (PNG) — alur PBPM Realita → Imajinasi → Pemaknaan, 14 blok + 3 gerbang + 7 fungsi pendukung."""
import sys
from PIL import Image, ImageDraw, ImageFont
from data_konsep import ZONA, BLOK, PENDUKUNG

FON = "C:/Windows/Fonts/"
def f(n, b=False): return ImageFont.truetype(FON + ("segoeuib.ttf" if b else "segoeui.ttf"), n)

W, H = 2600, 1735
img = Image.new("RGB", (W, H), "white")
d = ImageDraw.Draw(img)
BW, BH, GAP, MX = 380, 250, 36, 60
ZY = {"I": 200, "II": 610, "III": 1020}
WARNA = {z[0]: z[3] for z in ZONA}

def bungkus(teks, font, lebar):
    baris, kini = [], ""
    for k in teks.split():
        coba = (kini + " " + k).strip()
        if font.getlength(coba) <= lebar: kini = coba
        else:
            if kini: baris.append(kini)
            kini = k
    if kini: baris.append(kini)
    return baris

def tulis(x, y, teks, font, lebar, isi="#222", jarak=4, maks=99):
    for i, b in enumerate(bungkus(teks, font, lebar)[:maks]):
        d.text((x, y), b, font=font, fill=isi)
        y += font.size + jarak
    return y

# Judul
d.text((MX, 28), "Functional Block Diagram — Alur Pembelajaran PBPM di SAPrapor (Sekolah Anak Papua, Nabire)", font=f(38, True), fill="#14213D")
d.text((MX, 82), "Kurikulum inti: Pengkajian Budaya Papua dan Modernisasi (PBPM) — Realita → Imajinasi → Makna → Produk anak tanpa peringkat. "
       "Kurikulum nasional (KTSP → Kurikulum Merdeka → Pembelajaran Mendalam) diadopsi untuk pelaporan ke dinas.", font=f(20), fill="#444")
d.text((MX, 112), "Huruf kecil di setiap blok menunjukkan fungsi pendukung yang dipakai (lihat pita bawah). Panah putus-putus = siklus umpan balik/perbaikan.", font=f(18), fill="#666")

# Pita zona
for kode, nama, ket, warna in ZONA:
    y = ZY[kode] - 18
    d.rounded_rectangle((MX - 30, y, W - MX + 30, y + BH + 118), 18, outline=warna, width=3, fill="#FAFBFC")
    d.text((MX - 18, y + 6), f"ZONA {kode} · {nama} — {ket}", font=f(22, True), fill=warna)

def posisi(zona):
    anggota = [b for b in BLOK if b[1] == zona]
    n = len(anggota)
    lebar_total = W - 2 * MX
    langkah = (lebar_total - BW) / (n - 1)
    xs = [MX + i * langkah for i in range(n)]
    if zona == "II": xs = xs[::-1]  # pola ular: baris tengah dari kanan ke kiri
    return {b[0]: (xs[i], ZY[zona] + 52) for i, b in enumerate(anggota)}

POS = {}
for z in ("I", "II", "III"): POS.update(posisi(z))

def pusat(k):
    x, y = POS[k]
    return x + BW / 2, y + BH / 2

for b in BLOK:
    kode, zona, nama, alat, pelaku, kendali, dukung = b[:7]
    x, y = POS[kode]
    warna = WARNA[zona]
    if kode[0] in "GD":
        cx, cy = x + BW / 2, y + BH / 2
        d.polygon([(cx, y), (x + BW, cy), (cx, y + BH), (x, cy)], fill="#FFF4D6", outline="#C99700", width=4)
        yy = tulis(x + 85, y + 62, nama.replace("Gerbang ", ""), f(19, True), BW - 170, "#6B4F00")
        tulis(x + 85, yy + 2, kendali, f(15), BW - 170, "#6B4F00", maks=4)
        continue
    d.rounded_rectangle((x, y, x + BW, y + BH), 14, fill="white", outline=warna, width=3)
    d.rounded_rectangle((x, y, x + BW, y + 50), 14, fill=warna)
    d.rectangle((x, y + 30, x + BW, y + 50), fill=warna)
    d.ellipse((x + 10, y + 8, x + 44, y + 42), fill="white")
    d.text((x + 27, y + 25), kode, font=f(19, True), fill=warna, anchor="mm")
    tulis(x + 54, y + 4, nama, f(19, True), BW - 62, "white", jarak=1, maks=2)
    yy = y + 58
    yy = tulis(x + 12, yy, "Alat: " + alat, f(15), BW - 24, "#222", 2, 4)
    yy = tulis(x + 12, yy + 2, "Pelaku: " + pelaku, f(15), BW - 24, "#1F3B73", 2, 2)
    tulis(x + 12, yy + 2, "Kendali: " + kendali, f(15), BW - 24, "#555", 2, 3)
    cx = x + BW - 12
    for k in reversed([s.strip() for s in dukung.split(",")]):
        warna_k = next(p[3] for p in PENDUKUNG if p[0] == k)
        d.rounded_rectangle((cx - 26, y + BH - 34, cx, y + BH - 8), 6, fill=warna_k)
        d.text((cx - 13, y + BH - 21), k, font=f(15, True), fill="white", anchor="mm")
        cx -= 32

def panah(p, q, warna="#333", putus=False, teks=None, lebar=4):
    (x1, y1), (x2, y2) = p, q
    if putus:
        import math
        L = math.hypot(x2 - x1, y2 - y1); n = int(L // 18)
        for i in range(0, n, 2):
            a, b = i / n, min((i + 1) / n, 1)
            d.line((x1 + (x2 - x1) * a, y1 + (y2 - y1) * a, x1 + (x2 - x1) * b, y1 + (y2 - y1) * b), fill=warna, width=lebar)
    else:
        d.line((x1, y1, x2, y2), fill=warna, width=lebar)
    if teks:
        d.text(((x1 + x2) / 2 - 10, (y1 + y2) / 2 - 28), teks, font=f(17, True), fill=warna)

def kepala(q, arah, warna="#333"):
    x, y = q; s = 14
    pts = {"kanan": [(x, y), (x - s, y - s / 1.4), (x - s, y + s / 1.4)], "kiri": [(x, y), (x + s, y - s / 1.4), (x + s, y + s / 1.4)],
           "bawah": [(x, y), (x - s / 1.4, y - s), (x + s / 1.4, y - s)], "atas": [(x, y), (x - s / 1.4, y + s), (x + s / 1.4, y + s)]}[arah]
    d.polygon(pts, fill=warna)

def tepi(k, sisi):
    x, y = POS[k]
    return {"kanan": (x + BW, y + BH / 2), "kiri": (x, y + BH / 2), "atas": (x + BW / 2, y), "bawah": (x + BW / 2, y + BH)}[sisi]

# Alur horizontal per zona
urut = {"I": ["1", "2", "3", "4", "G1"], "II": ["5", "6", "7", "8", "9", "D1"], "III": ["10", "11", "D2", "12", "13", "14"]}
for z, ks in urut.items():
    for a, b in zip(ks, ks[1:]):
        if z == "II":
            p, q = tepi(a, "kiri"), tepi(b, "kanan"); panah(p, q); kepala(q, "kiri")
        else:
            p, q = tepi(a, "kanan"), tepi(b, "kiri"); panah(p, q, teks="Ya" if a in ("G1", "D2") else None); kepala(q, "kanan")

# Antar zona (pola ular)
def siku(a, b, teks=None):
    p, q = tepi(a, "bawah"), tepi(b, "atas")
    ym = (p[1] + q[1]) / 2
    panah(p, (p[0], ym)); panah((p[0], ym), (q[0], ym)); panah((q[0], ym), q); kepala(q, "bawah")
    if teks: d.text((p[0] + 10, ym - 30), teks, font=f(17, True), fill="#333")
siku("G1", "5", "Ya: dijadwalkan")
siku("D1", "10", "Ya: tuntas")

MERAH = "#B03A2E"
# G1 tidak → revisi perangkat (kembali ke 4)
p = tepi("G1", "atas"); q = tepi("4", "atas")
panah(p, (p[0], p[1] - 16), MERAH, True, lebar=3); panah((p[0], p[1] - 16), (q[0], p[1] - 16), MERAH, True, lebar=3)
panah((q[0], p[1] - 16), q, MERAH, True, lebar=3); kepala(q, "bawah", MERAH)
d.text((q[0] + 20, p[1] - 42), "Tidak: revisi perangkat/tema", font=f(16, True), fill=MERAH)
# D1 tidak → remedial ke 9
p = tepi("D1", "atas"); q = tepi("9", "atas")
panah(p, (p[0], p[1] - 16), MERAH, True, lebar=3); panah((p[0], p[1] - 16), (q[0], p[1] - 16), MERAH, True, lebar=3)
panah((q[0], p[1] - 16), q, MERAH, True, lebar=3); kepala(q, "bawah", MERAH)
d.text((q[0] + 20, p[1] - 42), "Tidak: remedial/pengayaan per indikator → nilai ulang", font=f(16, True), fill=MERAH)
# D2 tidak → perbaiki rapor (11)
p = tepi("D2", "bawah"); q = tepi("11", "bawah")
panah(p, (p[0], p[1] + 16), MERAH, True, lebar=3); panah((p[0], p[1] + 16), (q[0], p[1] + 16), MERAH, True, lebar=3)
panah((q[0], p[1] + 16), q, MERAH, True, lebar=3); kepala(q, "atas", MERAH)
d.text((q[0] + 20, p[1] + 20), "Tidak: perbaiki nilai/deskripsi", font=f(16, True), fill=MERAH)

# Siklus makna: 14 → 3 (sisi kanan, naik)
ORANYE = "#D98E04"
p = tepi("14", "kanan"); q = tepi("3", "atas"); xr = W - MX + 14
panah(p, (xr, p[1]), ORANYE, True); panah((xr, p[1]), (xr, ZY["I"] - 34), ORANYE, True)
panah((xr, ZY["I"] - 34), (q[0], ZY["I"] - 34), ORANYE, True); panah((q[0], ZY["I"] - 34), q, ORANYE, True); kepala(q, "bawah", ORANYE)
d.text((q[0] + 20, ZY["I"] - 62), "Siklus makna: umpan balik orang tua, supervisi & refleksi memperbarui tema dan perangkat (Blok 14 → Blok 3)", font=f(16, True), fill=ORANYE)

# Fungsi pendukung
y0 = 1455
d.text((MX, y0), "FUNGSI PENDUKUNG LINTAS PROSES", font=f(22, True), fill="#14213D")
lw = (W - 2 * MX - 6 * 20) / 7
for i, (k, nama, ket, warna) in enumerate(PENDUKUNG):
    x = MX + i * (lw + 20); y = y0 + 40
    d.rounded_rectangle((x, y, x + lw, y + 170), 12, outline=warna, width=3, fill="white")
    d.rounded_rectangle((x, y, x + lw, y + 64), 12, fill=warna); d.rectangle((x, y + 40, x + lw, y + 64), fill=warna)
    d.text((x + 14, y + 8), k, font=f(24, True), fill="white")
    tulis(x + 46, y + 6, nama, f(17, True), lw - 56, "white", 0, 2)
    tulis(x + 12, y + 76, ket, f(16), lw - 24, "#333", 3, 9)

d.text((MX, H - 36), "Sumber: rekayasa balik repositori school-platform (Next.js + Laravel + PostgreSQL), 160 tabel · 795 rute API · 83 halaman · roadmap baris 1–41. Disusun 16 Des 2026.",
       font=f(16), fill="#777")
img.save(sys.argv[1] if len(sys.argv) > 1 else "FBD_SAPrapor_PBPM_v1.png")
print("ok")
