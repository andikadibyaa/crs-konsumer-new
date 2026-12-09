import { hitungSkor, muatModel, getProduk, modelDummy, tanggalAcuanWIB } from '../lib/model.js';
import { simpanLog } from '../lib/storage.js';
import { buatPdf, fmtSkor } from '../lib/pdf.js';
import { readJson, send, cors } from '../lib/http.js';

const s = (v) => String(v ?? '').trim();
const PESAN_MODEL = 'Konfigurasi model bermasalah, hubungi pengelola.';

function validasi(pm, db) {
  const e = [];
  const wajib = (v, label) => { if (!s(v)) e.push(`${label} wajib diisi.`); };
  wajib(pm.nama_rm, 'Nama RM');
  if (!/^\d{4,12}$/.test(s(pm.pn_rm))) e.push('PN RM harus 4–12 digit angka.');
  if (!/^08\d{8,11}$/.test(s(pm.hp_rm))) e.push('Nomor HP RM harus diawali 08 dan 10–13 digit.');
  wajib(pm.unit_kerja, 'Nama Unit Kerja');
  wajib(pm.kantor_cabang, 'Kantor Cabang');
  wajib(pm.kantor_wilayah, 'Kantor Wilayah');
  wajib(db.nama_debitur, 'Nama Debitur');
  if (!/^\d{16}$/.test(s(db.nik))) e.push('NIK Debitur harus 16 digit angka.');
  wajib(db.cif, 'CIF');
  if (!/^08\d{8,11}$/.test(s(db.hp_debitur))) e.push('Nomor HP Debitur harus diawali 08 dan 10–13 digit.');
  for (const [k, v] of Object.entries({ ...pm, ...db })) if (s(v).length > 120) e.push(`Isian ${k} terlalu panjang.`);
  return e;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { ok: false, errors: ['Method not allowed'] });
  let body;
  try { body = await readJson(req); } catch { return send(res, 400, { ok: false, errors: ['Format data tidak valid.'] }); }

  if (process.env.KODE_AKSES && s(body.kode_akses) !== process.env.KODE_AKSES) {
    return send(res, 401, { ok: false, errors: ['Kode akses salah.'] });
  }

  // Pengaman model: MODEL_JSON rusak → tolak (tidak fallback ke dummy). Rincian hanya ke log server.
  const dimuat = muatModel();
  if (!dimuat.ok) {
    console.error(`[CRS] Model (${dimuat.sumber}) tidak lolos pengecekan:\n - ` + dimuat.errors.join('\n - '));
    return send(res, 503, { ok: false, errors: [PESAN_MODEL] });
  }
  const kodeProduk = s(body.kode_produk);
  const produk = getProduk(kodeProduk, dimuat.model);
  // Tolak model dummy di production: Vercel (VERCEL_ENV) atau hosting internal (TOLAK_DUMMY=1).
  const tolakDummy = process.env.VERCEL_ENV === 'production' || process.env.TOLAK_DUMMY === '1';
  if (tolakDummy && modelDummy(dimuat, produk)) {
    console.error(`[CRS] Production menolak model dummy (sumber=${dimuat.sumber}, produk=${kodeProduk}). Pasang MODEL_JSON.`);
    return send(res, 503, { ok: false, errors: [PESAN_MODEL] });
  }

  const pm = body.pemrakarsa || {};
  const db = body.debitur || {};
  const errors = validasi(pm, db);
  const skor = hitungSkor(kodeProduk, body.isian || {}, { tanggalAcuan: tanggalAcuanWIB(), model: dimuat.model });
  if (!skor.ok) errors.push(...skor.errors);
  if (errors.length) return send(res, 422, { ok: false, errors });

  const { hasil } = skor;
  const pemrakarsa = Object.fromEntries(['nama_rm', 'pn_rm', 'hp_rm', 'unit_kerja', 'kantor_cabang', 'kantor_wilayah'].map((k) => [k, s(pm[k])]));
  const debitur = Object.fromEntries(['nama_debitur', 'nik', 'cif', 'hp_debitur'].map((k) => [k, s(db[k])]));
  // Kolom log kode_uker diisi dari kode di depan nama unit kerja pemrakarsa (kosong kalau diketik manual).
  const kodeUnit = /^(\d{3,5})(?!\d)/.exec(pemrakarsa.unit_kerja);
  debitur.kode_uker = kodeUnit ? kodeUnit[1].padStart(5, '0') : '';

  let saved;
  try {
    saved = await simpanLog({
      kode_produk: hasil.kode_produk, ...pemrakarsa, ...debitur,
      plafond: hasil.input.plafond,
      total_score: hasil.total_score, risk_grade: hasil.risk_grade, deskripsi_risiko: hasil.deskripsi_risiko,
      hasil_putusan: hasil.hasil_putusan, versi_model: hasil.versi_model,
      detail: { tanggal_acuan: hasil.tanggal_acuan, input: hasil.input, turunan: hasil.turunan, skor_dasar: produk.skor_dasar, skor: hasil.skor },
    });
  } catch (e) {
    console.error('[CRS] Gagal menyimpan log:', e?.message);
    return send(res, 503, { ok: false, errors: ['Gagal menyimpan data. Coba lagi beberapa saat.'] });
  }

  const waktu = new Date();
  const pdf = await buatPdf({ pemrakarsa, debitur, kredit: hasil.input, hasil, saved, waktu });

  // Skor per variabel sengaja TIDAK dikirim ke browser.
  send(res, 200, {
    ok: true,
    id_perhitungan: saved.id_perhitungan,
    perhitungan_ke: saved.perhitungan_ke,
    hasil: {
      produk: hasil.nama_produk,
      total_score: fmtSkor(hasil.total_score),
      risk_grade: hasil.risk_grade,
      deskripsi_risiko: hasil.deskripsi_risiko,
      hasil_putusan: hasil.hasil_putusan,
      lanjut: hasil.lanjut,
    },
    nama_file: `${saved.id_perhitungan}.pdf`,
    pdf_base64: pdf.toString('base64'),
  });
}
