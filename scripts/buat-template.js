// Membuat ulang dari model/input.json:
//   model/parameter.template.json – kerangka model RAHASIA (semua skor/min/max/skor_dasar/cut-off = null)
//   model/parameter.json          – model DUMMY dengan skor karangan, supaya development tetap jalan
// Jalankan setiap kali daftar pilihan dropdown di input.json berubah:  npm run buat-template
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INPUT, cekParameter, cariGrade } from '../lib/model.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Daftar variabel scoring per produk (urutan = urutan di log `detail`). Struktur ini TIDAK rahasia.
const VARIABEL = {
  KPP: ['pendidikan_terakhir', 'status_perkawinan', 'jenis_pekerjaan', 'pendapatan_bersih', 'tujuan_obyek',
    'harga_properti', 'plafond', 'angsuran_usulan', 'rekening_simpanan_bri', 'usia', 'persentase_uang_muka',
    'jumlah_anak_tanggungan'],
  PURNA: ['status_perkawinan', 'plafond', 'pendapatan_bersih', 'angsuran_usulan', 'kepemilikan_tempat_tinggal',
    'sumber_utama', 'jumlah_anak_tanggungan', 'usia', 'pendidikan_terakhir'],
  PRAPURNA: ['pendapatan_bersih', 'angsuran_usulan', 'angsuran_sesuai_plafond', 'usia', 'usia_mpp',
    'status_perkawinan', 'tenor_bulan', 'kepemilikan_tempat_tinggal', 'penguasaan_cash_flow', 'pendidikan_terakhir'],
  KARYA: ['rasio_rpc', 'sisa_masa_produktif', 'payroll_bri', 'plafond', 'penguasaan_cash_flow', 'lama_bekerja',
    'status_perkawinan', 'pendidikan_terakhir', 'usia', 'kepemilikan_tempat_tinggal', 'lama_menetap'],
};
const LABEL_KHUSUS = { PRAPURNA: { pendapatan_bersih: 'Gaji Bersih', tenor_bulan: 'Jangka Waktu' } };

// Batas bin KARANGAN untuk model dummy saja (bukan batas model asli).
const POTONG_DUMMY = {
  pendapatan_bersih: [3e6, 6e6, 10e6], plafond: [50e6, 150e6, 300e6], angsuran_usulan: [1e6, 3e6, 5e6],
  harga_properti: [300e6, 750e6, 1500e6], angsuran_sesuai_plafond: [1e6, 3e6, 5e6], usia: [30, 45, 56],
  persentase_uang_muka: [10, 20, 30], jumlah_anak_tanggungan: [1, 3], usia_mpp: [55, 58], tenor_bulan: [36, 84, 120],
  rasio_rpc: [1.5, 2, 3], sisa_masa_produktif: [5, 10, 20], lama_bekerja: [2, 5, 10], lama_menetap: [2, 5, 10],
};

const isian = new Map(INPUT.isian.map((i) => [i.id, i]));
const turunan = new Map(INPUT.turunan.map((t) => [t.id, t]));
const labelVar = (kode, sumber) => LABEL_KHUSUS[kode]?.[sumber] || (isian.get(sumber) || turunan.get(sumber)).label;
const tipeVar = (sumber) => (isian.get(sumber)?.tipe === 'pilihan' ? 'pilihan' : 'angka');

// Pseudo-random deterministik untuk skor karangan
let seed = 12345;
const acak = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const skorDummy = () => Math.round((1 + acak() * 11) * 100) / 100;

function buat(dummy) {
  return {
    _catatan: dummy
      ? 'MODEL DUMMY untuk development – skor dan batas bin KARANGAN. Dibuat otomatis oleh `npm run buat-template`; jangan diedit manual.'
      : 'TEMPLATE MODEL RAHASIA. Salin ke folder DI LUAR repo (mis. parameter.asli.json), isi semua null/ISI_..., lalu cek dengan `npm run cek-model -- "<path>"`. Bin angka: min <= nilai < max, urut naik, bin pertama min=null, bin terakhir max=null; tambah/kurangi bin sesuai model. Bin pilihan: boleh menggabungkan beberapa pilihan, setiap pilihan master tepat satu kali. URUTAN PILIHAN TIDAK MENUNJUKKAN TINGGI-RENDAHNYA SKOR: isi skor berdasarkan nama pilihan. label bin opsional. Grade: urut naik dari skor terendah, min <= total < max.',
    produk: INPUT.produk.map((pr) => {
      const p = {
        kode: pr.kode,
        nama: pr.nama,
        versi_model: dummy ? 'DUMMY-v0.3' : 'ISI_VERSI_MODEL',
        tanggal_berlaku: dummy ? '2026-12-08' : 'ISI_YYYY-MM-DD',
        aktif: true,
        skor_dasar: dummy ? 20 : null,
        variabel: VARIABEL[pr.kode].map((sumber) => {
          const tipe = tipeVar(sumber);
          const v = { kode: sumber.toUpperCase(), label: labelVar(pr.kode, sumber), sumber, tipe };
          if (tipe === 'pilihan') {
            v.bins = isian.get(sumber).pilihan.map((x) => ({ pilihan: [x], skor: dummy ? skorDummy() : null }));
          } else if (dummy) {
            const c = POTONG_DUMMY[sumber];
            v.bins = [null, ...c].map((min, i) => ({ label: '', min, max: c[i] ?? null, skor: skorDummy() }));
          } else {
            v.bins = [1, 2, 3].map(() => ({ label: '', min: null, max: null, skor: null }));
          }
          return v;
        }),
        grade: [],
      };
      if (dummy) {
        // 5 grade dengan rentang rata antara total terendah dan tertinggi yang mungkin
        const lo = p.skor_dasar + p.variabel.reduce((s, v) => s + Math.min(...v.bins.map((b) => b.skor)), 0);
        const hi = p.skor_dasar + p.variabel.reduce((s, v) => s + Math.max(...v.bins.map((b) => b.skor)), 0);
        const step = (hi - lo) / 5;
        const potong = [1, 2, 3, 4].map((k) => Math.round(lo + step * k));
        const desk = ['Risiko sangat tinggi', 'Risiko tinggi', 'Risiko marginal', 'Risiko sedang', 'Risiko rendah'];
        p.grade = [null, ...potong].map((min, i) => ({
          min, max: potong[i] ?? null, grade: String(8 - i), deskripsi: desk[i],
          putusan: i < 2 ? 'Tidak Dapat Diproses' : 'Dapat Diproses Lebih Lanjut', lanjut: i >= 2,
        }));
      } else {
        p.grade = [1, 2, 3, 4, 5].map(() => ({ min: null, max: null, grade: 'ISI_GRADE', deskripsi: 'ISI_DESKRIPSI', putusan: 'ISI_PUTUSAN', lanjut: null }));
      }
      return p;
    }),
  };
}

const dummy = buat(true);
const masalah = cekParameter(dummy);
if (masalah.length) { console.error('Model dummy tidak lolos cek:\n - ' + masalah.join('\n - ')); process.exit(1); }
for (const p of dummy.produk) if (!cariGrade(p, p.skor_dasar)) throw new Error('grade dummy rusak');

writeFileSync(path.join(root, 'model', 'parameter.json'), JSON.stringify(dummy, null, 2) + '\n');
writeFileSync(path.join(root, 'model', 'parameter.template.json'), JSON.stringify(buat(false), null, 2) + '\n');
console.log('✓ model/parameter.json (dummy) dan model/parameter.template.json dibuat ulang dari input.json');
