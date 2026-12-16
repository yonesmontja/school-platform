# Sumber workbook konsep SAPrapor

Membangkitkan ulang `../SAPrapor_Konsep_URS_ARS_FBD_v1.0.xlsx` dan `../FBD_SAPrapor_PBPM_v1.png`. Perlu Python dengan openpyxl dan Pillow, serta font Segoe UI (Windows).

1. Simpan jumlah baris per tabel ke `tabel.txt` (format `nama=jumlah`), dari `php artisan tinker` di container `school_core_api`.
2. Simpan rute API ke `rute.json`: `docker exec school_core_api php artisan route:list --path=api --json > rute.json`.
3. Jalankan `python buat_fbd.py ../FBD_SAPrapor_PBPM_v1.png`, lalu `python buat_xlsx.py ../SAPrapor_Konsep_URS_ARS_FBD_v1.0.xlsx`.

Isi konsep (RIM, URS, blok FBD, dan seterusnya) ada di `data_konsep.py` dan `buat_xlsx.py`.
