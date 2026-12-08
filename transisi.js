/* Transisi halus saat dashboard berpindah dari satu kecamatan ke kecamatan berikutnya.
   Dimuat SEBELUM publik.js. Tidak mengubah logika publik.js: hanya memantau
   perubahan isi #judul dan #isi, lalu melakukan crossfade (tampilan lama memudar
   naik, tampilan baru muncul pelan dari bawah). Pembaruan data biasa pada
   kecamatan yang sama tidak dianimasikan. */
(function () {
  'use strict';
  var judul = document.getElementById('judul');
  var isi = document.getElementById('isi');
  if (!judul || !isi || !Element.prototype.animate) return;

  var KELUAR = 450, MASUK = 700;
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
      document.body.appendChild(it.g);
      if (it.jenis === 'isi') it.g.scrollTop = it.gulir;
      var keluar = it.g.animate(
        [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }],
        { duration: KELUAR, easing: 'ease-in', fill: 'forwards' });
      keluar.onfinish = function () { it.g.remove(); };
      setTimeout(function () { it.g.remove(); }, KELUAR + 300);
      it.el.animate(
        [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
        { duration: MASUK, delay: Math.round(KELUAR * 0.6), easing: 'cubic-bezier(.22,.8,.28,1)', fill: 'backwards' });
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
