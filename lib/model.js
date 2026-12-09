// Definisi form (model/input.json, tidak rahasia) + model scoring (RAHASIA).
// Sumber model: env MODEL_JSON kalau ada; kalau tidak, model/parameter.json (DUMMY).
// Skor, bin, skor_dasar, dan cut-off grade TIDAK PERNAH dikirim ke browser.
import { createRequire } from 'node:module';
import { analisisPlafond } from '../public/angsuran.js';
const require = createRequire(import.meta.url);
export const INPUT = require('../model/input.json');

const r4 = (x) => Math.round((x + Number.EPSILON) * 10000) / 10000;
const r9 = (x) => Math.round(x * 1e9) / 1e9;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isPlaceholder = (x) => typeof x === 'string' && /^ISI_/.test(x.trim());
const kosong = (x) => x === undefined || x === null || String(x).trim() === '';

const ISIAN = new Map(INPUT.isian.map((i) => [i.id, i]));
const TURUNAN = new Map(INPUT.turunan.map((t) => [t.id, t]));
const dipakai = (def, kodeProduk) => !def.produk || def.produk.includes(kodeProduk);

// ======================= Tanggal & turunan =======================

/** Tanggal hari ini di zona Asia/Jakarta, format YYYY-MM-DD. */
export function tanggalAcuanWIB(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

function parseTanggal(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}

/** Usia dalam tahun penuh (belum ulang tahun tahun ini → belum bertambah). */
export function hitungUsia(tglLahir, tglAcuan) {
  const a = parseTanggal(tglLahir), b = parseTanggal(tglAcuan);
  let n = b.y - a.y;
  if (b.m < a.m || (b.m === a.m && b.d < a.d)) n -= 1;
  return n;
}

/** Menghitung semua variabel turunan yang dipakai produk. `nilai` = isian yang sudah tervalidasi. */
export function hitungTurunan(kodeProduk, nilai, tglAcuan) {
  const t = {};
  let kelayakan = null;
  if (nilai.tanggal_lahir) t.usia = hitungUsia(nilai.tanggal_lahir, tglAcuan);
  if (isNum(nilai.pendapatan_kotor) && isNum(nilai.angsuran_eksisting)) t.pendapatan_bersih = nilai.pendapatan_kotor - nilai.angsuran_eksisting;
  // Rasio TIDAK dibulatkan ke 4 desimal supaya jatuh di bin yang benar tepat di batasnya.
  if (t.pendapatan_bersih > 0 && nilai.angsuran_usulan > 0) t.rasio_rpc = r9(t.pendapatan_bersih / nilai.angsuran_usulan);
  if (t.pendapatan_bersih > 0 && nilai.angsuran_usulan > 0) t.rpc_persen = r9((nilai.angsuran_usulan * 100) / t.pendapatan_bersih);
  if (nilai.harga_properti > 0 && nilai.plafond > 0) t.rasio_obyek_plafond = r9((nilai.harga_properti * 100) / nilai.plafond);
  if (isNum(nilai.uang_muka) && nilai.harga_properti > 0) t.persentase_uang_muka = r9((nilai.uang_muka * 100) / nilai.harga_properti);
  if (isNum(nilai.usia_mpp) && isNum(t.usia)) t.sisa_masa_produktif = nilai.usia_mpp - t.usia;
  if (nilai.tanggal_mulai_bekerja) t.lama_bekerja = parseTanggal(tglAcuan).y - parseTanggal(nilai.tanggal_mulai_bekerja).y;
  if (nilai.jenis_pekerjaan) t.kategori_penghasilan = TURUNAN.get('kategori_penghasilan').nfi.includes(nilai.jenis_pekerjaan) ? 'Non Fixed Income' : 'Fixed Income';
  const d = INPUT.dir.produk.includes(kodeProduk) && INPUT.dir.aturan[t.kategori_penghasilan];
  if (d && t.pendapatan_bersih > 0) {
    const x = t.pendapatan_bersih;
    t.dir_persen = d.persen[x < d.bawah ? 0 : x <= d.atas ? 1 : 2];
    t.maks_angsuran = Math.floor((x * t.dir_persen) / 100) - nilai.angsuran_eksisting;
    const a = analisisPlafond({
      penghasilan: x, eksisting: nilai.angsuran_eksisting, plafond: nilai.plafond, tenor: nilai.tenor_bulan, tenorFix: nilai.tenor_fix_bulan,
      bungaFix: nilai.bunga_fixed, bungaFloat: nilai.bunga_float, dirPersen: t.dir_persen, pembulatan: INPUT.dir.pembulatan_plafond,
    });
    if (a && !a.tanpaKapasitas) {
      Object.assign(t, {
        angsuran_fixed: Math.round(a.angsuranFixed), angsuran_float: Math.round(a.angsuranFloat), angsuran_penentu: Math.round(a.angsuranPenentu),
        tenor_float_bulan: a.tenorFloat, dir_fixed: r9(a.dirFixed), dir_float: r9(a.dirFloat), maks_plafond: a.maksPlafond,
        angsuran_fixed_maks: Math.round(a.angsuranFixedMaks), angsuran_float_maks: Math.round(a.angsuranFloatMaks),
      });
      kelayakan = a;
    }
  }
  for (const id of Object.keys(t)) if (!dipakai(TURUNAN.get(id), kodeProduk)) delete t[id];
  // Tidak ikut tersimpan sebagai turunan; hanya untuk validasi.
  if (kelayakan) Object.defineProperty(t, 'kelayakan', { value: kelayakan });
  return t;
}

/** Batas tenor yang berlaku, atau null kalau produk/isian belum relevan. */
export function batasTenor(kodeProduk, nilai, usia) {
  const bt = INPUT.batas_tenor;
  if (!bt?.produk.includes(kodeProduk) || !isNum(usia)) return null;
  const aturan = bt.aturan.find((a) => Object.entries(a.jika).every(([k, v]) => nilai[k] === v));
  return aturan ? { aturan, bulan: Math.max(0, Math.min(aturan.tenor_maks_tahun, aturan.usia_pensiun - usia) * 12) } : null;
}

// ======================= Validasi isian =======================

function fmtBatas(def, n) {
  return def.tipe === 'rupiah' ? 'Rp ' + Number(n).toLocaleString('id-ID') : String(n).replace('.', ',') + (def.satuan ? ' ' + def.satuan : '');
}

/**
 * Validasi & normalisasi isian mentah dari browser untuk satu produk.
 * @returns {{errors:string[], nilai:object, turunan:object}}
 */
export function prosesIsian(kodeProduk, mentah, tglAcuan) {
  const errors = [];
  const nilai = {};
  for (const def of INPUT.isian) {
    if (!dipakai(def, kodeProduk)) continue;
    const raw = mentah?.[def.id];
    if (kosong(raw)) { errors.push(`${def.label} wajib diisi.`); continue; }
    const s = String(raw).trim();
    if (s.length > 40) { errors.push(`${def.label}: isian terlalu panjang.`); continue; }

    if (def.tipe === 'pilihan') {
      if (!def.pilihan.includes(s)) { errors.push(`${def.label}: pilihan tidak valid.`); continue; }
      nilai[def.id] = s;
      continue;
    }
    if (def.tipe === 'tanggal') {
      if (!parseTanggal(s)) { errors.push(`${def.label}: tanggal tidak valid.`); continue; }
      if (s > tglAcuan) { errors.push(`${def.label} tidak boleh di masa depan.`); continue; }
      nilai[def.id] = s;
      continue;
    }
    // Angka: rupiah & bulat = bilangan bulat; persen & angka = desimal (koma atau titik)
    const bulat = def.tipe === 'rupiah' || def.tipe === 'bulat';
    const teks = bulat ? s : s.replace(',', '.');
    if (bulat ? !/^\d+$/.test(teks) : !/^\d+(\.\d+)?$/.test(teks)) {
      errors.push(`${def.label} harus berupa ${bulat ? 'bilangan bulat' : 'angka'} ≥ 0.`);
      continue;
    }
    const n = Number(teks);
    if (isNum(def.min) && n < def.min) { errors.push(`${def.label} minimal ${fmtBatas(def, def.min)}.`); continue; }
    const maks = def.max_produk?.[kodeProduk] ?? def.max;
    if (isNum(maks) && n > maks) { errors.push(`${def.label} maksimal ${fmtBatas(def, maks)}.`); continue; }
    nilai[def.id] = n;
  }

  // Validasi antar-isian
  if (nilai.tanggal_lahir && nilai.tanggal_mulai_bekerja && nilai.tanggal_mulai_bekerja <= nilai.tanggal_lahir) {
    errors.push('Tanggal Mulai Bekerja harus setelah Tanggal Lahir.');
  }

  const turunan = hitungTurunan(kodeProduk, nilai, tglAcuan);
  const rupiah = (n) => 'Rp ' + Math.round(n).toLocaleString('id-ID');
  const dpLebih = nilai.uang_muka > nilai.harga_properti;
  if (dpLebih) errors.push(`Uang Muka tidak boleh melebihi Harga Properti (maksimal ${rupiah(nilai.harga_properti)}).`);
  for (const [id, v] of Object.entries(turunan)) {
    if (id === 'persentase_uang_muka' && dpLebih) continue; // sudah dijelaskan di atas
    const def = TURUNAN.get(id);
    if (isNum(def.min) && v < def.min) errors.push(`${def.label} (${v} ${def.satuan}) di bawah batas minimal ${def.min} ${def.satuan}.`);
    if (isNum(def.max) && v > def.max) errors.push(`${def.label} (${v} ${def.satuan}) di atas batas maksimal ${def.max} ${def.satuan}.`);
  }
  if (turunan.pendapatan_bersih <= 0) errors.push('Angsuran Eksisting harus lebih kecil dari Gaji.');
  if (nilai.tenor_fix_bulan >= nilai.tenor_bulan) errors.push('Jangka Waktu Masa Fixed harus lebih kecil dari Jangka Waktu.');
  if (isNum(turunan.maks_angsuran)) {
    if (turunan.maks_angsuran <= 0) errors.push('Debitur tidak memiliki kapasitas angsuran.');
    else {
      if (nilai.angsuran_usulan > turunan.maks_angsuran) {
        errors.push(`${ISIAN.get('angsuran_usulan').label} melebihi RPC (maksimal ${rupiah(turunan.maks_angsuran)}).`);
      }
      const a = turunan.kelayakan;
      if (a?.melebihi) {
        errors.push(`Melebihi Kapasitas: angsuran ${rupiah(a.angsuranPenentu)} di atas maksimal ${rupiah(a.maksAngsuran)}. Maksimal Plafond ${rupiah(a.maksPlafond)}.`);
      }
    }
  }

  const bt = batasTenor(kodeProduk, { ...nilai, ...turunan }, turunan.usia);
  if (bt && bt.bulan === 0) errors.push(`Usia debitur sudah mencapai usia pensiun (${bt.aturan.usia_pensiun} tahun).`);
  else if (bt && nilai.tenor_bulan > bt.bulan) {
    errors.push(`Jangka Waktu maksimal ${bt.bulan} bulan (maks. ${bt.aturan.tenor_maks_tahun} tahun atau sampai usia ${bt.aturan.usia_pensiun} tahun).`);
  }
  return { errors, nilai, turunan };
}

// ======================= Pemuatan model =======================

let CACHE = null;

/** Untuk tes: lupakan model yang sudah dimuat (mis. setelah MODEL_JSON diubah). */
export function resetModel() { CACHE = null; }

/** Pesan error JSON.parse tanpa potongan isi (supaya isi model tidak masuk log). */
function pesanJsonAman(e) {
  const pos = /position (\d+)/.exec(e.message);
  return pos ? `posisi karakter ${pos[1]}` : 'format tidak valid';
}

/**
 * @returns {{ok:true, sumber:'env'|'dummy', model:object} | {ok:false, sumber:'env'|'dummy', errors:string[]}}
 */
export function muatModel() {
  if (CACHE) return CACHE;
  const env = process.env.MODEL_JSON;
  if (env && env.trim()) {
    let m;
    try { m = JSON.parse(env); } catch (e) {
      return (CACHE = { ok: false, sumber: 'env', errors: [`MODEL_JSON bukan JSON valid (${pesanJsonAman(e)}).`] });
    }
    const masalah = cekParameter(m, { ketat: true });
    return (CACHE = masalah.length ? { ok: false, sumber: 'env', errors: masalah } : { ok: true, sumber: 'env', model: m });
  }
  const m = require('../model/parameter.json');
  const masalah = cekParameter(m);
  return (CACHE = masalah.length ? { ok: false, sumber: 'dummy', errors: masalah } : { ok: true, sumber: 'dummy', model: m });
}

export function getProduk(kode, model = muatModel().model) {
  return model?.produk.find((p) => p.kode === kode && p.aktif === true);
}

/** Model dummy, atau versi_model diawali "DUMMY". */
export function modelDummy(dimuat, produk) {
  return dimuat.sumber === 'dummy' || /^DUMMY/i.test(String(produk?.versi_model ?? ''));
}

// ======================= Konfigurasi publik =======================

/** Yang aman dikirim ke browser: isi input.json + daftar isian per produk. TANPA skor/bin/cut-off. */
export function publicConfig() {
  const m = muatModel();
  const aktif = m.ok ? new Set(m.model.produk.filter((p) => p.aktif === true).map((p) => p.kode)) : null;
  const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
  // Hanya penanda asli/dummy/rusak, supaya pemilik tahu model mana yang terbaca. Tanpa isi model.
  const statusModel = !m.ok ? 'rusak' : m.model.produk.some((p) => p.aktif === true && modelDummy(m, p)) ? 'dummy' : 'asli';
  return {
    status_model: statusModel,
    dir: { produk: INPUT.dir.produk, aturan: INPUT.dir.aturan, pembulatan_plafond: INPUT.dir.pembulatan_plafond },
    batas_tenor: { produk: INPUT.batas_tenor.produk, aturan: INPUT.batas_tenor.aturan },
    produk: INPUT.produk.filter((p) => !aktif || aktif.has(p.kode)).map((p) => ({
      kode: p.kode,
      nama: p.nama,
      isian: INPUT.isian.filter((i) => dipakai(i, p.kode)).map((i) => i.id),
      turunan: INPUT.turunan.filter((t) => dipakai(t, p.kode)).map((t) => t.id),
    })),
    isian: INPUT.isian.map((i) => pick(i, ['id', 'bagian', 'label', 'tipe', 'satuan', 'keterangan', 'pilihan', 'min', 'max', 'max_produk', 'produk', 'catatan_produk'])),
    turunan: INPUT.turunan.map((t) => pick(t, ['id', 'label', 'tipe', 'satuan', 'sumber', 'tampil', 'setelah', 'nfi', 'min', 'max', 'produk'])),
  };
}

// ======================= Scoring =======================

const cocokRentang = (x, nilai) => (x.min === null || nilai >= x.min) && (x.max === null || nilai < x.max);
export const cariGrade = (p, total) => p.grade.find((g) => cocokRentang(g, total));

function labelBin(v, b) {
  if (b.label && String(b.label).trim()) return String(b.label);
  if (v.tipe === 'pilihan') return b.pilihan.join(' / ');
  if (b.min === null) return `< ${b.max}`;
  if (b.max === null) return `>= ${b.min}`;
  return `${b.min} – < ${b.max}`;
}

/**
 * Validasi isian, hitung turunan, lalu skor. Turunan selalu dihitung di server.
 * @returns {{ok:true, hasil:object} | {ok:false, errors:string[]}}
 */
export function hitungSkor(kodeProduk, mentah, { tanggalAcuan = tanggalAcuanWIB(), model } = {}) {
  const p = getProduk(kodeProduk, model);
  if (!p) return { ok: false, errors: ['Produk tidak dikenal atau tidak aktif.'] };

  const { errors, nilai, turunan } = prosesIsian(kodeProduk, mentah, tanggalAcuan);
  if (errors.length) return { ok: false, errors };

  const semua = { ...nilai, ...turunan };
  const skor = [];
  let total = Number(p.skor_dasar);
  for (const v of p.variabel) {
    const x = semua[v.sumber];
    const bin = v.tipe === 'pilihan' ? v.bins.find((b) => b.pilihan.includes(x)) : v.bins.find((b) => cocokRentang(b, x));
    if (!bin) { errors.push(`${v.label}: nilai ${x} tidak masuk bin mana pun.`); continue; }
    total += Number(bin.skor);
    skor.push({ kode: v.kode, label: v.label, nilai: x, bin: labelBin(v, bin), skor: Number(bin.skor) });
  }
  if (errors.length) return { ok: false, errors };

  total = r4(total);
  const g = cariGrade(p, total);
  if (!g) return { ok: false, errors: ['Total score tidak masuk rentang grade mana pun. Hubungi pengelola.'] };

  return {
    ok: true,
    hasil: {
      kode_produk: p.kode,
      // Nama tampilan dari input.json, supaya ganti nama produk tidak perlu memasang ulang MODEL_JSON.
      nama_produk: INPUT.produk.find((x) => x.kode === p.kode)?.nama || p.nama,
      versi_model: p.versi_model,
      total_score: total,
      risk_grade: g.grade,
      deskripsi_risiko: g.deskripsi,
      hasil_putusan: g.putusan,
      lanjut: g.lanjut === true,
      tanggal_acuan: tanggalAcuan,
      input: nilai,
      turunan,
      skor,
    },
  };
}

// ======================= Pengecekan model =======================

/**
 * Pengecekan konsistensi model terhadap input.json. Mengembalikan daftar masalah (kosong = lolos).
 * Pesan hanya menyebut lokasi, tidak pernah menyebut nilai skor/cut-off.
 * @param {object} model  isi parameter (format { produk: [...] })
 * @param {{ketat?:boolean}} opsi  ketat = juga menolak daftar pilihan input.json yang masih "ISI_PILIHAN"
 */
export function cekParameter(model, { ketat = false } = {}) {
  const M = [];
  if (!model || typeof model !== 'object' || !Array.isArray(model.produk) || !model.produk.length) {
    return ['Model harus berbentuk { "produk": [ ... ] } dan tidak kosong.'];
  }

  if (ketat) {
    for (const i of INPUT.isian) {
      if (i.tipe === 'pilihan' && (!i.pilihan?.length || i.pilihan.some(isPlaceholder))) {
        M.push(`input.json ${i.id}: daftar pilihan dropdown belum diisi.`);
      }
    }
  }

  const kodeProdukInput = new Set(INPUT.produk.map((p) => p.kode));
  const kodeProduk = new Set();

  for (const [pi, p] of model.produk.entries()) {
    const P = p?.kode || `produk ke-${pi + 1}`;
    if (!p || typeof p !== 'object') { M.push(`${P}: bukan objek.`); continue; }
    if (!kodeProdukInput.has(p.kode)) M.push(`${P}: kode produk tidak dikenal di input.json.`);
    if (kodeProduk.has(p.kode)) M.push(`${P}: kode produk ganda.`);
    kodeProduk.add(p.kode);

    for (const f of ['nama', 'versi_model', 'tanggal_berlaku']) {
      if (kosong(p[f]) || isPlaceholder(p[f])) M.push(`${P}: ${f} belum diisi.`);
    }
    if (!kosong(p.tanggal_berlaku) && !isPlaceholder(p.tanggal_berlaku) && !parseTanggal(p.tanggal_berlaku)) M.push(`${P}: tanggal_berlaku harus format YYYY-MM-DD.`);
    if (typeof p.aktif !== 'boolean') M.push(`${P}: aktif harus true atau false.`);
    if (p.skor_dasar === null || p.skor_dasar === undefined) M.push(`${P}: skor_dasar belum diisi.`);
    else if (!isNum(p.skor_dasar)) M.push(`${P}: skor_dasar harus angka.`);

    // ---- variabel ----
    if (!Array.isArray(p.variabel) || !p.variabel.length) { M.push(`${P}: variabel belum diisi.`); }
    const kodeVar = new Set();
    for (const [vi, v] of (p.variabel || []).entries()) {
      const V = `${P}.${v?.kode || `variabel ke-${vi + 1}`}`;
      if (kosong(v?.kode)) M.push(`${V}: kode belum diisi.`);
      else if (kodeVar.has(v.kode)) M.push(`${V}: kode variabel ganda.`);
      kodeVar.add(v?.kode);
      if (kosong(v?.label) || isPlaceholder(v?.label)) M.push(`${V}: label belum diisi.`);

      const sIsian = ISIAN.get(v?.sumber), sTurunan = TURUNAN.get(v?.sumber);
      const sumberDef = sIsian || sTurunan;
      if (!sumberDef) { M.push(`${V}: sumber "${v?.sumber}" tidak ada di input.json (isian maupun turunan).`); continue; }
      if (!dipakai(sumberDef, p.kode)) M.push(`${V}: sumber "${v.sumber}" tidak dipakai produk ${p.kode} di input.json.`);
      if (sIsian?.tipe === 'tanggal') M.push(`${V}: sumber "${v.sumber}" bertipe tanggal; pakai variabel turunannya.`);
      const tipeSeharusnya = sIsian?.tipe === 'pilihan' ? 'pilihan' : 'angka';
      if (v.tipe !== tipeSeharusnya) { M.push(`${V}: tipe harus "${tipeSeharusnya}" sesuai sumber "${v.sumber}".`); continue; }
      if (!Array.isArray(v.bins) || !v.bins.length) { M.push(`${V}: bins belum diisi.`); continue; }

      v.bins.forEach((b, bi) => {
        const B = `${V} bin ke-${bi + 1}`;
        if (b?.skor === null || b?.skor === undefined) M.push(`${B}: skor belum diisi.`);
        else if (!isNum(b.skor)) M.push(`${B}: skor harus angka.`);
        if (isPlaceholder(b?.label)) M.push(`${B}: label belum diisi.`);
      });

      if (v.tipe === 'pilihan') {
        const master = sIsian.pilihan || [];
        const hitung = new Map(master.map((x) => [x, 0]));
        v.bins.forEach((b, bi) => {
          const B = `${V} bin ke-${bi + 1}`;
          if (!Array.isArray(b?.pilihan) || !b.pilihan.length) { M.push(`${B}: daftar pilihan belum diisi.`); return; }
          for (const x of b.pilihan) {
            if (!hitung.has(x)) M.push(`${B}: pilihan "${x}" tidak ada di daftar master input.json.`);
            else hitung.set(x, hitung.get(x) + 1);
          }
        });
        for (const [x, n] of hitung) {
          if (n === 0) M.push(`${V}: pilihan "${x}" belum masuk bin mana pun.`);
          if (n > 1) M.push(`${V}: pilihan "${x}" tercakup di lebih dari satu bin.`);
        }
      } else {
        cekRentang(v.bins, `${V} bin`, M);
      }
    }

    // ---- grade ----
    if (!Array.isArray(p.grade) || !p.grade.length) { M.push(`${P}: grade belum diisi.`); continue; }
    p.grade.forEach((g, gi) => {
      const G = `${P} grade ke-${gi + 1}`;
      for (const f of ['grade', 'deskripsi', 'putusan']) if (kosong(g?.[f]) || isPlaceholder(g?.[f])) M.push(`${G}: ${f} belum diisi.`);
      if (g?.lanjut === null || g?.lanjut === undefined) M.push(`${G}: lanjut belum diisi.`);
      else if (typeof g.lanjut !== 'boolean') M.push(`${G}: lanjut harus true atau false.`);
    });
    cekRentang(p.grade, `${P} grade`, M);
  }
  return M;
}

/** Rentang harus berurutan naik, bersambung, tanpa celah/tumpang tindih: ke-1 min=null, terakhir max=null. */
function cekRentang(list, nama, M) {
  const n = list.length;
  list.forEach((b, i) => {
    const B = `${nama} ke-${i + 1}`;
    const minBoleh = i === 0, maxBoleh = i === n - 1;
    if (i === 0 && b?.min !== null && b?.min !== undefined) M.push(`${B}: min harus null (tanpa batas bawah).`);
    if (i === n - 1 && b?.max !== null && b?.max !== undefined) M.push(`${B}: max harus null (tanpa batas atas).`);
    if (!minBoleh) {
      if (b?.min === null || b?.min === undefined) M.push(`${B}: min belum diisi.`);
      else if (!isNum(b.min)) M.push(`${B}: min harus angka.`);
    }
    if (!maxBoleh) {
      if (b?.max === null || b?.max === undefined) M.push(`${B}: max belum diisi.`);
      else if (!isNum(b.max)) M.push(`${B}: max harus angka.`);
    }
    if (isNum(b?.min) && isNum(b?.max) && !(b.min < b.max)) M.push(`${B}: min harus lebih kecil dari max.`);
    if (i > 0) {
      const prev = list[i - 1];
      if (isNum(prev?.max) && isNum(b?.min)) {
        if (b.min > prev.max) M.push(`${B}: ada celah dengan ${nama} ke-${i} (min tidak sama dengan max sebelumnya).`);
        if (b.min < prev.max) M.push(`${B}: tumpang tindih dengan ${nama} ke-${i} (min tidak sama dengan max sebelumnya).`);
      }
    }
  });
}
