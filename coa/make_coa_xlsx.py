"""Buat FinHome_COA_v3.xlsx (COA + Entitas + Petunjuk) dan _import_coa.xlsx (COA saja).
Jalankan: python make_coa_xlsx.py"""
import os, sys
from datetime import date
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from coa_data import ENTS, rows
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table, TableStyleInfo

HDR = ['Kode', 'Nama Akun', 'Entitas', 'Kelompok', 'Sub-kelompok', 'Saldo Normal',
       'Status', 'Keterangan', 'Eliminasi Konsolidasi', 'Catatan Revisi']
GREEN = PatternFill('solid', fgColor='E8F0EB')

def coa_sheet(ws, R):
    ws.title = 'COA'
    ws.append(HDR)
    for r in R:
        ws.append(r)
    n = len(R) + 1
    for c in ws[1]:
        c.font = Font(bold=True); c.fill = GREEN
    t = Table(displayName='COA', ref=f'A1:J{n}')
    t.tableStyleInfo = TableStyleInfo(name='TableStyleLight1', showRowStripes=False)
    ws.add_table(t)
    ws.freeze_panes = 'C2'
    for k, w in dict(A=11, B=32, C=12, D=30, E=30, F=13, G=13, H=46, I=34, J=40).items():
        ws.column_dimensions[k].width = w
    for row in ws.iter_rows(min_row=2, min_col=8, max_col=10):
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical='top')
    for spec, col in [('"Keluarga,Pertanian,Laundry"', 'C'), ('"Debit,Kredit"', 'F'),
                      ('"Aktif,Usulan baru,Ubah,Hapus"', 'G')]:
        dv = DataValidation(type='list', formula1=spec, allow_blank=True)
        dv.add(f'{col}2:{col}{n}'); ws.add_data_validation(dv)

def alat_sheet(wb):
    a = wb.create_sheet('Daftar Alat')
    a.append(['Kode Alat', 'Nama Alat', 'Akun COA', 'Tgl Beli', 'Harga Perolehan', 'Umur (tahun)',
              'Nilai Sisa', 'Penyusutan / Bulan', 'Bulan Terpakai', 'Akum. Penyusutan', 'Nilai Buku',
              'Kondisi', 'Lokasi', 'Catatan'])
    ex = [['ALT-01', 'Traktor tangan (contoh)', '20-1521', date(2025, 6, 1), 25000000, 8, 3000000],
          ['ALT-02', 'Pompa air 3 inci (contoh)', '20-1522', date(2026, 3, 1), 4500000, 5, 500000]]
    for i, r in enumerate(ex, start=2):
        a.append(r + [f'=(E{i}-G{i})/(F{i}*12)',
                      f'=MIN(DATEDIF(D{i},TODAY(),"m"),F{i}*12)',
                      f'=H{i}*I{i}', f'=E{i}-J{i}', 'Baik', 'Gudang', 'Contoh, ganti/hapus'])
        a.cell(i, 4).number_format = 'yyyy-mm-dd'
    for col in 'EGHJK':
        for i in range(2, 4):
            a[f'{col}{i}'].number_format = '#,##0'
    for c in a[1]:
        c.font = Font(bold=True); c.fill = GREEN
    t = Table(displayName='DaftarAlat', ref='A1:N3')
    t.tableStyleInfo = TableStyleInfo(name='TableStyleLight1', showRowStripes=False)
    a.add_table(t)
    a.freeze_panes = 'C2'
    dv = DataValidation(type='list', formula1='"Baik,Perlu servis,Rusak,Dijual,Hilang"', allow_blank=True)
    dv.add('L2:L50'); a.add_data_validation(dv)
    for k, w in dict(A=10, B=28, C=10, D=12, E=15, F=12, G=13, H=16, I=14, J=16, K=14, L=13, M=12, N=24).items():
        a.column_dimensions[k].width = w

def build(path, full=True):
    R = rows()
    wb = Workbook()
    coa_sheet(wb.active, R)
    alat_sheet(wb)
    if full:
        e = wb.create_sheet('Entitas')
        e.append(['Kode', 'Entitas', 'Jenis', 'Jumlah Akun', 'Mulai Buku'])
        for ent, name, _ in ENTS:
            cnt = sum(1 for r in R if r[0].startswith(ent + '-'))
            e.append([ent, name, 'Rumah tangga' if ent == '10' else 'Bisnis', cnt, date(2027, 1, 1)])
            e.cell(e.max_row, 5).number_format = 'yyyy-mm-dd'
        e.append(['40', '(bisnis baru berikutnya)', 'Bisnis', 0, None])
        for c in e[1]:
            c.font = Font(bold=True); c.fill = GREEN
        p = wb.create_sheet('Petunjuk')
        for line in [
            'Petunjuk mengisi COA',
            None,
            'Format kode: [entitas]-[4 digit], mis. 20-5120. Digit pertama = kelompok: 1 Aset, 2 Kewajiban, 3 Ekuitas, 4 Pendapatan, 5 Biaya, 6 Beban/Biaya Kerja, 7 Lain-lain.',
            'Akun baru: tambah baris, Status "Usulan baru". Pakai kode kosong di sub-kelompok yang sama (mis. 1153 setelah 1152).',
            'Ubah: tulis langsung, Status "Ubah". Hapus: Status "Hapus" + alasan di Catatan Revisi (baris jangan dihapus).',
            'Rumah 1–5: ganti nama dengan nama/alamat rumah sebenarnya; listrik, PDAM dan PBB ikut nomor rumah yang sama.',
            'Isi ulang Tapcash/OVO/GoPay = Pindah Rekening (bukan pengeluaran). Pemakaian tol = 10-5630 atau 10-6312 (Malang–SBY).',
            'Akun berkolom Eliminasi berpasangan antar entitas: ubah keduanya bersamaan.',
        ]:
            p.append([line])
        p['A1'].font = Font(bold=True, size=13)
        p.column_dimensions['A'].width = 120
    wb.save(path)
    return R

if __name__ == '__main__':
    R = build(os.path.join(HERE, 'FinHome_COA_v3.xlsx'))
    build(os.path.join(HERE, '_import_coa.xlsx'), full=False)
    cnt = {e: sum(1 for r in R if r[0].startswith(e + '-')) for e, _, _ in ENTS}
    print(len(R), 'akun', cnt, '· usulan baru:', sum(1 for r in R if r[6] == 'Usulan baru'))
    codes = [r[0] for r in R]
    assert len(codes) == len(set(codes)), 'kode ganda'
    assert all(r[5] for r in R), 'saldo normal kosong'
