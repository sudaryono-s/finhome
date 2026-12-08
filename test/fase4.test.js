const test = require('node:test');
const assert = require('node:assert/strict');
const { loadServer } = require('./load');

const S = loadServer();
const plain = (x) => JSON.parse(JSON.stringify(x));

// [id, tanggal, entitas, jenis, keterangan, ref, status, dibuat_oleh, dibuat_pada, disetujui_oleh, disetujui_pada, client_id, id_pembalik]
const J = [
  ['J-20261206-0001', '2026-12-06', '10', 'keluar', 'Makan Padang', '', 'posting', 'a@x', '', '', '', 'c1', ''],
  ['J-20261207-0002', '2026-12-07', '10', 'keluar', 'Teh', '', 'batal', 'a@x', '', '', '', 'c2', ''],
  ['J-20261207-0003', '2026-12-07', '10', 'pembalik', 'Batal J-20261207-0002', '', 'posting', 'a@x', '', '', '', 'c3', 'J-20261207-0002'],
  ['J-20270102-0001', '2027-01-02', '10', 'masuk', 'Gaji', '', 'posting', 'a@x', '', '', '', 'c4', ''],
  ['J-20261208-0004', '2026-12-08', '30', 'masuk', 'Laundry', '', 'posting', 'a@x', '', '', '', 'c5', ''],
];
const B = [
  ['J-20261206-0001', 1, '10-5120', 132000, 0, 'rumah', 'Rumah 2', ''],
  ['J-20261206-0001', 2, '10-1120', 0, 132000, '', '', ''],
  ['J-20261207-0002', 1, '10-5230', 9000, 0, '', '', ''],
  ['J-20261207-0002', 2, '10-1120', 0, 9000, '', '', ''],
  ['J-20261207-0003', 1, '10-1120', 9000, 0, '', '', ''],
  ['J-20261207-0003', 2, '10-5230', 0, 9000, '', '', ''],
  ['J-20270102-0001', 1, '10-1120', 5000000, 0, '', '', ''],
  ['J-20270102-0001', 2, '10-4110', 0, 5000000, '', '', ''],
];

test('riwayat: per entitas dan bulan, terbaru dulu, dengan baris', () => {
  const r = plain(S.saringRiwayat(J, B, { entitas: '10', bulan: '2026-12' }));
  assert.deepEqual(r.map((x) => x.id), ['J-20261207-0003', 'J-20261207-0002', 'J-20261206-0001']);
  assert.equal(r[2].baris.length, 2);
  assert.equal(r[1].status, 'batal');
  assert.equal(r[0].id_pembalik, 'J-20261207-0002');
});

test('riwayat: cari di keterangan, nama akun dan tanda', () => {
  const nama = { '10-5120': 'Makan & minum', '10-1120': 'Bank BNI' };
  assert.deepEqual(plain(S.saringRiwayat(J, B, { entitas: '10', bulan: '', cari: 'gaji' })).map((x) => x.id), ['J-20270102-0001']);
  assert.deepEqual(plain(S.saringRiwayat(J, B, { entitas: '10', cari: 'makan &', nama })).map((x) => x.id), ['J-20261206-0001']);
  assert.deepEqual(plain(S.saringRiwayat(J, B, { entitas: '10', cari: 'rumah 2' })).map((x) => x.id), ['J-20261206-0001']);
  assert.equal(S.saringRiwayat(J, B, { entitas: '20', bulan: '' }).length, 0);
});

test('saldo awal bulan: dari baris bulan itu, bulan sebelumnya, dan reset Januari untuk biaya', () => {
  const saldo = [
    ['2026-12', '10-1120', 9000, 141000, -132000],
    ['2026-12', '10-5120', 132000, 0, 132000],
    ['2027-01', '10-1120', 5000000, 0, 4868000],
  ];
  assert.equal(S.saldoAwalBulan(saldo, '10-1120', '2026-12', 'Debit'), 0);
  assert.equal(S.saldoAwalBulan(saldo, '10-1120', '2027-01', 'Debit'), -132000);
  assert.equal(S.saldoAwalBulan(saldo, '10-1120', '2027-02', 'Debit'), 4868000);
  assert.equal(S.saldoAwalBulan(saldo, '10-5120', '2027-01', 'Debit'), 0);
  assert.equal(S.saldoAwalBulan(saldo, '10-5120', '2026-12', 'Debit'), 0);
  assert.equal(S.saldoAwalBulan([], '10-1120', '2026-12', 'Debit'), 0);
});

test('mutasi: saldo berjalan, draf diabaikan, batal dan pembaliknya saling hapus', () => {
  const baris = [
    { id: 'J-20261207-0003', tanggal: '2026-12-07', keterangan: 'Batal', status: 'posting', debit: 9000, kredit: 0 },
    { id: 'J-20261206-0001', tanggal: '2026-12-06', keterangan: 'Makan', status: 'posting', debit: 0, kredit: 132000 },
    { id: 'J-20261207-0002', tanggal: '2026-12-07', keterangan: 'Teh', status: 'batal', debit: 0, kredit: 9000 },
    { id: 'J-20261209-0005', tanggal: '2026-12-09', keterangan: 'Draf', status: 'draf', debit: 0, kredit: 1000 },
    { id: 'J-20270102-0001', tanggal: '2027-01-02', keterangan: 'Gaji', status: 'posting', debit: 5000000, kredit: 0 },
  ];
  const m = plain(S.hitungMutasi(baris, '2026-12', 1000000, 'Debit'));
  assert.deepEqual(m.baris.map((x) => [x.id, x.saldo]), [
    ['J-20261206-0001', 868000], ['J-20261207-0002', 859000], ['J-20261207-0003', 868000]]);
  assert.equal(m.akhir, 868000);
  assert.equal(S.hitungMutasi(baris, '2026-12', 0, 'Kredit').akhir, 132000);
});

test('jadwal pinjaman: validasi dan satu jadwal per akun', () => {
  const info = { '10-2410': { status: 'Usulan baru' }, '10-1211': { status: 'Aktif' }, '10-2420': { status: 'Hapus' }, '10-1120': { status: 'Aktif' } };
  const ok = { kode_akun: '10-2410', pokok: 6000000, angsuran: 1000000, jatuh_tempo_hari: 10, mulai: '2026-12-01' };
  assert.deepEqual(plain(S.cekJadwalPinjaman(ok, info)), []);
  assert.match(plain(S.cekJadwalPinjaman({ ...ok, kode_akun: '10-1120' }, info))[0], /bukan akun pinjaman/);
  assert.match(plain(S.cekJadwalPinjaman({ ...ok, kode_akun: '10-2420' }, info))[0], /Hapus/);
  assert.match(plain(S.cekJadwalPinjaman({ ...ok, jatuh_tempo_hari: 31 }, info))[0], /1–28/);
  assert.match(plain(S.cekJadwalPinjaman({ ...ok, angsuran: -5 }, info))[0], /angsuran/);
  let rows = plain(S.pasangJadwalPinjaman([], ok));
  assert.deepEqual(rows[0].slice(0, 4), ['PJ-10-2410', '', 'utang', '10-2410']);
  rows = plain(S.pasangJadwalPinjaman(rows, { kode_akun: '10-1211', pokok: 2000000, angsuran: 500000, jatuh_tempo_hari: 5 }));
  rows = plain(S.pasangJadwalPinjaman(rows, { ...ok, angsuran: 750000 }));
  assert.equal(rows.length, 2);
  assert.equal(rows[0][5], 750000);
  assert.equal(rows[1][2], 'piutang');
});

test('trip: validasi dan satu baris per kode', () => {
  const ok = { kode_trip: 'DN-261210-JKT', tujuan: 'Jakarta', berangkat: '2026-12-10', pulang: '2026-12-12' };
  assert.deepEqual(plain(S.cekTrip(ok)), []);
  assert.match(plain(S.cekTrip({ ...ok, pulang: '2026-12-09' }))[0], /sebelum berangkat/);
  assert.match(plain(S.cekTrip({ ...ok, kode_trip: 'a b' }))[0], /Kode trip/);
  let rows = plain(S.pasangTrip([], ok));
  rows = plain(S.pasangTrip(rows, { ...ok, status: 'selesai' }));
  assert.equal(rows.length, 1);
  assert.equal(rows[0][6], 'selesai');
});

test('ringkas trip: panjar, biaya, SPPD, piutang, sisa/tekor; draf dan batal benar', () => {
  const T = 'DN-261210-JKT';
  const b = (id, akun, d, k, tag = T) => [id, 1, akun, d, k, 'trip', tag, ''];
  const baris = [
    b('J1', '10-1120', 3000000, 0), b('J1', '10-2230', 0, 3000000),            // panjar 3 jt
    b('J2', '10-6111', 1500000, 0), b('J2', '10-1120', 0, 1500000),            // tiket
    b('J3', '10-6121', 1200000, 0), b('J3', '10-1120', 0, 1200000),            // hotel
    b('J4', '10-6131', 500000, 0), b('J4', '10-1110', 0, 500000),              // makan, draf
    b('J5', '10-2230', 3000000, 0), b('J5', '10-1250', 1000000, 0), b('J5', '10-4150', 0, 1300000), b('J5', '10-4160', 0, 2700000), // SPPD 4 jt
    b('J6', '10-1120', 600000, 0), b('J6', '10-1250', 0, 600000),              // cair sebagian
    b('J7', '10-6131', 99000, 0), b('J7', '10-1110', 0, 99000),                // batal
    b('J8', '10-1110', 99000, 0), b('J8', '10-6131', 0, 99000),                // pembalik J7
    b('J9', '10-6131', 1, 0, 'TRIP-LAIN'), b('J9', '10-1110', 0, 1, 'TRIP-LAIN'),
  ];
  const status = { J1: 'posting', J2: 'posting', J3: 'posting', J4: 'draf', J5: 'posting', J6: 'posting', J7: 'batal', J8: 'pembalik', J9: 'posting' };
  const r = plain(S.ringkasTrip(baris, status));
  assert.deepEqual(r[T], { panjar: 3000000, panjarSisa: 0, biaya: 2700000, sppd: 4000000, piutang: 400000, hasil: 1300000 });
  assert.equal(r['TRIP-LAIN'].hasil, -1);
});

test('investasi: posisi dari baris bertanda, jual sebagian, batal membalik jumlah, draf diabaikan', () => {
  const P = 'INV-SAHAM-BBCA';
  const b = (id, akun, d, k, cat = '') => [id, 1, akun, d, k, 'investasi', P, cat];
  const baris = [
    b('J1', '10-1322', 9000000, 0, 'qty:10'), b('J1', '10-1323', 0, 9000000),          // beli 10 lot
    b('J2', '10-1322', 5000000, 0, 'qty:5'), b('J2', '10-1323', 0, 5000000),            // beli 5 lot (batal)
    b('J3', '10-1322', 0, 5000000, 'qty:5'), b('J3', '10-1323', 5000000, 0),            // pembalik J2
    b('J4', '10-1323', 4995000, 0), b('J4', '10-5940', 5000, 0), b('J4', '10-1322', 0, 3600000, 'qty:4'), b('J4', '10-4322', 0, 1400000),
    b('J5', '10-1323', 120000, 0), b('J5', '10-4321', 0, 120000),                         // dividen
    b('J6', '10-1322', 1, 0, 'qty:99'),                                                   // draf
  ];
  const status = { J1: 'posting', J2: 'batal', J3: 'posting', J4: 'posting', J5: 'posting', J6: 'draf' };
  assert.deepEqual(plain(S.ringkasInvestasi(baris, status))[P], { qty: 6, biaya: 5400000, laba: 1400000, dividen: 120000 });
  assert.equal(S.qtyDariCatatan('qty:1.250'), 1.25);
  assert.deepEqual(plain(S.cekProduk({ id: 'INV-SAHAM-BBCA', jenis: 'saham', nama: 'BCA' })), []);
  assert.ok(S.cekProduk({ id: 'x', jenis: 'kripto', nama: '' }).length >= 3);
  const rows = plain(S.pasangProduk([], { id: 'INV-EMAS-ANTAM', jenis: 'emas', nama: 'Antam', harga_pasar: 1500000, tgl_harga: '2026-12-08' }, '10'));
  assert.deepEqual(rows[0].slice(0, 6), ['INV-EMAS-ANTAM', 'emas', 'Antam', '10-1310', 0, 'gram']);
  assert.equal(rows[0][8], 1500000);
});

test('jurnal pembalik membawa catatan baris (jumlah investasi ikut terbalik)', () => {
  const j = plain(S.jurnalPembalik({ id: 'J1', tanggal: '2026-12-08', entitas: '10' }, [{ akun: '10-1310', debit: 1000, kredit: 0, tag_jenis: 'investasi', tag_nilai: 'INV-EMAS-A', catatan: 'qty:1' }], '2026-12-09', 'c-12345678'));
  assert.deepEqual(j.baris[0], { akun: '10-1310', debit: 0, kredit: 1000, tag_jenis: 'investasi', tag_nilai: 'INV-EMAS-A', catatan: 'qty:1' });
});
