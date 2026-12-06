// Antrean keluar: setiap transaksi disimpan di HP dulu, lalu dikirim ke server.
// Kiriman ulang aman karena server mengenali client_id yang sama.
import { panggil, GalatJaringan } from './api.js';
import { antrean, terkirim } from './db.js';

let berjalan = false;

export async function masukkanAntrean(jurnal) {
  const item = { client_id: jurnal.client_id, aksi: 'postJurnal', jurnal, status: 'antre', galat: [], dibuat: new Date().toISOString() };
  await antrean.simpan(item);
  return item;
}

/**
 * Kirim semua item berstatus 'antre'. Berhenti di galat jaringan (dicoba lagi nanti).
 * Item yang ditolak server ditandai 'ditolak' beserta alasannya, agar pengguna memperbaiki atau menghapusnya.
 * Mengembalikan { terkirim, ditolak, sisa, offline }.
 */
export async function sinkron(token) {
  if (berjalan) return { sibuk: true };
  berjalan = true;
  const hasil = { terkirim: 0, ditolak: 0, sisa: 0, offline: false };
  try {
    for (const item of await antrean.semua()) {
      if (item.status !== 'antre') continue;
      let r;
      try {
        r = await panggil(item.aksi, { jurnal: item.jurnal }, token);
      } catch (e) {
        if (e instanceof GalatJaringan) { hasil.offline = true; break; }
        throw e;
      }
      if (r.ok) {
        const info = (r.jurnal && r.jurnal[0]) || {};
        await terkirim.simpan({ ...item, status: info.status || 'posting', id: info.id, diterima: new Date().toISOString() });
        await antrean.hapus(item.client_id);
        hasil.terkirim++;
      } else if (typeof r.galat === 'string' && /Perangkat|Pengguna|Token|Terlalu banyak/.test(r.galat)) {
        hasil.akses = r.galat; // masalah akses: jangan tandai transaksi sebagai salah
        break;
      } else {
        await antrean.simpan({ ...item, status: 'ditolak', galat: [].concat(r.galat || 'Ditolak server') });
        hasil.ditolak++;
      }
    }
    hasil.sisa = (await antrean.semua()).filter((x) => x.status === 'antre').length;
    return hasil;
  } finally {
    berjalan = false;
  }
}
