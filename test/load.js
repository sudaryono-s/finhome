// Memuat file server/src/*.js ke satu konteks, meniru lingkup global Apps Script.
// Hanya fungsi murni yang diuji; layanan Google (SpreadsheetApp, dll.) tidak tersedia di sini.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadServer() {
  const dir = path.join(__dirname, '..', 'server', 'src');
  const ctx = vm.createContext({ console });
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
    vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

module.exports = { loadServer };
