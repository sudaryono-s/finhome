// Menyusun jurnal dari form sederhana (Masuk / Keluar / Pindah) dan menghitung saldo. Murni, diuji dengan Node.

export const NAMA_ENTITAS = { '10': 'Keluarga', '20': 'Pertanian', '30': 'Laundry' };

const kelompok = (kode) => String(kode).slice(3, 4);

export function isRekening(akun) {
  return akun.sub === 'Kas & bank' && !/-1190$/.test(akun.kode);
}

/**
 * Pilihan kategori untuk form, urut sesuai jenis:
 * masuk → pendapatan (4) dulu, lalu kewajiban (2), aset non-kas (1), ekuitas (3);
 * keluar → biaya (5, 6, 7) dulu, lalu aset non-kas (1), kewajiban (2).
 */
export function kategoriUntuk(coa, entitas, jenis) {
  const urut = jenis === 'masuk' ? ['4', '7', '2', '1', '3'] : ['5', '6', '7', '1', '2'];
  return coa
    .filter((a) => a.kode.startsWith(entitas + '-') && a.status !== 'Hapus' && a.sub !== 'Kas & bank')
    .filter((a) => urut.includes(kelompok(a.kode)))
    .sort((a, b) => urut.indexOf(kelompok(a.kode)) - urut.indexOf(kelompok(b.kode)) || a.kode.localeCompare(b.kode));
}

/**
 * f = { jenis: 'masuk'|'keluar'|'pindah', entitas, tanggal, kategori, rekening, rekening_tujuan,
 *       nominal, keterangan, tag_jenis, tag_nilai, client_id }
 * Mengembalikan { jurnal } atau { galat: [...] }.
 */
export function buatJurnal(f) {
  const g = [];
  const n = Number(f.nominal);
  if (!Number.isInteger(n) || n <= 0) g.push('Nominal harus lebih dari 0');
  if (!f.rekening) g.push('Pilih rekening');
  if (f.jenis === 'pindah') {
    if (!f.rekening_tujuan) g.push('Pilih rekening tujuan');
    else if (f.rekening_tujuan === f.rekening) g.push('Rekening asal dan tujuan sama');
  } else if (!f.kategori) g.push('Pilih kategori');
  if (!['masuk', 'keluar', 'pindah'].includes(f.jenis)) g.push('Jenis tidak dikenal');
  if (g.length) return { galat: g };

  const tag = { tag_jenis: f.tag_jenis || '', tag_nilai: f.tag_nilai || '' };
  const D = (akun) => ({ akun, debit: n, kredit: 0, ...tag });
  const K = (akun) => ({ akun, debit: 0, kredit: n, ...tag });
  const baris =
    f.jenis === 'masuk' ? [D(f.rekening), K(f.kategori)]
      : f.jenis === 'keluar' ? [D(f.kategori), K(f.rekening)]
        : [D(f.rekening_tujuan), K(f.rekening)];
  return {
    jurnal: {
      client_id: f.client_id,
      tanggal: f.tanggal,
      entitas: f.entitas,
      jenis: f.jenis,
      keterangan: (f.keterangan || '').trim(),
      baris,
    },
  };
}

/**
 * Saldo terakhir per akun dari baris tab Saldo [periode, akun, debit, kredit, saldo_akhir],
 * ditambah jurnal yang masih di antrean HP (belum terkirim) agar angka di layar langsung berubah.
 */
export function saldoTerakhir(saldoRows, normal, antrean = []) {
  const out = {};
  const per = {};
  for (const r of saldoRows) {
    const [p, akun, , , akhir] = r;
    if (!per[akun] || p > per[akun]) { per[akun] = p; out[akun] = Number(akhir) || 0; }
  }
  for (const j of antrean) {
    for (const b of j.baris || []) {
      const tanda = normal[b.akun] === 'Kredit' ? -1 : 1;
      out[b.akun] = (out[b.akun] || 0) + (Number(b.debit || 0) - Number(b.kredit || 0)) * tanda;
    }
  }
  return out;
}

/** Total kas & bank per entitas dan kekayaan bersih (aset − kewajiban) per entitas. */
export function ringkasan(coa, saldo) {
  const hasil = {};
  for (const a of coa) {
    const ent = a.kode.slice(0, 2);
    const h = (hasil[ent] ||= { kas: 0, aset: 0, kewajiban: 0 });
    const s = saldo[a.kode] || 0;
    if (isRekening(a) || /-1190$/.test(a.kode)) h.kas += s;
    const g = kelompok(a.kode);
    if (g === '1') h.aset += a.normal === 'Kredit' ? -s : s;
    if (g === '2') h.kewajiban += s;
  }
  for (const h of Object.values(hasil)) h.bersih = h.aset - h.kewajiban;
  return hasil;
}

/**
 * Laba rugi satu entitas: bulan terpilih dan sejak 1 Januari tahun itu (YTD).
 * saldoRows: [periode, akun, debit, kredit, saldo_akhir]; debit/kredit = gerak bulan itu.
 * Pendapatan = akun nominal bersaldo normal Kredit; biaya = akun nominal bersaldo normal Debit.
 */
export function labaRugi(coa, saldoRows, entitas, bulan) {
  const info = Object.fromEntries(coa.map((a) => [a.kode, a]));
  const tahun = bulan.slice(0, 4);
  const per = {};
  for (const [p, akun, d, k] of saldoRows) {
    if (!String(akun).startsWith(entitas + '-') || kelompok(akun) < '4') continue;
    if (String(p).slice(0, 4) !== tahun || p > bulan) continue;
    const a = info[akun] || { kode: akun, nama: akun, normal: 'Debit' };
    const n = (Number(d) - Number(k)) * (a.normal === 'Kredit' ? -1 : 1);
    const x = (per[akun] ||= { kode: akun, nama: a.nama, pendapatan: a.normal === 'Kredit', bulan: 0, ytd: 0 });
    x.ytd += n;
    if (p === bulan) x.bulan += n;
  }
  const xs = Object.values(per).filter((x) => x.bulan || x.ytd).sort((a, b) => a.kode.localeCompare(b.kode));
  const jumlah = (arr, f) => arr.reduce((s, x) => s + x[f], 0);
  const pendapatan = xs.filter((x) => x.pendapatan), biaya = xs.filter((x) => !x.pendapatan);
  return {
    pendapatan, biaya,
    bulan: { pendapatan: jumlah(pendapatan, 'bulan'), biaya: jumlah(biaya, 'bulan'), laba: jumlah(pendapatan, 'bulan') - jumlah(biaya, 'bulan') },
    ytd: { pendapatan: jumlah(pendapatan, 'ytd'), biaya: jumlah(biaya, 'ytd'), laba: jumlah(pendapatan, 'ytd') - jumlah(biaya, 'ytd') },
  };
}

/** Kategori yang paling sering dipakai untuk jenis ini (dari riwayat di HP), maksimal n. */
export function favoritKategori(jurnals, jenis, n = 6) {
  const hitung = {};
  for (const j of jurnals) {
    if (!j || j.jenis !== jenis || !j.baris?.length) continue;
    const akun = jenis === 'masuk' ? j.baris[1]?.akun : j.baris[0]?.akun;
    if (akun) hitung[akun] = (hitung[akun] || 0) + 1;
  }
  return Object.entries(hitung).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k);
}
