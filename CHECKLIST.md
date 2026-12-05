# FinHome — Tahapan Implementasi & Checklist

Aplikasi keuangan **Keluarga + Bisnis** (double-entry, multi-entitas, konsolidasi).
Sumber: `coa/coa_data.py` (COA v3: 10 Keluarga · 20 Pertanian · 30 Laundry — 284 akun)
dan `mockup/Main.dc.html` (prototipe HP: Beranda, Keluarga, Bisnis, Setting).

**Legenda:** `[x]` selesai · `[ ]` belum · `[~]` sedang dikerjakan · **(K)** butuh keputusan pemilik ·
🛑 **REVIEW** = berhenti, pemilik memeriksa hasil sebelum lanjut ke fase berikutnya.

**Aturan kerja:** setiap fase selesai → commit git → update checklist ini → 🛑 review.
Tidak lanjut fase berikut sebelum review disetujui.

---

## Keputusan yang dibutuhkan (K)

| # | Keputusan | Usulan | Status |
|---|-----------|--------|--------|
| K1 | Stack & hosting | PWA React + Vite + TypeScript · Supabase (Postgres + Auth Google + RLS) · Vercel | ⏳ |
| K2 | Akun "Usulan baru" (156 akun) disetujui → "Aktif" | Setujui semua, rapikan nama rumah 1–5 belakangan di Setting | ⏳ |
| K3 | Tanggal mulai pembukuan & saldo awal | 1 Jan 2027 | ⏳ |
| K4 | Daftar pengguna awal & perannya (email Gmail) | Ayah = Admin, Mama = Pengelola, operator laundry = Operator | ⏳ |
| K5 | Logo (konsep A/B/C di `mockup/Logo.dc.html`) | — | ⏳ |

---

## Fase 0 — Persiapan
- [x] 0.1 Inventaris bahan: COA v3 (Python + Excel), mockup HP, konsep logo
- [x] 0.2 Inisialisasi git repo + `.gitignore`
- [x] 0.3 Struktur folder proyek (`docs/`, `db/`, `app/`, `coa/`, `mockup/`)
- [x] 0.4 Validasi COA otomatis (`coa/validate_coa.py`) — lulus: 284 akun, 0 masalah
- [x] 0.5 Ekspor COA ke seed netral (`db/seed/coa.json`, `db/seed/coa.csv`)
- [x] 0.6 Checklist tahapan rinci dengan titik review (dokumen ini)
- [x] 0.7 Commit awal ke git (branch `main`)
- [ ] 0.8 **(K1)** Pilih stack & hosting
- [ ] 0.9 **(K2)** Finalisasi COA: "Usulan baru" → "Aktif", ekspor ulang seed

🛑 **REVIEW 0** — keputusan K1 & K2 diambil.

## Fase 1 — Fondasi data (double-entry)
Hasil: skema database + aturan akuntansi yang ditegakkan di DB, teruji otomatis.
- [ ] 1.1 Migrasi `entities` (kode 10/20/30, nama, aktif) dan `accounts` (kode `EE-NNNN`, nama, kelompok 1–9, sub-kelompok, saldo normal, status, eliminasi, induk)
- [ ] 1.2 Migrasi `journals` (tanggal, entitas, nomor, keterangan, sumber, status draf/terposting/batal, pembuat, penyetuju) dan `journal_lines` (akun, debit, kredit, tag)
- [ ] 1.3 Constraint: baris tidak boleh debit & kredit sekaligus; nominal ≥ 0; akun harus milik entitas jurnal
- [ ] 1.4 Trigger: jurnal hanya boleh diposting bila Σ debit = Σ kredit dan ≥ 2 baris
- [ ] 1.5 Jurnal terposting tidak bisa diubah/dihapus — koreksi lewat jurnal pembalik
- [ ] 1.6 Tabel `tags` + `tag_types` (rumah, perjalanan/SPPD, musim, petak) dan relasi ke baris jurnal
- [ ] 1.7 `audit_log` otomatis (siapa, kapan, sebelum/sesudah) via trigger
- [ ] 1.8 View `account_balances` (saldo per akun per tanggal, tanda sesuai saldo normal) dan `trial_balance`
- [ ] 1.9 Skrip import seed COA dari `db/seed/coa.json`
- [ ] 1.10 Fitur saldo awal (per K3) → selisih ke 10-3110 Kekayaan Bersih Awal; ditolak bila tidak seimbang
- [ ] 1.11 Test otomatis: jurnal tak seimbang ditolak, jurnal terposting terkunci, saldo & neraca saldo benar, seed lengkap 284 akun

🛑 **REVIEW 1** — tunjukkan skema (diagram) + hasil test + contoh neraca saldo.

## Fase 2 — Kerangka aplikasi, login & hak akses
Hasil: PWA bisa dibuka di HP, login Gmail, menu sesuai mockup, akses sesuai peran.
- [ ] 2.1 Scaffold aplikasi (stack K1), lint, format, test runner, CI sederhana
- [ ] 2.2 Tema & komponen dasar dari mockup (warna, tipografi, menu bawah: Beranda · Keluarga · Bisnis · Setting)
- [ ] 2.3 Login Google OAuth; hanya email terdaftar yang bisa masuk
- [ ] 2.4 Peran: Admin / Pengelola / Lihat saja / Operator (K4)
- [ ] 2.5 Matriks akses per fitur × entitas (RW / R / No), ditegakkan di DB (row-level security), bisa diubah di Setting › Akun & Akses
- [ ] 2.6 Alur persetujuan: input Operator masuk antrian (draf) → Admin setujui → terposting
- [ ] 2.7 Halaman log aktivitas
- [ ] 2.8 Test: Operator tidak bisa melihat entitas Keluarga; Lihat saja tidak bisa menulis

🛑 **REVIEW 2** — coba login di HP dengan 2 akun berbeda peran.

## Fase 3 — Pencatatan transaksi (inti)
Hasil: semua transaksi harian bisa dicatat dari HP dan langsung jadi jurnal seimbang.
- [ ] 3.1 Form "Catat" cepat: pilih entitas → jenis (masuk/keluar/pindah) → akun → nominal → kas/bank → tanggal → catatan
- [ ] 3.2 Mode jurnal manual (multi-baris) untuk Admin
- [ ] 3.3 Pindah rekening, isi ulang Tapcash/e-wallet; transfer beda hari lewat 10-1190 Dana dalam Perjalanan
- [ ] 3.4 Tag pada transaksi: rumah 1–5, perjalanan dinas, musim & petak
- [ ] 3.5 Transaksi antar-entitas (penyertaan modal, prive, pinjaman ke bisnis) → 2 jurnal berpasangan otomatis sesuai kolom Eliminasi
- [ ] 3.6 Jurnal berulang/terjadwal: sewa dibayar di muka 10-1260 → 10-6211 per bulan, penyusutan bulanan
- [ ] 3.7 Daftar & pencarian transaksi, batal (jurnal pembalik), lampiran foto nota
- [ ] 3.8 Test: setiap jenis form menghasilkan jurnal yang benar

🛑 **REVIEW 3** — catat 1 minggu transaksi contoh, cek saldo kas/bank cocok.

## Fase 4 — Modul Keluarga (entitas 10)
- [ ] 4.1 Kas & bank, dompet digital (OVO, GoPay, Tapcash) — kartu saldo per akun
- [ ] 4.2 Dinas / SPPD: uang harian, at-cost, piutang SPPD 10-1250, panjar; status per perjalanan
- [ ] 4.3 Pinjaman: kartu piutang (mis. 10-1211) & jadwal angsuran utang pribadi, pengingat jatuh tempo
- [ ] 4.4 Investasi: reksa dana (unit & NAB), saham (lot & harga rata-rata), emas; laba/rugi jual; revaluasi
- [ ] 4.5 Aset tetap: rumah 1–5, kendaraan; biaya listrik/PDAM per rumah (tag)
- [ ] 4.6 Anggaran bulanan per kategori biaya vs realisasi

🛑 **REVIEW 4**

## Fase 5 — Modul Bisnis
- [ ] 5.1 Pertanian (20): master musim & petak, biaya produksi per musim, laba-rugi per musim/petak
- [ ] 5.2 Pertanian: gudang gabah (stok kg, nilai), simulasi simpan N bulan vs jual saat panen; daftar alat & penyusutan
- [ ] 5.3 Laundry (30): nota → antri → 7 tahap proses → selesai → bayar (nota = piutang/pendapatan, bayar = kas)
- [ ] 5.4 Laundry: layanan & harga (kiloan, satuan, express), pelanggan + stempel promo
- [ ] 5.5 Laundry: cetak nota Bluetooth 58 mm (RawBT / Panda PRJ-58B) & kirim WhatsApp
- [ ] 5.6 Tambah bisnis baru dari HP (kode 40, 50, …) dengan template COA

🛑 **REVIEW 5** — uji alur laundry dengan operator sungguhan + printer.

## Fase 6 — Laporan
- [ ] 6.1 Beranda: total kas & kekayaan bersih (tersembunyi, tampil 2 menit saat diketuk)
- [ ] 6.2 Neraca & laba-rugi per entitas, per periode, banding periode
- [ ] 6.3 Konsolidasi dengan eliminasi antar-entitas (kolom Eliminasi COA); cek selisih eliminasi = 0
- [ ] 6.4 Arus kas konsolidasi (operasi / investasi / pendanaan)
- [ ] 6.5 Buku besar & neraca saldo per akun
- [ ] 6.6 Ekspor PDF / Excel, bagikan WhatsApp

🛑 **REVIEW 6** — angka laporan dicocokkan manual dengan Excel.

## Fase 7 — Setting & operasional
- [ ] 7.1 Setting COA: tambah/ubah/nonaktifkan akun per entitas (kode tervalidasi)
- [ ] 7.2 Tutup buku bulanan (kunci periode)
- [ ] 7.3 Backup otomatis harian ke Google Drive + ekspor Excel
- [ ] 7.4 PWA: install di HP, antrian offline saat sinyal lemah, sinkron saat online

🛑 **REVIEW 7**

## Fase 8 — Uji & rilis
- [ ] 8.1 Migrasi data contoh Jan–Apr 2027 & cek angka sama dengan mockup (per 30 Apr 2027)
- [ ] 8.2 Uji pengguna (Ayah, Mama, operator laundry) di HP; catat & perbaiki temuan
- [ ] 8.3 Deploy produksi + domain + backup terjadwal + monitoring error
- [ ] 8.4 Panduan singkat pengguna (`docs/panduan.md`)

🛑 **REVIEW 8 — Go-live**
