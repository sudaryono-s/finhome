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
