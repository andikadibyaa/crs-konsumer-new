// Tes cepat:  npm test
// Cek model dummy, kebocoran skor ke config publik, variabel turunan, validasi, pengaman MODEL_JSON/production,
// 22 kolom log Power Automate, dan alur /api/score sampai PDF.
import { readFileSync } from 'node:fs';
import {
  INPUT, cekParameter, hitungSkor, publicConfig, hitungUsia, prosesIsian, muatModel, resetModel,
} from '../lib/model.js';
import { KOLOM_LOG, barisPowerAutomate, simpanLog } from '../lib/storage.js';

let gagal = 0;
const ok = (kondisi, pesan) => { if (kondisi) console.log('  ✓ ' + pesan); else { console.error('  ✗ ' + pesan); gagal++; } };
const eq = (a, b, pesan) => { const sama = JSON.stringify(a) === JSON.stringify(b); ok(sama, sama ? pesan : `${pesan} (dapat ${JSON.stringify(a)}, harus ${JSON.stringify(b)})`); };
const baca = (f) => JSON.parse(readFileSync(new URL(`../model/${f}`, import.meta.url), 'utf8'));

// ---------- 1. Model dummy & template ----------
console.log('Model');
delete process.env.MODEL_JSON; resetModel();
const DUMMY = baca('parameter.json');
const masalahDummy = cekParameter(DUMMY);
ok(!masalahDummy.length, 'parameter.json (dummy) konsisten' + (masalahDummy.length ? ':\n     - ' + masalahDummy.join('\n     - ') : ''));
ok(DUMMY.produk.every((p) => /^DUMMY/.test(p.versi_model)), 'versi_model dummy diawali "DUMMY"');
const masalahTpl = cekParameter(baca('parameter.template.json'), { ketat: true });
ok(masalahTpl.length > 0 && masalahTpl.every((m) => m.includes('belum diisi')), 'template hanya bermasalah "belum diisi" (struktur & sumber valid)');
const belumPilihan = INPUT.isian.filter((i) => i.tipe === 'pilihan' && i.pilihan.some((x) => /^ISI_/.test(x))).map((i) => i.id);
if (belumPilihan.length) console.log(`  ⚠ Dropdown belum diisi di input.json: ${belumPilihan.join(', ')}`);

// cekParameter menolak kesalahan umum
const rusak = structuredClone(DUMMY);
const karya = rusak.produk.find((p) => p.kode === 'KARYA');
const lb = karya.variabel.find((v) => v.kode === 'LAMA_BEKERJA');
lb.bins[1].skor = null;
lb.bins[2].min = lb.bins[1].max + 1;
karya.variabel.find((v) => v.tipe === 'pilihan').bins.push({ pilihan: [DUMMY.produk.find((p) => p.kode === 'KARYA').variabel.find((v) => v.tipe === 'pilihan').bins[0].pilihan[0]], skor: 1 });
karya.variabel.push({ kode: 'X', label: 'X', sumber: 'tidak_ada', tipe: 'angka', bins: [] });
karya.grade[2].min = karya.grade[1].max - 1;
karya.grade[0].lanjut = null;
const m = cekParameter(rusak);
for (const [cari, ket] of [
  ['KARYA.LAMA_BEKERJA bin ke-2: skor belum diisi', 'skor null'],
  ['KARYA.LAMA_BEKERJA bin ke-3: ada celah', 'bin angka bercelah'],
  ['tercakup di lebih dari satu bin', 'pilihan ganda'],
  ['KARYA.X: sumber "tidak_ada" tidak ada', 'sumber tidak dikenal'],
  ['KARYA grade ke-3: tumpang tindih', 'grade tumpang tindih'],
  ['KARYA grade ke-1: lanjut belum diisi', 'lanjut null'],
]) ok(m.some((x) => x.includes(cari)), `cekParameter menolak ${ket}`);

// ---------- 2. Config publik ----------
console.log('Config publik');
const cfg = JSON.stringify(publicConfig());
ok(!/"(skor|skor_dasar|bins|grade|deskripsi|putusan|lanjut|variabel)"/.test(cfg), 'tidak memuat skor/bin/cut-off/grade');
ok(publicConfig().produk.length === 4, 'empat produk tampil');

// ---------- 3. Turunan ----------
console.log('Turunan');
eq(hitungUsia('1990-12-08', '2026-12-08'), 36, 'usia tepat di hari ulang tahun');
eq(hitungUsia('1990-12-09', '2026-12-08'), 35, 'usia sehari sebelum ulang tahun');
eq(hitungUsia('1990-12-07', '2026-12-08'), 36, 'usia sehari setelah ulang tahun');
eq(hitungUsia('2000-02-29', '2026-02-28'), 25, 'usia lahir 29 Feb, belum 1 Mar');
eq(hitungUsia('2000-02-29', '2026-03-01'), 26, 'usia lahir 29 Feb, sudah 1 Mar');

const opsi = (id) => INPUT.isian.find((i) => i.id === id).pilihan[0];
const dasar = {
  segmen_profesi: opsi('segmen_profesi'), status_karyawan: opsi('status_karyawan'),
  tanggal_lahir: '1985-12-09', status_perkawinan: opsi('status_perkawinan'), pendidikan_terakhir: opsi('pendidikan_terakhir'),
  plafond: '150000000', tenor_bulan: '60', suku_bunga: '9,5', tenor_fix_bulan: '36', bunga_fixed: '9,5', bunga_float: '11', angsuran_usulan: '3000000', pendapatan_kotor: '12000000', angsuran_eksisting: '2000000',
  kepemilikan_tempat_tinggal: opsi('kepemilikan_tempat_tinggal'), jumlah_anak_tanggungan: '2', penguasaan_cash_flow: opsi('penguasaan_cash_flow'), usia_mpp: '56',
  jenis_pekerjaan: opsi('jenis_pekerjaan'), tujuan_obyek: opsi('tujuan_obyek'), harga_properti: '500000000', rekening_simpanan_bri: opsi('rekening_simpanan_bri'),
  uang_muka: '100000000', sumber_utama: opsi('sumber_utama'), payroll_bri: opsi('payroll_bri'),
  tanggal_mulai_bekerja: '2025-12-31', lama_menetap: '4,5',
};
const k = prosesIsian('KARYA', dasar, '2026-12-08');
eq(k.errors, [], 'isian KARYA valid');
eq(k.turunan, { usia: 40, pendapatan_bersih: 10000000, rasio_rpc: 3.333333333, rpc_persen: 30, sisa_masa_produktif: 16, lama_bekerja: 1 }, 'turunan KARYA (usia belum ulang tahun, lama bekerja lintas tahun)');
eq(prosesIsian('KARYA', dasar, '2026-12-09').turunan.usia, 41, 'usia bertambah tepat di hari ulang tahun');
eq(prosesIsian('KARYA', { ...dasar, tanggal_mulai_bekerja: '2026-01-01' }, '2026-12-08').turunan.lama_bekerja, 0, 'lama bekerja tahun yang sama = 0');
eq(prosesIsian('KARYA', { ...dasar, usia_mpp: '45', tanggal_lahir: '1970-01-01' }, '2026-12-08').turunan.sisa_masa_produktif, -11, 'sisa masa produktif boleh negatif');
eq(Object.keys(prosesIsian('KPP', dasar, '2026-12-08').turunan), ['usia', 'pendapatan_bersih', 'rasio_rpc', 'rpc_persen', 'rasio_obyek_plafond', 'persentase_uang_muka', 'kategori_penghasilan'], 'turunan KPP Non Fixed Income (tanpa DIR/RPC)');
eq(prosesIsian('KARYA', dasar, '2026-12-08').nilai.suku_bunga, 9.5, 'suku bunga desimal dengan koma');

// ---------- 4. Validasi ----------
console.log('Validasi');
const salah = (ubah, cari, ket, produk = 'KARYA') =>
  ok(prosesIsian(produk, { ...dasar, ...ubah }, '2026-12-08').errors.some((e) => e.includes(cari)), ket);
salah({ tanggal_lahir: '2026-12-09' }, 'tidak boleh di masa depan', 'tanggal lahir di masa depan ditolak');
salah({ tanggal_mulai_bekerja: '2027-01-01' }, 'tidak boleh di masa depan', 'tanggal mulai bekerja di masa depan ditolak');
salah({ tanggal_mulai_bekerja: '1980-01-01' }, 'harus setelah Tanggal Lahir', 'mulai bekerja sebelum lahir ditolak');
salah({ angsuran_usulan: '0' }, 'Angsuran Sesuai Plafond yang Diusulkan minimal', 'angsuran 0 ditolak');
salah({ tanggal_lahir: '2026-02-30' }, 'tanggal tidak valid', 'tanggal tidak ada (30 Feb) ditolak');
salah({ uang_muka: '600000000' }, 'Uang Muka tidak boleh melebihi Harga Properti', 'uang muka melebihi harga properti ditolak', 'KPP');
eq(prosesIsian('KPP', { ...dasar, uang_muka: '600000000' }, '2026-12-08').errors.filter((e) => e.includes('Uang Muka')).length, 1, 'pesan uang muka tidak ganda');
eq(prosesIsian('KPP', { ...dasar, uang_muka: '500000000' }, '2026-12-08').errors.filter((e) => e.includes('Uang Muka')), [], 'uang muka sama dengan harga properti diterima');
eq(prosesIsian('KPP', { ...dasar, uang_muka: '100000000' }, '2026-12-08').turunan.persentase_uang_muka, 20, 'persentase uang muka dihitung otomatis');
salah({ status_perkawinan: 'Ngawur' }, 'pilihan tidak valid', 'pilihan di luar master ditolak');
salah({ tenor_bulan: '12,5' }, 'bilangan bulat', 'tenor desimal ditolak');
salah({ plafond: '' }, 'wajib diisi', 'plafond kosong ditolak');
salah({ tanggal_lahir: '2015-01-01' }, 'di bawah batas minimal', 'usia di bawah batas ditolak');
ok(!prosesIsian('PURNA', { ...dasar, payroll_bri: '' }, '2026-12-08').errors.length, 'isian produk lain tidak wajib');

// Batas tenor KPP: mana yang lebih dulu antara tenor maks dan (usia pensiun - usia)
const tenor = (kat, kerja, lahir, bulan) => prosesIsian('KPP', { ...dasar, jenis_pekerjaan: `KPR Perorangan ${kerja}`, tanggal_lahir: lahir, tenor_bulan: String(bulan) }, '2026-12-08').errors;
for (const [kat, kerja, lahir, maks, ket] of [
  ['Fixed Income', 'PNS/BUMN', '1996-01-01', 300, 'FI usia 30: 25 tahun'],
  ['Fixed Income', 'PNS/BUMN', '1976-01-01', 180, 'FI usia 50: sampai 65'],
  ['Non Fixed Income', 'Professional', '1996-01-01', 240, 'NFI profesional usia 30: 20 tahun'],
  ['Non Fixed Income', 'Professional', '1966-01-01', 120, 'NFI profesional usia 60: sampai 70'],
  ['Non Fixed Income', 'Wiraswasta', '1996-01-01', 240, 'NFI wiraswasta usia 30: 20 tahun'],
  ['Non Fixed Income', 'Wiraswasta', '1966-01-01', 60, 'NFI wiraswasta usia 60: sampai 65'],
]) ok(!tenor(kat, kerja, lahir, maks).length && tenor(kat, kerja, lahir, maks + 1).some((e) => e.includes('Jangka Waktu maksimal')), ket);
ok(tenor('Fixed Income', 'PNS/BUMN', '1960-01-01', 12).some((e) => e.includes('usia pensiun')), 'sudah mencapai usia pensiun ditolak');
for (const kerja of INPUT.isian.find((i) => i.id === 'jenis_pekerjaan').pilihan) {
  const harus = /Professional|Wiraswasta/.test(kerja) ? 'Non Fixed Income' : 'Fixed Income';
  eq(prosesIsian('KPP', { ...dasar, jenis_pekerjaan: kerja, kategori_penghasilan: 'diabaikan' }, '2026-12-08').turunan.kategori_penghasilan, harus, `${kerja} = ${harus}`);
}

// DIR & Repayment Capacity (hanya KPP Fixed Income)
const kpp = (ubah) => prosesIsian('KPP', { ...dasar, jenis_pekerjaan: 'KPR Perorangan PNS/BUMN', plafond: '100000000', ...ubah }, '2026-12-08');
const fi = (bersih) => kpp({ pendapatan_kotor: String(bersih + 2000000) }).turunan.dir_persen;
eq([fi(14999999), fi(15000000), fi(25000000), fi(25000001)], [50, 55, 55, 60], 'DIR Fixed Income di batas 15 jt dan 25 jt');
eq(kpp({}).turunan.maks_angsuran, 3000000, 'maks angsuran = 50% x gaji bersih 10 jt - eksisting 2 jt');
eq(kpp({ angsuran_usulan: '3000000' }).errors, [], 'angsuran sama dengan maks angsuran diterima');
eq(kpp({ angsuran_usulan: '9000000' }).errors, [], 'angsuran usulan tidak dibatasi (tanpa cap)');
eq(kpp({ angsuran_usulan: '5000000000' }).errors, [], 'angsuran usulan tanpa batas atas');
ok(kpp({ angsuran_eksisting: '12000000' }).errors.some((e) => e.includes('lebih kecil dari')), 'angsuran eksisting >= gaji kotor ditolak');
const nf = kpp({ jenis_pekerjaan: 'KPR Perorangan Wiraswasta', angsuran_usulan: '9000000' });
ok(!nf.errors.length && nf.turunan.maks_angsuran === undefined && nf.turunan.maks_plafond === undefined, 'Non Fixed Income tidak dihitung/dibatasi RPC');
ok(!prosesIsian('PURNA', { ...dasar, angsuran_usulan: '9000000' }, '2026-12-08').errors.length, 'cek RPC tidak berlaku di BRI Multiguna');

// Modul penilaian pendapatan & maksimal plafond (kriteria pengujian pemilik)
{
  const base = { pendapatan_kotor: '32000000', angsuran_eksisting: '2000000', tenor_bulan: '180', tenor_fix_bulan: '36', bunga_fixed: '6', bunga_float: '12', angsuran_usulan: '1000000' };
  const awal = kpp(base).turunan;
  eq(awal.tenor_float_bulan + 36, 180, 'tenor fixed + float = tenor total');
  const maks = kpp({ ...base, plafond: String(awal.maks_plafond) });
  ok(!maks.errors.length && maks.turunan.angsuran_penentu <= maks.turunan.maks_angsuran && Math.max(maks.turunan.dir_fixed, maks.turunan.dir_float) <= maks.turunan.dir_persen,
    'pada maks plafond: angsuran dan DIR penentu tidak melebihi batas');
  ok(kpp({ ...base, plafond: String(awal.maks_plafond + 1000000) }).errors.some((e) => e.includes('Melebihi Kapasitas')), 'maks plafond + 1 juta = Melebihi Kapasitas');
  ok(awal.maks_plafond % 1000000 === 0, 'maks plafond kelipatan 1 juta');
  // Hitungan pembanding: anuitas 100 jt, 12 bulan, 12% = 8.884.879
  const a = kpp({ ...base, tenor_bulan: '12', tenor_fix_bulan: '6', bunga_fixed: '12', bunga_float: '12' }).turunan;
  eq([a.angsuran_fixed, a.angsuran_float], [8884879, 8884879], 'anuitas cocok dengan hitungan pembanding');
  ok(kpp({ tenor_fix_bulan: '60' }).errors.some((e) => e.includes('harus lebih kecil dari Jangka Waktu')), 'masa fixed >= tenor total ditolak');
  ok(kpp({ angsuran_eksisting: '8000000', pendapatan_kotor: '12000000' }).errors.some((e) => e.includes('tidak memiliki kapasitas')), 'tanpa kapasitas angsuran ditolak');
}

eq(prosesIsian('KPP', { ...dasar, harga_properti: '300000000', plafond: '250000000' }, '2026-12-08').turunan.rasio_obyek_plafond, 120, 'rasio harga properti terhadap plafond');

for (const p of ['PURNA', 'PRAPURNA', 'KARYA']) {
  const e = (ubah) => prosesIsian(p, { ...dasar, ...ubah }, '2026-12-08').errors;
  ok(!e({ plafond: '1000000000', tenor_bulan: '180' }).length && e({ plafond: '1000000001' }).length === 1 && e({ tenor_bulan: '181' }).length === 1, `${p}: plafond maks 1 miliar, tenor maks 180 bulan`);
}
eq(prosesIsian('KPP', { ...dasar, plafond: '2000000000', tenor_bulan: '240' }, '2026-12-08').errors, [], 'batas BRI Multiguna tidak berlaku di KPP');

// ---------- 5. Skor tiap produk ----------
console.log('Skor (dummy)');
for (const p of publicConfig().produk) {
  const r = hitungSkor(p.kode, dasar, { tanggalAcuan: '2026-12-08' });
  ok(r.ok, `${p.kode.padEnd(9)} → ${r.ok ? `${r.hasil.total_score.toFixed(4)}  grade ${r.hasil.risk_grade}  ${r.hasil.hasil_putusan}` : r.errors}`);
  if (r.ok) eq(r.hasil.skor.map((s) => s.kode), DUMMY.produk.find((x) => x.kode === p.kode).variabel.map((v) => v.kode), `${p.kode} urutan skor = urutan variabel`);
}

// Urutan dropdown / bin pilihan tidak berpengaruh: skor dicocokkan berdasarkan nama pilihan.
const dibalik = structuredClone(DUMMY);
for (const p of dibalik.produk) for (const v of p.variabel) if (v.tipe === 'pilihan') v.bins.reverse();
eq(cekParameter(dibalik), [], 'bin pilihan boleh ditulis dalam urutan apa pun');
for (const p of publicConfig().produk) {
  const total = (model) => hitungSkor(p.kode, dasar, { tanggalAcuan: '2026-12-08', model }).hasil.total_score;
  eq(total(dibalik), total(DUMMY), `${p.kode} total sama walau urutan bin pilihan dibalik`);
}

// ---------- 6. Log 22 kolom ----------
console.log('Log');
eq(KOLOM_LOG.length, 22, 'jumlah kolom log');
{
  const url = process.env.POWER_AUTOMATE_URL;
  delete process.env.POWER_AUTOMATE_URL; // tes tidak boleh mengirim ke Excel
  const ke = async (pn_rm, nik, kode_produk) => (await simpanLog({ pn_rm, nik, kode_produk })).perhitungan_ke;
  eq([await ke('111111', 'N-UJI', 'KPP'), await ke('111111', 'N-UJI', 'KPP'), await ke('222222', 'N-UJI', 'KPP'), await ke('111111', 'N-UJI', 'PURNA'), await ke('111111', 'N-LAIN', 'KPP')],
    [1, 2, 3, 1, 1], 'perhitungan ke-n per NIK + produk (RM tidak berpengaruh)');

  const satu = await simpanLog({ pn_rm: '1', nik: 'N-ID', kode_produk: 'KPP' });
  const dua = await simpanLog({ pn_rm: '1', nik: 'N-ID', kode_produk: 'KPP' });
  ok(/^CRS-KPP-\d{8}-\d{6}-[0-9A-F]{4}$/.test(satu.id_perhitungan) && !satu.id_perhitungan.includes('N-ID'), 'format ID: tanggal, jam, acak; tanpa NIK');

  // Balasan flow dipakai sebagai perhitungan ke-n; balasan kosong/gagal tidak menghalangi.
  const asli = globalThis.fetch;
  process.env.POWER_AUTOMATE_URL = 'https://contoh.invalid';
  const kirim = async (balas) => { globalThis.fetch = balas; return (await simpanLog({ nik: 'N-FLOW', kode_produk: 'KPP' })).perhitungan_ke; };
  eq(await kirim(async () => new Response('{"perhitungan_ke":7}', { status: 200 })), 7, 'perhitungan ke-n diambil dari balasan flow');
  eq(await kirim(async () => new Response(null, { status: 202 })), 8, 'flow tanpa balasan: lanjut dari angka terakhir');
  const log = console.error; console.error = () => {};
  eq(await kirim(async () => { throw new Error('putus'); }), 9, 'flow gagal: tetap jalan');
  console.error = log;
  // Excel terlambat membaca baris baru: flow selalu menghitung 10, tapi memakai angka kiriman aplikasi kalau lebih besar.
  const flowTerlambat = async (_u, o) => new Response(JSON.stringify({ perhitungan_ke: Math.max(10, JSON.parse(o.body).perhitungan_ke) }), { status: 200 });
  const urut = [];
  for (let i = 0; i < 3; i++) urut.push(await (async () => { globalThis.fetch = flowTerlambat; return (await simpanLog({ nik: 'N-LAMBAT', kode_produk: 'PURNA' })).perhitungan_ke; })());
  eq(urut, [10, 11, 12], 'baris baru belum terbaca Excel: angka tetap naik');
  globalThis.fetch = asli;
  delete process.env.POWER_AUTOMATE_URL;
  if (url) process.env.POWER_AUTOMATE_URL = url;
}
const baris = barisPowerAutomate({ id_perhitungan: 'X', detail: { a: 1 }, ekstra: 'tidak dikirim' });
eq(Object.keys(baris), KOLOM_LOG, 'Power Automate menerima tepat 22 kolom, urutan sama');
eq(baris.detail, '{"a":1}', 'detail dikirim sebagai teks JSON');

// ---------- Data unit kerja ----------
const U = JSON.parse(readFileSync(new URL('../public/uker.json', import.meta.url), 'utf8'));
ok(Object.values(U.unit).every(([nama, induk]) => nama && induk.length && induk.every(([c, w]) => U.cabang[c] && U.wilayah[w])), 'uker.json: setiap unit punya cabang & wilayah yang dikenal');

// ---------- 7. Pengaman MODEL_JSON & production lewat /api/score ----------
console.log('API');
const { default: score } = await import('../api/score.js');
const panggil = async (body) => {
  const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = JSON.parse(b); } };
  await score({ method: 'POST', body }, res);
  return res;
};
const body = (kode_produk) => ({
  kode_produk, isian: dasar,
  pemrakarsa: { nama_rm: 'Uji', pn_rm: '123456', hp_rm: '081234567890', unit_kerja: 'U', kantor_cabang: 'C', kantor_wilayah: 'W' },
  debitur: { nama_debitur: 'Debitur Uji', nik: '3171000000000001', cif: 'C1', hp_debitur: '081234567891' },
});
const errLama = console.error; const logErr = []; console.error = (...a) => logErr.push(a.join(' '));
try {
  for (const p of ['PURNA', 'PRAPURNA', 'KARYA', 'KPP']) {
    const r = await panggil(body(p));
    ok(r.statusCode === 200 && r.body.pdf_base64?.startsWith('JVBER'), `${p}: /api/score menghasilkan PDF`);
    ok(!/"skor"|"bins"/.test(JSON.stringify({ ...r.body, pdf_base64: '' })), `${p}: respons tidak memuat skor`);
  }

  process.env.MODEL_JSON = '{ rusak'; resetModel();
  let r = await panggil(body('KARYA'));
  ok(r.statusCode === 503 && r.body.errors[0] === 'Konfigurasi model bermasalah, hubungi pengelola.', 'MODEL_JSON tidak valid → ditolak, tanpa fallback ke dummy');

  process.env.MODEL_JSON = readFileSync(new URL('../model/parameter.template.json', import.meta.url), 'utf8'); resetModel();
  r = await panggil(body('KARYA'));
  ok(r.statusCode === 503, 'MODEL_JSON gagal pengecekan (template kosong) → ditolak');
  ok(!logErr.join('\n').includes('3171000000000001') && !logErr.join('\n').includes('Debitur Uji'), 'log error server tanpa data debitur');

  delete process.env.MODEL_JSON; resetModel();
  process.env.VERCEL_ENV = 'production';
  r = await panggil(body('KARYA'));
  ok(r.statusCode === 503, 'production + model dummy → ditolak');

  process.env.MODEL_JSON = JSON.stringify(DUMMY); resetModel();
  const mm = muatModel();
  if (belumPilihan.length) ok(!mm.ok && mm.errors.every((e) => e.startsWith('input.json')), 'MODEL_JSON ditolak selama dropdown input.json belum diisi (hanya karena itu)');
  else ok(mm.ok && mm.sumber === 'env', 'MODEL_JSON valid dimuat dari env');
  r = await panggil(body('KARYA'));
  ok(r.statusCode === 503, 'production + MODEL_JSON dengan versi_model "DUMMY…" → ditolak');
} finally {
  console.error = errLama;
  delete process.env.MODEL_JSON; delete process.env.VERCEL_ENV; resetModel();
}

console.log(gagal ? `\n✗ ${gagal} tes gagal` : '\n✓ Semua tes lolos');
if (gagal) process.exitCode = 1;
