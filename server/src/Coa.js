/**
 * COA: validasi dan pemetaan seed ke tab. Fungsi di bagian atas murni (tanpa layanan Google)
 * sehingga bisa diuji dengan Node; importCoa() di bawah yang menulis ke Sheet.
 */

var POLA_KODE = /^(\d{2})-(\d)\d{3}$/;

/** Mengembalikan daftar pesan galat; kosong berarti lulus. */
function validateCoa(seed) {
  var errs = [];
  var ents = {};
  (seed.entities || []).forEach(function (e) { ents[e.code] = e.name; });
  var seen = {};
  var accounts = seed.accounts || [];
  if (!accounts.length) errs.push('Seed COA kosong');
  accounts.forEach(function (a) {
    var m = POLA_KODE.exec(a.code || '');
    if (!m) { errs.push('Format kode salah: ' + a.code); return; }
    if (seen[a.code]) errs.push('Kode ganda: ' + a.code);
    seen[a.code] = true;
    if (!ents[m[1]]) errs.push('Entitas tak dikenal: ' + a.code);
    else if (ents[m[1]] !== a.entity) errs.push('Nama entitas tak cocok: ' + a.code + ' (' + a.entity + ')');
    if (String(a.group || '').charAt(0) !== m[2]) errs.push('Digit kelompok tak cocok: ' + a.code + ' vs "' + a.group + '"');
    if (a.normal_balance !== 'Debit' && a.normal_balance !== 'Kredit') errs.push('Saldo normal tidak valid: ' + a.code);
    if (!String(a.name || '').trim()) errs.push('Nama kosong: ' + a.code);
  });
  accounts.forEach(function (a) {
    var pasangan = String(a.elimination || '').match(/\d{2}-\d{4}/g) || [];
    pasangan.forEach(function (p) {
      if (!seen[p]) errs.push('Pasangan eliminasi tidak ada: ' + a.code + ' -> ' + p);
    });
  });
  return errs;
}

/** Baris tab COA sesuai SCHEMA, kolom terakhir = waktu impor. */
function coaRows(seed, waktu) {
  return seed.accounts.map(function (a) {
    return [a.code, a.name, a.entity, a.group, a.subgroup, a.normal_balance, a.status,
      a.description || '', a.elimination || '', waktu];
  });
}

/** Rekening yang tampil di aplikasi: sub-kelompok "Kas & bank" kecuali x-1190 Dana dalam Perjalanan. */
function rekeningRows(seed) {
  var urut = {};
  return seed.accounts
    .filter(function (a) { return a.subgroup === 'Kas & bank' && !/-1190$/.test(a.code); })
    .map(function (a) {
      var ent = a.code.slice(0, 2);
      urut[ent] = (urut[ent] || 0) + 1;
      return [a.code, a.name, a.entity, '', urut[ent], true];
    });
}

/**
 * Gabung baris baru ke baris lama berdasarkan kolom kunci (indeks keyIdx).
 * mode 'timpa': baris lama dengan kunci sama diganti; 'tambah': hanya kunci baru yang ditambah.
 * Baris lama yang tidak ada di data baru tetap disimpan (mis. akun tambahan pemilik).
 */
function upsertRows(lama, baru, keyIdx, mode) {
  var idx = {};
  var hasil = lama.map(function (r) { return r.slice(); });
  hasil.forEach(function (r, i) { idx[String(r[keyIdx])] = i; });
  var stat = { ditambah: 0, diperbarui: 0, tetap: 0 };
  baru.forEach(function (r) {
    var k = String(r[keyIdx]);
    if (idx[k] === undefined) {
      idx[k] = hasil.length; hasil.push(r.slice()); stat.ditambah++;
    } else if (mode === 'timpa') {
      hasil[idx[k]] = r.slice(); stat.diperbarui++;
    } else {
      stat.tetap++;
    }
  });
  return { rows: hasil, stat: stat };
}

/** Jalankan dari editor Apps Script (atau menu FinHome) setelah setupDb(). Aman diulang. */
function importCoa() {
  var errs = validateCoa(COA_SEED);
  if (errs.length) throw new Error('COA tidak lulus validasi:\n' + errs.join('\n'));
  var waktu = nowIso_();
  var coa = upsertRows(readRows_('COA'), coaRows(COA_SEED, waktu), 0, 'timpa');
  writeRows_('COA', coa.rows);
  var rek = upsertRows(readRows_('Rekening'), rekeningRows(COA_SEED), 0, 'tambah');
  writeRows_('Rekening', rek.rows);
  var ringkas = 'COA ' + JSON.stringify(coa.stat) + ' · Rekening ' + JSON.stringify(rek.stat) +
    ' · seed ' + COA_SEED_INFO.generated;
  writeLog_('importCoa', 'COA', '', '', ringkas);
  Logger.log(ringkas);
  return ringkas;
}
