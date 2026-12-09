// Membuat public/uker.json dari "map uker.csv" (kolom: ket_kanca, ket_kanwil, ket_unit_kerja).
//   npm run buat-uker                     → membaca "map uker.csv" di folder proyek
//   npm run buat-uker -- "C:\path\file.csv"
// Aturan pembersihan:
//   - Baris tanpa kode angka pada kanca/unit (baris rekap) dibuang.
//   - Nama disatukan per kode (data sumber memuat banyak variasi penulisan).
//   - Baris "kanca = KANWIL" diabaikan kalau unit itu punya kantor cabang sungguhan.
//   - Permintaan pemilik: wilayah E = "Jakarta 1", I = "Jakarta 2"; wilayah A (Aceh) dibuang seluruhnya;
//     KCK Semanggi (wilayah S, cabang 00206) masuk Jakarta 1.
//   - Unit yang masih punya lebih dari satu induk dibiarkan; RM yang memilih di form.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sumber = path.resolve(process.argv[2] || path.join(root, 'map uker.csv'));

const kolom = (baris) => (baris.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || [])
  .map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').replace(/\s+/g, ' ').trim());
const pecah = (s) => { const [kode, ...nama] = s.split(' -- '); return [kode.trim(), nama.join(' -- ').replace(/\s*\(Konsolidasi-MB\)/i, '').trim()]; };

const tambah = (map, kode, nama) => {
  const m = map.get(kode) || map.set(kode, new Map()).get(kode);
  m.set(nama, (m.get(nama) || 0) + 1);
};
// Nama terbaik: yang berawalan "KC " dan tidak huruf besar semua, lalu yang paling sering muncul.
const nilai = ([nama, n]) => (/^KC /.test(nama) ? 2e6 : 0) + (nama !== nama.toUpperCase() ? 1e6 : 0) + n;
const terbaik = (m) => [...m].sort((a, b) => nilai(b) - nilai(a))[0][0];

const BUANG_WILAYAH = ['A'];
const NAMA_WILAYAH = { E: 'Jakarta 1', I: 'Jakarta 2' };

const wil = new Map(), cab = new Map(), unit = new Map(), induk = new Map();
const [, ...baris] = readFileSync(sumber, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
// Unit/cabang yang pernah tercatat di wilayah yang dibuang ikut dibuang, walau punya baris lain.
const terbuang = new Set(baris.filter((b) => b.trim()).map((b) => kolom(b).map(pecah))
  .filter(([, w]) => BUANG_WILAYAH.includes(w[0])).flatMap(([c, , x]) => [`c${c[0]}`, `u${x[0]}`]));
for (const b of baris) {
  if (!b.trim()) continue;
  const [c, w, u] = kolom(b).map(pecah);
  if (!/^\d+$/.test(c[0]) || !/^\d+$/.test(u[0])) continue;
  if (BUANG_WILAYAH.includes(w[0]) || terbuang.has(`c${c[0]}`) || terbuang.has(`u${u[0]}`)) continue;
  if (w[0] === 'S' || c[0] === '00206') w[0] = 'E';
  else tambah(wil, w[0], w[1]);
  tambah(cab, c[0], c[1]);
  tambah(unit, u[0], u[1]);
  (induk.get(u[0]) || induk.set(u[0], new Set()).get(u[0])).add(`${c[0]}|${w[0]}`);
}

const namaCab = Object.fromEntries([...cab].map(([k, m]) => [k, k === '00206' ? 'KCK Sudirman Semanggi' : terbaik(m)]));
const kanwilSbgKanca = (p) => /KANWIL/i.test(namaCab[p.split('|')[0]]);

const hasil = {
  wilayah: Object.fromEntries([...wil].map(([k, m]) => [k, NAMA_WILAYAH[k] || terbaik(m)]).sort()),
  cabang: Object.fromEntries(Object.entries(namaCab).sort()),
  unit: Object.fromEntries([...unit].sort().map(([k, m]) => {
    const semua = [...induk.get(k)];
    const asli = semua.filter((p) => !kanwilSbgKanca(p));
    return [k, [terbaik(m), (asli.length ? asli : semua).sort().map((p) => p.split('|'))]];
  })),
};

const keluar = path.join(root, 'public', 'uker.json');
writeFileSync(keluar, JSON.stringify(hasil));
const ganda = Object.values(hasil.unit).filter((u) => u[1].length > 1).length;
console.log(`✓ ${keluar}: ${Object.keys(hasil.wilayah).length} wilayah, ${Object.keys(hasil.cabang).length} cabang, ${Object.keys(hasil.unit).length} unit (${ganda} unit punya lebih dari satu induk)`);
