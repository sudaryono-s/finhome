# FinHome — Catatan Teknis

## Struktur repo

| Folder | Isi |
|--------|-----|
| `coa/` | Sumber COA (`coa_data.py`), validasi, pembuat Excel |
| `db/seed/` | Seed COA netral (`coa.json`, `coa.csv`) hasil `validate_coa.py` |
| `server/` | Kode Apps Script (dikirim dengan `clasp push`); `server/src/CoaSeed.js` dibuat otomatis |
| `tools/` | Skrip bantu (`gen-seed.js`) |
| `test/` | Pengujian lokal fungsi murni server (`npm test`) |
| `app/` | PWA (mulai Fase 3) |

Data keuangan, email, ID Spreadsheet dan ID folder tidak disimpan di repo. `.clasp.json` (berisi ID skrip) diabaikan git.

## Persiapan sekali saja (laptop pemilik)

1. Aktifkan **Google Apps Script API**: buka https://script.google.com/home/usersettings lalu nyalakan.
2. Di folder Drive FinHome, buat Google Spreadsheet baru bernama `FinHome_DB`.
3. Di folder proyek: `npm install`, lalu `npx clasp login` (browser terbuka, masuk dengan akun pemilik, pilih Izinkan).
4. Tempelkan skrip ke Spreadsheet: buka `FinHome_DB` → **Ekstensi → Apps Script**. Salin Script ID dari alamat editor (`script.google.com/.../projects/<Script ID>/edit`), lalu buat file `.clasp.json` di folder proyek:
   `{"scriptId": "<Script ID>", "rootDir": "server"}`
   Jangan memakai `clasp create --parentId`: clasp 3 membuat Spreadsheet baru di My Drive, bukan memakai yang sudah ada.
5. Kirim kode: `npm run push` (membuat seed, menjalankan uji, lalu `clasp push`).
6. Buka Spreadsheet, muat ulang, lalu menu **FinHome → 1. Siapkan struktur**. Pertama kali Google meminta izin: pilih akun pemilik → Lanjutan → Buka FinHome Server → Izinkan.
7. Menu **FinHome → 2. Impor COA**, lalu **Cek struktur** untuk melihat jumlah baris per tab.

## Menerbitkan perubahan server

1. `npm run push`: membuat seed, menjalankan uji lokal, lalu `clasp push --force`.
2. `npx clasp deployments`: lihat ID Web App (yang berawalan `AKfycb`).
3. `npx clasp redeploy <ID Web App>`: alamat Web App tetap sama, versi naik.

Tanpa langkah 3, Web App tetap menjalankan versi lama; menu di Sheet langsung memakai kode baru.

## Mengubah COA

Ubah `coa/coa_data.py` → `npm run push` → menu **FinHome → 2. Impor COA**. Impor aman diulang: akun dengan kode sama diperbarui, akun tambahan yang hanya ada di Sheet tetap disimpan, rekening yang sudah ada tidak ditimpa.
