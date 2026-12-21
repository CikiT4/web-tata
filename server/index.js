const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { PORT, DEMO_PASSWORD } = require('./env');
const pool = require('./db');
const { loadMe, snapshot, PENDING_PREFIX } = require('./data');

const app = express();
app.use(express.json({ limit: '200kb' }));

/* ---------------- sesi (cookie, disimpan di memori server) ---------------- */
const sessions = new Map(); // token -> userId
function cookieOf(req, name) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function passwordOk(hash, input) {
  // Hash di file SQL hanyalah dummy -> semua akun memakai DEMO_PASSWORD.
  // Jika kelak diganti hash "scrypt$salt$hex", verifikasi scrypt dipakai.
  if (String(hash).startsWith('scrypt$')) {
    const [, salt, hex] = String(hash).split('$');
    const d = crypto.scryptSync(input, salt, 32).toString('hex');
    return safeEqual(d, hex);
  }
  return safeEqual(input, DEMO_PASSWORD);
}

const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  const known = e && e.status;
  res.status(known || 500).json({ error: known ? e.message : 'Terjadi kesalahan pada server.' });
});
const fail = (status, message) => { const e = new Error(message); e.status = status; throw e; };

async function auth(req, res, next) {
  try {
    const uid = sessions.get(cookieOf(req, 'gv_sid'));
    const me = uid ? await loadMe(uid) : null;
    if (!me) return res.status(401).json({ error: 'Belum masuk.' });
    req.me = me;
    next();
  } catch (e) { console.error(e); res.status(500).json({ error: 'Terjadi kesalahan pada server.' }); }
}
const only = (...roles) => (req, res, next) => (roles.includes(req.me.role) ? next() : res.status(403).json({ error: 'Tidak punya akses.' }));

async function log(userId, action, table, recordId, detail) {
  try {
    await pool.query('INSERT INTO activity_logs (user_id, action, table_name, record_id, detail) VALUES ($1,$2,$3,$4,$5)', [userId, action, table, recordId, String(detail).slice(0, 255)]);
  } catch (e) { console.error('log gagal:', e.message); }
}
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };
const text = (v, max) => String(v === undefined || v === null ? '' : v).trim().slice(0, max);

/* ---------------- auth ---------------- */
app.post('/api/login', wrap(async (req, res) => {
  const email = text(req.body.email, 100).toLowerCase();
  const password = String(req.body.password || '');
  const r = await pool.query('SELECT user_id, password_hash FROM users WHERE lower(email) = $1 AND is_active', [email]);
  const u = r.rows[0];
  if (!u || !passwordOk(u.password_hash, password)) fail(401, 'Email atau kata sandi tidak sesuai.');
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, u.user_id);
  res.setHeader('Set-Cookie', 'gv_sid=' + token + '; Path=/; HttpOnly; SameSite=Lax');
  await log(u.user_id, 'LOGIN', 'users', u.user_id, 'Login dari web');
  res.json({ me: await loadMe(u.user_id) });
}));

app.post('/api/logout', (req, res) => {
  sessions.delete(cookieOf(req, 'gv_sid'));
  res.setHeader('Set-Cookie', 'gv_sid=; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/demo-accounts', wrap(async (req, res) => {
  const r = await pool.query(
    `SELECT DISTINCT ON (r.role_name) r.role_name, u.email, u.full_name
       FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.is_active ORDER BY r.role_name, u.user_id`);
  const map = { admin: 'admin', pelatih: 'pelatih', member: 'atlet' };
  const club = await pool.query('SELECT club_name FROM clubs ORDER BY club_id LIMIT 1');
  res.json({
    clubName: club.rows[0] ? club.rows[0].club_name : '',
    accounts: r.rows.map((x) => ({ role: map[x.role_name], email: x.email, name: x.full_name })),
    password: DEMO_PASSWORD
  });
}));

app.get('/api/me', auth, (req, res) => res.json({ me: req.me }));
app.get('/api/data', auth, wrap(async (req, res) => res.json(await snapshot(req.me))));

/* ---------------- iuran & pembayaran ---------------- */
// Atlet mengunggah bukti -> payments (catatan diawali MENUNGGU) ; admin memverifikasi.
app.post('/api/bills/:id/payments', auth, only('atlet'), wrap(async (req, res) => {
  const billId = int(req.params.id);
  const b = await pool.query('SELECT b.bill_id, b.amount, b.member_id FROM dues_bills b WHERE b.bill_id = $1', [billId]);
  const bill = b.rows[0];
  if (!bill || bill.member_id !== req.me.memberId) fail(404, 'Tagihan tidak ditemukan.');
  const paid = await pool.query("SELECT COALESCE(SUM(amount_paid),0) AS s FROM payments WHERE bill_id = $1 AND upper(COALESCE(notes,'')) NOT LIKE $2", [billId, PENDING_PREFIX + '%']);
  const remaining = bill.amount - paid.rows[0].s;
  if (remaining <= 0) fail(400, 'Tagihan sudah lunas.');
  const pend = await pool.query("SELECT 1 FROM payments WHERE bill_id = $1 AND upper(COALESCE(notes,'')) LIKE $2", [billId, PENDING_PREFIX + '%']);
  if (pend.rowCount) fail(400, 'Bukti sebelumnya masih menunggu verifikasi admin.');
  const method = ['tunai', 'transfer', 'qris'].includes(req.body.method) ? req.body.method : 'transfer';
  const proof = text(req.body.proof, 255) || null;
  const ins = await pool.query(
    `INSERT INTO payments (bill_id, amount_paid, payment_date, method, proof_url, notes)
     VALUES ($1,$2,CURRENT_DATE,$3,$4,$5) RETURNING payment_id`,
    [billId, remaining, method, proof, PENDING_PREFIX + ' verifikasi admin']);
  await log(req.me.userId, 'CREATE', 'payments', ins.rows[0].payment_id, 'Atlet mengunggah bukti pembayaran tagihan #' + billId);
  res.json({ ok: true, paymentId: ins.rows[0].payment_id });
}));

app.post('/api/payments/:id/verify', auth, only('admin'), wrap(async (req, res) => {
  const pid = int(req.params.id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query(
      `SELECT p.payment_id, p.bill_id, p.amount_paid, p.notes, b.amount AS bill_amount, u.full_name, dt.dues_name, b.period_label, dt.club_id
         FROM payments p JOIN dues_bills b ON b.bill_id = p.bill_id JOIN dues_types dt ON dt.dues_type_id = b.dues_type_id
         JOIN members m ON m.member_id = b.member_id JOIN users u ON u.user_id = m.user_id
        WHERE p.payment_id = $1 FOR UPDATE OF p`, [pid]);
    const p = r.rows[0];
    if (!p || p.club_id !== req.me.clubId) fail(404, 'Pembayaran tidak ditemukan.');
    if (!String(p.notes || '').toUpperCase().startsWith(PENDING_PREFIX)) fail(400, 'Pembayaran sudah diverifikasi.');
    await client.query("UPDATE payments SET notes = 'Terverifikasi admin', received_by = $2 WHERE payment_id = $1", [pid, req.me.userId]);
    const s = await client.query("SELECT COALESCE(SUM(amount_paid),0) AS s FROM payments WHERE bill_id = $1 AND upper(COALESCE(notes,'')) NOT LIKE $2", [p.bill_id, PENDING_PREFIX + '%']);
    const status = s.rows[0].s >= p.bill_amount ? 'lunas' : 'sebagian';
    await client.query('UPDATE dues_bills SET status = $2 WHERE bill_id = $1', [p.bill_id, status]);
    await client.query(
      `INSERT INTO cash_transactions (club_id, payment_id, created_by, trans_type, category, amount, trans_date, description)
       VALUES ($1,$2,$3,'masuk','Iuran',$4,CURRENT_DATE,$5)`,
      [req.me.clubId, pid, req.me.userId, p.amount_paid, p.dues_name + ' ' + p.period_label + ' - ' + p.full_name]);
    await client.query('COMMIT');
    await log(req.me.userId, 'UPDATE', 'payments', pid, 'Verifikasi pembayaran ' + p.full_name);
    res.json({ ok: true, status });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}));

app.post('/api/bills/:id/remind', auth, only('admin'), wrap(async (req, res) => {
  const billId = int(req.params.id);
  const r = await pool.query(
    `SELECT u.full_name FROM dues_bills b JOIN members m ON m.member_id = b.member_id JOIN users u ON u.user_id = m.user_id
       JOIN dues_types dt ON dt.dues_type_id = b.dues_type_id WHERE b.bill_id = $1 AND dt.club_id = $2`, [billId, req.me.clubId]);
  if (!r.rows[0]) fail(404, 'Tagihan tidak ditemukan.');
  await log(req.me.userId, 'UPDATE', 'dues_bills', billId, 'Pengingat iuran dikirim ke ' + r.rows[0].full_name);
  res.json({ ok: true, name: r.rows[0].full_name });
}));

/* ---------------- presensi & evaluasi ---------------- */
app.post('/api/attendance', auth, only('pelatih', 'admin'), wrap(async (req, res) => {
  const sessionId = int(req.body.sessionId);
  const records = Array.isArray(req.body.records) ? req.body.records : [];
  const s = await pool.query('SELECT ts.session_id, ts.team_id FROM training_sessions ts JOIN teams t ON t.team_id = ts.team_id WHERE ts.session_id = $1 AND t.club_id = $2', [sessionId, req.me.clubId]);
  if (!s.rows[0]) fail(404, 'Sesi tidak ditemukan.');
  if (req.me.role === 'pelatih' && s.rows[0].team_id !== req.me.teamId) fail(403, 'Bukan sesi tim Anda.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const r of records) {
      const memberId = int(r.memberId);
      const status = ['hadir', 'izin', 'sakit', 'alpa'].includes(r.status) ? r.status : null;
      if (!memberId || !status) continue;
      const m = await client.query('SELECT 1 FROM members WHERE member_id = $1 AND team_id = $2', [memberId, s.rows[0].team_id]);
      if (!m.rowCount) continue;
      await client.query(
        `INSERT INTO attendances (session_id, member_id, status, notes) VALUES ($1,$2,$3,$4)
         ON CONFLICT (session_id, member_id) DO UPDATE SET status = EXCLUDED.status, notes = EXCLUDED.notes, recorded_at = CURRENT_TIMESTAMP`,
        [sessionId, memberId, status, text(r.notes, 150) || null]);
    }
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
  await log(req.me.userId, 'CREATE', 'attendances', sessionId, 'Presensi sesi #' + sessionId + ' disimpan');
  res.json({ ok: true });
}));

app.post('/api/evaluations', auth, only('pelatih'), wrap(async (req, res) => {
  if (!req.me.coachId) fail(400, 'Akun ini belum punya profil pelatih.');
  const memberId = int(req.body.memberId);
  const m = await pool.query('SELECT 1 FROM members WHERE member_id = $1 AND team_id = $2', [memberId, req.me.teamId]);
  if (!m.rowCount) fail(404, 'Atlet tidak ditemukan di tim Anda.');
  const score = (v) => Math.max(0, Math.min(100, Math.round(Number(v) * 10)));
  const technique = score(req.body.teknik), stamina = score(req.body.fisik), discipline = score(req.body.disiplin);
  if ([technique, stamina, discipline].some((n) => Number.isNaN(n))) fail(400, 'Nilai tidak valid.');
  const ins = await pool.query(
    `INSERT INTO performance_evaluations (member_id, coach_id, eval_date, technique, stamina, teamwork, discipline, notes)
     VALUES ($1,$2,CURRENT_DATE,$3,$4,$5,$5,$6) RETURNING evaluation_id`,
    [memberId, req.me.coachId, technique, stamina, discipline, text(req.body.catatan, 1000) || null]);
  await log(req.me.userId, 'CREATE', 'performance_evaluations', ins.rows[0].evaluation_id, 'Evaluasi atlet #' + memberId);
  res.json({ ok: true });
}));

/* ---------------- jadwal ---------------- */
app.post('/api/sessions', auth, only('admin', 'pelatih'), wrap(async (req, res) => {
  const teamId = req.me.role === 'pelatih' ? req.me.teamId : int(req.body.teamId);
  const t = await pool.query('SELECT team_id, coach_id FROM teams WHERE team_id = $1 AND club_id = $2', [teamId, req.me.clubId]);
  if (!t.rows[0]) fail(400, 'Tim tidak valid.');
  const date = text(req.body.date, 10), start = text(req.body.start, 5), end = text(req.body.end, 5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || end <= start) fail(400, 'Tanggal atau jam tidak valid.');
  const venueId = int(req.body.venueId);
  if (venueId) {
    const v = await pool.query('SELECT 1 FROM venues WHERE venue_id = $1 AND club_id = $2', [venueId, req.me.clubId]);
    if (!v.rowCount) fail(400, 'Venue tidak valid.');
  }
  const ins = await pool.query(
    `INSERT INTO training_sessions (team_id, coach_id, venue_id, session_date, start_time, end_time, topic, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING session_id`,
    [teamId, t.rows[0].coach_id, venueId, date, start, end, text(req.body.topic, 150) || 'Latihan', text(req.body.notes, 500) || null]);
  await log(req.me.userId, 'CREATE', 'training_sessions', ins.rows[0].session_id, 'Jadwal latihan ditambahkan');
  res.json({ ok: true, sessionId: ins.rows[0].session_id });
}));

app.post('/api/matches', auth, only('admin'), wrap(async (req, res) => {
  const teamId = int(req.body.teamId);
  const t = await pool.query('SELECT 1 FROM teams WHERE team_id = $1 AND club_id = $2', [teamId, req.me.clubId]);
  if (!t.rowCount) fail(400, 'Tim tidak valid.');
  const date = text(req.body.date, 10), time = text(req.body.time, 5), opponent = text(req.body.opponent, 100);
  if (!opponent || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) fail(400, 'Lawan, tanggal, dan jam wajib diisi.');
  const type = ['persahabatan', 'liga', 'turnamen'].includes(req.body.type) ? req.body.type : 'persahabatan';
  const venueId = int(req.body.venueId);
  const ins = await pool.query(
    `INSERT INTO matches (team_id, venue_id, opponent_name, match_date, match_time, match_type, home_away)
     VALUES ($1,$2,$3,$4,$5,$6,'home') RETURNING match_id`, [teamId, venueId, opponent, date, time, type]);
  await log(req.me.userId, 'CREATE', 'matches', ins.rows[0].match_id, 'Pertandingan vs ' + opponent);
  res.json({ ok: true, matchId: ins.rows[0].match_id });
}));

/* ---------------- pengumuman, kas, master data ---------------- */
app.post('/api/announcements', auth, only('admin'), wrap(async (req, res) => {
  const title = text(req.body.title, 150), content = text(req.body.content, 2000);
  if (!title || !content) fail(400, 'Judul dan isi wajib diisi.');
  const ins = await pool.query('INSERT INTO announcements (club_id, created_by, title, content) VALUES ($1,$2,$3,$4) RETURNING announcement_id', [req.me.clubId, req.me.userId, title, content]);
  await log(req.me.userId, 'CREATE', 'announcements', ins.rows[0].announcement_id, title);
  res.json({ ok: true });
}));

app.post('/api/cash', auth, only('admin'), wrap(async (req, res) => {
  const type = req.body.type === 'keluar' ? 'keluar' : 'masuk';
  const amount = int(req.body.amount);
  const description = text(req.body.description, 255);
  if (!amount || amount <= 0 || !description) fail(400, 'Keterangan dan nominal wajib diisi.');
  const category = text(req.body.category, 50) || (type === 'masuk' ? 'Pemasukan lain' : 'Pengeluaran lain');
  const ins = await pool.query(
    `INSERT INTO cash_transactions (club_id, created_by, trans_type, category, amount, trans_date, description)
     VALUES ($1,$2,$3,$4,$5,CURRENT_DATE,$6) RETURNING cash_id`, [req.me.clubId, req.me.userId, type, category, amount, description]);
  await log(req.me.userId, 'CREATE', 'cash_transactions', ins.rows[0].cash_id, description);
  res.json({ ok: true });
}));

app.post('/api/venues', auth, only('admin'), wrap(async (req, res) => {
  const name = text(req.body.name, 100);
  if (!name) fail(400, 'Nama venue wajib diisi.');
  const type = req.body.type === 'outdoor' ? 'outdoor' : 'indoor';
  const price = Math.max(0, int(req.body.rentPrice) || 0);
  const ins = await pool.query('INSERT INTO venues (club_id, venue_name, address, venue_type, rent_price) VALUES ($1,$2,$3,$4,$5) RETURNING venue_id',
    [req.me.clubId, name, text(req.body.address, 255) || null, type, price]);
  await log(req.me.userId, 'CREATE', 'venues', ins.rows[0].venue_id, name);
  res.json({ ok: true });
}));

app.post('/api/dues-types', auth, only('admin'), wrap(async (req, res) => {
  const name = text(req.body.name, 100), amount = int(req.body.amount);
  if (!name || !amount || amount <= 0) fail(400, 'Nama dan nominal wajib diisi.');
  const freq = ['mingguan', 'bulanan', 'sekali'].includes(req.body.frequency) ? req.body.frequency : 'bulanan';
  const ins = await pool.query('INSERT INTO dues_types (club_id, dues_name, amount, frequency, description) VALUES ($1,$2,$3,$4,$5) RETURNING dues_type_id',
    [req.me.clubId, name, amount, freq, text(req.body.description, 255) || null]);
  await log(req.me.userId, 'CREATE', 'dues_types', ins.rows[0].dues_type_id, name);
  res.json({ ok: true });
}));

/* ---------------- file statis ---------------- */
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ada.' }));

app.listen(PORT, () => {
  console.log('Garuda app berjalan di http://localhost:' + PORT);
  pool.query('SELECT 1').then(() => console.log('Terhubung ke PostgreSQL.'))
    .catch((e) => console.error('Tidak bisa terhubung ke PostgreSQL:', e.message, '\nPeriksa file .env dan pastikan database sudah di-setup (npm run db:setup).'));
});
