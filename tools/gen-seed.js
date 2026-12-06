// Ubah db/seed/coa.json menjadi server/src/CoaSeed.js agar ikut terkirim ke Apps Script.
// Jalankan: npm run seed  (validate_coa.py dijalankan lebih dulu)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const src = path.join(root, 'db', 'seed', 'coa.json');
const out = path.join(root, 'server', 'src', 'CoaSeed.js');

const raw = fs.readFileSync(src, 'utf8');
const seed = JSON.parse(raw);
const hash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12);
const info = {
  generated: `coa.json sha256:${hash}`,
  accounts: seed.accounts.length,
};
const body =
  '// File ini dibuat otomatis oleh tools/gen-seed.js dari db/seed/coa.json. Jangan diedit langsung.\n' +
  `var COA_SEED_INFO = ${JSON.stringify(info)};\n` +
  `var COA_SEED = ${JSON.stringify(seed)};\n`;
fs.writeFileSync(out, body, 'utf8');
console.log(`CoaSeed.js: ${info.accounts} akun (${info.generated})`);
