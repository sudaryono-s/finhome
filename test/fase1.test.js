const test = require('node:test');
const assert = require('node:assert/strict');
const { loadServer } = require('./load');

const S = loadServer();
const clone = (o) => JSON.parse(JSON.stringify(o));

test('seed COA lengkap dan lulus validasi', () => {
  assert.equal(S.COA_SEED.accounts.length, 286);
  const per = {};
  for (const a of S.COA_SEED.accounts) per[a.code.slice(0, 2)] = (per[a.code.slice(0, 2)] || 0) + 1;
  assert.deepEqual(per, { 10: 164, 20: 67, 30: 55 });
  assert.deepEqual(clone(S.validateCoa(S.COA_SEED)), []);
});

test('validasi menangkap kode ganda, format, kelompok, saldo normal, pasangan eliminasi', () => {
  const s = clone(S.COA_SEED);
  s.accounts.push(clone(s.accounts[0]));
  s.accounts.push({ ...clone(s.accounts[1]), code: '10-12' });
  s.accounts.push({ ...clone(s.accounts[1]), code: '10-9999', group: '1 Aset' });
  s.accounts.push({ ...clone(s.accounts[1]), code: '10-1999', normal_balance: '' });
  s.accounts.push({ ...clone(s.accounts[1]), code: '10-1998', elimination: '↔ 20-9998' });
  const errs = S.validateCoa(s).join('\n');
  assert.match(errs, /Kode ganda: 10-1110/);
  assert.match(errs, /Format kode salah: 10-12/);
  assert.match(errs, /Digit kelompok tak cocok: 10-9999/);
  assert.match(errs, /Saldo normal tidak valid: 10-1999/);
  assert.match(errs, /Pasangan eliminasi tidak ada: 10-1998 -> 20-9998/);
});

test('rekening: 11 Keluarga, 2 Pertanian, 4 Laundry, tanpa x-1190', () => {
  const rows = S.rekeningRows(S.COA_SEED);
  const per = {};
  for (const r of rows) per[r[2]] = (per[r[2]] || 0) + 1;
  assert.deepEqual(per, { Keluarga: 11, Pertanian: 2, Laundry: 4 });
  assert.ok(rows.every((r) => !r[0].endsWith('-1190')));
  assert.equal(rows[0][4], 1);
});

test('baris COA mengikuti urutan kolom SCHEMA', () => {
  const kolom = S.SCHEMA.find((t) => t.tab === 'COA').kolom;
  const rows = S.coaRows(S.COA_SEED, 'T');
  assert.equal(rows[0].length, kolom.length);
  assert.equal(rows[0][kolom.indexOf('kode')], '10-1110');
  assert.equal(rows[0][kolom.indexOf('saldo_normal')], 'Debit');
  assert.equal(rows[0][kolom.indexOf('diperbarui')], 'T');
});

test('upsert: impor ulang tidak menggandakan, akun tambahan pemilik tetap ada', () => {
  const seedRows = S.coaRows(S.COA_SEED, 'T1');
  const pertama = S.upsertRows([], seedRows, 0, 'timpa');
  assert.equal(pertama.rows.length, 286);
  const lama = pertama.rows.concat([['10-1153', 'Akun tambahan', 'Keluarga']]);
  const kedua = S.upsertRows(lama, S.coaRows(S.COA_SEED, 'T2'), 0, 'timpa');
  assert.equal(kedua.rows.length, 287);
  assert.deepEqual(clone(kedua.stat), { ditambah: 0, diperbarui: 286, tetap: 0 });
  assert.equal(kedua.rows[0][9], 'T2');
});

test("upsert 'tambah' tidak menimpa nilai Setting yang sudah diubah", () => {
  const lama = [['promo_n', 8, 'diubah pemilik']];
  const r = S.upsertRows(lama, S.SETTING_AWAL, 0, 'tambah');
  assert.equal(r.rows.find((x) => x[0] === 'promo_n')[1], 8);
  assert.equal(r.rows.length, S.SETTING_AWAL.length);
});

test('kolom yang kurang ditambahkan sesuai urutan SCHEMA', () => {
  assert.deepEqual(clone(S.missingColumns(['kode', 'nama', ''], ['kode', 'nama', 'aktif', 'x'])), ['aktif', 'x']);
  assert.deepEqual(clone(S.missingColumns([], ['a'])), ['a']);
});

test('periode 2027 berisi 12 bulan berstatus buka', () => {
  const p = S.periodeRows('2027');
  assert.equal(p.length, 12);
  assert.deepEqual(clone(p[0]), ['2027-01', 'buka', '', '']);
  assert.equal(p[11][0], '2027-12');
});

test('nama tab unik dan setiap tab punya kolom', () => {
  const names = S.SCHEMA.map((t) => t.tab);
  assert.equal(new Set(names).size, names.length);
  assert.ok(S.SCHEMA.every((t) => t.kolom.length > 0 && new Set(t.kolom).size === t.kolom.length));
});

test('kolom teks: kode akun dan periode tidak boleh jadi tanggal', () => {
  assert.deepEqual(clone(S.kolomTeks('COA')), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(clone(S.kolomTeks('JurnalBaris')), [0, 2, 5, 6, 7]);
  assert.deepEqual(clone(S.kolomTeks('Entitas')), [0, 1, 2, 3]);
  const tgl = new Date(Date.UTC(1140, 9, 1));
  const r = clone(S.pulihkanTeks([[tgl, 'Kas', 5]], [['10-1140', 'Kas', '5']], [0, 1]));
  assert.deepEqual(r, [['10-1140', 'Kas', 5]]);
  assert.deepEqual(clone(S.buangGanda([['2027-01', 'buka'], ['2027-01', 'buka'], ['', 'x'], ['2026-12', 'buka']])), [['2027-01', 'buka'], ['2026-12', 'buka']]);
});
