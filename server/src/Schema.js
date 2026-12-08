/**
 * Struktur tab FinHome_DB. Satu tab = satu tabel; baris 1 = nama kolom.
 * Kolom baru selalu ditambahkan di ujung kanan supaya data lama tidak bergeser.
 * Tab untuk fase berikutnya (Nota, Pelanggan, Musim, LotGabah, Alat, ...) ditambahkan di fasenya.
 */
var SCHEMA = [
  { tab: 'COA', kolom: ['kode', 'nama', 'entitas', 'kelompok', 'sub_kelompok', 'saldo_normal', 'status', 'keterangan', 'eliminasi', 'diperbarui'] },
  { tab: 'Entitas', kolom: ['kode', 'nama', 'jenis', 'mulai_buku', 'aktif'] },
  { tab: 'Rekening', kolom: ['kode_akun', 'label', 'entitas', 'pemilik', 'urutan', 'aktif'] },
  { tab: 'Jurnal', kolom: ['id', 'tanggal', 'entitas', 'jenis', 'keterangan', 'ref', 'status', 'dibuat_oleh', 'dibuat_pada', 'disetujui_oleh', 'disetujui_pada', 'client_id', 'id_pembalik'] },
  { tab: 'JurnalBaris', kolom: ['id_jurnal', 'no', 'kode_akun', 'debit', 'kredit', 'tag_jenis', 'tag_nilai', 'catatan'] },
  { tab: 'Saldo', kolom: ['periode', 'kode_akun', 'debit', 'kredit', 'saldo_akhir'] },
  { tab: 'Periode', kolom: ['periode', 'status', 'ditutup_oleh', 'ditutup_pada'] },
  { tab: 'Pengguna', kolom: ['email', 'nama', 'peran', 'entitas_boleh', 'aktif', 'dibuat_pada'] },
  { tab: 'Perangkat', kolom: ['id', 'email', 'nama_perangkat', 'token_hash', 'status', 'didaftar_pada', 'terakhir_aktif'] },
  { tab: 'Setting', kolom: ['kunci', 'nilai', 'keterangan'] },
  { tab: 'Log', kolom: ['waktu', 'pengguna', 'aksi', 'objek', 'id_objek', 'sebelum', 'sesudah'] },
  { tab: 'Kontak', kolom: ['id', 'nama', 'jenis', 'wa', 'catatan', 'aktif'] },
  { tab: 'Dinas', kolom: ['kode_trip', 'tujuan', 'berangkat', 'pulang', 'panjar', 'sppd_diterima', 'status', 'catatan'] },
  { tab: 'Pinjaman', kolom: ['id', 'id_kontak', 'jenis', 'kode_akun', 'pokok', 'angsuran', 'mulai', 'jatuh_tempo_hari', 'status', 'catatan'] },
  { tab: 'Investasi', kolom: ['id', 'jenis', 'nama', 'kode_akun', 'jumlah', 'satuan', 'harga_rata', 'catatan', 'harga_pasar', 'tgl_harga'] },
  { tab: 'Antrean', kolom: ['waktu', 'pengirim', 'tanggal', 'rekening', 'kategori', 'nominal', 'catatan', 'status'] }
];

var PERAN = ['Admin', 'Pengelola', 'Operator', 'Lihat'];

/**
 * Kolom angka dan centang. Kolom lain disimpan sebagai TEKS BIASA: tanpa itu Google Sheets
 * mengubah '10-1140' menjadi tanggal 1 Okt 1140 dan '2027-01' menjadi 1 Jan 2027.
 */
var KOLOM_ANGKA = ['no', 'debit', 'kredit', 'saldo_akhir', 'urutan', 'pokok', 'angsuran', 'jatuh_tempo_hari',
  'jumlah', 'harga_rata', 'nominal', 'panjar', 'sppd_diterima', 'harga_pasar'];
var KOLOM_CENTANG = ['aktif'];

/** Bagian murni: indeks kolom teks sebuah tab. */
function kolomTeks(tab) {
  var t = SCHEMA.filter(function (s) { return s.tab === tab; })[0];
  if (!t) return [];
  var out = [];
  t.kolom.forEach(function (k, i) { if (KOLOM_ANGKA.indexOf(k) < 0 && KOLOM_CENTANG.indexOf(k) < 0) out.push(i); });
  return out;
}

/** Bagian murni: sel teks yang terlanjur jadi tanggal dikembalikan ke teks tampilannya. */
function pulihkanTeks(nilai, tampil, idxTeks) {
  return nilai.map(function (r, i) {
    return r.map(function (v, c) {
      return idxTeks.indexOf(c) >= 0 && Object.prototype.toString.call(v) === '[object Date]' ? tampil[i][c] : v;
    });
  });
}

/** Bagian murni: buang baris ganda menurut kolom pertama (yang pertama dipertahankan). */
function buangGanda(rows) {
  var ada = {};
  return rows.filter(function (r) { var k = String(r[0]); if (k === '' || ada[k]) return false; ada[k] = true; return true; });
}

/** Tanggal mulai pencatatan (bawaan; nilai di tab Setting yang berlaku). Tahun buku selalu 1 Jan – 31 Des. */
var MULAI_BUKU = '2026-12-01';

/** Nilai awal tab Setting: [kunci, nilai, keterangan]. Nilai yang sudah diubah pemilik tidak ditimpa. */
var SETTING_AWAL = [
  ['mulai_buku', MULAI_BUKU, 'Tanggal mulai pencatatan & saldo awal. Ubah lewat menu FinHome. Tahun buku tetap 1 Jan – 31 Des'],
  ['zona_waktu', 'Asia/Jakarta', ''],
  ['promo_n', 10, 'Jumlah nota lunas untuk 1 hadiah loyalti laundry'],
  ['promo_min_kg', 3, 'Minimal kg per nota agar dapat stempel (K8, ubah sesuai keputusan)'],
  ['promo_hadiah_kg', 3, 'Hadiah: gratis sekian kg (K8)'],
  ['promo_masa_berlaku_hari', 180, 'Stempel kedaluwarsa setelah sekian hari (K8)'],
  ['lebar_struk', 32, 'Kolom per baris struk 58 mm'],
  ['batas_aset_keluarga', '', 'Nilai Rp minimal untuk dicatat sebagai aset (K10)'],
  ['persetujuan_operator', 'mingguan', 'Jurnal Operator masuk sebagai draf'],
  ['folder_backup', '', 'Diisi otomatis oleh setupDb()'],
  ['folder_lampiran', '', 'Diisi otomatis oleh setupDb()'],
  ['folder_laporan', '', 'Diisi otomatis oleh setupDb()']
];

var ENTITAS_JENIS = { '10': 'Rumah tangga', '20': 'Bisnis', '30': 'Bisnis' };
