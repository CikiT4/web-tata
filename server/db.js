require('./env');
const { Pool, types } = require('pg');
// NUMERIC -> number (jumlah rupiah/rating kecil, aman untuk Number)
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));
const pool = new Pool(); // membaca PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD
module.exports = pool;
