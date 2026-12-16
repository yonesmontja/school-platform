# Buka .docx di Microsoft Word, perbarui Daftar Isi & nomor halaman, simpan, lalu ekspor PDF.
# Pakai: powershell -ExecutionPolicy Bypass -File word_ke_pdf.ps1 <docx> <pdf>
param([string]$Docx, [string]$Pdf)
$Docx = (Resolve-Path $Docx).Path
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $doc = $word.Documents.Open($Docx)
  foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
  $doc.Fields.Update() | Out-Null
  $doc.Repaginate()
  foreach ($toc in $doc.TablesOfContents) { $toc.UpdatePageNumbers() }
  $doc.Save()
  Write-Output ("halaman: " + $doc.ComputeStatistics(2))
  $doc.Close(0)
  $doc = $word.Documents.Open($Docx, $false, $true)
  $doc.ExportAsFixedFormat($Pdf, 17, $false, 0, 0, 0, 0, 0, $true, $true, 1)  # 17 = PDF, bookmark dari judul
  try { $doc.Close(0) } catch { }  # Word kadang sudah melepas dokumen sesudah ekspor; PDF tetap jadi
} finally {
  $word.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
}
