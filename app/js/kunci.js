// Token perangkat disimpan terenkripsi dengan kunci turunan PIN (PBKDF2 → AES-GCM).
// Tanpa PIN yang benar, token di HP tidak bisa dibaca.

const ITERASI = 200000;
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function kunciDariPin(pin, garam) {
  const bahan = await crypto.subtle.importKey('raw', enc.encode(String(pin)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: garam, iterations: ITERASI, hash: 'SHA-256' },
    bahan, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}

export function pinValid(pin) {
  return /^\d{6}$/.test(String(pin));
}

export async function kunciToken(token, pin) {
  const garam = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await kunciDariPin(pin, garam);
  const isi = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(token));
  return { garam: b64(garam), iv: b64(iv), isi: b64(isi) };
}

/** Mengembalikan token, atau null bila PIN salah. */
export async function bukaToken(paket, pin) {
  try {
    const k = await kunciDariPin(pin, unb64(paket.garam));
    const isi = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(paket.iv) }, k, unb64(paket.isi));
    return dec.decode(isi);
  } catch {
    return null;
  }
}
