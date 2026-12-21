/* Klien API ke server Express (PostgreSQL).
   Memakai XMLHttpRequest sinkron agar halaman lama (yang membaca data langsung saat dimuat)
   tetap sederhana. Cukup untuk aplikasi demo/kelas; ganti ke fetch async bila dipakai skala besar. */
(function () {
  'use strict';
  var cache = null;

  function call(method, url, body) {
    var x = new XMLHttpRequest();
    var parsed = {};
    try {
      x.open(method, url, false);
      x.setRequestHeader('Accept', 'application/json');
      if (body !== undefined) x.setRequestHeader('Content-Type', 'application/json');
      x.send(body === undefined ? null : JSON.stringify(body));
      try { parsed = JSON.parse(x.responseText) || {}; } catch (e) { parsed = {}; }
    } catch (e) {
      return { ok: false, status: 0, body: {}, error: 'Server tidak bisa dihubungi. Jalankan "npm start" lalu buka http://localhost:3000.' };
    }
    var ok = x.status >= 200 && x.status < 300;
    return { ok: ok, status: x.status, body: parsed, error: ok ? '' : (parsed.error || 'Permintaan gagal (' + x.status + ').') };
  }

  window.GVAPI = {
    get: function (url) { return call('GET', url); },
    post: function (url, body) {
      var r = call('POST', url, body === undefined ? {} : body);
      cache = null; // data berubah -> ambil ulang pada pembacaan berikutnya
      return r;
    },
    /* Snapshot data sesuai role pengguna yang sedang masuk (di-cache selama halaman terbuka) */
    data: function (refresh) {
      if (!cache || refresh) {
        var r = call('GET', '/api/data');
        cache = r.status === 200 ? r.body : null;
      }
      return cache;
    },
    reset: function () { cache = null; }
  };
})();
