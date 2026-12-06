/** Pembantu akses Sheet. Semua tab dibaca/ditulis lewat fungsi ini. */

function ss_() {
  return SpreadsheetApp.getActive();
}

function sheet_(tab) {
  var sh = ss_().getSheetByName(tab);
  if (!sh) throw new Error('Tab tidak ada: ' + tab + ' (jalankan setupDb dulu)');
  return sh;
}

/** Semua baris data (tanpa header). */
function readRows_(tab) {
  var sh = sheet_(tab);
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var rg = sh.getRange(2, 1, n, sh.getLastColumn());
  return pulihkanTeks(rg.getValues(), rg.getDisplayValues(), kolomTeks(tab));
}

/** Kolom teks diformat 'Teks biasa' (@) supaya kode akun dan tanggal tidak diubah Sheets. */
function formatTeks_(sh, tab) {
  var n = Math.max(sh.getMaxRows() - 1, 1);
  kolomTeks(tab).forEach(function (c) { sh.getRange(2, c + 1, n, 1).setNumberFormat('@'); });
}

/** Tulis ulang seluruh data di bawah header; baris sisa lama dibersihkan. */
function writeRows_(tab, rows) {
  var sh = sheet_(tab);
  var lama = sh.getLastRow() - 1;
  if (lama > 0) sh.getRange(2, 1, lama, sh.getLastColumn()).clearContent();
  if (!rows.length) return;
  var w = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
  var data = rows.map(function (r) { while (r.length < w) r.push(''); return r; });
  if (sh.getMaxRows() < data.length + 1) sh.insertRowsAfter(sh.getMaxRows(), data.length + 1 - sh.getMaxRows());
  formatTeks_(sh, tab);
  sh.getRange(2, 1, data.length, w).setValues(data);
}

/** Tambah satu baris di bawah data. Kolom teks diberi format @ dulu: appendRow() bawaan
 *  mengubah "0812..." jadi angka dan "10-1140" jadi tanggal. */
function appendRow_(tab, row) {
  var sh = sheet_(tab);
  var r = sh.getLastRow() + 1;
  if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 1);
  kolomTeks(tab).forEach(function (c) { if (c < row.length) sh.getRange(r, c + 1).setNumberFormat('@'); });
  sh.getRange(r, 1, 1, row.length).setValues([row.map(function (v) { return v === undefined || v === null ? '' : v; })]);
}

function nowIso_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', "yyyy-MM-dd'T'HH:mm:ss");
}

function currentEmail_() {
  return Session.getEffectiveUser().getEmail();
}

function writeLog_(aksi, objek, idObjek, sebelum, sesudah) {
  appendRow_('Log', [nowIso_(), currentEmail_(), aksi, objek, idObjek, sebelum, sesudah]);
}
