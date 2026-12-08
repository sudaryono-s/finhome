const test = require('node:test');
const assert = require('node:assert/strict');
const { loadServer } = require('./load');

const S = loadServer();
const plain = (o) => JSON.parse(JSON.stringify(o));

const akun = {};
const normal = {};
for (const a of S.COA_SEED.accounts) {
  akun[a.code] = { nama: a.name, status: a.status };
  normal[a.code] = a.normal_balance;
}
const periode = Object.fromEntries(plain(S.periodeRows('2027')).map((r) => [r[0], r[1]]));
const admin = { email: 'admin@contoh', peran: 'Admin', entitas_boleh: ['10', '20', '30'], aktif: true };
const operator = { email: 'op@contoh', peran: 'Operator', entitas_boleh: ['30'], aktif: true };
const lihat = { email: 'lihat@contoh', peran: 'Lihat', entitas_boleh: ['10'], aktif: true };
const ctx = (user = admin, p = periode) => ({ akun, periode: p, user, mulai_buku: '2027-01-01' });

const j = (baris, extra = {}) => ({
  client_id: 'cid-' + Math.random().toString(36).slice(2, 12),
  tanggal: '2027-01-05', entitas: '10', keterangan: 'uji', baris, ...extra,
});
const D = (akunKode, n) => ({ akun: akunKode, debit: n, kredit: 0 });
const K = (akunKode, n) => ({ akun: akunKode, debit: 0, kredit: n });

// Contoh jurnal Fase 4 di dokumen rencana: semuanya harus lolos.
const contoh = {
  'Gaji Ayah masuk': [D('10-1120', 9000000), K('10-4110', 9000000)],
  'Isi ulang Tapcash': [D('10-1140', 500000), K('10-1120', 500000)],
  'Tol Malang-SBY pakai Tapcash': [D('10-6312', 45000), K('10-1140', 45000)],
  'Kontrakan SBY setahun': [D('10-1260', 12000000), K('10-1120', 12000000)],
  'Pembebanan sewa bulanan': [D('10-6211', 1000000), K('10-1260', 1000000)],
  'Panjar dinas': [D('10-1120', 2000000), K('10-2230', 2000000)],
  'Hotel dan makan dinas': [D('10-6121', 800000), D('10-6131', 300000), K('10-1120', 1100000)],
  'SPPD disetujui': [D('10-2230', 2000000), D('10-1250', 1500000), K('10-4150', 1200000), K('10-4160', 2300000)],
  'Sisa SPPD dibayar': [D('10-1120', 1500000), K('10-1250', 1500000)],
  'Angsuran ke Sriyatun': [D('10-2410', 1000000), D('10-5950', 50000), K('10-1120', 1050000)],
  'Hasna mencicil': [D('10-1110', 500000), K('10-1211', 500000)],
  'Musriwien mencicil + tambahan': [D('10-1120', 1100000), K('10-1212', 1000000), K('10-4930', 100000)],
  'Beli reksa dana': [D('10-1321', 1000000), K('10-1120', 1000000)],
};

for (const [nama, baris] of Object.entries(contoh)) {
  test(`contoh jurnal lolos: ${nama}`, () => {
    assert.deepEqual(plain(S.validateJurnal(j(baris), ctx())), []);
  });
}

test('ditolak: tidak seimbang', () => {
  const e = plain(S.validateJurnal(j([D('10-1120', 100), K('10-4110', 90)]), ctx()));
  assert.ok(e.some((x) => /Tidak seimbang/.test(x)));
});

test('ditolak: kurang dari 2 baris, debit dan kredit sekaligus, nol, pecahan', () => {
  assert.ok(plain(S.validateJurnal(j([D('10-1120', 100)]), ctx())).some((x) => /minimal 2 baris/.test(x)));
  const e = plain(S.validateJurnal(j([{ akun: '10-1120', debit: 100, kredit: 100 }, { akun: '10-4110', debit: 0, kredit: 0 }]), ctx()));
  assert.equal(e.filter((x) => /debit atau kredit saja/.test(x)).length, 2);
  assert.ok(plain(S.validateJurnal(j([D('10-1120', 10.5), K('10-4110', 10.5)]), ctx())).some((x) => /rupiah bulat/.test(x)));
});

test('ditolak: akun tidak ada, akun entitas lain, akun berstatus Hapus', () => {
  const e1 = plain(S.validateJurnal(j([D('10-9999', 100), K('10-4110', 100)]), ctx()));
  assert.ok(e1.some((x) => /akun tidak ada/.test(x)));
  const e2 = plain(S.validateJurnal(j([D('30-1110', 100), K('10-4110', 100)]), ctx()));
  assert.ok(e2.some((x) => /bukan milik entitas 10/.test(x)));
  const akunHapus = { ...akun, '10-1150': { nama: 'OVO', status: 'Hapus' } };
  const e3 = plain(S.validateJurnal(j([D('10-1150', 100), K('10-4110', 100)]), { ...ctx(), akun: akunHapus }));
  assert.ok(e3.some((x) => /berstatus Hapus/.test(x)));
});

test('akun Usulan baru boleh dipakai selama K5 belum final', () => {
  assert.equal(akun['10-1121'].status, 'Usulan baru');
  assert.deepEqual(plain(S.validateJurnal(j([D('10-1121', 100), K('10-4120', 100)]), ctx())), []);
});

test('ditolak: periode tutup, sebelum mulai buku, tanggal salah, periode belum dibuat', () => {
  const tutup = { ...periode, '2027-01': 'tutup' };
  assert.ok(plain(S.validateJurnal(j(contoh['Gaji Ayah masuk']), ctx(admin, tutup))).some((x) => /sudah ditutup/.test(x)));
  assert.ok(plain(S.validateJurnal(j(contoh['Gaji Ayah masuk'], { tanggal: '2026-12-31' }), ctx())).some((x) => /sebelum mulai buku/.test(x)));
  assert.ok(plain(S.validateJurnal(j(contoh['Gaji Ayah masuk'], { tanggal: '2027-02-30' }), ctx())).some((x) => /Tanggal tidak valid/.test(x)));
  assert.ok(plain(S.validateJurnal(j(contoh['Gaji Ayah masuk'], { tanggal: '2028-01-02' }), ctx())).some((x) => /belum dibuat/.test(x)));
});

test('hak akses: Operator hanya Laundry, Lihat tidak bisa menulis, client_id wajib', () => {
  assert.ok(plain(S.validateJurnal(j(contoh['Gaji Ayah masuk']), ctx(operator))).some((x) => /tidak boleh menulis/.test(x)));
  assert.ok(plain(S.validateJurnal(j(contoh['Gaji Ayah masuk']), ctx(lihat))).some((x) => /tidak boleh menulis/.test(x)));
  const laundry = j([D('30-1110', 35000), K('30-4110', 35000)], { entitas: '30' });
  assert.deepEqual(plain(S.validateJurnal(laundry, ctx(operator))), []);
  assert.equal(S.statusAwal(operator), 'draf');
  assert.equal(S.statusAwal(admin), 'posting');
  assert.ok(plain(S.validateJurnal({ ...laundry, client_id: '' }, ctx(operator))).some((x) => /client_id/.test(x)));
});

test('paket antar-entitas: setor modal Keluarga ke Laundry masuk bersama, galat menyebut jurnalnya', () => {
  const paket = [
    j([D('10-1340', 5000000), K('10-1120', 5000000)]),
    j([D('30-1110', 5000000), K('30-3110', 5000000)], { entitas: '30' }),
  ];
  assert.deepEqual(plain(S.validatePaket(paket, ctx())), []);
  paket[1].baris[1].kredit = 4000000;
  assert.ok(plain(S.validatePaket(paket, ctx())).some((x) => /^Jurnal 2: Tidak seimbang/.test(x)));
  const ganda = [paket[0], { ...paket[0] }];
  assert.ok(plain(S.validatePaket(ganda, ctx())).some((x) => /client_id ganda/.test(x)));
});

test('baris Jurnal dan JurnalBaris sesuai kolom SCHEMA; draf belum disetujui', () => {
  const kolJ = S.SCHEMA.find((t) => t.tab === 'Jurnal').kolom;
  const kolB = S.SCHEMA.find((t) => t.tab === 'JurnalBaris').kolom;
  const r = plain(S.jurnalRows(j(contoh['Hotel dan makan dinas'], { client_id: 'abcdefgh1' }), 'J-20270105-0001', operator, 'T', 'draf'));
  assert.equal(r.header.length, kolJ.length);
  assert.equal(r.header[kolJ.indexOf('status')], 'draf');
  assert.equal(r.header[kolJ.indexOf('disetujui_oleh')], '');
  assert.equal(r.header[kolJ.indexOf('client_id')], 'abcdefgh1');
  assert.equal(r.lines.length, 3);
  assert.equal(r.lines[0].length, kolB.length);
  assert.deepEqual(r.lines[2].slice(0, 5), ['J-20270105-0001', 3, '10-1120', 0, 1100000]);
});

test('nomor jurnal urut per tanggal', () => {
  assert.equal(S.nomorJurnal('2027-01-05', []), 'J-20270105-0001');
  assert.equal(S.nomorJurnal('2027-01-05', ['J-20270105-0001', 'J-20270105-0009', 'J-20270106-0042']), 'J-20270105-0010');
});

test('jurnal pembalik menukar debit dan kredit dan menunjuk jurnal asli', () => {
  const asli = { id: 'J-20270105-0001', tanggal: '2027-01-05', entitas: '10', keterangan: 'Gaji' };
  const p = plain(S.jurnalPembalik(asli, contoh['Gaji Ayah masuk'], '2027-01-07', 'batal-123456'));
  assert.equal(p.jenis, 'batal');
  assert.equal(p.id_pembalik, asli.id);
  assert.deepEqual(p.baris.map((b) => [b.akun, b.debit, b.kredit]), [['10-1120', 0, 9000000], ['10-4110', 9000000, 0]]);
  assert.deepEqual(plain(S.validateJurnal(p, ctx())), []);
});

test('saldo: mutasi per bulan dan saldo akhir kumulatif mengikuti saldo normal', () => {
  let s = [];
  s = S.terapkanSaldo(s, contoh['Gaji Ayah masuk'], '2027-01', normal);
  s = S.terapkanSaldo(s, contoh['Isi ulang Tapcash'], '2027-01', normal);
  s = S.terapkanSaldo(s, contoh['Gaji Ayah masuk'], '2027-02', normal);
  const cari = (p, a) => plain(s).find((r) => r[0] === p && r[1] === a);
  assert.deepEqual(cari('2027-01', '10-1120'), ['2027-01', '10-1120', 9000000, 500000, 8500000]);
  assert.deepEqual(cari('2027-02', '10-1120'), ['2027-02', '10-1120', 9000000, 0, 17500000]);
  assert.deepEqual(cari('2027-01', '10-4110'), ['2027-01', '10-4110', 0, 9000000, 9000000]);
  assert.equal(cari('2027-02', '10-4110')[4], 18000000);
  // Jurnal batal + pembalik = saldo kembali seperti semula.
  const asli = { id: 'X', tanggal: '2027-02-01', entitas: '10' };
  s = S.terapkanSaldo(s, S.jurnalPembalik(asli, contoh['Gaji Ayah masuk'], null, 'c').baris, '2027-02', normal);
  assert.equal(cari('2027-02', '10-1120')[4], 8500000);
});

test('urutan baris saldo tidak memengaruhi kumulatif', () => {
  const rows = [['2027-02', '10-1120', 100, 0, 0], ['2027-01', '10-1120', 50, 0, 0]];
  const out = plain(S.hitungKumulatif(rows, normal));
  assert.deepEqual(out.map((r) => r[4]), [50, 150]);
});

test('token: hex, perangkat menunggu, nonaktif, pengguna nonaktif, peran', () => {
  assert.equal(S.bytesKeHex([0, 15, -1, 127, -128]), '000fff7f80');
  const pengguna = [
    ['ayah@contoh', 'Ayah', 'Admin', '10,20,30', true, ''],
    ['op@contoh', 'Karyawan', 'Operator', '30', 'TRUE', ''],
    ['lama@contoh', 'Lama', 'Pengelola', '10', false, ''],
  ];
  const perangkat = [
    ['P-1', 'Ayah@Contoh', 'HP Ayah', 'h1', 'aktif'],
    ['P-2', 'op@contoh', 'HP kasir', 'h2', 'menunggu'],
    ['P-3', 'op@contoh', 'HP lama', 'h3', 'nonaktif'],
    ['P-4', 'lama@contoh', 'HP', 'h4', 'aktif'],
    ['P-5', 'asing@contoh', 'HP', 'h5', 'aktif'],
  ];
  const ok = plain(S.cekToken('h1', perangkat, pengguna));
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.user.entitas_boleh, ['10', '20', '30']);
  assert.equal(ok.user.email, 'ayah@contoh');
  assert.equal(S.cekToken('h2', perangkat, pengguna).menunggu, true);
  assert.match(S.cekToken('h3', perangkat, pengguna).galat, /dinonaktifkan/);
  assert.match(S.cekToken('h4', perangkat, pengguna).galat, /Pengguna dinonaktifkan/);
  assert.match(S.cekToken('h5', perangkat, pengguna).galat, /tidak terdaftar/);
  assert.match(S.cekToken('zz', perangkat, pengguna).galat, /tidak dikenal/);
  assert.match(S.cekToken('', perangkat, pengguna).galat, /Token tidak ada/);
});

test('hak baca dan tulis per entitas', () => {
  assert.equal(S.bolehTulis(admin, '20'), true);
  assert.equal(S.bolehTulis(operator, '10'), false);
  assert.equal(S.bolehTulis(lihat, '10'), false);
  assert.equal(S.bolehBaca(lihat, '10'), true);
  assert.equal(S.bolehBaca(operator, '10'), false);
  assert.equal(S.bolehTulis({ ...admin, aktif: false }, '10'), false);
});

test('urai permintaan', () => {
  assert.match(S.uraiPermintaan('bukan json').galat, /bukan JSON/);
  assert.match(S.uraiPermintaan('{}').galat, /Aksi wajib/);
  assert.deepEqual(plain(S.uraiPermintaan('{"aksi":"ping"}')), { aksi: 'ping', token: '', data: {} });
});

test('backup: simpan 30 harian terakhir + tanggal 1 selama 12 bulan', () => {
  const nama = [];
  const d = new Date(Date.UTC(2027, 0, 1));
  for (let i = 0; i < 400; i++) {
    nama.push('FinHome_DB_backup_' + new Date(d.getTime() + i * 864e5).toISOString().slice(0, 10));
  }
  const buang = plain(S.backupDibuang(nama));
  const simpan = nama.map((n) => n.slice(-10)).filter((t) => !buang.includes(t));
  assert.equal(simpan.length, 30 + 12 - 1); // 1 Feb 2028 termasuk 30 harian terakhir
  assert.ok(simpan.includes('2028-02-04'));
  assert.ok(simpan.includes('2027-03-01'));
  assert.ok(!simpan.includes('2027-02-01'));
  assert.ok(!simpan.includes('2027-06-15'));
});

test('mulai buku 1 Des 2026: periode dari 2026-12, tahun buku 1 Jan – 31 Des', () => {
  const p = plain(S.periodeSejak('2026-12-01', 2027)).map((r) => r[0]);
  assert.equal(p[0], '2026-12');
  assert.equal(p.length, 13);
  assert.equal(p[12], '2027-12');
  assert.equal(S.MULAI_BUKU, '2026-12-01');
  const c = { ...ctx(), periode: Object.fromEntries(p.map((x) => [x, 'buka'])), mulai_buku: '2026-12-01' };
  assert.deepEqual(plain(S.validateJurnal(j(contoh['Gaji Ayah masuk'], { tanggal: '2026-12-06' }), c)), []);
  assert.ok(plain(S.validateJurnal(j(contoh['Gaji Ayah masuk'], { tanggal: '2026-11-30' }), c)).some((x) => /mulai buku/.test(x)));
});

test('ubah mulai buku ditolak bila format salah atau melewati jurnal yang ada', () => {
  assert.equal(S.cekMulaiBuku('2026-12-01', ['2026-12-06']), '');
  assert.match(S.cekMulaiBuku('1/12/2026', []), /Format/);
  assert.match(S.cekMulaiBuku('2027-01-01', ['2026-12-06']), /1 jurnal sebelum/);
});

test('pendapatan & biaya mulai nol tiap 1 Januari; kas, utang, modal berlanjut', () => {
  let s = [];
  s = S.terapkanSaldo(s, contoh['Gaji Ayah masuk'], '2026-12', normal);
  s = S.terapkanSaldo(s, contoh['Gaji Ayah masuk'], '2027-01', normal);
  const cari = (p, a) => plain(s).find((r) => r[0] === p && r[1] === a);
  assert.equal(cari('2027-01', '10-1120')[4], 18000000);
  assert.equal(cari('2026-12', '10-4110')[4], 9000000);
  assert.equal(cari('2027-01', '10-4110')[4], 9000000);
  assert.equal(S.akunNominal('10-5110'), true);
  assert.equal(S.akunNominal('30-2210'), false);
});

test('kode reset PIN: benar, salah, kedaluwarsa, terlalu banyak coba', () => {
  const rec = { hash: 'abc', sampai: 1000, coba: 0 };
  assert.equal(S.periksaKodeReset(rec, 'abc', 500).ok, true);
  assert.equal(S.periksaKodeReset(rec, 'xyz', 500).salah, true);
  assert.match(S.periksaKodeReset(rec, 'abc', 1001).galat, /kedaluwarsa/);
  assert.match(S.periksaKodeReset({ ...rec, coba: 5 }, 'abc', 500).galat, /Terlalu banyak/);
  assert.match(S.periksaKodeReset(null, 'abc', 500).galat, /tidak ada/);
});
