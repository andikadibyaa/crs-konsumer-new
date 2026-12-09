# Credit Risk Scoring (CRS) Darurat – Produk Konsumer

Aplikasi web darurat bagi **RM** untuk menginput prakarsa kredit dan menghitung **Credit Risk Scoring** saat BRISPOT tidak tersedia. Hasil perhitungan diunduh sebagai **PDF** dengan format yang sama seperti CRS Produk Mikro. Seluruh input dan hasil tersimpan terpusat.

> **Status:** v0.2 – form & model dipisah; model asli dipasang lewat env `MODEL_JSON` (8 Desember 2026)
> **Pemilik model & parameter:** [isi nama/unit]

---

## 1. Ruang lingkup

| Kode | Produk |
|---|---|
| `PURNA` | BRI Multiguna Purna |
| `PRAPURNA` | BRI Multiguna Pra Purna |
| `KARYA` | BRI Multiguna Karya |
| `KPP` | KPP (Kredit Pemilikan Properti) |

Setiap produk punya model, bin, skor, dan cut-off sendiri.

**Fitur:** form yang berubah per produk · validasi input · scoring di server · Risk Grade & Hasil Putusan · counter **perhitungan ke-n** · PDF · log terpusat · opsi kirim realtime ke Excel SharePoint.

**Di luar cakupan:** tidak menggantikan BRISPOT · tidak memutus kredit · tidak bisa dipakai offline.

---

## 2. Arsitektur

```
 RM (browser laptop / HP)
   │  GET  /api/config   → isi input.json saja (TANPA skor / bin / cut-off)
   │  POST /api/score    → validasi → scoring → simpan log → PDF
   ▼
 Vercel (public/index.html + Serverless Functions api/*.js)
   │                         │
   │ env MODEL_JSON (rahasia)│ lib/storage.js
   │ atau parameter.json     ├─ STORAGE=memory    → testing (hilang saat restart)
   │ (dummy)                 │
   │                         ├─ STORAGE=supabase  → Postgres, counter atomik
   │                         └─ POWER_AUTOMATE_URL (opsional) → Excel SharePoint
   ▼
 PDF diunduh oleh RM (dibuat di server, tidak bisa dimanipulasi dari browser)
```

**Keamanan model:** skor bin, skor dasar, dan cut-off hanya ada di server. Browser tidak pernah menerima skor per variabel (dicek otomatis oleh `npm test`).

---

## 3. Metodologi scoring

Model dikembangkan dengan **regresi logistik biner** dan sudah diturunkan menjadi **skor per bin**.

```
Total Score = skor_dasar + Σ skor bin terpilih      (dibulatkan 4 desimal, tampil "59,4180")
```

- Skor tinggi berarti risiko rendah.
- Ada dua tipe variabel scoring:
  - `pilihan`: berasal dari dropdown. Satu bin boleh **menggabungkan beberapa pilihan**. Setiap pilihan di daftar master (`input.json`) harus tercakup **tepat satu kali**. Urutan pilihan **tidak** menunjukkan tinggi-rendahnya skor: skor dicocokkan berdasarkan nama pilihan.
  - `angka`: sistem mencari bin yang memenuhi **`min ≤ nilai < max`**. `null` berarti tanpa batas.
- Setiap variabel punya `sumber`, yaitu id isian form atau id **variabel turunan**.
- **Variabel turunan** selalu dihitung di **server** (nilai dari browser tidak dipercaya). Tanggal acuan = tanggal hari ini zona Asia/Jakarta, dan ikut disimpan di log.

| Turunan | Rumus | Produk |
|---|---|---|
| `kategori_penghasilan` | Non Fixed Income jika Jenis Pekerjaan Professional/Wiraswasta; selain itu Fixed Income | KPP |
| `pendapatan_bersih` | `pendapatan_kotor − angsuran_eksisting` | semua |
| `dir_persen`, `maks_angsuran`, `maks_plafond`, dst. | Penilaian pendapatan & maksimal plafond (lihat di bawah) | KPP Fixed Income |
| `usia` | Selisih tahun penuh dari `tanggal_lahir` ke tanggal acuan, dibulatkan ke bawah (belum ulang tahun → belum bertambah) | semua |
| `rasio_rpc` | `pendapatan_bersih / angsuran_usulan` | semua |
| `rasio_obyek_plafond` | `harga_properti × 100 / plafond` | KPP |
| `sisa_masa_produktif` | `usia_mpp − usia` (tahun, boleh negatif) | KARYA |
| `lama_bekerja` | tahun(tanggal acuan) − tahun(`tanggal_mulai_bekerja`); bulan & hari diabaikan | KARYA |

**Variabel scoring per produk** (urutan = urutan di log `detail.skor`):

| Produk | Variabel |
|---|---|
| KPP (10) | jenis_pekerjaan, tujuan_obyek, rasio_obyek_plafond, rasio_rpc, rekening_simpanan_bri, pendidikan_terakhir, status_perkawinan, usia, persentase_uang_muka, jumlah_anak_tanggungan |
| PURNA (8) | jumlah_anak_tanggungan, kepemilikan_tempat_tinggal, plafond, rasio_rpc, status_perkawinan, sumber_utama, pendidikan_terakhir, usia |
| PRAPURNA (9) | rasio_rpc, angsuran_usulan, usia, usia_mpp, status_perkawinan, tenor_bulan, pendidikan_terakhir, kepemilikan_tempat_tinggal, penguasaan_cash_flow |
| KARYA (11) | rasio_rpc, sisa_masa_produktif, payroll_bri, plafond, penguasaan_cash_flow, lama_bekerja, status_perkawinan, usia, kepemilikan_tempat_tinggal, pendidikan_terakhir, lama_menetap |

Isian lain di form yang tidak ada di daftar ini hanya dicatat di log.

- **Risk Grade** ditentukan dari tabel grade dengan aturan **`min ≤ Total Score < max`**.
- **Perhitungan ke-n** dihitung per **NIK + Produk**. Nilainya bertambah setiap debitur yang sama dihitung ulang untuk produk yang sama, oleh RM siapa pun. Semua percobaan tetap tersimpan.

---

## 4. Mengisi parameter model

Definisi form dan model scoring **dipisah**:

| File | Isi | Rahasia? | Lokasi |
|---|---|---|---|
| `model/input.json` | Isian form, tipe, label, satuan, **daftar pilihan dropdown (master)**, batas wajar, turunan, produk pemakai | Tidak | Repo |
| `model/parameter.template.json` | Kerangka model 4 produk; semua skor/min/max/skor_dasar/cut-off `null` | Tidak (kosong) | Repo |
| `model/parameter.json` | Model **DUMMY** (skor karangan) untuk development | Tidak | Repo |
| Model asli | Skor bin, batas bin, pengelompokan pilihan, skor_dasar, cut-off grade | **YA** | **Di luar repo** → env `MODEL_JSON` di Vercel |

Sumber model: env `MODEL_JSON` kalau ada; kalau tidak, `model/parameter.json` (dummy).

### Langkah
1. **Isi daftar pilihan dropdown** di `model/input.json` (ganti `["ISI_PILIHAN"]`). Label pilihan tidak rahasia.
2. Jalankan `npm run buat-template`. Template dan model dummy dibuat ulang sesuai daftar pilihan terbaru. Lalu `npm test`, commit, dan push ke `dev`.
3. Salin `model/parameter.template.json` ke folder **di luar repo**, misalnya `C:CRS-rahasiaparameter.asli.json`.
4. Isi semua `null` dan `ISI_...`:
   ```jsonc
   { "kode": "KARYA", "nama": "BRI Multiguna Karya", "versi_model": "v1.0", "tanggal_berlaku": "2026-12-10",
     "aktif": true, "skor_dasar": 0,
     "variabel": [
       { "kode": "PAYROLL_BRI", "label": "Payroll BRI", "sumber": "payroll_bri", "tipe": "pilihan", "bins": [
         { "pilihan": ["<pilihan 1>", "<pilihan 2>"], "skor": 0 },      // boleh gabung beberapa pilihan
         { "pilihan": ["<pilihan 3>"], "skor": 0 } ]},
       { "kode": "LAMA_BEKERJA", "label": "Lama Bekerja", "sumber": "lama_bekerja", "tipe": "angka", "bins": [
         { "label": "", "min": null, "max": 0, "skor": 0 },              // bin pertama: min = null
         { "label": "", "min": 0,    "max": 0, "skor": 0 },              // min = max bin sebelumnya
         { "label": "", "min": 0,    "max": null, "skor": 0 } ]}         // bin terakhir: max = null
     ],
     "grade": [   // urut naik dari skor terendah
       { "min": null, "max": 0, "grade": "", "deskripsi": "", "putusan": "", "lanjut": false },
       { "min": 0,    "max": null, "grade": "", "deskripsi": "", "putusan": "", "lanjut": true } ] }
   ```
   - Jumlah bin angka boleh ditambah atau dikurangi. `label` bin opsional (hanya untuk log).
   - Satuan nilai: rupiah dalam Rp penuh; persen dalam angka persen (20 = 20%); `rasio_rpc` dalam kali (2,5 = 2,5×); usia/tahun dalam tahun; tenor dalam bulan.
   - `versi_model` **tidak boleh** diawali `DUMMY`, karena Production akan menolaknya.
5. Cek & buat versi minify:
   ```
   npm run cek-model -- "C:CRS-rahasiaparameter.asli.json"
   ```
   Skrip mencetak semua masalah beserta lokasinya (mis. `KARYA.LAMA_BEKERJA bin ke-2: skor belum diisi`). Kalau lolos, skrip mensimulasikan bin pertama & terakhir tiap produk (total + grade saja) lalu menulis `parameter.asli.min.txt` di folder yang sama, beserta ukurannya (peringatan jika > 60.000 byte).
6. Pasang di Vercel: lihat bagian 8 "Memasang model asli".

`cekParameter()` menolak: `null`/`ISI_...` yang belum diisi, skor bukan angka, `sumber` yang tidak ada di `input.json`, pilihan yang tidak tercakup atau tercakup ganda, bin angka/grade yang bercelah atau tumpang tindih, serta (mode ketat) dropdown `input.json` yang masih `ISI_PILIHAN`.

> `.gitignore` mengabaikan `*.asli.json` dan `*.min.txt`. Tetap simpan file model asli **di luar** folder repo; `cek-model` menolak file yang berada di dalam repo.
> Template Excel lama (`template/Parameter_Model_CRS.xlsx`) memakai variabel v0.1 dan **tidak lagi sesuai**.

---

## 5. Form & validasi

| Bagian | Isian |
|---|---|
| Produk Pinjaman *(paling atas)* | PURNA / PRAPURNA / KARYA / KPP |
| A. Data Pemrakarsa | Nama RM, PN RM, Nomor HP RM, Nama Unit Kerja, Kantor Cabang, Kantor Wilayah *(diingat di perangkat RM)* |
| B. Data Debitur | Nama, NIK, CIF, Nomor HP, Tanggal Lahir (+ "Usia: n tahun" otomatis), Status Perkawinan, Pendidikan Terakhir, serta data pribadi dan pekerjaan sesuai produk |
| C. Data Kredit | Properti dan uang muka (KPP), Plafond yang Diusulkan, Jangka Waktu (bulan), Suku Bunga (% per tahun, hanya dicatat; BRI Multiguna) atau Jangka Waktu Masa Fixed + Suku Bunga Fixed & Floating Rate (KPP), Angsuran Sesuai Plafond yang Diusulkan, Gaji, Angsuran Eksisting, Gaji Bersih *(Otomatis = Gaji − Angsuran Eksisting)*, sumber pembayaran sesuai produk |

**Unit kerja:** Nama Unit Kerja, Kantor Cabang, dan Kantor Wilayah saling terhubung lewat `public/uker.json` (ketik kode atau nama unit, cabang dan wilayah terisi). Isian tetap boleh diketik manual. Untuk memperbarui data: taruh `map uker.csv` (kolom `ket_kanca, ket_kanwil, ket_unit_kerja`) di folder proyek, jalankan `npm run buat-uker`, lalu commit `public/uker.json`.

Isian khusus produk (nilai isian bersama tetap saat RM berganti produk). Nilai bertanda *Otomatis* hanya bisa dibaca:

| Bagian | Isian | Produk |
|---|---|---|
| Debitur | Segmen Profesi BRI Multiguna, Status Karyawan *(hanya dicatat, tidak ikut skor)*, Kepemilikan Tempat Tinggal | PURNA, PRAPURNA, KARYA |
| Debitur | Jumlah Anak Tanggungan | KPP, PURNA |
| Debitur | Usia Pensiun | PRAPURNA, KARYA |
| Debitur | Lama Menetap, Tanggal Mulai Bekerja, Payroll BRI, Lama Bekerja *(Otomatis)*, Sisa Masa Produktif *(Otomatis)* | KARYA |
| Debitur | Jenis Pekerjaan, Rekening Simpanan BRI, Kategori Penghasilan *(Otomatis; menentukan batas tenor, tidak ikut skor)* | KPP |
| Kredit | Tujuan/Jenis Obyek, Harga Properti, Uang Muka, Persentase Uang Muka *(Otomatis)*, DIR *(Otomatis, Fixed Income)* | KPP |
| Kredit | Sumber Utama | PURNA |
| Kredit | Penguasaan Cash Flow | PRAPURNA, KARYA |

**Batas tenor KPP** (`batas_tenor` di `input.json`): yang lebih dulu tercapai antara tenor maksimal dan (usia pensiun − usia sekarang).

| Kategori Penghasilan | Jenis Pekerjaan | Tenor maks | Usia pensiun |
|---|---|---|---|
| Fixed Income | semua selain Professional & Wiraswasta | 25 tahun | 65 |
| Non Fixed Income | Professional | 20 tahun | 70 |
| Non Fixed Income | Wiraswasta | 20 tahun | 65 |

**Penilaian Pendapatan Debitur & Maksimal Plafond: hanya KPP Fixed Income** (`dir` di `input.json`, hitungan di `public/angsuran.js`, dipakai server dan browser). Non Fixed Income tidak dibatasi dan modulnya tidak ditampilkan.

- Maks Angsuran = (Gaji Bersih × DIR) − Angsuran Eksisting. Kalau ≤ 0: "Debitur tidak memiliki kapasitas angsuran".
- Angsuran masa fixed dan float memakai anuitas; Angsuran Penentu = yang terbesar.
- Maks Plafond = Maks Angsuran ÷ angsuran per Rp1 (yang terbesar), dibulatkan ke bawah kelipatan `pembulatan_plafond` (Rp1.000.000).
- Angsuran Penentu di atas Maks Angsuran: "Melebihi Kapasitas", tombol unduh mati, dan server menolak.
- Angsuran Sesuai Plafond yang Diusulkan tetap diketik RM (dipakai untuk skor) dan **tanpa batas atas** (tanpa cap).

| Pendapatan bersih | DIR |
|---|---|
| < Rp 15 juta | 50% |
| Rp 15 – 25 juta | 55% |
| > Rp 25 juta | 60% |

Validasi dilakukan di browser dan **diulang di server**:
- Semua isian yang dipakai produk wajib diisi.
- NIK 16 digit; PN 4–12 digit; HP diawali `08`, 10–13 digit.
- BRI Multiguna (Purna, Pra Purna, Karya): plafond maksimal Rp 1 miliar, jangka waktu maksimal 180 bulan.
- Batas wajar tiap isian (`min`/`max` di `input.json`), misalnya plafond ≥ Rp 1, angsuran > 0, uang muka 0–100%, usia 18–80 tahun.
- Tanggal tidak boleh di masa depan; Tanggal Mulai Bekerja harus setelah Tanggal Lahir.
- Pilihan dropdown harus ada di daftar master.

---

## 6. Output PDF

Isi PDF: header (judul, tanggal & jam WIB, ID), Data Pemrakarsa, Data Debitur, **Data Kredit** (Plafond, Jangka Waktu, Suku Bunga, Angsuran Sesuai Plafond yang Diusulkan; KPP: bunga fixed & floating, dan untuk Fixed Income angsuran fixed/float serta maksimal angsuran/plafond), Hasil Perhitungan CRS (Total Score, Risk Grade, Deskripsi Risiko, Hasil Putusan, Perhitungan ke-n), pernyataan RM, dan footer berisi versi model + ID.

Format ID: `CRS-<PRODUK>-<tanggal YYYYMMDD>-<jam WIB HHMMSS>-<4 karakter acak>`. ID ini dipakai untuk mencocokkan PDF dengan log. Skor per variabel **tidak** dicetak.

---

## 7. Struktur proyek

```
crs-konsumer/
├── api/
│   ├── config.js          # GET  – daftar produk & isian (tanpa skor)
│   └── score.js           # POST – validasi, scoring, simpan, PDF
├── lib/
│   ├── model.js           # muat model, validasi isian, turunan, skor, cekParameter
│   ├── storage.js         # memory | supabase | + Power Automate
│   ├── pdf.js             # pembuatan PDF (pdf-lib)
│   └── http.js
├── model/input.json       # definisi form (tidak rahasia)
├── model/parameter.template.json  # kerangka model rahasia (kosong)
├── model/parameter.json   # model DUMMY untuk development
├── public/index.html      # UI form (responsif laptop & HP)
├── supabase/schema.sql    # tabel log + fungsi counter atomik + view ekspor
├── scripts/dev-server.js  # server lokal: npm run dev
├── scripts/test.js        # npm test
├── scripts/cek-model.js   # npm run cek-model -- "<file model di luar repo>"
├── scripts/buat-template.js  # npm run buat-template
├── .env.example
└── vercel.json
```

---

## 8. Menjalankan & deploy

### Lokal (opsional)
```bash
npm install
npm run dev        # http://localhost:3000  (STORAGE=memory, model dummy)
npm test
```

### Vercel (± 5 menit)
1. Upload folder ini ke repo GitHub **private**.
2. Di Vercel, pilih **Add New → Project → Import** repo tersebut. Framework: *Other*. Build command dikosongkan.
3. Deploy. Untuk tahap uji coba di **Preview** (branch `dev`), tidak perlu environment variable: model dummy dan `STORAGE=memory` dipakai.

> **Production menolak model dummy.** Jika `VERCEL_ENV=production` dan model yang dipakai adalah `parameter.json` (atau `versi_model` diawali `DUMMY`), `/api/score` menjawab "Konfigurasi model bermasalah, hubungi pengelola". Pasang `MODEL_JSON` **sebelum** merge ke `main`.

> Mode `memory` **hanya untuk uji coba**. Di Vercel, data dan counter bisa ter-reset kapan saja karena server tidak bersifat permanen.

### Memasang model asli (`MODEL_JSON`)
1. Jalankan `npm run cek-model -- "<path>parameter.asli.json"` sampai lolos (bagian 4).
2. Buka `parameter.asli.min.txt`, pilih semua (Ctrl+A), lalu salin.
3. Vercel → project → **Settings → Environment Variables → Add**: Key `MODEL_JSON`, Value = tempel, Environment: **Production** (centang juga **Preview** kalau ingin menguji model asli di branch `dev`). Simpan, sebaiknya sebagai *Sensitive*.
4. **Deployments → … → Redeploy** deployment terbaru (env baru hanya berlaku setelah redeploy).
5. Uji satu perhitungan. Footer PDF harus menampilkan `versi_model` asli. Jika muncul "Konfigurasi model bermasalah", buka **Logs** di Vercel: rinciannya tercatat di sana (tanpa data debitur).
6. Hapus file `.min.txt` dari komputer setelah terpasang.
7. Untuk mengganti model: ulangi langkah 1–4 dan naikkan `versi_model`.

Jika `MODEL_JSON` ada tetapi bukan JSON valid atau gagal pengecekan, aplikasi **tidak** kembali ke dummy; `/api/score` menolak semua perhitungan sampai diperbaiki.

### Mengaktifkan database (Supabase)
1. Buat project di supabase.com (pilih region **Singapore**).
2. Buka **SQL Editor**, tempel isi `supabase/schema.sql`, lalu jalankan.
3. Di Vercel, buka **Settings → Environment Variables** dan isi `STORAGE=supabase`, `SUPABASE_URL`, serta `SUPABASE_SERVICE_ROLE_KEY`. Lalu jalankan **Redeploy**.
4. Untuk melihat data, buka Supabase → **Table Editor → `crs_log_excel`** lalu pilih **Export to CSV** (bisa dibuka di Excel).

### Opsional: realtime ke Excel SharePoint (Power Automate)
1. Buat flow dengan trigger **When an HTTP request is received** (konektor Premium). Tambahkan kondisi header `x-crs-secret` = rahasia Anda, lalu action **Add a row into a table** ke Excel (data dalam format *Table*) di SharePoint.
2. Isi `POWER_AUTOMATE_URL` dan `POWER_AUTOMATE_SECRET` di Vercel.
3. Setiap baris dikirim sebagai JSON datar dengan **tepat 22 kolom** tabel `LogCRS` (lihat `KOLOM_LOG` di `lib/storage.js`). Semua data tambahan ada di kolom `detail` (teks JSON):
   ```json
   { "tanggal_acuan": "2026-12-08",
     "input":   { "tanggal_lahir": "...", "plafond": 0, "...": "semua isian produk" },
     "turunan": { "usia": 0, "...": "turunan produk" },
     "skor":    [ { "kode": "USIA", "label": "Usia", "nilai": 0, "bin": "...", "skor": 0 } ] }
   ```

### Kode akses (disarankan)
Isi `KODE_AKSES` di Vercel. Form akan otomatis meminta kode ini, sehingga orang yang menemukan URL tanpa kode tidak bisa menghitung.

---

## 9. Keamanan & perlindungan data pribadi

Aplikasi ini memproses **data pribadi** (nama, NIK, nomor HP) sehingga tunduk pada UU No. 27/2022 (PDP) dan kebijakan internal bank.

- Data melewati layanan pihak ketiga (Vercel, dan Supabase/Microsoft jika diaktifkan). **Mintalah persetujuan IT/Kepatuhan.**
- Paket **Vercel Hobby (gratis) hanya untuk penggunaan pribadi non-komersial**. Untuk pemakaian operasional, gunakan paket Pro/Enterprise atau hosting yang disetujui IT.
- Simpan `SUPABASE_SERVICE_ROLE_KEY` dan `POWER_AUTOMATE_URL` **hanya** di environment variable Vercel. Jangan menaruhnya di kode atau repo.
- Tabel Supabase memakai RLS tanpa policy, sehingga hanya server yang bisa membaca dan menulis.
- Model asli **tidak** ada di repo; hanya di env `MODEL_JSON`. Repo tetap **private**.
- Setelah masa darurat selesai, nonaktifkan deployment lalu arsipkan atau hapus data sesuai kebijakan retensi.

---

## 10. Batasan yang diketahui

- Identitas RM diisi sendiri tanpa login, sehingga PN tidak diverifikasi ke sistem SDM.
- Counter ke-n bisa diakali dengan memakai PN atau NIK yang berbeda. Hal ini bisa dideteksi dari log.
- Mode `memory` tidak cocok untuk produksi.
- Perubahan model asli membutuhkan ubah env `MODEL_JSON` + Redeploy. Perubahan daftar pilihan dropdown membutuhkan commit `input.json` **dan** penyesuaian model asli.

---

## 11. Changelog

| Versi | Tanggal | Perubahan |
|---|---|---|
| v0.1 | 8 Des 2026 | Build awal: 4 produk dengan parameter dummy, PDF, counter ke-n, storage memory/Supabase/Power Automate |
| v0.2 | 8 Des 2026 | Form & model dipisah (`input.json` + `MODEL_JSON`); form A–E; Data Kredit; variabel turunan dihitung di server; bin pilihan bisa digabung; `cek-model`, `buat-template`; Production menolak model dummy/rusak; PDF tambah bagian Data Kredit; Power Automate tepat 22 kolom, data baru di `detail`; perbaikan `npm run dev` di Windows; daftar pilihan dropdown diisi; isian Segmen Profesi BRI Multiguna & Status Karyawan (tidak diskor); pilihan produk dipindah ke paling atas; Kategori Penghasilan & batas tenor KPP; gaji kotor & angsuran eksisting (gaji bersih otomatis); isian unit kerja/cabang/wilayah saling terhubung; tampilan baru (tema terang biru, font Inter di `public/fonts`, progres pengisian); KPP = Kredit Pemilikan Properti; saran unit kerja buatan sendiri; isian tidak bisa melebihi batas maksimal; variabel skor disesuaikan dengan scorecard (model dummy `DUMMY-v0.5`); DIR & RPC KPP; model dummy `DUMMY-v0.3` |
| v0.3 | 8 Des 2026 | Tampilan formulir baru: kartu pilihan produk, penanda langkah, ikon dan status isian per bagian, panel hasil |
| v0.4 | 9 Des 2026 | Pengisian berurutan per bagian, uang muka KPP dalam rupiah (persentase otomatis), DIR di bagian atas parameter, label Usia Pensiun |
| v0.5 | 9 Des 2026 | KPP: isian dipindah ke Data Debitur/Data Kredit, bunga fixed & floating, modul Penilaian Pendapatan Debitur & Maksimal Plafond |
| v0.6 | 9 Des 2026 | Nama produk menjadi BRI Multiguna; bagian Parameter Produk dihapus, isiannya masuk Data Debitur atau Data Kredit |
| v0.7 | 9 Des 2026 | Angsuran Sesuai Plafond yang Diusulkan tanpa batas atas; `npm run buat-single` membuat satu file HTML mandiri (font/uker/angsuran ditanam) yang memanggil API server; API mendukung CORS (`cors()` di `lib/http.js`, env `ALLOW_ORIGIN`) |
