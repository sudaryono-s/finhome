// FinHome PWA: alur layar dan status aplikasi.
import { VERSI_APP, KUNCI_MENIT, TAMPIL_DETIK, MODE_TIRUAN } from './config.js';
import { rupiah, ringkas, bacaNominal, hariIni, tanggalPendek } from './format.js';
import { NAMA_ENTITAS, isRekening, kategoriUntuk, buatJurnal, saldoTerakhir, ringkasan, labaRugi, favoritKategori, akunPinjaman, kartuPinjaman, buatJurnalPinjaman, gerakBulan, buatJurnalDinas, kodeTrip, JENIS_INVESTASI, AKUN_RDN, buatJurnalInvestasi, buatJurnalTiba, transitKini } from './jurnal.js';
import { kv, antrean, terkirim, hapusSemua } from './db.js';
import { pinValid, kunciToken, bukaToken } from './kunci.js';
import { panggil, GalatJaringan } from './api.js';
import { masukkanAntrean, sinkron } from './sync.js';
import { pasangPemilih } from './pilih.js';

const $ = (s, el = document) => el.querySelector(s);
const layar = $('#layar');
pasangPemilih(layar);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const S = {
  token: null,       // hanya di memori, hilang saat terkunci
  perangkat: null,   // {id, email, nama_perangkat, kunci}
  data: null,        // salinan bootstrap terakhir
  tab: 'beranda',
  tampilSampai: 0,
  terakhirAktif: Date.now(),
  catat: { jenis: 'keluar' },
};

// ---------- pembantu UI ----------

let toastTimer;
function toast(teks) {
  const t = $('#toast');
  t.textContent = teks; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

function setJudul(t) { $('#judul').textContent = t + (MODE_TIRUAN ? ' · TIRUAN' : ''); }

function tampilNav(on) {
  $('#nav').hidden = !on;
  $('#status-sinkron').hidden = !on;
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('aktif', b.dataset.tab === S.tab));
}

async function perbaruiStatusSinkron() {
  const el = $('#status-sinkron');
  const semua = await antrean.semua();
  const antre = semua.filter((x) => x.status === 'antre').length;
  const tolak = semua.filter((x) => x.status === 'ditolak').length;
  el.classList.toggle('peringatan', antre + tolak > 0);
  el.textContent = tolak ? `${tolak} ditolak` : antre ? `${antre} belum terkirim` : navigator.onLine ? 'Tersinkron' : 'Offline';
}

// ---------- mulai ----------

async function mulai() {
  if ('serviceWorker' in navigator && !MODE_TIRUAN) {
    // Versi baru terpasang → muat ulang sekali agar kode baru langsung dipakai.
    const adaLama = !!navigator.serviceWorker.controller;
    let dimuat = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (adaLama && !dimuat) { dimuat = true; location.reload(); }
    });
    navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
  }
  S.perangkat = await kv.get('perangkat');
  S.data = await kv.get('data');
  if (!S.perangkat) return layarDaftar();
  return layarPin();
}

// ---------- daftar perangkat ----------

function layarDaftar(pesan = '') {
  setJudul('FinHome'); tampilNav(false);
  layar.innerHTML = `
    <img class="logo" src="icons/icon-192.png" alt="">
    <h2 class="tengah">Daftarkan HP ini</h2>
    <p class="redup tengah kecil">Setelah mendaftar, Admin menyetujui HP ini dari menu FinHome di Spreadsheet.</p>
    ${pesan ? `<div class="galat">${esc(pesan)}</div>` : ''}
    <form id="f-daftar" class="kartu" autocomplete="off">
      <label for="d-email">Email Google Anda (yang terdaftar di tab Pengguna)</label>
      <input id="d-email" type="email" required inputmode="email" autocomplete="email">
      <label for="d-nama">Nama HP</label>
      <input id="d-nama" required maxlength="40" placeholder="mis. HP Ayah">
      <label for="d-pin">Buat PIN 6 angka</label>
      <input id="d-pin" type="password" inputmode="numeric" pattern="\\d{6}" maxlength="6" required>
      <label for="d-pin2">Ulangi PIN</label>
      <input id="d-pin2" type="password" inputmode="numeric" pattern="\\d{6}" maxlength="6" required>
      <p class="redup kecil" style="margin-top:10px">PIN mengunci data di HP ini. Bila lupa PIN, buat PIN baru lewat kode yang dikirim ke email.</p>
      <button class="tombol" type="submit">Daftar</button>
    </form>`;
  $('#f-daftar').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('#d-email').value.trim().toLowerCase();
    const nama = $('#d-nama').value.trim();
    const pin = $('#d-pin').value, pin2 = $('#d-pin2').value;
    if (!pinValid(pin)) return layarDaftar('PIN harus 6 angka');
    if (pin !== pin2) return layarDaftar('PIN tidak sama');
    const btn = e.submitter; btn.disabled = true; btn.textContent = 'Mendaftar…';
    try {
      const r = await panggil('daftar', { email, nama_perangkat: nama });
      if (!r.ok) return layarDaftar(r.galat || 'Pendaftaran ditolak');
      S.perangkat = { id: r.id, email, nama_perangkat: nama, kunci: await kunciToken(r.token, pin) };
      await kv.set('perangkat', S.perangkat);
      S.token = r.token;
      return cekStatusLalu();
    } catch (err) {
      return layarDaftar(err instanceof GalatJaringan ? 'Tidak ada koneksi. Coba lagi saat online.' : String(err.message || err));
    }
  };
}

function layarMenunggu(pesan) {
  setJudul('FinHome'); tampilNav(false);
  layar.innerHTML = `
    <img class="logo" src="icons/icon-192.png" alt="">
    <h2 class="tengah">Menunggu persetujuan</h2>
    <div class="kartu">
      <div class="baris"><span class="redup">ID perangkat</span><span class="nilai">${esc(S.perangkat.id)}</span></div>
      <div class="baris"><span class="redup">Email</span><span class="nilai">${esc(S.perangkat.email)}</span></div>
      <div class="baris"><span class="redup">Nama HP</span><span class="nilai">${esc(S.perangkat.nama_perangkat)}</span></div>
    </div>
    <div class="info">Admin membuka FinHome_DB → menu <b>FinHome → Setujui perangkat</b> → ketik ID di atas.</div>
    ${pesan ? `<div class="galat">${esc(pesan)}</div>` : ''}
    <button class="tombol" id="b-cek" type="button">Cek lagi</button>
    <button class="tombol bahaya" id="b-batal" type="button">Batalkan pendaftaran di HP ini</button>`;
  $('#b-cek').onclick = cekStatusLalu;
  $('#b-batal').onclick = keluarPerangkat;
}

/** Setelah buka kunci / daftar: tanya server status perangkat, lalu muat data. Offline → pakai salinan. */
async function cekStatusLalu() {
  try {
    const r = await panggil('status', {}, S.token);
    if (!r.ok) {
      if (r.menunggu) return layarMenunggu();
      return layarMenunggu(r.galat);
    }
    await muatData();
  } catch (err) {
    if (!(err instanceof GalatJaringan)) throw err;
    if (!S.data) return layarMenunggu('Offline. Data belum pernah dimuat; sambungkan ke internet.');
    toast('Offline: memakai data terakhir');
  }
  pindahTab(S.tab);
  jalankanSinkron(true);
}

async function muatData() {
  const r = await panggil('bootstrap', {}, S.token);
  if (!r.ok) throw new Error(r.galat || 'Gagal memuat data');
  S.data = { ...r, dimuat: new Date().toISOString() };
  await kv.set('data', S.data);
}

// ---------- PIN ----------

function layarPin(pesan = '') {
  S.token = null;
  setJudul('FinHome'); tampilNav(false);
  let isi = '';
  layar.innerHTML = `
    <img class="logo" src="icons/icon-192.png" alt="">
    <h2 class="tengah">Masukkan PIN</h2>
    <p class="redup tengah kecil">${esc(S.perangkat.nama_perangkat)} · ${esc(S.perangkat.email)}</p>
    <div class="pin" id="titik">${'<span></span>'.repeat(6)}</div>
    <div id="pin-pesan">${pesan ? `<div class="galat tengah">${esc(pesan)}</div>` : ''}</div>
    <div class="papan" id="papan">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-n="${n}">${n}</button>`).join('')}
      <button type="button" class="kosong" tabindex="-1"></button>
      <button type="button" data-n="0">0</button>
      <button type="button" data-n="hapus" aria-label="Hapus">⌫</button>
    </div>
    <div class="papan-bawah">
      <button class="tombol" id="b-lanjut" type="button" disabled>Lanjutkan</button>
      <button class="tautan" id="b-lupa" type="button">Lupa PIN?</button>
    </div>`;
  const tombol = $('#b-lanjut');
  const gambar = () => {
    document.querySelectorAll('#titik span').forEach((s, i) => s.classList.toggle('isi', i < isi.length));
    tombol.disabled = isi.length !== 6;
  };
  let memeriksa = false;
  // PIN 6 angka diproses otomatis; tombol Lanjutkan untuk memproses ulang atau bila pengguna lebih suka menekan.
  const lanjut = async () => {
    if (memeriksa || isi.length !== 6) return;
    memeriksa = true;
    tombol.disabled = true; tombol.textContent = 'Memeriksa PIN…';
    $('#pin-pesan').innerHTML = '';
    await new Promise((r) => setTimeout(r, 30)); // beri waktu layar menggambar status sebelum hitungan berat
    const token = await bukaToken(S.perangkat.kunci, isi);
    if (!token) return layarPin('PIN salah');
    S.token = token;
    S.terakhirAktif = Date.now();
    tombol.textContent = 'Menghubungkan ke server…';
    cekStatusLalu();
  };
  const tekan = (n) => {
    if (memeriksa) return;
    if (n === 'hapus') isi = isi.slice(0, -1);
    else if (isi.length < 6) isi += n;
    gambar();
    if (isi.length === 6) lanjut();
  };
  $('#papan').onclick = (e) => { const n = e.target.closest('button')?.dataset.n; if (n) tekan(n); };
  tombol.onclick = lanjut;
  $('#b-lupa').onclick = () => { window.onkeydown = null; layarLupaPin(); };
  window.onkeydown = (e) => {
    if (S.token) return;
    if (/^\d$/.test(e.key)) tekan(e.key);
    else if (e.key === 'Backspace') tekan('hapus');
  };
}

// ---------- lupa PIN ----------

function layarLupaPin(pesan = '', info = '') {
  setJudul('FinHome'); tampilNav(false);
  layar.innerHTML = `
    <h2>Lupa PIN</h2>
    <p class="redup kecil">PIN hanya tersimpan di HP ini. Untuk membuat PIN baru, minta kode 6 angka lalu masukkan di bawah. HP tetap terdaftar dan tidak perlu disetujui ulang.</p>
    ${pesan ? `<div class="galat">${esc(pesan)}</div>` : ''}
    ${info ? `<div class="info">${esc(info)}</div>` : ''}
    <div class="kartu">
      <b>1. Minta kode</b>
      <p class="redup kecil" style="margin-top:6px">Kode dikirim ke <b>${esc(S.perangkat.email)}</b>, berlaku 15 menit.</p>
      <button class="tombol kedua" id="b-kirim" type="button">Kirim kode ke email</button>
      <p class="redup kecil" style="margin:10px 0 0">Tidak bisa membuka email? Minta Admin membuat kode lewat <b>FinHome → Kode reset PIN</b> di Spreadsheet, untuk ID <b>${esc(S.perangkat.id)}</b>.</p>
    </div>
    <form id="f-reset" class="kartu" autocomplete="off">
      <b>2. Masukkan kode dan PIN baru</b>
      <label for="r-kode">Kode reset</label>
      <input id="r-kode" inputmode="numeric" pattern="\\d{6}" maxlength="6" required autocomplete="one-time-code">
      <label for="r-pin">PIN baru (6 angka)</label>
      <input id="r-pin" type="password" inputmode="numeric" pattern="\\d{6}" maxlength="6" required>
      <label for="r-pin2">Ulangi PIN baru</label>
      <input id="r-pin2" type="password" inputmode="numeric" pattern="\\d{6}" maxlength="6" required>
      <button class="tombol" type="submit" style="margin-top:14px">Simpan PIN baru</button>
    </form>
    <button class="tombol kedua" id="b-kembali" type="button">Kembali ke PIN</button>`;
  $('#b-kembali').onclick = () => layarPin();
  $('#b-kirim').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Mengirim…';
    try {
      const r = await panggil('lupaPin', { id: S.perangkat.id, email: S.perangkat.email });
      if (!r.ok) return layarLupaPin(r.galat || 'Gagal mengirim kode');
      layarLupaPin('', (r.pesan || 'Kode dikirim.') + ' Periksa juga folder Spam.');
    } catch (err) {
      layarLupaPin(err instanceof GalatJaringan ? 'Tidak ada koneksi. Lupa PIN butuh internet.' : String(err.message || err));
    }
  };
  $('#f-reset').onsubmit = async (e) => {
    e.preventDefault();
    const kode = $('#r-kode').value.trim(), pin = $('#r-pin').value, pin2 = $('#r-pin2').value;
    if (!/^\d{6}$/.test(kode)) return layarLupaPin('Kode harus 6 angka');
    if (!pinValid(pin)) return layarLupaPin('PIN baru harus 6 angka');
    if (pin !== pin2) return layarLupaPin('PIN baru tidak sama');
    const b = e.submitter; b.disabled = true; b.textContent = 'Menyimpan…';
    try {
      const r = await panggil('resetPin', { id: S.perangkat.id, kode });
      if (!r.ok) return layarLupaPin(r.galat || 'Kode ditolak');
      S.perangkat = { ...S.perangkat, kunci: await kunciToken(r.token, pin) };
      await kv.set('perangkat', S.perangkat);
      S.token = r.token;
      S.terakhirAktif = Date.now();
      toast('PIN baru tersimpan');
      cekStatusLalu();
    } catch (err) {
      layarLupaPin(err instanceof GalatJaringan ? 'Tidak ada koneksi. Coba lagi saat online.' : String(err.message || err));
    }
  };
}

function kunci() {
  if (!S.perangkat) return;
  S.token = null;
  layarPin();
}

// ---------- tab ----------

function pindahTab(tab) {
  S.tab = tab;
  tampilNav(true);
  perbaruiStatusSinkron();
  ({ beranda: layarBeranda, keluarga: layarKeluarga, bisnis: layarBisnis, setting: layarSetting })[tab]();
}

$('#nav').onclick = (e) => {
  const t = e.target.closest('button')?.dataset.tab;
  if (t && S.token) pindahTab(t);
};
$('#status-sinkron').onclick = () => S.token && jalankanSinkron(false);

async function hitung() {
  const coa = S.data?.coa || [];
  const normal = Object.fromEntries(coa.map((a) => [a.kode, a.normal]));
  const antre = (await antrean.semua()).filter((x) => x.status === 'antre').map((x) => x.jurnal);
  const saldo = saldoTerakhir(S.data?.saldo || [], normal, antre);
  return { coa, saldo, ringkas: ringkasan(coa, saldo) };
}

async function layarBeranda() {
  setJudul('Beranda');
  const { ringkas: R } = await hitung();
  const tampil = Date.now() < S.tampilSampai;
  const nilai = (n) => (tampil ? rupiah(n) : '<span class="tersembunyi">••••••</span>');
  const ents = (S.data?.user?.entitas || []).filter((e) => R[e]);
  const totalKas = ents.reduce((s, e) => s + R[e].kas, 0);
  const totalBersih = ents.reduce((s, e) => s + R[e].bersih, 0);
  layar.innerHTML = `
    <div class="kartu utama ketuk" id="k-total">
      <div class="redup kecil">Total kas semua entitas</div>
      <div class="angka">${nilai(totalKas)}</div>
      <div class="redup kecil" style="margin-top:6px">Kekayaan bersih: ${nilai(totalBersih)}</div>
      <div class="redup kecil" style="margin-top:6px">${tampil ? 'Tersembunyi lagi dalam 2 menit' : 'Ketuk untuk menampilkan'}</div>
    </div>
    ${ents.map((e) => `
      <div class="kartu">
        <div class="baris"><b>${esc(NAMA_ENTITAS[e] || e)}</b><span class="redup kecil">${e}</span></div>
        <div class="baris"><span class="redup">Kas & bank</span><span class="nilai">${nilai(R[e].kas)}</span></div>
        <div class="baris"><span class="redup">Kekayaan bersih</span><span class="nilai">${nilai(R[e].bersih)}</span></div>
      </div>`).join('')}
    <button class="tombol" id="b-catat" type="button">+ Catat transaksi Keluarga</button>
    <p class="redup kecil tengah" style="margin-top:12px">Data server dimuat ${S.data?.dimuat ? esc(new Date(S.data.dimuat).toLocaleString('id-ID')) : '-'}</p>`;
  $('#k-total').onclick = () => {
    S.tampilSampai = Date.now() < S.tampilSampai ? 0 : Date.now() + TAMPIL_DETIK * 1000;
    layarBeranda();
    if (S.tampilSampai) setTimeout(() => { if (S.tab === 'beranda' && S.token) layarBeranda(); }, TAMPIL_DETIK * 1000 + 100);
  };
  $('#b-catat').onclick = () => pindahTab('keluarga');
}

// ---------- Keluarga: catat + riwayat ----------

const SUB_KELUARGA = [['catat', 'Catat'], ['kas', 'Kas'], ['riwayat', 'Riwayat'], ['dinas', 'Dinas'], ['laporan', 'Laporan']];
const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const namaBulan = (b) => NAMA_BULAN[Number(b.slice(5, 7)) - 1] + ' ' + b.slice(0, 4);
const geserBulan = (b, n) => {
  const d = new Date(Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const bulanMulai = () => (S.data?.setting?.mulai_buku || '2026-12-01').slice(0, 7);
const bulanIni = () => [hariIni().slice(0, 7), bulanMulai()].sort()[1];

function segmenKeluarga() {
  return `<div class="segmen lima" id="subk">
    ${SUB_KELUARGA.map(([k, t]) => `<button type="button" data-k="${k}" class="${S.subK === k ? 'aktif' : ''}">${t}</button>`).join('')}
  </div>`;
}

function pasangSegmenKeluarga() {
  $('#subk').onclick = (e) => {
    const k = e.target.closest('button')?.dataset.k;
    if (k && k !== S.subK) { S.subK = k; layarKeluarga(); }
  };
}

function navBulan(id) {
  const b = S.bulan;
  return `<div class="nav-bulan" id="${id}">
    <button type="button" data-g="-1" ${b <= bulanMulai() ? 'disabled' : ''} aria-label="Bulan sebelumnya">‹</button>
    <b>${namaBulan(b)}</b>
    <button type="button" data-g="1" ${b >= hariIni().slice(0, 7) ? 'disabled' : ''} aria-label="Bulan berikutnya">›</button>
  </div>`;
}

function pasangNavBulan(id, lalu) {
  $('#' + id).onclick = (e) => {
    const g = Number(e.target.closest('button')?.dataset.g);
    if (!g) return;
    S.bulan = geserBulan(S.bulan, g);
    lalu();
  };
}

async function layarKeluarga(pesan = '') {
  setJudul('Keluarga');
  S.subK ||= 'catat';
  S.bulan ||= bulanIni();
  if (S.subK === 'kas') return layarKas();
  if (S.subK === 'riwayat') return layarRiwayat();
  if (S.subK === 'laporan') return layarLaporan();
  if (S.subK === 'dinas') return layarDinas();
  return layarCatat(pesan);
}

const RUMAH = ['Rumah 1', 'Rumah 2', 'Rumah 3', 'Rumah 4', 'Rumah 5'];

/** Isian tanda: daftar trip / rumah bila jenisnya dipilih, selain itu teks bebas. */
function isiTanda(c) {
  if (c.tag_jenis === 'trip') {
    const trips = (S.data?.trip || []).slice().sort((a, b) => (a.status === 'berjalan' ? 0 : 1) - (b.status === 'berjalan' ? 0 : 1));
    if (!trips.length) return '<input id="c-tagn" maxlength="40" value="' + esc(c.tag_nilai || '') + '" placeholder="Buat trip dulu di Dinas">';
    return `<select id="c-tagn" required><option value="">Pilih trip…</option>${trips.map((t) => `<option value="${esc(t.kode_trip)}" ${t.kode_trip === c.tag_nilai ? 'selected' : ''}>${esc(t.tujuan)} · ${esc(t.kode_trip)}${t.status === 'selesai' ? ' (selesai)' : ''}</option>`).join('')}</select>`;
  }
  if (c.tag_jenis === 'rumah') {
    return `<select id="c-tagn" required><option value="">Pilih rumah…</option>${RUMAH.map((r) => `<option ${r === c.tag_nilai ? 'selected' : ''}>${r}</option>`).join('')}</select>`;
  }
  return `<input id="c-tagn" maxlength="40" value="${esc(c.tag_nilai || '')}" placeholder="${c.tag_jenis ? 'mis. nama kontak' : '-'}" ${c.tag_jenis ? '' : 'disabled'}>`;
}

async function layarCatat(pesan = '') {
  const ent = '10';
  const c = S.catat;
  const { coa, saldo } = await hitung();
  const lokal = [...await antrean.semua(), ...await terkirim.semua()].map((x) => x.jurnal).filter((j) => j?.entitas === ent);
  const namaKat = Object.fromEntries(coa.map((a) => [a.kode, a.nama]));
  const fav = c.jenis === 'pindah' ? [] : favoritKategori(lokal, c.jenis).filter((k) => namaKat[k]);
  const rek = (S.data?.rekening || []).filter((r) => String(r.akun).startsWith(ent + '-'));
  const kat = kategoriUntuk(coa, ent, c.jenis === 'masuk' ? 'masuk' : 'keluar');
  const grup = {};
  for (const a of kat) (grup[a.kelompok] ||= []).push(a);
  const opsiRek = (pilih) => rek.map((r) => `<option value="${esc(r.akun)}" data-kode="${esc(r.akun)}" data-nama="${esc(r.label)}" data-info="${esc(ringkas(saldo[r.akun] || 0))}" ${r.akun === pilih ? 'selected' : ''}>${esc(r.label)} · ${ringkas(saldo[r.akun] || 0)}</option>`).join('');
  const mulaiBuku = S.data?.setting?.mulai_buku || '2026-12-01';
  const bolehTulis = (S.data?.user?.peran !== 'Lihat') && (S.data?.user?.entitas || []).includes(ent);

  layar.innerHTML = `
    ${segmenKeluarga()}
    <div class="segmen" id="jenis" style="margin-top:10px">
      ${['keluar', 'masuk', 'pindah'].map((j) => `<button type="button" data-j="${j}" class="${c.jenis === j ? 'aktif' : ''}">${{ keluar: 'Keluar', masuk: 'Masuk', pindah: 'Pindah' }[j]}</button>`).join('')}
    </div>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    ${!bolehTulis ? '<div class="info">Akun Anda hanya bisa melihat Keluarga.</div>' : ''}
    <form id="f-catat" class="kartu" autocomplete="off">
      <label for="c-nominal">Nominal (Rp)</label>
      <input id="c-nominal" class="nominal" inputmode="numeric" required value="${c.nominal ? c.nominal.toLocaleString('id-ID') : ''}" placeholder="0">
      <div class="dua">
        <div><label for="c-tanggal">Tanggal</label><input id="c-tanggal" type="date" required value="${esc(c.tanggal || [hariIni(), mulaiBuku].sort()[1])}" min="${esc(mulaiBuku)}"></div>
        <div><label for="c-rek">${c.jenis === 'masuk' ? 'Masuk ke' : 'Dari'} rekening</label><select id="c-rek" data-cari required>${opsiRek(c.rekening)}</select></div>
      </div>
      ${c.jenis === 'pindah' ? `
        <label for="c-tujuan">Ke rekening</label><select id="c-tujuan" data-cari required><option value="">Pilih…</option>${opsiRek(c.rekening_tujuan)}</select>
        <label for="c-biaya">Biaya transfer/admin (Rp, opsional)</label>
        <input id="c-biaya" inputmode="numeric" value="${c.biaya ? c.biaya.toLocaleString('id-ID') : ''}" placeholder="0">
        <label class="centang"><input type="checkbox" id="c-beda" ${c.beda_hari ? 'checked' : ''}> Dana masuk di hari lain (dicatat sebagai dana dalam perjalanan sampai ditandai sudah masuk di Kas)</label>` : `
        <label for="c-kat">Kategori</label>
        ${fav.length ? `<div class="chip-baris" id="fav">${fav.map((k) => `<button type="button" class="chip ${k === c.kategori ? 'aktif' : ''}" data-kat="${esc(k)}">${esc(namaKat[k])}</button>`).join('')}</div>` : ''}
        <select id="c-kat" data-cari required><option value="">Pilih…</option>
          ${Object.entries(grup).map(([g, xs]) => `<optgroup label="${esc(g)}">${xs.map((a) => `<option value="${esc(a.kode)}" data-nama="${esc(a.nama)}" data-kode="${esc(a.kode)}" data-ket="${esc(a.ket || '')}" data-sub="${esc(a.sub || g)}" ${a.kode === c.kategori ? 'selected' : ''}>${esc(a.nama)} · ${esc(a.kode)}</option>`).join('')}</optgroup>`).join('')}
        </select>`}
      <label for="c-ket">Keterangan</label>
      <input id="c-ket" maxlength="120" value="${esc(c.keterangan || '')}" placeholder="mis. Belanja dapur">
      <div class="dua">
        <div><label for="c-tagj">Tanda (opsional)</label>
          <select id="c-tagj"><option value="">Tidak ada</option>
            ${[['rumah', 'Rumah'], ['trip', 'Trip dinas'], ['kontak', 'Kontak']].map(([v, t]) => `<option value="${v}" ${c.tag_jenis === v ? 'selected' : ''}>${t}</option>`).join('')}
          </select></div>
        <div><label for="c-tagn">Isi tanda</label>${isiTanda(c)}</div>
      </div>
      <div style="margin-top:14px"><button class="tombol" type="submit" ${bolehTulis ? '' : 'disabled'}>Simpan</button></div>
    </form>
    <h3>Dikirim dari HP ini</h3>
    <div class="kartu daftar-tx" id="riwayat"><p class="redup kecil">Memuat…</p></div>`;

  const simpanForm = () => {
    c.nominal = bacaNominal($('#c-nominal').value);
    c.tanggal = $('#c-tanggal').value;
    c.rekening = $('#c-rek').value;
    if (c.jenis === 'pindah') {
      c.rekening_tujuan = $('#c-tujuan').value; c.biaya = bacaNominal($('#c-biaya').value); c.beda_hari = $('#c-beda').checked;
    } else c.kategori = $('#c-kat').value;
    c.keterangan = $('#c-ket').value;
    c.tag_jenis = $('#c-tagj').value; c.tag_nilai = ($('#c-tagn')?.value || '').trim();
  };
  pasangSegmenKeluarga();
  $('#jenis').onclick = (e) => {
    const j = e.target.closest('button')?.dataset.j;
    if (!j) return;
    simpanForm(); c.jenis = j; c.kategori = ''; layarKeluarga();
  };
  $('#c-tagj').onchange = () => { simpanForm(); c.tag_nilai = ''; layarKeluarga(); };
  if ($('#fav')) $('#fav').onclick = (e) => {
    const k = e.target.closest('button')?.dataset.kat;
    if (!k) return;
    $('#c-kat').value = k;
    $('#c-kat').dispatchEvent(new Event('change'));
    document.querySelectorAll('#fav .chip').forEach((b) => b.classList.toggle('aktif', b.dataset.kat === k));
  };
  $('#c-kat') && ($('#c-kat').onchange = (e) => {
    document.querySelectorAll('#fav .chip').forEach((b) => b.classList.toggle('aktif', b.dataset.kat === e.target.value));
  });
  $('#c-nominal').oninput = (e) => {
    const n = bacaNominal(e.target.value);
    e.target.value = n ? n.toLocaleString('id-ID') : '';
  };
  if ($('#c-biaya')) $('#c-biaya').oninput = $('#c-nominal').oninput;
  $('#f-catat').onsubmit = async (e) => {
    e.preventDefault();
    simpanForm();
    const hasil = buatJurnal({ ...c, entitas: ent, client_id: crypto.randomUUID() });
    if (hasil.galat) return layarKeluarga(hasil.galat.map(esc).join('<br>'));
    await masukkanAntrean(hasil.jurnal);
    S.catat = { jenis: c.jenis, rekening: c.rekening, tanggal: c.tanggal };
    toast('Tersimpan di HP · mengirim…');
    await layarKeluarga();
    jalankanSinkron(false);
  };
  tampilRiwayat(ent, coa);
}

async function tampilRiwayat(ent, coa) {
  const nama = Object.fromEntries(coa.map((a) => [a.kode, a.nama]));
  const semua = [...await antrean.semua(), ...await terkirim.semua()]
    .filter((x) => x.jurnal?.entitas === ent)
    .sort((a, b) => b.dibuat.localeCompare(a.dibuat)).slice(0, 30);
  const el = $('#riwayat');
  if (!el) return;
  if (!semua.length) { el.innerHTML = '<p class="redup kecil">Belum ada transaksi dari HP ini.</p>'; return; }
  el.innerHTML = semua.map((x) => {
    const j = x.jurnal;
    let n = j.baris.reduce((s, b) => s + b.debit, 0);
    let lawan = j.jenis === 'masuk' ? j.baris[1].akun : j.baris[0].akun;
    let judul = j.keterangan || nama[lawan] || lawan;
    let sub = nama[lawan] || lawan;
    if (j.jenis === 'pindah') {
      // Pindah: tampilkan asal → tujuan (tujuan asli bila lewat Dana dalam Perjalanan), biaya terpisah.
      const ke = j.baris.map((b) => /^ke:(.+)$/.exec(b.catatan || '')?.[1]).find(Boolean);
      const asal = j.baris.find((b) => b.kredit > 0)?.akun;
      const biaya = j.baris.filter((b) => b.akun.endsWith('-5920')).reduce((s, b) => s + b.debit, 0);
      lawan = ke || lawan;
      n -= biaya;
      judul = j.keterangan || `Pindah ke ${nama[lawan] || lawan}`;
      sub = `${nama[asal] || asal} → ${nama[lawan] || lawan}${ke ? ' · dalam perjalanan' : ''}${biaya ? ' · biaya ' + rupiah(biaya) : ''}`;
    }
    const lenc = x.status === 'antre' ? '<span class="lencana antre">antre</span>'
      : x.status === 'ditolak' ? '<span class="lencana ditolak">ditolak</span>'
        : x.status === 'draf' ? '<span class="lencana antre">draf</span>' : '<span class="lencana ok">terkirim</span>';
    return `<div class="tx">
      <div><div class="ket">${esc(judul)}${lenc}</div>
        <div class="sub">${tanggalPendek(j.tanggal)} · ${esc(sub)}${x.id ? ' · ' + esc(x.id) : ''}</div>
        ${x.status === 'ditolak' ? `<div class="sub min">${x.galat.map(esc).join('; ')}</div>
          <button type="button" class="lencana ditolak" data-hapus="${esc(x.client_id)}" style="border:0;margin:4px 0 0">Hapus dari HP</button>` : ''}
      </div>
      <div class="nilai ${j.jenis === 'keluar' ? 'min' : ''}">${j.jenis === 'keluar' ? '−' : j.jenis === 'masuk' ? '+' : ''}${rupiah(n)}</div>
    </div>`;
  }).join('');
  el.onclick = async (e) => {
    const id = e.target.dataset.hapus;
    if (!id) return;
    if (!confirm('Hapus transaksi yang ditolak ini dari HP? Transaksi ini belum pernah tercatat di server.')) return;
    await antrean.hapus(id);
    perbaruiStatusSinkron();
    tampilRiwayat(ent, coa);
  };
}

// ---------- Keluarga: Kas ----------

const galatTeks = (g) => [].concat(g || 'Gagal').join('; ');
const offlineKartu = (apa) => `<div class="info">${apa} butuh internet. Data akan muncul saat HP online.</div>`;

async function layarKas() {
  const ent = '10';
  const { coa, saldo } = await hitung();
  const rek = (S.data?.rekening || []).filter((r) => String(r.akun).startsWith(ent + '-'));
  const transit = coa.filter((a) => a.kode.startsWith(ent + '-') && /-1190$/.test(a.kode) && saldo[a.kode]);
  const daftar = [...rek.map((r) => ({ akun: r.akun, label: r.label })), ...transit.map((a) => ({ akun: a.kode, label: a.nama }))];
  const total = daftar.reduce((s, r) => s + (saldo[r.akun] || 0), 0);
  layar.innerHTML = `
    ${segmenKeluarga()}
    <div class="kartu utama" style="margin-top:12px">
      <div class="redup kecil">Total kas & bank Keluarga</div>
      <div class="angka">${rupiah(total)}</div>
    </div>
    <div class="kartu daftar-tx" id="daftar-kas">
      ${daftar.map((r) => `<div class="tx ketuk" data-akun="${esc(r.akun)}">
        <div><div class="ket">${esc(r.label)}</div><div class="sub">${esc(r.akun)}</div></div>
        <div class="nilai ${(saldo[r.akun] || 0) < 0 ? 'min' : ''}">${rupiah(saldo[r.akun] || 0)} ›</div>
      </div>`).join('') || '<p class="redup kecil">Belum ada rekening.</p>'}
    </div>
    <p class="redup kecil">Ketuk rekening untuk melihat mutasinya. Saldo termasuk transaksi yang belum terkirim.</p>
    <div id="transit"></div>
    <h3>Pinjaman pribadi</h3>
    <div class="kartu daftar-tx" id="daftar-pinjaman">
      ${(await kartuPinjamanKini(ent)).map((p) => `<div class="tx ketuk" data-pj="${esc(p.akun)}">
        <div><div class="ket">${esc(p.nama)}<span class="lencana ${p.terlambat ? 'ditolak' : ''}">${p.arah === 'utang' ? 'kita berutang' : 'berutang ke kita'}</span></div>
          <div class="sub">${p.jatuhTempo ? `${p.terlambat ? 'Lewat jatuh tempo' : 'Jatuh tempo'} ${tanggalPendek(p.jatuhTempo)} · ${rupiah(p.jadwal.angsuran)}/bln` : p.jadwal ? 'Lunas' : 'Jadwal belum diatur'}</div></div>
        <div class="nilai">${rupiah(p.sisa)} ›</div>
      </div>`).join('') || '<p class="redup kecil">Tidak ada akun pinjaman.</p>'}
    </div>
    ${htmlInvestasi(saldo)}`;
  pasangSegmenKeluarga();
  $('#daftar-kas').onclick = (e) => {
    const a = e.target.closest('[data-akun]')?.dataset.akun;
    if (a) layarMutasi(a, daftar.find((r) => r.akun === a)?.label || a);
  };
  $('#daftar-pinjaman').onclick = (e) => {
    const a = e.target.closest('[data-pj]')?.dataset.pj;
    if (a) layarPinjaman(a);
  };
  pasangInvestasi();
  await gambarTransit();
  if (await segarkanTransit() && $('#transit')) gambarTransit();
}

// ---------- Keluarga: transfer dalam perjalanan (4.2) ----------

async function segarkanTransit() {
  try {
    const r = await panggil('transit', {}, S.token);
    if (r.ok) { S.data.transit = r.transit; await kv.set('data', S.data); return true; }
  } catch (err) {
    if (!(err instanceof GalatJaringan)) throw err;
  }
  return false;
}

async function transitSekarang() {
  const antre = (await antrean.semua()).map((x) => x.jurnal);
  return transitKini(S.data?.transit || [], antre);
}

async function gambarTransit() {
  const el = $('#transit');
  if (!el) return;
  const label = Object.fromEntries([...(S.data?.coa || []).map((a) => [a.kode, a.nama]), ...(S.data?.rekening || []).map((r) => [r.akun, r.label])]);
  const list = await transitSekarang();
  if (!list.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<h3>Dalam perjalanan</h3>
    <div class="kartu daftar-tx" id="daftar-transit">
      ${list.map((t) => `<div class="tx">
        <div><div class="ket">${esc(t.keterangan || 'Transfer')} → ${esc(label[t.tujuan] || t.tujuan)}</div>
          <div class="sub">Dikirim ${tanggalPendek(t.tanggal)} · ${esc(t.kode)}</div>
          <button type="button" class="lencana ok" data-tf="${esc(t.kode)}" style="border:0;margin:4px 0 0">Sudah masuk</button></div>
        <div class="nilai">${rupiah(t.sisa)}</div>
      </div>`).join('')}
    </div>`;
  $('#daftar-transit').onclick = (e) => {
    const k = e.target.dataset.tf;
    const t = list.find((x) => x.kode === k);
    if (t) layarTiba(t, label);
  };
}

function layarTiba(t, label, pesan = '') {
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali</button>
    <h2>Dana sudah masuk</h2>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    <form id="f-tiba" class="kartu" autocomplete="off">
      <p style="margin:0 0 6px"><b>${rupiah(t.sisa)}</b> ke <b>${esc(label[t.tujuan] || t.tujuan)}</b></p>
      <p class="redup kecil" style="margin:0 0 10px">${esc(t.keterangan || '')} · dikirim ${tanggalPendek(t.tanggal)} · ${esc(t.kode)}</p>
      <label for="tb-tgl">Tanggal dana masuk</label>
      <input id="tb-tgl" type="date" required value="${esc([hariIni(), t.tanggal].sort()[1])}" min="${esc(t.tanggal)}">
      <button class="tombol" type="submit" style="margin-top:14px">Simpan</button>
    </form>`;
  $('#b-kembali').onclick = () => layarKeluarga();
  $('#f-tiba').onsubmit = async (e) => {
    e.preventDefault();
    const hasil = buatJurnalTiba({ t, tanggal: $('#tb-tgl').value, client_id: crypto.randomUUID() });
    if (hasil.galat) return layarTiba(t, label, hasil.galat.map(esc).join('<br>'));
    await masukkanAntrean(hasil.jurnal);
    toast('Tersimpan di HP · mengirim…');
    await layarKeluarga();
    jalankanSinkron(false);
  };
}

// ---------- Keluarga: Pinjaman pribadi ----------

async function kartuPinjamanKini(ent) {
  const { coa, saldo } = await hitung();
  const antre = (await antrean.semua()).filter((x) => x.status === 'antre').map((x) => x.jurnal);
  const gerak = gerakBulan(S.data?.saldo || [], antre, hariIni().slice(0, 7));
  return kartuPinjaman(akunPinjaman(coa, ent), saldo, S.data?.pinjaman || [], gerak, hariIni());
}

async function layarPinjaman(akun, pesan = '') {
  const ent = akun.slice(0, 2);
  const p = (await kartuPinjamanKini(ent)).find((x) => x.akun === akun);
  if (!p) return layarKas();
  const u = S.data?.user || {};
  const bolehTulis = u.peran !== 'Lihat' && (u.entitas || []).includes(ent);
  const bolehAtur = u.peran === 'Admin' || u.peran === 'Pengelola';
  const j = p.jadwal;
  const utang = p.arah === 'utang';
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali ke Kas</button>
    <h2>${esc(p.nama)}</h2>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    <div class="kartu utama">
      <div class="redup kecil">${utang ? 'Sisa utang kita' : 'Sisa piutang (mereka berutang)'}</div>
      <div class="angka">${rupiah(p.sisa)}</div>
      <div class="redup kecil" style="margin-top:6px">${p.akun}${p.bayarBulanIni ? ` · ${utang ? 'dibayar' : 'diterima'} bulan ini ${rupiah(p.bayarBulanIni)}` : ''}</div>
    </div>
    ${p.terlambat ? `<div class="galat">Angsuran bulan ini belum ${utang ? 'dibayar' : 'diterima'}; jatuh tempo tanggal ${j.jatuh_tempo_hari}.</div>` : ''}
    <div class="kartu">
      ${j ? `
        <div class="baris"><span class="redup">Pokok awal</span><span class="nilai">${rupiah(j.pokok)}</span></div>
        <div class="baris"><span class="redup">Angsuran per bulan</span><span class="nilai">${rupiah(j.angsuran)}</span></div>
        <div class="baris"><span class="redup">Jatuh tempo</span><span class="nilai">tiap tanggal ${j.jatuh_tempo_hari}</span></div>
        <div class="baris"><span class="redup">Berikutnya</span><span class="nilai">${p.jatuhTempo ? tanggalPendek(p.jatuhTempo) : '-'}</span></div>
        <div class="baris"><span class="redup">Perkiraan sisa</span><span class="nilai">${p.bulanLagi ? p.bulanLagi + ' bulan' : '-'}</span></div>
        ${j.catatan ? `<div class="baris"><span class="redup">Catatan</span><span class="nilai">${esc(j.catatan)}</span></div>` : ''}`
        : '<p class="redup kecil" style="margin:0">Jadwal angsuran belum diatur.</p>'}
    </div>
    ${p.sisa === 0 && !j ? '<div class="info">Saldo masih 0. Sisa pinjaman sebelum 1 Des 2026 diisi lewat saldo awal (Fase 5), atau catat dengan tombol di bawah.</div>' : ''}
    ${bolehTulis ? `
      <button class="tombol" id="b-bayar" type="button">${utang ? 'Catat angsuran kita' : 'Catat cicilan diterima'}</button>
      <button class="tombol kedua" id="b-pinjam" type="button">${utang ? 'Catat tambahan utang (uang diterima)' : 'Catat pinjaman baru (uang diberikan)'}</button>` : ''}
    ${bolehAtur ? '<button class="tombol kedua" id="b-jadwal" type="button">Atur jadwal angsuran</button>' : ''}
    <button class="tombol kedua" id="b-mutasi" type="button">Lihat mutasi</button>`;
  $('#b-kembali').onclick = () => layarKas();
  $('#b-mutasi').onclick = () => layarMutasi(akun, p.nama);
  if ($('#b-bayar')) $('#b-bayar').onclick = () => layarCatatPinjaman(p, 'bayar');
  if ($('#b-pinjam')) $('#b-pinjam').onclick = () => layarCatatPinjaman(p, 'pinjam');
  if ($('#b-jadwal')) $('#b-jadwal').onclick = () => layarJadwalPinjaman(p);
}

async function layarCatatPinjaman(p, aksi, pesan = '', isi = {}) {
  const ent = p.akun.slice(0, 2);
  const { saldo } = await hitung();
  const rek = (S.data?.rekening || []).filter((r) => String(r.akun).startsWith(ent + '-'));
  const utang = p.arah === 'utang';
  const bayar = aksi === 'bayar';
  const judul = bayar ? (utang ? `Angsuran ke ${p.nama}` : `Cicilan dari ${p.nama}`) : (utang ? `Tambahan utang dari ${p.nama}` : `Pinjaman ke ${p.nama}`);
  const pokokBawaan = isi.pokok ?? (bayar && p.jadwal ? Math.min(p.jadwal.angsuran, p.sisa > 0 ? p.sisa : p.jadwal.angsuran) : '');
  const keluarUang = (utang && bayar) || (!utang && !bayar);
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali</button>
    <h2>${esc(judul)}</h2>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    <form id="f-pj" class="kartu" autocomplete="off">
      <label for="pj-pokok">${bayar ? 'Pokok' : 'Jumlah'} (Rp)</label>
      <input id="pj-pokok" class="nominal" inputmode="numeric" required value="${pokokBawaan ? Number(pokokBawaan).toLocaleString('id-ID') : ''}" placeholder="0">
      ${bayar ? `<label for="pj-tamb">Tambahan di atas pokok (Rp, bila ada)</label>
        <input id="pj-tamb" inputmode="numeric" value="${isi.tambahan ? Number(isi.tambahan).toLocaleString('id-ID') : ''}" placeholder="0">` : ''}
      <div class="dua">
        <div><label for="pj-tgl">Tanggal</label><input id="pj-tgl" type="date" required value="${esc(isi.tanggal || [hariIni(), S.data?.setting?.mulai_buku || ''].sort()[1])}" min="${esc(S.data?.setting?.mulai_buku || '')}"></div>
        <div><label for="pj-rek">${keluarUang ? 'Dari' : 'Masuk ke'} rekening</label>
          <select id="pj-rek" data-cari required>${rek.map((r) => `<option value="${esc(r.akun)}" ${r.akun === (isi.rekening || S.catat.rekening) ? 'selected' : ''}>${esc(r.label)} · ${ringkas(saldo[r.akun] || 0)}</option>`).join('')}</select></div>
      </div>
      <label for="pj-ket">Keterangan</label>
      <input id="pj-ket" maxlength="120" value="${esc(isi.keterangan ?? judul)}">
      ${bayar && p.sisa > 0 ? `<p class="redup kecil" style="margin:10px 0 0">Sisa sebelum transaksi ini: ${rupiah(p.sisa)}</p>` : ''}
      <button class="tombol" type="submit" style="margin-top:14px">Simpan</button>
    </form>`;
  $('#b-kembali').onclick = () => layarPinjaman(p.akun);
  const rapikan = (e) => { const n = bacaNominal(e.target.value); e.target.value = n ? n.toLocaleString('id-ID') : ''; };
  $('#pj-pokok').oninput = rapikan;
  if ($('#pj-tamb')) $('#pj-tamb').oninput = rapikan;
  $('#f-pj').onsubmit = async (e) => {
    e.preventDefault();
    const f = {
      arah: p.arah, aksi, akun: p.akun, entitas: ent, client_id: crypto.randomUUID(),
      pokok: bacaNominal($('#pj-pokok').value), tambahan: $('#pj-tamb') ? bacaNominal($('#pj-tamb').value) : 0,
      tanggal: $('#pj-tgl').value, rekening: $('#pj-rek').value, keterangan: $('#pj-ket').value,
    };
    if (bayar && p.sisa > 0 && f.pokok > p.sisa && !confirm(`Pokok ${rupiah(f.pokok)} melebihi sisa ${rupiah(p.sisa)}. Tetap simpan?`)) return;
    const hasil = buatJurnalPinjaman(f);
    if (hasil.galat) return layarCatatPinjaman(p, aksi, hasil.galat.map(esc).join('<br>'), f);
    await masukkanAntrean(hasil.jurnal);
    S.catat.rekening = f.rekening;
    toast('Tersimpan di HP · mengirim…');
    await layarPinjaman(p.akun);
    jalankanSinkron(false);
  };
}

function layarJadwalPinjaman(p, pesan = '') {
  const j = p.jadwal || {};
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali</button>
    <h2>Jadwal · ${esc(p.nama)}</h2>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    <form id="f-jadwal" class="kartu" autocomplete="off">
      <label for="jd-pokok">Pokok awal pinjaman (Rp)</label>
      <input id="jd-pokok" inputmode="numeric" value="${j.pokok ? j.pokok.toLocaleString('id-ID') : ''}" placeholder="0">
      <label for="jd-ang">Angsuran per bulan (Rp)</label>
      <input id="jd-ang" inputmode="numeric" required value="${j.angsuran ? j.angsuran.toLocaleString('id-ID') : ''}" placeholder="0">
      <div class="dua">
        <div><label for="jd-hari">Jatuh tempo tiap tanggal</label><input id="jd-hari" type="number" min="1" max="28" required value="${esc(j.jatuh_tempo_hari || 10)}"></div>
        <div><label for="jd-mulai">Mulai</label><input id="jd-mulai" type="date" value="${esc(j.mulai || '')}"></div>
      </div>
      <label for="jd-status">Status</label>
      <select id="jd-status"><option value="aktif" ${j.status !== 'lunas' ? 'selected' : ''}>Aktif</option><option value="lunas" ${j.status === 'lunas' ? 'selected' : ''}>Lunas</option></select>
      <label for="jd-cat">Catatan</label>
      <input id="jd-cat" maxlength="200" value="${esc(j.catatan || '')}" placeholder="mis. kesepakatan, jumlah kali angsuran">
      <p class="redup kecil" style="margin:10px 0 0">Sisa pinjaman dihitung dari transaksi, bukan dari isian ini. Jadwal dipakai untuk pengingat jatuh tempo.</p>
      <button class="tombol" type="submit" style="margin-top:14px">Simpan jadwal</button>
    </form>`;
  $('#b-kembali').onclick = () => layarPinjaman(p.akun);
  for (const id of ['#jd-pokok', '#jd-ang']) $(id).oninput = (e) => { const n = bacaNominal(e.target.value); e.target.value = n ? n.toLocaleString('id-ID') : ''; };
  $('#f-jadwal').onsubmit = async (e) => {
    e.preventDefault();
    const b = e.submitter; b.disabled = true; b.textContent = 'Menyimpan…';
    const d = {
      kode_akun: p.akun, pokok: bacaNominal($('#jd-pokok').value), angsuran: bacaNominal($('#jd-ang').value),
      jatuh_tempo_hari: Number($('#jd-hari').value), mulai: $('#jd-mulai').value, status: $('#jd-status').value, catatan: $('#jd-cat').value.trim(),
    };
    try {
      const r = await panggil('simpanJadwalPinjaman', d, S.token);
      if (!r.ok) return layarJadwalPinjaman(p, [].concat(r.galat).map(esc).join('<br>'));
      S.data.pinjaman = r.pinjaman;
      await kv.set('data', S.data);
      toast('Jadwal tersimpan');
      layarPinjaman(p.akun);
    } catch (err) {
      if (!(err instanceof GalatJaringan)) throw err;
      layarJadwalPinjaman(p, 'Tidak ada koneksi. Menyimpan jadwal butuh internet.');
    }
  };
}

async function layarMutasi(akun, label) {
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali ke Kas</button>
    <h2>${esc(label)}</h2>
    ${navBulan('nb-mutasi')}
    <div id="isi-mutasi"><p class="redup kecil">Memuat…</p></div>`;
  $('#b-kembali').onclick = () => layarKas();
  pasangNavBulan('nb-mutasi', () => layarMutasi(akun, label));
  const el = $('#isi-mutasi');
  try {
    const r = await panggil('mutasi', { akun, bulan: S.bulan }, S.token);
    if (!r.ok) { el.innerHTML = `<div class="galat">${esc(galatTeks(r.galat))}</div>`; return; }
    const tanda = (b) => (b.debit - b.kredit) * (S.data?.coa?.find((a) => a.kode === akun)?.normal === 'Kredit' ? -1 : 1);
    el.innerHTML = `
      <div class="kartu">
        <div class="baris"><span class="redup">Saldo awal ${namaBulan(S.bulan)}</span><span class="nilai">${rupiah(r.awal)}</span></div>
      </div>
      <div class="kartu daftar-tx">
        ${r.baris.map((b) => `<div class="tx">
          <div><div class="ket">${esc(b.keterangan || b.id)}${b.status === 'batal' ? '<span class="lencana ditolak">batal</span>' : ''}</div>
            <div class="sub">${tanggalPendek(b.tanggal)} · ${esc(b.id)} · saldo ${rupiah(b.saldo)}</div></div>
          <div class="nilai ${tanda(b) < 0 ? 'min' : ''}">${tanda(b) < 0 ? '−' : '+'}${rupiah(Math.abs(tanda(b)))}</div>
        </div>`).join('') || '<p class="redup kecil">Tidak ada mutasi bulan ini.</p>'}
      </div>
      <div class="kartu">
        <div class="baris"><span class="redup">Saldo akhir</span><span class="nilai ${r.akhir < 0 ? 'min' : ''}">${rupiah(r.akhir)}</span></div>
      </div>`;
  } catch (err) {
    if (!(err instanceof GalatJaringan)) throw err;
    el.innerHTML = offlineKartu('Mutasi');
  }
}

// ---------- Keluarga: Riwayat ----------

async function layarRiwayat() {
  const ent = '10';
  layar.innerHTML = `
    ${segmenKeluarga()}
    <div style="margin-top:12px">${navBulan('nb-riwayat')}</div>
    <form id="f-cari" class="cari" autocomplete="off">
      <input id="q" type="search" placeholder="Cari keterangan, kategori, nomor…" value="${esc(S.cari || '')}">
      <button class="tombol" type="submit">Cari</button>
    </form>
    <div id="isi-riwayat"><p class="redup kecil">Memuat…</p></div>`;
  pasangSegmenKeluarga();
  pasangNavBulan('nb-riwayat', layarRiwayat);
  $('#f-cari').onsubmit = (e) => { e.preventDefault(); S.cari = $('#q').value.trim(); layarRiwayat(); };
  const el = $('#isi-riwayat');
  const nama = Object.fromEntries((S.data?.coa || []).map((a) => [a.kode, a.nama]));
  try {
    // Bila mencari, cari di semua bulan; bila tidak, tampilkan bulan terpilih.
    const r = await panggil('riwayat', { entitas: ent, bulan: S.cari ? '' : S.bulan, cari: S.cari || '' }, S.token);
    if (!r.ok) { el.innerHTML = `<div class="galat">${esc(galatTeks(r.galat))}</div>`; return; }
    S.riwayat = r.jurnal;
    const nilaiJurnal = (j) => j.baris.reduce((s, b) => s + b.debit, 0);
    el.innerHTML = `
      ${S.cari ? `<p class="redup kecil">${r.jurnal.length} hasil untuk “${esc(S.cari)}” di semua bulan. <button type="button" class="tautan" id="b-hapuscari" style="display:inline;margin:0;padding:0">Hapus pencarian</button></p>` : ''}
      <div class="kartu daftar-tx" id="daftar-riwayat">
        ${r.jurnal.map((j) => {
          const lawan = j.jenis === 'masuk' ? j.baris[1]?.akun : j.baris[0]?.akun;
          const lenc = j.status === 'batal' ? '<span class="lencana ditolak">batal</span>'
            : j.status === 'draf' ? '<span class="lencana antre">draf</span>'
              : j.id_pembalik ? '<span class="lencana">pembalik</span>' : '';
          return `<div class="tx ketuk" data-id="${esc(j.id)}">
            <div><div class="ket">${esc(j.keterangan || nama[lawan] || lawan)}${lenc}</div>
              <div class="sub">${tanggalPendek(j.tanggal)} · ${esc(nama[lawan] || lawan || '')} · ${esc(j.id)}</div></div>
            <div class="nilai ${j.jenis === 'keluar' ? 'min' : ''}">${j.jenis === 'keluar' ? '−' : j.jenis === 'masuk' ? '+' : ''}${rupiah(nilaiJurnal(j))}</div>
          </div>`;
        }).join('') || `<p class="redup kecil">${S.cari ? 'Tidak ditemukan.' : 'Belum ada transaksi bulan ini.'}</p>`}
      </div>`;
    if ($('#b-hapuscari')) $('#b-hapuscari').onclick = () => { S.cari = ''; layarRiwayat(); };
    $('#daftar-riwayat').onclick = (e) => {
      const id = e.target.closest('[data-id]')?.dataset.id;
      const j = id && S.riwayat.find((x) => x.id === id);
      if (j) layarDetailJurnal(j);
    };
  } catch (err) {
    if (!(err instanceof GalatJaringan)) throw err;
    el.innerHTML = offlineKartu('Riwayat');
  }
}

function layarDetailJurnal(j, pesan = '') {
  const nama = Object.fromEntries((S.data?.coa || []).map((a) => [a.kode, a.nama]));
  const u = S.data?.user || {};
  const bolehBatal = j.status === 'posting' && !j.id_pembalik && u.peran !== 'Lihat' && (u.entitas || []).includes(j.entitas);
  const tag = j.baris.find((b) => b.tag_nilai);
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali ke Riwayat</button>
    <h2>${esc(j.keterangan || j.id)}</h2>
    ${pesan ? `<div class="galat">${esc(pesan)}</div>` : ''}
    <div class="kartu">
      <div class="baris"><span class="redup">Nomor</span><span class="nilai">${esc(j.id)}</span></div>
      <div class="baris"><span class="redup">Tanggal</span><span class="nilai">${tanggalPendek(j.tanggal)}</span></div>
      <div class="baris"><span class="redup">Status</span><span class="nilai">${esc(j.status)}${j.id_pembalik ? ' · pembalik ' + esc(j.id_pembalik) : ''}</span></div>
      <div class="baris"><span class="redup">Dicatat oleh</span><span class="nilai">${esc(j.dibuat_oleh)}</span></div>
      ${tag ? `<div class="baris"><span class="redup">Tanda</span><span class="nilai">${esc(tag.tag_jenis)} · ${esc(tag.tag_nilai)}</span></div>` : ''}
    </div>
    <h3>Jurnal</h3>
    <div class="kartu">
      <div class="baris redup kecil"><span>Akun</span><span>Debit / Kredit</span></div>
      ${j.baris.map((b) => `<div class="baris">
        <span>${esc(nama[b.akun] || b.akun)}<br><span class="redup kecil">${esc(b.akun)}</span></span>
        <span class="nilai">${b.debit ? rupiah(b.debit) + ' D' : rupiah(b.kredit) + ' K'}</span>
      </div>`).join('')}
    </div>
    ${bolehBatal ? '<button class="tombol bahaya" id="b-batal" type="button">Batalkan transaksi ini</button><p class="redup kecil" style="margin-top:8px">Pembatalan membuat jurnal pembalik bertanggal hari ini; jurnal asli tetap tersimpan dengan status batal.</p>' : ''}`;
  $('#b-kembali').onclick = () => layarRiwayat();
  if (!bolehBatal) return;
  $('#b-batal').onclick = async (e) => {
    if (!confirm(`Batalkan ${j.id} (${j.keterangan || ''})? Saldo akan dikembalikan.`)) return;
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Membatalkan…';
    const tanggal = [hariIni(), j.tanggal].sort()[1];
    try {
      const r = await panggil('batalJurnal', { id: j.id, tanggal, client_id: crypto.randomUUID() }, S.token);
      if (!r.ok) return layarDetailJurnal(j, galatTeks(r.galat));
      try { await muatData(); } catch { /* saldo diperbarui saat sinkron berikutnya */ }
      toast(`${j.id} dibatalkan`);
      layarRiwayat();
    } catch (err) {
      if (!(err instanceof GalatJaringan)) throw err;
      layarDetailJurnal(j, 'Tidak ada koneksi. Pembatalan butuh internet.');
    }
  };
}

// ---------- Keluarga: Investasi ----------

const lembarPerSatuan = (jenis) => (jenis === 'saham' ? 100 : 1); // harga pasar saham per lembar, posisi dalam lot
const fmtQty = (n, jenis) => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: JENIS_INVESTASI[jenis]?.desimal ?? 4 });
const nilaiPasar = (p) => (p.harga_pasar ? Math.round(p.posisi.qty * lembarPerSatuan(p.jenis) * p.harga_pasar) : null);

function htmlInvestasi(saldo) {
  const xs = S.data?.investasi || [];
  const rdn = saldo['10-' + AKUN_RDN] || 0;
  const totalBuku = xs.reduce((s, p) => s + p.posisi.biaya, 0) + rdn;
  return `
    <h3>Investasi</h3>
    <div class="kartu daftar-tx" id="daftar-investasi">
      <div class="tx"><div><div class="ket">Total nilai buku</div><div class="sub">harga beli, termasuk saldo RDN</div></div><div class="nilai">${rupiah(totalBuku)}</div></div>
      <div class="tx ketuk" data-rdn="1"><div><div class="ket">Saldo RDN / Sekuritas</div><div class="sub">10-${AKUN_RDN} · setor / tarik</div></div><div class="nilai">${rupiah(rdn)} ›</div></div>
      ${xs.map((p) => {
        const np = nilaiPasar(p);
        return `<div class="tx ketuk" data-inv="${esc(p.id)}">
          <div><div class="ket">${esc(p.nama)}<span class="lencana">${esc(JENIS_INVESTASI[p.jenis]?.nama || p.jenis)}</span></div>
            <div class="sub">${fmtQty(p.posisi.qty, p.jenis)} ${esc(p.satuan)}${np !== null ? ` · pasar ${rupiah(np)}` : ''}</div></div>
          <div class="nilai">${rupiah(p.posisi.biaya)} ›</div>
        </div>`;
      }).join('')}
    </div>
    <button class="tombol kedua" id="b-produkbaru" type="button">+ Produk investasi</button>`;
}

function pasangInvestasi() {
  $('#daftar-investasi').onclick = (e) => {
    if (e.target.closest('[data-rdn]')) return layarRdn();
    const id = e.target.closest('[data-inv]')?.dataset.inv;
    if (id) layarProduk(id);
  };
  $('#b-produkbaru').onclick = () => layarFormProduk(null);
}

async function segarkanInvestasi() {
  try {
    const r = await panggil('investasi', {}, S.token);
    if (r.ok) { S.data.investasi = r.investasi; await kv.set('data', S.data); }
  } catch (err) {
    if (!(err instanceof GalatJaringan)) throw err;
  }
}

async function layarProduk(id, pesan = '') {
  const p = (S.data?.investasi || []).find((x) => x.id === id);
  if (!p) return layarKas();
  const J = JENIS_INVESTASI[p.jenis];
  const pos = p.posisi;
  const np = nilaiPasar(p);
  const rata = pos.qty > 0 ? pos.biaya / (pos.qty * lembarPerSatuan(p.jenis)) : 0;
  const antre = (await antrean.semua()).filter((x) => x.status === 'antre' && x.jurnal.baris.some((b) => b.tag_jenis === 'investasi' && b.tag_nilai === id)).length;
  const u = S.data?.user || {};
  const bolehTulis = u.peran !== 'Lihat' && (u.entitas || []).includes('10');
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali ke Kas</button>
    <h2>${esc(p.nama)}</h2>
    <p class="redup kecil">${esc(J.nama)} · ${esc(p.kode_akun)} · ${esc(p.id)}</p>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    ${antre ? `<div class="info">${antre} transaksi produk ini belum terkirim; angka di bawah belum memuatnya.</div>` : ''}
    <div class="kartu utama">
      <div class="redup kecil">Dimiliki</div>
      <div class="angka">${fmtQty(pos.qty, p.jenis)} ${esc(p.satuan)}</div>
      <div class="redup kecil" style="margin-top:6px">Nilai buku ${rupiah(pos.biaya)}${np !== null ? ` · pasar ${rupiah(np)}` : ''}</div>
    </div>
    <div class="kartu">
      <div class="baris"><span class="redup">Harga rata-rata beli</span><span class="nilai">${rupiah(Math.round(rata))} / ${p.jenis === 'saham' ? 'lembar' : esc(J.satuan)}</span></div>
      <div class="baris"><span class="redup">Harga pasar</span><span class="nilai">${p.harga_pasar ? `${rupiah(p.harga_pasar)}${p.tgl_harga ? ' · ' + tanggalPendek(p.tgl_harga) : ''}` : 'belum diisi'}</span></div>
      ${np !== null ? `<div class="baris"><span class="redup">Selisih nilai pasar (belum terealisasi)</span><span class="nilai ${np - pos.biaya < 0 ? 'min' : ''}">${np - pos.biaya < 0 ? '−' : '+'}${rupiah(Math.abs(np - pos.biaya))}</span></div>` : ''}
      <div class="baris"><span class="redup">Laba/rugi jual (terealisasi)</span><span class="nilai ${pos.laba < 0 ? 'min' : ''}">${pos.laba < 0 ? '−' : ''}${rupiah(Math.abs(pos.laba))}</span></div>
      ${p.jenis === 'saham' ? `<div class="baris"><span class="redup">Dividen diterima</span><span class="nilai">${rupiah(pos.dividen)}</span></div>` : ''}
    </div>
    <p class="redup kecil">Nilai buku memakai harga beli (K9). Harga pasar hanya informasi.</p>
    ${bolehTulis ? `
      <button class="tombol" data-aksi="beli" type="button">Beli</button>
      ${pos.qty > 0 ? '<button class="tombol kedua" data-aksi="jual" type="button">Jual</button>' : ''}
      ${p.jenis === 'saham' ? '<button class="tombol kedua" data-aksi="dividen" type="button">Catat dividen</button>' : ''}
      <button class="tombol kedua" id="b-ubahproduk" type="button">Ubah / perbarui harga pasar</button>` : ''}
    <button class="tombol kedua" id="b-txproduk" type="button">Lihat transaksi</button>`;
  $('#b-kembali').onclick = () => layarKas();
  $('#b-txproduk').onclick = () => { S.subK = 'riwayat'; S.cari = p.id; layarKeluarga(); };
  if (!bolehTulis) return;
  $('#b-ubahproduk').onclick = () => layarFormProduk(p);
  layar.querySelectorAll('[data-aksi]').forEach((b) => { b.onclick = () => layarTxInvestasi(p, b.dataset.aksi); });
}

function layarFormProduk(p, pesan = '', isi = {}) {
  const baru = !p;
  const v = { jenis: 'saham', ...(p || {}), ...isi };
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali</button>
    <h2>${baru ? 'Produk investasi baru' : 'Ubah ' + esc(p.nama)}</h2>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    <form id="f-produk" class="kartu" autocomplete="off">
      <label for="pr-jenis">Jenis</label>
      <select id="pr-jenis" ${baru ? '' : 'disabled'}>${Object.entries(JENIS_INVESTASI).map(([k, J]) => `<option value="${k}" ${v.jenis === k ? 'selected' : ''}>${J.nama} (${J.satuan})</option>`).join('')}</select>
      <label for="pr-nama">Nama produk</label>
      <input id="pr-nama" required maxlength="60" value="${esc(v.nama || '')}" placeholder="mis. BBCA / Sucorinvest Money Market / Antam">
      <label for="pr-harga" id="lb-harga">Harga pasar terkini (Rp)</label>
      <input id="pr-harga" inputmode="numeric" value="${v.harga_pasar ? Number(v.harga_pasar).toLocaleString('id-ID') : ''}" placeholder="opsional">
      <label for="pr-cat">Catatan</label>
      <input id="pr-cat" maxlength="200" value="${esc(v.catatan || '')}" placeholder="mis. sekuritas, nomor rekening RDN">
      <button class="tombol" type="submit" style="margin-top:14px">Simpan produk</button>
    </form>`;
  const labelHarga = () => { $('#lb-harga').textContent = 'Harga pasar terkini per ' + ({ saham: 'lembar', reksadana: 'unit (NAB)', emas: 'gram' }[$('#pr-jenis').value]) + ' (Rp)'; };
  labelHarga();
  $('#pr-jenis').onchange = labelHarga;
  $('#pr-harga').oninput = (e) => { const n = bacaNominal(e.target.value); e.target.value = n ? n.toLocaleString('id-ID') : ''; };
  $('#b-kembali').onclick = () => (baru ? layarKas() : layarProduk(p.id));
  $('#f-produk').onsubmit = async (e) => {
    e.preventDefault();
    const jenis = $('#pr-jenis').value, nama = $('#pr-nama').value.trim();
    const slug = nama.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'X';
    const harga = bacaNominal($('#pr-harga').value);
    const d = {
      id: baru ? `INV-${jenis.toUpperCase()}-${slug}` : p.id, jenis, nama, catatan: $('#pr-cat').value.trim(),
      harga_pasar: harga, tgl_harga: harga && (!p || harga !== p.harga_pasar) ? hariIni() : (p?.tgl_harga || ''),
    };
    if (baru && (S.data?.investasi || []).some((x) => x.id === d.id)) return layarFormProduk(p, 'Produk dengan nama itu sudah ada', d);
    const b = e.submitter; b.disabled = true; b.textContent = 'Menyimpan…';
    try {
      const r = await panggil('simpanProduk', d, S.token);
      if (!r.ok) return layarFormProduk(p, [].concat(r.galat).map(esc).join('<br>'), d);
      S.data.investasi = r.investasi;
      await kv.set('data', S.data);
      toast('Produk tersimpan');
      layarProduk(d.id);
    } catch (err) {
      if (!(err instanceof GalatJaringan)) throw err;
      layarFormProduk(p, 'Tidak ada koneksi. Menyimpan produk butuh internet.', d);
    }
  };
}

/** Pilihan rekening untuk transaksi investasi; RDN ikut bila boleh. */
function opsiKasInvestasi(saldo, pilih, denganRdn) {
  const rek = (S.data?.rekening || []).filter((r) => String(r.akun).startsWith('10-')).map((r) => ({ akun: r.akun, label: r.label }));
  if (denganRdn) rek.unshift({ akun: '10-' + AKUN_RDN, label: 'Saldo RDN / Sekuritas' });
  return rek.map((r) => `<option value="${esc(r.akun)}" ${r.akun === pilih ? 'selected' : ''}>${esc(r.label)} · ${ringkas(saldo[r.akun] || 0)}</option>`).join('');
}

async function layarTxInvestasi(p, aksi, pesan = '', isi = {}) {
  const { saldo } = await hitung();
  const J = p ? JENIS_INVESTASI[p.jenis] : null;
  const judul = { beli: 'Beli', jual: 'Jual', dividen: 'Dividen', setor: 'Setor ke RDN', tarik: 'Tarik dari RDN' }[aksi] + (p ? ' ' + p.nama : '');
  const pakaiQty = aksi === 'beli' || aksi === 'jual';
  const fmt = (n) => (n ? Number(n).toLocaleString('id-ID') : '');
  const kasBawaan = isi.akunKas || (p?.jenis === 'saham' ? '10-' + AKUN_RDN : S.catat.rekening);
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali</button>
    <h2>${esc(judul)}</h2>
    ${p && aksi === 'jual' ? `<p class="redup kecil">Dimiliki ${fmtQty(p.posisi.qty, p.jenis)} ${esc(p.satuan)} · nilai buku ${rupiah(p.posisi.biaya)}</p>` : ''}
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    <form id="f-inv" class="kartu" autocomplete="off">
      ${pakaiQty ? `<label for="iv-qty">Jumlah (${esc(J.satuan)})</label>
        <input id="iv-qty" inputmode="decimal" required value="${esc(isi.qty ?? '')}" placeholder="${J.desimal ? 'mis. 1,5' : 'mis. 10'}">` : ''}
      <label for="iv-nilai">${aksi === 'beli' ? 'Nilai beli' : aksi === 'jual' ? 'Nilai jual' : 'Jumlah'} (Rp${pakaiQty ? ', total sebelum fee' : ''})</label>
      <input id="iv-nilai" class="nominal" inputmode="numeric" required value="${fmt(isi.nilai)}" placeholder="0">
      ${pakaiQty ? `<label for="iv-fee">Fee broker / biaya (Rp)</label><input id="iv-fee" inputmode="numeric" value="${fmt(isi.fee)}" placeholder="0">` : ''}
      <div class="dua">
        <div><label for="iv-tgl">Tanggal</label><input id="iv-tgl" type="date" required value="${esc(isi.tanggal || [hariIni(), S.data?.setting?.mulai_buku || ''].sort()[1])}" min="${esc(S.data?.setting?.mulai_buku || '')}"></div>
        <div><label for="iv-kas">${['beli', 'setor'].includes(aksi) ? 'Dari' : 'Masuk ke'}</label>
          <select id="iv-kas" data-cari required>${opsiKasInvestasi(saldo, kasBawaan, !['setor', 'tarik'].includes(aksi))}</select></div>
      </div>
      <label for="iv-ket">Keterangan</label>
      <input id="iv-ket" maxlength="120" value="${esc(isi.keterangan ?? judul)}">
      <div id="iv-info" class="redup kecil" style="margin-top:10px"></div>
      <button class="tombol" type="submit" style="margin-top:14px">Simpan</button>
    </form>`;
  $('#b-kembali').onclick = () => (p ? layarProduk(p.id) : layarRdn());
  const bacaQtyInput = () => Number(String($('#iv-qty')?.value || '').replace(/\./g, '').replace(',', '.'));
  const info = () => {
    if (aksi !== 'jual') return;
    const q = bacaQtyInput(), n = bacaNominal($('#iv-nilai').value);
    if (!(q > 0) || !p.posisi.qty) { $('#iv-info').textContent = ''; return; }
    const pokok = Math.abs(q - p.posisi.qty) < 1e-9 ? p.posisi.biaya : Math.round(p.posisi.biaya * q / p.posisi.qty);
    $('#iv-info').textContent = `Harga pokok ${rupiah(pokok)} → ${n - pokok >= 0 ? 'laba' : 'rugi'} ${rupiah(Math.abs(n - pokok))}`;
  };
  layar.querySelectorAll('#iv-nilai, #iv-fee').forEach((el) => { el.oninput = () => { const n = bacaNominal(el.value); el.value = n ? n.toLocaleString('id-ID') : ''; info(); }; });
  if ($('#iv-qty')) $('#iv-qty').oninput = info;
  $('#f-inv').onsubmit = async (e) => {
    e.preventDefault();
    const f = {
      aksi, produk: p, entitas: '10', client_id: crypto.randomUUID(), posisi: p?.posisi,
      qty: pakaiQty ? bacaQtyInput() : 0, nilai: bacaNominal($('#iv-nilai').value), fee: $('#iv-fee') ? bacaNominal($('#iv-fee').value) : 0,
      tanggal: $('#iv-tgl').value, akunKas: $('#iv-kas').value, keterangan: $('#iv-ket').value,
    };
    const hasil = buatJurnalInvestasi(f);
    if (hasil.galat) return layarTxInvestasi(p, aksi, hasil.galat.map(esc).join('<br>'), { ...f, qty: $('#iv-qty')?.value });
    await masukkanAntrean(hasil.jurnal);
    if (!f.akunKas.endsWith(AKUN_RDN)) S.catat.rekening = f.akunKas;
    toast('Tersimpan di HP · mengirim…');
    const r = await sinkron(S.token);
    await perbaruiStatusSinkron();
    if (r.terkirim) { try { await muatData(); } catch { /* lanjut */ } }
    const tolak = r.ditolak ? 'Transaksi ditolak server; lihat di Catat → Dikirim dari HP ini.' : '';
    if (p) layarProduk(p.id, tolak); else layarRdn(tolak);
  };
}

async function layarRdn(pesan = '') {
  const { saldo } = await hitung();
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali ke Kas</button>
    <h2>Saldo RDN / Sekuritas</h2>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    <div class="kartu utama"><div class="redup kecil">10-${AKUN_RDN}</div><div class="angka">${rupiah(saldo['10-' + AKUN_RDN] || 0)}</div></div>
    <p class="redup kecil">Uang di RDN yang belum dibelikan saham. Pembelian saham biasanya diambil dari sini; hasil jual dan dividen masuk ke sini.</p>
    <button class="tombol" id="b-setor" type="button">Setor ke RDN</button>
    <button class="tombol kedua" id="b-tarik" type="button">Tarik dari RDN</button>
    <button class="tombol kedua" id="b-mutasirdn" type="button">Lihat mutasi</button>`;
  $('#b-kembali').onclick = () => layarKas();
  $('#b-setor').onclick = () => layarTxInvestasi(null, 'setor');
  $('#b-tarik').onclick = () => layarTxInvestasi(null, 'tarik');
  $('#b-mutasirdn').onclick = () => layarMutasi('10-' + AKUN_RDN, 'Saldo RDN / Sekuritas');
}

// ---------- Keluarga: Dinas ----------

const ANGKA_KOSONG = { panjar: 0, panjarSisa: 0, biaya: 0, sppd: 0, piutang: 0, hasil: 0 };

/** Ambil daftar trip terbaru dari server (angka dari jurnal); offline → salinan terakhir. */
async function segarkanTrip() {
  try {
    const r = await panggil('dinas', {}, S.token);
    if (r.ok) { S.data.trip = r.trip; await kv.set('data', S.data); return true; }
  } catch (err) {
    if (!(err instanceof GalatJaringan)) throw err;
  }
  return false;
}

const teksHasil = (n) => (n >= 0 ? `Sisa ${rupiah(n)}` : `Tekor ${rupiah(-n)}`);

async function layarDinas() {
  const gambar = (online) => {
    const trips = S.data?.trip || [];
    const blok = (judul, xs) => xs.length ? `<h3>${judul}</h3><div class="kartu daftar-tx">${xs.map((t) => {
      const a = t.angka || ANGKA_KOSONG;
      return `<div class="tx ketuk" data-trip="${esc(t.kode_trip)}">
        <div><div class="ket">${esc(t.tujuan)}</div>
          <div class="sub">${tanggalPendek(t.berangkat)}${t.pulang ? ' – ' + tanggalPendek(t.pulang) : ''} · ${esc(t.kode_trip)}</div>
          <div class="sub">Biaya ${rupiah(a.biaya)} · SPPD ${rupiah(a.sppd)}${a.piutang ? ' · belum cair ' + rupiah(a.piutang) : ''}</div></div>
        <div class="nilai ${a.hasil < 0 ? 'min' : ''}">${a.sppd || a.biaya ? teksHasil(a.hasil) : ''} ›</div>
      </div>`;
    }).join('')}</div>` : '';
    layar.innerHTML = `
      ${segmenKeluarga()}
      <button class="tombol" id="b-tripbaru" type="button" style="margin-top:12px">+ Trip dinas baru</button>
      ${!online ? '<div class="info">Offline: angka trip dari data terakhir.</div>' : ''}
      ${blok('Berjalan', trips.filter((t) => t.status !== 'selesai'))}
      ${blok('Selesai', trips.filter((t) => t.status === 'selesai'))}
      ${trips.length ? '' : '<p class="redup kecil" style="margin-top:12px">Belum ada trip. Buat trip, lalu catat panjar, biaya (form Catat dengan tanda trip) dan SPPD.</p>'}`;
    pasangSegmenKeluarga();
    $('#b-tripbaru').onclick = () => layarFormTrip(null);
    layar.querySelectorAll('[data-trip]').forEach((el) => { el.onclick = () => layarTrip(el.dataset.trip); });
  };
  gambar(true);
  const online = await segarkanTrip();
  if (S.tab === 'keluarga' && S.subK === 'dinas' && $('#b-tripbaru')) gambar(online);
}

function layarFormTrip(t, pesan = '', isi = {}) {
  const baru = !t;
  const v = { ...(t || {}), ...isi };
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali</button>
    <h2>${baru ? 'Trip dinas baru' : 'Ubah trip'}</h2>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    <form id="f-trip" class="kartu" autocomplete="off">
      <label for="tr-tujuan">Tujuan</label>
      <input id="tr-tujuan" required maxlength="60" value="${esc(v.tujuan || '')}" placeholder="mis. Jakarta">
      <div class="dua">
        <div><label for="tr-brk">Berangkat</label><input id="tr-brk" type="date" required value="${esc(v.berangkat || hariIni())}"></div>
        <div><label for="tr-plg">Pulang</label><input id="tr-plg" type="date" value="${esc(v.pulang || '')}"></div>
      </div>
      <label for="tr-kode">Kode trip</label>
      <input id="tr-kode" required maxlength="30" value="${esc(v.kode_trip || '')}" ${baru ? '' : 'readonly'} placeholder="dibuat otomatis">
      ${baru ? '' : `<label for="tr-status">Status</label>
        <select id="tr-status"><option value="berjalan" ${v.status !== 'selesai' ? 'selected' : ''}>Berjalan</option><option value="selesai" ${v.status === 'selesai' ? 'selected' : ''}>Selesai</option></select>`}
      <label for="tr-cat">Catatan</label>
      <input id="tr-cat" maxlength="200" value="${esc(v.catatan || '')}" placeholder="mis. nomor surat tugas">
      <button class="tombol" type="submit" style="margin-top:14px">Simpan trip</button>
    </form>`;
  $('#b-kembali').onclick = () => (baru ? layarDinas() : layarTrip(t.kode_trip));
  if (baru) {
    let manual = false;
    const auto = () => { if (!manual) $('#tr-kode').value = kodeTrip($('#tr-tujuan').value, $('#tr-brk').value); };
    $('#tr-tujuan').oninput = auto; $('#tr-brk').onchange = auto;
    $('#tr-kode').oninput = () => { manual = true; };
    auto();
  }
  $('#f-trip').onsubmit = async (e) => {
    e.preventDefault();
    const d = {
      kode_trip: $('#tr-kode').value.trim(), tujuan: $('#tr-tujuan').value.trim(), berangkat: $('#tr-brk').value,
      pulang: $('#tr-plg').value, status: $('#tr-status')?.value || 'berjalan', catatan: $('#tr-cat').value.trim(),
    };
    if (baru && (S.data?.trip || []).some((x) => x.kode_trip === d.kode_trip)) return layarFormTrip(t, 'Kode trip sudah dipakai', d);
    const b = e.submitter; b.disabled = true; b.textContent = 'Menyimpan…';
    try {
      const r = await panggil('simpanTrip', d, S.token);
      if (!r.ok) return layarFormTrip(t, [].concat(r.galat).map(esc).join('<br>'), d);
      S.data.trip = r.trip;
      await kv.set('data', S.data);
      toast('Trip tersimpan');
      layarTrip(d.kode_trip);
    } catch (err) {
      if (!(err instanceof GalatJaringan)) throw err;
      layarFormTrip(t, 'Tidak ada koneksi. Menyimpan trip butuh internet.', d);
    }
  };
}

async function layarTrip(kode, pesan = '') {
  const t = (S.data?.trip || []).find((x) => x.kode_trip === kode);
  if (!t) return layarDinas();
  const a = t.angka || ANGKA_KOSONG;
  const antre = (await antrean.semua()).filter((x) => x.status === 'antre' && x.jurnal.baris.some((b) => b.tag_jenis === 'trip' && b.tag_nilai === kode)).length;
  const u = S.data?.user || {};
  const bolehTulis = u.peran !== 'Lihat' && (u.entitas || []).includes('10');
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali ke Dinas</button>
    <h2>${esc(t.tujuan)}</h2>
    <p class="redup kecil">${tanggalPendek(t.berangkat)}${t.pulang ? ' – ' + tanggalPendek(t.pulang) : ''} · ${esc(kode)} · ${esc(t.status)}</p>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    ${antre ? `<div class="info">${antre} transaksi trip ini belum terkirim; angka di bawah belum memuatnya.</div>` : ''}
    <div class="kartu utama">
      <div class="redup kecil">${a.hasil >= 0 ? 'Sisa (SPPD − biaya)' : 'Tekor (biaya melebihi SPPD)'}</div>
      <div class="angka">${a.hasil < 0 ? '−' : ''}${rupiah(Math.abs(a.hasil))}</div>
    </div>
    <div class="kartu">
      <div class="baris"><span class="redup">Panjar diterima</span><span class="nilai">${rupiah(a.panjar)}</span></div>
      <div class="baris"><span class="redup">Biaya dinas</span><span class="nilai">${rupiah(a.biaya)}</span></div>
      <div class="baris"><span class="redup">SPPD ditetapkan</span><span class="nilai">${rupiah(a.sppd)}</span></div>
      <div class="baris"><span class="redup">Panjar belum dipertanggungjawabkan</span><span class="nilai ${a.panjarSisa < 0 ? 'min' : ''}">${rupiah(a.panjarSisa)}</span></div>
      <div class="baris"><span class="redup">SPPD belum dibayar kantor</span><span class="nilai">${rupiah(a.piutang)}</span></div>
      ${t.catatan ? `<div class="baris"><span class="redup">Catatan</span><span class="nilai">${esc(t.catatan)}</span></div>` : ''}
    </div>
    ${bolehTulis ? `
      <button class="tombol" id="b-biaya" type="button">Catat biaya trip</button>
      <button class="tombol kedua" data-aksi="panjar" type="button">Terima panjar</button>
      <button class="tombol kedua" data-aksi="sppd" type="button">Tetapkan SPPD</button>
      ${a.piutang > 0 ? '<button class="tombol kedua" data-aksi="cair" type="button">Terima pembayaran SPPD</button>' : ''}
      ${a.panjarSisa > 0 && a.sppd > 0 ? '<button class="tombol kedua" data-aksi="kembali" type="button">Kembalikan kelebihan panjar</button>' : ''}
      <button class="tombol kedua" id="b-ubahtrip" type="button">${t.status === 'selesai' ? 'Ubah trip' : 'Ubah / tandai selesai'}</button>` : ''}
    <button class="tombol kedua" id="b-txtrip" type="button">Lihat transaksi trip</button>`;
  $('#b-kembali').onclick = () => layarDinas();
  $('#b-txtrip').onclick = () => { S.subK = 'riwayat'; S.cari = kode; layarKeluarga(); };
  if (!bolehTulis) return;
  $('#b-biaya').onclick = () => {
    S.catat = { jenis: 'keluar', rekening: S.catat.rekening, tag_jenis: 'trip', tag_nilai: kode };
    S.subK = 'catat'; layarKeluarga();
  };
  $('#b-ubahtrip').onclick = () => layarFormTrip(t);
  layar.querySelectorAll('[data-aksi]').forEach((b) => { b.onclick = () => layarTxDinas(t, b.dataset.aksi); });
}

async function layarTxDinas(t, aksi, pesan = '', isi = {}) {
  const a = t.angka || ANGKA_KOSONG;
  const { saldo } = await hitung();
  const rek = (S.data?.rekening || []).filter((r) => String(r.akun).startsWith('10-'));
  const judul = { panjar: 'Terima panjar', sppd: 'Tetapkan SPPD', cair: 'Terima pembayaran SPPD', kembali: 'Kembalikan kelebihan panjar' }[aksi];
  const bawaan = { cair: a.piutang, kembali: a.panjarSisa }[aksi] || '';
  const fmt = (n) => (n ? Number(n).toLocaleString('id-ID') : '');
  layar.innerHTML = `
    <button class="tautan" id="b-kembali" type="button" style="margin:0 0 8px;padding-left:0">‹ Kembali</button>
    <h2>${judul}</h2>
    <p class="redup kecil">${esc(t.tujuan)} · ${esc(t.kode_trip)}</p>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    <form id="f-dinas" class="kartu" autocomplete="off">
      ${aksi === 'sppd' ? `
        <label for="dn-harian">Uang harian / lumpsum (Rp) → 10-4150</label>
        <input id="dn-harian" class="nominal" inputmode="numeric" value="${fmt(isi.harian)}" placeholder="0">
        <label for="dn-atcost">Penggantian biaya at-cost: tiket, hotel (Rp) → 10-4160</label>
        <input id="dn-atcost" class="nominal" inputmode="numeric" value="${fmt(isi.atcost)}" placeholder="0">
        <p class="redup kecil" style="margin:10px 0 0">Dipotong dari panjar yang belum dipertanggungjawabkan (${rupiah(Math.max(a.panjarSisa, 0))}); sisanya menjadi piutang SPPD ke kantor (10-1250).</p>` : `
        <label for="dn-jml">Jumlah (Rp)</label>
        <input id="dn-jml" class="nominal" inputmode="numeric" required value="${fmt(isi.jumlah ?? bawaan)}" placeholder="0">
        <label for="dn-rek">${aksi === 'kembali' ? 'Dari' : 'Masuk ke'} rekening</label>
        <select id="dn-rek" required>${rek.map((r) => `<option value="${esc(r.akun)}" ${r.akun === (isi.rekening || S.catat.rekening) ? 'selected' : ''}>${esc(r.label)} · ${ringkas(saldo[r.akun] || 0)}</option>`).join('')}</select>`}
      <label for="dn-tgl">Tanggal</label>
      <input id="dn-tgl" type="date" required value="${esc(isi.tanggal || [hariIni(), S.data?.setting?.mulai_buku || ''].sort()[1])}" min="${esc(S.data?.setting?.mulai_buku || '')}">
      <label for="dn-ket">Keterangan</label>
      <input id="dn-ket" maxlength="120" value="${esc(isi.keterangan ?? judul + ' ' + t.tujuan)}">
      <button class="tombol" type="submit" style="margin-top:14px">Simpan</button>
    </form>`;
  $('#b-kembali').onclick = () => layarTrip(t.kode_trip);
  layar.querySelectorAll('input.nominal').forEach((el) => { el.oninput = () => { const n = bacaNominal(el.value); el.value = n ? n.toLocaleString('id-ID') : ''; }; });
  $('#f-dinas').onsubmit = async (e) => {
    e.preventDefault();
    const f = {
      aksi, trip: t.kode_trip, entitas: '10', client_id: crypto.randomUUID(), panjarSisa: a.panjarSisa,
      tanggal: $('#dn-tgl').value, keterangan: $('#dn-ket').value,
      jumlah: $('#dn-jml') ? bacaNominal($('#dn-jml').value) : 0, rekening: $('#dn-rek')?.value,
      harian: $('#dn-harian') ? bacaNominal($('#dn-harian').value) : 0, atcost: $('#dn-atcost') ? bacaNominal($('#dn-atcost').value) : 0,
    };
    if (aksi === 'sppd' && a.sppd > 0 && !confirm(`SPPD trip ini sudah ditetapkan ${rupiah(a.sppd)}. Tambahkan lagi?`)) return;
    const hasil = buatJurnalDinas(f);
    if (hasil.galat) return layarTxDinas(t, aksi, hasil.galat.map(esc).join('<br>'), f);
    await masukkanAntrean(hasil.jurnal);
    if (f.rekening) S.catat.rekening = f.rekening;
    toast('Tersimpan di HP · mengirim…');
    const r = await sinkron(S.token);
    await perbaruiStatusSinkron();
    if (r.terkirim) { try { await muatData(); } catch { /* lanjut */ } }
    layarTrip(t.kode_trip, r.ditolak ? 'Transaksi ditolak server; lihat di Catat → Dikirim dari HP ini.' : '');
  };
}

// ---------- Keluarga: Laporan ----------

function layarLaporan() {
  const ent = '10';
  const L = labaRugi(S.data?.coa || [], S.data?.saldo || [], ent, S.bulan);
  const blok = (judul, xs, f) => `
    <h3>${judul}</h3>
    <div class="kartu">${xs.filter((x) => x[f]).map((x) => `<div class="baris"><span>${esc(x.nama)}</span><span class="nilai">${rupiah(x[f])}</span></div>`).join('') || '<p class="redup kecil" style="margin:0">Tidak ada.</p>'}</div>`;
  layar.innerHTML = `
    ${segmenKeluarga()}
    <div style="margin-top:12px">${navBulan('nb-laporan')}</div>
    <div class="kartu utama">
      <div class="redup kecil">Surplus / defisit ${namaBulan(S.bulan)}</div>
      <div class="angka">${L.bulan.laba < 0 ? '−' : ''}${rupiah(Math.abs(L.bulan.laba))}</div>
      <div class="redup kecil" style="margin-top:6px">Pemasukan ${rupiah(L.bulan.pendapatan)} · Pengeluaran ${rupiah(L.bulan.biaya)}</div>
    </div>
    ${blok('Pemasukan', L.pendapatan, 'bulan')}
    ${blok('Pengeluaran', L.biaya.slice().sort((a, b) => b.bulan - a.bulan), 'bulan')}
    <h3>Sejak ${tanggalPendek([S.bulan.slice(0, 4) + '-01-01', S.data?.setting?.mulai_buku || ''].sort()[1])}</h3>
    <div class="kartu">
      <div class="baris"><span class="redup">Pemasukan</span><span class="nilai">${rupiah(L.ytd.pendapatan)}</span></div>
      <div class="baris"><span class="redup">Pengeluaran</span><span class="nilai">${rupiah(L.ytd.biaya)}</span></div>
      <div class="baris"><b>Surplus / defisit</b><span class="nilai ${L.ytd.laba < 0 ? 'min' : ''}">${L.ytd.laba < 0 ? '−' : ''}${rupiah(Math.abs(L.ytd.laba))}</span></div>
    </div>
    <p class="redup kecil">Dari data server terakhir (${S.data?.dimuat ? esc(new Date(S.data.dimuat).toLocaleString('id-ID')) : '-'}); transaksi yang belum terkirim belum dihitung.</p>`;
  pasangSegmenKeluarga();
  pasangNavBulan('nb-laporan', layarLaporan);
}

// ---------- Bisnis & Setting ----------

function layarBisnis() {
  setJudul('Bisnis');
  layar.innerHTML = `
    <div class="kartu"><b>Laundry</b><p class="redup kecil">Nota, struk, pelanggan dan promo loyalti hadir di Fase 6 (mulai 4 Jan 2027).</p></div>
    <div class="kartu"><b>Pertanian</b><p class="redup kecil">Musim, Gudang Gabah dan Daftar Alat hadir di Fase 7 (mulai 18 Jan 2027).</p></div>
    <p class="redup kecil">Sampai modulnya siap, catat transaksi bisnis di buku; nanti diinput mundur sejak 1 Januari.</p>`;
}

async function layarSetting() {
  setJudul('Setting');
  const u = S.data?.user || {};
  const semua = await antrean.semua();
  layar.innerHTML = `
    <div class="kartu">
      <div class="baris"><span class="redup">Nama</span><span class="nilai">${esc(u.nama || '-')}</span></div>
      <div class="baris"><span class="redup">Email</span><span class="nilai">${esc(u.email || S.perangkat.email)}</span></div>
      <div class="baris"><span class="redup">Peran</span><span class="nilai">${esc(u.peran || '-')}</span></div>
      <div class="baris"><span class="redup">Entitas</span><span class="nilai">${(u.entitas || []).map((e) => esc(NAMA_ENTITAS[e] || e)).join(', ')}</span></div>
      <div class="baris"><span class="redup">HP ini</span><span class="nilai">${esc(S.perangkat.nama_perangkat)} · ${esc(S.perangkat.id)}</span></div>
      <div class="baris"><span class="redup">Versi</span><span class="nilai">app ${VERSI_APP} · server ${esc(S.data?.versi || '-')}</span></div>
      <div class="baris"><span class="redup">Antrean</span><span class="nilai">${semua.length} transaksi</span></div>
    </div>
    <button class="tombol" id="b-sinkron" type="button">Sinkron sekarang</button>
    <button class="tombol kedua" id="b-muat" type="button">Muat ulang data dari server</button>
    <button class="tombol kedua" id="b-kunci" type="button">Kunci sekarang</button>
    <button class="tombol bahaya" id="b-keluar" type="button">Keluarkan HP ini</button>
    <p class="redup kecil" style="margin-top:12px">Mengeluarkan HP menghapus token, PIN dan salinan data di HP ini. Data di server tidak terhapus.</p>`;
  $('#b-sinkron').onclick = () => jalankanSinkron(false);
  $('#b-muat').onclick = async () => {
    try { await muatData(); toast('Data dimuat ulang'); layarSetting(); } catch (e) { toast(e instanceof GalatJaringan ? 'Offline' : e.message); }
  };
  $('#b-kunci').onclick = kunci;
  $('#b-keluar').onclick = keluarPerangkat;
}

async function keluarPerangkat() {
  const sisa = (await antrean.semua()).length;
  const peringatan = sisa ? `\n\nPERHATIAN: ${sisa} transaksi belum terkirim akan ikut terhapus.` : '';
  if (!confirm('Keluarkan HP ini dari FinHome? Token, PIN dan salinan data di HP ini dihapus.' + peringatan)) return;
  await hapusSemua();
  S.token = null; S.perangkat = null; S.data = null;
  layarDaftar();
}

// ---------- sinkron & kunci otomatis ----------

async function jalankanSinkron(diam) {
  if (!S.token) return;
  const r = await sinkron(S.token);
  if (r.sibuk) return;
  if (r.terkirim) {
    try { await muatData(); } catch { /* saldo diperbarui di sinkron berikutnya */ }
  }
  await perbaruiStatusSinkron();
  if (!diam || r.terkirim || r.ditolak) {
    const teks = r.akses ? r.akses
      : r.offline ? 'Offline · transaksi tetap aman di HP'
        : r.ditolak ? `${r.ditolak} transaksi ditolak server, lihat di Keluarga`
          : r.terkirim ? `${r.terkirim} transaksi terkirim` : 'Semua sudah tersinkron';
    toast(teks);
  }
  if (S.tab === 'keluarga' && S.token && $('#riwayat')) tampilRiwayat('10', S.data?.coa || []);
  if (S.tab === 'keluarga' && S.token && $('#transit')) gambarTransit();
  if (S.tab === 'beranda' && S.token && r.terkirim) layarBeranda();
  return r;
}

// Saat HP baru online, jaringan sering belum benar-benar siap: coba beberapa kali dengan jeda
// bertambah, bukan sekali lalu menunggu 60 detik.
const JEDA_ONLINE = [1000, 4000, 10000, 20000, 40000];
let ulangOnline = null;
function sinkronSaatOnline() {
  clearTimeout(ulangOnline);
  let ke = 0;
  const coba = async () => {
    const r = await jalankanSinkron(true);
    if (r && (r.offline || r.sibuk) && ++ke < JEDA_ONLINE.length) ulangOnline = setTimeout(coba, JEDA_ONLINE[ke]);
  };
  ulangOnline = setTimeout(coba, JEDA_ONLINE[0]);
}

['click', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { S.terakhirAktif = Date.now(); }, { passive: true }));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.token) {
    if (Date.now() - S.terakhirAktif > KUNCI_MENIT * 60000) kunci();
    else jalankanSinkron(true);
  }
});
setInterval(() => {
  if (!S.token) return;
  if (Date.now() - S.terakhirAktif > KUNCI_MENIT * 60000) return kunci();
  if (document.visibilityState === 'visible') jalankanSinkron(true);
}, 60000);
window.addEventListener('online', sinkronSaatOnline);
window.addEventListener('offline', perbaruiStatusSinkron);

mulai();
