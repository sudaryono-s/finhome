/**
 * Fase 2: tugas terjadwal. Backup harian FinHome_DB ke folder Backup:
 * disimpan 30 salinan harian terakhir + salinan tanggal 1 setiap bulan selama 12 bulan.
 * Salinan lama dipindah ke Tempat sampah (masih bisa dipulihkan 30 hari).
 */

var BACKUP_HARIAN = 30;
var BACKUP_BULANAN = 12;

/** Bagian murni: dari daftar nama backup, pilih yang dibuang. Nama: FinHome_DB_backup_YYYY-MM-DD */
function backupDibuang(nama) {
  var tgl = nama.map(function (n) { var m = /(\d{4}-\d{2}-\d{2})$/.exec(n); return m ? m[1] : null; })
    .filter(Boolean).sort().reverse();
  var simpan = {};
  tgl.slice(0, BACKUP_HARIAN).forEach(function (t) { simpan[t] = true; });
  tgl.filter(function (t) { return t.slice(8) === '01'; }).slice(0, BACKUP_BULANAN).forEach(function (t) { simpan[t] = true; });
  return tgl.filter(function (t) { return !simpan[t]; });
}

function folderBackup_() {
  var id = '';
  readRows_('Setting').forEach(function (r) { if (r[0] === 'folder_backup') id = r[1]; });
  if (!id) throw new Error('folder_backup belum diisi; jalankan setupDb');
  return DriveApp.getFolderById(id);
}

function backupHarian() {
  var folder = folderBackup_();
  var hari = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  var nama = 'FinHome_DB_backup_' + hari;
  if (!folder.getFilesByName(nama).hasNext()) DriveApp.getFileById(ss_().getId()).makeCopy(nama, folder);
  var semua = [];
  var it = folder.getFiles();
  while (it.hasNext()) { var f = it.next(); if (/^FinHome_DB_backup_\d{4}-\d{2}-\d{2}$/.test(f.getName())) semua.push(f); }
  var buang = backupDibuang(semua.map(function (f) { return f.getName(); }));
  semua.forEach(function (f) { if (buang.indexOf(f.getName().slice(-10)) >= 0) f.setTrashed(true); });
  writeLog_('backupHarian', 'Backup', nama, '', 'dibuang ' + buang.length);
  return nama;
}

/** Pasang trigger harian jam 23.00 WIB (sekali saja; aman diulang). */
function pasangJadwal() {
  var ada = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'backupHarian'; });
  if (!ada) ScriptApp.newTrigger('backupHarian').timeBased().everyDays(1).atHour(23).inTimezone('Asia/Jakarta').create();
  var teks = ada ? 'Jadwal backup sudah terpasang' : 'Jadwal backup harian 23.00 WIB dipasang';
  writeLog_('pasangJadwal', 'Trigger', 'backupHarian', '', teks);
  return teks;
}
