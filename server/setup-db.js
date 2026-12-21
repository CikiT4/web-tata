// Menjalankan db/klub_olahraga.sql ke database yang diset di .env
// PERHATIAN: script SQL menghapus schema public pada database tujuan.
const fs = require('fs');
const path = require('path');
const pool = require('./db');

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'klub_olahraga.sql'), 'utf8');
  try {
    await pool.query(sql);
    const r = await pool.query("SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'");
    console.log('Database siap. Jumlah tabel:', r.rows[0].n);
  } catch (e) {
    console.error('Gagal menjalankan SQL:', e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
