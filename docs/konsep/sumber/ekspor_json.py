"""Ambil isi workbook konsep (tabel per sheet) menjadi JSON untuk buat_docx.js.

Pakai: python ekspor_json.py ../SAPrapor_Konsep_URS_ARS_FBD_v1.0.xlsx konsep.json
Workbook adalah sumber kebenaran; versi Word/PDF dibangun dari sini supaya isinya selalu sama.
"""
import json, sys
from openpyxl import load_workbook

wb = load_workbook(sys.argv[1])
hasil = {"tabel": {}, "teks": {}}
for ws in wb.worksheets:
    for nama, ref in ws.tables.items():
        baris = [[("" if c.value is None else c.value) for c in r] for r in ws[ref]]
        hasil["tabel"][nama] = {"kepala": baris[0], "isi": baris[1:]}
sampul = wb["0_Sampul"]
hasil["teks"]["identitas"] = [[sampul.cell(row=r, column=1).value, sampul.cell(row=r, column=2).value]
                              for r in range(4, 40) if sampul.cell(row=r, column=1).value and sampul.cell(row=r, column=2).value
                              and not str(sampul.cell(row=r, column=1).value)[:1].isdigit()]
ps = wb["2_Problem_WWW"]
hasil["teks"]["problem"] = [ps.cell(row=r, column=1).value for r in range(4, 7)]
json.dump(hasil, open(sys.argv[2], "w", encoding="utf8"), ensure_ascii=False, indent=1)
print("ok", {k: len(v["isi"]) for k, v in hasil["tabel"].items()})
