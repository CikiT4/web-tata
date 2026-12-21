/* Login & Pilih Role — akun diambil dari database (tabel users) */
(function () {
  'use strict';
  var G = window.GV;
  var params = new URLSearchParams(location.search);

  function safeNext(n) {
    return n && /^[a-z0-9-]+\.html(\?[^#]*)?$/i.test(n) && n !== 'index.html' ? n : null;
  }

  // sudah masuk -> ke beranda role (kecuali baru saja keluar)
  var current = G.Auth.user();
  if (current && !params.has('logout')) {
    location.replace(safeNext(params.get('next')) || current.home);
    return;
  }

  var form = document.getElementById('login-form');
  var email = document.getElementById('email');
  var pass = document.getElementById('password');
  var err = document.getElementById('login-error');
  var roleBtns = document.querySelectorAll('[data-role-login]');
  var demo = G.Auth.demo(); // { clubName, accounts, password } atau null bila server/database tidak aktif

  function showError(msg) { err.textContent = msg; err.classList.remove('hidden'); }

  if (!demo) {
    showError('Tidak bisa terhubung ke server/database. Jalankan "npm start", pastikan PostgreSQL aktif, lalu buka http://localhost:3000.');
  } else {
    var club = document.getElementById('club');
    if (club && demo.clubName) club.innerHTML = '<option>' + demo.clubName.replace(/[&<>"]/g, '') + '</option>';
    var t = document.querySelector('.login-title');
    if (t && demo.clubName) t.textContent = demo.clubName;
  }

  function accountFor(role) {
    return demo && demo.accounts.filter(function (a) { return a.role === role; })[0];
  }
  function markRole(role) {
    Array.prototype.forEach.call(roleBtns, function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-role-login') === role);
    });
  }
  function prefill(role) {
    var a = accountFor(role);
    if (!a) return;
    email.value = a.email;
    pass.value = demo.password;
    markRole(role);
  }
  function go(user) {
    G.Store.set('lastRole', user.role);
    var next = safeNext(params.get('next'));
    var prefix = user.role === 'admin' ? 'admin-' : user.role === 'pelatih' ? 'pelatih-' : 'atlet-';
    location.href = next && next.indexOf(prefix) === 0 ? next : user.home;
  }
  function attempt(mail, pw) {
    err.classList.add('hidden');
    var u = G.Auth.login(mail, pw);
    if (!u) { showError(G.Auth.lastError || 'Email atau kata sandi tidak sesuai.'); return; }
    go(u);
  }

  prefill(G.Store.get('lastRole', 'admin'));

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!email.value.trim() || !pass.value) { showError('Isi email dan kata sandi terlebih dahulu.'); return; }
    attempt(email.value, pass.value);
  });

  Array.prototype.forEach.call(roleBtns, function (b) {
    var role = b.getAttribute('data-role-login');
    b.addEventListener('click', function () {
      var a = accountFor(role);
      if (!a) { showError('Belum ada akun ' + role + ' di database.'); return; }
      attempt(a.email, demo.password);
    });
    b.addEventListener('mouseenter', function () { markRole(role); });
    b.addEventListener('focus', function () { markRole(role); });
  });

  email.addEventListener('input', function () {
    var v = email.value.trim().toLowerCase();
    var match = demo && demo.accounts.filter(function (a) { return a.email === v; })[0];
    markRole(match ? match.role : '');
  });

  var toggle = document.getElementById('pw-toggle');
  toggle.addEventListener('click', function () {
    var show = pass.type === 'password';
    pass.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', show ? 'true' : 'false');
    toggle.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
    toggle.querySelector('.icon').setAttribute('data-icon', show ? 'visibility_off' : 'visibility');
    toggle.querySelector('.icon').textContent = show ? 'visibility_off' : 'visibility';
  });

  document.getElementById('forgot').addEventListener('click', function () {
    G.UI.toast('Hubungi admin klub untuk mengatur ulang kata sandi.');
  });
})();
