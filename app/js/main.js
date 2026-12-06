// FinHome PWA: alur layar dan status aplikasi.
import { VERSI_APP, KUNCI_MENIT, TAMPIL_DETIK, MODE_TIRUAN } from './config.js';
import { rupiah, ringkas, bacaNominal, hariIni, tanggalPendek } from './format.js';
import { NAMA_ENTITAS, isRekening, kategoriUntuk, buatJurnal, saldoTerakhir, ringkasan } from './jurnal.js';
import { kv, antrean, terkirim, hapusSemua } from './db.js';
import { pinValid, kunciToken, bukaToken } from './kunci.js';
import { panggil, GalatJaringan } from './api.js';
import { masukkanAntrean, sinkron } from './sync.js';

const $ = (s, el = document) => el.querySelector(s);
const layar = $('#layar');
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
  if ('serviceWorker' in navigator && !MODE_TIRUAN) navigator.serviceWorker.register('sw.js').catch(() => {});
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

async function layarKeluarga(pesan = '') {
  setJudul('Keluarga');
  const ent = '10';
  const c = S.catat;
  const { coa, saldo } = await hitung();
  const rek = (S.data?.rekening || []).filter((r) => String(r.akun).startsWith(ent + '-'));
  const kat = kategoriUntuk(coa, ent, c.jenis === 'masuk' ? 'masuk' : 'keluar');
  const grup = {};
  for (const a of kat) (grup[a.kelompok] ||= []).push(a);
  const opsiRek = (pilih) => rek.map((r) => `<option value="${esc(r.akun)}" ${r.akun === pilih ? 'selected' : ''}>${esc(r.label)} · ${ringkas(saldo[r.akun] || 0)}</option>`).join('');
  const mulaiBuku = S.data?.setting?.mulai_buku || '2026-12-01';
  const bolehTulis = (S.data?.user?.peran !== 'Lihat') && (S.data?.user?.entitas || []).includes(ent);

  layar.innerHTML = `
    <div class="segmen" id="jenis">
      ${['keluar', 'masuk', 'pindah'].map((j) => `<button type="button" data-j="${j}" class="${c.jenis === j ? 'aktif' : ''}">${{ keluar: 'Keluar', masuk: 'Masuk', pindah: 'Pindah' }[j]}</button>`).join('')}
    </div>
    ${pesan ? `<div class="galat">${pesan}</div>` : ''}
    ${!bolehTulis ? '<div class="info">Akun Anda hanya bisa melihat Keluarga.</div>' : ''}
    <form id="f-catat" class="kartu" autocomplete="off">
      <label for="c-nominal">Nominal (Rp)</label>
      <input id="c-nominal" class="nominal" inputmode="numeric" required value="${c.nominal ? c.nominal.toLocaleString('id-ID') : ''}" placeholder="0">
      <div class="dua">
        <div><label for="c-tanggal">Tanggal</label><input id="c-tanggal" type="date" required value="${esc(c.tanggal || [hariIni(), mulaiBuku].sort()[1])}" min="${esc(mulaiBuku)}"></div>
        <div><label for="c-rek">${c.jenis === 'masuk' ? 'Masuk ke' : 'Dari'} rekening</label><select id="c-rek" required>${opsiRek(c.rekening)}</select></div>
      </div>
      ${c.jenis === 'pindah' ? `
        <label for="c-tujuan">Ke rekening</label><select id="c-tujuan" required><option value="">Pilih…</option>${opsiRek(c.rekening_tujuan)}</select>` : `
        <label for="c-kat">Kategori</label>
        <select id="c-kat" required><option value="">Pilih…</option>
          ${Object.entries(grup).map(([g, xs]) => `<optgroup label="${esc(g)}">${xs.map((a) => `<option value="${esc(a.kode)}" ${a.kode === c.kategori ? 'selected' : ''}>${esc(a.nama)} · ${esc(a.kode)}</option>`).join('')}</optgroup>`).join('')}
        </select>`}
      <label for="c-ket">Keterangan</label>
      <input id="c-ket" maxlength="120" value="${esc(c.keterangan || '')}" placeholder="mis. Belanja dapur">
      <div class="dua">
        <div><label for="c-tagj">Tanda (opsional)</label>
          <select id="c-tagj"><option value="">Tidak ada</option>
            ${[['rumah', 'Rumah'], ['trip', 'Trip dinas'], ['kontak', 'Kontak']].map(([v, t]) => `<option value="${v}" ${c.tag_jenis === v ? 'selected' : ''}>${t}</option>`).join('')}
          </select></div>
        <div><label for="c-tagn">Isi tanda</label><input id="c-tagn" maxlength="40" value="${esc(c.tag_nilai || '')}" placeholder="mis. Rumah 2 / SBY-0107"></div>
      </div>
      <div style="margin-top:14px"><button class="tombol" type="submit" ${bolehTulis ? '' : 'disabled'}>Simpan</button></div>
    </form>
    <h3>Transaksi terakhir</h3>
    <div class="kartu daftar-tx" id="riwayat"><p class="redup kecil">Memuat…</p></div>`;

  const simpanForm = () => {
    c.nominal = bacaNominal($('#c-nominal').value);
    c.tanggal = $('#c-tanggal').value;
    c.rekening = $('#c-rek').value;
    if (c.jenis === 'pindah') c.rekening_tujuan = $('#c-tujuan').value; else c.kategori = $('#c-kat').value;
    c.keterangan = $('#c-ket').value;
    c.tag_jenis = $('#c-tagj').value; c.tag_nilai = $('#c-tagn').value.trim();
  };
  $('#jenis').onclick = (e) => {
    const j = e.target.closest('button')?.dataset.j;
    if (!j) return;
    simpanForm(); c.jenis = j; c.kategori = ''; layarKeluarga();
  };
  $('#c-nominal').oninput = (e) => {
    const n = bacaNominal(e.target.value);
    e.target.value = n ? n.toLocaleString('id-ID') : '';
  };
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
    const n = j.baris.reduce((s, b) => s + b.debit, 0);
    const lawan = j.jenis === 'masuk' ? j.baris[1].akun : j.baris[0].akun;
    const lenc = x.status === 'antre' ? '<span class="lencana antre">antre</span>'
      : x.status === 'ditolak' ? '<span class="lencana ditolak">ditolak</span>'
        : x.status === 'draf' ? '<span class="lencana antre">draf</span>' : '<span class="lencana ok">terkirim</span>';
    return `<div class="tx">
      <div><div class="ket">${esc(j.keterangan || nama[lawan] || lawan)}${lenc}</div>
        <div class="sub">${tanggalPendek(j.tanggal)} · ${esc(nama[lawan] || lawan)}${x.id ? ' · ' + esc(x.id) : ''}</div>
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
