/**
 * Fase 4.2: transfer yang dananya masuk di hari lain. Dana keluar dicatat ke 1190 (Dana dalam
 * Perjalanan) bertanda transfer; saat dana masuk, 1190 dikreditkan dengan tanda yang sama.
 */

/**
 * Bagian murni: transfer yang belum masuk (sisa 1190 per tanda ≠ 0).
 * barisRows: [id_jurnal, no, akun, debit, kredit, tag_jenis, tag_nilai, catatan];
 * info = {id_jurnal: {status, tanggal, keterangan}}; draf diabaikan.
 */
function ringkasTransit(barisRows, info) {
  var per = {};
  barisRows.forEach(function (b) {
    var j = info[b[0]];
    if (b[5] !== 'transfer' || !b[6] || !j || j.status === 'draf') return;
    if (String(b[2]).slice(3) !== '1190') return;
    var t = per[b[6]] = per[b[6]] || { kode: String(b[6]), tujuan: '', asal: '', nominal: 0, sisa: 0, tanggal: '', keterangan: '' };
    var d = Number(b[3]) || 0, k = Number(b[4]) || 0;
    t.sisa += d - k;
    var ke = /^ke:(.+)$/.exec(String(b[7] || ''));
    if (ke && d > 0 && !j.pembalik) {
      t.tujuan = ke[1]; t.nominal += d;
      if (!t.tanggal || j.tanggal < t.tanggal) { t.tanggal = j.tanggal; t.keterangan = j.keterangan || ''; }
    }
  });
  return Object.keys(per).map(function (k) { return per[k]; })
    .filter(function (t) { return t.sisa !== 0; })
    .sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : 1; });
}

function daftarTransit_(u) {
  var info = {};
  readRows_('Jurnal').forEach(function (r) {
    if (bolehBaca(u, String(r[2]))) info[r[0]] = { status: r[6], tanggal: fmtTanggal_(r[1]), keterangan: r[4] || '', pembalik: !!r[12] };
  });
  return ringkasTransit(readRows_('JurnalBaris'), info);
}
