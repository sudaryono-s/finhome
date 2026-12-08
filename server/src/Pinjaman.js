/**
 * Fase 4.4: jadwal pinjaman pribadi. Sisa pinjaman dibaca dari saldo akun; tab Pinjaman hanya
 * menyimpan jadwal (pokok awal, angsuran per bulan, tanggal jatuh tempo).
 * Kolom: id, id_kontak, jenis, kode_akun, pokok, angsuran, mulai, jatuh_tempo_hari, status, catatan
 */

/** Bagian murni: periksa isian jadwal. akunInfo = {kode: {status}} */
function cekJadwalPinjaman(d, akunInfo) {
  var g = [];
  var akun = String(d.kode_akun || '');
  if (!/^\d{2}-(121[0-8]|24[0-8]\d)$/.test(akun)) g.push('Akun bukan akun pinjaman pribadi: ' + akun);
  else if (!akunInfo[akun]) g.push('Akun tidak ada di COA: ' + akun);
  else if (akunInfo[akun].status === 'Hapus') g.push('Akun berstatus Hapus: ' + akun);
  ['pokok', 'angsuran'].forEach(function (k) {
    var n = Number(d[k]);
    if (!isFinite(n) || n < 0 || n % 1 !== 0) g.push(k + ' harus rupiah bulat ≥ 0');
  });
  var h = Number(d.jatuh_tempo_hari);
  if (!(h >= 1 && h <= 28 && h % 1 === 0)) g.push('Tanggal jatuh tempo harus 1–28');
  if (d.mulai && !/^\d{4}-\d{2}-\d{2}$/.test(String(d.mulai))) g.push('Tanggal mulai harus YYYY-MM-DD');
  if (['aktif', 'lunas'].indexOf(d.status || 'aktif') < 0) g.push('Status harus aktif atau lunas');
  return g;
}

/** Bagian murni: satu jadwal per akun; baris lama untuk akun yang sama diganti. */
function pasangJadwalPinjaman(rows, d) {
  var akun = String(d.kode_akun);
  var baru = ['PJ-' + akun, '', akun.charAt(3) === '1' ? 'piutang' : 'utang', akun, Number(d.pokok) || 0, Number(d.angsuran) || 0,
    String(d.mulai || ''), Number(d.jatuh_tempo_hari), d.status || 'aktif', String(d.catatan || '').slice(0, 200)];
  var ada = false;
  var out = rows.map(function (r) { if (String(r[3]) === akun) { ada = true; return baru; } return r; });
  if (!ada) out.push(baru);
  return out;
}

function jadwalPinjamanUntuk_(u) {
  return readRows_('Pinjaman').filter(function (r) { return r[3] && bolehBaca(u, String(r[3]).slice(0, 2)); }).map(function (r) {
    return { id: r[0], jenis: r[2], kode_akun: String(r[3]), pokok: Number(r[4]) || 0, angsuran: Number(r[5]) || 0,
      mulai: fmtTanggal_(r[6]), jatuh_tempo_hari: Number(r[7]) || 1, status: r[8] || 'aktif', catatan: r[9] || '' };
  });
}

function simpanJadwalPinjaman_(d, u) {
  if (u.peran !== 'Admin' && u.peran !== 'Pengelola') return { ok: false, galat: ['Hanya Admin atau Pengelola yang bisa mengatur jadwal'] };
  if (!bolehTulis(u, String(d.kode_akun || '').slice(0, 2))) return { ok: false, galat: ['Tidak boleh menulis ke entitas ini'] };
  var akunInfo = {};
  readRows_('COA').forEach(function (r) { akunInfo[r[0]] = { status: r[6] }; });
  var g = cekJadwalPinjaman(d, akunInfo);
  if (g.length) return { ok: false, galat: g };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    writeRows_('Pinjaman', pasangJadwalPinjaman(readRows_('Pinjaman'), d));
    writeLog_('jadwalPinjaman', 'Pinjaman', 'PJ-' + d.kode_akun, '', JSON.stringify({ pokok: d.pokok, angsuran: d.angsuran, jatuh_tempo_hari: d.jatuh_tempo_hari, status: d.status }));
  } finally {
    lock.releaseLock();
  }
  return { ok: true, pinjaman: jadwalPinjamanUntuk_(u) };
}
