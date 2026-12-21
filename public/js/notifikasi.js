/* Notifikasi — one page for all three roles, data comes from GV.Notifs */
(function () {
  'use strict';
  var G = window.GV;
  var user = G.Auth.user();
  if (!user) return; // app.js already redirected to login
  var role = user.role;
  var filter = 'all';

  var listEl = document.getElementById('notif-list');
  var unreadLabel = document.getElementById('unread-label');
  var filterUnread = document.getElementById('filter-unread');
  var markAll = document.getElementById('mark-all');
  document.getElementById('notif-sub').textContent = G.Notifs.subtitle(role);

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  function card(n, unread) {
    return '<a class="notif-card' + (unread ? ' is-unread' : '') + '" href="' + esc(n.href) + '" data-id="' + n.id + '">' +
      '<span class="notif-top"><span class="notif-cat">' + esc(n.cat) + (unread ? '&nbsp; •' : '') + '</span>' +
      '<span class="notif-time">' + esc(n.time) + '</span></span>' +
      '<span class="notif-title">' + esc(n.title) + '</span>' +
      '<span class="notif-body">' + n.lines.map(esc).join('<br>') + '</span></a>';
  }

  function render() {
    var items = G.Notifs.list(role);
    var count = G.Notifs.unreadCount(role);
    unreadLabel.textContent = count + ' belum dibaca';
    filterUnread.textContent = 'Belum dibaca (' + count + ')';
    markAll.classList.toggle('hidden', count === 0);

    var groups = {};
    var order = [];
    items.forEach(function (n) {
      var unread = G.Notifs.isUnread(role, n);
      if (filter === 'unread' && !unread) return;
      if (!groups[n.group]) { groups[n.group] = []; order.push(n.group); }
      groups[n.group].push(card(n, unread));
    });

    if (!order.length) {
      listEl.innerHTML = '<p class="notif-empty">Semua notifikasi sudah dibaca.</p>';
      return;
    }
    listEl.innerHTML = order.map(function (g) {
      return '<section class="notif-group"><h2 class="notif-group-title">' + esc(g) + '</h2>' + groups[g].join('') + '</section>';
    }).join('');
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-filter]'), function (b) {
    b.addEventListener('click', function () {
      filter = b.getAttribute('data-filter');
      Array.prototype.forEach.call(document.querySelectorAll('[data-filter]'), function (x) {
        var on = x === b;
        x.classList.toggle('is-active', on);
        x.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      render();
    });
  });

  markAll.addEventListener('click', function () {
    G.Notifs.markAll(role);
    render();
    G.UI.toast('Semua notifikasi ditandai sudah dibaca.');
  });

  // opening a notification marks it as read and goes to the related page
  listEl.addEventListener('click', function (e) {
    var a = e.target.closest('.notif-card');
    if (a) G.Notifs.markRead(role, a.getAttribute('data-id'));
  });

  render();
})();
