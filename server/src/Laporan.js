/**
 * Fase 4: bacaan untuk aplikasi (riwayat jurnal dan mutasi rekening).
 * Bagian atas murni (diuji dengan Node), bagian bawah membaca Sheet.
 */

var BATAS_RIWAYAT = 300;

/**
 * Jurnal satu entitas pada satu bulan, terbaru dulu, beserta barisnya.
 * jurnalRows: baris tab Jurnal dengan tanggal sudah berupa 'YYYY-MM-DD'.
 * q = { entitas, bulan: 'YYYY-MM', cari, nama: {kode: nama akun} }.
 */
function saringRiwayat(jurnalRows, barisRows, q) {
  var cari = String(q.cari || '').trim().toLowerCase();
  var nama = q.nama || {};
  var perJurnal = {};
  barisRows.forEach(function (b) {
    (perJurnal[b[0]] = perJurnal[b[0]] || []).push({
      akun: String(b[2]), debit: Number(b[3]) || 0, kredit: Number(b[4]) || 0, tag_jenis: b[5] || '', tag_nilai: b[6] || '', catatan: b[7] || ''
    });
  });
  var out = [];
  jurnalRows.forEach(function (r) {
    if (String(r[2]) !== String(q.entitas)) return;
    if (q.bulan && String(r[1]).slice(0, 7) !== q.bulan) return;
    var baris = perJurnal[r[0]] || [];
    var j = {
      id: r[0], tanggal: String(r[1]).slice(0, 10), entitas: String(r[2]), jenis: r[3], keterangan: r[4] || '',
      status: r[6], dibuat_oleh: r[7] || '', client_id: r[11] || '', id_pembalik: r[12] || '', baris: baris
    };
    if (cari) {
      var teks = [j.id, j.keterangan, j.dibuat_oleh].concat(baris.map(function (b) {
        return b.akun + ' ' + (nama[b.akun] || '') + ' ' + b.tag_nilai;
      })).join(' ').toLowerCase();
      if (teks.indexOf(cari) < 0) return;
    }
    out.push(j);
  });
  out.sort(function (a, b) { return a.tanggal < b.tanggal ? 1 : a.tanggal > b.tanggal ? -1 : (a.id < b.id ? 1 : -1); });
  return out.slice(0, BATAS_RIWAYAT);
}

/**
 * Saldo awal akun pada awal bulan, dari tab Saldo [periode, akun, debit, kredit, saldo_akhir].
 * Akun nominal (pendapatan/biaya) mulai dari nol setiap Januari.
 */
function saldoAwalBulan(saldoRows, akun, bulan, normal) {
  var tanda = normal === 'Kredit' ? -1 : 1;
  var sebelum = null;
  for (var i = 0; i < saldoRows.length; i++) {
    var r = saldoRows[i];
    if (String(r[1]) !== String(akun)) continue;
    if (r[0] === bulan) return Number(r[4]) - (Number(r[2]) - Number(r[3])) * tanda;
    if (r[0] < bulan && (!sebelum || r[0] > sebelum[0])) sebelum = r;
  }
  if (!sebelum) return 0;
  if (akunNominal(akun) && String(sebelum[0]).slice(0, 4) !== bulan.slice(0, 4)) return 0;
  return Number(sebelum[4]) || 0;
}

/**
 * Mutasi satu akun dalam satu bulan dengan saldo berjalan.
 * baris = [{ id, tanggal, keterangan, status, debit, kredit }] untuk akun itu (draf diabaikan).
 */
function hitungMutasi(baris, bulan, awal, normal) {
  var tanda = normal === 'Kredit' ? -1 : 1;
  var saldo = awal;
  var rows = baris.filter(function (b) { return b.status !== 'draf' && String(b.tanggal).slice(0, 7) === bulan; })
    .sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : (a.id < b.id ? -1 : 1); })
    .map(function (b) {
      saldo += (b.debit - b.kredit) * tanda;
      return { id: b.id, tanggal: b.tanggal, keterangan: b.keterangan, status: b.status, debit: b.debit, kredit: b.kredit, saldo: saldo };
    });
  return { awal: awal, akhir: saldo, baris: rows };
}

// ---------- Bagian yang membaca Sheet ----------

function namaAkun_() {
  var nama = {}, normal = {};
  readRows_('COA').forEach(function (r) { nama[r[0]] = r[1]; normal[r[0]] = r[5]; });
  return { nama: nama, normal: normal };
}

function jurnalTerformat_() {
  return readRows_('Jurnal').map(function (r) { r = r.slice(); r[1] = fmtTanggal_(r[1]); return r; });
}

function riwayat_(d, u) {
  var ent = String(d.entitas || '');
  if (!bolehBaca(u, ent)) return { ok: false, galat: 'Tidak boleh membaca entitas ' + ent };
  var bulan = /^\d{4}-\d{2}$/.test(String(d.bulan || '')) ? d.bulan : '';
  var jurnal = saringRiwayat(jurnalTerformat_(), readRows_('JurnalBaris'), { entitas: ent, bulan: bulan, cari: d.cari, nama: namaAkun_().nama });
  return { ok: true, jurnal: jurnal };
}

function mutasi_(d, u) {
  var akun = String(d.akun || '');
  if (!bolehBaca(u, akun.slice(0, 2))) return { ok: false, galat: 'Tidak boleh membaca akun ' + akun };
  var bulan = String(d.bulan || '');
  if (!/^\d{4}-\d{2}$/.test(bulan)) return { ok: false, galat: 'Bulan harus YYYY-MM' };
  var info = {};
  jurnalTerformat_().forEach(function (r) { info[r[0]] = { tanggal: r[1], keterangan: r[4], status: r[6] }; });
  var baris = readRows_('JurnalBaris').filter(function (b) { return String(b[2]) === akun && info[b[0]]; }).map(function (b) {
    var j = info[b[0]];
    return { id: b[0], tanggal: j.tanggal, keterangan: j.keterangan, status: j.status, debit: Number(b[3]) || 0, kredit: Number(b[4]) || 0 };
  });
  var normal = namaAkun_().normal[akun];
  var awal = saldoAwalBulan(readRows_('Saldo'), akun, bulan, normal);
  var m = hitungMutasi(baris, bulan, awal, normal);
  return { ok: true, akun: akun, bulan: bulan, awal: m.awal, akhir: m.akhir, baris: m.baris };
}
