# Bab VI Metode Pengukuran dan Analisis Data

Bab ini menjelaskan secara ilmiah dan sistematis setiap metode pengukuran dan analisis statistik yang dipakai SAPrapor: dasar teori, rumus, asumsi, batas data minimal, contoh penerapan langsung di aplikasi, dan tindak lanjut yang dianjurkan. Bab ini adalah wujud prinsip **Aset + STES = Abad 21** di sisi teknologi. Sekolah tidak hanya *mengajarkan* sains dan teknologi kepada anak, tetapi juga *memakai* sains dan teknologi untuk mengelola tes dan pengukuran. Tujuannya pendidikan presisi: setiap anak dibaca dari datanya sendiri, dan tindak lanjut disesuaikan dengan kebutuhannya.

## 6.1 Kerangka Pengukuran: dari Aset ke Tindak Lanjut

Kurikulum PBPM berangkat dari aset anak, yaitu **manusia** (diri, keluarga, suku), **budaya** (bahasa, adat, karya), dan **alam** (kampung, hutan, laut). Kurikulum ini dipadukan dengan **STES**: Sains, Teknologi, Entrepreneurship, dan Sosial. Agar perpaduan itu dapat diukur, SAPrapor menyusun satu rantai bukti yang dapat ditelusuri dari aset sampai tindak lanjut:

```diagram
{"jenis":"alir","nomor":"6.1","judul":"Rantai pengukuran PBPM: aset dan STES sampai tindak lanjut",
 "kolom_lebar":190,"baris_tinggi":86,
 "simpul":[
  {"id":"a","teks":"Aset & STES","sub":"Peta Tema, penanda materi","x":0,"y":0,"gaya":"utama"},
  {"id":"m","teks":"Materi (TP) & IKTP","sub":"bobot STNKM, KKM mapel","x":1,"y":0},
  {"id":"n","teks":"Nilai & jurnal","sub":"nilai per IKTP, narasi anekdotal","x":2,"y":0},
  {"id":"u","teks":"Ukuran","sub":"poin STNKM, nilai efektif, ketuntasan","x":3,"y":0,"gaya":"aksen"},
  {"id":"s","teks":"Analisis statistik","sub":"tren (5 metode), sebaran, profil suku, STES","x":3,"y":1.6,"gaya":"aksen"},
  {"id":"ai","teks":"Analisis AI (opsional)","sub":"menjelaskan angka, Siswa-NN","x":2,"y":1.6},
  {"id":"t","teks":"Tindak lanjut","sub":"remedial, pengayaan, pendampingan","x":1,"y":1.6,"gaya":"utama"},
  {"id":"r","teks":"Ukur ulang","sub":"siklus berikutnya","x":0,"y":1.6}
 ],
 "panah":[
  {"dari":"a","ke":"m"},{"dari":"m","ke":"n"},{"dari":"n","ke":"u"},{"dari":"u","ke":"s"},
  {"dari":"s","ke":"ai"},{"dari":"ai","ke":"t"},{"dari":"t","ke":"r"},{"dari":"r","ke":"a"}
 ]}
```

Semua metode di bab ini mengikuti enam prinsip:

1. **Dapat dijelaskan.** Setiap angka memiliki rumus yang dapat ditelusuri guru. Sistem tidak memakai model kotak hitam untuk keputusan tentang anak. AI hanya menjelaskan angka yang sudah dihitung.
2. **Tahan terhadap data kecil.** Data satu kelas berukuran kecil, umumnya 4 sampai 30 siswa dan 5 sampai 20 hari penilaian per semester. Karena itu metode yang dipilih bersifat nonparametrik atau robust, dan setiap metode memiliki batas data minimal. Di bawah batas itu sistem menulis "data belum cukup" alih-alih menebak.
3. **Ketiadaan data bukan capaian rendah.** Nilai nol atau kosong diabaikan.
4. **Taraf nyata 5%.** Uji hipotesis memakai α = 0,05, sehingga istilah "naik nyata" dan "turun nyata" memiliki arti yang sama di semua laporan.
5. **Privasi.** Nama siswa tidak pernah dikirim ke penyedia AI; yang dikirim adalah samaran Siswa-NN. Kelompok suku hanya ditampilkan bila berisi minimal 5 siswa.
6. **Manusia memutuskan.** Statistik menunjukkan *di mana* guru perlu melihat lebih dekat. Keputusan pedagogisnya tetap dibuat guru.

## 6.2 Pengukuran Dasar

### 6.2.1 Poin STNKM dan konversi jurnal

Untuk sumber akademik, poin setiap dimensi d ∈ {S, T, N, K, M} dihitung di server saat nilai disimpan:

> poin<sub>d</sub> = nilai × bobot<sub>d</sub>(jenis penilaian) × bobot<sub>d</sub>(materi), skala 0–100.

Untuk sumber jurnal, skor setiap dimensi berskala −5 sampai +5. Skor ini dihasilkan AI atau kamus perilaku (subbab 5.3.1). Bila kedua sumber dibaca dalam satu sumbu, skor jurnal dikonversi dengan rumus:

> skor<sub>0–100</sub> = (v + 5) × 10

Dengan rumus ini, nilai −5 menjadi 0, nilai 0 (netral) menjadi 50, dan nilai +5 menjadi 100.

Satu **titik tren** adalah satu hari penilaian. Nilainya adalah rata-rata dimensi S–M yang terisi pada hari itu; dimensi yang kosong atau bernilai nol tidak ikut dirata-rata. Titik-titik inilah yang dianalisis pada subbab 6.3.

### 6.2.2 Nilai efektif IKTP dan ketuntasan

Satu indikator (IKTP) dapat dinilai lebih dari sekali, sehingga sistem menetapkan satu **nilai efektif** untuk setiap pasangan siswa dan IKTP:

1. Nilai **diagnostik** tidak dihitung, karena tujuannya memetakan kemampuan awal, bukan menilai capaian.
2. Bila ada nilai **remedial**, nilai remedial terbaru yang dipakai. Nilai itu dibatasi oleh aturan batas remedial sekolah, misalnya tidak melebihi KKM.
3. Bila tidak ada remedial, yang dipakai adalah rata-rata nilai **reguler** (formatif dan sumatif).

Siswa dinyatakan **tuntas** pada IKTP bila nilai efektifnya ≥ KKM mata pelajaran; KKM bawaan adalah 75. **Persentase ketuntasan** sekelompok IKTP dihitung sebagai berikut:

> ketuntasan = banyak (siswa × IKTP) yang tuntas ÷ banyak (siswa × IKTP) yang sudah dinilai × 100%

Penyebutnya adalah IKTP yang *sudah dinilai*, bukan semua IKTP. Dengan begitu, IKTP yang belum dinilai tidak menurunkan persentase. Aturan ini dipakai bersama oleh halaman IKTP & Ketuntasan, rapor, Peta Pengetahuan, dan profil kelas Laporan STNKM (subbab 6.5–6.6). Peta Pengetahuan mewarnai setiap simpul menurut ketuntasan berjenjang: jumlah pasangan tuntas dibagi jumlah yang dinilai pada semua IKTP di bawah simpul itu. Hijau berarti ≥ 75%, kuning ≥ 50%, merah di bawah 50%, dan abu-abu berarti belum dinilai.

### 6.2.3 Analisis butir soal (teori tes klasik)

Setelah paket soal atau tes online dikerjakan, setiap butir soal dianalisis dengan teori tes klasik (Crocker & Algina, 1986):

- **Tingkat kesukaran** p = rata-rata skor butir ÷ skor maksimal butir. Butir tergolong *mudah* bila p > 0,7, *sedang* bila 0,3 ≤ p ≤ 0,7, dan *sukar* bila p < 0,3.
- **Daya beda** D = (rata-rata skor kelompok atas − rata-rata skor kelompok bawah) ÷ skor maksimal. Kelompok atas dan bawah masing-masing berisi 27% peserta dengan skor total tertinggi dan terendah (Kelley, 1939). Analisis ini baru dihitung bila peserta paling sedikit 4 orang. Daya beda tergolong *baik sekali* bila D ≥ 0,4, *baik* bila D ≥ 0,3, *cukup* bila D ≥ 0,2, dan *jelek* bila D < 0,2.
- **Pengecoh** pada soal pilihan ganda dianggap berfungsi bila dipilih minimal 5% peserta.

Butir dengan D ≥ 0,3 dan 0,3 ≤ p ≤ 0,9 ditandai **baik** dan diutamakan saat Bank Soal menyusun bahan belajar. Butir dengan D < 0,2 tidak dipakai sebagai bahan belajar dan sebaiknya direvisi.

### 6.2.4 Skor Peringatan Dini

Peringatan Dini memakai **skor aditif yang dapat dijelaskan**: setiap poin skor berasal dari satu alasan yang dapat dibaca guru. Rinciannya pada tabel berikut.

| Alasan | Aturan | Poin |
|---|---|---:|
| Alpa banyak | ≥ 5 kali alpa dalam 30 hari terakhir | 4 |
| Alpa | 3–4 kali alpa | 3 |
| Alpa sedikit | 1–2 kali alpa | 1 |
| Kehadiran menurun | Persentase hadir dua pekan terakhir turun ≥ 15 poin persen dibanding dua pekan sebelumnya (masing-masing minimal 4 hari) | 2 |
| Di bawah KKM | 1 mapel: 2 poin · 2 mapel: 3 poin · ≥ 3 mapel: 4 poin | 2–4 |
| Nilai menurun | Rata-rata 3 nilai terbaru turun ≥ 10 dibanding rata-rata nilai sebelumnya (minimal 6 nilai) | 2 |
| STNKM menurun | Tren STNKM akademik semester aktif **turun nyata** menurut Theil-Sen + Mann-Kendall (p < 0,05, subbab 6.3.2) | 2 |
| Tes terlewat | 1 tes: 2 poin · ≥ 2 tes: 3 poin | 2–3 |
| Pembinaan berjalan | Pembinaan kehadiran masih terbuka | 1 |

Jumlah poin menentukan tingkat: **Tinggi** (≥ 6), **Sedang** (3–5), **Perhatian** (1–2), dan **Aman** (0). Bobot dibuat sederhana dan sengaja tidak dilatih dari data. Dengan begitu, guru dapat memahami dan mempertanyakan setiap peringatan, sejalan dengan anjuran sistem peringatan dini berbasis indikator di sekolah (Allensworth & Easton, 2007).

### 6.2.5 Penguasaan STES × Aset

Setiap materi dapat diberi penanda STES (Sains, Teknologi, Entrepreneurship, Sosial) dan penanda aset (Manusia, Budaya, Alam). Penanda itu dapat dipasang langsung pada materi atau diwarisi dari cabang Peta Tema (subbab 5.3). Untuk setiap penanda g, **penguasaan** dihitung dengan aturan ketuntasan pada subbab 6.2.2, tetapi hanya pada IKTP dari materi yang membawa penanda g:

> penguasaan<sub>g</sub> = IKTP tuntas pada materi bertanda g ÷ IKTP yang dinilai pada materi bertanda g × 100%

Ukuran ini menjawab pertanyaan "seberapa jauh anak menguasai Sains, atau aset Alam, dalam pembelajaran PBPM semester ini". Ukuran ini dipakai di tabel Penguasaan STES × Aset pada profil kelas Laporan STNKM. Penguasaan di bawah 60% ditandai merah sebagai ambang perhatian.

**Peta Panas STES × Aset** (menu STES × Aset) memakai dua ukuran lain untuk setiap sel, yaitu pasangan satu unsur STES dan satu aset:

- **Cakupan**: banyak materi dan IKTP bertanda pasangan itu. Ukuran ini menunjukkan seberapa sering pasangan itu muncul dalam kurikulum.
- **Capaian**: rata-rata poin STNKM gabungan (0–100) dari entri nilai reguler pada materi di sel itu, dengan dimensi kosong diabaikan. Rata-rata diberi bobot banyak entri.

Peta panas sengaja tidak menampilkan peringkat siswa atau satu skor tunggal. Gunanya melihat keseimbangan kurikulum: sel kosong berarti pasangan itu belum dirancang, dan sel bercapaian rendah berarti pasangan itu sudah diajarkan tetapi belum dikuasai.

## 6.3 Analisis Tren Progres STNKM: Lima Metode

### 6.3.1 Rumusan masalah dan pilihan metode

Untuk setiap siswa, deret titik (t<sub>i</sub>, y<sub>i</sub>), dengan i = 1…n, menyatakan tanggal penilaian t (dalam hari) dan rata-rata poin STNKM y. Pertanyaannya: *apakah capaian anak berubah selama semester, ke arah mana, seberapa cepat, dan apakah perubahan itu lebih besar daripada naik-turun yang biasa?*

Tidak ada satu metode yang paling baik untuk semua keadaan. Karena itu, di tab **Tren** menu Laporan STNKM, guru memilih satu dari lima metode lewat kotak *Metode analisis*. Theil-Sen + Mann-Kendall menjadi bawaan. Setiap metode memakai titik yang sama, memberi status yang sama bentuknya (naik, turun, stabil, atau data belum cukup), dan menampilkan angka khasnya sendiri di kartu siswa dan tabel. Laju selalu dinyatakan **per bulan** (kemiringan per hari × 30) agar mudah dibaca.

| Metode | Pertanyaan yang dijawab | Minimal titik | Uji/ukuran status |
|---|---|---:|---|
| Theil-Sen + Mann-Kendall (bawaan) | Adakah tren monoton yang nyata? | 5 | p Mann-Kendall < 0,05 |
| Regresi kuadrat terkecil (OLS), garis lurus | Berapa laju rata-ratanya dan selang kepercayaannya? | 5 | p uji-t kemiringan < 0,05 |
| OLS kuadratik (derajat 2) | Apakah lajunya melambat, makin cepat, atau berbalik arah? | 8 | p uji-F model < 0,05 |
| LOESS (regresi lokal) | Seperti apa bentuk kurva sebenarnya? | 5 | perubahan kurva > simpangan baku sisa |
| EWMA (bagan kendali) | Sudahkah anak bergeser dari kebiasaannya sendiri? | 5 | rata-rata EWMA keluar batas kendali 3σ |
| Holt (prakiraan) | Ke mana arah nilai 30 hari ke depan? | 8 | selang prediksi 95% tidak memuat level kini |

Peringatan Dini **selalu** memakai Theil-Sen + Mann-Kendall, apa pun metode yang dipilih guru di laporan. Dengan begitu, peringatan untuk semua siswa di sekolah dihitung dengan aturan yang sama.

### 6.3.2 Theil-Sen + Mann-Kendall (bawaan)

**Kemiringan Theil-Sen** (Theil, 1950; Sen, 1968) adalah median kemiringan semua pasangan titik:

> b = median { (y<sub>j</sub> − y<sub>i</sub>) ÷ (t<sub>j</sub> − t<sub>i</sub>) : i < j }

Garis tren melewati median titik: a = median(y) − b · median(t). Penduga ini tahan terhadap pencilan; titik ekstrem hingga sekitar 29% tidak menggeser kemiringan. Penduga ini juga tidak mensyaratkan galat berdistribusi normal.

**Uji Mann-Kendall** (Mann, 1945; Kendall, 1975) menguji hipotesis nol "tidak ada tren monoton":

> S = Σ<sub>i<j</sub> sign(y<sub>j</sub> − y<sub>i</sub>)
>
> Var(S) = [ n(n−1)(2n+5) − Σ<sub>k</sub> t<sub>k</sub>(t<sub>k</sub>−1)(2t<sub>k</sub>+5) ] ÷ 18
>
> Z = (S − 1)/√Var(S) bila S > 0; 0 bila S = 0; (S + 1)/√Var(S) bila S < 0
>
> τ = S ÷ [n(n−1)/2], p = 2 · [1 − Φ(|Z|)]

Dalam rumus itu, t<sub>k</sub> adalah banyaknya nilai yang sama (seri) pada kelompok ke-k. Koreksi kontinuitas ±1 dipakai karena S bernilai diskret. Status **naik** atau **turun** diberikan bila p < 0,05; arahnya mengikuti tanda b. Bila p ≥ 0,05, statusnya **stabil** ("tidak ada tren nyata").

*Kapan dipakai:* bacaan utama dan paling hati-hati. Metode ini cocok untuk data sedikit yang mungkin memuat satu atau dua nilai yang menyimpang.

### 6.3.3 Regresi kuadrat terkecil (OLS) derajat 1 dan 2

**Garis lurus.** Model y = β<sub>0</sub> + β<sub>1</sub>t + ε ditaksir dengan kuadrat terkecil biasa. Signifikansi kemiringan diuji dengan uji-t (db = n − 2):

> t = b<sub>1</sub> ÷ SE(b<sub>1</sub>), SE(b<sub>1</sub>) = √[ (SSE/(n−2)) ÷ Σ(t<sub>i</sub> − t̄)² ]
>
> selang kepercayaan 95%: b<sub>1</sub> ± t<sub>0,025; n−2</sub> · SE(b<sub>1</sub>)

Aplikasi juga menampilkan R², yaitu proporsi variasi nilai yang dijelaskan garis. Kelebihan OLS adalah laju dan selang kepercayaannya mudah dikomunikasikan, misalnya "naik 8 poin per bulan, antara 6,7 dan 9,4". Kelemahannya, OLS peka terhadap pencilan dan mengandaikan galat normal dengan varians tetap (Montgomery, Peck & Vining, 2012).

**Kuadratik (polinomial derajat 2).** Model y = β<sub>0</sub> + β<sub>1</sub>u + β<sub>2</sub>u² + ε. Di sini u adalah waktu yang dipusatkan dan diskalakan agar perhitungan stabil secara numerik. Sistem persamaan normal 3 × 3 diselesaikan dengan eliminasi Gauss. Model ini menguji dua hal:

- **Uji-F model** (db 2 dan n − 3) menentukan apakah model secara keseluruhan bermakna. Nilai p-nya menentukan status.
- **Uji-F parsial suku kuadrat** menentukan apakah lengkungan benar-benar ada:

> F<sub>kuadrat</sub> = (SSE<sub>linear</sub> − SSE<sub>kuadratik</sub>) ÷ [SSE<sub>kuadratik</sub>/(n − 3)], db (1, n − 3)

Dari kedua uji itu aplikasi menyimpulkan **bentuk** tren:

- *tanpa pola nyata*: model tidak bermakna.
- *hampir lurus (naik/turun)*: model bermakna, tetapi lengkungannya tidak bermakna.
- *naik lalu turun* atau *turun lalu naik*: lengkungan bermakna dan titik baliknya berada di dalam rentang data. Aplikasi menampilkan tanggal puncak atau lembahnya.
- *melambat* atau *makin cepat*: lengkungan bermakna, tetapi titik baliknya di luar rentang data.

Laju yang ditampilkan adalah **laju di akhir** rentang data, yaitu turunan kurva pada titik terakhir, karena laju itulah yang paling relevan untuk tindakan hari ini. Batas minimal 8 titik diperlukan agar uji suku kuadrat memiliki derajat bebas sisa yang memadai.

### 6.3.4 LOESS (regresi lokal)

LOESS (Cleveland, 1979) menaksir kurva halus tanpa menetapkan bentuk fungsi di awal. Untuk setiap titik, garis lurus berbobot ditaksir dari q = ⌈span × n⌉ tetangga terdekat. Aplikasi memakai span 0,75 dan minimal 3 tetangga. Bobot tetangga mengikuti fungsi *tricube*:

> w<sub>i</sub> = (1 − |d<sub>i</sub>/d<sub>maks</sub>|³)³

Ketahanan terhadap pencilan diperoleh dari dua iterasi pembobotan ulang *bisquare*: B(r) = (1 − (r/6m)²)² bila |r| < 6m, dengan m adalah median |sisa|. Simpangan baku sisa ditaksir secara robust sebagai 1,4826 × MAD.

Status diberikan dengan cara berikut:

- **Pola naik** atau **pola turun** bila perubahan kurva dari awal ke akhir semester lebih besar daripada simpangan baku sisa. Artinya, perubahan itu lebih besar daripada naik-turun yang biasa.
- **Pola datar** bila tidak demikian.

LOESS tidak menghasilkan nilai p. Kekuatan LOESS ada pada **bentuk** kurva: arah kurva di awal, tengah, dan akhir semester dibaca menjadi kalimat seperti "turun lalu naik" atau "datar lalu turun".

### 6.3.5 EWMA (bagan kendali)

EWMA (*Exponentially Weighted Moving Average*; Roberts, 1959) berasal dari pengendalian mutu statistik. Metode ini dipakai untuk mendeteksi **pergeseran kecil yang bertahan**: perubahan yang terlalu kecil untuk tampak pada satu nilai, tetapi konsisten dari pekan ke pekan.

> z<sub>0</sub> = μ<sub>0</sub>, z<sub>i</sub> = λ · y<sub>i</sub> + (1 − λ) · z<sub>i−1</sub>
>
> batas kendali<sub>i</sub> = μ<sub>0</sub> ± L · σ · √{ [λ/(2 − λ)] · [1 − (1 − λ)<sup>2i</sup>] }

Aplikasi memakai λ = 0,2 dan L = 3 (Lucas & Saccucci, 1990; Montgomery, 2013). **Kebiasaan awal** μ<sub>0</sub> adalah rata-rata m = maks(3, ⌊n/2⌋) titik pertama, sehingga setiap anak dibandingkan dengan **dirinya sendiri**, bukan dengan teman sekelas. Simpangan baku σ ditaksir dari rata-rata rentang bergerak: σ = MR̄ ÷ 1,128.

Status dibaca dari titik terakhir:

- **Bergeser naik** bila z<sub>n</sub> berada di atas batas atas.
- **Bergeser turun** bila z<sub>n</sub> berada di bawah batas bawah.
- **Dalam batas kebiasaan** bila z<sub>n</sub> berada di antara kedua batas.

Banyak titik di luar batas dan tanggal sinyal pertama ikut ditampilkan, sehingga guru tahu sejak kapan pergeseran dimulai. EWMA cocok sebagai peringatan dini di tingkat laporan.

### 6.3.6 Holt (pemulusan eksponensial ganda, prakiraan)

Metode Holt (Holt, 1957/2004) memulus dua komponen sekaligus, yaitu **level** ℓ dan **tren** b. Jarak antartanggal penilaian di sekolah tidak sama, sehingga aplikasi memakai rumusan Wright (1986) untuk interval tidak teratur. Untuk setiap jeda Δ<sub>t</sub> hari:

> ŷ<sub>t</sub> = ℓ<sub>t−1</sub> + Δ<sub>t</sub> · b<sub>t−1</sub>
>
> a<sub>t</sub> = a<sub>t−1</sub> ÷ [a<sub>t−1</sub> + (1 − α)<sup>Δ<sub>t</sub></sup>], c<sub>t</sub> = c<sub>t−1</sub> ÷ [c<sub>t−1</sub> + (1 − β)<sup>Δ<sub>t</sub></sup>]
>
> ℓ<sub>t</sub> = a<sub>t</sub> · y<sub>t</sub> + (1 − a<sub>t</sub>) · ŷ<sub>t</sub>
>
> b<sub>t</sub> = c<sub>t</sub> · (ℓ<sub>t</sub> − ℓ<sub>t−1</sub>)/Δ<sub>t</sub> + (1 − c<sub>t</sub>) · b<sub>t−1</sub>

Nilai awalnya a<sub>1</sub> = c<sub>1</sub> = 1, ℓ<sub>1</sub> = y<sub>1</sub>, dan b<sub>1</sub> = kemiringan dua titik pertama. Parameter α ∈ {0,1; …; 0,9} dan β ∈ {0,05; 0,1; 0,2; 0,3; 0,5} dipilih dengan pencarian kisi yang meminimumkan jumlah kuadrat galat ramalan satu langkah. **Prakiraan 30 hari** dihitung sebagai ℓ<sub>n</sub> + 30 · b<sub>n</sub>.

Selang prediksi 95% mengikuti varians ramalan model ETS(A,A,N) (Hyndman dkk., 2008). Di sini h adalah banyak langkah ramalan, yaitu 30 hari dibagi rata-rata jeda antartanggal penilaian:

> lebar = 1,96 · RMSE · √{ 1 + (h − 1)[α² + αβ*h + β*²h(2h − 1)/6] }, dengan β* = αβ

Prakiraan dibatasi pada rentang skala (0–100, atau −5..+5 untuk jurnal). Status **diperkirakan naik** atau **diperkirakan turun** diberikan bila seluruh selang prediksi berada di atas atau di bawah level saat ini; bila tidak, statusnya **diperkirakan tetap**. Prakiraan bukan vonis. Prakiraan adalah gambaran "bila tidak ada yang berubah", dan justru dipakai agar guru *mengubah* sesuatu.

### 6.3.7 Panduan memilih metode

| Keadaan data atau kebutuhan guru | Metode yang dianjurkan |
|---|---|
| Bacaan umum, data sedikit, ada nilai yang menyimpang | Theil-Sen + Mann-Kendall |
| Perlu angka laju dengan selang kepercayaan untuk laporan atau rapat | OLS garis lurus |
| Grafik tampak melengkung (anak sempat turun lalu bangkit) | OLS kuadratik atau LOESS |
| Ingin melihat bentuk perjalanan belajar tanpa asumsi | LOESS |
| Ingin tahu apakah anak berubah dari kebiasaannya sendiri | EWMA |
| Merencanakan pendampingan bulan depan | Holt |

Bila dua metode berbeda kesimpulan, perbedaan itu adalah informasi, bukan galat. Misalnya, Theil-Sen menyatakan "tidak ada tren nyata", sedangkan OLS kuadratik menyatakan "turun lalu naik". Artinya, perjalanan anak tidak monoton, dan guru sebaiknya melihat apa yang terjadi di titik baliknya.

### 6.3.8 Contoh penerapan langsung di aplikasi

Contoh berikut memakai data sintetis yang juga dipakai tes otomatis aplikasi (berkas `tests/web/data/tren-metode.json`). Data ini terdiri atas empat siswa samaran dengan 11 hari penilaian akademik, mulai 20 Juli 2026. Siswa-02, misalnya, memiliki deret 74, 70, 66, 63, 62, 63, 66, 69, 72, 74, 77: nilainya menurun di awal semester, lalu bangkit.

| Siswa | Theil-Sen + MK | OLS lurus | OLS kuadratik | LOESS | EWMA | Holt (30 hari) |
|---|---|---|---|---|---|---|
| Siswa-01 (terus naik) | naik nyata, +8,4/bln, τ = 0,89, p = 0,0002 | naik, +8,1/bln, SK95% 6,7–9,4, R² = 0,95 | hampir lurus (naik), lengkung tak bermakna (p = 0,54) | pola naik | bergeser naik, 5 sinyal sejak 30 Agu | 86,3 (81,5–91,0), diperkirakan naik |
| Siswa-02 (turun lalu naik) | stabil, +4,2/bln, p = 0,24 | stabil, R² = 0,15, p = 0,23 | **turun lalu naik**, lembah 19 Agu, p model = 0,0001 | **turun lalu naik**, pola naik | bergeser naik, 1 sinyal pada 28 Sep | 89,8 (80,8–98,8), diperkirakan naik |
| Siswa-03 (datar) | stabil, 0/bln, p = 1 | stabil, R² = 0,00 | tanpa pola nyata | pola datar | dalam batas kebiasaan | 70,1 (65,1–75,1), diperkirakan tetap |
| Siswa-04 (turun di akhir) | turun nyata, −7,9/bln, p = 0,006 | turun, −7,1/bln, SK95% −10,3 s.d. −4,0 | naik lalu turun, puncak 6 Agu, laju akhir −21,1/bln | datar lalu turun | bergeser turun, kebiasaan awal 76,4, σ = 2,3, 3 sinyal sejak **14 Sep** | 47,6 (42,3–53,0), diperkirakan turun |

Ada tiga pelajaran dari tabel ini:

1. **Siswa-02** tampak "stabil" bagi metode yang mencari tren monoton (Theil-Sen dan OLS lurus). Metode yang membaca bentuk (OLS kuadratik dan LOESS) menunjukkan anak ini sempat turun dan sudah bangkit. Tindak lanjutnya berbeda: bukan remedial, tetapi pengakuan atas kebangkitannya dan pencarian tahu apa yang membantu sejak pertengahan Agustus.
2. **Siswa-04** dinyatakan turun oleh semua metode, tetapi EWMA memberi informasi yang paling berguna untuk tindakan: pergeseran sudah terdeteksi sejak 14 September. Guru dapat menelusuri jurnal dan presensi di sekitar tanggal itu.
3. **Siswa-03** yang datar di sekitar 70 bukan tanda masalah. Anak ini mungkin memerlukan tantangan (pengayaan) agar tidak berhenti di tempat.

## 6.4 Analisis Sebaran Nilai Kelas

Bagian profil kelas di bawah tabel tren menggambarkan sebaran **rata-rata poin STNKM setiap siswa**. Gambar itu memuat tiga lapis:

- **Histogram** dengan lebar kelas tetap (10 poin untuk skala 0–100, 1 poin untuk skala jurnal).
- **Kurva kepadatan kernel (KDE)** Gauss:

> f̂(x) = (1/nh) Σ φ((x − x<sub>i</sub>)/h), dengan lebar pita Silverman h = 0,9 · min(s, IQR/1,34) · n<sup>−1/5</sup> (Silverman, 1986)

- **Kurva normal** dengan rata-rata dan simpangan baku yang sama, sebagai pembanding.

Kedua kurva diskalakan ke "banyak siswa per kelas histogram" (kepadatan × n × lebar kelas), sehingga ketiganya dapat dibaca pada sumbu yang sama.

Ukuran bentuk sebaran memakai penduga sampel terkoreksi (Joanes & Gill, 1998):

> g<sub>1</sub> = m<sub>3</sub>/m<sub>2</sub><sup>3/2</sup>, G<sub>1</sub> (kemencengan) = √[n(n−1)]/(n−2) · g<sub>1</sub>
>
> g<sub>2</sub> = m<sub>4</sub>/m<sub>2</sub>² − 3, G<sub>2</sub> (keruncingan) = [(n+1)g<sub>2</sub> + 6](n−1)/[(n−2)(n−3)]
>
> Jarque-Bera: JB = (n/6)[g<sub>1</sub>² + g<sub>2</sub>²/4], p = e<sup>−JB/2</sup> (χ² berderajat bebas 2; Jarque & Bera, 1987)

| Ukuran | Bacaan | Tindak lanjut |
|---|---|---|
| G<sub>1</sub> < −0,5 (ekor kiri) | Sebagian kecil siswa tertinggal jauh dari teman sekelasnya | Kelompok kecil terdiferensiasi untuk siswa di kelas terbawah histogram |
| G<sub>1</sub> > 0,5 (ekor kanan) | Sebagian kecil siswa jauh di depan | Pengayaan dan peran tutor sebaya |
| G<sub>2</sub> < −1 (mendatar) | Nilai menyebar, mungkin ada dua kelompok kemampuan | Periksa histogram; bila ada dua puncak, rancang dua jalur kegiatan |
| G<sub>2</sub> > 1 (meruncing) | Kelas seragam | Satu rancangan untuk seluruh kelas, dengan tantangan tambahan |
| p Jarque-Bera < 0,05 | Sebaran menyimpang dari normal | Lebih percayai median dan Q1–Q3 daripada rata-rata ± SD |

Untuk kelas kecil (n < 30), uji Jarque-Bera lemah dan aplikasi menandainya. Pada kelas kecil, histogram dan median lebih dapat diandalkan daripada uji formal.

## 6.5 Profil Peserta Didik per Suku: Aset Manusia–Budaya–Alam

Dalam PBPM, suku bukan label, melainkan **aset**. Suku membawa bahasa, pengetahuan alam, dan budaya yang menjadi titik berangkat belajar (realita → imajinasi → makna → produk). Profil per suku dibuat untuk **merancang dukungan berbasis aset**, bukan untuk membandingkan atau memberi peringkat suku.

Aturannya sebagai berikut:

1. Hanya suku dengan **minimal 5 siswa** di kelas yang ditampilkan sebagai kelompok sendiri. Ambang ini mengikuti praktik pengendalian pengungkapan statistik (Hundepool dkk., 2012), agar profil tidak menunjuk anak tertentu.
2. Suku yang kurang dari 5 siswa, dan siswa yang sukunya belum diisi, digabung menjadi kelompok "Lainnya" bila gabungannya mencapai 5 siswa. Bila tidak, siswa itu hanya dihitung sebagai jumlah yang tidak dikelompokkan.
3. Setiap kelompok menampilkan banyak siswa, rata-rata poin, median laju tren, banyak siswa naik, turun, dan stabil (menurut metode yang dipilih), serta **penguasaan STES × Aset** kelompok (subbab 6.2.5).
4. Bila kepala sekolah sudah mengisi **Atlas Papua** untuk wilayah asal suku itu, profil menampilkan ringkasan **potensi alam** dan **budaya** wilayahnya, dengan tautan ke atlas.

Profil ini menjawab pertanyaan: *aset apa yang dibawa kelompok anak ini, dan bagaimana aset itu dapat dipakai untuk menguatkan dimensi atau STES yang belum tuntas?* Contohnya, kelompok anak pesisir dengan penguasaan Sains rendah dapat didampingi lewat materi Sains yang berangkat dari pengetahuan laut dan pasang-surut yang tercatat di atlas wilayahnya.

## 6.6 Penguasaan STES dalam Model PBPM

Tabel *Penguasaan STES × Aset per siswa* di profil kelas menampilkan, untuk setiap siswa dan untuk kelas, persentase IKTP tuntas pada materi bertanda Sains, Teknologi, Entrepreneurship, Sosial, Manusia, Budaya, dan Alam. Tabel ini memberi tiga bacaan:

- **Sel merah (< 60%).** Anak, atau kelas, belum menguasai STES atau aset itu. Materi berikutnya yang membawa penanda yang sama, yang dapat dilihat di Peta Tema atau Peta Pengetahuan, adalah kesempatan terbaik untuk penguatan.
- **Kolom "–" (belum ada materi bertanda).** Kurikulum semester ini belum menyentuh unsur itu. Perbaikannya ada pada rancangan, bukan pada anak: tandai atau rancang materi agar keseimbangan aset dan STES terjaga.
- **Selisih antarunsur pada satu anak.** Misalnya Sosial 100% tetapi Teknologi 33%. Selisih ini menunjukkan kekuatan yang dapat dipakai sebagai jembatan, misalnya kegiatan teknologi yang dikerjakan berkelompok.

## 6.7 Analisis AI Mengikuti Metode yang Dipilih

Tombol **Analisis AI** di tab Tren mengirim angka yang sudah dihitung oleh metode terpilih ke penyedia AI, bersama penjelasan arti setiap angka. Untuk metode EWMA, misalnya, yang dikirim adalah kebiasaan awal, batas kendali, banyak sinyal, dan tanggal sinyal pertama. Untuk tampilan seluruh kelas, AI juga menerima ringkasan profil kelas: angka sebaran, kelompok suku ≥ 5 siswa beserta aset atlasnya, dan penguasaan STES × Aset. Nama siswa diganti samaran Siswa-NN, dan nama suku di bawah ambang tidak dikirim.

Instruksi kepada AI menetapkan tiga hal. Pertama, AI menjelaskan, bukan menghitung ulang. Kedua, AI tidak menggeneralisasi tentang suku. Ketiga, saran AI harus menyebut unsur STES yang belum tuntas dan aset setempat yang dapat dipakai. Hasil AI dapat disimpan sebagai catatan analisis, lengkap dengan metode yang dipakai, sehingga riwayat keputusan guru dapat ditelusuri.

## 6.8 Tindak Lanjut Berbasis Data

Statistik baru bernilai bila berujung pada tindakan, lalu tindakan itu diukur ulang. Siklus ini mengikuti asesmen formatif (Black & Wiliam, 1998) dan siklus perbaikan *Plan–Do–Study–Act*. Bagian *Bacaan cepat untuk tindak lanjut* di profil kelas menyusun butir-butir berikut secara otomatis dari aturan yang dapat dibaca.

### 6.8.1 Bagaimana progres pembelajaran anak?

| Temuan | Tindak lanjut yang dianjurkan | Diukur ulang dengan |
|---|---|---|
| Turun nyata (Theil-Sen/OLS) atau bergeser turun (EWMA) | Periksa dimensi S–M yang turun dan tanggal sinyal pertama. Telusuri jurnal dan presensi di sekitar tanggal itu. Rencanakan remedial pada IKTP yang belum tuntas. | Nilai remedial, lalu EWMA kembali dalam batas |
| Diperkirakan turun (Holt) | Pendampingan sebelum penilaian berikutnya. Libatkan orang tua lewat pesan portal. | Prakiraan berikutnya bergeser ke tetap atau naik |
| Turun lalu naik (OLS kuadratik/LOESS) | Akui kebangkitan anak. Cari tahu apa yang membantu di titik baliknya, lalu pertahankan. | Laju akhir tetap positif |
| Naik lalu turun | Cari perubahan di sekitar tanggal puncak: materi baru, kehadiran, atau keadaan keluarga. | Bentuk kurva pada pekan berikutnya |
| Stabil atau datar di bawah KKM | Ubah pendekatan, karena cara yang sama memberi hasil yang sama. Gunakan konteks aset anak. | Ketuntasan IKTP berikutnya |
| Stabil atau datar di atas KKM | Pengayaan dan peran tutor sebaya | Dimensi Minat (M) dan Nalar (N) |
| Data belum cukup | Tambah penilaian formatif singkat, misalnya Kartu Kelas atau LJK | Banyak hari penilaian ≥ batas minimal metode |

### 6.8.2 Bagaimana profil peserta didik menurut sukunya?

Profil suku dipakai untuk menjawab: *aset manusia, budaya, dan alam apa yang dapat menjadi pintu masuk belajar?* Langkahnya:

1. Baca penguasaan STES × Aset kelompok.
2. Buka atlas wilayah asalnya.
3. Pilih potensi alam atau budaya yang cocok sebagai konteks materi yang belum tuntas.
4. Libatkan tokoh atau orang tua dari kelompok itu sebagai narasumber.

Profil suku tidak dipakai untuk menilai bahwa suku tertentu "lebih rendah". Perbedaan rata-rata antarkelompok pada kelas kecil sangat dipengaruhi segelintir anak dan tidak boleh dibaca sebagai sifat kelompok.

### 6.8.3 Bagaimana anak menguasai STES dalam PBPM?

Penguasaan STES dibaca dari tiga tingkat:

- **Anak**: baris tabel penguasaan.
- **Kelas**: baris *Kelas* pada tabel penguasaan, dan capaian Peta Panas STES × Aset.
- **Kurikulum**: kolom yang belum memiliki materi bertanda, sel cakupan kosong di Peta Panas, dan Peta Pengetahuan yang menunjukkan cabang tema mana yang IKTP-nya belum tuntas.

Tindak lanjutnya berjenjang:

- Remedial atau pengayaan untuk anak.
- Penekanan unsur STES pada materi berikutnya untuk kelas.
- Penambahan atau penandaan materi pada Peta Tema semester berikutnya untuk kurikulum.

Dengan cara ini, rumus **Aset + STES = Abad 21** tidak berhenti sebagai semboyan. Rumus itu menjadi ukuran yang dapat dipantau setiap semester.

## 6.9 Validasi Implementasi dan Keterbatasan

Semua metode diimplementasikan sendiri di `app/Support/StatistikTren.php` tanpa pustaka statistik eksternal. Fungsi bantunya:

- Distribusi normal baku: pendekatan Abramowitz & Stegun 7.1.26.
- Distribusi t dan F: fungsi beta tak lengkap dengan pecahan berlanjut.
- Fungsi gamma: pendekatan Lanczos.

Ketiganya disusun mengikuti Press dkk. (2007). Tes otomatis `TrenStnkmTest` memeriksa hasilnya terhadap nilai acuan buku teks, antara lain:

- t<sub>0,025;10</sub> = 2,2281;
- F kritis yang memberi p = 0,0500;
- laju OLS yang selang kepercayaannya memuat kemiringan sebenarnya;
- kurva kuadratik yang mengenali bentuk "naik lalu turun";
- EWMA yang memberi sinyal pada pergeseran;
- prakiraan Holt yang tetap dalam skala;
- statistik sebaran dengan nilai acuan.

Tes end-to-end `trenMetode.spec.js` memeriksa kelima metode di antarmuka beserta profil kelasnya.

Keterbatasan yang perlu dipahami pengguna:

- Titik tren adalah rata-rata harian, sehingga hari dengan satu penilaian dan hari dengan lima penilaian berbobot sama.
- Uji-uji di atas mengandaikan titik-titik saling bebas. Nilai yang berurutan pada anak yang sama dapat berautokorelasi, sehingga p perlu dibaca sebagai petunjuk, bukan bukti mutlak.
- Membandingkan lima metode pada data yang sama memperbesar peluang menemukan "sesuatu" secara kebetulan. Karena itu, status resmi untuk Peringatan Dini tetap satu metode, yaitu Theil-Sen + Mann-Kendall.
- Profil suku dan sebaran kelas pada kelas kecil bersifat deskriptif dan tidak dimaksudkan untuk inferensi.
