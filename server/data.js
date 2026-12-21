// Membangun "snapshot" data untuk satu pengguna (dibatasi sesuai role) dari PostgreSQL.
const pool = require('./db');

const ROLE_UI = { admin: 'admin', pelatih: 'pelatih', member: 'atlet' };
const HOME = { admin: 'admin-beranda.html', pelatih: 'pelatih-beranda.html', atlet: 'atlet-beranda.html' };
const PENDING_PREFIX = 'MENUNGGU';

const round1 = (n) => Math.round(n * 10) / 10;

async function loadMe(userId) {
  const r = await pool.query(
    `SELECT u.user_id, u.full_name, u.email, u.club_id, r.role_name, c.club_name, s.sport_name,
            m.member_id, m.team_id AS member_team, m.jersey_number, m.position,
            co.coach_id
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
  LEFT JOIN clubs c ON c.club_id = u.club_id
  LEFT JOIN sports s ON s.sport_id = c.sport_id
  LEFT JOIN members m ON m.user_id = u.user_id
  LEFT JOIN coaches co ON co.user_id = u.user_id
      WHERE u.user_id = $1 AND u.is_active`, [userId]);
  const u = r.rows[0];
  if (!u) return null;
  const role = ROLE_UI[u.role_name] || 'atlet';
  let teamId = u.member_team || null;
  let teamName = null;
  if (role === 'pelatih' && u.coach_id) {
    const t = await pool.query('SELECT team_id, team_name FROM teams WHERE coach_id = $1 ORDER BY team_id LIMIT 1', [u.coach_id]);
    if (t.rows[0]) { teamId = t.rows[0].team_id; teamName = t.rows[0].team_name; }
  } else if (teamId) {
    const t = await pool.query('SELECT team_name FROM teams WHERE team_id = $1', [teamId]);
    teamName = t.rows[0] ? t.rows[0].team_name : null;
  }
  return {
    userId: u.user_id, name: u.full_name, email: u.email, role,
    clubId: u.club_id, clubName: u.club_name, sportName: u.sport_name,
    memberId: u.member_id || null, coachId: u.coach_id || null,
    teamId, teamName, jersey: u.jersey_number, position: u.position,
    home: HOME[role]
  };
}

async function snapshot(me) {
  const club = me.clubId;
  const q = (text, params) => pool.query(text, params).then((r) => r.rows);

  const [clubRow] = await q(
    `SELECT c.club_id, c.club_name, s.sport_name, c.address, c.contact_phone, c.founded_year
       FROM clubs c JOIN sports s ON s.sport_id = c.sport_id WHERE c.club_id = $1`, [club]);

  const clubs = await q(
    `SELECT c.club_id, c.club_name, s.sport_name, (SELECT COUNT(*)::int FROM teams t WHERE t.club_id = c.club_id) AS team_count
       FROM clubs c JOIN sports s ON s.sport_id = c.sport_id ORDER BY c.club_id`);

  const teams = await q(
    `SELECT t.team_id, t.team_name, t.age_group, t.coach_id, uc.full_name AS coach_name
       FROM teams t LEFT JOIN coaches co ON co.coach_id = t.coach_id LEFT JOIN users uc ON uc.user_id = co.user_id
      WHERE t.club_id = $1 ORDER BY t.team_id`, [club]);

  let members = await q(
    `SELECT m.member_id, u.user_id, u.full_name, u.email, m.team_id, t.team_name, m.jersey_number, m.position, m.gender, m.status,
            rp.total_sesi, rp.hadir, rp.persen_hadir,
            st.jumlah_pertandingan, st.total_poin, st.total_assist, st.kartu_kuning, st.kartu_merah, st.rata_rating
       FROM members m JOIN users u ON u.user_id = m.user_id JOIN teams t ON t.team_id = m.team_id
  LEFT JOIN v_rekap_presensi rp ON rp.member_id = m.member_id
  LEFT JOIN v_statistik_atlet st ON st.member_id = m.member_id
      WHERE t.club_id = $1 ORDER BY t.team_id, m.jersey_number`, [club]);

  const venues = await q('SELECT venue_id, venue_name, address, venue_type, rent_price FROM venues WHERE club_id = $1 ORDER BY venue_id', [club]);

  const sessions = await q(
    `SELECT ts.session_id, ts.team_id, t.team_name, ts.venue_id, v.venue_name, uc.full_name AS coach_name,
            to_char(ts.session_date,'YYYY-MM-DD') AS date, to_char(ts.start_time,'HH24:MI') AS start, to_char(ts.end_time,'HH24:MI') AS "end",
            ts.topic, ts.notes
       FROM training_sessions ts JOIN teams t ON t.team_id = ts.team_id
  LEFT JOIN venues v ON v.venue_id = ts.venue_id
  LEFT JOIN coaches co ON co.coach_id = ts.coach_id LEFT JOIN users uc ON uc.user_id = co.user_id
      WHERE t.club_id = $1 ORDER BY ts.session_date DESC, ts.start_time`, [club]);

  let attendances = await q(
    `SELECT a.attendance_id, a.session_id, a.member_id, a.status, a.notes
       FROM attendances a JOIN training_sessions ts ON ts.session_id = a.session_id JOIN teams t ON t.team_id = ts.team_id
      WHERE t.club_id = $1`, [club]);

  const matches = await q(
    `SELECT mt.match_id, mt.team_id, t.team_name, mt.venue_id, v.venue_name, mt.opponent_name,
            to_char(mt.match_date,'YYYY-MM-DD') AS date, to_char(mt.match_time,'HH24:MI') AS time,
            mt.match_type, mt.home_away, mt.our_score, mt.opponent_score, mt.status, mt.notes
       FROM matches mt JOIN teams t ON t.team_id = mt.team_id LEFT JOIN venues v ON v.venue_id = mt.venue_id
      WHERE t.club_id = $1 ORDER BY mt.match_date DESC, mt.match_time`, [club]);

  const duesTypes = await q('SELECT dues_type_id, dues_name, amount, frequency, description FROM dues_types WHERE club_id = $1 ORDER BY dues_type_id', [club]);

  let bills = await q(
    `SELECT b.bill_id, b.member_id, u.full_name AS member_name, b.dues_type_id, dt.dues_name, b.period_label, b.amount,
            to_char(b.due_date,'YYYY-MM-DD') AS due_date, (b.due_date < CURRENT_DATE) AS overdue, b.status
       FROM dues_bills b JOIN members m ON m.member_id = b.member_id JOIN users u ON u.user_id = m.user_id
       JOIN dues_types dt ON dt.dues_type_id = b.dues_type_id
      WHERE dt.club_id = $1 ORDER BY b.bill_id`, [club]);

  const pays = await q(
    `SELECT p.payment_id, p.bill_id, p.amount_paid, to_char(p.payment_date,'YYYY-MM-DD') AS date, p.method, p.proof_url, p.notes
       FROM payments p JOIN dues_bills b ON b.bill_id = p.bill_id JOIN dues_types dt ON dt.dues_type_id = b.dues_type_id
      WHERE dt.club_id = $1 ORDER BY p.payment_id`, [club]);

  const payByBill = {};
  pays.forEach((p) => {
    const pending = String(p.notes || '').toUpperCase().startsWith(PENDING_PREFIX);
    (payByBill[p.bill_id] = payByBill[p.bill_id] || []).push({
      paymentId: p.payment_id, amount: p.amount_paid, date: p.date, method: p.method, proof: p.proof_url, notes: p.notes, pending
    });
  });
  bills = bills.map((b) => {
    const list = payByBill[b.bill_id] || [];
    const paid = list.filter((p) => !p.pending).reduce((s, p) => s + p.amount, 0);
    const hasPending = list.some((p) => p.pending);
    let ui;
    if (b.status === 'lunas') ui = 'paid';
    else if (hasPending) ui = 'pending';
    else if (b.overdue) ui = 'late';
    else if (b.status === 'sebagian') ui = 'partial';
    else ui = 'unpaid';
    return {
      billId: b.bill_id, memberId: b.member_id, memberName: b.member_name, duesTypeId: b.dues_type_id, duesName: b.dues_name,
      period: b.period_label, amount: b.amount, dueDate: b.due_date, dbStatus: b.status, uiStatus: ui,
      paid, remaining: Math.max(0, b.amount - paid), payments: list
    };
  });

  const cash = await q(
    `SELECT cash_id, trans_type, category, amount, to_char(trans_date,'YYYY-MM-DD') AS date, description
       FROM cash_transactions WHERE club_id = $1 ORDER BY trans_date DESC, cash_id DESC`, [club]);
  const [saldo] = await q('SELECT total_masuk, total_keluar, saldo FROM v_saldo_kas WHERE club_id = $1', [club]);

  const announcements = await q(
    `SELECT a.announcement_id, a.title, a.content, to_char(a.created_at,'YYYY-MM-DD HH24:MI') AS created_at, u.full_name AS author
       FROM announcements a LEFT JOIN users u ON u.user_id = a.created_by WHERE a.club_id = $1 ORDER BY a.created_at DESC, a.announcement_id DESC`, [club]);

  let evaluations = await q(
    `SELECT pe.evaluation_id, pe.member_id, um.full_name AS member_name, uc.full_name AS coach_name,
            to_char(pe.eval_date,'YYYY-MM-DD') AS date, pe.technique, pe.stamina, pe.teamwork, pe.discipline, pe.notes
       FROM performance_evaluations pe JOIN members m ON m.member_id = pe.member_id JOIN users um ON um.user_id = m.user_id
       JOIN teams t ON t.team_id = m.team_id JOIN coaches co ON co.coach_id = pe.coach_id JOIN users uc ON uc.user_id = co.user_id
      WHERE t.club_id = $1 ORDER BY pe.eval_date DESC, pe.evaluation_id DESC`, [club]);
  evaluations = evaluations.map((e) => ({
    evalId: e.evaluation_id, memberId: e.member_id, memberName: e.member_name, coachName: e.coach_name, date: e.date,
    technique: e.technique, stamina: e.stamina, teamwork: e.teamwork, discipline: e.discipline,
    overall10: round1((e.technique + e.stamina + e.teamwork + e.discipline) / 40), notes: e.notes
  }));

  let users = [];
  let roleCounts = { admin: 0, pelatih: 0, atlet: 0 };
  if (me.role === 'admin') {
    users = (await q(
      `SELECT u.user_id, u.full_name, u.email, r.role_name, c.club_name, u.is_active
         FROM users u JOIN roles r ON r.role_id = u.role_id LEFT JOIN clubs c ON c.club_id = u.club_id ORDER BY u.user_id`))
      .map((u) => ({ userId: u.user_id, name: u.full_name, email: u.email, role: ROLE_UI[u.role_name], clubName: u.club_name, active: u.is_active }));
    users.forEach((u) => { roleCounts[u.role] = (roleCounts[u.role] || 0) + 1; });
  }

  // ---- pembatasan data sesuai role ----
  const mapMember = (m) => ({
    memberId: m.member_id, userId: m.user_id, name: m.full_name, email: m.email, teamId: m.team_id, teamName: m.team_name,
    jersey: m.jersey_number, position: m.position, gender: m.gender, status: m.status,
    sessionsTotal: m.total_sesi || 0, sessionsPresent: m.hadir || 0, attendancePct: m.persen_hadir === null ? null : Number(m.persen_hadir),
    matches: m.jumlah_pertandingan || 0, points: m.total_poin || 0, assists: m.total_assist || 0,
    yellow: m.kartu_kuning || 0, red: m.kartu_merah || 0, rating: m.rata_rating === null ? null : Number(m.rata_rating)
  });
  members = members.map(mapMember);
  if (me.role === 'pelatih') {
    members = members.filter((m) => m.teamId === me.teamId);
  } else if (me.role === 'atlet') {
    members = members.filter((m) => m.memberId === me.memberId);
    bills = bills.filter((b) => b.memberId === me.memberId);
    evaluations = evaluations.filter((e) => e.memberId === me.memberId);
    attendances = attendances.filter((a) => a.member_id === me.memberId);
  }
  if (me.role === 'pelatih') {
    const ids = new Set(members.map((m) => m.memberId));
    attendances = attendances.filter((a) => ids.has(a.member_id));
    evaluations = evaluations.filter((e) => ids.has(e.memberId));
  }
  if (me.role !== 'admin') {
    // iuran/kas hanya untuk admin dan atlet (milik sendiri)
    if (me.role === 'pelatih') bills = [];
  }

  const data = {
    me, club: clubRow ? {
      clubId: clubRow.club_id, clubName: clubRow.club_name, sportName: clubRow.sport_name,
      address: clubRow.address, phone: clubRow.contact_phone, foundedYear: clubRow.founded_year
    } : null,
    clubs: clubs.map((c) => ({ clubId: c.club_id, clubName: c.club_name, sportName: c.sport_name, teamCount: c.team_count, isOwn: c.club_id === club })),
    teams: teams.map((t) => ({ teamId: t.team_id, teamName: t.team_name, ageGroup: t.age_group, coachId: t.coach_id, coachName: t.coach_name })),
    members,
    venues: venues.map((v) => ({ venueId: v.venue_id, name: v.venue_name, address: v.address, type: v.venue_type, rentPrice: v.rent_price })),
    sessions: sessions.map((s) => ({
      sessionId: s.session_id, teamId: s.team_id, teamName: s.team_name, venueId: s.venue_id, venueName: s.venue_name, coachName: s.coach_name,
      date: s.date, start: s.start, end: s.end, topic: s.topic, notes: s.notes
    })),
    attendances: attendances.map((a) => ({ sessionId: a.session_id, memberId: a.member_id, status: a.status, notes: a.notes })),
    matches: matches.map((m) => ({
      matchId: m.match_id, teamId: m.team_id, teamName: m.team_name, venueId: m.venue_id, venueName: m.venue_name, opponent: m.opponent_name,
      date: m.date, time: m.time, type: m.match_type, homeAway: m.home_away, ourScore: m.our_score, oppScore: m.opponent_score, status: m.status, notes: m.notes
    })),
    duesTypes: duesTypes.map((d) => ({ duesTypeId: d.dues_type_id, name: d.dues_name, amount: d.amount, frequency: d.frequency, description: d.description })),
    bills,
    cash: me.role === 'admin' ? cash.map((c) => ({ cashId: c.cash_id, type: c.trans_type, category: c.category, amount: c.amount, date: c.date, description: c.description })) : [],
    saldo: me.role === 'admin' && saldo ? { in: saldo.total_masuk, out: saldo.total_keluar, balance: saldo.saldo } : null,
    announcements: announcements.map((a) => ({ id: a.announcement_id, title: a.title, content: a.content, createdAt: a.created_at, author: a.author })),
    evaluations,
    users, roleCounts
  };
  data.notifications = buildNotifications(data);
  return data;
}

// Notifikasi dihitung dari data (tidak ada tabel khusus). Status "sudah dibaca" disimpan di browser.
function buildNotifications(d) {
  const me = d.me;
  const out = [];
  const fmt = (n) => 'Rp ' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const upcoming = d.matches.filter((m) => m.status === 'terjadwal').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  const lastSession = d.sessions[0];
  if (me.role === 'admin') {
    d.bills.filter((b) => b.uiStatus === 'pending').forEach((b) => out.push({
      id: 'pay-' + b.billId, cat: 'KEUANGAN', time: 'Baru', title: 'Bukti pembayaran masuk', group: 'Hari ini', unread: true, href: 'admin-keuangan.html',
      lines: [b.memberName + ' • ' + fmt(b.amount), 'Periksa dan verifikasi bukti pembayaran.']
    }));
    const open = d.bills.filter((b) => b.uiStatus !== 'paid');
    if (open.length) out.push({
      id: 'dues-open', cat: 'IURAN', time: 'Hari ini', title: open.length + ' tagihan belum dilunasi', group: 'Hari ini', unread: true, href: 'admin-keuangan.html',
      lines: ['Total sisa tagihan ' + fmt(open.reduce((s, b) => s + b.remaining, 0)) + '.', 'Ingatkan atlet untuk melunasi.']
    });
    if (lastSession) out.push({
      id: 'sess-' + lastSession.sessionId, cat: 'PRESENSI', time: lastSession.date, title: 'Rekap latihan tersedia', group: 'Sebelumnya', unread: false, href: 'admin-jadwal.html',
      lines: [lastSession.teamName + ' • ' + (lastSession.topic || 'Latihan'), lastSession.date + ', ' + (lastSession.venueName || '')]
    });
    if (d.announcements[0]) out.push({
      id: 'ann-' + d.announcements[0].id, cat: 'INFO KLUB', time: d.announcements[0].createdAt.slice(0, 10), title: d.announcements[0].title, group: 'Sebelumnya', unread: false, href: 'admin-beranda.html',
      lines: [d.announcements[0].content]
    });
  } else if (me.role === 'pelatih') {
    if (lastSession) out.push({
      id: 'sess-' + lastSession.sessionId, cat: 'LATIHAN', time: lastSession.date, title: 'Sesi: ' + (lastSession.topic || 'Latihan'), group: 'Hari ini', unread: true, href: 'pelatih-presensi.html',
      lines: [lastSession.teamName + ' • ' + (lastSession.venueName || ''), 'Lengkapi presensi tim.']
    });
    const evaluated = new Set(d.evaluations.map((e) => e.memberId));
    const todo = d.members.filter((m) => !evaluated.has(m.memberId)).length;
    if (todo) out.push({
      id: 'eval-todo', cat: 'EVALUASI', time: 'Hari ini', title: todo + ' atlet belum mendapat nilai', group: 'Hari ini', unread: true, href: 'pelatih-presensi.html?tab=evaluasi',
      lines: ['Lengkapi evaluasi atlet ' + (me.teamName || 'tim') + '.', 'Gunakan tab Input Evaluasi.']
    });
    if (upcoming) out.push({
      id: 'match-' + upcoming.matchId, cat: 'PERTANDINGAN', time: upcoming.date, title: 'Pertandingan vs ' + upcoming.opponent, group: 'Sebelumnya', unread: false, href: 'pelatih-beranda.html',
      lines: [upcoming.teamName + ' • ' + (upcoming.venueName || ''), upcoming.date + ', pukul ' + upcoming.time + '.']
    });
  } else {
    const due = d.bills.filter((b) => b.uiStatus === 'unpaid' || b.uiStatus === 'late' || b.uiStatus === 'partial');
    due.forEach((b) => out.push({
      id: 'bill-' + b.billId, cat: 'IURAN', time: 'Hari ini', title: b.duesName + ' belum lunas', group: 'Hari ini', unread: true, href: 'atlet-tagihan.html',
      lines: ['Tagihan ' + fmt(b.remaining) + ' jatuh tempo ' + b.dueDate + '.', 'Unggah bukti setelah membayar.']
    }));
    const ev = d.evaluations[0];
    if (ev) out.push({
      id: 'eval-' + ev.evalId, cat: 'RAPOR', time: ev.date, title: 'Evaluasi kamu sudah tersedia', group: 'Hari ini', unread: false, href: 'atlet-rapor.html',
      lines: ['Nilai terbaru kamu ' + ev.overall10.toFixed(1) + '.', 'Lihat catatan dari Pelatih ' + ev.coachName + '.']
    });
    if (upcoming) out.push({
      id: 'match-' + upcoming.matchId, cat: 'PERTANDINGAN', time: upcoming.date, title: 'Jadwal pertandingan', group: 'Sebelumnya', unread: false, href: 'atlet-beranda.html',
      lines: ['vs ' + upcoming.opponent + ' • ' + upcoming.date, upcoming.time + ', ' + (upcoming.venueName || '') + '.']
    });
    d.bills.filter((b) => b.uiStatus === 'paid').slice(-1).forEach((b) => out.push({
      id: 'paid-' + b.billId, cat: 'PEMBAYARAN', time: 'Sebelumnya', title: b.duesName + ' sudah lunas', group: 'Sebelumnya', unread: false, href: 'atlet-tagihan.html?filter=lunas',
      lines: ['Pembayaran ' + fmt(b.amount) + ' telah', 'diverifikasi oleh admin klub.']
    }));
  }
  return out;
}

module.exports = { loadMe, snapshot, ROLE_UI, HOME, PENDING_PREFIX };
