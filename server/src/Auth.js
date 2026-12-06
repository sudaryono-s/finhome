/**
 * Fase 2: akses per perangkat. HP mendaftar → mendapat token acak (hanya disimpan di HP) →
 * server menyimpan hash-nya dengan status 'menunggu' → Admin menyetujui dari menu Sheet.
 * Setiap permintaan membawa token; tanpa token sah server tidak mengembalikan data.
 */

var MAKS_PERANGKAT_MENUNGGU = 5;
var MAKS_PERMINTAAN_PER_MENIT = 60;

/** Byte bertanda (hasil Utilities.computeDigest) → hex. */
function bytesKeHex(bytes) {
  return bytes.map(function (b) { var v = (b + 256) % 256; return (v < 16 ? '0' : '') + v.toString(16); }).join('');
}

function parsePengguna(r) {
  return {
    email: String(r[0]).trim().toLowerCase(),
    nama: r[1],
    peran: r[2],
    entitas_boleh: String(r[3]).split(',').map(function (s) { return s.trim(); }).filter(String),
    aktif: r[4] === true || String(r[4]).toUpperCase() === 'TRUE'
  };
}

/**
 * Cocokkan hash token dengan tab Perangkat dan Pengguna.
 * Mengembalikan { ok, user, perangkat } atau { ok: false, galat }.
 */
function cekToken(tokenHash, perangkatRows, penggunaRows) {
  if (!tokenHash) return { ok: false, galat: 'Token tidak ada' };
  var p = null;
  perangkatRows.some(function (r) { if (r[3] === tokenHash) { p = r; return true; } return false; });
  if (!p) return { ok: false, galat: 'Perangkat tidak dikenal' };
  if (p[4] === 'menunggu') return { ok: false, galat: 'Perangkat menunggu persetujuan Admin', menunggu: true };
  if (p[4] !== 'aktif') return { ok: false, galat: 'Perangkat dinonaktifkan' };
  var email = String(p[1]).trim().toLowerCase();
  var u = null;
  penggunaRows.some(function (r) { if (String(r[0]).trim().toLowerCase() === email) { u = parsePengguna(r); return true; } return false; });
  if (!u) return { ok: false, galat: 'Pengguna tidak terdaftar' };
  if (!u.aktif) return { ok: false, galat: 'Pengguna dinonaktifkan' };
  if (PERAN.indexOf(u.peran) < 0) return { ok: false, galat: 'Peran tidak dikenal: ' + u.peran };
  return { ok: true, user: u, perangkat: p[0] };
}

// ---------- Bagian yang memakai layanan Google ----------

function hashToken_(token) {
  return bytesKeHex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token), Utilities.Charset.UTF_8));
}

function autentikasi_(token) {
  var h = hashToken_(token || '');
  var hasil = cekToken(h, readRows_('Perangkat'), readRows_('Pengguna'));
  if (!hasil.ok) return hasil;
  var cache = CacheService.getScriptCache();
  var kunci = 'rl_' + h.slice(0, 16) + '_' + Math.floor(Date.now() / 60000);
  var n = Number(cache.get(kunci) || 0) + 1;
  cache.put(kunci, String(n), 120);
  if (n > MAKS_PERMINTAAN_PER_MENIT) return { ok: false, galat: 'Terlalu banyak permintaan, coba lagi sebentar' };
  return hasil;
}

/** Dipanggil aplikasi tanpa token. Token dikembalikan sekali saja; server hanya menyimpan hash-nya. */
function daftarPerangkat_(email, namaPerangkat) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) return { ok: false, galat: 'Email tidak valid' };
  if (!String(namaPerangkat || '').trim()) return { ok: false, galat: 'Nama perangkat wajib' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var rows = readRows_('Perangkat');
    var menunggu = rows.filter(function (r) { return r[4] === 'menunggu'; }).length;
    if (menunggu >= MAKS_PERANGKAT_MENUNGGU) return { ok: false, galat: 'Terlalu banyak perangkat menunggu persetujuan' };
    var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    var id = 'P-' + Utilities.getUuid().slice(0, 8);
    appendRow_('Perangkat', [id, email, String(namaPerangkat).slice(0, 40), hashToken_(token), 'menunggu', nowIso_(), '']);
    writeLog_('daftarPerangkat', 'Perangkat', id, '', email);
    return { ok: true, id: id, token: token, status: 'menunggu' };
  } finally {
    lock.releaseLock();
  }
}

// ---------- Lupa PIN ----------
// PIN tidak pernah dikirim ke server; yang direset adalah token perangkat. Kode 6 angka
// (lewat email ke alamat yang terdaftar, atau dibuat Admin dari menu) ditukar dengan token baru,
// lalu HP mengunci token baru itu dengan PIN baru. Status perangkat tetap aktif.

var KODE_RESET_MENIT = 15;
var KODE_RESET_MAKS_COBA = 5;
var KODE_RESET_MAKS_KIRIM_PER_JAM = 3;

/** Bagian murni: periksa kode reset. rec = {hash, sampai, coba} atau null. */
function periksaKodeReset(rec, hashKode, sekarangMs) {
  if (!rec) return { ok: false, galat: 'Kode tidak ada atau sudah kedaluwarsa. Minta kode baru.' };
  if (sekarangMs > rec.sampai) return { ok: false, galat: 'Kode sudah kedaluwarsa. Minta kode baru.' };
  if (rec.coba >= KODE_RESET_MAKS_COBA) return { ok: false, galat: 'Terlalu banyak percobaan. Minta kode baru.' };
  if (rec.hash !== hashKode) return { ok: false, galat: 'Kode salah', salah: true };
  return { ok: true };
}

function cariPerangkat_(id) {
  var rows = readRows_('Perangkat');
  for (var i = 0; i < rows.length; i++) if (rows[i][0] === id) return { baris: i + 2, row: rows[i] };
  return null;
}

/** Buat kode reset untuk perangkat aktif, simpan hash-nya 15 menit. Mengembalikan kode (teks). */
function buatKodeReset_(id) {
  var kode = String(Math.floor(Math.random() * 1e6) + 1e6).slice(1);
  var rec = { hash: hashToken_(kode), sampai: Date.now() + KODE_RESET_MENIT * 60000, coba: 0 };
  CacheService.getScriptCache().put('reset_' + id, JSON.stringify(rec), KODE_RESET_MENIT * 60 + 60);
  return kode;
}

/** Aksi tanpa token: kirim kode ke email yang tercatat untuk perangkat ini. */
function lupaPin_(id, email) {
  var p = cariPerangkat_(String(id || ''));
  email = String(email || '').trim().toLowerCase();
  // Jawaban sama untuk ID/email yang salah, agar tidak bisa dipakai menebak perangkat.
  var umum = { ok: true, pesan: 'Bila HP ini terdaftar, kode dikirim ke ' + email + '. Berlaku ' + KODE_RESET_MENIT + ' menit.' };
  if (!p || String(p.row[1]).trim().toLowerCase() !== email || p.row[4] !== 'aktif') return umum;
  var cache = CacheService.getScriptCache();
  var kunciJam = 'resetkirim_' + id + '_' + Math.floor(Date.now() / 3600000);
  var n = Number(cache.get(kunciJam) || 0);
  if (n >= KODE_RESET_MAKS_KIRIM_PER_JAM) return { ok: false, galat: 'Kode sudah dikirim ' + n + ' kali dalam satu jam. Coba lagi nanti atau minta kode ke Admin.' };
  cache.put(kunciJam, String(n + 1), 3700);
  var kode = buatKodeReset_(id);
  MailApp.sendEmail(email, 'Kode reset PIN FinHome: ' + kode,
    'Kode reset PIN untuk ' + p.row[2] + ' (' + id + '): ' + kode + '\n\n' +
    'Berlaku ' + KODE_RESET_MENIT + ' menit. Masukkan di aplikasi FinHome, lalu buat PIN baru.\n' +
    'Bila Anda tidak meminta kode ini, abaikan email ini.');
  writeLog_('lupaPin', 'Perangkat', id, '', 'kode dikirim ke email');
  return umum;
}

/** Aksi tanpa token: tukar kode dengan token baru. */
function resetPin_(id, kode) {
  id = String(id || '');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var cache = CacheService.getScriptCache();
    var raw = cache.get('reset_' + id);
    var rec = raw ? JSON.parse(raw) : null;
    var cek = periksaKodeReset(rec, hashToken_(String(kode || '').trim()), Date.now());
    if (!cek.ok) {
      if (cek.salah) { rec.coba++; cache.put('reset_' + id, JSON.stringify(rec), Math.max(60, Math.ceil((rec.sampai - Date.now()) / 1000) + 60)); }
      return { ok: false, galat: cek.galat };
    }
    var p = cariPerangkat_(id);
    if (!p || p.row[4] !== 'aktif') return { ok: false, galat: 'Perangkat tidak aktif' };
    var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    sheet_('Perangkat').getRange(p.baris, 4).setValue(hashToken_(token));
    cache.remove('reset_' + id);
    writeLog_('resetPin', 'Perangkat', id, '', 'token diganti');
    return { ok: true, token: token };
  } finally {
    lock.releaseLock();
  }
}

/** Cara lain bila email tidak bisa dibuka: Admin membuat kode dan memberikannya langsung (mis. lewat WA). */
function menuKodeResetPin() {
  var ui = SpreadsheetApp.getUi();
  var aktif = readRows_('Perangkat').filter(function (r) { return r[4] === 'aktif'; });
  if (!aktif.length) { ui.alert('Tidak ada perangkat aktif.'); return; }
  var daftar = aktif.map(function (r) { return r[0] + ' · ' + r[1] + ' · ' + r[2]; }).join('\n');
  var j = ui.prompt('Kode reset PIN', 'Perangkat aktif:\n' + daftar + '\n\nKetik ID perangkat yang lupa PIN:', ui.ButtonSet.OK_CANCEL);
  if (j.getSelectedButton() !== ui.Button.OK) return;
  var id = j.getResponseText().trim();
  if (!aktif.some(function (r) { return r[0] === id; })) { ui.alert('ID tidak ditemukan di perangkat aktif.'); return; }
  var kode = buatKodeReset_(id);
  writeLog_('kodeResetAdmin', 'Perangkat', id, '', 'kode dibuat Admin');
  ui.alert('Kode reset untuk ' + id + ':\n\n' + kode + '\n\nBerlaku ' + KODE_RESET_MENIT + ' menit. Di HP: Lupa PIN → "Saya sudah punya kode".');
}

/** Sekali setelah pembaruan: memicu izin kirim email dan mengirim email uji ke pemilik. */
function ujiEmail() {
  MailApp.sendEmail(currentEmail_(), 'FinHome: uji email', 'Email dari FinHome berfungsi. Kode reset PIN akan dikirim dengan cara ini.');
  SpreadsheetApp.getUi().alert('Email uji dikirim ke ' + currentEmail_() + '. Sisa kuota hari ini: ' + MailApp.getRemainingDailyQuota());
}

function ubahStatusPerangkat_(id, status) {
  var sh = sheet_('Perangkat');
  var rows = readRows_('Perangkat');
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] === id) {
      sh.getRange(i + 2, 5).setValue(status);
      writeLog_('perangkat_' + status, 'Perangkat', id, rows[i][4], status);
      return rows[i];
    }
  }
  return null;
}

// ---------- Menu Admin di Spreadsheet ----------

function menuSetujuiPerangkat() {
  var ui = SpreadsheetApp.getUi();
  var tunggu = readRows_('Perangkat').filter(function (r) { return r[4] === 'menunggu'; });
  if (!tunggu.length) { ui.alert('Tidak ada perangkat yang menunggu.'); return; }
  var daftar = tunggu.map(function (r) { return r[0] + ' · ' + r[1] + ' · ' + r[2]; }).join('\n');
  var jawab = ui.prompt('Setujui perangkat', 'Menunggu:\n' + daftar + '\n\nKetik ID perangkat yang disetujui:', ui.ButtonSet.OK_CANCEL);
  if (jawab.getSelectedButton() !== ui.Button.OK) return;
  var id = jawab.getResponseText().trim();
  var p = tunggu.filter(function (r) { return r[0] === id; })[0];
  if (!p) { ui.alert('ID tidak ditemukan di daftar menunggu.'); return; }
  var terdaftar = readRows_('Pengguna').some(function (r) { return String(r[0]).trim().toLowerCase() === String(p[1]).toLowerCase(); });
  if (!terdaftar) { ui.alert('Email ' + p[1] + ' belum ada di tab Pengguna. Tambahkan dulu lewat menu Tambah pengguna.'); return; }
  ubahStatusPerangkat_(id, 'aktif');
  ui.alert('Perangkat ' + id + ' aktif.');
}

function menuNonaktifkanPerangkat() {
  var ui = SpreadsheetApp.getUi();
  var jawab = ui.prompt('Nonaktifkan perangkat', 'Ketik ID perangkat (lihat tab Perangkat):', ui.ButtonSet.OK_CANCEL);
  if (jawab.getSelectedButton() !== ui.Button.OK) return;
  ui.alert(ubahStatusPerangkat_(jawab.getResponseText().trim(), 'nonaktif') ? 'Perangkat dinonaktifkan.' : 'ID tidak ditemukan.');
}

function menuTambahPengguna() {
  var ui = SpreadsheetApp.getUi();
  var jawab = ui.prompt('Tambah pengguna',
    'Format: email ; nama ; peran ; entitas\nPeran: ' + PERAN.join('/') + '\nContoh: istri@gmail.com ; Mama ; Pengelola ; 10,20,30',
    ui.ButtonSet.OK_CANCEL);
  if (jawab.getSelectedButton() !== ui.Button.OK) return;
  var p = jawab.getResponseText().split(';').map(function (s) { return s.trim(); });
  if (p.length < 4 || !/@/.test(p[0]) || PERAN.indexOf(p[2]) < 0) { ui.alert('Format tidak sesuai.'); return; }
  var baris = [[p[0].toLowerCase(), p[1], p[2], p[3], true, nowIso_()]];
  writeRows_('Pengguna', upsertRows(readRows_('Pengguna'), baris, 0, 'timpa').rows);
  writeLog_('tambahPengguna', 'Pengguna', p[0], '', p[2] + ' ' + p[3]);
  ui.alert('Pengguna ' + p[0] + ' disimpan sebagai ' + p[2] + '.');
}
