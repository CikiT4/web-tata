/* Admin — Iuran & Kas Klub: tagihan (dues_bills/payments) dan buku kas (cash_transactions) dari PostgreSQL */
(function () {
  'use strict';
  var G = window.GV, B = window.Bills, API = G.API;
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function $(id) { return document.getElementById(id); }

  function renderSummary(d) {
    var s = d.saldo || { balance: 0, in: 0, out: 0 };
    $('saldo').textContent = B.rupiah(s.balance);
    $('inc').textContent = '+' + B.rupiah(s.in);
    $('exp').textContent = '-' + B.rupiah(s.out);
  }
  function renderBreakdown() {
    var c = B.clubBreakdown();
    $('breakdown').innerHTML = '<div class="sb-ok"><b>' + c.ok + '</b><span>Lunas</span></div><div class="sb-wait"><b>' + c.wait + '</b><span>Menunggu</span></div><div class="sb-late"><b>' + c.late + '</b><span>Menunggak</span></div>';
  }
  function renderBills() {
    var order = { pending: 0, late: 1, unpaid: 2, paid: 3 };
    var items = B.all().filter(function (b) { return b.status !== 'paid'; }).sort(function (a, b) { return order[a.status] - order[b.status]; });
    $('bill-list').innerHTML = items.map(function (b) {
      var foot = b.status === 'pending'
        ? '<button type="button" class="btn btn-primary" data-verify="' + b.id + '">Verifikasi Bayar</button>'
        : '<button type="button" class="btn btn-secondary" data-remind="' + b.id + '">Kirim Pengingat</button>';
      var sub = b.status === 'pending' ? esc(b.kind) + ' • ' + esc((b.payments[b.payments.length - 1] || {}).method || 'transfer') + ' • bukti ' + esc((b.payments[b.payments.length - 1] || {}).proof || '-') : esc(b.kind) + ' • ' + esc(b.note);
      return '<article class="card bill-card"><div class="bill-head"><div class="stack"><h2 class="h3">' + esc(b.athlete) + '</h2><p class="sub">' + sub + '</p></div>' +
        '<span class="badge ' + B.STATUS_BADGE[b.status] + '">' + B.STATUS_LABEL[b.status] + '</span></div>' +
        '<div class="summary-row"><span class="bill-amount">' + B.rupiah(b.amount) + '</span><span class="mono muted" style="font-size:12px;line-height:16px">' + esc(b.inv) + '</span></div>' +
        '<div class="bill-foot">' + foot + '</div></article>';
    }).join('') || '<p class="empty">Semua tagihan sudah lunas.</p>';
  }
  function renderLedger(d) {
    $('ledger').innerHTML = d.cash.map(function (r) {
      var inn = r.type === 'masuk';
      return '<div class="list-item"><div class="stack" style="gap:4px"><span class="title">' + esc(r.description || r.category) + '</span><span class="meta">' + esc(r.date) + ' • ' + esc(r.category) + '</span></div>' +
        '<b class="' + (inn ? 'ledger-pos' : 'ledger-neg') + '">' + (inn ? '+' : '-') + B.rupiah(r.amount) + '</b></div>';
    }).join('') || '<p class="empty">Belum ada transaksi kas.</p>';
  }
  function renderAll() {
    var d = API.data();
    if (!d) { $('bill-list').innerHTML = '<p class="empty">Data tidak bisa dimuat. Pastikan server dan database aktif.</p>'; return; }
    renderSummary(d); renderBreakdown(); renderBills(); renderLedger(d); G.UI.icons();
  }

  $('bill-list').addEventListener('click', function (e) {
    var v = e.target.closest('[data-verify]'), r = e.target.closest('[data-remind]');
    if (v) {
      var b = B.get(v.getAttribute('data-verify'));
      var res = B.setStatus(b.id, 'paid');
      if (!res.ok) { G.UI.toast(res.error); return; }
      renderAll(); G.UI.toast('Pembayaran ' + b.athlete + ' diverifikasi dan masuk ke kas.');
    } else if (r) {
      var res2 = B.remind(r.getAttribute('data-remind'));
      G.UI.toast(res2.ok ? 'Pengingat dikirim ke ' + res2.body.name + '.' : res2.error);
    }
  });

  $('add-cash').addEventListener('click', function () {
    G.UI.sheet({
      title: 'Catat Kas',
      html: '<div class="field"><label class="label" for="c-type">Jenis</label><select class="select" id="c-type"><option value="masuk">Pemasukan</option><option value="keluar">Pengeluaran</option></select></div>' +
        '<div class="field"><label class="label" for="c-cat">Kategori</label><input class="input" id="c-cat" placeholder="Mis. Sewa Lapangan"></div>' +
        '<div class="field"><label class="label" for="c-title">Keterangan</label><input class="input" id="c-title"></div>' +
        '<div class="field"><label class="label" for="c-amt">Nominal (Rp)</label><input class="input" id="c-amt" type="number" min="1" inputmode="numeric"></div>',
      confirmLabel: 'Simpan',
      onConfirm: function (s) {
        var r = API.post('/api/cash', { type: s.querySelector('#c-type').value, category: s.querySelector('#c-cat').value, description: s.querySelector('#c-title').value, amount: s.querySelector('#c-amt').value });
        if (!r.ok) { G.UI.toast(r.error); return false; }
        renderAll(); G.UI.toast('Kas dicatat.');
      }
    });
  });

  renderAll();
})();
