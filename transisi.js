/* Transisi halus saat dashboard berpindah dari satu kecamatan ke kecamatan berikutnya.
   Dimuat SEBELUM publik.js. Tidak mengubah logika publik.js: hanya memantau
   perubahan isi #judul dan #isi.
   Urutan: tampilan lama memudar pelan ke atas -> judul kecamatan baru meluncur dari kiri
   -> kartu desa muncul satu per satu (berurutan) dari bawah.
   Pembaruan data biasa pada kecamatan yang sama tidak dianimasikan. */
(function () {
  'use strict';
  var judul = document.getElementById('judul');
  var isi = document.getElementById('isi');
  if (!judul || !isi || !Element.prototype.animate) return;

  var KELUAR = 600;      // ms, tampilan lama memudar
  var MASUK = 900;       // ms, tampilan baru muncul
  var JEDA_JUDUL = 280;  // ms, judul baru mulai setelah lama mulai pudar
  var JEDA_KARTU = 480;  // ms, kartu pertama mulai
  var SELANG = 140;      // ms, jarak antar kartu
  var EASE_OUT = 'cubic-bezier(.16,1,.3,1)';  // melambat lembut di akhir
  var EASE_IO = 'cubic-bezier(.4,0,.2,1)';

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var desc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  var antrian = null;

  // Kunci kecamatan = teks judul (h2); perubahan angka kecil tidak dianggap pindah
  function kunci(html) {
    var t = document.createElement('template');
    t.innerHTML = html;
    var h = t.content.querySelector('h1,h2,h3');
    return (h ? h.textContent : t.content.textContent || '').replace(/\s+/g, ' ').trim();
  }
  var kunciTerakhir = kunci(desc.get.call(judul));

  function salin(el, jenis) {
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    var g = el.cloneNode(true);
    g.removeAttribute('id');
    g.className = (g.className ? g.className + ' ' : '') + 'ghost-pindah';
    g.setAttribute('aria-hidden', 'true');
    var s = g.style;
    s.position = 'fixed'; s.left = r.left + 'px'; s.top = r.top + 'px';
    s.width = r.width + 'px'; s.height = r.height + 'px';
    s.margin = '0'; s.maxWidth = 'none'; s.flex = 'none';
    s.overflow = 'hidden'; s.zIndex = '50'; s.boxSizing = 'border-box';
    if (jenis === 'judul') s.padding = getComputedStyle(el).padding;
    return { el: el, jenis: jenis, g: g, gulir: el.scrollTop };
  }

  function selesai() {
    var a = antrian; antrian = null;
    if (!a || !a.ganti || reduce) return;
    a.item.forEach(function (it) {
      // 1) tampilan lama: memudar pelan sambil naik sedikit
      document.body.appendChild(it.g);
      if (it.jenis === 'isi') it.g.scrollTop = it.gulir;
      var keluar = it.g.animate(
        [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-12px)' }],
        { duration: KELUAR, easing: EASE_IO, fill: 'forwards' });
      keluar.onfinish = function () { it.g.remove(); };
      setTimeout(function () { it.g.remove(); }, KELUAR + 300);

      if (it.jenis === 'judul') {
        // 2) judul kecamatan: meluncur dari kiri
        it.el.animate(
          [{ opacity: 0, transform: 'translateX(-28px)' }, { opacity: 1, transform: 'none' }],
          { duration: MASUK, delay: JEDA_JUDUL, easing: EASE_OUT, fill: 'backwards' });
      } else {
        // 3) wadah hanya memudar; kartu desa muncul berurutan
        it.el.animate([{ opacity: 0 }, { opacity: 1 }],
          { duration: MASUK * 0.6, delay: JEDA_KARTU - 80, easing: 'ease-out', fill: 'backwards' });
        var kartu = it.el.querySelectorAll('.grid > .kartu');
        Array.prototype.forEach.call(kartu, function (k, i) {
          k.animate(
            [{ opacity: 0, transform: 'translateY(26px) scale(.97)' }, { opacity: 1, transform: 'none' }],
            { duration: MASUK, delay: JEDA_KARTU + i * SELANG, easing: EASE_OUT, fill: 'backwards' });
        });
      }
    });
    isi.scrollTop = 0; // kecamatan baru selalu mulai dari atas
  }

  function pasang(el, jenis) {
    Object.defineProperty(el, 'innerHTML', {
      configurable: true,
      get: function () { return desc.get.call(el); },
      set: function (v) {
        v = String(v);
        if (!antrian) { antrian = { item: [], ada: {}, ganti: false }; Promise.resolve().then(selesai); }
        if (!antrian.ada[jenis]) {
          antrian.ada[jenis] = true;
          var s = salin(el, jenis);          // foto tampilan lama sebelum diganti
          if (s) antrian.item.push(s);
        }
        if (jenis === 'judul') {
          var k = kunci(v);
          if (k !== kunciTerakhir) antrian.ganti = true;
          kunciTerakhir = k;
        }
        desc.set.call(el, v);
      }
    });
  }

  pasang(judul, 'judul');
  pasang(isi, 'isi');
})();
