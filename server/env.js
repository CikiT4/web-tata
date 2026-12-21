// Pembaca .env sederhana (tanpa dependensi tambahan)
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', '.env');
if (fs.existsSync(file)) {
  fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  });
}
module.exports = {
  PORT: Number(process.env.PORT || 3000),
  DEMO_PASSWORD: process.env.DEMO_PASSWORD || 'garuda2026'
};
