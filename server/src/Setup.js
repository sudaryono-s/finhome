/**
 * Fase 1: membuat dan merapikan struktur FinHome_DB. Aman dijalankan berulang:
 * tab yang sudah ada tidak dihapus, kolom yang kurang ditambah di kanan, nilai Setting
 * yang sudah diubah pemilik tidak ditimpa.
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('FinHome')
    .addItem('1. Siapkan struktur (setupDb)', 'setupDb')
    .addItem('2. Impor COA (importCoa)', 'importCoa')
    .addItem('Cek struktur', 'cekStruktur')
    .addSeparator()
    .addItem('Tambah / ubah pengguna', 'menuTambahPengguna')
    .addItem('Setujui perangkat', 'menuSetujuiPerangkat')
    .addItem('Nonaktifkan perangkat', 'menuNonaktifkanPerangkat')
    .addItem('Kode reset PIN (lupa PIN)', 'menuKodeResetPin')
    .addItem('Uji email', 'ujiEmail')
    .addItem('Hitung ulang saldo', 'hitungUlangSaldo')
    .addItem('Ubah tanggal mulai buku', 'menuUbahMulaiBuku')
    .addSeparator()
    .addItem('Pasang jadwal backup harian', 'pasangJadwal')
    .addItem('Backup sekarang', 'backupHarian')
    .addToUi();
}

/** Bagian murni: kolom yang belum ada di header lama, sesuai urutan SCHEMA. */
function missingColumns(headerLama, kolomSchema) {
  var ada = {};
  headerLama.forEach(function (h) { if (h !== '') ada[String(h)] = true; });
  return kolomSchema.filter(function (k) { return !ada[k]; });
}

/** Bagian murni: daftar periode bulanan satu tahun, mis. 2027-01 ... 2027-12. */
function periodeRows(tahun) {
  var out = [];
  for (var m = 1; m <= 12; m++) out.push([tahun + '-' + (m < 10 ? '0' : '') + m, 'buka', '', '']);
  return out;
}

/** Bagian murni: periode dari bulan mulai buku sampai Desember tahun sampaiTahun. */
function periodeSejak(mulai, sampaiTahun) {
  var th = Number(String(mulai).slice(0, 4)), bl = String(mulai).slice(0, 7);
  var out = [];
  for (var t = th; t <= Number(sampaiTahun); t++) {
    periodeRows(String(t)).forEach(function (r) { if (r[0] >= bl) out.push(r); });
  }
  return out;
}

/** Bagian murni: periksa tanggal mulai buku baru. jurnalTanggal = tanggal jurnal yang sudah ada. */
function cekMulaiBuku(tgl, jurnalTanggal) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || isNaN(new Date(tgl + 'T00:00:00Z'))) return 'Format tanggal harus YYYY-MM-DD, mis. 2026-12-01';
  var lebihAwal = (jurnalTanggal || []).filter(function (t) { return String(t).slice(0, 10) < tgl; });
  if (lebihAwal.length) return 'Sudah ada ' + lebihAwal.length + ' jurnal sebelum ' + tgl + '; tanggal mulai tidak bisa dimundurkan melewatinya';
  return '';
}

function mulaiBuku_() {
  var m = '';
  readRows_('Setting').forEach(function (r) { if (r[0] === 'mulai_buku') m = String(r[1]).slice(0, 10); });
  return m || MULAI_BUKU;
}

/** Tulis tanggal mulai buku ke Setting dan Entitas, lalu siapkan periodenya. */
function pasangMulaiBuku_(tgl) {
  var err = cekMulaiBuku(tgl, readRows_('Jurnal').map(function (r) { return r[1]; }));
  if (err) throw new Error(err);
  writeRows_('Setting', readRows_('Setting').map(function (r) { if (r[0] === 'mulai_buku') r[1] = tgl; return r; }));
  writeRows_('Entitas', readRows_('Entitas').map(function (r) { r[3] = tgl; return r; }));
  var sampai = new Date().getFullYear() + 1;
  writeRows_('Periode', upsertRows(readRows_('Periode'), periodeSejak(tgl, sampai), 0, 'tambah').rows
    .sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }));
  writeLog_('mulaiBuku', 'Setting', 'mulai_buku', '', tgl);
}

function menuUbahMulaiBuku() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Tanggal mulai pencatatan', 'Sekarang: ' + mulaiBuku_() + '\nIsi tanggal baru (YYYY-MM-DD). Tahun buku tetap 1 Jan – 31 Des.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var tgl = r.getResponseText().trim();
  try { pasangMulaiBuku_(tgl); ui.alert('Mulai buku: ' + tgl + '. Periode sampai Desember ' + (new Date().getFullYear() + 1) + ' siap.'); }
  catch (e) { ui.alert(e.message); }
}

function setupDb() {
  var ss = ss_();
  ss.setSpreadsheetTimeZone('Asia/Jakarta');
  var laporan = [];

  SCHEMA.forEach(function (t) {
    var sh = ss.getSheetByName(t.tab);
    if (!sh) { sh = ss.insertSheet(t.tab); laporan.push('tab baru: ' + t.tab); }
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var header = sh.getRange(1, 1, 1, lastCol).getValues()[0];
    var kurang = missingColumns(header, t.kolom);
    if (kurang.length) {
      var mulai = header.filter(function (h) { return h !== ''; }).length + 1;
      sh.getRange(1, mulai, 1, kurang.length).setValues([kurang]);
      laporan.push(t.tab + ' +kolom ' + kurang.join(','));
    }
    // Perbaiki teks yang terlanjur diubah jadi tanggal, lalu kunci format kolom teks.
    var lama = readRows_(t.tab);
    formatTeks_(sh, t.tab);
    if (lama.length) writeRows_(t.tab, t.tab === 'Log' || t.tab === 'JurnalBaris' || t.tab === 'Saldo' ? lama : buangGanda(lama));
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#e8f0eb');
    lindungi_(sh);
  });

  // Hapus lembar bawaan yang masih kosong.
  ss.getSheets().forEach(function (sh) {
    var nama = sh.getName();
    var dikenal = SCHEMA.some(function (t) { return t.tab === nama; });
    if (!dikenal && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
  SCHEMA.forEach(function (t, i) { ss.setActiveSheet(ss.getSheetByName(t.tab)); ss.moveActiveSheet(i + 1); });

  var folders = siapkanFolder_();
  var setting = SETTING_AWAL.map(function (r) {
    var k = r[0];
    return folders[k] !== undefined ? [k, folders[k], r[2]] : r.slice();
  });
  // 'tambah': nilai yang sudah ada tidak ditimpa; folder diisi bila masih kosong.
  var hasilSetting = upsertRows(readRows_('Setting'), setting, 0, 'tambah').rows.map(function (r) {
    if (folders[r[0]] && !r[1]) r[1] = folders[r[0]];
    return r;
  });
  writeRows_('Setting', hasilSetting);

  var entitas = COA_SEED.entities.map(function (e) {
    return [e.code, e.name, ENTITAS_JENIS[e.code] || 'Bisnis', mulaiBuku_(), true];
  });
  writeRows_('Entitas', upsertRows(readRows_('Entitas'), entitas, 0, 'tambah').rows);
  var periode = periodeSejak(mulaiBuku_(), new Date().getFullYear() + 1);
  writeRows_('Periode', upsertRows(readRows_('Periode'), periode, 0, 'tambah').rows
    .sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }));

  var pemilik = currentEmail_();
  var admin = [[pemilik, 'Ayah', 'Admin', '10,20,30', true, nowIso_()]];
  writeRows_('Pengguna', upsertRows(readRows_('Pengguna'), admin, 0, 'tambah').rows);

  var ringkas = laporan.length ? laporan.join(' · ') : 'struktur sudah lengkap';
  writeLog_('setupDb', 'FinHome_DB', ss.getId(), '', ringkas);
  Logger.log(ringkas);
  return ringkas;
}

/** Tab dilindungi mode peringatan: pemilik tetap bisa mengedit, tetapi diingatkan bahwa perubahan seharusnya lewat aplikasi. */
function lindungi_(sh) {
  var ada = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET);
  if (ada.length) return;
  sh.protect().setDescription('FinHome: ubah lewat aplikasi').setWarningOnly(true);
}

/** Subfolder di folder tempat Spreadsheet ini berada. Mengembalikan {kunci Setting: id folder}. */
function siapkanFolder_() {
  var file = DriveApp.getFileById(ss_().getId());
  var induk = file.getParents();
  if (!induk.hasNext()) return {};
  var root = induk.next();
  var peta = { folder_backup: 'Backup', folder_lampiran: 'Lampiran', folder_laporan: 'Laporan PDF' };
  var out = {};
  Object.keys(peta).forEach(function (k) {
    var it = root.getFoldersByName(peta[k]);
    out[k] = (it.hasNext() ? it.next() : root.createFolder(peta[k])).getId();
  });
  return out;
}

/** Laporan singkat: jumlah baris per tab dan kolom yang belum sesuai SCHEMA. */
function cekStruktur() {
  var ss = ss_();
  var out = SCHEMA.map(function (t) {
    var sh = ss.getSheetByName(t.tab);
    if (!sh) return t.tab + ': TIDAK ADA';
    var header = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0];
    var kurang = missingColumns(header, t.kolom);
    return t.tab + ': ' + Math.max(sh.getLastRow() - 1, 0) + ' baris' + (kurang.length ? ' · kurang ' + kurang.join(',') : '');
  });
  var teks = out.join('\n');
  Logger.log(teks);
  return teks;
}
