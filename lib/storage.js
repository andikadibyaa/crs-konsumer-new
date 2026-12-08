// Penyimpanan log perhitungan. Mode dipilih lewat environment variable STORAGE:
//   memory   (default) – hanya untuk testing; data hilang saat server restart.
//   supabase           – database Postgres (Supabase). Counter ke-n dihitung atomik di database.
// Opsional: POWER_AUTOMATE_URL diisi → setiap baris juga dikirim ke flow Power Automate
// (mis. "Add a row into a table" di Excel SharePoint) secara realtime.

const MODE = (process.env.STORAGE || 'memory').toLowerCase();

function tanggalWIB(d = new Date()) {
  const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return s.replaceAll('-', '');
}

// ---------------- memory ----------------
const mem = globalThis.__CRS_MEM__ || (globalThis.__CRS_MEM__ = { seq: 0, rows: [] });

async function simpanMemory(row) {
  const n = mem.rows.filter((r) => r.pn_rm === row.pn_rm && r.nik === row.nik && r.kode_produk === row.kode_produk).length + 1;
  mem.seq += 1;
  const id_perhitungan = `CRS-${row.kode_produk}-${tanggalWIB()}-${String(mem.seq).padStart(6, '0')}`;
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
  if (!url) return;
  const flat = barisPowerAutomate(saved);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-crs-secret': process.env.POWER_AUTOMATE_SECRET || '' },
      body: JSON.stringify(flat),
    });
    if (!res.ok) console.error('Power Automate gagal', res.status);
  } catch (e) {
    console.error('Power Automate gagal', e?.message);
  }
}

/** Menyimpan satu perhitungan dan mengembalikan id_perhitungan + perhitungan_ke. */
export async function simpanLog(row) {
  const saved = MODE === 'supabase' ? await simpanSupabase(row) : await simpanMemory(row);
  await kirimPowerAutomate(saved);
  return saved;
}

export function storageMode() { return MODE; }
export function memoryRows() { return mem.rows; }
