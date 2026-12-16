# Sumber workbook konsep SAPrapor

Membangkitkan ulang `../SAPrapor_Konsep_URS_ARS_FBD_v1.0.xlsx` dan `../FBD_SAPrapor_PBPM_v1.png`. Perlu Python dengan openpyxl dan Pillow, serta font Segoe UI (Windows).

1. Simpan jumlah baris per tabel ke `tabel.txt` (format `nama=jumlah`), dari `php artisan tinker` di container `school_core_api`.
2. Simpan rute API ke `rute.json`: `docker exec school_core_api php artisan route:list --path=api --json > rute.json`.
3. Jalankan `python buat_fbd.py ../FBD_SAPrapor_PBPM_v1.png`, lalu `python buat_xlsx.py ../SAPrapor_Konsep_URS_ARS_FBD_v1.0.xlsx`.

Isi konsep (RIM, URS, blok FBD, dan seterusnya) ada di `data_konsep.py` dan `buat_xlsx.py`.

## Versi Word & PDF (siap tanda tangan)

Dibangun dari workbook, jadi isinya selalu sama dengan Excel. Perlu Node dengan paket `docx` dan Microsoft Word (Windows).

1. `python ekspor_json.py ../SAPrapor_Konsep_URS_ARS_FBD_v1.0.xlsx konsep.json`
2. `node buat_docx.js konsep.json ../FBD_SAPrapor_PBPM_v1.png ../SAPrapor_Konsep_URS_ARS_FBD_v1.0.docx` (pasang dulu `npm i docx` di folder sementara dan arahkan `NODE_PATH` ke sana)
3. `powershell -ExecutionPolicy Bypass -File word_ke_pdf.ps1 ../SAPrapor_Konsep_URS_ARS_FBD_v1.0.docx <path-absolut>.pdf`: Word memperbarui Daftar Isi dan nomor halaman, lalu mengekspor PDF.

Lembar Pengesahan (halaman 2) memuat empat kotak tanda tangan: Disusun (Tim Pengembang), Diperiksa (Wakakur), Disetujui (Kepala Sekolah), Mengetahui (Ketua Yayasan). Isi nama di `buat_docx.js` bagian `pengesahan` bila ingin tercetak.
