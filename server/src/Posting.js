/**
 * Fase 2: aturan pembukuan. Bagian atas murni (diuji dengan Node), bagian bawah menulis ke Sheet.
 *
 * Bentuk jurnal dari aplikasi:
 * { client_id, tanggal: 'YYYY-MM-DD', entitas: '10', jenis: 'catat', keterangan, ref,
 *   baris: [{ akun: '10-1120', debit: 0, kredit: 50000, tag_jenis, tag_nilai, catatan }] }
 */

var STATUS_AKUN_DITOLAK = ['Hapus'];

function periodeDari_(tanggal) {
  return String(tanggal).slice(0, 7);
}

function tanggalValid_(t) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(t))) return false;
  var d = new Date(t + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === t;
}

function bolehTulis(user, entitas) {
  if (!user || !user.aktif) return false;
  if (user.peran === 'Lihat') return false;
  return user.entitas_boleh.indexOf(String(entitas)) >= 0;
}

function bolehBaca(user, entitas) {
  return !!(user && user.aktif && user.entitas_boleh.indexOf(String(entitas)) >= 0);
}

/**
 * Periksa satu jurnal. ctx = { akun: {kode: {status, nama}}, periode: {'2027-01': 'buka'},
 * user: {email, peran, entitas_boleh: ['10'], aktif}, mulai_buku: '2027-01-01' }.
 * Mengembalikan daftar galat; kosong = boleh diposting.
 */
function validateJurnal(j, ctx) {
  var errs = [];
  if (!j || typeof j !== 'object') return ['Data jurnal kosong'];
  if (!j.client_id || String(j.client_id).length < 8) errs.push('client_id wajib (minimal 8 karakter)');
  var ent = String(j.entitas || '');
  if (!/^\d{2}$/.test(ent)) errs.push('Entitas tidak valid: ' + ent);
  if (!tanggalValid_(j.tanggal)) {
    errs.push('Tanggal tidak valid: ' + j.tanggal);
  } else {
    if (ctx.mulai_buku && j.tanggal < ctx.mulai_buku) errs.push('Tanggal sebelum mulai buku ' + ctx.mulai_buku);
    var st = ctx.periode[periodeDari_(j.tanggal)];
    if (!st) errs.push('Periode ' + periodeDari_(j.tanggal) + ' belum dibuat');
    else if (st !== 'buka') errs.push('Periode ' + periodeDari_(j.tanggal) + ' sudah ditutup');
  }
  if (!bolehTulis(ctx.user, ent)) errs.push('Pengguna tidak boleh menulis ke entitas ' + ent);

  var baris = j.baris || [];
  if (baris.length < 2) errs.push('Jurnal minimal 2 baris');
  var totD = 0, totK = 0;
  baris.forEach(function (b, i) {
    var no = 'Baris ' + (i + 1) + ': ';
    var d = Number(b.debit || 0), k = Number(b.kredit || 0);
    if (!isFinite(d) || !isFinite(k) || d < 0 || k < 0) { errs.push(no + 'nominal tidak valid'); return; }
    if (d % 1 !== 0 || k % 1 !== 0) errs.push(no + 'nominal harus rupiah bulat');
    if ((d > 0) === (k > 0)) errs.push(no + 'isi debit atau kredit saja, dan lebih dari 0');
    totD += d; totK += k;
    var a = ctx.akun[b.akun];
    if (!a) errs.push(no + 'akun tidak ada: ' + b.akun);
    else {
      if (STATUS_AKUN_DITOLAK.indexOf(a.status) >= 0) errs.push(no + 'akun berstatus ' + a.status + ': ' + b.akun);
      if (String(b.akun).slice(0, 2) !== ent) errs.push(no + 'akun ' + b.akun + ' bukan milik entitas ' + ent);
    }
  });
  if (baris.length >= 2 && totD !== totK) errs.push('Tidak seimbang: debit ' + totD + ' ≠ kredit ' + totK);
  return errs;
}

/** Jurnal dari Operator menunggu persetujuan; peran lain langsung diposting. */
function statusAwal(user) {
  return user.peran === 'Operator' ? 'draf' : 'posting';
}

/** Baris tab Jurnal dan JurnalBaris sesuai urutan kolom SCHEMA. */
function jurnalRows(j, id, user, waktu, status) {
  var header = [id, j.tanggal, String(j.entitas), j.jenis || 'catat', j.keterangan || '', j.ref || '', status,
    user.email, waktu, status === 'posting' ? user.email : '', status === 'posting' ? waktu : '',
    String(j.client_id), j.id_pembalik || ''];
  var lines = j.baris.map(function (b, i) {
    return [id, i + 1, b.akun, Number(b.debit || 0), Number(b.kredit || 0), b.tag_jenis || '', b.tag_nilai || '', b.catatan || ''];
  });
  return { header: header, lines: lines };
}

/** Jurnal pembalik: debit dan kredit ditukar, tanggal = tanggal batal (default tanggal asli). */
function jurnalPembalik(asli, barisAsli, tanggal, clientId) {
  return {
    client_id: clientId,
    tanggal: tanggal || asli.tanggal,
    entitas: asli.entitas,
    jenis: 'batal',
    keterangan: 'Batal: ' + (asli.keterangan || asli.id),
    ref: asli.id,
    id_pembalik: asli.id,
    baris: barisAsli.map(function (b) {
      return { akun: b.akun, debit: Number(b.kredit || 0), kredit: Number(b.debit || 0), tag_jenis: b.tag_jenis, tag_nilai: b.tag_nilai, catatan: b.catatan || '' };
    })
  };
}

/** Nomor jurnal: J-YYYYMMDD-NNNN, urut per tanggal. idsAda = semua id jurnal yang sudah ada. */
function nomorJurnal(tanggal, idsAda) {
  var awal = 'J-' + tanggal.replace(/-/g, '') + '-';
  var maks = 0;
  idsAda.forEach(function (id) {
    if (String(id).indexOf(awal) === 0) maks = Math.max(maks, Number(String(id).slice(awal.length)) || 0);
  });
  return awal + ('000' + (maks + 1)).slice(-4);
}

/**
 * Tambah mutasi baris jurnal ke ringkasan tab Saldo, lalu hitung ulang saldo_akhir kumulatif.
 * rows: [periode, kode_akun, debit, kredit, saldo_akhir]; normal: {kode: 'Debit'|'Kredit'}.
 * saldo_akhir mengikuti saldo normal (positif = saldo wajar akun itu).
 */
function terapkanSaldo(rows, lines, periode, normal) {
  var idx = {};
  var out = rows.map(function (r) { return r.slice(); });
  out.forEach(function (r, i) { idx[r[0] + '|' + r[1]] = i; });
  lines.forEach(function (l) {
    var k = periode + '|' + l.akun;
    if (idx[k] === undefined) { idx[k] = out.length; out.push([periode, l.akun, 0, 0, 0]); }
    var r = out[idx[k]];
    r[2] = Number(r[2]) + Number(l.debit || 0);
    r[3] = Number(r[3]) + Number(l.kredit || 0);
  });
  return hitungKumulatif(out, normal);
}

/** Akun nominal (kelas 4–9: pendapatan, biaya, lain-lain) dimulai dari nol setiap tahun buku (1 Januari). */
function akunNominal(kode) { return String(kode).charAt(3) >= '4'; }

function hitungKumulatif(rows, normal) {
  var out = rows.slice().sort(function (a, b) {
    return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
  });
  var jalan = {}, tahun = {};
  out.forEach(function (r) {
    var tanda = normal[r[1]] === 'Kredit' ? -1 : 1;
    var th = String(r[0]).slice(0, 4);
    if (akunNominal(r[1]) && tahun[r[1]] !== th) jalan[r[1]] = 0;
    tahun[r[1]] = th;
    jalan[r[1]] = (jalan[r[1]] || 0) + (Number(r[2]) - Number(r[3])) * tanda;
    r[4] = jalan[r[1]];
  });
  return out;
}

/** Satu paket = beberapa jurnal yang harus masuk bersama (mis. setor modal Keluarga → Laundry). */
function validatePaket(paket, ctx) {
  var errs = [];
  if (!paket || !paket.length) return ['Paket kosong'];
  var ids = {};
  paket.forEach(function (j, i) {
    validateJurnal(j, ctx).forEach(function (e) { errs.push('Jurnal ' + (i + 1) + ': ' + e); });
    if (ids[j.client_id]) errs.push('client_id ganda di paket: ' + j.client_id);
    ids[j.client_id] = true;
  });
  return errs;
}

// ---------- Bagian yang menulis ke Sheet ----------

function konteksPosting_(user) {
  var akun = {}, normal = {};
  readRows_('COA').forEach(function (r) { akun[r[0]] = { nama: r[1], status: r[6] }; normal[r[0]] = r[5]; });
  var periode = {};
  readRows_('Periode').forEach(function (r) { periode[String(r[0])] = r[1]; });
  var mulai = '';
  readRows_('Setting').forEach(function (r) { if (r[0] === 'mulai_buku') mulai = String(r[1]).slice(0, 10); });
  return { akun: akun, normal: normal, periode: periode, user: user, mulai_buku: mulai || MULAI_BUKU };
}

function cariClientId_(clientId) {
  var hasil = null;
  readRows_('Jurnal').some(function (r) {
    if (String(r[11]) === String(clientId)) { hasil = { id: r[0], status: r[6] }; return true; }
    return false;
  });
  return hasil;
}

/**
 * Posting satu paket jurnal (1 jurnal biasa = paket berisi 1). Semua lolos atau tidak ada yang ditulis.
 * Kiriman ulang dengan client_id yang sama mengembalikan hasil lama tanpa menulis lagi.
 */
function postPaket_(paket, user) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var lama = paket.map(function (j) { return cariClientId_(j.client_id); });
    if (lama.every(function (x) { return x; })) return { ok: true, ulang: true, jurnal: lama };
    if (lama.some(function (x) { return x; })) throw new Error('Sebagian paket sudah tercatat; periksa riwayat');

    var ctx = konteksPosting_(user);
    var errs = validatePaket(paket, ctx);
    if (errs.length) return { ok: false, galat: errs };

    var waktu = nowIso_();
    var ids = readRows_('Jurnal').map(function (r) { return r[0]; });
    var status = statusAwal(user);
    var hasil = [];
    var saldo = readRows_('Saldo');
    paket.forEach(function (j) {
      var id = nomorJurnal(j.tanggal, ids);
      ids.push(id);
      var rows = jurnalRows(j, id, user, waktu, status);
      appendRow_('Jurnal', rows.header);
      sheet_('JurnalBaris').getRange(sheet_('JurnalBaris').getLastRow() + 1, 1, rows.lines.length, rows.lines[0].length).setValues(rows.lines);
      if (status === 'posting') saldo = terapkanSaldo(saldo, j.baris, periodeDari_(j.tanggal), ctx.normal);
      hasil.push({ id: id, status: status, client_id: j.client_id });
    });
    if (status === 'posting') writeRows_('Saldo', saldo);
    writeLog_('postJurnal', 'Jurnal', hasil.map(function (h) { return h.id; }).join(','), '', status);
    return { ok: true, jurnal: hasil };
  } finally {
    lock.releaseLock();
  }
}

function bacaJurnal_(id) {
  var h = null;
  readRows_('Jurnal').some(function (r) {
    if (r[0] === id) { h = { id: r[0], tanggal: fmtTanggal_(r[1]), entitas: String(r[2]), keterangan: r[4], status: r[6] }; return true; }
    return false;
  });
  if (!h) return null;
  h.baris = readRows_('JurnalBaris').filter(function (r) { return r[0] === id; }).map(function (r) {
    return { akun: r[2], debit: Number(r[3]), kredit: Number(r[4]), tag_jenis: r[5], tag_nilai: r[6], catatan: r[7] || '' };
  });
  return h;
}

function fmtTanggal_(v) {
  return v instanceof Date ? Utilities.formatDate(v, 'Asia/Jakarta', 'yyyy-MM-dd') : String(v).slice(0, 10);
}

/** Batalkan jurnal terposting dengan jurnal pembalik; jurnal asli diberi status 'batal'. */
function batalJurnal_(id, tanggal, clientId, user) {
  var asli = bacaJurnal_(id);
  if (!asli) return { ok: false, galat: ['Jurnal tidak ada: ' + id] };
  if (asli.status !== 'posting') return { ok: false, galat: ['Hanya jurnal berstatus posting yang bisa dibatalkan'] };
  var hasil = postPaket_([jurnalPembalik(asli, asli.baris, tanggal, clientId)], user);
  if (hasil.ok && !hasil.ulang) setStatusJurnal_(id, 'batal');
  return hasil;
}

/** Admin/Pengelola menyetujui draf Operator: status jadi posting dan saldo diperbarui. */
function setujuiJurnal_(ids, user) {
  if (user.peran !== 'Admin' && user.peran !== 'Pengelola') return { ok: false, galat: ['Hanya Admin atau Pengelola'] };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ctx = konteksPosting_(user);
    var saldo = readRows_('Saldo');
    var ok = [];
    ids.forEach(function (id) {
      var j = bacaJurnal_(id);
      if (!j || j.status !== 'draf') return;
      if (ctx.periode[periodeDari_(j.tanggal)] !== 'buka') return;
      saldo = terapkanSaldo(saldo, j.baris, periodeDari_(j.tanggal), ctx.normal);
      setStatusJurnal_(id, 'posting', user.email);
      ok.push(id);
    });
    writeRows_('Saldo', saldo);
    writeLog_('setujui', 'Jurnal', ok.join(','), 'draf', 'posting');
    return { ok: true, disetujui: ok };
  } finally {
    lock.releaseLock();
  }
}

function setStatusJurnal_(id, status, olehEmail) {
  var sh = sheet_('Jurnal');
  var ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (ids[i][0] === id) {
      sh.getRange(i + 2, 7).setValue(status);
      if (olehEmail) sh.getRange(i + 2, 10, 1, 2).setValues([[olehEmail, nowIso_()]]);
      return;
    }
  }
}

/** Hitung ulang seluruh tab Saldo dari jurnal berstatus posting/batal (jurnal batal tetap dihitung bersama pembaliknya). */
function hitungUlangSaldo() {
  var status = {}, periode = {};
  readRows_('Jurnal').forEach(function (r) { status[r[0]] = r[6]; periode[r[0]] = periodeDari_(fmtTanggal_(r[1])); });
  var normal = {};
  readRows_('COA').forEach(function (r) { normal[r[0]] = r[5]; });
  var saldo = [];
  readRows_('JurnalBaris').forEach(function (r) {
    if (status[r[0]] !== 'posting' && status[r[0]] !== 'batal') return;
    saldo = terapkanSaldo(saldo, [{ akun: r[2], debit: r[3], kredit: r[4] }], periode[r[0]], normal);
  });
  writeRows_('Saldo', saldo);
  writeLog_('hitungUlangSaldo', 'Saldo', '', '', saldo.length + ' baris');
  return saldo.length + ' baris saldo';
}
