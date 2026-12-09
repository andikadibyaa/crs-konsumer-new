# Panduan Pemasangan di Server Internal

Dokumen untuk tim IT yang akan menjalankan aplikasi **CRS Konsumer** di server bank
(bukan di Vercel). Aplikasi menghitung Credit Risk Scoring produk konsumer dan
menghasilkan PDF. Semua perhitungan terjadi di server; browser hanya mengirim isian
dan menerima hasil.

## 1. Kebutuhan

- **Node.js 18 atau lebih baru** (disarankan LTS). Cek: `node -v`.
- Satu dependensi aplikasi: `pdf-lib` (terpasang otomatis lewat `npm install`).
- Tidak wajib ada database. Penyimpanan log bisa in-memory, Supabase, atau Power Automate (lihat bagian 5).
- Akses keluar (opsional): hanya jika memakai Supabase atau Power Automate untuk log.

## 2. Pasang

```bash
npm install
```

## 3. Konfigurasi (environment variable)

Salin `.env.example`, sesuaikan nilainya, dan muat sebagai environment variable
server (file `.env`, systemd `Environment=`, atau variabel container). Yang penting:

| Variabel | Keterangan |
|---|---|
| `PORT` | Port aplikasi. Default `3000`. |
| `MODEL_JSON` | **Model scoring ASLI (RAHASIA).** JSON model dalam satu baris. Diserahkan terpisah oleh pemilik model lewat jalur resmi (nodin). Jangan menaruhnya di repositori/kode. |
| `TOLAK_DUMMY` | Set `1` di produksi. Server akan **menolak** menghitung jika model yang terpasang masih dummy. Wajib agar RM tidak memakai model contoh. |
| `ALLOW_ORIGIN` | Kosongkan jika aplikasi diakses langsung lewat alamatnya. Isi dengan origin halaman lain (mis. NDS) jika halaman itu memanggil API lewat browser. Daftar dipisah koma. Kosong = semua origin. |
| `KODE_AKSES` | Opsional. Jika diisi, RM harus memasukkan kode ini sebelum menghitung. |
| `STORAGE` | `memory` atau `supabase` (lihat bagian 5). |

> **Catatan model:** tanpa `MODEL_JSON`, aplikasi memakai `model/parameter.json` yang
> **DUMMY** (hanya untuk uji coba). Dengan `TOLAK_DUMMY=1`, perhitungan ditolak sampai
> `MODEL_JSON` asli terpasang.

## 4. Jalankan

```bash
npm start
```

Server mendengarkan di `PORT`. Untuk produksi, disarankan dijalankan di belakang
reverse proxy internal (mis. Nginx/IIS) dengan HTTPS, dan dijaga oleh process manager
(systemd, pm2, atau sejenisnya) agar otomatis hidup kembali.

Contoh proxy Nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
}
```

## 5. Penyimpanan log

Setiap perhitungan menghasilkan satu baris log (22 kolom, termasuk NIK dan data
pribadi debitur). Pilihan:

- **`STORAGE=memory`** — paling sederhana, tanpa setup. Namun log dan counter
  "perhitungan ke-n" hanya bertahan selama proses hidup (hilang saat restart).
  Cocok untuk uji coba, tidak untuk arsip permanen.
- **`STORAGE=supabase`** — simpan ke PostgreSQL. Skema ada di `supabase/schema.sql`
  (tabel `crs_log`, fungsi `crs_insert` untuk counter atomik). Isi `SUPABASE_URL` dan
  `SUPABASE_SERVICE_ROLE_KEY`. Bisa diarahkan ke instans PostgreSQL internal yang
  kompatibel.
- **Power Automate (opsional, bisa digabung)** — jika `POWER_AUTOMATE_URL` diisi,
  setiap hasil juga dikirim ke endpoint tersebut (untuk Excel SharePoint). Header
  `x-crs-secret` memakai `POWER_AUTOMATE_SECRET`.

Untuk arsip yang andal di internal bank, disarankan database (`supabase`/PostgreSQL)
atau penyimpanan log internal pilihan IT.

## 6. Verifikasi setelah pasang

1. Buka `http://<server>:<port>/` — formulir tampil, dropdown produk terisi (4 produk).
2. Cek `http://<server>:<port>/api/config` — field `status_model` harus bernilai
   **`asli`** (bukan `dummy`/`rusak`). Jika `dummy`, `MODEL_JSON` belum terpasang.
3. Lakukan satu perhitungan contoh dan pastikan PDF terunduh. Cocokkan hasilnya dengan
   skenario uji yang diberikan pemilik model.

## 7. Keamanan (wajib diperhatikan)

- **Model scoring (`MODEL_JSON`) rahasia.** Hanya di environment variable server, tidak
  pernah di kode, repositori, atau log.
- Skor per variabel, skor dasar, dan cut-off **tidak** dikirim ke browser dan **tidak**
  dicetak di PDF (hanya tersimpan di log).
- Data mencakup **NIK dan data pribadi debitur (UU PDP)**. Terapkan kontrol akses,
  enkripsi penyimpanan/transport, dan retensi sesuai kebijakan bank.
- Batasi akses aplikasi ke pengguna yang berhak (autentikasi internal bank atau
  minimal `KODE_AKSES`).

## 8. Memperbarui model

Saat model diperbarui, pemilik menyerahkan `MODEL_JSON` baru (berisi `versi_model`
yang lebih tinggi). Ganti nilai environment variable lalu **restart** aplikasi. Tidak
perlu mengubah kode.

## 9. Struktur ringkas

- `public/` — antarmuka (HTML/JS/CSS, font, data unit kerja).
- `api/config.js`, `api/score.js` — endpoint konfigurasi dan perhitungan.
- `lib/` — logika model, scoring, PDF, penyimpanan, server.
- `model/input.json` — definisi form (tidak rahasia).
- `scripts/server.js` — entry `npm start`.

Pertanyaan teknis dapat diteruskan ke pemilik aplikasi.
