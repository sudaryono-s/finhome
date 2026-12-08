// Menyusun jurnal dari form sederhana (Masuk / Keluar / Pindah) dan menghitung saldo. Murni, diuji dengan Node.

export const NAMA_ENTITAS = { '10': 'Keluarga', '20': 'Pertanian', '30': 'Laundry' };

const kelompok = (kode) => String(kode).slice(3, 4);

export function isRekening(akun) {
  return akun.sub === 'Kas & bank' && !/-1190$/.test(akun.kode);
}

/**
 * Pilihan kategori untuk form, urut sesuai jenis:
 * masuk → pendapatan (4) dulu, lalu kewajiban (2), aset non-kas (1), ekuitas (3);
 * keluar → biaya (5, 6, 7) dulu, lalu aset non-kas (1), kewajiban (2).
 */
export function kategoriUntuk(coa, entitas, jenis) {
  const urut = jenis === 'masuk' ? ['4', '7', '2', '1', '3'] : ['5', '6', '7', '1', '2'];
  return coa
    .filter((a) => a.kode.startsWith(entitas + '-') && a.status !== 'Hapus' && a.sub !== 'Kas & bank')
    .filter((a) => urut.includes(kelompok(a.kode)))
    .sort((a, b) => urut.indexOf(kelompok(a.kode)) - urut.indexOf(kelompok(b.kode)) || a.kode.localeCompare(b.kode));
}

export const AKUN_TRANSIT = '-1190';
export const AKUN_BIAYA_TRANSFER = '-5920';

/** Kode transfer dalam perjalanan: TF-YYMMDD-XXXX (dari client_id). */
export function kodeTransfer(tanggal, clientId) {
  return 'TF-' + String(tanggal || '').replace(/-/g, '').slice(2, 8) + '-' + String(clientId || '').replace(/[^0-9a-z]/gi, '').slice(0, 4).toUpperCase();
}

/**
 * Dana transfer sudah masuk ke rekening tujuan: D tujuan, K 1190 (tanda transfer sama).
 * f = { t: { kode, tujuan, sisa, tanggal }, tanggal, client_id }
 */
export function buatJurnalTiba(f) {
  const t = f.t || {};
  const g = [];
  if (!t.kode || !(t.sisa > 0)) g.push('Transfer tidak dalam perjalanan');
  if (!t.tujuan) g.push('Rekening tujuan tidak diketahui');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f.tanggal || ''))) g.push('Isi tanggal');
  else if (t.tanggal && f.tanggal < t.tanggal) g.push('Tanggal masuk sebelum tanggal kirim');
  if (g.length) return { galat: g };
  const ent = String(t.tujuan).slice(0, 2);
  const tag = { tag_jenis: 'transfer', tag_nilai: t.kode };
  return {
    jurnal: {
      client_id: f.client_id, tanggal: f.tanggal, entitas: ent, jenis: 'pindah',
      keterangan: 'Dana masuk ' + t.kode,
      baris: [{ akun: t.tujuan, debit: t.sisa, kredit: 0, ...tag }, { akun: ent + AKUN_TRANSIT, debit: 0, kredit: t.sisa, ...tag }],
    },
  };
}

/**
 * Transfer dalam perjalanan terkini: daftar dari server ditambah jurnal di antrean HP
 * (baris 1190 bertanda transfer). Mengembalikan yang sisanya ≠ 0, terlama dulu.
 */
export function transitKini(serverList = [], antreanJurnal = []) {
  const per = new Map((serverList || []).map((t) => [t.kode, { ...t }]));
  for (const j of antreanJurnal) {
    for (const b of j?.baris || []) {
      if (b.tag_jenis !== 'transfer' || !b.tag_nilai || !String(b.akun).endsWith(AKUN_TRANSIT)) continue;
      const t = per.get(b.tag_nilai) || { kode: b.tag_nilai, tujuan: '', nominal: 0, sisa: 0, tanggal: j.tanggal, keterangan: j.keterangan || '' };
      t.sisa += (b.debit || 0) - (b.kredit || 0);
      const ke = /^ke:(.+)$/.exec(b.catatan || '');
      if (ke && b.debit > 0 && !t.tujuan) { t.tujuan = ke[1]; t.nominal += b.debit; }
      per.set(b.tag_nilai, t);
    }
  }
  return [...per.values()].filter((t) => t.sisa !== 0).sort((a, b) => (a.tanggal < b.tanggal ? -1 : 1));
}

/** f = { jenis: 'masuk'|'keluar'|'pindah', entitas, tanggal, kategori, rekening, rekening_tujuan,
 *       nominal, keterangan, tag_jenis, tag_nilai, client_id, biaya, beda_hari }
 * Pindah: biaya transfer ke 5920; beda_hari = dana lewat 1190 (Dana dalam Perjalanan).
 * Mengembalikan { jurnal } atau { galat: [...] }.
 */
export function buatJurnal(f) {
  const g = [];
  const n = Number(f.nominal);
  if (!Number.isInteger(n) || n <= 0) g.push('Nominal harus lebih dari 0');
  if (!f.rekening) g.push('Pilih rekening');
  if (f.jenis === 'pindah') {
    if (!f.rekening_tujuan) g.push('Pilih rekening tujuan');
    else if (f.rekening_tujuan === f.rekening) g.push('Rekening asal dan tujuan sama');
  } else if (!f.kategori) g.push('Pilih kategori');
  if (!['masuk', 'keluar', 'pindah'].includes(f.jenis)) g.push('Jenis tidak dikenal');
  if (f.tag_jenis && !String(f.tag_nilai || '').trim()) g.push('Isi tanda (atau pilih Tidak ada)');
  const fee = f.jenis === 'pindah' ? Number(f.biaya || 0) : 0;
  if (!Number.isInteger(fee) || fee < 0) g.push('Biaya transfer harus rupiah bulat ≥ 0');
  if (g.length) return { galat: g };

  const tag = { tag_jenis: f.tag_jenis || '', tag_nilai: f.tag_nilai || '' };
  const D = (akun, v = n) => ({ akun, debit: v, kredit: 0, ...tag });
  const K = (akun, v = n) => ({ akun, debit: 0, kredit: v, ...tag });
  let baris;
  if (f.jenis === 'masuk') baris = [D(f.rekening), K(f.kategori)];
  else if (f.jenis === 'keluar') baris = [D(f.kategori), K(f.rekening)];
  else {
    const ent = String(f.rekening).slice(0, 2);
    baris = [f.beda_hari
      ? { akun: ent + AKUN_TRANSIT, debit: n, kredit: 0, tag_jenis: 'transfer', tag_nilai: kodeTransfer(f.tanggal, f.client_id), catatan: 'ke:' + f.rekening_tujuan }
      : D(f.rekening_tujuan)];
    if (fee) baris.push(D(ent + AKUN_BIAYA_TRANSFER, fee));
    baris.push(K(f.rekening, n + fee));
  }
  return {
    jurnal: {
      client_id: f.client_id,
      tanggal: f.tanggal,
      entitas: f.entitas,
      jenis: f.jenis,
      keterangan: (f.keterangan || '').trim(),
      baris,
    },
  };
}

/**
 * Saldo terakhir per akun dari baris tab Saldo [periode, akun, debit, kredit, saldo_akhir],
 * ditambah jurnal yang masih di antrean HP (belum terkirim) agar angka di layar langsung berubah.
 */
export function saldoTerakhir(saldoRows, normal, antrean = []) {
  const out = {};
  const per = {};
  for (const r of saldoRows) {
    const [p, akun, , , akhir] = r;
    if (!per[akun] || p > per[akun]) { per[akun] = p; out[akun] = Number(akhir) || 0; }
  }
  for (const j of antrean) {
    for (const b of j.baris || []) {
      const tanda = normal[b.akun] === 'Kredit' ? -1 : 1;
      out[b.akun] = (out[b.akun] || 0) + (Number(b.debit || 0) - Number(b.kredit || 0)) * tanda;
    }
  }
  return out;
}

/** Total kas & bank per entitas dan kekayaan bersih (aset − kewajiban) per entitas. */
export function ringkasan(coa, saldo) {
  const hasil = {};
  for (const a of coa) {
    const ent = a.kode.slice(0, 2);
    const h = (hasil[ent] ||= { kas: 0, aset: 0, kewajiban: 0 });
    const s = saldo[a.kode] || 0;
    if (isRekening(a) || /-1190$/.test(a.kode)) h.kas += s;
    const g = kelompok(a.kode);
    if (g === '1') h.aset += a.normal === 'Kredit' ? -s : s;
    if (g === '2') h.kewajiban += s;
  }
  for (const h of Object.values(hasil)) h.bersih = h.aset - h.kewajiban;
  return hasil;
}

/**
 * Laba rugi satu entitas: bulan terpilih dan sejak 1 Januari tahun itu (YTD).
 * saldoRows: [periode, akun, debit, kredit, saldo_akhir]; debit/kredit = gerak bulan itu.
 * Pendapatan = akun nominal bersaldo normal Kredit; biaya = akun nominal bersaldo normal Debit.
 */
export function labaRugi(coa, saldoRows, entitas, bulan) {
  const info = Object.fromEntries(coa.map((a) => [a.kode, a]));
  const tahun = bulan.slice(0, 4);
  const per = {};
  for (const [p, akun, d, k] of saldoRows) {
    if (!String(akun).startsWith(entitas + '-') || kelompok(akun) < '4') continue;
    if (String(p).slice(0, 4) !== tahun || p > bulan) continue;
    const a = info[akun] || { kode: akun, nama: akun, normal: 'Debit' };
    const n = (Number(d) - Number(k)) * (a.normal === 'Kredit' ? -1 : 1);
    const x = (per[akun] ||= { kode: akun, nama: a.nama, pendapatan: a.normal === 'Kredit', bulan: 0, ytd: 0 });
    x.ytd += n;
    if (p === bulan) x.bulan += n;
  }
  const xs = Object.values(per).filter((x) => x.bulan || x.ytd).sort((a, b) => a.kode.localeCompare(b.kode));
  const jumlah = (arr, f) => arr.reduce((s, x) => s + x[f], 0);
  const pendapatan = xs.filter((x) => x.pendapatan), biaya = xs.filter((x) => !x.pendapatan);
  return {
    pendapatan, biaya,
    bulan: { pendapatan: jumlah(pendapatan, 'bulan'), biaya: jumlah(biaya, 'bulan'), laba: jumlah(pendapatan, 'bulan') - jumlah(biaya, 'bulan') },
    ytd: { pendapatan: jumlah(pendapatan, 'ytd'), biaya: jumlah(biaya, 'ytd'), laba: jumlah(pendapatan, 'ytd') - jumlah(biaya, 'ytd') },
  };
}

/** Kategori yang paling sering dipakai untuk jenis ini (dari riwayat di HP), maksimal n. */
export function favoritKategori(jurnals, jenis, n = 6) {
  const hitung = {};
  for (const j of jurnals) {
    if (!j || j.jenis !== jenis || !j.baris?.length) continue;
    const akun = jenis === 'masuk' ? j.baris[1]?.akun : j.baris[0]?.akun;
    if (akun) hitung[akun] = (hitung[akun] || 0) + 1;
  }
  return Object.entries(hitung).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k);
}

// ---------- Pinjaman pribadi (Fase 4.4) ----------

export const AKUN_TAMBAHAN = { utang: '-5950', piutang: '-4930' };

/** Akun pinjaman pribadi Keluarga: piutang 121x (kecuali 1219 lain-lain) dan utang 24xx (kecuali 2490). */
export function akunPinjaman(coa, entitas = '10') {
  return coa
    .filter((a) => a.kode.startsWith(entitas + '-') && a.status !== 'Hapus')
    .filter((a) => /^\d{2}-121[0-8]$/.test(a.kode) || /^\d{2}-24[0-8]\d$/.test(a.kode))
    .map((a) => ({ akun: a.kode, nama: String(a.nama).split('–').pop().trim(), arah: kelompok(a.kode) === '1' ? 'piutang' : 'utang' }));
}

/**
 * Kartu per orang: sisa (dari saldo), jadwal (tab Pinjaman), sudah bayar bulan ini, jatuh tempo berikut.
 * gerakBulanIni = {akun: {debit, kredit}} gerak bulan berjalan (server + antrean).
 */
export function kartuPinjaman(akunList, saldo, jadwal, gerakBulanIni, hari) {
  return akunList.map((p) => {
    const j = jadwal.find((x) => x.kode_akun === p.akun && x.status !== 'lunas') || null;
    const sisa = saldo[p.akun] || 0;
    const g = gerakBulanIni[p.akun] || { debit: 0, kredit: 0 };
    const bayarBulanIni = p.arah === 'utang' ? g.debit : g.kredit;
    const out = { ...p, sisa, jadwal: j, bayarBulanIni, bulanLagi: null, jatuhTempo: null, terlambat: false };
    if (j && Number(j.angsuran) > 0 && sisa > 0) {
      out.bulanLagi = Math.ceil(sisa / Number(j.angsuran));
      const tgl = Math.min(Math.max(Number(j.jatuh_tempo_hari) || 1, 1), 28);
      const [y, m, d] = hari.split('-').map(Number);
      const lunasBulanIni = bayarBulanIni >= Number(j.angsuran);
      const bulanDepan = lunasBulanIni;
      const t = new Date(Date.UTC(y, m - 1 + (bulanDepan ? 1 : 0), tgl));
      out.jatuhTempo = t.toISOString().slice(0, 10);
      out.terlambat = !lunasBulanIni && d > tgl;
    }
    return out;
  });
}

/**
 * Jurnal pinjaman. f = { arah: 'utang'|'piutang', aksi: 'bayar'|'pinjam', akun, rekening, pokok, tambahan,
 *   tanggal, keterangan, entitas, client_id }.
 * utang+bayar: D utang, D 5950 (tambahan), K rekening · utang+pinjam: D rekening, K utang
 * piutang+bayar: D rekening, K piutang, K 4930 (tambahan) · piutang+pinjam: D piutang, K rekening
 */
export function buatJurnalPinjaman(f) {
  const g = [];
  const pokok = Number(f.pokok), tambahan = Number(f.tambahan || 0);
  if (!Number.isInteger(pokok) || pokok <= 0) g.push('Pokok harus lebih dari 0');
  if (!Number.isInteger(tambahan) || tambahan < 0) g.push('Tambahan tidak boleh negatif');
  if (tambahan && f.aksi !== 'bayar') g.push('Tambahan hanya untuk pembayaran angsuran');
  if (!f.rekening) g.push('Pilih rekening');
  if (!f.akun) g.push('Akun pinjaman kosong');
  if (!['utang', 'piutang'].includes(f.arah) || !['bayar', 'pinjam'].includes(f.aksi)) g.push('Jenis pinjaman tidak dikenal');
  if (g.length) return { galat: g };
  const D = (akun, n) => ({ akun, debit: n, kredit: 0, tag_jenis: '', tag_nilai: '' });
  const K = (akun, n) => ({ akun, debit: 0, kredit: n, tag_jenis: '', tag_nilai: '' });
  const ent = f.entitas || f.akun.slice(0, 2);
  const tamb = ent + AKUN_TAMBAHAN[f.arah];
  let baris;
  if (f.arah === 'utang' && f.aksi === 'bayar') baris = [D(f.akun, pokok), ...(tambahan ? [D(tamb, tambahan)] : []), K(f.rekening, pokok + tambahan)];
  else if (f.arah === 'utang') baris = [D(f.rekening, pokok), K(f.akun, pokok)];
  else if (f.aksi === 'bayar') baris = [D(f.rekening, pokok + tambahan), K(f.akun, pokok), ...(tambahan ? [K(tamb, tambahan)] : [])];
  else baris = [D(f.akun, pokok), K(f.rekening, pokok)];
  return {
    jurnal: { client_id: f.client_id, tanggal: f.tanggal, entitas: ent, jenis: 'pinjaman', keterangan: (f.keterangan || '').trim(), baris },
  };
}

/** Gerak debit/kredit bulan tertentu per akun, dari tab Saldo + jurnal antrean. */
export function gerakBulan(saldoRows, antreanJurnal, bulan) {
  const out = {};
  const tambah = (akun, d, k) => { const x = (out[akun] ||= { debit: 0, kredit: 0 }); x.debit += Number(d) || 0; x.kredit += Number(k) || 0; };
  for (const [p, akun, d, k] of saldoRows) if (p === bulan) tambah(akun, d, k);
  for (const j of antreanJurnal) if (String(j.tanggal).slice(0, 7) === bulan) for (const b of j.baris || []) tambah(b.akun, b.debit, b.kredit);
  return out;
}

// ---------- Dinas (Fase 4.3) ----------
// Akun Keluarga: panjar 10-2230 (kewajiban), piutang SPPD 10-1250, uang harian 10-4150,
// penggantian biaya 10-4160, biaya dinas 61xx (dicatat lewat form Catat dengan tanda trip).

/**
 * f = { aksi: 'panjar'|'sppd'|'cair'|'kembali', trip, rekening, jumlah, harian, atcost, panjarSisa,
 *       tanggal, keterangan, entitas, client_id }
 * panjar : D rekening, K 2230 · cair: D rekening, K 1250 · kembali: D 2230, K rekening
 * sppd   : D 2230 (dipakai dari sisa panjar), D 1250 (selisih yang belum dibayar kantor), K 4150, K 4160
 */
export function buatJurnalDinas(f) {
  const g = [];
  const ent = f.entitas || '10';
  const A = (k) => ent + '-' + k;
  const bulat = (n) => Number.isInteger(Number(n || 0)) && Number(n || 0) >= 0;
  if (!f.trip) g.push('Kode trip kosong');
  if (!['panjar', 'sppd', 'cair', 'kembali'].includes(f.aksi)) g.push('Jenis transaksi dinas tidak dikenal');
  if (f.aksi === 'sppd') {
    if (!bulat(f.harian) || !bulat(f.atcost)) g.push('Nominal harus rupiah bulat');
    else if (Number(f.harian || 0) + Number(f.atcost || 0) <= 0) g.push('Isi uang harian dan/atau penggantian biaya');
  } else {
    if (!Number.isInteger(Number(f.jumlah)) || Number(f.jumlah) <= 0) g.push('Jumlah harus lebih dari 0');
    if (!f.rekening) g.push('Pilih rekening');
  }
  if (g.length) return { galat: g };
  const tag = { tag_jenis: 'trip', tag_nilai: f.trip };
  const D = (akun, n) => ({ akun, debit: n, kredit: 0, ...tag });
  const K = (akun, n) => ({ akun, debit: 0, kredit: n, ...tag });
  const n = Number(f.jumlah);
  let baris;
  if (f.aksi === 'panjar') baris = [D(f.rekening, n), K(A('2230'), n)];
  else if (f.aksi === 'cair') baris = [D(f.rekening, n), K(A('1250'), n)];
  else if (f.aksi === 'kembali') baris = [D(A('2230'), n), K(f.rekening, n)];
  else {
    const harian = Number(f.harian || 0), atcost = Number(f.atcost || 0), total = harian + atcost;
    const pakai = Math.min(Math.max(Number(f.panjarSisa) || 0, 0), total);
    baris = [
      ...(pakai ? [D(A('2230'), pakai)] : []),
      ...(total - pakai ? [D(A('1250'), total - pakai)] : []),
      ...(harian ? [K(A('4150'), harian)] : []),
      ...(atcost ? [K(A('4160'), atcost)] : []),
    ];
  }
  return { jurnal: { client_id: f.client_id, tanggal: f.tanggal, entitas: ent, jenis: 'dinas', keterangan: (f.keterangan || '').trim(), baris } };
}

/** Kode trip bawaan: DN-YYMMDD-TUJ (3 huruf tujuan). */
export function kodeTrip(tujuan, berangkat) {
  const t = String(tujuan || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'TRP';
  return 'DN-' + String(berangkat || '').replace(/-/g, '').slice(2, 8) + '-' + t;
}

// ---------- Investasi (Fase 4.5) ----------
// Jumlah (gram/unit/lot) disimpan di catatan baris akun investasi sebagai "qty:<angka>";
// arah (+/−) mengikuti debit/kredit, jadi jurnal pembalik otomatis membalik jumlahnya.

export const JENIS_INVESTASI = {
  emas: { akun: '1310', laba: '4324', satuan: 'gram', desimal: 3, nama: 'Emas' },
  reksadana: { akun: '1321', laba: '4323', satuan: 'unit', desimal: 4, nama: 'Reksa dana' },
  saham: { akun: '1322', laba: '4322', satuan: 'lot', desimal: 0, nama: 'Saham' },
};
export const AKUN_RDN = '1323';

export const bacaQty = (catatan) => {
  const m = /qty:([\d.]+)/.exec(String(catatan || ''));
  return m ? Number(m[1]) : 0;
};

/**
 * f = { aksi: 'beli'|'jual'|'dividen'|'setor'|'tarik', produk: {id, jenis, nama}, qty, nilai, fee,
 *       akunKas (rekening atau RDN), posisi: {qty, biaya}, tanggal, keterangan, entitas, client_id }
 * beli   : D investasi (nilai, qty), D 5940 fee, K akunKas (nilai + fee)
 * jual   : D akunKas (nilai − fee), D 5940 fee, K investasi (harga pokok, qty), K/D laba-rugi jual
 * dividen: D akunKas, K 4321 · setor RDN: D 1323, K rekening · tarik RDN: D rekening, K 1323
 */
export function buatJurnalInvestasi(f) {
  const g = [];
  const ent = f.entitas || '10';
  const A = (k) => ent + '-' + k;
  const nilai = Number(f.nilai), fee = Number(f.fee || 0);
  const J = f.produk ? JENIS_INVESTASI[f.produk.jenis] : null;
  if (!['beli', 'jual', 'dividen', 'setor', 'tarik'].includes(f.aksi)) g.push('Jenis transaksi investasi tidak dikenal');
  if (!Number.isInteger(nilai) || nilai <= 0) g.push('Nilai harus rupiah bulat lebih dari 0');
  if (!Number.isInteger(fee) || fee < 0) g.push('Fee tidak boleh negatif');
  if (!f.akunKas) g.push('Pilih rekening');
  if (['beli', 'jual', 'dividen'].includes(f.aksi) && !J) g.push('Pilih produk investasi');
  let qty = 0;
  if (['beli', 'jual'].includes(f.aksi) && J) {
    qty = Number(f.qty);
    const faktor = 10 ** J.desimal;
    if (!(qty > 0) || Math.abs(Math.round(qty * faktor) - qty * faktor) > 1e-6) g.push(`Jumlah ${J.satuan} harus > 0${J.desimal ? ' (maks ' + J.desimal + ' desimal)' : ' dan bulat'}`);
  }
  if (f.aksi === 'jual' && !g.length) {
    const p = f.posisi || { qty: 0, biaya: 0 };
    if (qty > p.qty + 1e-9) g.push(`Jumlah dijual melebihi yang dimiliki (${p.qty} ${J.satuan})`);
    if (nilai - fee <= 0) g.push('Fee tidak boleh melebihi nilai jual');
  }
  if (g.length) return { galat: g };
  const tag = f.produk ? { tag_jenis: 'investasi', tag_nilai: f.produk.id } : { tag_jenis: '', tag_nilai: '' };
  const D = (akun, n, catatan = '') => ({ akun, debit: n, kredit: 0, ...tag, catatan });
  const K = (akun, n, catatan = '') => ({ akun, debit: 0, kredit: n, ...tag, catatan });
  const q = (n) => 'qty:' + Number(n.toFixed(J ? J.desimal : 0));
  let baris;
  if (f.aksi === 'beli') baris = [D(A(J.akun), nilai, q(qty)), ...(fee ? [D(A('5940'), fee)] : []), K(f.akunKas, nilai + fee)];
  else if (f.aksi === 'jual') {
    const p = f.posisi;
    const habis = Math.abs(qty - p.qty) < 1e-9;
    const pokok = habis ? p.biaya : Math.round((p.biaya * qty) / p.qty);
    const laba = nilai - pokok;
    baris = [
      D(f.akunKas, nilai - fee), ...(fee ? [D(A('5940'), fee)] : []), ...(laba < 0 ? [D(A(J.laba), -laba)] : []),
      K(A(J.akun), pokok, q(qty)), ...(laba > 0 ? [K(A(J.laba), laba)] : []),
    ];
  } else if (f.aksi === 'dividen') baris = [D(f.akunKas, nilai), K(A('4321'), nilai)];
  else if (f.aksi === 'setor') baris = [D(A(AKUN_RDN), nilai), K(f.akunKas, nilai)];
  else baris = [D(f.akunKas, nilai), K(A(AKUN_RDN), nilai)];
  return { jurnal: { client_id: f.client_id, tanggal: f.tanggal, entitas: ent, jenis: 'investasi', keterangan: (f.keterangan || '').trim(), baris } };
}
