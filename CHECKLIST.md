# FinHome — Tahapan Implementasi & Checklist

Aplikasi keuangan **Keluarga + Bisnis**: pembukuan berpasangan (double-entry), tiga entitas, dan konsolidasi.

Dokumen ini adalah salinan kerja dari rencana lengkap: [FinHome — Tahapan Implementasi dari Nol](https://claude.ai/artifact/WRM72irhu2nQKp72yeyd1w). Rencana lengkap memuat contoh jurnal, review, dan alasan setiap keputusan.

**Sumber:**
- `coa/coa_data.py`: COA v3 dengan 284 akun, yaitu 10 Keluarga (162), 20 Pertanian (67), 30 Laundry (55).
- `mockup/Main.dc.html`: prototipe tampilan HP dengan menu Beranda, Keluarga, Bisnis dan Setting.

**Stack (keputusan 5 Des 2026):**
- **Aplikasi:** PWA di GitHub Pages.
- **Server:** Google Apps Script.
- **Database:** satu Google Spreadsheet `FinHome_DB`.
- **Printer:** 58 mm, 32 kolom, ESC/POS. Jalur utama RawBT; BLE hanya bonus.
- AppSheet tidak dipakai.

**Legenda:**
- `[x]` = selesai, `[ ]` = belum, `[~]` = sedang dikerjakan.
- **(K)** = butuh keputusan pemilik.
- 🛑 **REVIEW** = berhenti; pemilik mencoba hasilnya di HP sebelum lanjut ke fase berikutnya.

**Aturan kerja:**
- Setiap fase selesai: commit git, perbarui checklist ini, lalu 🛑 review. Fase berikutnya tidak dimulai sebelum review disetujui.
- Data keuangan dan kunci rahasia tidak pernah masuk repo. Repo hanya berisi kode.

---

## Jadwal

| Fase | Isi | Tanggal |
|------|-----|---------|
| 0 | Persiapan | 6–9 Des 2026 |
| 1 | Fondasi data di Google Sheets | 9–13 Des |
| 2 | Server Apps Script | 12–20 Des |
| 3 | Aplikasi PWA dasar | 16–23 Des |
| 4 | Modul Keluarga (MVP) | 20–29 Des |
| 5 | Saldo awal dan go-live (**mulai pencatatan 1 Des 2026**; tahun buku 1 Jan – 31 Des) | 26 Des – 10 Jan |
| 6 | Modul Laundry | 4–17 Jan 2027 |
| 7 | Modul Pertanian | 18 Jan – 7 Feb |
| 8 | Laporan, konsolidasi, PDF, bahan SPT | 8–21 Feb |
| 9 | Operasi rutin | mulai 22 Feb |

Pencatatan dimulai 1 Des 2026 (setting `mulai_buku`, bisa diubah lewat menu FinHome → Ubah tanggal mulai buku). Tahun buku selalu 1 Jan – 31 Des: tahun buku 2026 hanya berisi Desember dan ditutup 31 Des 2026; akun pendapatan & biaya mulai dari nol tiap 1 Januari. MVP awal hanya modul Keluarga dan saldo awal. Transaksi Laundry dan Pertanian sejak 1 Januari dicatat di buku atau form, lalu diinput mundur saat modulnya siap.

---

## Keputusan yang dibutuhkan (K)

| # | Keputusan | Usulan | Batas | Status |
|---|-----------|--------|-------|--------|
| K1 | Stack | Apps Script + Sheets + PWA di GitHub Pages | 9 Des | ✅ disetujui 6 Des |
| K2 | Cakupan MVP 1 Jan | Keluarga saja; Laundry dan Pertanian diinput mundur | 9 Des | ✅ disetujui 6 Des |
| K3 | Pengguna dan peran | Ayah = Admin, Mama = Pengelola, karyawan laundry = Operator (hanya Laundry, disetujui tiap minggu) | 9 Des | ✅ disetujui 6 Des |
| K4 | Akun Google pemilik data | Akun Google Ayah (Drive, Sheets, Apps Script, GitHub); folder Drive FinHome sudah dibuat pemilik | 9 Des | ✅ 6 Des |
| K5 | COA final | 156 akun "Usulan baru" menjadi Aktif atau Hapus; nama Rumah 1–5 diisi | 13 Des | ⏳ |
| K6 | Arah pinjaman pribadi | Kita berutang ke Sriyatun (10-2410); Hasna (10-1211) dan Musriwien/Mbak Wien (10-1212) berutang ke kita | 13 Des | ✅ 8 Des |
| K7 | Laundry | Ada paket member atau tidak; nama rekening bank laundry; daftar layanan dan harga | 13 Des | ⏳ |
| K8 | Promo loyalti | N nota (bawaan 10), minimal kg, hadiah, masa berlaku stempel | 13 Des | ⏳ |
| K9 | Cara menilai aset untuk saldo awal | Nilai perolehan (sesuai SPT); nilai pasar hanya sebagai info | 20 Des | ⏳ |
| K10 | Batas aset Keluarga | Nilai Rp di atas batas ini dicatat sebagai aset | 20 Des | ⏳ |
| K11 | Logo | Konsep A, B atau C di `mockup/Logo.dc.html` | 20 Des | ⏳ |
| K12 | Printer | Pastikan model yang dibeli bisa dipakai lewat RawBT | 4 Jan | ⏳ |

---

## Fase 0 — Persiapan (6–9 Des)

- [x] 0.1 Inventaris bahan: COA v3 (Python dan Excel), mockup HP, konsep logo
- [x] 0.2 Repo git dengan `.gitignore` dan commit awal
- [x] 0.3 Struktur folder `docs/`, `db/`, `app/`, `coa/`, `mockup/`
- [x] 0.4 Validasi COA otomatis (`coa/validate_coa.py`): lulus, 284 akun
- [x] 0.5 Seed COA (`db/seed/coa.json` dan `coa.csv`)
- [x] 0.6 Rencana implementasi dan review (dokumen di atas); kode tol di petunjuk COA diperbaiki menjadi 10-6312
- [x] 0.7 Akun Google pemilik data (K4); aktifkan verifikasi 2 langkah bila belum
- [x] 0.8 Folder Drive FinHome sudah ada (ID disimpan di Script Properties, tidak di repo); subfolder `Backup`, `Lampiran`, `Laporan PDF` dibuat otomatis oleh `setupDb()`
- [ ] 0.9 Akun GitHub dan repo `finhome-app` (hanya kode)
- [x] 0.10 Node.js 22 dan `clasp` 3.4.1 terpasang di proyek; login pemilik berhasil (6 Des)
- [ ] 0.11 RawBT terpasang di HP kasir laundry
- [x] 0.12 Keputusan K1–K4 (6 Des)

🛑 **REVIEW 0:** `clasp push` berhasil mengirim fungsi `ping()`, folder Drive sudah ada, dan K1–K4 sudah dijawab.

## Fase 1 — Fondasi data di Google Sheets (9–13 Des)

Hasilnya Spreadsheet `FinHome_DB`: satu tab = satu tabel, dan baris 1 berisi nama kolom. Perubahan hanya lewat Apps Script.

- [ ] 1.1 Keputusan K5–K8, lalu COA diekspor ulang ke seed
- [x] 1.2 `setupDb()` membuat tab MVP (dijalankan di FinHome_DB 6 Des):
  - `COA`, `Entitas`, `Rekening`
  - `Jurnal`, `JurnalBaris`, `Saldo`, `Periode`
  - `Pengguna`, `Perangkat`, `Setting`, `Log`
  - `Kontak`, `Dinas`, `Pinjaman`, `Investasi`, `Antrean` (form cadangan)
- [x] 1.3 Kolom `Jurnal`: id, tanggal, entitas, jenis, keterangan, ref, status (draf/posting/batal), dibuat_oleh, dibuat_pada, disetujui_oleh, client_id
- [x] 1.4 Kolom `JurnalBaris`: id_jurnal, no, kode_akun, debit, kredit, tag_jenis, tag_nilai
- [x] 1.5 `importCoa()` dari `db/seed/coa.json`, dengan validasi yang sama seperti `validate_coa.py` (kode ganda, saldo normal, pasangan eliminasi)
- [x] 1.6 Tab `Rekening`: 11 Keluarga, 2 Pertanian, 4 Laundry. Akun x-1190 tidak ditampilkan sebagai rekening.
- [x] 1.7 Semua tab dilindungi (Protect range) supaya hanya pemilik yang bisa mengubah
- [x] 1.8 `setupDb()` dan `importCoa()` bisa dijalankan ulang tanpa menggandakan data

- [x] 1.9 Pemilik membuat Spreadsheet `FinHome_DB` di folder FinHome, lalu skrip ditempel dan dijalankan (langkah di `docs/teknis.md`)
- [x] 1.10 Uji lokal `npm test`: 9 uji lulus (validasi COA, rekening 11/2/4, impor ulang tanpa ganda, Setting tidak ditimpa)

🛑 **REVIEW 1:** struktur tab diperiksa bersama dan validasi menghasilkan 0 masalah. ✅ 6 Des (pemilik: "Berhasil")

Catatan: K5 (COA final) belum; impor ulang COA cukup lewat `npm run push` lalu menu **FinHome → 2. Impor COA**.

## Fase 2 — Server Apps Script (12–20 Des)

Kode server ada di folder `server/` dan dikirim ke Apps Script dengan `npm run push`. Web App sudah aktif sejak 6 Des (versi 0.2.0); alamatnya dilihat dengan `npx clasp deployments`.

- [x] 2.1 `Router.js`: satu pintu `doPost` untuk `{aksi, token, data}`, balasan JSON. Aksi: `ping`, `daftar`, `status`, `bootstrap`, `postJurnal`, `postPaket`, `batalJurnal`, `draf`, `setujui`, `saldo`
- [x] 2.2 `Auth.js`:
  - Token per perangkat, disimpan sebagai hash SHA-256 di tab `Perangkat`.
  - Peran: Admin, Pengelola, Operator, Lihat; batas entitas per pengguna.
  - Pendaftaran perangkat menunggu persetujuan (maks. 5 menunggu).
  - Menu Sheet: Tambah/ubah pengguna, Setujui perangkat, Nonaktifkan perangkat.
- [x] 2.3 `Posting.js` → `validateJurnal()` hanya menerima jurnal yang:
  - Minimal 2 baris, dan Σ debit = Σ kredit, dalam rupiah bulat.
  - Setiap baris berisi debit **atau** kredit, dengan nilai di atas 0.
  - Akun ada, milik entitas jurnal, dan tidak berstatus Hapus. Akun "Usulan baru" boleh dipakai sampai K5 final.
  - Tanggal valid, tidak sebelum `mulai_buku` (1 Des 2026), dan periodenya masih buka.
  - Peran boleh menulis ke entitas itu. Jurnal dari Operator masuk sebagai draf.
  - `client_id` yang sama tidak dicatat dua kali.
  - Penulisan memakai `LockService`.
- [x] 2.4 `batalJurnal`: membuat jurnal pembalik; jurnal asli berstatus `batal`
- [x] 2.5 `postPaket`: beberapa jurnal (mis. setor modal Keluarga → Laundry) masuk bersama atau tidak sama sekali. Pemasangan otomatis sesuai kolom Eliminasi dibuat di layar Fase 4.
- [x] 2.6 Tab `Saldo`: mutasi per bulan + saldo akhir kumulatif mengikuti saldo normal, diperbarui saat posting/persetujuan; menu Hitung ulang saldo
- [~] 2.7 `Jadwal.js`: backup harian 23.00 WIB (30 harian + 12 bulanan) ✅; pembebanan sewa 10-1260 → 10-6211 (Fase 4) dan penyusutan (Fase 7) belum
- [x] 2.8 Keamanan:
  - Tanpa token sah server tidak mengembalikan data (diuji di Web App: token palsu ditolak).
  - Maks. 60 permintaan per menit per perangkat.
  - Tidak ada kunci rahasia di repo; `.clasp.json` diabaikan git.
- [x] 2.9 Uji lokal `npm test`: 37 uji lulus, termasuk 12 contoh jurnal Keluarga dari dokumen rencana, penolakan jurnal tidak seimbang, periode tutup, kiriman ganda, dan Operator yang mencoba menulis ke Keluarga
- [ ] 2.10 Pemilik menjalankan menu **Pasang jadwal backup harian** dan **Backup sekarang**, lalu memeriksa folder `Backup`
- [~] 2.11 Uji ujung-ke-ujung dari HP: daftar → disetujui → catat ✅ (6 Des 2026); batal jurnal belum diuji

🛑 **REVIEW 2:** hasil uji ditunjukkan; pemilik memeriksa menu baru di Sheet.

## Fase 3 — Aplikasi PWA dasar (16–23 Des)

- [~] 3.1 Layar baru dibuat langsung di aplikasi (bukan di mockup):
  - ✅ Pendaftaran HP dan PIN, status sinkron.
  - Menyusul di fase terkait: kelola pengguna, persetujuan draf, batal jurnal, tutup buku, saldo awal.
- [x] 3.2 Kerangka `app/`: `index.html`, `manifest.json`, `sw.js`, modul ES tanpa framework
- [x] 3.3 Tema dan komponen dari mockup: warna, tipografi, menu bawah
- [x] 3.4 `api.js`: `fetch` POST `text/plain`; mode tiruan `?tiruan=1` untuk uji di laptop
- [x] 3.5 IndexedDB: salinan data server (`kv`), antrean keluar dengan `client_id`, riwayat terkirim
- [x] 3.6 Sinkronisasi otomatis (buka, online, tiap 60 detik) dan manual; penanda antrean; galat penolakan ditampilkan per transaksi
- [x] 3.7 Pendaftaran perangkat + persetujuan Admin; PIN 6 digit (token terenkripsi AES-GCM); kunci otomatis 5 menit
- [x] 3.8 Beranda: total tersembunyi, tampil 2 menit saat diketuk
- [x] 3.9 Terbit di https://sudaryono-s.github.io/finhome/ lewat GitHub Actions (6 Des 2026); versi service worker dinaikkan setiap rilis
- [x] 3.10 Uji di browser (mode tiruan): daftar, PIN salah/benar, Keluar/Masuk/Pindah, tolak pindah ke rekening sama, saldo & Beranda, kunci. Perbaikan: tanggal bawaan = hari ini (tidak sebelum `mulai_buku`), menu bawah tersembunyi saat terkunci, label "terkirim"
- [x] 3.11 Uji dari HP ke server asli lolos (6 Des 2026): 2 jurnal masuk, saldo cocok; transaksi saat mode pesawat terkirim sendiri setelah online (v0.3.1)
- [x] 3.12 Layar PIN: tombol Lanjutkan + status; Lupa PIN lewat kode email atau kode dari Admin (menu Kode reset PIN), diuji di HP (7 Des 2026, app 0.4.0 · server 0.3.0)

🛑 **REVIEW 3:** aplikasi terpasang di HP Ayah dan Mama, terdaftar, dan jurnal yang dicatat dalam mode pesawat terkirim otomatis saat online.

## Fase 4 — Modul Keluarga, MVP (20–29 Des)

- [x] 4.1 **Catat:** Masuk/Keluar/Pindah, kategori favorit, tanda Rumah 1–5 dan trip dipilih dari daftar (nama rumah menunggu K5) Masuk, Keluar atau Pindah, lalu kategori, nominal, rekening, tanggal dan catatan. Bisa diberi tag rumah 1–5 atau trip dinas. Ada kategori favorit.
- [x] 4.2 **Pindah rekening:** antar bank dan isi ulang Tapcash, OVO, GoPay. Transfer beda hari lewat 10-1190. ✅ Biaya transfer opsional ke 10-5920; centang "dana masuk di hari lain" → D 1190 bertanda transfer (TF-YYMMDD-XXXX); Kas menampilkan "Dalam perjalanan" dengan tombol Sudah masuk (D tujuan, K 1190). Batal jurnal masuk → muncul lagi.
- [x] 4.3 **Dinas:** (app 0.7.0: trip, panjar, biaya bertanda trip, penetapan SPPD, pencairan, pengembalian panjar, kartu sisa/tekor)
  - Kode trip, panjar (10-2230), dan biaya 61xx.
  - SPPD dicatat bruto ke 10-4150 dan 10-4160, dengan piutang 10-1250.
  - Kartu per trip menampilkan sisa atau tekor.
- [x] 4.4 **Pinjaman:** (app 0.6.0: kartu di Kas, catat angsuran/pinjaman, jadwal & jatuh tempo; sisa sebelum 1 Des diisi saat saldo awal Fase 5)
  - Kartu utang Sriyatun (10-2410): kita yang mengangsur; tambahan di atas pokok ke 10-5950.
  - Kartu piutang Hasna (10-1211) dan Musriwien/Mbak Wien (10-1212), dengan jadwal angsuran; tambahan di atas pokok ke 10-4930.
- [x] 4.5 **Investasi:** (app 0.8.0: produk, beli/jual dengan harga rata-rata, laba/rugi jual, dividen, setor/tarik RDN, harga pasar sebagai info; jumlah di catatan baris "qty:") emas (10-1310, gram), reksa dana (10-1321, unit), saham (10-1322, lot), saldo RDN (10-1323)
- [x] 4.6 **Kas:** saldo per rekening dan mutasinya per bulan (app 0.5.0)
- [x] 4.7 **Riwayat:** per bulan, cari di semua bulan, lihat jurnal, Batalkan (app 0.5.0)
- [x] 4.8 **Laba rugi ringkas** Keluarga per bulan + sejak awal tahun (app 0.5.0)
- [x] 4.10 **Masukan uji HP (9 Des 2026):** pemilih rekening/kategori layar penuh dengan cari (nama, kode, keterangan COA), filter sub-kelompok dan deskripsi; tombol cepat 00 / 000 / Hapus di bawah setiap isian nominal.
- [ ] 4.9 Semua contoh jurnal di dokumen rencana menjadi kasus uji di `Test.gs`

🛑 **REVIEW 4:** satu minggu data uji (sekitar 30 transaksi) cocok dengan hitungan manual.

## Fase 5 — Saldo awal dan go-live (26 Des – 10 Jan)

- [ ] 5.1 Kumpulkan posisi per 31 Des:
  - Saldo 17 rekening.
  - Piutang dan utang beserta jadwalnya.
  - Investasi.
  - Aset tetap (sesuai K9).
  - Kas laci dan nota laundry yang belum lunas.
  - Stok gabah dan alat pertanian.
- [ ] 5.2 Satu jurnal saldo awal per entitas bertanggal `mulai_buku` (1 Des 2026). Selisihnya masuk ke 10-3110, 20-3110 atau 30-3110.
- [ ] 5.3 Penyertaan 10-1330 dan 10-1340 dibuat sama dengan 20-3110 dan 30-3110, sehingga eliminasi = 0
- [ ] 5.4 Google Form cadangan ke tab `Antrean` siap sebelum 28 Des
- [ ] 5.5 28–29 Des: uji coba penuh dengan data palsu, lalu Sheet dikosongkan
- [ ] 5.6 30 Des: semua HP terpasang dan terdaftar
- [ ] 5.7 Awal Des: isi saldo awal; 31 Des: tutup tahun buku 2026; neraca saldo seimbang; saldo cocok dengan mutasi bank
- [ ] 5.8 1 Jan: mulai mencatat
- [ ] 5.9 1–7 Jan: saldo bank dicocokkan setiap malam
- [ ] 5.10 10 Jan: review mingguan pertama

🛑 **REVIEW 5 — Go-live:** neraca saldo awal (1 Des 2026) dan neraca 31 Des 2026 seimbang untuk ketiga entitas.

## Fase 6 — Modul Laundry (4–17 Jan)

- [ ] 6.1 Master layanan dan harga, `promo_n`, minimal kg promo, masa berlaku stempel; tab `Pelanggan` dengan nomor WA sebagai kunci
- [ ] 6.2 Nota baru dengan nomor otomatis `L-YYMMDD-NNN`
- [ ] 6.3 Status: Diterima → Dicuci → Disetrika → Selesai → Diambil
- [ ] 6.4 Pembayaran lunas, DP (30-2220) atau bayar saat ambil (30-1210); tunai atau QRIS
- [ ] 6.5 Struk ESC/POS 32 kolom lewat RawBT; pratinjau sebagai cadangan; BLE hanya bila printer mendukung
- [ ] 6.6 Nota digital lewat `wa.me`
- [ ] 6.7 Loyalti:
  - Stempel dihitung ulang dari tab `Nota`.
  - Promo dicatat dengan harga normal, ditambah baris 30-4820.
- [ ] 6.8 Tutup kas harian; selisih dicatat ke 30-6450
- [ ] 6.9 Jurnal dari Operator masuk sebagai draf, lalu disetujui setiap minggu
- [ ] 6.10 Input mundur nota sejak 1 Jan

🛑 **REVIEW 6:** satu hari uji dengan karyawan sungguhan (minimal 10 nota) dan printer.

## Fase 7 — Modul Pertanian (18 Jan – 7 Feb)

- [ ] 7.1 Musim dan petak; setiap biaya diberi tag musim dan petak
- [ ] 7.2 Catat biaya cepat untuk akun 20-51xx sampai 20-54xx
- [ ] 7.3 Panen: HPP/kg = total biaya musim ÷ kg panen; lalu jual langsung atau masuk gudang
- [ ] 7.4 Gudang Gabah:
  - Lot dicatat dengan kg, HPP, kadar air dan lokasi.
  - Timbang sampel setiap 2 minggu.
  - Harga gabah dicatat setiap minggu.
  - Tampilkan harga impas dan simulasi simpan 0–3 bulan.
  - Penjualan memakai urutan FIFO.
- [ ] 7.5 Jurnal gudang:
  - Masuk gudang: 20-1330 / 20-5810.
  - Susut: 20-6220 / 20-1330.
  - Jual: kas / 20-4110, dan 20-5820 / 20-1330.
- [ ] 7.6 Tab `Alat` dari Daftar Alat:
  - Penyusutan otomatis setiap tanggal 1 (20-6110 / 20-1590).
  - Riwayat servis per alat (20-6121).
  - Laba atau rugi jual alat ke 20-7130 atau 20-7240.
- [ ] 7.7 Prive berpasangan: 20-3120 di Pertanian dan 10-4210 di Keluarga
- [ ] 7.8 Input mundur sejak 1 Jan, termasuk penyusutan Januari

🛑 **REVIEW 7:** laba rugi per musim benar, nilai gudang = Σ lot × HPP, dan nilai buku alat sesuai.

## Fase 8 — Laporan, konsolidasi, PDF (8–21 Feb)

- [ ] 8.1 Laba rugi per entitas: per bulan, dari awal tahun, dan dibanding bulan lalu
- [ ] 8.2 Neraca per entitas; laba tahun berjalan dihitung ke x-3220
- [ ] 8.3 Arus kas per rekening dan per bulan
- [ ] 8.4 Konsolidasi:
  - Eliminasi 5 pasangan akun.
  - Cek selisih eliminasi = 0.
  - Kelompok 5 dan 6 dikelompokkan per entitas, bukan hanya menurut digit pertama.
- [ ] 8.5 Laporan per tag: trip dinas, rumah, musim dan petak, lot gabah, alat, pelanggan laundry
- [ ] 8.6 Bahan SPT keluarga:
  - Harta dan utang per 31 Des.
  - Gaji, dicocokkan dengan 1721-A1.
  - Dividen dan hasil investasi.
  - Sewa sawah (10-4510).
- [ ] 8.7 PDF dari template Docs atau Sheets, disimpan di folder `Laporan PDF`, lalu dibagikan lewat WhatsApp
- [ ] 8.8 Buku besar dan neraca saldo per akun

🛑 **REVIEW 8:** laporan Januari cocok dengan hitungan manual di Excel, dan selisih eliminasi = 0.

## Fase 9 — Operasi rutin (mulai 22 Feb)

- [ ] 9.1 `docs/panduan.md` untuk pengguna dan `docs/teknis.md` untuk deploy, backup dan pemulihan
- [ ] 9.2 Rutinitas:
  - Harian: tutup kas laundry.
  - Mingguan: setujui draf dan catat harga gabah.
  - Bulanan: cocokkan saldo bank, lalu tutup buku.
- [ ] 9.3 Setiap 3 bulan: uji pemulihan dari backup, dan tinjau perangkat yang terdaftar
- [ ] 9.4 Setiap Januari: tutup tahun ke x-3210 dan cetak bahan SPT
- [ ] 9.5 Alur perubahan kode: cabang git → `Test.gs` di Spreadsheet salinan → `clasp push` → deploy versi baru

---

## Temuan review yang masih terbuka

- [x] Arah pinjaman pribadi (K6, 8 Des): 10-2420 berstatus Hapus
- [ ] 30-4150 Paket Member tumpang tindih dengan 30-2210 Saldo Member Prabayar; 30-1310 Persediaan Bahan tumpang tindih dengan 30-5110 (K7)
- [ ] 30-1130 Rekening Bank Laundry masih placeholder (K7)
- [ ] Angka contoh di mockup belum memuat penyusutan Pertanian Jan–Apr (cukup diberi catatan)
- [x] Petunjuk COA menyebut 10-6320 untuk tol; sudah diperbaiki menjadi 10-6312 (6 Des)
