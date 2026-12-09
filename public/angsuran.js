// Penilaian pendapatan debitur & maksimal plafond (KPP), metode anuitas.
// Dipakai bersama oleh server (lib/model.js) dan browser, supaya hasilnya selalu sama. Tidak memuat rahasia.

/** Angsuran bulanan anuitas. r = bunga per bulan, n = jumlah bulan. */
export const anuitas = (pokok, r, n) => (pokok * r) / (1 - (1 + r) ** -n);

/** Angsuran masa fixed dan masa float untuk satu plafond. */
export function angsuranDuaMasa(plafond, tenor, tenorFix, bungaFix, bungaFloat) {
  const rFix = bungaFix / 100 / 12, rFloat = bungaFloat / 100 / 12;
  const fixed = anuitas(plafond, rFix, tenor);
  const naik = (1 + rFix) ** tenorFix;
  const sisaPokok = plafond * naik - (fixed * (naik - 1)) / rFix;
  return { fixed, sisaPokok, float: anuitas(sisaPokok, rFloat, tenor - tenorFix) };
}

/**
 * @returns null kalau isian belum lengkap/tidak valid; { tanpaKapasitas, maksAngsuran } kalau tidak ada kapasitas;
 *          selain itu rincian angsuran, DIR, dan maksimal plafond.
 */
export function analisisPlafond({ penghasilan, eksisting, plafond, tenor, tenorFix, bungaFix, bungaFloat, dirPersen, pembulatan }) {
  const positif = [penghasilan, plafond, tenor, tenorFix, bungaFix, bungaFloat, dirPersen].every((x) => Number.isFinite(x) && x > 0);
  if (!positif || !Number.isFinite(eksisting) || eksisting < 0 || tenorFix >= tenor) return null;
  const maksAngsuran = Math.floor((penghasilan * dirPersen) / 100) - eksisting;
  if (maksAngsuran <= 0) return { tanpaKapasitas: true, maksAngsuran };

  const hitung = (p) => angsuranDuaMasa(p, tenor, tenorFix, bungaFix, bungaFloat);
  const satu = hitung(1);
  const maksPlafond = Math.floor(maksAngsuran / Math.max(satu.fixed, satu.float) / pembulatan) * pembulatan;
  const usul = hitung(plafond), diMaks = hitung(maksPlafond);
  const penentu = Math.max(usul.fixed, usul.float);
  const dir = (angsuran) => ((angsuran + eksisting) * 100) / penghasilan;
  return {
    tanpaKapasitas: false,
    maksAngsuran,
    maksPlafond,
    angsuranFixed: usul.fixed,
    angsuranFloat: usul.float,
    angsuranPenentu: penentu,
    tenorFloat: tenor - tenorFix,
    dirFixed: dir(usul.fixed),
    dirFloat: dir(usul.float),
    angsuranFixedMaks: diMaks.fixed,
    angsuranFloatMaks: diMaks.float,
    melebihi: penentu > maksAngsuran + 0.005,
    selisih: Math.max(0, penentu - maksAngsuran),
  };
}
