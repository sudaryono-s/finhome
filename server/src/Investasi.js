/**
 * Fase 4.5: investasi Keluarga (emas, reksa dana, saham, RDN). Tab Investasi menyimpan data produk;
 * jumlah dan harga pokok dihitung dari baris jurnal bertanda investasi (catatan "qty:<angka>").
 * Kolom: id, jenis, nama, kode_akun, jumlah, satuan, harga_rata, catatan, harga_pasar, tgl_harga
 */

var JENIS_INVESTASI = {
  emas: { akun: '1310', satuan: 'gram' },
  reksadana: { akun: '1321', satuan: 'unit' },
  saham: { akun: '1322', satuan: 'lot' }
};

/** Bagian murni: jumlah dari catatan baris. */
function qtyDariCatatan(c) {
  var m = /qty:([\d.]+)/.exec(String(c || ''));
  return m ? Number(m[1]) : 0;
}

/**
 * Bagian murni: posisi per produk. barisRows: [id_jurnal, no, akun, debit, kredit, tag_jenis, tag_nilai, catatan];
 * status = {id_jurnal: status}; draf diabaikan.
 * Hasil {produk: {qty, biaya, laba, dividen}}: biaya = harga pokok yang masih dipegang.
 */
function ringkasInvestasi(barisRows, status) {
  var out = {};
  barisRows.forEach(function (b) {
    if (b[5] !== 'investasi' || !b[6] || status[b[0]] === 'draf' || status[b[0]] === undefined) return;
    var p = out[b[6]] = out[b[6]] || { qty: 0, biaya: 0, laba: 0, dividen: 0 };
    var akun = String(b[2]).slice(3), d = Number(b[3]) || 0, k = Number(b[4]) || 0;
    if (akun === '1310' || akun === '1321' || akun === '1322') {
      p.qty += (d > 0 ? 1 : -1) * qtyDariCatatan(b[7]);
      p.biaya += d - k;
    } else if (akun === '4322' || akun === '4323' || akun === '4324') p.laba += k - d;
    else if (akun === '4321') p.dividen += k - d;
  });
  Object.keys(out).forEach(function (k) { out[k].qty = Math.round(out[k].qty * 10000) / 10000; });
  return out;
}

/** Bagian murni: periksa isian produk. */
function cekProduk(d) {
  var g = [];
  if (!JENIS_INVESTASI[d.jenis]) g.push('Jenis harus emas, reksadana atau saham');
  if (!String(d.nama || '').trim()) g.push('Nama produk wajib diisi');
  if (!/^INV-[A-Z0-9-]{2,30}$/.test(String(d.id || ''))) g.push('ID produk tidak valid');
  var h = Number(d.harga_pasar || 0);
  if (!isFinite(h) || h < 0) g.push('Harga pasar tidak boleh negatif');
  return g;
}

/** Bagian murni: satu baris per produk. */
function pasangProduk(rows, d, ent) {
  var J = JENIS_INVESTASI[d.jenis];
  var baru = [String(d.id), d.jenis, String(d.nama).trim(), ent + '-' + J.akun, 0, J.satuan, 0,
    String(d.catatan || '').slice(0, 200), Number(d.harga_pasar || 0), String(d.tgl_harga || '')];
  var ada = false;
  var out = rows.map(function (r) { if (String(r[0]) === baru[0]) { ada = true; return baru; } return r; });
  if (!ada) out.push(baru);
  return out;
}

// ---------- Bagian yang membaca/menulis Sheet ----------

function daftarInvestasi_(u) {
  if (!bolehBaca(u, '10')) return [];
  var status = {};
  readRows_('Jurnal').forEach(function (r) { status[r[0]] = r[6]; });
  var pos = ringkasInvestasi(readRows_('JurnalBaris'), status);
  return readRows_('Investasi').filter(function (r) { return r[0]; }).map(function (r) {
    var p = pos[r[0]] || { qty: 0, biaya: 0, laba: 0, dividen: 0 };
    return { id: String(r[0]), jenis: r[1], nama: r[2], kode_akun: String(r[3]), satuan: r[5], catatan: r[7] || '',
      harga_pasar: Number(r[8]) || 0, tgl_harga: r[9] ? fmtTanggal_(r[9]) : '', posisi: p };
  });
}

function simpanProduk_(d, u) {
  if (!bolehTulis(u, '10')) return { ok: false, galat: ['Tidak boleh menulis ke Keluarga'] };
  var g = cekProduk(d);
  if (g.length) return { ok: false, galat: g };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    writeRows_('Investasi', pasangProduk(readRows_('Investasi'), d, '10'));
    writeLog_('produkInvestasi', 'Investasi', d.id, '', d.nama);
  } finally {
    lock.releaseLock();
  }
  return { ok: true, investasi: daftarInvestasi_(u) };
}
