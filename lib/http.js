// Helper kecil supaya handler jalan sama persis di Vercel maupun dev-server lokal.
export async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

// Izinkan file HTML mandiri (dibuka dari jaringan internal / file lokal) memanggil API ini.
// ALLOW_ORIGIN bisa diisi daftar origin dipisah koma; kosong = semua ('*').
export function cors(req, res) {
  const daftar = (process.env.ALLOW_ORIGIN || '').split(',').map((x) => x.trim()).filter(Boolean);
  const origin = req.headers?.origin;
  const izin = daftar.length === 0 ? '*' : (daftar.includes(origin) ? origin : daftar[0]);
  res.setHeader('Access-Control-Allow-Origin', izin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return true; }
  return false;
}

export function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
