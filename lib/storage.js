// Penyimpanan log perhitungan. Mode dipilih lewat environment variable STORAGE:
//   memory   (default) – hanya untuk testing; data hilang saat server restart.
//   supabase           – database Postgres (Supabase). Counter ke-n dihitung atomik di database.
// Opsional: POWER_AUTOMATE_URL diisi → setiap baris juga dikirim ke flow Power Automate
// (mis. "Add a row into a table" di Excel SharePoint) secara realtime.
// Kalau flow membalas {"perhitungan_ke": n} (dihitung dari isi Excel), angka itu yang dipakai.
// Flow sebaiknya memakai yang terbesar antara hitungan Excel dan perhitungan_ke kiriman aplikasi (lihat README).
import { randomBytes } from 'node:crypto';

const MODE = (process.env.STORAGE || 'memory').toLowerCase();

function tanggalWIB(d = new Date()) {
  const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return s.replaceAll('-', '');
}

// ID unik tanpa penyimpanan: tanggal + jam WIB + 4 karakter acak. Tidak memuat data debitur.
function buatId(kodeProduk, d = new Date()) {
  const jam = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(d);
  return `CRS-${kodeProduk}-${tanggalWIB(d)}-${jam.replaceAll(':', '')}-${randomBytes(2).toString('hex').toUpperCase()}`;
}

// ---------------- memory ----------------
const mem = globalThis.__CRS_MEM__ || (globalThis.__CRS_MEM__ = { seq: 0, rows: [] });
// Perhitungan ke-n terakhir per NIK + produk yang dipakai server ini. Excel baru "melihat" baris yang barusan
// ditambahkan setelah beberapa saat, jadi hitungan flow bisa tertinggal. Angka ini dikirim ke flow sebagai batas bawah.
const terakhir = globalThis.__CRS_KE__ || (globalThis.__CRS_KE__ = new Map());
const kunciKe = (r) => `${r.nik}|${r.kode_produk}`;

async function simpanMemory(row) {
  const n = Math.max(mem.rows.filter((r) => r.nik === row.nik && r.kode_produk === row.kode_produk).length, terakhir.get(kunciKe(row)) || 0) + 1;
  mem.seq += 1;
  const id_perhitungan = buatId(row.kode_produk);
  const saved = { ...row, id: mem.seq, id_perhitungan, perhitungan_ke: n, created_at: new Date().toISOString() };
  mem.rows.push(saved);
  return saved;
}

// ---------------- supabase ----------------
async function simpanSupabase(row) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi.');
  const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/crs_insert`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p: row }),
  });
  if (!res.ok) throw new Error(`Supabase error ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const r = Array.isArray(data) ? data[0] : data;
  return { ...row, id: r.id, id_perhitungan: r.id_perhitungan, perhitungan_ke: r.perhitungan_ke, created_at: r.created_at };
}

// ---------------- Power Automate (opsional, mirror) ----------------
// Urutan & nama kolom = tabel LogCRS di Excel SharePoint. JANGAN diubah tanpa mengubah tabel Excel
// dan pemetaan kolom di flow sekaligus. Semua data tambahan masuk ke `detail` (JSON).
export const KOLOM_LOG = ['id_perhitungan', 'created_at', 'kode_produk', 'nama_rm', 'pn_rm', 'hp_rm', 'unit_kerja',
  'kantor_cabang', 'kantor_wilayah', 'nama_debitur', 'nik', 'cif', 'hp_debitur', 'kode_uker', 'plafond',
  'perhitungan_ke', 'total_score', 'risk_grade', 'deskripsi_risiko', 'hasil_putusan', 'versi_model', 'detail'];

export function barisPowerAutomate(saved) {
  return Object.fromEntries(KOLOM_LOG.map((k) => [k, k === 'detail' ? JSON.stringify(saved.detail) : saved[k]]));
}

async function kirimPowerAutomate(saved) {
  const url = process.env.POWER_AUTOMATE_URL;
  if (!url) return null;
  const flat = barisPowerAutomate(saved);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-crs-secret': process.env.POWER_AUTOMATE_SECRET || '' },
      body: JSON.stringify(flat),
      signal: AbortSignal.timeout(8000), // PDF tidak boleh tertahan kalau flow lambat
    });
    if (!res.ok) { console.error('Power Automate gagal', res.status); return null; }
    const ke = Number((await res.json().catch(() => null))?.perhitungan_ke);
    return Number.isInteger(ke) && ke > 0 ? ke : null;
  } catch (e) {
    console.error('Power Automate gagal', e?.message);
    return null;
  }
}

/** Menyimpan satu perhitungan dan mengembalikan id_perhitungan + perhitungan_ke. */
export async function simpanLog(row) {
  const saved = MODE === 'supabase' ? await simpanSupabase(row) : await simpanMemory(row);
  const ke = await kirimPowerAutomate(saved);
  if (ke) saved.perhitungan_ke = ke;
  terakhir.set(kunciKe(saved), saved.perhitungan_ke);
  return saved;
}

export function storageMode() { return MODE; }
export function memoryRows() { return mem.rows; }
