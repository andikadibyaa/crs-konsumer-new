# CLAUDE.md – konteks proyek CRS Darurat Produk Konsumer

File ini dibaca otomatis oleh Claude Code. Perbarui setiap kali ada keputusan baru.

## Tentang proyek
- Aplikasi web **darurat** untuk RM BRI menginput prakarsa kredit dan menghitung **Credit Risk Scoring (CRS)** saat BRISPOT tidak tersedia. Dipakai beberapa hari saja.
- Produk: `PURNA` (BRI Multiguna Purna), `PRAPURNA` (BRI Multiguna Pra Purna), `KARYA` (BRI Multiguna Karya), `KPP` (Kredit Pemilikan Properti). Setiap produk punya model sendiri.
- Output: PDF yang meniru format "Credit Risk Scoring Produk Mikro" (Kupedes) milik bank. Semua input dan hasil harus tersimpan dan bisa diakses pemilik (log di Excel SharePoint).
- Pengguna: RM di seluruh Indonesia, dari laptop maupun HP. Harus online.
- Bahasa UI, pesan error, dan dokumentasi: **Bahasa Indonesia**.

## Stack & deployment
- Vercel: `public/index.html` (UI statis, vanilla JS) + Serverless Functions `api/*.js` (Node, ESM). Tidak memakai framework.
- Repo GitHub **private** `crs-konsumer-new`. Push ke `main` = Production (dipakai RM). Kerjakan di branch `dev` (Preview URL), lalu merge lewat PR.
- Lokal: `npm install` → `npm run dev` (http://localhost:3000, server di `scripts/dev-server.js`) → `npm test`.
- Dependensi hanya `pdf-lib`. Jangan menambah dependensi tanpa alasan kuat.

## Struktur
- Desain UI: profesional minimalis dengan aksen dinamis, mengikuti `template bri.pptx` (referensi, tidak di-commit): biru `#0657C3`, langit `#71C5E9`, toska `#19D3C5`; font Inter self-host (`public/fonts`). Logo/foto dari template belum dipakai.
- UI: saran unit/cabang/wilayah hanya muncul setelah diketik; isian angka tidak bisa diketik di atas batas maksimal (termasuk tenor KPP). `scorecard*` = model asli, RAHASIA, di-ignore git.
- `public/uker.json` – peta unit kerja/cabang/wilayah (publik), dibuat `npm run buat-uker` dari `map uker.csv` (tidak di-commit). Sumber memuat data lama+baru; unit dengan beberapa induk dipilih RM.
- `model/input.json` – definisi form (TIDAK rahasia): isian, tipe, label, satuan, daftar pilihan dropdown (master), batas wajar, turunan, produk pemakai.
- Model scoring (RAHASIA) – env `MODEL_JSON` di Vercel; kalau tidak ada, `model/parameter.json` (**DUMMY**, dibuat oleh `npm run buat-template`). Variabel punya `sumber` (id isian/turunan) dan tipe `pilihan` (bin `{pilihan:[...], skor}`, boleh gabung) atau `angka` (bin `min ≤ nilai < max`, `null` = tanpa batas). Ada `skor_dasar` dan tabel `grade`.
- `model/parameter.template.json` – kerangka model rahasia (semua nilai `null`). Dibuat ulang oleh `npm run buat-template` setiap daftar pilihan berubah.
- `lib/model.js` – `muatModel()`, `publicConfig()` (TANPA skor), `prosesIsian()` (validasi + turunan), `hitungSkor()`, `cekParameter()`.
- `npm run buat-single` (`scripts/buat-single.js`) – membuat satu file HTML mandiri dari `public/index.html`: font, `angsuran.js`, `uker.json` ditanam; hitung skor TETAP memanggil API (`API_BASE`, default production). TIDAK memuat model rahasia, aman diberikan ke pihak lain. Output ke scratchpad, tidak di-commit.
- CORS: `cors()` di `lib/http.js` dipakai `api/config.js` & `api/score.js` supaya file single bisa memanggil API dari luar origin Vercel. Env `ALLOW_ORIGIN` (daftar origin dipisah koma) membatasi; kosong = `*` (semua). Batasi ke origin NDS kalau sudah diketahui.
- `scripts/cek-model.js` – `npm run cek-model -- "<file di luar repo>"`: cek model asli, simulasi, tulis `.min.txt` untuk `MODEL_JSON`.
- **Kamu tidak boleh menebak, mengisi, atau meminta** skor bin, batas bin, pengelompokan pilihan, skor_dasar, atau cut-off grade. Pemilik mengisinya sendiri di luar repo.
- `lib/storage.js` – `STORAGE=memory|supabase`, plus mirror opsional ke Power Automate.
- `lib/pdf.js` – PDF dibuat di server dengan pdf-lib (font Helvetica, A4).
- `api/config.js` (GET), `api/score.js` (POST: validasi → skor → simpan → PDF base64).
- `supabase/schema.sql` – tabel `crs_log`, fungsi `crs_insert` (counter atomik), view `crs_log_excel`.
- `template/Parameter_Model_CRS.xlsx` – template pengisian parameter oleh pemilik model.

## Aturan bisnis (sudah disepakati, jangan diubah tanpa konfirmasi)
- Nama tampilan produk memakai "BRI Multiguna" (diganti pemilik 9 Des 2026), diambil dari `input.json`, bukan dari model. Form hanya punya bagian Debitur dan Kredit untuk isian produk (tidak ada "Parameter Produk").
- `Total Score = skor_dasar + Σ skor bin`, dibulatkan **4 desimal**, tampil format Indonesia (`59,4180`). Skor tinggi = risiko rendah.
- Grade: `min ≤ total < max`. Field: `grade`, `deskripsi`, `putusan`, `lanjut` (true = hijau, false = merah di PDF).
- **Perhitungan ke-n** = jumlah perhitungan untuk kunci **NIK + kode produk** (RM siapa pun; diubah pemilik 9 Des 2026). Putusan ditulis **Diterima** / **Ditolak**. Semua percobaan disimpan, tidak ada yang ditimpa.
- ID perhitungan: `CRS-<PRODUK>-<YYYYMMDD WIB>-<HHMMSS WIB>-<4 hex acak>`, dicetak di PDF, tanpa NIK (disetujui pemilik 9 Des 2026).
- Validasi: semua wajib; NIK 16 digit; PN 4–12 digit; HP `08` + 10–13 digit; batas `min`/`max` di `input.json`; tanggal tidak di masa depan; mulai bekerja setelah lahir; angsuran > 0.
- Turunan (`usia`, `rasio_rpc`, `sisa_masa_produktif`, `lama_bekerja`) dihitung di SERVER dengan tanggal acuan WIB; browser hanya pratinjau.
- Batas tenor KPP (`batas_tenor` di `input.json`): min(tenor maks, usia pensiun - usia). FI 25 th/65; NFI Professional 20 th/70; NFI Wiraswasta 20 th/65. Kategori Penghasilan otomatis: NFI = Professional & Wiraswasta, selain itu FI.
- `pendapatan_bersih` ("Gaji Bersih") = pendapatan_kotor ("Gaji") - angsuran_eksisting (otomatis, dipakai scoring). Satu isian angsuran (`angsuran_usulan`). Daftar variabel skor per produk: `VARIABEL` di `scripts/buat-template.js` (mengikuti scorecard pemilik).
- DIR hanya KPP Fixed Income: pendapatan bersih <15 jt 50%, 15-25 jt 55%, >25 jt 60%. Modul "Penilaian Pendapatan Debitur & Maksimal Plafond" (`public/angsuran.js`, dipakai server & browser): maks angsuran = pendapatan bersih x DIR - angsuran eksisting (pemilik memilih Gaji Bersih, 9 Des 2026, walau eksisting jadi terpotong dua kali); anuitas masa fixed & float; maks plafond dibulatkan ke bawah kelipatan 1 jt; angsuran penentu di atas maks = "Melebihi Kapasitas" (ditolak). angsuran_usulan tetap diketik RM (catatan "Diinput berdasarkan hasil Analisa Plafond sesuai RPC") dan TANPA batas atas (tanpa cap, diputuskan pemilik 9 Des 2026). Non Fixed Income tidak dibatasi dan modul tidak ditampilkan.
- KPP memakai jangka waktu masa fixed (< tenor), suku bunga fixed dan floating; BRI Multiguna memakai satu suku bunga.
- Masukan 9 Des 2026: bagian form terkunci berurutan sampai bagian sebelumnya lengkap; rasio RPC terhadap angsuran tidak ditampilkan (tetap dihitung untuk skor); "Repayment Capacity (RPC)" tampil sebagai persen `rpc_persen` = angsuran_usulan / pendapatan_bersih di Data Kredit semua produk (batas rupiah KPP FI tetap berlaku); label `usia_mpp` = "Usia Pensiun"; KPP: RM mengisi nominal `uang_muka`, persentasenya = uang muka / harga properti (turunan).
- BRI Multiguna (PURNA, PRAPURNA, KARYA): plafond maks Rp 1 miliar, tenor maks 180 bulan (`max_produk` di `input.json`).
- `detail` log = `{ tanggal_acuan, input, turunan, skor_dasar, skor: [{kode,label,nilai,bin,skor}] }`. Kolom tingkat atas tetap 22.
- `MODEL_JSON` rusak → `/api/score` menolak (tanpa fallback dummy). Production (`VERCEL_ENV=production`) menolak model dummy / `versi_model` diawali `DUMMY`.
- PDF berisi Data Pemrakarsa, Data Debitur (termasuk produk), Data Kredit (plafond, jangka waktu, suku bunga, angsuran), Hasil (Total Score, Risk Grade, Deskripsi, Putusan, Perhitungan ke-n), pernyataan RM, dan footer versi model + ID.

## Aturan keamanan (wajib)
- **Skor bin, skor dasar, dan cut-off TIDAK BOLEH dikirim ke browser.** `npm test` mengecek hal ini.
- Skor per variabel tidak dicetak di PDF (hanya disimpan di log).
- Rahasia hanya di environment variable Vercel, **tidak pernah** di kode, repo, atau file ini: `KODE_AKSES`, `SUPABASE_SERVICE_ROLE_KEY`, `POWER_AUTOMATE_URL`, `POWER_AUTOMATE_SECRET`.
- Data mencakup NIK dan data pribadi debitur (UU PDP). Jangan menambah logging data pribadi ke console atau layanan baru.

## Integrasi Power Automate → Excel SharePoint
- `lib/storage.js` POST JSON datar ke `POWER_AUTOMATE_URL` dengan header `x-crs-secret: <POWER_AUTOMATE_SECRET>`.
- Flow "CRS Konsumer Log": trigger HTTP (Premium, trial) → Condition `@equals(triggerOutputs()?['headers']?['x-crs-secret'], <rahasia>)` → Excel Online (Business) "Add a row into a table" ke `Log_CRS_Konsumer.xlsx`, tabel `LogCRS`, di site SharePoint "Modelling Team".
- Kolom tabel `LogCRS` (22, urutannya penting): `id_perhitungan, created_at, kode_produk, nama_rm, pn_rm, hp_rm, unit_kerja, kantor_cabang, kantor_wilayah, nama_debitur, nik, cif, hp_debitur, kode_uker, plafond, perhitungan_ke, total_score, risk_grade, deskripsi_risiko, hasil_putusan, versi_model, detail`.
- **Kalau menambah atau mengubah field log**, perubahan harus dilakukan di 3 tempat sekaligus: kode, tabel Excel, dan pemetaan kolom di flow. Ingatkan pemilik.
- Perhitungan ke-n dihitung flow dari isi Excel (List rows by `nik` → Filter array by `kode_produk` → Response `{"perhitungan_ke": n}` → baru Add a row). Aplikasi memakai balasan itu (timeout 8 dtk); tanpa balasan, memakai hitungan memori. Excel terlambat "melihat" baris baru (beberapa detik sampai menit), jadi aplikasi mengirim `perhitungan_ke` = angka terakhir server ini + 1 sebagai batas bawah, dan flow memakai `max(add(length(body('Filter_array')),1), triggerBody()?['perhitungan_ke'])` di Response dan Add a row. Hanya berlaku selama instance server yang sama masih hidup. Trigger flow tidak boleh memakai Concurrency control (tidak cocok dengan Response).
- Code view flow di designer baru bersifat read-only. Perubahan flow dilakukan pemilik secara manual.

## Status saat ini (8 Des 2026)
- ✅ Production di Vercel jalan; PDF berhasil diunduh.
- Pemilik memutuskan `KODE_AKSES` dihapus (8 Des 2026) setelah diberi tahu risikonya; dilakukan pemilik di Vercel.
- ✅ Flow tersimpan dan berjalan (run Succeeded), pemetaan 22 kolom sudah benar.
- ⚠️ Excel belum terisi: Condition masih False. Dugaan: `POWER_AUTOMATE_SECRET` di Vercel tidak persis sama dengan nilai di Condition, atau belum Redeploy.
- ⚠️ `STORAGE=memory`, sehingga counter ke-n dan nomor urut ID bisa ter-reset. Untuk counter yang akurat perlu Supabase (belum dipasang).
- 🔧 v0.2 di branch `dev` (belum di-merge): form A–E, `input.json` + `MODEL_JSON`, turunan di server, `cek-model`.
- ✅ Daftar pilihan 9 dropdown di `input.json` sudah diisi pemilik (dummy `DUMMY-v0.3`). Pengelompokan pilihan ke bin RAHASIA: hanya di model asli, jangan ditulis di repo.
- ⚠️ Batas wajar isian di `input.json` masih usulan; menunggu konfirmasi pemilik.
- ⚠️ Menunggu pemilik (9 Des): batas skor→rating KPP, Pra Purna, Karya (diisi di bagian akhir `scorecard.md`). Pemilik menjalankan `MULAI-PANTAU.bat` di folder rahasia (di luar repo); tiap `scorecard.md` disimpan, bagian grade dibaca otomatis, dicek dengan `cek-model`, lalu `parameter.asli.min.txt` ditulis ulang. Perubahan SKOR (bagian di atas "ISI DI SINI") tidak otomatis: `buat_model.py` dan sidik di `pantau.py` harus diperbarui. "BRIGUNA UMUM" = PRAPURNA.
- ⚠️ Model asli belum dipasang (`MODEL_JSON` kosong). **Jangan merge `dev` ke `main` sebelum `MODEL_JSON` terpasang di Production**, karena Production akan menolak model dummy.
- ⚠️ Vercel Hobby hanya untuk pemakaian non-komersial; IT/Kepatuhan belum dimintai persetujuan.

## Cara kerja yang diharapkan
- Sebelum mengubah apa pun: baca file terkait, jalankan `npm test`.
- Setelah mengubah: jalankan `npm test`, coba di `npm run dev`, dan cek PDF yang dihasilkan.
- Setiap perubahan parameter model: naikkan `versi_model`. Setiap rilis: isi Changelog di README.
- Commit kecil dan jelas, di branch `dev`. Setelah tiap perubahan selesai dan `npm test` lolos, **langsung push ke `dev`** tanpa bertanya (disetujui pemilik, 8 Des 2026) agar bisa dicek di alamat uji. Jangan push atau merge ke `main` tanpa diminta.
