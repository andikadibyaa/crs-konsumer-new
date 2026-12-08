// Memuat parameter model, menyiapkan konfigurasi publik (tanpa skor), dan menghitung skor.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const MODEL = require('../model/parameter.json');

const r4 = (x) => Math.round((x + Number.EPSILON) * 10000) / 10000;

export function getProduk(kode) {
  return MODEL.produk.find((p) => p.kode === kode && p.aktif);
}

/** Konfigurasi yang aman dikirim ke browser: label & pilihan saja, TANPA skor/cut-off. */
export function publicConfig() {
  return {
    produk: MODEL.produk.filter((p) => p.aktif).map((p) => ({
      kode: p.kode,
      nama: p.nama,
      variabel: p.variabel.map((v) => ({
        kode: v.kode,
        label: v.label,
        keterangan: v.keterangan || '',
        tipe: v.tipe,
        format: v.format || '',
        pilihan: v.tipe === 'pilihan' ? v.bins.map((b) => b.label) : undefined,
      })),
    })),
  };
}

function cariBinAngka(v, nilai) {
  return v.bins.find((b) => (b.min === null || nilai >= b.min) && (b.max === null || nilai < b.max));
}

/**
 * @param {string} kodeProduk
 * @param {Record<string, string|number>} input  nilai per kode variabel
 * @returns {{ok:true, hasil:object} | {ok:false, errors:string[]}}
 */
export function hitungSkor(kodeProduk, input) {
  const p = getProduk(kodeProduk);
  if (!p) return { ok: false, errors: ['Produk tidak dikenal atau tidak aktif.'] };

  const errors = [];
  const detail = [];
  let total = Number(p.skor_dasar || 0);

  for (const v of p.variabel) {
    const raw = input?.[v.kode];
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      errors.push(`${v.label} wajib diisi.`);
      continue;
    }
    let bin;
    if (v.tipe === 'pilihan') {
      bin = v.bins.find((b) => b.label === String(raw));
      if (!bin) { errors.push(`${v.label}: pilihan tidak valid.`); continue; }
    } else {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) { errors.push(`${v.label} harus berupa angka >= 0.`); continue; }
      bin = cariBinAngka(v, n);
      if (!bin) { errors.push(`${v.label}: nilai ${n} tidak masuk bin mana pun.`); continue; }
    }
    total += Number(bin.skor);
    detail.push({ kode: v.kode, label: v.label, input: raw, bin: bin.label, skor: Number(bin.skor) });
  }
  if (errors.length) return { ok: false, errors };

  total = r4(total);
  const g = p.grade.find((x) => (x.min === null || total >= x.min) && (x.max === null || total < x.max));
  if (!g) return { ok: false, errors: [`Total score ${total} tidak masuk rentang grade mana pun. Periksa tabel grade.`] };

  return {
    ok: true,
    hasil: {
      kode_produk: p.kode,
      nama_produk: p.nama,
      versi_model: p.versi_model,
      total_score: total,
      risk_grade: g.grade,
      deskripsi_risiko: g.deskripsi,
      hasil_putusan: g.putusan,
      lanjut: !!g.lanjut,
      detail,
    },
  };
}

/** Pemeriksaan konsistensi parameter (dipakai oleh `npm test`). */
export function cekParameter() {
  const masalah = [];
  for (const p of MODEL.produk) {
    const kodeVar = new Set();
    for (const v of p.variabel) {
      if (kodeVar.has(v.kode)) masalah.push(`${p.kode}: kode variabel ganda ${v.kode}`);
      kodeVar.add(v.kode);
      if (!v.bins?.length) masalah.push(`${p.kode}.${v.kode}: tidak ada bin`);
      if (v.tipe === 'angka') {
        const b = [...v.bins].sort((a, c) => (a.min ?? -Infinity) - (c.min ?? -Infinity));
        if (b[0].min !== null) masalah.push(`${p.kode}.${v.kode}: bin pertama harus min=null`);
        if (b.at(-1).max !== null) masalah.push(`${p.kode}.${v.kode}: bin terakhir harus max=null`);
        for (let i = 1; i < b.length; i++) if (b[i].min !== b[i - 1].max) masalah.push(`${p.kode}.${v.kode}: celah/tumpang tindih di ${b[i - 1].max} vs ${b[i].min}`);
      }
    }
    const g = [...p.grade].sort((a, c) => (a.min ?? -Infinity) - (c.min ?? -Infinity));
    if (g[0].min !== null) masalah.push(`${p.kode}: grade terbawah harus min=null`);
    if (g.at(-1).max !== null) masalah.push(`${p.kode}: grade teratas harus max=null`);
    for (let i = 1; i < g.length; i++) if (g[i].min !== g[i - 1].max) masalah.push(`${p.kode}: celah/tumpang tindih grade di ${g[i - 1].max} vs ${g[i].min}`);
  }
  return masalah;
}
