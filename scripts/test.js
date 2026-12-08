// Tes cepat: cek konsistensi parameter + simulasi perhitungan tiap produk.  npm test
import { cekParameter, hitungSkor, publicConfig } from '../lib/model.js';

const masalah = cekParameter();
console.log(masalah.length ? 'MASALAH PARAMETER:\n - ' + masalah.join('\n - ') : '✓ Parameter konsisten');

const cfg = publicConfig();
if (JSON.stringify(cfg).includes('"skor"')) { console.error('✗ Skor bocor ke config publik!'); process.exitCode = 1; }
else console.log('✓ Config publik tidak memuat skor');

for (const p of cfg.produk) {
  for (const pilih of ['first', 'last']) {
    const input = {};
    for (const v of p.variabel) input[v.kode] = v.tipe === 'pilihan' ? v.pilihan[pilih === 'first' ? 0 : v.pilihan.length - 1] : (pilih === 'first' ? 1 : 99999999);
    const r = hitungSkor(p.kode, input);
    console.log(r.ok ? `  ${p.kode.padEnd(9)} ${pilih.padEnd(5)} → ${r.hasil.total_score.toFixed(4)}  grade ${r.hasil.risk_grade}  ${r.hasil.hasil_putusan}` : `✗ ${p.kode}: ${r.errors}`);
  }
}
if (masalah.length) process.exitCode = 1;
