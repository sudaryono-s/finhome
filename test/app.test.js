const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { loadServer } = require('./load');

const imp = (f) => import(pathToFileURL(path.join(__dirname, '..', 'app', 'js', f)).href);
const S = loadServer();
const coa = S.COA_SEED.accounts.map((a) => ({ kode: a.code, nama: a.name, kelompok: a.group, sub: a.subgroup, normal: a.normal_balance, status: a.status }));
const akun = Object.fromEntries(S.COA_SEED.accounts.map((a) => [a.code, { nama: a.name, status: a.status }]));
const periode = Object.fromEntries(JSON.parse(JSON.stringify(S.periodeRows('2027'))).map((r) => [r[0], r[1]]));
const ctx = { akun, periode, user: { email: 'a', peran: 'Admin', entitas_boleh: ['10', '20', '30'], aktif: true }, mulai_buku: '2027-01-01' };

test('format rupiah, ringkas, baca nominal', async () => {
  const F = await imp('format.js');
  assert.equal(F.rupiah(1250000), 'Rp 1.250.000');
  assert.equal(F.rupiah(-500), '−Rp 500');
  assert.equal(F.ringkas(1250000), '1,25 jt');
  assert.equal(F.ringkas(2500000000), '2,5 M');
  assert.equal(F.ringkas(15000), '15 rb');
  assert.equal(F.bacaNominal('1.250.000'), 1250000);
  assert.equal(F.bacaNominal('Rp 45,000'), 45000);
  assert.equal(F.bacaNominal(''), 0);
  assert.equal(F.tanggalPendek('2027-01-05'), '5 Jan 2027');
});

test('form Masuk/Keluar/Pindah menghasilkan jurnal yang lolos validasi server', async () => {
  const J = await imp('jurnal.js');
  const dasar = { entitas: '10', tanggal: '2027-01-05', nominal: 150000, rekening: '10-1120', keterangan: 'uji' };
  const kasus = [
    { jenis: 'keluar', kategori: '10-5210', harap: [['10-5210', 150000, 0], ['10-1120', 0, 150000]] },
    { jenis: 'masuk', kategori: '10-4110', harap: [['10-1120', 150000, 0], ['10-4110', 0, 150000]] },
    { jenis: 'pindah', rekening_tujuan: '10-1140', harap: [['10-1140', 150000, 0], ['10-1120', 0, 150000]] },
  ];
  for (const k of kasus) {
    const r = J.buatJurnal({ ...dasar, ...k, client_id: 'cid-' + k.jenis + '-0001' });
    assert.ok(r.jurnal, JSON.stringify(r.galat));
    assert.deepEqual(r.jurnal.baris.map((b) => [b.akun, b.debit, b.kredit]), k.harap);
    assert.deepEqual(JSON.parse(JSON.stringify(S.validateJurnal(r.jurnal, ctx))), [], k.jenis);
  }
});

test('form menolak nominal nol, rekening kosong, pindah ke rekening yang sama', async () => {
  const J = await imp('jurnal.js');
  assert.match(J.buatJurnal({ jenis: 'keluar', nominal: 0, rekening: '10-1120', kategori: '10-5210' }).galat.join(), /Nominal/);
  assert.match(J.buatJurnal({ jenis: 'keluar', nominal: 5, kategori: '10-5210' }).galat.join(), /rekening/);
  assert.match(J.buatJurnal({ jenis: 'pindah', nominal: 5, rekening: '10-1120', rekening_tujuan: '10-1120' }).galat.join(), /sama/);
  assert.match(J.buatJurnal({ jenis: 'masuk', nominal: 5, rekening: '10-1120' }).galat.join(), /kategori/);
});

test('kategori: Keluar mendahulukan biaya, Masuk mendahulukan pendapatan, tanpa kas & bank', async () => {
  const J = await imp('jurnal.js');
  const keluar = J.kategoriUntuk(coa, '10', 'keluar');
  const masuk = J.kategoriUntuk(coa, '10', 'masuk');
  assert.equal(keluar[0].kode[3], '5');
  assert.equal(masuk[0].kode[3], '4');
  assert.ok(keluar.every((a) => a.sub !== 'Kas & bank' && a.kode.startsWith('10-')));
  assert.ok(keluar.some((a) => a.kode === '10-6312'));
  assert.ok(masuk.some((a) => a.kode === '10-2410'));
});

test('saldo terakhir + antrean di HP, dan ringkasan kas / kekayaan bersih', async () => {
  const J = await imp('jurnal.js');
  const normal = Object.fromEntries(coa.map((a) => [a.kode, a.normal]));
  const saldoRows = [
    ['2027-01', '10-1120', 10000000, 0, 10000000],
    ['2027-02', '10-1120', 0, 2000000, 8000000],
    ['2027-01', '10-3110', 0, 10000000, 10000000],
    ['2027-01', '10-2410', 0, 3000000, 3000000],
    ['2027-01', '10-1110', 3000000, 0, 3000000],
  ];
  const antre = [{ baris: [{ akun: '10-5210', debit: 500000, kredit: 0 }, { akun: '10-1120', debit: 0, kredit: 500000 }] }];
  const s = J.saldoTerakhir(saldoRows, normal, antre);
  assert.equal(s['10-1120'], 7500000);
  assert.equal(s['10-5210'], 500000);
  const R = J.ringkasan(coa, s);
  assert.equal(R['10'].kas, 10500000);
  assert.equal(R['10'].kewajiban, 3000000);
  assert.equal(R['10'].bersih, 7500000);
});

test('laba rugi: bulan dan YTD, pendapatan vs biaya, tahun lain diabaikan', async () => {
  const { labaRugi } = await imp('jurnal.js');
  const coa = [
    { kode: '10-4110', nama: 'Gaji Ayah', normal: 'Kredit' },
    { kode: '10-5120', nama: 'Makan', normal: 'Debit' },
    { kode: '10-1120', nama: 'Bank', normal: 'Debit' },
  ];
  const saldo = [
    ['2026-12', '10-5120', 132000, 0, 132000],
    ['2027-01', '10-4110', 0, 9000000, 9000000],
    ['2027-01', '10-5120', 500000, 0, 500000],
    ['2027-02', '10-5120', 300000, 0, 800000],
    ['2027-02', '10-1120', 0, 300000, 8200000],
    ['2027-02', '30-5110', 100, 0, 100],
  ];
  const r = labaRugi(coa, saldo, '10', '2027-02');
  assert.deepEqual(r.bulan, { pendapatan: 0, biaya: 300000, laba: -300000 });
  assert.deepEqual(r.ytd, { pendapatan: 9000000, biaya: 800000, laba: 8200000 });
  assert.deepEqual(r.pendapatan.map((x) => x.kode), ['10-4110']);
  assert.equal(labaRugi(coa, saldo, '10', '2026-12').ytd.biaya, 132000);
});

test('favorit kategori: urut paling sering, per jenis', async () => {
  const { favoritKategori } = await imp('jurnal.js');
  const k = (akun) => ({ jenis: 'keluar', baris: [{ akun }, { akun: '10-1120' }] });
  const m = (akun) => ({ jenis: 'masuk', baris: [{ akun: '10-1120' }, { akun }] });
  const xs = [k('10-5120'), k('10-5230'), k('10-5120'), m('10-4110'), k('10-5310')];
  assert.deepEqual(favoritKategori(xs, 'keluar', 2), ['10-5120', '10-5230']);
  assert.deepEqual(favoritKategori(xs, 'masuk'), ['10-4110']);
  assert.deepEqual(favoritKategori([], 'keluar'), []);
});

test('pinjaman: akun, jurnal angsuran & pinjam, lolos validasi server', async () => {
  const { akunPinjaman, buatJurnalPinjaman } = await imp('jurnal.js');
  const coa = [
    { kode: '10-1211', nama: 'Piutang – Hasna', status: 'Usulan baru' },
    { kode: '10-1212', nama: 'Piutang – Musriwien (Mbak Wien)', status: 'Usulan baru' },
    { kode: '10-1219', nama: 'Piutang Pribadi Lain', status: 'Aktif' },
    { kode: '10-2410', nama: 'Utang – Sriyatun', status: 'Usulan baru' },
    { kode: '10-2420', nama: '(Dihapus) Utang – Hasna', status: 'Hapus' },
    { kode: '10-2490', nama: 'Utang Pribadi Lain', status: 'Aktif' },
  ];
  assert.deepEqual(akunPinjaman(coa).map((p) => [p.akun, p.nama, p.arah]), [
    ['10-1211', 'Hasna', 'piutang'], ['10-1212', 'Musriwien (Mbak Wien)', 'piutang'], ['10-2410', 'Sriyatun', 'utang']]);
  const dasar = { tanggal: '2026-12-08', entitas: '10', client_id: 'uji-pinjaman-1', rekening: '10-1120' };
  const ringkas = (j) => j.baris.map((b) => [b.akun, b.debit, b.kredit]);
  const a = buatJurnalPinjaman({ ...dasar, arah: 'utang', aksi: 'bayar', akun: '10-2410', pokok: 1000000, tambahan: 50000 }).jurnal;
  assert.deepEqual(ringkas(a), [['10-2410', 1000000, 0], ['10-5950', 50000, 0], ['10-1120', 0, 1050000]]);
  const b = buatJurnalPinjaman({ ...dasar, arah: 'piutang', aksi: 'bayar', akun: '10-1211', pokok: 500000, tambahan: 0 }).jurnal;
  assert.deepEqual(ringkas(b), [['10-1120', 500000, 0], ['10-1211', 0, 500000]]);
  const c = buatJurnalPinjaman({ ...dasar, arah: 'piutang', aksi: 'bayar', akun: '10-1212', pokok: 1000000, tambahan: 100000 }).jurnal;
  assert.deepEqual(ringkas(c), [['10-1120', 1100000, 0], ['10-1212', 0, 1000000], ['10-4930', 0, 100000]]);
  assert.deepEqual(ringkas(buatJurnalPinjaman({ ...dasar, arah: 'piutang', aksi: 'pinjam', akun: '10-1211', pokok: 2000000 }).jurnal), [['10-1211', 2000000, 0], ['10-1120', 0, 2000000]]);
  assert.deepEqual(ringkas(buatJurnalPinjaman({ ...dasar, arah: 'utang', aksi: 'pinjam', akun: '10-2410', pokok: 3000000 }).jurnal), [['10-1120', 3000000, 0], ['10-2410', 0, 3000000]]);
  assert.ok(buatJurnalPinjaman({ ...dasar, arah: 'utang', aksi: 'pinjam', akun: '10-2410', pokok: 1, tambahan: 5 }).galat);
  assert.ok(buatJurnalPinjaman({ ...dasar, arah: 'utang', aksi: 'bayar', akun: '10-2410', pokok: 0 }).galat);
  // lolos validasi server
  const S = require('./load').loadServer();
  const akun = {};
  for (const k of ['10-1120', '10-1211', '10-1212', '10-2410', '10-5950', '10-4930']) akun[k] = { status: 'Usulan baru' };
  const ctx = { akun, periode: { '2026-12': 'buka' }, mulai_buku: '2026-12-01', user: { email: 'a@x', peran: 'Admin', entitas_boleh: ['10'], aktif: true } };
  for (const j of [a, b, c]) assert.deepEqual(JSON.parse(JSON.stringify(S.validateJurnal(j, ctx))), []);
});

test('kartu pinjaman: sisa, sisa bulan, jatuh tempo, terlambat', async () => {
  const { kartuPinjaman, gerakBulan } = await imp('jurnal.js');
  const akun = [{ akun: '10-2410', nama: 'Sriyatun', arah: 'utang' }, { akun: '10-1211', nama: 'Hasna', arah: 'piutang' }];
  const jadwal = [
    { kode_akun: '10-2410', angsuran: 1000000, jatuh_tempo_hari: 10, status: 'aktif' },
    { kode_akun: '10-1211', angsuran: 500000, jatuh_tempo_hari: 5, status: 'aktif' },
  ];
  const saldo = { '10-2410': 4500000, '10-1211': 1000000 };
  const gerak = gerakBulan([['2026-12', '10-1211', 0, 500000, 1000000], ['2026-11', '10-2410', 1000000, 0, 0]], [], '2026-12');
  const [s, h] = kartuPinjaman(akun, saldo, jadwal, gerak, '2026-12-08');
  assert.equal(s.bulanLagi, 5);
  assert.equal(s.jatuhTempo, '2026-12-10');
  assert.equal(s.terlambat, false);
  assert.equal(h.bulanLagi, 2);
  assert.equal(h.jatuhTempo, '2027-01-05');
  assert.equal(h.bayarBulanIni, 500000);
  const [s2] = kartuPinjaman(akun, saldo, jadwal, {}, '2026-12-15');
  assert.equal(s2.terlambat, true);
  const [s3] = kartuPinjaman(akun, { '10-2410': 0 }, jadwal, {}, '2026-12-15');
  assert.equal(s3.jatuhTempo, null);
});

test('dinas: jurnal panjar, SPPD dengan/tanpa panjar, cair, kembali; lolos validasi server', async () => {
  const { buatJurnalDinas, kodeTrip } = await imp('jurnal.js');
  assert.equal(kodeTrip('Jakarta', '2026-12-10'), 'DN-261210-JAK');
  const dasar = { trip: 'DN-261210-JAK', tanggal: '2026-12-08', entitas: '10', client_id: 'uji-dinas-01', rekening: '10-1120' };
  const r = (j) => j.baris.map((b) => [b.akun, b.debit, b.kredit]);
  const panjar = buatJurnalDinas({ ...dasar, aksi: 'panjar', jumlah: 3000000 }).jurnal;
  assert.deepEqual(r(panjar), [['10-1120', 3000000, 0], ['10-2230', 0, 3000000]]);
  assert.ok(panjar.baris.every((b) => b.tag_jenis === 'trip' && b.tag_nilai === 'DN-261210-JAK'));
  const sppd = buatJurnalDinas({ ...dasar, aksi: 'sppd', harian: 1300000, atcost: 2700000, panjarSisa: 3000000 }).jurnal;
  assert.deepEqual(r(sppd), [['10-2230', 3000000, 0], ['10-1250', 1000000, 0], ['10-4150', 0, 1300000], ['10-4160', 0, 2700000]]);
  const kurang = buatJurnalDinas({ ...dasar, aksi: 'sppd', harian: 1000000, atcost: 0, panjarSisa: 3000000 }).jurnal;
  assert.deepEqual(r(kurang), [['10-2230', 1000000, 0], ['10-4150', 0, 1000000]]);
  const tanpa = buatJurnalDinas({ ...dasar, aksi: 'sppd', harian: 500000, atcost: 200000, panjarSisa: 0 }).jurnal;
  assert.deepEqual(r(tanpa), [['10-1250', 700000, 0], ['10-4150', 0, 500000], ['10-4160', 0, 200000]]);
  assert.deepEqual(r(buatJurnalDinas({ ...dasar, aksi: 'cair', jumlah: 600000 }).jurnal), [['10-1120', 600000, 0], ['10-1250', 0, 600000]]);
  assert.deepEqual(r(buatJurnalDinas({ ...dasar, aksi: 'kembali', jumlah: 2000000 }).jurnal), [['10-2230', 2000000, 0], ['10-1120', 0, 2000000]]);
  assert.ok(buatJurnalDinas({ ...dasar, aksi: 'sppd', harian: 0, atcost: 0 }).galat);
  assert.ok(buatJurnalDinas({ ...dasar, aksi: 'panjar', jumlah: 0 }).galat);
  const S = require('./load').loadServer();
  const akun = {};
  for (const k of ['10-1120', '10-2230', '10-1250', '10-4150', '10-4160']) akun[k] = { status: 'Usulan baru' };
  const ctx = { akun, periode: { '2026-12': 'buka' }, mulai_buku: '2026-12-01', user: { email: 'a@x', peran: 'Admin', entitas_boleh: ['10'], aktif: true } };
  for (const j of [panjar, sppd, kurang, tanpa]) assert.deepEqual(JSON.parse(JSON.stringify(S.validateJurnal(j, ctx))), []);
});

test('investasi: jurnal beli, jual untung/rugi, dividen, RDN; lolos validasi server', async () => {
  const { buatJurnalInvestasi, bacaQty } = await imp('jurnal.js');
  const saham = { id: 'INV-SAHAM-BBCA', jenis: 'saham', nama: 'BCA' };
  const emas = { id: 'INV-EMAS-ANTAM', jenis: 'emas', nama: 'Antam' };
  const dasar = { tanggal: '2026-12-08', entitas: '10', client_id: 'uji-invest-01' };
  const r = (j) => j.baris.map((b) => [b.akun, b.debit, b.kredit, b.catatan || '']);
  const beli = buatJurnalInvestasi({ ...dasar, aksi: 'beli', produk: saham, qty: 10, nilai: 9000000, fee: 15000, akunKas: '10-1323' }).jurnal;
  assert.deepEqual(r(beli), [['10-1322', 9000000, 0, 'qty:10'], ['10-5940', 15000, 0, ''], ['10-1323', 0, 9015000, '']]);
  const untung = buatJurnalInvestasi({ ...dasar, aksi: 'jual', produk: saham, qty: 4, nilai: 5000000, fee: 5000, akunKas: '10-1323', posisi: { qty: 10, biaya: 9000000 } }).jurnal;
  assert.deepEqual(r(untung), [['10-1323', 4995000, 0, ''], ['10-5940', 5000, 0, ''], ['10-1322', 0, 3600000, 'qty:4'], ['10-4322', 0, 1400000, '']]);
  const rugi = buatJurnalInvestasi({ ...dasar, aksi: 'jual', produk: emas, qty: 2.5, nilai: 3000000, fee: 0, akunKas: '10-1110', posisi: { qty: 2.5, biaya: 3500000 } }).jurnal;
  assert.deepEqual(r(rugi), [['10-1110', 3000000, 0, ''], ['10-4324', 500000, 0, ''], ['10-1310', 0, 3500000, 'qty:2.5']]);
  assert.equal(bacaQty(rugi.baris[2].catatan), 2.5);
  assert.ok(buatJurnalInvestasi({ ...dasar, aksi: 'jual', produk: saham, qty: 11, nilai: 1, akunKas: '10-1323', posisi: { qty: 10, biaya: 1 } }).galat);
  assert.ok(buatJurnalInvestasi({ ...dasar, aksi: 'beli', produk: saham, qty: 1.5, nilai: 1000, akunKas: '10-1323' }).galat);
  assert.ok(buatJurnalInvestasi({ ...dasar, aksi: 'beli', produk: emas, qty: 1.2345, nilai: 1000, akunKas: '10-1110' }).galat);
  assert.deepEqual(r(buatJurnalInvestasi({ ...dasar, aksi: 'dividen', produk: saham, nilai: 120000, akunKas: '10-1323' }).jurnal), [['10-1323', 120000, 0, ''], ['10-4321', 0, 120000, '']]);
  assert.deepEqual(r(buatJurnalInvestasi({ ...dasar, aksi: 'setor', nilai: 10000000, akunKas: '10-1120' }).jurnal), [['10-1323', 10000000, 0, ''], ['10-1120', 0, 10000000, '']]);
  const S = require('./load').loadServer();
  const akun = {};
  for (const k of ['10-1110', '10-1120', '10-1310', '10-1322', '10-1323', '10-4321', '10-4322', '10-4324', '10-5940']) akun[k] = { status: 'Usulan baru' };
  const ctx = { akun, periode: { '2026-12': 'buka' }, mulai_buku: '2026-12-01', user: { email: 'a@x', peran: 'Admin', entitas_boleh: ['10'], aktif: true } };
  for (const j of [beli, untung, rugi]) assert.deepEqual(JSON.parse(JSON.stringify(S.validateJurnal(j, ctx))), []);
});

test('pindah: biaya transfer, dana masuk hari lain lewat 1190, jurnal tiba; lolos validasi server', async () => {
  const { buatJurnal, buatJurnalTiba, kodeTransfer } = await imp('jurnal.js');
  const r = (j) => j.baris.map((b) => [b.akun, b.debit, b.kredit, b.tag_jenis || '', b.tag_nilai || '', b.catatan || '']);
  const dasar = { jenis: 'pindah', entitas: '10', tanggal: '2026-12-08', rekening: '10-1120', rekening_tujuan: '10-1130', nominal: 1000000, client_id: 'ab12-cd-0001' };
  assert.deepEqual(r(buatJurnal(dasar).jurnal), [['10-1130', 1000000, 0, '', '', ''], ['10-1120', 0, 1000000, '', '', '']]);
  assert.deepEqual(r(buatJurnal({ ...dasar, biaya: 6500 }).jurnal), [['10-1130', 1000000, 0, '', '', ''], ['10-5920', 6500, 0, '', '', ''], ['10-1120', 0, 1006500, '', '', '']]);
  assert.equal(kodeTransfer('2026-12-08', 'ab12-cd'), 'TF-261208-AB12');
  const kirim = buatJurnal({ ...dasar, biaya: 2500, beda_hari: true }).jurnal;
  assert.deepEqual(r(kirim), [['10-1190', 1000000, 0, 'transfer', 'TF-261208-AB12', 'ke:10-1130'], ['10-5920', 2500, 0, '', '', ''], ['10-1120', 0, 1002500, '', '', '']]);
  assert.ok(buatJurnal({ ...dasar, biaya: -1 }).galat);
  assert.ok(buatJurnal({ ...dasar, biaya: 1.5 }).galat);

  const S = require('./load').loadServer();
  const info = { J1: { status: 'posting', tanggal: '2026-12-08', keterangan: 'Ke BRI' } };
  const baris = kirim.baris.map((b, i) => ['J1', i + 1, b.akun, b.debit, b.kredit, b.tag_jenis || '', b.tag_nilai || '', b.catatan || '']);
  const transit = JSON.parse(JSON.stringify(S.ringkasTransit(baris, info)));
  assert.deepEqual(transit, [{ kode: 'TF-261208-AB12', tujuan: '10-1130', asal: '', nominal: 1000000, sisa: 1000000, tanggal: '2026-12-08', keterangan: 'Ke BRI' }]);
  const tiba = buatJurnalTiba({ t: transit[0], tanggal: '2026-12-09', client_id: 'uji-tiba-0001' }).jurnal;
  assert.deepEqual(r(tiba), [['10-1130', 1000000, 0, 'transfer', 'TF-261208-AB12', ''], ['10-1190', 0, 1000000, 'transfer', 'TF-261208-AB12', '']]);
  assert.ok(buatJurnalTiba({ t: transit[0], tanggal: '2026-12-07' }).galat);
  // setelah tiba: tidak ada lagi yang dalam perjalanan; tiba dibatalkan: muncul lagi
  info.J2 = { status: 'posting', tanggal: '2026-12-09' };
  const bTiba = tiba.baris.map((b, i) => ['J2', i + 1, b.akun, b.debit, b.kredit, b.tag_jenis, b.tag_nilai, '']);
  assert.equal(S.ringkasTransit(baris.concat(bTiba), info).length, 0);
  info.J2.status = 'batal'; info.J3 = { status: 'posting', tanggal: '2026-12-09', pembalik: true };
  const bBalik = tiba.baris.map((b, i) => ['J3', i + 1, b.akun, b.kredit, b.debit, b.tag_jenis, b.tag_nilai, '']);
  assert.equal(S.ringkasTransit(baris.concat(bTiba, bBalik), info)[0].sisa, 1000000);
  // draf diabaikan
  assert.equal(S.ringkasTransit(baris, { J1: { status: 'draf' } }).length, 0);

  const akun = {};
  for (const k of ['10-1120', '10-1130', '10-1190', '10-5920']) akun[k] = { status: 'Aktif' };
  const ctx = { akun, periode: { '2026-12': 'buka' }, mulai_buku: '2026-12-01', user: { email: 'a@x', peran: 'Admin', entitas_boleh: ['10'], aktif: true } };
  for (const j of [kirim, tiba]) assert.deepEqual(JSON.parse(JSON.stringify(S.validateJurnal(j, ctx))), []);
});

test('pemilih: saring opsi dengan kata kunci dan grup', async () => {
  const { saringOpsi } = await imp('pilih.js');
  const opsi = [
    { nama: 'Listrik', kode: '10-5210', ket: 'Token PLN rumah', grup: 'Rumah Tangga' },
    { nama: 'Bensin', kode: '10-5310', ket: 'BBM mobil', grup: 'Transportasi' },
    { nama: 'Air PDAM', kode: '10-5220', ket: '', grup: 'Rumah Tangga' },
  ];
  assert.deepEqual(saringOpsi(opsi, 'pln', '').map((o) => o.nama), ['Listrik']);
  assert.deepEqual(saringOpsi(opsi, '52', '').map((o) => o.nama), ['Listrik', 'Air PDAM']);
  assert.deepEqual(saringOpsi(opsi, '', 'Transportasi').map((o) => o.nama), ['Bensin']);
  assert.deepEqual(saringOpsi(opsi, 'rumah air', '').map((o) => o.nama), ['Air PDAM']);
});
