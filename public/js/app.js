/* ==========================================================
   Garuda Volley — shared app shell
   - demo auth (session in localStorage) + role guard
   - renders the sticky header and the role navigation on every page
   - notification state shared by the header badge and notifikasi.html
   - small UI helpers: toast, bottom sheet, tabs, icons
   Pages only provide <main class="app-main"> and body data-* attributes.
   ========================================================== */
(function () {
  'use strict';

  /* ---------- storage (falls back to memory if localStorage is blocked) ---------- */
  var mem = {};
  var Store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('gv:' + k); return v === null ? d : JSON.parse(v); }
      catch (e) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : d; }
    },
    set: function (k, v) {
      try { localStorage.setItem('gv:' + k, JSON.stringify(v)); } catch (e) { mem[k] = v; }
    },
    remove: function (k) {
      try { localStorage.removeItem('gv:' + k); } catch (e) { delete mem[k]; }
    }
  };

  /* ---------- akun: dari server (PostgreSQL) ---------- */
  var API = window.GVAPI;
  var ROLE_LABEL = { admin: 'Admin', pelatih: 'Pelatih', atlet: 'Atlet' };
  var CLUB = 'Klub';
  var meCache;

  function toUser(me) {
    if (!me) return null;
    return {
      id: me.userId, userId: me.userId, name: me.name, email: me.email, role: me.role, home: me.home,
      clubId: me.clubId, clubName: me.clubName, sportName: me.sportName,
      memberId: me.memberId, coachId: me.coachId, teamId: me.teamId, teamName: me.teamName, team: me.teamName,
      position: me.position, number: me.jersey === null || me.jersey === undefined ? '' : String(me.jersey).padStart(2, '0')
    };
  }

  var Auth = {
    lastError: '',
    user: function () {
      if (meCache === undefined) {
        var r = API.get('/api/me');
        meCache = r.status === 200 ? toUser(r.body.me) : null;
      }
      return meCache;
    },
    login: function (email, password) {
      var r = API.post('/api/login', { email: email, password: password });
      if (r.ok) { meCache = toUser(r.body.me); return meCache; }
      Auth.lastError = r.error;
      return null;
    },
    /* akun demo yang ada di database: { clubName, accounts:[{role,email,name}], password } */
    demo: function () { var r = API.get('/api/demo-accounts'); return r.ok ? r.body : null; },
    logout: function () { API.post('/api/logout', {}); meCache = null; },
    home: function (user) { return (user || Auth.user() || {}).home || 'index.html'; }
  };

  /* ---------- navigation per role ---------- */
  var NAV = {
    admin: [
      { id: 'beranda',  label: 'Beranda',   icon: 'home',                    href: 'admin-beranda.html' },
      { id: 'jadwal',   label: 'Jadwal',    icon: 'calendar_month',          href: 'admin-jadwal.html' },
      { id: 'keuangan', label: 'Keuangan',  icon: 'account_balance_wallet',  href: 'admin-keuangan.html' },
      { id: 'atlet',    label: 'Atlet',     icon: 'groups',                  href: 'admin-atlet.html' },
      { id: 'master',   label: 'Master',    icon: 'tune',                    href: 'admin-master.html' }
    ],
    pelatih: [
      { id: 'beranda',  label: 'Beranda',              icon: 'home',            href: 'pelatih-beranda.html' },
      { id: 'presensi', label: 'Presensi & Nilai',  icon: 'checklist',       href: 'pelatih-presensi.html' }
    ],
    atlet: [
      { id: 'beranda',  label: 'Beranda',       icon: 'home',             href: 'atlet-beranda.html' },
      { id: 'iuran',    label: 'Iuran & Rapor', icon: 'receipt_long',     href: 'atlet-iuran-rapor.html' }
    ]
  };

  /* ---------- notifikasi: dihitung server dari data; status "dibaca" disimpan di browser ---------- */
  var NOTIF_SUBTITLE = {
    admin: 'Pantau aktivitas dan administrasi klub.',
    pelatih: 'Latihan, evaluasi, dan kabar tim kamu.',
    atlet: 'Jadwal, iuran, dan perkembangan kamu.'
  };
  function readKey() { var u = Auth.user(); return 'read:' + (u ? u.userId : 0); }

  var Notifs = {
    subtitle: function (role) { return NOTIF_SUBTITLE[role] || ''; },
    list: function () { var d = API.data(); return d ? d.notifications : []; },
    readIds: function () { return Store.get(readKey(), []); },
    isUnread: function (role, item) { return item.unread && Notifs.readIds().indexOf(item.id) === -1; },
    unreadCount: function () {
      return Notifs.list().filter(function (n) { return Notifs.isUnread(null, n); }).length;
    },
    markRead: function (role, id) {
      var ids = Notifs.readIds();
      if (ids.indexOf(id) === -1) { ids.push(id); Store.set(readKey(), ids); }
      Notifs.paintBadge();
    },
    markAll: function () {
      Store.set(readKey(), Notifs.list().map(function (n) { return n.id; }));
      Notifs.paintBadge();
    },
    paintBadge: function () {
      var u = Auth.user();
      var count = u ? Notifs.unreadCount() : 0;
      var els = document.querySelectorAll('[data-notif-badge]');
      for (var i = 0; i < els.length; i++) {
        els[i].textContent = String(count);
        els[i].classList.toggle('hidden', count === 0);
      }
    }
  };

  /* ---------- UI helpers ---------- */
  var toastTimer = null;
  var UI = {
    icons: function (root) {
      var els = (root || document).querySelectorAll('[data-icon]');
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (!el.classList.contains('icon')) el.classList.add('icon');
        var name = el.getAttribute('data-icon');
        if (el.textContent !== name) el.textContent = name;
        el.setAttribute('aria-hidden', 'true');
      }
    },
    toast: function (msg) {
      var t = document.querySelector('.toast');
      if (!t) {
        t = document.createElement('div');
        t.className = 'toast';
        t.setAttribute('role', 'status');
        document.body.appendChild(t);
      }
      t.textContent = msg;
      void t.offsetWidth;
      t.classList.add('is-visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { t.classList.remove('is-visible'); }, 2600);
    },
    /* UI.sheet({ title, html, confirmLabel, cancelLabel, onConfirm(sheetEl) -> false keeps it open }) */
    sheet: function (opts) {
      var back = document.createElement('div');
      back.className = 'sheet-backdrop';
      var s = document.createElement('div');
      s.className = 'sheet';
      s.setAttribute('role', 'dialog');
      s.setAttribute('aria-modal', 'true');
      s.innerHTML =
        '<h2 class="h2"></h2><div class="sheet-body stack">' + (opts.html || '') + '</div>' +
        '<div class="sheet-actions"><button type="button" class="btn btn-secondary" data-sheet-cancel></button>' +
        '<button type="button" class="btn btn-primary" data-sheet-ok></button></div>';
      s.querySelector('h2').textContent = opts.title || '';
      s.querySelector('[data-sheet-cancel]').textContent = opts.cancelLabel || 'Batal';
      s.querySelector('[data-sheet-ok]').textContent = opts.confirmLabel || 'Simpan';
      back.appendChild(s);
      document.body.appendChild(back);
      UI.icons(s);
      function close() { if (back.parentNode) back.parentNode.removeChild(back); document.removeEventListener('keydown', onKey); }
      function onKey(e) { if (e.key === 'Escape') close(); }
      document.addEventListener('keydown', onKey);
      back.addEventListener('click', function (e) { if (e.target === back) close(); });
      s.querySelector('[data-sheet-cancel]').addEventListener('click', close);
      s.querySelector('[data-sheet-ok]').addEventListener('click', function () {
        var r = opts.onConfirm ? opts.onConfirm(s) : true;
        if (r !== false) close();
      });
      var first = s.querySelector('input, select, textarea, [data-sheet-ok]');
      if (first) first.focus();
      return { el: s, close: close };
    },
    /* Tabs: <div data-tabs [data-tabs-param="tab"]>
         <button class="tab" data-tab="a">…</button> … <section class="tab-panel" data-panel="a">…</section></div>
       Initial tab: ?tab=<name> (param configurable) or the first tab. Fires 'gv:tabchange' on the container. */
    initTabs: function (root) {
      var groups = (root || document).querySelectorAll('[data-tabs]');
      Array.prototype.forEach.call(groups, function (g) {
        if (g.__gvTabs) return;
        g.__gvTabs = true;
        var tabs = g.querySelectorAll('[data-tab]');
        var panels = g.querySelectorAll('[data-panel]');
        function show(name, silent) {
          Array.prototype.forEach.call(tabs, function (t) {
            var on = t.getAttribute('data-tab') === name;
            t.classList.toggle('is-active', on);
            t.setAttribute('aria-selected', on ? 'true' : 'false');
          });
          Array.prototype.forEach.call(panels, function (p) {
            p.hidden = p.getAttribute('data-panel') !== name;
          });
          if (!silent) g.dispatchEvent(new CustomEvent('gv:tabchange', { detail: { tab: name }, bubbles: true }));
        }
        Array.prototype.forEach.call(tabs, function (t) {
          t.setAttribute('role', 'tab');
          t.addEventListener('click', function () { show(t.getAttribute('data-tab')); });
        });
        var param = g.getAttribute('data-tabs-param') || 'tab';
        var want = new URLSearchParams(location.search).get(param);
        var names = Array.prototype.map.call(tabs, function (t) { return t.getAttribute('data-tab'); });
        show(names.indexOf(want) > -1 ? want : names[0], true);
        g.__gvShow = show;
      });
    }
  };

  /* ---------- chrome (header + nav) ---------- */
  function currentFile() {
    var p = location.pathname.split('/').pop();
    return p || 'index.html';
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  function buildHeader(user) {
    var d = document.body.dataset;
    var h = document.createElement('header');
    h.className = 'app-header';
    var left;
    if (d.header === 'back') {
      left =
        '<div class="brand"><a class="back-btn" href="' + esc(d.back || Auth.home(user)) + '" aria-label="Kembali">' +
        '<span class="icon" data-icon="arrow_back_ios_new"></span></a>' +
        '<div class="brand-text"><h1 class="brand-name">' + esc(d.title || '') + '</h1>' +
        '<span class="brand-sub">' + esc(d.subtitle || '') + '</span></div></div>';
    } else {
      left =
        '<a class="brand" href="' + esc(Auth.home(user)) + '" aria-label="Ke beranda">' +
        '<span class="brand-logo"><span class="icon icon-bold" data-icon="sports_volleyball"></span></span>' +
        '<span class="brand-text"><span class="brand-name">' + esc(user.clubName || CLUB) + '</span>' +
        '<span class="brand-sub">' + ROLE_LABEL[user.role] + ' • ' + esc(user.name) + '</span></span></a>';
    }
    var right = '';
    if (d.logout === 'on') right += '<button type="button" class="pill-btn" data-action="logout">Keluar</button>';
    if (d.chip) right += '<span class="chip-outline">' + esc(d.chip) + '</span>';
    if (d.bell !== 'off' && d.header !== 'back') {
      right += '<a class="icon-btn" href="notifikasi.html" aria-label="Notifikasi">' +
        '<span class="icon" data-icon="notifications"></span>' +
        '<span class="badge-count" data-notif-badge>0</span></a>';
    }
    h.innerHTML = left + '<div class="header-actions">' + right + '</div>';
    return h;
  }

  function buildNav(user) {
    var items = NAV[user.role] || [];
    var active = document.body.dataset.page;
    var n = document.createElement('nav');
    n.className = 'app-nav';
    n.setAttribute('aria-label', 'Navigasi utama');
    n.innerHTML = items.map(function (it) {
      var on = it.id === active;
      return '<a class="nav-item' + (on ? ' is-active' : '') + '" href="' + it.href + '"' + (on ? ' aria-current="page"' : '') + '>' +
        '<span class="icon' + (on ? ' icon-fill' : '') + '" data-icon="' + it.icon + '"></span><span>' + esc(it.label) + '</span></a>';
    }).join('');
    return n;
  }

  function guard() {
    var need = document.body.dataset.role; // admin | pelatih | atlet | any | (none = public)
    if (!need) return Auth.user();
    var user = Auth.user();
    if (!user) {
      location.replace('index.html?next=' + encodeURIComponent(currentFile() + location.search));
      return null;
    }
    if (need !== 'any' && user.role !== need) { location.replace(user.home); return null; }
    return user;
  }

  function init() {
    var user = guard();
    if (document.body.dataset.role && !user) return;
    if (user && document.body.dataset.role) {
      document.body.insertBefore(buildHeader(user), document.body.firstChild);
      document.body.appendChild(buildNav(user));
      Notifs.paintBadge();
    }
    UI.icons();
    UI.initTabs();

    document.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-action],[data-toast]') : null;
      if (!t) return;
      if (t.getAttribute('data-action') === 'logout') {
        e.preventDefault();
        Auth.logout();
        location.href = 'index.html?logout=1';
        return;
      }
      if (t.hasAttribute('data-toast')) { e.preventDefault(); UI.toast(t.getAttribute('data-toast')); }
    });

    if (window.MutationObserver) {
      new MutationObserver(function (muts) {
        muts.forEach(function (m) {
          Array.prototype.forEach.call(m.addedNodes, function (n) {
            if (n.nodeType === 1) { UI.icons(n); if (n.hasAttribute && n.hasAttribute('data-icon')) UI.icons(n.parentNode); }
          });
        });
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  window.GV = { API: API, Store: Store, Auth: Auth, Notifs: Notifs, UI: UI, NAV: NAV, CLUB: CLUB, ROLE_LABEL: ROLE_LABEL };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
