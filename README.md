# Credit Risk Scoring (CRS) Darurat – Produk Konsumer

Aplikasi web darurat bagi **RM** untuk menginput prakarsa kredit dan menghitung **Credit Risk Scoring** saat BRISPOT tidak tersedia. Hasil perhitungan diunduh sebagai **PDF** dengan format yang sama seperti CRS Produk Mikro. Seluruh input dan hasil tersimpan terpusat.

> **Status:** v0.1 – siap uji coba dengan **parameter dummy** (8 Desember 2026)
> **Pemilik model & parameter:** [isi nama/unit]

---

## 1. Ruang lingkup

| Kode | Produk |
|---|---|
| `PURNA` | BRIguna Purna |
| `PRAPURNA` | BRIguna Pra Purna |
| `KARYA` | BRIguna Karya |
| `KPP` | KPP (KPR Perumahan) |

Setiap produk punya model, bin, skor, dan cut-off sendiri.

**Fitur:** form yang berubah per produk · validasi input · scoring di server · Risk Grade & Hasil Putusan · counter **perhitungan ke-n** · PDF · log terpusat · opsi kirim realtime ke Excel SharePoint.

**Di luar cakupan:** tidak menggantikan BRISPOT · tidak memutus kredit · tidak bisa dipakai offline.

---

## 2. Arsitektur

```
 RM (browser laptop / HP)
   │  GET  /api/config   → label & pilihan saja (TANPA skor / cut-off)
   │  POST /api/score    → validasi → scoring → simpan log → PDF
   ▼
 Vercel (public/index.html + Serverless Functions api/*.js)
   │                         │
   │ model/parameter.json    │ lib/storage.js
   │ (bin, skor, cut-off)    ├─ STORAGE=memory    → testing (hilang saat restart)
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
- Ada dua tipe variabel:
  - `pilihan`: RM memilih bin dari dropdown.
  - `angka`: RM mengetik nilai aslinya (usia, gaji, DSR, dll.), lalu sistem mencari bin yang memenuhi **`min ≤ nilai < max`**. `null` berarti tanpa batas.
- **Risk Grade** ditentukan dari tabel grade dengan aturan **`min ≤ Total Score < max`**.
- **Perhitungan ke-n** dihitung per **PN RM + NIK + Produk**. Nilainya bertambah setiap RM yang sama menghitung ulang debitur yang sama. Semua percobaan tetap tersimpan.

---

## 4. Mengisi parameter model

Semua parameter ada di **`model/parameter.json`**. File ini bisa diedit langsung di GitHub (ikon pensil → *Commit changes*), dan Vercel akan deploy ulang otomatis dalam ±1 menit. Anda tidak perlu VS Code.

```jsonc
{
  "kode": "KARYA", "nama": "BRIguna Karya", "versi_model": "v1.0",
  "tanggal_berlaku": "2026-12-08", "aktif": true, "skor_dasar": 5,
  "variabel": [
    { "kode": "JENIS_INSTANSI", "label": "Jenis instansi", "tipe": "pilihan", "bins": [
      { "label": "Pemerintah", "skor": 17.4 },
      { "label": "Swasta",     "skor": 4.9 } ]},
    { "kode": "USIA", "label": "Usia", "keterangan": "tahun", "tipe": "angka", "bins": [
      { "label": "< 25",    "min": null, "max": 25,   "skor": 4.1 },
      { "label": "25 – 39", "min": 25,   "max": 40,   "skor": 10.35 },
      { "label": ">= 40",   "min": 40,   "max": null, "skor": 9.1 } ]}
  ],
  "grade": [
    { "min": null, "max": 48,   "grade": "7", "deskripsi": "Risiko di atas rata-rata", "putusan": "Tidak Dapat Diproses",        "lanjut": false },
    { "min": 48,   "max": null, "grade": "6", "deskripsi": "Risiko marginal",          "putusan": "Dapat Diproses Lebih Lanjut", "lanjut": true }
  ]
}
```

| Field | Keterangan |
|---|---|
| `format: "rupiah"` | Isian angka diformat `Rp 1.000.000` |
| `keterangan` | Teks kecil di bawah label (satuan) |
| `lanjut` | `true` = putusan hijau, `false` = merah di PDF |

Setelah mengubah parameter, jalankan `npm test` (atau lihat log build Vercel). Tes ini mengecek bin yang bercelah atau tumpang tindih, kode variabel ganda, dan kebocoran skor.

> Template Excel (`template/Parameter_Model_CRS.xlsx`) tetap bisa dipakai sebagai lembar kerja sebelum dipindahkan ke JSON.

---

## 5. Form & validasi

| Bagian | Isian |
|---|---|
| Data Pemrakarsa | Nama RM, PN RM, Nomor HP RM, Nama Unit Kerja, Kantor Cabang, Kantor Wilayah *(diingat di perangkat RM)* |
| Data Debitur | Nama, NIK, CIF, Nomor HP, Kode Uker, Produk, Plafond |
| Parameter Scoring | Dinamis dari `parameter.json` |

Validasi dilakukan di browser dan diulang di server:
- Semua isian wajib diisi.
- NIK harus 16 digit.
- PN harus 4–12 digit.
- Nomor HP diawali `08` dan terdiri dari 10–13 digit.
- Plafond harus lebih dari 0.
- Isian angka harus ≥ 0.

---

## 6. Output PDF

Isi PDF: header (judul, tanggal & jam WIB, ID), Data Pemrakarsa, Data Debitur, Hasil Perhitungan CRS (Total Score, Risk Grade, Deskripsi Risiko, Hasil Putusan, Perhitungan ke-n), pernyataan RM, dan footer berisi versi model + ID.

Format ID: `CRS-<PRODUK>-<YYYYMMDD>-<urut>`. ID ini dipakai untuk mencocokkan PDF dengan log. Skor per variabel **tidak** dicetak.

---

## 7. Struktur proyek

```
crs-konsumer/
├── api/
│   ├── config.js          # GET  – daftar produk & isian (tanpa skor)
│   └── score.js           # POST – validasi, scoring, simpan, PDF
├── lib/
│   ├── model.js           # baca parameter, hitung skor, cek konsistensi
│   ├── storage.js         # memory | supabase | + Power Automate
│   ├── pdf.js             # pembuatan PDF (pdf-lib)
│   └── http.js
├── model/parameter.json   # ← PARAMETER MODEL (saat ini DUMMY)
├── public/index.html      # UI form (responsif laptop & HP)
├── supabase/schema.sql    # tabel log + fungsi counter atomik + view ekspor
├── scripts/dev-server.js  # server lokal: npm run dev
├── scripts/test.js        # npm test
├── .env.example
└── vercel.json
```

---

## 8. Menjalankan & deploy

### Lokal (opsional)
```bash
npm install
npm run dev        # http://localhost:3000  (STORAGE=memory)
npm test
```

### Vercel (± 5 menit)
1. Upload folder ini ke repo GitHub **private**.
2. Di Vercel, pilih **Add New → Project → Import** repo tersebut. Framework: *Other*. Build command dikosongkan.
3. Deploy. Untuk tahap uji coba, tidak perlu environment variable (`STORAGE=memory`).

> Mode `memory` **hanya untuk uji coba**. Di Vercel, data dan counter bisa ter-reset kapan saja karena server tidak bersifat permanen.

### Mengaktifkan database (Supabase)
1. Buat project di supabase.com (pilih region **Singapore**).
2. Buka **SQL Editor**, tempel isi `supabase/schema.sql`, lalu jalankan.
3. Di Vercel, buka **Settings → Environment Variables** dan isi `STORAGE=supabase`, `SUPABASE_URL`, serta `SUPABASE_SERVICE_ROLE_KEY`. Lalu jalankan **Redeploy**.
4. Untuk melihat data, buka Supabase → **Table Editor → `crs_log_excel`** lalu pilih **Export to CSV** (bisa dibuka di Excel).

### Opsional: realtime ke Excel SharePoint (Power Automate)
1. Buat flow dengan trigger **When an HTTP request is received** (konektor Premium). Tambahkan kondisi header `x-crs-secret` = rahasia Anda, lalu action **Add a row into a table** ke Excel (data dalam format *Table*) di SharePoint.
2. Isi `POWER_AUTOMATE_URL` dan `POWER_AUTOMATE_SECRET` di Vercel.
3. Setiap baris dikirim dalam format datar: semua kolom log, ditambah `<KODE_VARIABEL>` (bin) dan `<KODE_VARIABEL>__skor`.

### Kode akses (disarankan)
Isi `KODE_AKSES` di Vercel. Form akan otomatis meminta kode ini, sehingga orang yang menemukan URL tanpa kode tidak bisa menghitung.

---

## 9. Keamanan & perlindungan data pribadi

Aplikasi ini memproses **data pribadi** (nama, NIK, nomor HP) sehingga tunduk pada UU No. 27/2022 (PDP) dan kebijakan internal bank.

- Data melewati layanan pihak ketiga (Vercel, dan Supabase/Microsoft jika diaktifkan). **Mintalah persetujuan IT/Kepatuhan.**
- Paket **Vercel Hobby (gratis) hanya untuk penggunaan pribadi non-komersial**. Untuk pemakaian operasional, gunakan paket Pro/Enterprise atau hosting yang disetujui IT.
- Simpan `SUPABASE_SERVICE_ROLE_KEY` dan `POWER_AUTOMATE_URL` **hanya** di environment variable Vercel. Jangan menaruhnya di kode atau repo.
- Tabel Supabase memakai RLS tanpa policy, sehingga hanya server yang bisa membaca dan menulis.
- Repo GitHub harus **private** karena `parameter.json` berisi model.
- Setelah masa darurat selesai, nonaktifkan deployment lalu arsipkan atau hapus data sesuai kebijakan retensi.

---

## 10. Batasan yang diketahui

- Identitas RM diisi sendiri tanpa login, sehingga PN tidak diverifikasi ke sistem SDM.
- Counter ke-n bisa diakali dengan memakai PN atau NIK yang berbeda. Hal ini bisa dideteksi dari log.
- Mode `memory` tidak cocok untuk produksi.
- Perubahan parameter membutuhkan commit ke GitHub (redeploy otomatis).

---

## 11. Changelog

| Versi | Tanggal | Perubahan |
|---|---|---|
| v0.1 | 8 Des 2026 | Build awal: 4 produk dengan parameter dummy, PDF, counter ke-n, storage memory/Supabase/Power Automate |
