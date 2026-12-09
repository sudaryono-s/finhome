// Pemilih daftar layar penuh (cari, filter, deskripsi) untuk <select data-cari>, dan tombol
// cepat 00 / 000 di bawah isian nominal. Dipasang otomatis lewat MutationObserver.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Bagian murni: saring opsi dengan kata kunci (semua kata harus ada) dan grup. */
export function saringOpsi(opsi, cari, grup) {
  const kata = String(cari || '').toLowerCase().split(/\s+/).filter(Boolean);
  return opsi.filter((o) => {
    if (grup && o.grup !== grup) return false;
    const teks = [o.nama, o.kode, o.ket, o.grup, o.info].join(' ').toLowerCase();
    return kata.every((k) => teks.includes(k));
  });
}

function bacaOpsi(sel) {
  return [...sel.options].filter((o) => o.value).map((o) => ({
    nilai: o.value,
    nama: o.dataset.nama || o.textContent.split(' · ')[0],
    kode: o.dataset.kode || '',
    ket: o.dataset.ket || '',
    info: o.dataset.info ?? (o.dataset.kode ? '' : o.textContent.split(' · ').slice(1).join(' · ')),
    grup: o.dataset.sub || o.parentElement?.label || '',
  }));
}

function teksTombol(sel) {
  const o = sel.selectedOptions[0];
  if (!o || !o.value) return '<span class="redup">Pilih…</span>';
  const nama = o.dataset.nama || o.textContent.split(' · ')[0];
  const info = o.dataset.info ?? (o.dataset.kode && o.dataset.nama ? o.dataset.kode : o.textContent.split(' · ').slice(1).join(' · '));
  return `<span>${esc(nama)}</span>${info ? `<span class="redup kecil"> · ${esc(info)}</span>` : ''}`;
}

function perkaya(sel) {
  if (sel.dataset.diperkaya) return;
  sel.dataset.diperkaya = '1';
  sel.classList.add('tersembunyi');
  sel.tabIndex = -1;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pilih-tombol';
  btn.innerHTML = teksTombol(sel);
  sel.after(btn);
  const label = document.querySelector(`label[for="${sel.id}"]`);
  if (label) label.htmlFor = '';
  btn.onclick = () => bukaPemilih(sel, label?.textContent || 'Pilih', btn);
  sel.addEventListener('change', () => { btn.innerHTML = teksTombol(sel); });
}

function bukaPemilih(sel, judul, btn) {
  const opsi = bacaOpsi(sel);
  const grupList = [...new Set(opsi.map((o) => o.grup).filter(Boolean))];
  let grup = '';
  let cari = '';
  const el = document.createElement('div');
  el.className = 'pemilih';
  el.innerHTML = `
    <div class="pemilih-kepala">
      <b>${esc(judul)}</b>
      <button type="button" class="tautan" data-tutup>Tutup</button>
    </div>
    <input type="search" class="cari" placeholder="Cari nama, kode, atau keterangan…" autocomplete="off">
    ${grupList.length > 1 ? `<div class="chip-baris pemilih-grup">${['', ...grupList].map((g) => `<button type="button" class="chip ${g === '' ? 'aktif' : ''}" data-g="${esc(g)}">${esc(g || 'Semua')}</button>`).join('')}</div>` : ''}
    <div class="pemilih-daftar"></div>`;
  document.body.appendChild(el);
  document.body.classList.add('terkunci');
  const daftar = el.querySelector('.pemilih-daftar');
  const gambar = () => {
    const xs = saringOpsi(opsi, cari, grup);
    let grupKini = null;
    daftar.innerHTML = xs.map((o) => {
      const kepala = !grup && o.grup && o.grup !== grupKini ? `<div class="pemilih-sub">${esc(grupKini = o.grup)}</div>` : '';
      return `${kepala}<button type="button" class="pemilih-item ${o.nilai === sel.value ? 'aktif' : ''}" data-v="${esc(o.nilai)}">
        <span class="nama">${esc(o.nama)}${o.info ? `<span class="tambah">${esc(o.info)}</span>` : ''}</span>
        ${o.kode ? `<span class="kode">${esc(o.kode)}</span>` : ''}
        ${o.ket ? `<span class="ket">${esc(o.ket)}</span>` : ''}
      </button>`;
    }).join('') || '<p class="redup kecil" style="padding:12px">Tidak ada yang cocok.</p>';
  };
  const tutup = () => { el.remove(); document.body.classList.remove('terkunci'); btn.focus(); };
  gambar();
  const inp = el.querySelector('.cari');
  inp.oninput = () => { cari = inp.value; gambar(); };
  if (opsi.length > 15) setTimeout(() => inp.focus(), 50);
  el.onclick = (e) => {
    if (e.target.closest('[data-tutup]')) return tutup();
    const g = e.target.closest('[data-g]');
    if (g) {
      grup = g.dataset.g;
      el.querySelectorAll('[data-g]').forEach((b) => b.classList.toggle('aktif', b === g));
      return gambar();
    }
    const it = e.target.closest('[data-v]');
    if (it) {
      sel.value = it.dataset.v;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      tutup();
    }
  };
  el.onkeydown = (e) => { if (e.key === 'Escape') tutup(); };
}

/** Tombol 00 / 000 di bawah isian nominal (inputmode numeric). */
function pasangNol(inp) {
  if (inp.dataset.nol) return;
  inp.dataset.nol = '1';
  const baris = document.createElement('div');
  baris.className = 'tombol-nol';
  baris.innerHTML = '<button type="button" data-x="100">00</button><button type="button" data-x="1000">000</button><button type="button" data-x="0">Hapus</button>';
  inp.after(baris);
  // pointerdown + preventDefault: isian tetap fokus sehingga keyboard tidak tertutup.
  baris.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-x]');
    if (!b) return;
    e.preventDefault();
    const n = Number(String(inp.value).replace(/\D/g, '')) || 0;
    const x = Number(b.dataset.x);
    const baru = x ? n * x : 0;
    if (baru > 999999999999) return;
    inp.value = baru ? baru.toLocaleString('id-ID') : '';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  baris.addEventListener('click', (e) => e.preventDefault());
}

export function pasangPemilih(akar) {
  const jalan = () => {
    akar.querySelectorAll('select[data-cari]').forEach(perkaya);
    akar.querySelectorAll('input[inputmode="numeric"]:not([type="password"]):not(#r-kode)').forEach(pasangNol);
  };
  new MutationObserver(jalan).observe(akar, { childList: true, subtree: true });
  jalan();
}
