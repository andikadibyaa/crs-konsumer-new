// Mengecek file model RAHASIA (di luar repo) lalu membuat versi minify untuk env MODEL_JSON di Vercel.
//   npm run cek-model -- "C:\path\di\luar\repo\parameter-asli.json"
// Yang dicetak hanya lokasi masalah, total score simulasi, dan grade. Skor per bin tidak pernah dicetak.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cekParameter, cariGrade } from '../lib/model.js';

const BATAS_BYTE = 60000;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv[2];
if (!arg) {
  console.error('Pemakaian: npm run cek-model -- "C:\\path\\di\\luar\\repo\\parameter-asli.json"');
  process.exit(2);
}
const file = path.resolve(arg);

let model;
try {
  model = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
} catch (e) {
  const pos = /position (\d+)/.exec(e.message);
  console.error(e.code === 'ENOENT' ? `✗ File tidak ditemukan: ${file}` : `✗ Bukan JSON valid${pos ? ` (posisi karakter ${pos[1]})` : ''}.`);
  process.exit(1);
}

const masalah = cekParameter(model, { ketat: true });
if (masalah.length) {
  console.error(`✗ Ditemukan ${masalah.length} masalah:\n - ` + masalah.join('\n - '));
  process.exit(1);
}
console.log('✓ Model lolos pengecekan');

// Simulasi: semua variabel di bin pertama, lalu semua di bin terakhir.
const r4 = (x) => Math.round((x + Number.EPSILON) * 10000) / 10000;
const fmt = (n) => n.toLocaleString('id-ID', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
for (const p of model.produk) {
  for (const [nama, pilih] of [['bin pertama', (b) => b[0]], ['bin terakhir', (b) => b.at(-1)]]) {
    const total = r4(p.skor_dasar + p.variabel.reduce((s, v) => s + pilih(v.bins).skor, 0));
    const g = cariGrade(p, total);
    console.log(`  ${p.kode.padEnd(9)} ${nama.padEnd(13)} → total ${fmt(total)}  grade ${g ? `${g.grade} (${g.putusan})` : 'TIDAK ADA'}${p.aktif ? '' : '  [tidak aktif]'}`);
  }
}

console.log('  ("bin pertama/terakhir" = posisi di file, bukan skor terendah/tertinggi)');

// Tulis versi minify di folder yang sama dengan file input (bukan di repo).
const relRepo = path.relative(root, file);
if (!relRepo.startsWith('..') && !path.isAbsolute(relRepo)) {
  console.error('\n✗ File model berada DI DALAM folder repo. Pindahkan ke folder di luar repo, lalu jalankan lagi.');
  process.exit(1);
}
const min = JSON.stringify(model);
const out = path.join(path.dirname(file), path.basename(file, path.extname(file)) + '.min.txt');
writeFileSync(out, min, 'utf8');
const bytes = Buffer.byteLength(min, 'utf8');
console.log(`\n✓ Ditulis: ${out}`);
console.log(`  Ukuran: ${bytes.toLocaleString('id-ID')} byte`);
if (bytes > BATAS_BYTE) {
  console.warn(`⚠ Lebih dari ${BATAS_BYTE.toLocaleString('id-ID')} byte. Vercel membatasi total environment variable 64 KB per deployment; perkecil (mis. hapus field label/_catatan yang tidak perlu).`);
}
console.log('  Salin seluruh isi file itu ke env MODEL_JSON di Vercel, lalu Redeploy. Hapus file .min.txt setelah dipasang.');
