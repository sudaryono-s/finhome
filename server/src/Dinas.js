/**
 * Fase 4.3: perjalanan dinas. Tab Dinas menyimpan data trip; angka trip (panjar, biaya, SPPD)
 * dihitung dari baris jurnal bertanda trip.
 * Kolom: kode_trip, tujuan, berangkat, pulang, panjar, sppd_diterima, status, catatan
 */

/** Bagian murni: periksa isian trip. */
function cekTrip(d) {
  var g = [];
  if (!/^[A-Za-z0-9-]{3,30}$/.test(String(d.kode_trip || ''))) g.push('Kode trip 3–30 huruf/angka/tanda minus');
  if (!String(d.tujuan || '').trim()) g.push('Tujuan wajib diisi');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.berangkat || ''))) g.push('Tanggal berangkat harus YYYY-MM-DD');
  if (d.pulang && !/^\d{4}-\d{2}-\d{2}$/.test(String(d.pulang))) g.push('Tanggal pulang harus YYYY-MM-DD');
  if (d.pulang && d.berangkat && d.pulang < d.berangkat) g.push('Tanggal pulang sebelum berangkat');
  if (['berjalan', 'selesai'].indexOf(d.status || 'berjalan') < 0) g.push('Status harus berjalan atau selesai');
  return g;
}

/** Bagian murni: satu baris per kode trip. */
function pasangTrip(rows, d) {
  var baru = [String(d.kode_trip), String(d.tujuan).trim(), String(d.berangkat), String(d.pulang || ''), 0, 0,
    d.status || 'berjalan', String(d.catatan || '').slice(0, 200)];
  var ada = false;
  var out = rows.map(function (r) { if (String(r[0]) === baru[0]) { ada = true; baru[4] = r[4]; baru[5] = r[5]; return baru; } return r; });
  if (!ada) out.push(baru);
  return out;
}

/**
 * Bagian murni: angka per trip dari baris jurnal bertanda trip (draf diabaikan).
 * barisRows: [id_jurnal, no, akun, debit, kredit, tag_jenis, tag_nilai, catatan];
 * status = {id_jurnal: 'posting'|'batal'|'draf'|'pembalik'}. Panjar diterima hanya dari jurnal posting.
 * hasil = SPPD − biaya (positif = sisa, negatif = tekor).
 */
function ringkasTrip(barisRows, status) {
  var out = {};
  barisRows.forEach(function (b) {
    if (b[5] !== 'trip' || !b[6] || status[b[0]] === 'draf' || status[b[0]] === undefined) return;
    var t = out[b[6]] = out[b[6]] || { panjar: 0, panjarSisa: 0, biaya: 0, sppd: 0, piutang: 0, hasil: 0 };
    var akun = String(b[2]).slice(3), d = Number(b[3]) || 0, k = Number(b[4]) || 0;
    if (akun === '2230') { if (status[b[0]] === 'posting') t.panjar += k; t.panjarSisa += k - d; }
    else if (akun === '1250') t.piutang += d - k;
    else if (akun === '4150' || akun === '4160') t.sppd += k - d;
    else if (akun.charAt(0) === '5' || akun.charAt(0) === '6') t.biaya += d - k;
  });
  Object.keys(out).forEach(function (k) { out[k].hasil = out[k].sppd - out[k].biaya; });
  return out;
}

// ---------- Bagian yang membaca/menulis Sheet ----------

function daftarTrip_(u) {
  if (!bolehBaca(u, '10')) return [];
  var status = {};
  readRows_('Jurnal').forEach(function (r) { status[r[0]] = r[12] ? 'pembalik' : r[6]; });
  var angka = ringkasTrip(readRows_('JurnalBaris'), status);
  return readRows_('Dinas').filter(function (r) { return r[0]; }).map(function (r) {
    var a = angka[r[0]] || { panjar: 0, panjarSisa: 0, biaya: 0, sppd: 0, piutang: 0, hasil: 0 };
    return { kode_trip: String(r[0]), tujuan: r[1], berangkat: fmtTanggal_(r[2]), pulang: r[3] ? fmtTanggal_(r[3]) : '',
      status: r[6] || 'berjalan', catatan: r[7] || '', angka: a };
  }).sort(function (a, b) { return a.berangkat < b.berangkat ? 1 : -1; });
}

function simpanTrip_(d, u) {
  if (!bolehTulis(u, '10')) return { ok: false, galat: ['Tidak boleh menulis ke Keluarga'] };
  var g = cekTrip(d);
  if (g.length) return { ok: false, galat: g };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    writeRows_('Dinas', pasangTrip(readRows_('Dinas'), d));
    writeLog_('trip', 'Dinas', d.kode_trip, '', d.status || 'berjalan');
  } finally {
    lock.releaseLock();
  }
  return { ok: true, trip: daftarTrip_(u) };
}
