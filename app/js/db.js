// Penyimpanan di HP (IndexedDB). Tiga wadah:
//  kv       : pengaturan dan salinan data server (COA, rekening, saldo, token terenkripsi)
//  antrean  : transaksi yang belum terkirim / ditolak server
//  terkirim : transaksi yang sudah diterima server (riwayat di HP)

const NAMA = 'finhome';
const VERSI = 1;
let _db;

function buka() {
  if (_db) return Promise.resolve(_db);
  return new Promise((ok, gagal) => {
    const r = indexedDB.open(NAMA, VERSI);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('antrean')) db.createObjectStore('antrean', { keyPath: 'client_id' });
      if (!db.objectStoreNames.contains('terkirim')) db.createObjectStore('terkirim', { keyPath: 'client_id' });
    };
    r.onsuccess = () => { _db = r.result; ok(_db); };
    r.onerror = () => gagal(r.error);
  });
}

function tx(store, mode, fn) {
  return buka().then((db) => new Promise((ok, gagal) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let hasil;
    const req = fn(s);
    if (req) req.onsuccess = () => { hasil = req.result; };
    t.oncomplete = () => ok(hasil);
    t.onerror = () => gagal(t.error);
    t.onabort = () => gagal(t.error);
  }));
}

export const kv = {
  get: (k) => tx('kv', 'readonly', (s) => s.get(k)),
  set: (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k)),
  del: (k) => tx('kv', 'readwrite', (s) => s.delete(k)),
};

export const antrean = {
  semua: () => tx('antrean', 'readonly', (s) => s.getAll()).then((x) => (x || []).sort((a, b) => a.dibuat.localeCompare(b.dibuat))),
  simpan: (item) => tx('antrean', 'readwrite', (s) => s.put(item)),
  hapus: (id) => tx('antrean', 'readwrite', (s) => s.delete(id)),
};

export const terkirim = {
  semua: () => tx('terkirim', 'readonly', (s) => s.getAll()).then((x) => (x || []).sort((a, b) => b.dibuat.localeCompare(a.dibuat))),
  simpan: (item) => tx('terkirim', 'readwrite', (s) => s.put(item)),
};

/** Hapus semua data di HP ini (keluar dari perangkat). */
export async function hapusSemua() {
  if (_db) { _db.close(); _db = null; }
  await new Promise((ok) => { const r = indexedDB.deleteDatabase(NAMA); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
}
