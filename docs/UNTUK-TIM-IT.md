# Aplikasi CRS Konsumer — Penjelasan untuk Tim IT

Dokumen ini menjelaskan aplikasi dari awal: apa fungsinya, cara kerjanya, dan cara
memasangnya di **server internal bank (intranet)**. Langkah teknis pemasangan ada di
dokumen pendamping **`PANDUAN-HOSTING-INTERNAL.md`** (di folder yang sama).

---

## 1. Latar belakang

Aplikasi ini dibuat sebagai **alat darurat** bagi Relationship Manager (RM) untuk
menghitung **Credit Risk Scoring (CRS)** produk konsumer ketika BRISPOT tidak tersedia.
RM mengisi data prakarsa kredit, aplikasi menghitung skor dan grade risiko, lalu
menghasilkan **PDF** yang meniru format Credit Risk Scoring bank.

Produk yang didukung (4):

- **BRI Multiguna Purna** (PURNA)
- **BRI Multiguna Pra Purna** (PRAPURNA)
- **BRI Multiguna Karya** (KARYA)
- **KPP** — Kredit Pemilikan Properti

Saat ini aplikasi berjalan di layanan publik (Vercel). Permintaannya: aplikasi ini
dijalankan di **jaringan internal bank** agar dapat dipakai dari unit kerja yang
terhubung lewat **intranet/LAN tanpa internet keluar**, dan agar data serta model tetap
di dalam infrastruktur bank.

---

## 2. Apa yang dilakukan aplikasi

1. RM membuka halaman web aplikasi dari browser.
2. RM memilih produk dan mengisi data: data pemrakarsa (RM), data debitur, dan data
   kredit (plafond, jangka waktu, suku bunga, angsuran, penghasilan, dsb).
3. Saat RM menekan hitung, data dikirim ke server. **Server** memvalidasi, menghitung
   variabel turunan (usia, RPC, dll.), menghitung **skor** berdasarkan parameter model,
   menentukan **grade** dan **putusan** (Diterima/Ditolak).
4. Server menyimpan satu baris **log** (termasuk NIK dan data debitur) dan mengembalikan
   **PDF** hasil untuk diunduh RM.

Poin penting: **seluruh perhitungan terjadi di server, bukan di browser.** Browser hanya
mengirim isian dan menampilkan hasil. Ini disengaja agar parameter model (yang rahasia)
tidak pernah sampai ke komputer pengguna.

---

## 3. Arsitektur teknis

Aplikasi sederhana dan tanpa framework:

- **Frontend**: satu halaman statis (HTML + JavaScript biasa) di folder `public/`.
  Font di-host sendiri (tidak mengambil dari internet). Tidak ada CDN.
- **Backend**: dua endpoint HTTP
  - `GET /api/config` — mengirim definisi form ke browser (TANPA skor/parameter rahasia).
  - `POST /api/score` — menerima isian, menghitung skor, menyimpan log, mengembalikan PDF.
- **Runtime**: **Node.js 18+**, modul ESM. **Satu dependensi** saja: `pdf-lib` (pembuat
  PDF). Tidak ada database yang wajib.
- **Model scoring**: diberikan sebagai **environment variable** `MODEL_JSON`. Tidak ada
  di dalam kode. Logika skor berjalan di server (`lib/`).

Alur ringkas:

```
Browser RM  --(LAN/intranet)-->  Server aplikasi (Node.js)
   |  isian                          |  validasi + hitung skor (pakai MODEL_JSON)
   |                                 |  simpan log
   |<-------- PDF + hasil -----------|
```

---

## 4. Kenapa cocok untuk intranet tanpa internet

Karena semua perhitungan ada di server, RM **hanya perlu menjangkau server aplikasi
lewat jaringan internal**. Tidak perlu internet keluar, dengan syarat:

- Server aplikasi dipasang di jaringan yang bisa diakses unit kerja (intranet/LAN).
- Penyimpanan log memakai opsi internal (lihat bagian 6), bukan layanan luar.

Alamat aplikasi menjadi alamat internal, misalnya `http://crs-konsumer.intranet/`
atau `http://<ip-server>:3000/`.

---

## 5. Model scoring (RAHASIA) dan serah terimanya

Parameter model (skor, batas, cut-off) adalah **aset rahasia bank**. Aturannya:

- Parameter model **tidak ada** di dalam paket kode ini. Paket ini hanya memuat model
  **dummy** (`model/parameter.json`) untuk uji coba.
- Model asli dipasang sebagai environment variable `MODEL_JSON` di server. Nilainya
  **diserahkan terpisah oleh pemilik model lewat jalur resmi (nodin)**, bukan lewat
  paket ini dan bukan lewat chat/email biasa.
- Agar tidak ada yang memakai model dummy di produksi, set `TOLAK_DUMMY=1`. Server akan
  menolak menghitung selama model yang terpasang masih dummy.

---

## 6. Penyimpanan log

Setiap perhitungan menghasilkan satu baris log **22 kolom**, termasuk **NIK dan data
pribadi debitur**. Pilihan penyimpanan (bisa ditentukan IT):

- **In-memory** (`STORAGE=memory`): tanpa setup, tapi log hilang saat aplikasi restart.
  Hanya untuk uji coba.
- **Database** (`STORAGE=supabase`, PostgreSQL): untuk arsip permanen. Skema tabel ada
  di `supabase/schema.sql` dan bisa diarahkan ke PostgreSQL internal.
- **Internal lain**: IT bebas mengarahkan log ke penyimpanan internal pilihan bank.

Untuk pemakaian resmi di intranet, disarankan database internal agar log tersimpan andal
dan tetap di dalam bank.

---

## 7. Keamanan dan data pribadi

- Data mencakup **NIK, nama, nomor HP, dan data penghasilan debitur** (UU PDP). Mohon
  terapkan kontrol akses, enkripsi di transport/penyimpanan, dan kebijakan retensi bank.
- Parameter model hanya di environment variable server; tidak pernah dikirim ke browser
  dan tidak dicetak di PDF.
- Batasi akses aplikasi ke pengguna berhak (autentikasi internal bank; aplikasi juga
  menyediakan opsi kode akses sederhana `KODE_AKSES`).
- Disarankan di belakang reverse proxy internal dengan HTTPS.

---

## 8. Yang dibutuhkan dari IT (ringkas)

1. Server dengan **Node.js 18+**, berada di jaringan yang dijangkau unit kerja.
2. Pasang: `npm install` lalu `npm start` (detail di `PANDUAN-HOSTING-INTERNAL.md`).
3. Set environment variable: `MODEL_JSON` (dari pemilik, via nodin), `TOLAK_DUMMY=1`,
   dan pilihan penyimpanan log.
4. Reverse proxy + HTTPS + kontrol akses sesuai standar bank.
5. Verifikasi: `GET /api/config` harus menunjukkan `status_model: asli`, lalu uji satu
   perhitungan dan cocokkan dengan skenario uji dari pemilik model.

---

## 9. Batasan dan catatan

- Aplikasi ini dirancang sebagai alat darurat. Mohon disesuaikan dengan standar
  keamanan, logging, dan operasional bank sebelum dipakai luas.
- Pertanyaan teknis dan penyerahan model asli ditujukan ke pemilik aplikasi melalui
  jalur resmi.
