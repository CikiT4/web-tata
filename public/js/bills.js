/* Adapter iuran: membungkus data tagihan dari server (tabel dues_bills + payments).
   Status UI: unpaid | pending | paid | late.  (DB 'sebagian' ditampilkan sebagai unpaid dengan sisa tagihan)
   Alur: atlet unggah bukti -> payments (MENUNGGU) -> admin verifikasi -> lunas + masuk kas. */
(function () {
  'use strict';
  var API = window.GVAPI;
  var STATUS_LABEL = { unpaid: 'Belum Bayar', pending: 'Menunggu', paid: 'Lunas', late: 'Menunggak' };
  var STATUS_BADGE = { unpaid: 'badge-warning', pending: 'badge-warning', paid: 'badge-success', late: 'badge-error' };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  function rupiah(n) { return 'Rp ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function niceDate(iso) { // 2026-11-10 -> 10 Nov 2026
    var p = String(iso || '').split('-');
    return p.length === 3 ? parseInt(p[2], 10) + ' ' + MONTHS[parseInt(p[1], 10) - 1] + ' ' + p[0] : '';
  }
  function nicePeriod(label) { // 2026-11 -> Nov 2026
    var m = /^(\d{4})-(\d{2})$/.exec(label || '');
    return m ? MONTHS[parseInt(m[2], 10) - 1] + ' ' + m[1] : (label || '');
  }

  function adapt(b) {
    var status = b.uiStatus === 'partial' ? 'unpaid' : b.uiStatus;
    var last = b.payments.length ? b.payments[b.payments.length - 1] : null;
    var note;
    if (status === 'paid') note = 'Lunas' + (last ? ' ' + niceDate(last.date) : '');
    else if (status === 'pending') note = last && last.method ? 'Transfer menunggu verifikasi' : 'Menunggu verifikasi';
    else note = 'Jatuh tempo ' + niceDate(b.dueDate) + (b.uiStatus === 'partial' ? ' • sisa ' + rupiah(b.remaining) : '');
    return {
      id: b.billId, athleteId: b.memberId, athlete: b.memberName,
      title: (b.period && /^\d{4}-\d{2}$/.test(b.period) ? b.duesName + ' ' + nicePeriod(b.period) : b.duesName),
      kind: b.duesName, note: note, amount: b.remaining > 0 && b.uiStatus !== 'paid' ? b.remaining : b.amount,
      fullAmount: b.amount, inv: '#INV-' + String(b.billId).padStart(3, '0'), status: status,
      dueDate: b.dueDate, payments: b.payments
    };
  }

  function all() {
    var d = API.data();
    return d ? d.bills.map(adapt) : [];
  }
  function find(id) { return all().filter(function (b) { return String(b.id) === String(id); })[0] || null; }

  window.Bills = {
    STATUS_LABEL: STATUS_LABEL,
    STATUS_BADGE: STATUS_BADGE,
    rupiah: rupiah,
    niceDate: niceDate,
    all: all,
    get: find,
    /* Snapshot server sudah dibatasi per role (atlet hanya melihat tagihan miliknya),
       jadi argumen diabaikan dan seluruh tagihan di snapshot dikembalikan. */
    byAthlete: function () { return all(); },
    /* 'pending' = atlet kirim bukti ; 'paid' = admin verifikasi. extra.proof = nama berkas, extra.method */
    setStatus: function (id, status, extra) {
      var r;
      if (status === 'pending') {
        r = API.post('/api/bills/' + id + '/payments', { proof: extra && extra.proof, method: extra && extra.method });
      } else if (status === 'paid') {
        var b = find(id);
        var p = b && b.payments.filter(function (x) { return x.pending; })[0];
        if (!p) return { ok: false, error: 'Tidak ada bukti yang menunggu verifikasi.' };
        r = API.post('/api/payments/' + p.paymentId + '/verify', {});
      } else {
        return { ok: false, error: 'Status tidak didukung.' };
      }
      return r;
    },
    remind: function (id) { return API.post('/api/bills/' + id + '/remind', {}); },
    counts: function (items) {
      var c = { unpaid: 0, pending: 0, paid: 0, late: 0 };
      (items || all()).forEach(function (b) { c[b.status] = (c[b.status] || 0) + 1; });
      return c;
    },
    /* ringkasan klub untuk admin-keuangan */
    clubBreakdown: function () {
      var c = window.Bills.counts();
      return { ok: c.paid, wait: c.pending + c.unpaid, late: c.late };
    },
    outstanding: function (items) {
      return (items || all()).filter(function (b) { return b.status !== 'paid'; })
        .reduce(function (sum, b) { return sum + b.amount; }, 0);
    },
    reset: function () { API.reset(); }
  };
})();
