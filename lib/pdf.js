// Membuat PDF hasil CRS di server (tidak bisa dimanipulasi dari browser).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const BIRU = rgb(0.043, 0.306, 0.635);
const BIRU_JUDUL = rgb(0.09, 0.33, 0.6);
const GARIS = rgb(0.47, 0.71, 0.86);
const ABU = rgb(0.33, 0.33, 0.33);
const HITAM = rgb(0.1, 0.1, 0.1);
const HIJAU = rgb(0.1, 0.45, 0.2);
const MERAH = rgb(0.75, 0.12, 0.12);

export const fmtRp = (n) => 'Rp ' + Number(n).toLocaleString('id-ID', { maximumFractionDigits: 0 });
export const fmtSkor = (n) => Number(n).toLocaleString('id-ID', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
export function fmtTanggal(d, jam = false) {
  const opt = { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' };
  if (jam) Object.assign(opt, { hour: '2-digit', minute: '2-digit', hour12: false });
  return new Intl.DateTimeFormat('id-ID', opt).format(d) + (jam ? ' WIB' : '');
}

export const fmtPersen = (n) => Number(n).toLocaleString('id-ID', { maximumFractionDigits: 4 }) + '%';

export async function buatPdf({ pemrakarsa, debitur, kredit, hasil, saved, waktu }) {
  const doc = await PDFDocument.create();
  doc.setTitle(`CRS ${saved.id_perhitungan}`);
  doc.setCreator('CRS Darurat Produk Konsumer');
  const page = doc.addPage([595.28, 841.89]);
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = page.getWidth();
  const H = page.getHeight();
  const L = 56, VAL_X = 270, R = W - 56;

  const safe = (t, f) => {
    let s = String(t ?? '-');
    try { f.encodeText(s); return s; } catch { return s.replace(/[^\x20-\x7E -ÿ]/g, '?'); }
  };
  const text = (t, x, y, { f = reg, size = 11, color = HITAM } = {}) => page.drawText(safe(t, f), { x, y, size, font: f, color });

  // Header
  page.drawRectangle({ x: 0, y: H - 118, width: W, height: 118, color: BIRU });
  text('Credit Risk Scoring Produk Konsumer', L, H - 60, { f: bold, size: 22, color: rgb(1, 1, 1) });
  text(`Dibuat ${fmtTanggal(waktu, true)}`, L, H - 84, { size: 11, color: rgb(0.9, 0.93, 1) });
  text(`ID: ${saved.id_perhitungan}`, L, H - 101, { size: 9, color: rgb(0.8, 0.86, 0.97) });

  let y = H - 160;
  const section = (judul) => {
    text(judul, L, y, { f: bold, size: 14, color: BIRU_JUDUL });
    y -= 8;
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 1.2, color: GARIS });
    y -= 20;
  };
  const baris = (label, nilai, opt = {}) => {
    text(label, L, y, { size: 11, color: ABU });
    text(nilai, VAL_X, y, { f: bold, size: 11, color: opt.color || HITAM });
    y -= 17;
  };

  section('Data Pemrakarsa');
  baris('Nama RM', pemrakarsa.nama_rm);
  baris('PN RM', pemrakarsa.pn_rm);
  baris('Nomor HP RM', pemrakarsa.hp_rm);
  baris('Nama Unit Kerja', pemrakarsa.unit_kerja);
  baris('Kantor Cabang', pemrakarsa.kantor_cabang);
  baris('Kantor Wilayah', pemrakarsa.kantor_wilayah);
  y -= 12;

  section('Data Debitur');
  baris('Nama Debitur', debitur.nama_debitur);
  baris('NIK Debitur', debitur.nik);
  baris('CIF', debitur.cif);
  baris('Nomor HP Debitur', debitur.hp_debitur);
  baris('Produk Pinjaman', hasil.nama_produk);
  y -= 12;

  section('Data Kredit');
  baris('Plafond yang Diusulkan', fmtRp(kredit.plafond));
  baris('Jangka Waktu', `${kredit.tenor_bulan} bulan`);
  if (kredit.bunga_fixed !== undefined) {
    baris('Suku Bunga Fixed Rate', `${fmtPersen(kredit.bunga_fixed)} per tahun (${kredit.tenor_fix_bulan} bulan)`);
    baris('Suku Bunga Floating Rate', `${fmtPersen(kredit.bunga_float)} per tahun (${kredit.tenor_bulan - kredit.tenor_fix_bulan} bulan)`);
  } else {
    baris('Suku Bunga', `${fmtPersen(kredit.suku_bunga)} per tahun`);
  }
  baris('Angsuran Sesuai Plafond yang Diusulkan', fmtRp(kredit.angsuran_usulan));
  const t = hasil.turunan || {};
  if (t.maks_plafond !== undefined) {
    baris('Angsuran Masa Fixed / Float', `${fmtRp(t.angsuran_fixed)} / ${fmtRp(t.angsuran_float)}`);
    baris('Maksimal Angsuran / Plafond', `${fmtRp(t.maks_angsuran)} / ${fmtRp(t.maks_plafond)}`);
  }
  y -= 12;

  section('Hasil Perhitungan CRS');
  baris('Total Score', fmtSkor(hasil.total_score));
  baris('Risk Grade', hasil.risk_grade);
  baris('Deskripsi Risiko', hasil.deskripsi_risiko);
  baris('Hasil Putusan', hasil.hasil_putusan, { color: hasil.lanjut ? HIJAU : MERAH });
  baris('Perhitungan', `ke-${saved.perhitungan_ke}`);
  y -= 26;

  // Pernyataan (dibungkus per kata)
  const pernyataan = 'Menyatakan dengan sesungguhnya bahwa saya melakukan pengisian data dengan sebenar-benarnya dan apabila dikemudian hari pernyataan saya ini tidak benar maka saya bersedia mempertanggungjawabkannya.';
  const maxW = R - L;
  let line = '';
  for (const w of pernyataan.split(' ')) {
    const coba = line ? line + ' ' + w : w;
    if (reg.widthOfTextAtSize(coba, 10.5) > maxW) { text(line, L, y, { size: 10.5 }); y -= 15; line = w; } else line = coba;
  }
  if (line) { text(line, L, y, { size: 10.5 }); y -= 15; }

  // Footer
  page.drawLine({ start: { x: L, y: 50 }, end: { x: R, y: 50 }, thickness: 0.5, color: GARIS });
  text(`Model ${hasil.nama_produk} ${hasil.versi_model}  |  ${saved.id_perhitungan}`, L, 36, { size: 8, color: ABU });

  return Buffer.from(await doc.save());
}
