// Membuat satu file HTML mandiri (single file) dari public/index.html.
// Font, angsuran.js, dan uker.json ditanam di dalam file (tanpa CDN / link luar).
// Hitung skor TETAP memanggil API server (model scoring rahasia tidak ikut).
//
//   npm run buat-single                 → tulis ke scratchpad/CRS-Konsumer.html
//   npm run buat-single -- "D:\out.html"  → tulis ke lokasi lain
//   API_BASE=https://contoh.app npm run buat-single
//
// Tidak memuat rahasia apa pun; aman diberikan ke pihak lain.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const API_BASE = process.env.API_BASE || 'https://brispot-konsumer.vercel.app';

const wajibSekali = (teks, cari, ganti) => {
  const n = teks.split(cari).length - 1;
  if (n !== 1) throw new Error(`Pola tidak ditemukan tepat satu kali (${n}x): ${cari.slice(0, 60)}`);
  return teks.replace(cari, () => ganti);
};
// Aman ditaruh di dalam literal JS (hindari penutup </script> dan pembuka komentar HTML).
const jsLiteral = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

const html0 = await readFile(path.join(pub, 'index.html'), 'utf8');
const woff2 = await readFile(path.join(pub, 'fonts', 'inter.woff2'));
const angsuranSrc = await readFile(path.join(pub, 'angsuran.js'), 'utf8');
const uker = JSON.parse(await readFile(path.join(pub, 'uker.json'), 'utf8'));

let html = html0.replace(/\r\n/g, '\n');

// 1) Hapus preload font (tidak relevan untuk font yang ditanam).
html = wajibSekali(html, '<link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>\n', '');

// 2) Tanam font sebagai data URI.
html = wajibSekali(html, "url('/fonts/inter.woff2') format('woff2')",
  `url('data:font/woff2;base64,${woff2.toString('base64')}') format('woff2')`);

// 3) angsuran.js → modul blob di dalam halaman.
html = wajibSekali(html, "import('/angsuran.js')", 'import(window.__angsuranURL)');

// 4) uker.json → ditanam sebagai variabel.
html = wajibSekali(html, "await (await fetch('/uker.json')).json()", 'window.__uker');

// 5) Arahkan API ke server.
html = wajibSekali(html, "fetch('/api/config')", "fetch(window.__apiBase + '/api/config')");
html = wajibSekali(html, "fetch('/api/score'", "fetch(window.__apiBase + '/api/score'");

// 6) Sisipkan data tertanam tepat sebelum script utama.
const sisipan = `<script>
window.__apiBase = ${jsLiteral(API_BASE)};
window.__uker = ${jsLiteral(uker)};
window.__angsuranURL = URL.createObjectURL(new Blob([${jsLiteral(angsuranSrc)}], { type: 'text/javascript' }));
</script>
<script>
(() => {`;
html = wajibSekali(html, '<script>\n(() => {', sisipan);

const keluaran = process.argv[2]
  || path.join(process.env.SCRATCHPAD || root, 'CRS-Konsumer.html');
await writeFile(keluaran, html, 'utf8');
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(0);
console.log(`OK  ${keluaran}  (${kb} KB)  API=${API_BASE}`);
if (kb >= 1024) console.warn('PERINGATAN: ukuran melebihi 1 MB.');
