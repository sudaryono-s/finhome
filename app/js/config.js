// Alamat Web App Apps Script (lihat: npx clasp deployments). Bukan rahasia: akses dijaga token per perangkat.
export const API_URL =
  'https://script.google.com/macros/s/AKfycbxE-pbHT4qYHMAilfOUziKEb95n9aCQ5EgLUMdMTE6-jngnbpVgvRF3mi-mnyJPJOIC/exec';

export const VERSI_APP = '0.10.0';

// Kunci otomatis setelah sekian menit tidak dipakai / aplikasi di latar.
export const KUNCI_MENIT = 5;

// Total di Beranda tampil sekian detik setelah diketuk.
export const TAMPIL_DETIK = 120;

// Mode tiruan untuk uji di laptop tanpa menyentuh data asli: buka dengan ?tiruan=1
export const MODE_TIRUAN = new URLSearchParams(location.search).has('tiruan');
