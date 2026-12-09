// Panggilan ke server Apps Script. POST text/plain supaya browser tidak mengirim preflight CORS.
import { API_URL, MODE_TIRUAN } from './config.js';

export class GalatJaringan extends Error {}

const BATAS_MS = 45000;

export async function panggil(aksi, data = {}, token = '') {
  if (MODE_TIRUAN) return tiruan(aksi, data, token);
  let res;
  // Batas waktu: saat jaringan baru pulih, fetch bisa menggantung tanpa akhir dan menahan sinkron berikutnya.
  const henti = new AbortController();
  const jam = setTimeout(() => henti.abort(), BATAS_MS);
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ aksi, token, data }),
      redirect: 'follow',
      signal: henti.signal,
    });
  } catch (e) {
    throw new GalatJaringan(henti.signal.aborted ? 'Server terlalu lama menjawab' : 'Tidak ada koneksi ke server');
  } finally {
    clearTimeout(jam);
  }
  if (!res.ok) throw new GalatJaringan('Server menjawab ' + res.status);
  try {
    return await res.json();
  } catch {
    throw new GalatJaringan('Jawaban server tidak terbaca');
  }
}

// ---------- Mode tiruan (?tiruan=1): server palsu di memori untuk uji di laptop ----------

// Status tiruan disimpan di localStorage agar tahan reload (hanya di mode tiruan).
const KUNCI_T = 'finhome-tiruan';
const MULAI_TIRUAN = '2026-12-01';
const T = Object.assign({ perangkat: null, jurnal: [], saldo: [], urut: 0 }, JSON.parse(localStorage.getItem(KUNCI_T) || '{}'), { coa: null });
const simpanT = () => localStorage.setItem(KUNCI_T, JSON.stringify({ ...T, coa: undefined }));

async function muatCoaTiruan() {
  if (T.coa) return T.coa;
  // Saat uji lokal, folder repo dilayani dari akar sehingga seed COA bisa dibaca.
  const r = await fetch('../db/seed/coa.json');
  const s = await r.json();
  T.coa = s.accounts.map((a) => ({ kode: a.code, nama: a.name, kelompok: a.group, sub: a.subgroup, normal: a.normal_balance, status: a.status, ket: a.description || '' }));
  return T.coa;
}

/** Transfer dalam perjalanan tiruan (logika sama dengan ringkasTransit di server). */
function transitTiruan() {
  const per = {};
  for (const j of T.jurnal) {
    if ((j.status || 'posting') === 'draf') continue;
    for (const b of j.baris) {
      if (b.tag_jenis !== 'transfer' || !b.tag_nilai || b.akun.slice(3) !== '1190') continue;
      const t = (per[b.tag_nilai] ||= { kode: b.tag_nilai, tujuan: '', asal: '', nominal: 0, sisa: 0, tanggal: '', keterangan: '' });
      t.sisa += b.debit - b.kredit;
      const ke = /^ke:(.+)$/.exec(b.catatan || '');
      if (ke && b.debit > 0 && !j.id_pembalik) {
        t.tujuan = ke[1]; t.nominal += b.debit;
        if (!t.tanggal || j.tanggal < t.tanggal) { t.tanggal = j.tanggal; t.keterangan = j.keterangan || ''; }
      }
    }
  }
  return Object.values(per).filter((t) => t.sisa !== 0).sort((a, b) => (a.tanggal < b.tanggal ? -1 : 1));
}

/** Produk investasi tiruan + posisi dari jurnal (logika sama dengan ringkasInvestasi di server). */
function investasiTiruan() {
  const pos = {};
  for (const j of T.jurnal) {
    if ((j.status || 'posting') === 'draf') continue;
    for (const b of j.baris) {
      if (b.tag_jenis !== 'investasi' || !b.tag_nilai) continue;
      const p = (pos[b.tag_nilai] ||= { qty: 0, biaya: 0, laba: 0, dividen: 0 });
      const akun = b.akun.slice(3);
      const q = Number((/qty:([\d.]+)/.exec(b.catatan || '') || [])[1] || 0);
      if (['1310', '1321', '1322'].includes(akun)) { p.qty += (b.debit > 0 ? 1 : -1) * q; p.biaya += b.debit - b.kredit; }
      else if (['4322', '4323', '4324'].includes(akun)) p.laba += b.kredit - b.debit;
      else if (akun === '4321') p.dividen += b.kredit - b.debit;
    }
  }
  for (const p of Object.values(pos)) p.qty = Math.round(p.qty * 10000) / 10000;
  return (T.investasi || []).map((x) => ({ harga_pasar: 0, tgl_harga: '', catatan: '', ...x, posisi: pos[x.id] || { qty: 0, biaya: 0, laba: 0, dividen: 0 } }));
}

/** Trip tiruan + angka dari jurnal bertanda trip (logika sama dengan ringkasTrip di server). */
function tripTiruan() {
  const angka = {};
  for (const j of T.jurnal) {
    const st = j.id_pembalik ? 'pembalik' : (j.status || 'posting');
    for (const b of j.baris) {
      if (b.tag_jenis !== 'trip' || !b.tag_nilai) continue;
      const t = (angka[b.tag_nilai] ||= { panjar: 0, panjarSisa: 0, biaya: 0, sppd: 0, piutang: 0, hasil: 0 });
      const akun = b.akun.slice(3);
      if (akun === '2230') { if (st === 'posting') t.panjar += b.kredit; t.panjarSisa += b.kredit - b.debit; }
      else if (akun === '1250') t.piutang += b.debit - b.kredit;
      else if (akun === '4150' || akun === '4160') t.sppd += b.kredit - b.debit;
      else if (akun[0] === '5' || akun[0] === '6') t.biaya += b.debit - b.kredit;
    }
  }
  for (const t of Object.values(angka)) t.hasil = t.sppd - t.biaya;
  return (T.trip || []).map((t) => ({ status: 'berjalan', ...t, angka: angka[t.kode_trip] || { panjar: 0, panjarSisa: 0, biaya: 0, sppd: 0, piutang: 0, hasil: 0 } }))
    .sort((a, b) => b.berangkat.localeCompare(a.berangkat));
}

async function tiruan(aksi, data, token) {
  await new Promise((r) => setTimeout(r, 250));
  // Uji offline tanpa mematikan jaringan: localStorage['finhome-tiruan-offline'] = '1'.
  if (localStorage.getItem('finhome-tiruan-offline') === '1') throw new GalatJaringan('Tidak ada koneksi ke server (tiruan)');
  if (aksi === 'ping') return { ok: true, versi: 'tiruan', waktu: new Date().toISOString() };
  if (aksi === 'daftar') {
    T.perangkat = { token: 'tiruan-' + crypto.randomUUID(), email: data.email, status: 'aktif' };
    simpanT();
    return { ok: true, id: 'P-tiruan', token: T.perangkat.token, status: 'menunggu' };
  }
  // Lupa PIN tiruan: kode selalu 246810 (tidak ada email sungguhan).
  if (aksi === 'lupaPin') return { ok: true, pesan: 'TIRUAN: kode reset 246810 (di server asli dikirim ke ' + data.email + ').' };
  if (aksi === 'resetPin') {
    if (data.kode !== '246810') return { ok: false, galat: 'Kode salah' };
    T.perangkat.token = 'tiruan-' + crypto.randomUUID();
    simpanT();
    return { ok: true, token: T.perangkat.token };
  }
  if (!T.perangkat || token !== T.perangkat.token) return { ok: false, galat: 'Perangkat tidak dikenal' };
  const user = { email: T.perangkat.email, nama: 'Ayah', peran: 'Admin', entitas: ['10', '20', '30'] };
  if (aksi === 'status') return { ok: true, user };
  if (aksi === 'bootstrap') {
    const coa = await muatCoaTiruan();
    const rekening = coa.filter((a) => a.sub === 'Kas & bank' && !/-1190$/.test(a.kode))
      .map((a, i) => ({ akun: a.kode, label: a.nama, entitas: a.kode.slice(0, 2), urutan: i + 1 }));
    const periode = ['2026-12', ...Array.from({ length: 12 }, (_, i) => '2027-' + String(i + 1).padStart(2, '0'))].map((p) => ({ periode: p, status: 'buka' }));
    return { ok: true, versi: 'tiruan', user, coa, rekening, setting: { mulai_buku: MULAI_TIRUAN }, periode, saldo: T.saldo, pinjaman: T.pinjaman || [], trip: tripTiruan(), investasi: investasiTiruan(), transit: transitTiruan() };
  }
  const coa = await muatCoaTiruan();
  const normal = Object.fromEntries(coa.map((a) => [a.kode, a.normal]));
  const tanda = (akun) => (normal[akun] === 'Kredit' ? -1 : 1);
  const posting = (j) => {
    const ada = T.jurnal.find((x) => x.client_id === j.client_id);
    if (ada) return { ok: true, ulang: true, jurnal: [{ id: ada.id, status: 'posting' }] };
    const d = j.baris.reduce((s, b) => s + b.debit, 0), k = j.baris.reduce((s, b) => s + b.kredit, 0);
    if (d !== k) return { ok: false, galat: ['Tidak seimbang: debit ' + d + ' ≠ kredit ' + k] };
    if (j.tanggal < MULAI_TIRUAN) return { ok: false, galat: ['Tanggal sebelum mulai buku ' + MULAI_TIRUAN] };
    const id = 'J-' + j.tanggal.replace(/-/g, '') + '-' + String(++T.urut).padStart(4, '0');
    T.jurnal.push({ ...j, id, status: 'posting', dibuat_oleh: user.email });
    const p = j.tanggal.slice(0, 7);
    for (const b of j.baris) {
      let r = T.saldo.find((x) => x[0] === p && x[1] === b.akun);
      if (!r) { r = [p, b.akun, 0, 0, 0]; T.saldo.push(r); }
      r[2] += b.debit; r[3] += b.kredit;
      r[4] += (b.debit - b.kredit) * tanda(b.akun);
    }
    simpanT();
    return { ok: true, jurnal: [{ id, status: 'posting', client_id: j.client_id }] };
  };
  if (aksi === 'postJurnal') return posting(data.jurnal);
  if (aksi === 'dinas') return { ok: true, trip: tripTiruan() };
  if (aksi === 'investasi') return { ok: true, investasi: investasiTiruan() };
  if (aksi === 'transit') return { ok: true, transit: transitTiruan() };
  if (aksi === 'simpanProduk') {
    if (!data.id || !data.nama) return { ok: false, galat: ['ID dan nama produk wajib'] };
    const akun = { emas: '10-1310', reksadana: '10-1321', saham: '10-1322' }[data.jenis];
    const satuan = { emas: 'gram', reksadana: 'unit', saham: 'lot' }[data.jenis];
    T.investasi = [...(T.investasi || []).filter((x) => x.id !== data.id), { ...data, kode_akun: akun, satuan }];
    simpanT();
    return { ok: true, investasi: investasiTiruan() };
  }
  if (aksi === 'simpanTrip') {
    if (!data.kode_trip || !data.tujuan) return { ok: false, galat: ['Kode trip dan tujuan wajib'] };
    T.trip = [...(T.trip || []).filter((x) => x.kode_trip !== data.kode_trip), { ...data }];
    simpanT();
    return { ok: true, trip: tripTiruan() };
  }
  if (aksi === 'simpanJadwalPinjaman') {
    if (!(data.jatuh_tempo_hari >= 1 && data.jatuh_tempo_hari <= 28)) return { ok: false, galat: ['Tanggal jatuh tempo harus 1–28'] };
    const baru = { id: 'PJ-' + data.kode_akun, jenis: data.kode_akun[3] === '1' ? 'piutang' : 'utang', ...data };
    T.pinjaman = [...(T.pinjaman || []).filter((x) => x.kode_akun !== data.kode_akun), baru];
    simpanT();
    return { ok: true, pinjaman: T.pinjaman };
  }
  if (aksi === 'batalJurnal') {
    const a = T.jurnal.find((x) => x.id === data.id);
    if (!a || a.status !== 'posting') return { ok: false, galat: ['Hanya jurnal berstatus posting yang bisa dibatalkan'] };
    const r = posting({
      client_id: data.client_id, tanggal: data.tanggal, entitas: a.entitas, jenis: 'batal', keterangan: 'Batal: ' + (a.keterangan || a.id), id_pembalik: a.id,
      baris: a.baris.map((b) => ({ ...b, debit: b.kredit, kredit: b.debit })),
    });
    if (r.ok) { a.status = 'batal'; simpanT(); }
    return r;
  }
  if (aksi === 'riwayat') {
    const nama = Object.fromEntries(coa.map((a) => [a.kode, a.nama]));
    const q = String(data.cari || '').toLowerCase();
    const xs = T.jurnal
      .filter((j) => j.entitas === data.entitas && (!data.bulan || j.tanggal.slice(0, 7) === data.bulan))
      .filter((j) => !q || [j.id, j.keterangan, ...j.baris.map((b) => b.akun + ' ' + nama[b.akun] + ' ' + (b.tag_nilai || ''))].join(' ').toLowerCase().includes(q))
      .map((j) => ({ status: 'posting', dibuat_oleh: user.email, id_pembalik: '', ...j }))
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.id.localeCompare(a.id));
    return { ok: true, jurnal: xs };
  }
  if (aksi === 'mutasi') {
    let saldo = 0;
    const baris = [];
    for (const j of [...T.jurnal].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.id.localeCompare(b.id))) {
      for (const b of j.baris) {
        if (b.akun !== data.akun || j.tanggal.slice(0, 7) > data.bulan) continue;
        saldo += (b.debit - b.kredit) * tanda(b.akun);
        if (j.tanggal.slice(0, 7) === data.bulan) baris.push({ id: j.id, tanggal: j.tanggal, keterangan: j.keterangan, status: j.status || 'posting', debit: b.debit, kredit: b.kredit, saldo });
      }
    }
    const awal = baris.length ? baris[0].saldo - (baris[0].debit - baris[0].kredit) * tanda(data.akun) : saldo;
    return { ok: true, akun: data.akun, bulan: data.bulan, awal, akhir: saldo, baris };
  }
  return { ok: false, galat: 'Aksi tiruan belum ada: ' + aksi };
}
