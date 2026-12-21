/* Pelatih — Presensi & Evaluasi: data dari PostgreSQL (attendances, performance_evaluations) */
(function () {
  'use strict';
  var G = window.GV, API = G.API;
  var STATUSES = ['hadir', 'izin', 'sakit', 'alpa'];
  var d = API.data();
  var sessionId = null;
  var att = {};
  var scores = { teknik: 8.0, fisik: 8.0, disiplin: 8.0 };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function avg() { return (scores.teknik + scores.fisik + scores.disiplin) / 3; }

  if (!d || !d.sessions.length || !d.members.length) {
    document.querySelector('.app-main').insertAdjacentHTML('beforeend', '<p class="sub" style="text-align:center;padding:24px 0">Belum ada sesi latihan atau atlet di tim Anda.</p>');
    return;
  }
  var sessions = d.sessions.filter(function (s) { return s.teamId === d.me.teamId; });
  if (!sessions.length) sessions = d.sessions;
  sessionId = sessions[0].sessionId;

  /* sesi */
  var sel = document.createElement('select');
  sel.className = 'select'; sel.id = 'session-select'; sel.setAttribute('aria-label', 'Pilih sesi');
  sel.innerHTML = sessions.map(function (s) { return '<option value="' + s.sessionId + '">' + esc((s.topic || 'Latihan') + ' (' + s.date + ')') + '</option>'; }).join('');
  $('att-list').parentNode.insertBefore(sel, $('att-list'));
  $('ev-session').innerHTML = sel.innerHTML;

  function paintHead() {
    var s = sessions.filter(function (x) { return x.sessionId === sessionId; })[0];
    $('page-sub').textContent = (s.teamName || '') + ' • ' + s.date + ' • ' + (s.venueName || '-');
  }
  function loadAtt() {
    att = {};
    d.attendances.filter(function (a) { return a.sessionId === sessionId; }).forEach(function (a) { att[a.memberId] = a.status; });
    d.members.forEach(function (m) { if (!att[m.memberId]) att[m.memberId] = 'hadir'; });
  }
  function resetSaveBtn() { var b = $('save-att'); b.classList.remove('is-saved'); b.textContent = 'Simpan Presensi Sesi'; }

  function renderAtt() {
    $('att-list').innerHTML = d.members.map(function (m) {
      return '<div class="list-item"><div class="stack" style="gap:4px"><span class="title">' + esc(m.name) + '</span><span class="meta">#' + esc(m.jersey === null ? '-' : String(m.jersey).padStart(2, '0')) + ' • ' + esc(m.position || '-') + '</span></div>' +
        '<div class="att-btns">' + STATUSES.map(function (k) {
          return '<button type="button" class="att-btn" data-id="' + m.memberId + '" data-s="' + k + '" aria-pressed="' + (att[m.memberId] === k) + '">' + cap(k) + '</button>';
        }).join('') + '</div></div>';
    }).join('');
  }
  sel.addEventListener('change', function () { sessionId = parseInt(sel.value, 10); $('ev-session').value = sel.value; loadAtt(); renderAtt(); resetSaveBtn(); paintHead(); });
  $('att-list').addEventListener('click', function (e) {
    var b = e.target.closest('.att-btn'); if (!b) return;
    att[b.getAttribute('data-id')] = b.getAttribute('data-s'); resetSaveBtn(); renderAtt();
  });
  $('save-att').addEventListener('click', function () {
    var records = d.members.map(function (m) { return { memberId: m.memberId, status: att[m.memberId] }; });
    var r = API.post('/api/attendance', { sessionId: sessionId, records: records });
    if (!r.ok) { G.UI.toast(r.error); return; }
    d = API.data();
    this.classList.add('is-saved'); this.textContent = 'Presensi Tersimpan!';
    $('go-eval').classList.remove('hidden');
    G.UI.toast('Presensi sesi disimpan ke database.');
  });
  $('go-eval').addEventListener('click', function () { $('pt-tabs').__gvShow('evaluasi'); });

  /* evaluasi */
  $('ev-athlete').innerHTML = d.members.map(function (m) {
    return '<option value="' + m.memberId + '">' + esc(m.name) + ' (#' + esc(m.jersey === null ? '-' : String(m.jersey).padStart(2, '0')) + ' • ' + esc(m.position || '-') + ')</option>';
  }).join('');
  $('ev-session').disabled = true;
  function paint() {
    ['teknik', 'fisik', 'disiplin'].forEach(function (k) { $('v-' + k).textContent = scores[k].toFixed(1); });
    $('avg-badge').textContent = 'Rata: ' + avg().toFixed(1);
  }
  function resetEvalBtn() { var b = $('save-eval'); b.classList.remove('is-saved'); b.textContent = 'Simpan Evaluasi'; }
  function loadEval() {
    var id = parseInt($('ev-athlete').value, 10);
    var last = d.evaluations.filter(function (e) { return e.memberId === id; })[0];
    scores = last ? { teknik: last.technique / 10, fisik: last.stamina / 10, disiplin: last.discipline / 10 } : { teknik: 8.0, fisik: 8.0, disiplin: 8.0 };
    $('ev-note').value = '';
    paint(); resetEvalBtn();
  }
  document.addEventListener('click', function (e) {
    var s = e.target.closest('[data-step]'); if (!s) return;
    var k = s.getAttribute('data-step');
    var v = Math.round((scores[k] + parseInt(s.getAttribute('data-d'), 10) * 0.1) * 10) / 10;
    scores[k] = Math.min(10, Math.max(1, v));
    paint(); resetEvalBtn();
  });
  $('ev-athlete').addEventListener('change', loadEval);
  $('ev-note').addEventListener('input', resetEvalBtn);
  $('save-eval').addEventListener('click', function () {
    var r = API.post('/api/evaluations', { memberId: $('ev-athlete').value, teknik: scores.teknik, fisik: scores.fisik, disiplin: scores.disiplin, catatan: $('ev-note').value });
    if (!r.ok) { G.UI.toast(r.error); return; }
    d = API.data();
    this.classList.add('is-saved'); this.textContent = 'Tersimpan!';
    G.UI.toast('Evaluasi tersimpan ke database dan tampil di rapor atlet.');
  });

  loadAtt(); renderAtt(); paintHead(); loadEval();
})();
