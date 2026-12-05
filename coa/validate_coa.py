"""Validasi COA FinHome dan ekspor seed netral ke db/seed/.
Jalankan: python coa/validate_coa.py"""
import csv, json, os, re, sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from coa_data import ENTS, ELIM, rows

SEED = os.path.join(HERE, '..', 'db', 'seed')
FIELDS = ['code', 'name', 'entity', 'group', 'subgroup', 'normal_balance',
          'status', 'description', 'elimination']


def validate(R):
    errs = []
    codes = [r[0] for r in R]
    for code, n in Counter(codes).items():
        if n > 1:
            errs.append(f'Kode ganda: {code} ({n}x)')
    ent_codes = {e for e, _, _ in ENTS}
    for r in R:
        code, name, _, kel, _, normal = r[:6]
        if not re.fullmatch(r'\d{2}-\d{4}', code):
            errs.append(f'Format kode salah: {code}')
        elif code[:2] not in ent_codes:
            errs.append(f'Entitas tak dikenal: {code}')
        elif not kel.startswith(code[3]):
            errs.append(f'Digit kelompok tak cocok: {code} vs "{kel}"')
        if not normal:
            errs.append(f'Saldo normal kosong: {code} {name}')
        if not name.strip():
            errs.append(f'Nama kosong: {code}')
    known = set(codes)
    for code, note in ELIM.items():
        if code not in known:
            errs.append(f'Akun eliminasi tidak ada di COA: {code}')
        for other in re.findall(r'\d{2}-\d{4}', note):
            if other not in known:
                errs.append(f'Pasangan eliminasi tidak ada: {code} -> {other}')
            elif other not in ELIM:
                errs.append(f'Eliminasi satu arah: {code} -> {other}')
    return errs


def export(R):
    os.makedirs(SEED, exist_ok=True)
    recs = [dict(zip(FIELDS, r[:9])) for r in R]
    ents = [{'code': e, 'name': n} for e, n, _ in ENTS]
    with open(os.path.join(SEED, 'coa.json'), 'w', encoding='utf-8') as f:
        json.dump({'entities': ents, 'accounts': recs}, f, ensure_ascii=False, indent=1)
    with open(os.path.join(SEED, 'coa.csv'), 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, FIELDS)
        w.writeheader(); w.writerows(recs)


if __name__ == '__main__':
    R = rows()
    errs = validate(R)
    per_ent = Counter(r[2] for r in R)
    print(f'{len(R)} akun: ' + ', '.join(f'{k} {v}' for k, v in per_ent.items()))
    print(f"Status: {dict(Counter(r[6] for r in R))}")
    if errs:
        print(f'{len(errs)} masalah:'); [print(' -', e) for e in errs]
        sys.exit(1)
    export(R)
    print('OK — seed ditulis ke db/seed/coa.json & coa.csv')
