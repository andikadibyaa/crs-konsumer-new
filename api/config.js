import { publicConfig } from '../lib/model.js';
import { send, cors } from '../lib/http.js';

export default function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'GET') return send(res, 405, { ok: false, errors: ['Method not allowed'] });
  send(res, 200, { ok: true, butuh_kode_akses: !!process.env.KODE_AKSES, ...publicConfig() });
}
