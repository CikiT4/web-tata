(function () {
  'use strict';
  var G = window.GV, B = window.Bills;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var d = window.GVAPI.data() || {};
  var u = G.Auth.user() || {};
  var me = (d.members || [])[0];

  // Identity card
  $('id-num').textContent = u.number || '--';
  $('id-name').textContent = u.name || '';
  $('id-role').textContent = [u.position, u.team].filter(Boolean).join(' • ');
  $('id-hadir').textContent = me && me.attendancePct !== null && me.attendancePct !== undefined ? Math.round(me.attendancePct) + '%' : '-';
  var ev = (d.evaluations || [])[0];
  $('id-eval').textContent = ev ? ev.overall10.toFixed(1) : '-';

  // Dues
  var items = B.all();
  var bill = items.filter(function (b) { return b.status !== 'paid'; })[0];
  var card = $('dues-card'), badge = $('dues-badge');
  function setBadge(status) {
    badge.className = 'badge ' + (B.STATUS_BADGE[status] || '');
    badge.textContent = B.STATUS_LABEL[status] || status;
  }
  if (bill) {
    var note = String(bill.note || '').replace(/^Jatuh tempo/i, 'Tempo');
    $('dues-title').textContent = bill.title;
    $('dues-note').textContent = B.rupiah(bill.amount) + ' • ' + note;
    setBadge(bill.status);
    $('id-iuran').textContent = B.STATUS_LABEL[bill.status];
  } else {
    card.classList.add('is-paid');
    $('dues-title').textContent = items.length ? 'Semua tagihan sudah lunas' : 'Belum ada tagihan';
    $('dues-note').textContent = 'Tidak ada tagihan aktif';
    setBadge('paid');
    $('id-iuran').textContent = items.length ? 'Lunas' : '-';
  }

  // Announcement
  var ann = (d.announcements || [])[0];
  if (ann) { $('ann-title').textContent = ann.title; $('ann-body').textContent = ann.content; }
  else $('ann-body').textContent = 'Belum ada pengumuman dari klub.';

  // Schedule: next session and next match (upcoming first, else latest)
  var today = new Date().toISOString().slice(0, 10);
  var mySessions = (d.sessions || []).filter(function (s) { return !u.teamId || s.teamId === u.teamId; });
  var upS = mySessions.filter(function (s) { return s.date >= today; }).sort(function (a, b) { return (a.date + a.start).localeCompare(b.date + b.start); })[0];
  var sess = upS || mySessions[0];
  var myMatches = (d.matches || []).filter(function (m) { return !u.teamId || m.teamId === u.teamId; });
  var upM = myMatches.filter(function (m) { return m.status === 'terjadwal'; }).sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); })[0];
  var html = '';
  if (sess) {
    html += '<article class="card stack" style="gap:8px"><div class="row-between sched-top"><div class="stack" style="gap:4px">' +
      '<h3 class="h3">' + esc(sess.topic || 'Latihan') + '</h3><p class="sub">' + esc(sess.venueName || '-') + (sess.coachName ? ' • Pelatih ' + esc(sess.coachName) : '') + '</p></div>' +
      '<span class="badge badge-warning">' + esc(sess.start) + ' WIB</span></div>' +
      '<p class="sub with-icon"><span class="icon" data-icon="schedule"></span>' + (sess.date === today ? 'Hari Ini • ' : upS ? '' : 'Terakhir • ') + esc(B.niceDate(sess.date)) + '</p></article>';
  }
  if (upM) {
    html += '<article class="card stack" style="gap:8px"><div class="row-between sched-top"><div class="stack" style="gap:4px">' +
      '<h3 class="h3">' + esc(upM.teamName) + ' vs ' + esc(upM.opponent) + '</h3><p class="sub">' + esc([upM.type, upM.homeAway, upM.venueName].filter(Boolean).join(' • ')) + '</p></div>' +
      '<span class="badge">' + esc(B.niceDate(upM.date)) + '</span></div>' +
      '<p class="sub with-icon"><span class="icon" data-icon="schedule"></span>' + esc(upM.time) + ' WIB</p></article>';
  }
  $('schedule').innerHTML = html || '<p class="empty">Belum ada jadwal.</p>';
  if (G.UI && G.UI.icons) G.UI.icons();
})();
