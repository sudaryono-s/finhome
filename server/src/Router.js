/**
 * Fase 2: satu pintu untuk aplikasi. Aplikasi mengirim POST dengan Content-Type text/plain
 * berisi JSON { aksi, token, data }. Balasan selalu JSON { ok, ... } atau { ok: false, galat }.
 */

var VERSI_SERVER = '0.8.1';

/** Aksi yang boleh dipanggil tanpa token. */
var AKSI_TANPA_TOKEN = {
  ping: function () { return { ok: true, versi: VERSI_SERVER, waktu: nowIso_() }; },
  daftar: function (d) { return daftarPerangkat_(d.email, d.nama_perangkat); },
  lupaPin: function (d) { return lupaPin_(d.id, d.email); },
  resetPin: function (d) { return resetPin_(d.id, d.kode); }
};

/** Aksi yang butuh token sah; fungsi menerima (data, user). */
var AKSI = {
  status: function (d, u) {
    return { ok: true, user: { email: u.email, nama: u.nama, peran: u.peran, entitas: u.entitas_boleh } };
  },
  bootstrap: function (d, u) { return bootstrap_(u); },
  postJurnal: function (d, u) { return postPaket_([d.jurnal], u); },
  postPaket: function (d, u) { return postPaket_(d.paket || [], u); },
  batalJurnal: function (d, u) {
    var j = bacaJurnal_(d.id);
    if (!j || !bolehTulis(u, j.entitas)) return { ok: false, galat: ['Tidak boleh membatalkan jurnal ini'] };
    return batalJurnal_(d.id, d.tanggal, d.client_id, u);
  },
  draf: function (d, u) { return daftarDraf_(u); },
  setujui: function (d, u) { return setujuiJurnal_(d.ids || [], u); },
  saldo: function (d, u) { return saldoEntitas_(d.entitas, u); },
  riwayat: function (d, u) { return riwayat_(d, u); },
  mutasi: function (d, u) { return mutasi_(d, u); },
  simpanJadwalPinjaman: function (d, u) { return simpanJadwalPinjaman_(d, u); },
  dinas: function (d, u) { return { ok: true, trip: daftarTrip_(u) }; },
  simpanTrip: function (d, u) { return simpanTrip_(d, u); },
  investasi: function (d, u) { return { ok: true, investasi: daftarInvestasi_(u) }; },
  simpanProduk: function (d, u) { return simpanProduk_(d, u); },
  transit: function (d, u) { return { ok: true, transit: daftarTransit_(u) }; }
};

/** Bagian murni: urai badan permintaan. */
function uraiPermintaan(teks) {
  var req;
  try { req = JSON.parse(teks || '{}'); } catch (e) { return { galat: 'Badan permintaan bukan JSON' }; }
  if (!req || typeof req.aksi !== 'string') return { galat: 'Aksi wajib diisi' };
  return { aksi: req.aksi, token: req.token || '', data: req.data || {} };
}

function jawab_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jawab_({ ok: true, aplikasi: 'FinHome', versi: VERSI_SERVER });
}

function doPost(e) {
  var req = uraiPermintaan(e && e.postData ? e.postData.contents : '');
  if (req.galat) return jawab_({ ok: false, galat: req.galat });
  try {
    if (AKSI_TANPA_TOKEN[req.aksi]) return jawab_(AKSI_TANPA_TOKEN[req.aksi](req.data));
    if (!AKSI[req.aksi]) return jawab_({ ok: false, galat: 'Aksi tidak dikenal: ' + req.aksi });
    var auth = autentikasi_(req.token);
    if (!auth.ok) return jawab_({ ok: false, galat: auth.galat, menunggu: !!auth.menunggu });
    return jawab_(AKSI[req.aksi](req.data, auth.user));
  } catch (err) {
    try { writeLog_('galat', req.aksi, '', '', String(err && err.stack || err)); } catch (e2) { /* abaikan */ }
    return jawab_({ ok: false, galat: 'Galat server: ' + (err && err.message || err) });
  }
}

/** Data awal untuk HP: COA, rekening, setting dan saldo, hanya untuk entitas yang boleh dibaca. */
function bootstrap_(u) {
  var boleh = function (kode) { return bolehBaca(u, String(kode).slice(0, 2)); };
  var coa = readRows_('COA').filter(function (r) { return boleh(r[0]) && r[6] !== 'Hapus'; }).map(function (r) {
    return { kode: r[0], nama: r[1], kelompok: r[3], sub: r[4], normal: r[5], status: r[6], ket: r[7] || '' };
  });
  var rek = readRows_('Rekening').filter(function (r) { return boleh(r[0]) && r[5] !== false; }).map(function (r) {
    return { akun: r[0], label: r[1], entitas: r[2], urutan: r[4] };
  });
  var publik = ['mulai_buku', 'promo_n', 'promo_min_kg', 'promo_hadiah_kg', 'promo_masa_berlaku_hari', 'lebar_struk'];
  var setting = {};
  readRows_('Setting').forEach(function (r) { if (publik.indexOf(r[0]) >= 0) setting[r[0]] = r[1]; });
  var periode = readRows_('Periode').map(function (r) { return { periode: String(r[0]), status: r[1] }; });
  return {
    ok: true, versi: VERSI_SERVER,
    user: { email: u.email, nama: u.nama, peran: u.peran, entitas: u.entitas_boleh },
    coa: coa, rekening: rek, setting: setting, periode: periode,
    saldo: readRows_('Saldo').filter(function (r) { return boleh(r[1]); }),
    pinjaman: jadwalPinjamanUntuk_(u),
    trip: daftarTrip_(u),
    investasi: daftarInvestasi_(u),
    transit: daftarTransit_(u)
  };
}

function saldoEntitas_(entitas, u) {
  if (!bolehBaca(u, entitas)) return { ok: false, galat: 'Tidak boleh membaca entitas ' + entitas };
  return { ok: true, saldo: readRows_('Saldo').filter(function (r) { return String(r[1]).slice(0, 2) === String(entitas); }) };
}

function daftarDraf_(u) {
  var baris = readRows_('JurnalBaris');
  var draf = readRows_('Jurnal').filter(function (r) { return r[6] === 'draf' && bolehBaca(u, r[2]); }).map(function (r) {
    return {
      id: r[0], tanggal: fmtTanggal_(r[1]), entitas: String(r[2]), keterangan: r[4], dibuat_oleh: r[7],
      baris: baris.filter(function (b) { return b[0] === r[0]; }).map(function (b) { return { akun: b[2], debit: b[3], kredit: b[4] }; })
    };
  });
  return { ok: true, draf: draf };
}
