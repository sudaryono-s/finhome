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
  return sh.getRange(2, 1, n, sh.getLastColumn()).getValues();
}

/** Tulis ulang seluruh data di bawah header; baris sisa lama dibersihkan. */
function writeRows_(tab, rows) {
  var sh = sheet_(tab);
  var lama = sh.getLastRow() - 1;
  if (lama > 0) sh.getRange(2, 1, lama, sh.getLastColumn()).clearContent();
  if (!rows.length) return;
  var w = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
  var data = rows.map(function (r) { while (r.length < w) r.push(''); return r; });
  sh.getRange(2, 1, data.length, w).setValues(data);
}

function appendRow_(tab, row) {
  sheet_(tab).appendRow(row);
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
