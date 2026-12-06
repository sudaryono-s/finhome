// Format angka dan tanggal gaya Indonesia. Murni, diuji dengan Node.

export function rupiah(n) {
  const v = Math.round(Number(n) || 0);
  const s = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '−' : '') + 'Rp ' + s;
}

/** Ringkas: 1.250.000 → "1,25 jt"; 2.500.000.000 → "2,5 M". */
export function ringkas(n) {
  const v = Number(n) || 0;
  const a = Math.abs(v);
  const f = (x) => x.toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
  const t = a >= 1e9 ? f(a / 1e9) + ' M' : a >= 1e6 ? f(a / 1e6) + ' jt' : a >= 1e3 ? f(a / 1e3) + ' rb' : String(a);
  return (v < 0 ? '−' : '') + t;
}

/** "1.250.000" / "1250000" / "1,250,000" → 1250000. Desimal tidak diterima (rupiah bulat). */
export function bacaNominal(teks) {
  const s = String(teks || '').replace(/[^\d]/g, '');
  return s ? Number(s) : 0;
}

export function hariIni(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function tanggalPendek(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
}
