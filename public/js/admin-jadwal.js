/* Admin — Jadwal & Absensi: data dari PostgreSQL (training_sessions, matches, attendances) */
(function () {
  'use strict';
  var G = window.GV, API = G.API;
  var team = 'all';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function when(date, time) {
    var d = new Date(date + 'T00:00:00');
    return DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' • ' + time + ' WIB';
  }
  function data() { return API.data(); }

  function filterBar(d) {
    var el = document.getElementById('team-filter');
    el.innerHTML = '<button type="button" class="pill-filter" data-team="all">Semua Tim</button>' +
      d.teams.map(function (t) { return '<button type="button" class="pill-filter" data-team="' + t.teamId + '">' + esc(t.teamName) + '</button>'; }).join('');
    paintFilter();
  }
  function paintFilter() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-team]'), function (b) { b.classList.toggle('is-active', b.getAttribute('data-team') === String(team)); });
  }

  function sessionCard(s, d) {
    var recs = d.attendances.filter(function (a) { return a.sessionId === s.sessionId; });
    var hadir = recs.filter(function (a) { return a.status === 'hadir'; }).length;
    var badge = recs.length ? '<span class="badge badge-success">' + hadir + '/' + recs.length + ' Hadir</span>' : '<span class="badge badge-warning">Terjadwal</span>';
    var recap = '';
    if (recs.length) {
      recap = '<div class="session-recap"><span class="label">Rekap Presensi Terbaru</span>' + recs.slice(0, 3).map(function (a) {
        var m = d.members.filter(function (x) { return x.memberId === a.memberId; })[0];
        return '<div class="recap-row"><span>' + esc(m ? m.name + (m.position ? ' (' + m.position + ')' : '') : 'Atlet #' + a.memberId) + '</span><b class="' + (a.status === 'hadir' ? 'recap-hadir' : 'recap-izin') + '">' + esc(a.status.charAt(0).toUpperCase() + a.status.slice(1)) + '</b></div>';
      }).join('') + '</div>';
    }
    return '<article class="card session-card"><div class="session-head"><div class="stack"><h2 class="h3">' + esc(s.topic || 'Latihan') + '</h2><p class="sub">' + esc(s.teamName) + ' • Pelatih ' + esc(s.coachName || '-') + '</p></div>' + badge + '</div>' +
      '<div class="session-meta"><span><span class="icon" data-icon="schedule"></span>' + esc(when(s.date, s.start)) + '</span><span><span class="icon" data-icon="location_on"></span>' + esc(s.venueName || '-') + '</span></div>' + recap + '</article>';
  }
  function matchCard(m) {
    var done = m.status === 'selesai';
    return '<article class="card session-card"><div class="session-head"><div class="stack"><h2 class="h3">' + esc(m.teamName) + ' vs ' + esc(m.opponent) + '</h2><p class="sub">' + esc(m.type) + ' • ' + esc(m.homeAway) + (m.notes ? ' • ' + esc(m.notes) : '') + '</p></div>' +
      '<span class="badge ' + (done ? 'badge-success' : 'badge-warning') + '">' + (done ? m.ourScore + ' - ' + m.oppScore : esc(m.status.charAt(0).toUpperCase() + m.status.slice(1))) + '</span></div>' +
      '<div class="session-meta"><span><span class="icon" data-icon="schedule"></span>' + esc(when(m.date, m.time)) + '</span><span><span class="icon" data-icon="location_on"></span>' + esc(m.venueName || '-') + '</span></div></article>';
  }

  function render() {
    var d = data();
    if (!d) return;
    var byTeam = function (x) { return team === 'all' || String(x.teamId) === String(team); };
    var ss = d.sessions.filter(byTeam), mm = d.matches.filter(byTeam);
    document.getElementById('panel-latihan').innerHTML = ss.length ? ss.map(function (s) { return sessionCard(s, d); }).join('') : '<p class="session-empty">Belum ada jadwal latihan.</p>';
    document.getElementById('panel-match').innerHTML = mm.length ? mm.map(matchCard).join('') : '<p class="session-empty">Belum ada pertandingan.</p>';
    document.getElementById('tab-latihan').textContent = 'Latihan (' + ss.length + ')';
    document.getElementById('tab-match').textContent = 'Pertandingan (' + mm.length + ')';
    G.UI.icons();
  }

  document.getElementById('team-filter').addEventListener('click', function (e) {
    var b = e.target.closest('[data-team]'); if (!b) return;
    team = b.getAttribute('data-team'); paintFilter(); render();
  });

  document.getElementById('add-btn').addEventListener('click', function () {
    var d = data();
    var active = document.querySelector('#jadwal-tabs [data-tab].is-active');
    var isMatch = active && active.getAttribute('data-tab') === 'pertandingan';
    var teams = d.teams.map(function (t) { return '<option value="' + t.teamId + '">' + esc(t.teamName) + '</option>'; }).join('');
    var venues = '<option value="">- Pilih venue -</option>' + d.venues.map(function (v) { return '<option value="' + v.venueId + '">' + esc(v.name) + '</option>'; }).join('');
    var today = new Date().toISOString().slice(0, 10);
    var body = '<div class="field"><label class="label" for="j-team">Tim</label><select class="select" id="j-team">' + teams + '</select></div>' +
      (isMatch ? '<div class="field"><label class="label" for="j-opp">Lawan</label><input class="input" id="j-opp"></div>'
               : '<div class="field"><label class="label" for="j-topic">Topik latihan</label><input class="input" id="j-topic"></div>') +
      '<div class="field"><label class="label" for="j-date">Tanggal</label><input class="input" id="j-date" type="date" value="' + today + '"></div>' +
      '<div class="field"><label class="label" for="j-start">' + (isMatch ? 'Jam' : 'Jam mulai') + '</label><input class="input" id="j-start" type="time" value="19:00"></div>' +
      (isMatch ? '<div class="field"><label class="label" for="j-type">Jenis</label><select class="select" id="j-type"><option value="persahabatan">Persahabatan</option><option value="liga">Liga</option><option value="turnamen">Turnamen</option></select></div>'
               : '<div class="field"><label class="label" for="j-end">Jam selesai</label><input class="input" id="j-end" type="time" value="21:00"></div>') +
      '<div class="field"><label class="label" for="j-venue">Venue</label><select class="select" id="j-venue">' + venues + '</select></div>';
    G.UI.sheet({
      title: isMatch ? 'Tambah Pertandingan' : 'Tambah Sesi Latihan', html: body, confirmLabel: 'Simpan',
      onConfirm: function (s) {
        var v = function (id) { var el = s.querySelector('#' + id); return el ? el.value : ''; };
        var r = isMatch
          ? API.post('/api/matches', { teamId: v('j-team'), opponent: v('j-opp'), date: v('j-date'), time: v('j-start'), type: v('j-type'), venueId: v('j-venue') })
          : API.post('/api/sessions', { teamId: v('j-team'), topic: v('j-topic'), date: v('j-date'), start: v('j-start'), end: v('j-end'), venueId: v('j-venue') });
        if (!r.ok) { G.UI.toast(r.error); return false; }
        render(); G.UI.toast('Jadwal ditambahkan.');
      }
    });
  });

  var d0 = data();
  if (!d0) { document.querySelector('.app-main').insertAdjacentHTML('beforeend', '<p class="session-empty">Data tidak bisa dimuat. Pastikan server dan database aktif.</p>'); return; }
  filterBar(d0);
  render();
})();
