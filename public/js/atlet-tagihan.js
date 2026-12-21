/* Atlet — Semua Tagihan: dari PostgreSQL. Unggah bukti -> payments (menunggu) -> admin verifikasi. */
(function () {
  'use strict';
  var G = window.GV, B = window.Bills;
  var filter = new URLSearchParams(location.search).get('filter');
  filter = filter === 'lunas' ? 'paid' : filter === 'belum' ? 'unpaid' : 'all';

  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function card(b) {
    var foot = '';
    if (b.status === 'unpaid' || b.status === 'late') foot = '<div class="bill-foot"><button type="button" class="btn btn-primary" data-pay="' + b.id + '">Konfirmasi Transfer</button></div>';
    else if (b.status === 'pending') foot = '<div class="bill-foot"><button type="button" class="btn btn-secondary" disabled>Menunggu verifikasi admin</button></div>';
    return '<article class="card bill-card' + (foot ? '' : ' is-compact') + '"><div class="bill-head"><div class="stack"><h2 class="h3">' + esc(b.title) + '</h2>' +
      '<p class="sub">Jenis: ' + esc(b.kind) + ' • ' + esc(b.note) + '</p></div><span class="badge ' + B.STATUS_BADGE[b.status] + '">' + B.STATUS_LABEL[b.status] + '</span></div>' +
      '<div class="summary-row"><span class="bill-amount">' + B.rupiah(b.amount) + '</span><span class="mono muted" style="font-size:12px;line-height:16px">' + esc(b.inv) + '</span></div>' + foot + '</article>';
  }

  function render() {
    var all = B.all();
    var open = all.filter(function (b) { return b.status !== 'paid'; });
    document.getElementById('total').textContent = B.rupiah(B.outstanding(all));
    document.getElementById('active-badge').textContent = open.length + ' Tagihan Aktif';
    document.getElementById('f-all').textContent = 'Semua (' + all.length + ')';
    document.getElementById('f-unpaid').textContent = 'Belum Bayar (' + open.length + ')';
    document.getElementById('f-paid').textContent = 'Lunas (' + (all.length - open.length) + ')';
    Array.prototype.forEach.call(document.querySelectorAll('[data-filter]'), function (b) { b.classList.toggle('is-active', b.getAttribute('data-filter') === filter); });
    var list = all.filter(function (b) { return filter === 'all' || (filter === 'paid' ? b.status === 'paid' : b.status !== 'paid'); });
    document.getElementById('bill-list').innerHTML = list.length ? list.map(card).join('') : '<p class="empty">Tidak ada tagihan pada filter ini.</p>';
  }

  var me = G.Auth.user();
  if (me) {
    var sub = document.querySelector('.brand-sub');
    if (sub) sub.textContent = me.name + ' • #' + (me.number || '-') + ' ' + (me.teamName || '');
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-filter]'), function (b) {
    b.addEventListener('click', function () { filter = b.getAttribute('data-filter'); render(); });
  });

  document.getElementById('bill-list').addEventListener('click', function (e) {
    var p = e.target.closest('[data-pay]');
    if (!p) return;
    var bill = B.get(p.getAttribute('data-pay'));
    G.UI.sheet({
      title: 'Konfirmasi Transfer',
      html: '<p class="sub">' + esc(bill.title) + ' • ' + B.rupiah(bill.amount) + ' (' + esc(bill.inv) + ')</p>' +
        '<div class="field"><label class="label" for="pay-method">Metode</label><select class="select" id="pay-method"><option value="transfer">Transfer bank</option><option value="qris">QRIS</option><option value="tunai">Tunai</option></select></div>' +
        '<div class="field"><label class="label" for="pay-file">Bukti pembayaran</label><input class="input" id="pay-file" type="file" accept="image/*,application/pdf"></div>',
      confirmLabel: 'Kirim Bukti',
      onConfirm: function (s) {
        var f = s.querySelector('#pay-file').files[0];
        if (!f) { G.UI.toast('Pilih berkas bukti pembayaran terlebih dahulu.'); return false; }
        var r = B.setStatus(bill.id, 'pending', { proof: f.name, method: s.querySelector('#pay-method').value });
        if (!r.ok) { G.UI.toast(r.error); return false; }
        render(); G.UI.toast('Bukti terkirim. Menunggu verifikasi admin.');
      }
    });
  });

  render();
})();
