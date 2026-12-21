(function () {
  'use strict';
  var G = window.GV;
  function $(id) { return document.getElementById(id); }
  var d = window.GVAPI.data() || {};
  var u = G.Auth.user() || {};
  document.body.dataset.subtitle = (u.name || '') + (u.number ? ' • #' + u.number : '') + (u.team ? ' ' + u.team : '');
  function s10(n) { return (n / 10).toFixed(1); }
  var e = (d.evaluations || [])[0];
  if (e) {
    $('r-teknik').textContent = s10(e.technique);
    $('r-fisik').textContent = s10(e.stamina);
    $('r-disiplin').textContent = s10((e.discipline + e.teamwork) / 2);
    var sc = e.overall10;
    $('r-overall').textContent = sc.toFixed(1) + ' / 10';
    var label = sc >= 8.5 ? 'Sangat Baik' : sc >= 7 ? 'Baik' : sc >= 5.5 ? 'Cukup' : 'Perlu Peningkatan';
    $('r-coach').textContent = 'Pelatih ' + e.coachName + ' • ' + label;
    $('r-catatan').textContent = e.notes && String(e.notes).trim() ? '"' + String(e.notes).trim().replace(/^"|"$/g, '') + '"' : 'Belum ada catatan.';
  }
  var m = (d.members || [])[0];
  if (m) {
    $('s-matches').textContent = m.matches;
    $('s-points').textContent = m.points;
    $('s-assist').textContent = m.assists;
    $('s-yellow').textContent = m.yellow;
    $('s-red').textContent = m.red;
    $('s-rating').textContent = m.rating === null || m.rating === undefined ? '-' : m.rating.toFixed(1);
    $('hadir-badge').textContent = m.attendancePct === null || m.attendancePct === undefined ? '-' : Math.round(m.attendancePct) + '%';
    $('hadir-sub').textContent = m.sessionsPresent + ' dari ' + m.sessionsTotal + ' sesi hadir';
  }
})();
