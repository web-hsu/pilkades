// Dashboard publik: hanya baca, diperbarui otomatis tiap 60 detik.
let D = null;
const isi = document.querySelector('#isi');
const waktu = document.querySelector('#waktu');
const berita = document.querySelector('#berita');
const jalan = document.querySelector('#jalan'); // pembungkus yang bergerak (waktu + berita)
const judul = document.querySelector('#judul');

// Ikon (garis/isi putih) untuk kotak ringkasan dan judul kecamatan
const svg = (isiIkon) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${isiIkon}</svg>`;
const IKON = {
  kecamatan: svg('<path d="M12 2 2 7v2h20V7zM4 10h3v8H4zm6.5 0h3v8h-3zM17 10h3v8h-3zM2 19h20v3H2z"/>'),
  desa: svg('<path d="M12 3 1.5 12H5v9h5v-6h4v6h5v-9h3.5z"/>'),
  calon: svg('<circle cx="12" cy="7" r="3.5"/><circle cx="4.5" cy="9.5" r="2.5"/><circle cx="19.5" cy="9.5" r="2.5"/><path d="M6 20c0-4 2.5-7 6-7s6 3 6 7zM0 18c0-3 2-5 4.500-5q1 0 2 .5Q4.500 15.500 4.500 18zm24 0c0-3-2-5-4.500-5q-1 0-2 .5 2 2 2 4.500z"/>'),
  suara: svg('<path d="m8 2 9 3-2.500 7h-8zM3 11h3v3h12v-3h3v11H3z"/>'),
  lokasi: svg('<path d="M12 2a8 8 0 0 0-8 8c0 6 8 12 8 12s8-6 8-12a8 8 0 0 0-8-8zm0 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6z"/>')
};

// Empat kotak ringkasan di bawah header
function tampilRingkasan() {
  const semua = D.desa.map(dataDesa);
  // jumlah calon dihitung dari baris calon pada kartu semua desa
  const t = document.createElement('template');
  t.innerHTML = semua.map((x) => kartuDesa(x, true)).join('');
  const calon = t.content.querySelectorAll('.calon').length;
  const masuk = semua.filter((x) => x.lengkap).length; // desa selesai: semua TPS masuk / data langsung
  const persenDesa = (semua.length ? (masuk / semua.length) * 100 : 0)
    .toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  document.querySelector('#ringkasan').innerHTML = [
    ['kecamatan', 'Kecamatan', angkaID(kecPeserta().length)],
    ['desa', 'Desa Pilkades', angkaID(semua.length)],
    ['calon', 'Calon Kades', angkaID(calon)],
    ['suara', 'Desa Selesai', persenDesa + '%']
  ].map(([ikon, label, nilai]) =>
    `<div class="stat"><div class="bulat">${IKON[ikon]}</div><div><span>${label}</span><b>${nilai}</b></div></div>`
  ).join('');
}

// Teks berjalan: satu berita per desa, yang terbaru lebih dulu
function perbaruiBerita() {
  const daftar = D.desa.map(dataDesa).filter((x) => x.masuk)
    .sort((a, b) => String(b.waktu).localeCompare(String(a.waktu)));
  const teks = daftar.map((x) => {
    const awal = `Desa ${x.d.nama}${x.d.jenis === 'PAW' ? ' (PAW)' : ''}, Kec. ${x.kec}: `;
    if (!x.teratas.length) return awal + 'belum ada suara sah';
    const n = x.teratas[0].n;
    const nama = x.teratas.map((t) => t.nama).join(' dan ');
    const kata = x.teratas.length > 1 ? 'seri' : x.lengkap ? 'memperoleh suara terbanyak' : 'unggul sementara';
    return `${awal}${nama} ${kata}, ${angkaID(n)} suara (${persen(n, x.total)}%)`;
  }).join('   ●   ') || 'Menunggu suara pertama masuk';
  if (berita.textContent === teks) return; // agar animasi tidak mengulang dari awal
  berita.textContent = teks;
  jalan.style.animationDuration = Math.max(15, teks.length / 7) + 's';
}

// Hasil per kecamatan tampil per tiga desa, bergeser ke samping seperti teks berjalan.
// Setelah semua desa tampil, pindah ke kecamatan berikutnya.
let kecAktif = null;
let halaman = 0; // kelompok desa yang sedang tampil, mulai dari 0
let menuBuka = false; // daftar kecamatan sedang terbuka: pergantian otomatis & pembaruan tampilan ditahan

const LAMA_TAMPIL = 8;     // detik tiap kelompok desa diam di layar
const LAMA_GESER = 700;    // milidetik gerakan geser (keluar, lalu masuk)
const JEDA_TRANSISI = 2.5; // detik menunggu animasi pergantian kecamatan (transisi.js) selesai
const layarHP = matchMedia('(max-width:700px)');
const perHalaman = () => (layarHP.matches ? 1 : 3); // di HP satu desa agar tetap terbaca

const kecPeserta = () => D.kecamatan.filter((k) => D.desa.some((d) => d.kecId === k.id));
const desaKec = (id) => D.desa.filter((d) => d.kecId === id);
const jumlahHalaman = (id) => Math.ceil(desaKec(id).length / perHalaman());

function tampilKecamatan() {
  const daftar = kecPeserta();
  if (!daftar.length) {
    judul.innerHTML = '';
    isi.innerHTML = '<div class="kartu">Belum ada data.</div>';
    return;
  }
  const i = Math.max(0, daftar.findIndex((k) => k.id === kecAktif));
  const k = daftar[i];
  kecAktif = k.id;
  const desa = desaKec(k.id);
  halaman = Math.min(halaman, jumlahHalaman(k.id) - 1);
  const awal = halaman * perHalaman();
  const tampil = desa.slice(awal, awal + perHalaman());
  const urutan = tampil.length > 1 ? `${awal + 1}\u2013${awal + tampil.length}` : awal + 1;
  const menu = daftar.map((x) => `<button type="button" role="option" data-pilih="${esc(x.id)}" class="${x.id === k.id ? 'aktif' : ''}">${esc(x.nama)}</button>`).join('');
  const navKec = daftar.length > 1
    ? `<span class="nav-kec"><button type="button" data-kec="-1" aria-label="Kecamatan sebelumnya" title="Kecamatan sebelumnya">&lsaquo;</button><button type="button" data-kec="1" aria-label="Kecamatan berikutnya" title="Kecamatan berikutnya">&rsaquo;</button></span>` : '';
  menuBuka = false;
  judul.innerHTML = `<div class="judul-kec">${IKON.lokasi}
    <h2><button type="button" class="nama-kec" data-menu aria-haspopup="listbox" aria-expanded="false"><span>${esc(k.nama)}</span><i aria-hidden="true">&#9662;</i></button></h2>
    ${navKec}
    <span class="nav-desa"><button type="button" data-geser="-1" aria-label="Desa sebelumnya">&lsaquo;</button><span class="urutan">Desa ${urutan} dari ${desa.length}</span><button type="button" data-geser="1" aria-label="Desa berikutnya">&rsaquo;</button></span></div>
    <div class="menu-kec" id="menuKec" role="listbox" hidden>${menu}</div>`;
  isi.innerHTML = `
    <div class="grid">${tampil.map((d) => kartuDesa(dataDesa(d), true)).join('')}</div>`;
  sesuaikanSkala();
}

// Kelompok desa yang tampil harus muat utuh dalam satu layar. Bila perlu diperkecil (skala).
const SKALA_MIN = 0.4;
const LEBAR_KARTU_MIN = 330; // piksel, agar nama calon tidak berdesakan
function sesuaikanSkala() {
  const grid = isi.querySelector('.grid');
  if (!grid) return;
  grid.style.transform = grid.style.width = grid.style.marginBottom = '';
  const kartu = grid.querySelector(':scope > .kartu');
  if (!kartu || !isi.clientHeight) return;
  const cs = getComputedStyle(isi);
  const tersedia = isi.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  let s = 1;
  while (s > SKALA_MIN && (grid.offsetHeight * s > tersedia || kartu.offsetWidth < LEBAR_KARTU_MIN)) {
    s = Math.max(SKALA_MIN, Math.floor((s - 0.025) * 1000) / 1000);
    grid.style.width = (100 / s) + '%';
  }
  if (s >= 1) return;
  grid.style.transformOrigin = '0 0';
  grid.style.transform = `scale(${s})`;
  grid.style.marginBottom = -grid.offsetHeight * (1 - s) + 'px';
}
let ukuranLama = innerHeight + 'x' + innerWidth;
addEventListener('resize', () => {
  const u = innerHeight + 'x' + innerWidth;
  if (u !== ukuranLama) { ukuranLama = u; if (D) tampilKecamatan(); }
});

let tayang = -JEDA_TRANSISI, sebelumnya = 0, disentuh = false, bergeser = false;
const kurangiGerak = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Pergantian tampilan (kelompok desa maupun kecamatan) memakai gerakan yang sama:
// tampilan lama keluar ke kiri, tampilan baru masuk dari kanan (arah -1 = kebalikannya, untuk geser mundur).
// Pada pergantian kecamatan, judul ikut bergeser bersama kartu desa.
function geser(ganti, denganJudul, arah = 1) {
  if (kurangiGerak || !isi.animate) { ganti(); tayang = 0; return; }
  bergeser = true;
  const target = denganJudul ? [judul, isi] : [isi];
  const KELUAR = [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-100 * arah}vw)`, opacity: 0 }];
  const MASUK = [{ transform: `translateX(${100 * arah}vw)`, opacity: 0 }, { transform: 'none', opacity: 1 }];
  const keluar = target.map((el) => el.animate(KELUAR, { duration: LAMA_GESER, easing: 'ease-in', fill: 'forwards' }));
  keluar[0].onfinish = () => {
    ganti();
    keluar.forEach((a) => a.cancel());
    const masuk = target.map((el) => el.animate(MASUK, { duration: LAMA_GESER, easing: 'ease-out' }));
    masuk[0].onfinish = () => { bergeser = false; tayang = 0; };
  };
}

// arah 1 = maju, -1 = mundur. Melewati batas kecamatan pindah ke kecamatan sebelah.
function berikutnya(arah = 1) {
  const daftar = kecPeserta();
  if (!daftar.length || bergeser) return;
  const maks = jumlahHalaman(kecAktif) - 1;
  const h = halaman + arah;
  if (h >= 0 && h <= maks) {
    geser(() => { halaman = h; tampilKecamatan(); }, false, arah);
  } else if (daftar.length > 1) {
    const i = daftar.findIndex((k) => k.id === kecAktif);
    geser(() => {
      kecAktif = daftar[(i + arah + daftar.length) % daftar.length].id;
      halaman = arah > 0 ? 0 : jumlahHalaman(kecAktif) - 1;
      tampilKecamatan();
    }, true, arah);
  } else if (halaman !== (arah > 0 ? 0 : maks)) {
    geser(() => { halaman = arah > 0 ? 0 : maks; tampilKecamatan(); }, false, arah);
  } else {
    tayang = 0; // hanya satu kelompok: tidak perlu bergerak
  }
}

// ---- Kendali manual: pilih kecamatan, tombol panah, geser jari/mouse, tombol keyboard ----
// Setelah ada kendali manual, pergantian otomatis menunggu JEDA_MANUAL detik dulu.
const JEDA_MANUAL = 20;
let lamaTunggu = LAMA_TAMPIL;
const manual = (fn) => { fn(); lamaTunggu = JEDA_MANUAL; };

function pilihKec(id) {
  const daftar = kecPeserta();
  const dari = daftar.findIndex((k) => k.id === kecAktif), ke = daftar.findIndex((k) => k.id === id);
  if (ke < 0 || id === kecAktif || bergeser) return;
  geser(() => { kecAktif = id; halaman = 0; tampilKecamatan(); }, true, ke > dari ? 1 : -1);
}

// Tombol ‹ › di samping nama: kecamatan sebelumnya / berikutnya (mulai dari desa pertama)
function pindahKec(arah) {
  const daftar = kecPeserta();
  if (daftar.length < 2 || bergeser) return;
  const i = daftar.findIndex((k) => k.id === kecAktif);
  geser(() => {
    kecAktif = daftar[(i + arah + daftar.length) % daftar.length].id;
    halaman = 0;
    tampilKecamatan();
  }, true, arah);
}

function tutupMenu() {
  menuBuka = false;
  const m = judul.querySelector('#menuKec');
  if (m) m.hidden = true;
  judul.querySelector('[data-menu]')?.setAttribute('aria-expanded', 'false');
}

judul.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if ('menu' in t.dataset) {            // buka/tutup daftar kecamatan
    const m = judul.querySelector('#menuKec');
    m.hidden = !m.hidden;
    menuBuka = !m.hidden;
    t.setAttribute('aria-expanded', String(menuBuka));
    lamaTunggu = JEDA_MANUAL;
  } else if (t.dataset.pilih) { tutupMenu(); manual(() => pilihKec(t.dataset.pilih)); }
  else if (t.dataset.kec) manual(() => pindahKec(Number(t.dataset.kec)));
  else if (t.dataset.geser) manual(() => berikutnya(Number(t.dataset.geser)));
});
// ketuk di luar daftar menutupnya
document.addEventListener('click', (e) => { if (menuBuka && !judul.contains(e.target)) tutupMenu(); });

// geser ke kiri = desa berikutnya, geser ke kanan = sebelumnya (jari maupun mouse)
let tekan = null;
isi.addEventListener('pointerdown', (e) => { tekan = { x: e.clientX, y: e.clientY }; });
isi.addEventListener('pointercancel', () => { tekan = null; });
isi.addEventListener('pointerup', (e) => {
  if (!tekan) return;
  const dx = e.clientX - tekan.x, dy = e.clientY - tekan.y;
  tekan = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) manual(() => berikutnya(dx < 0 ? 1 : -1));
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { tutupMenu(); return; }
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  manual(() => berikutnya(e.key === 'ArrowRight' ? 1 : -1));
});

function putar(saatIni) {
  const dt = Math.min((saatIni - sebelumnya) / 1000, 0.1);
  sebelumnya = saatIni;
  if (!disentuh && !bergeser && !menuBuka && D) {
    tayang += dt;
    if (tayang >= lamaTunggu) { tayang = 0; lamaTunggu = LAMA_TAMPIL; berikutnya(1); }
  }
  requestAnimationFrame(putar);
}
requestAnimationFrame(putar);

// Sentuhan menahan pergantian sementara
addEventListener('touchstart', () => (disentuh = true), { passive: true });
['touchend', 'touchcancel'].forEach((n) => addEventListener(n, () => {
  setTimeout(() => (disentuh = false), 2000);
}));

// Layar penuh: browser hanya mengizinkan setelah ada sentuhan/klik pertama.
// Bila dibuka dari ikon Layar Utama, manifest.json membuatnya langsung penuh.
const sudahPenuh = () => document.fullscreenElement ||
  matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
const layarPenuh = () => {
  if (!sudahPenuh()) document.documentElement.requestFullscreen?.().catch(() => {});
};
addEventListener('click', layarPenuh);
addEventListener('keydown', layarPenuh);
layarPenuh(); // berhasil langsung pada mode kiosk tertentu

// Jaga layar tetap menyala (bila didukung browser)
const jagaLayar = () => navigator.wakeLock?.request('screen').catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden) jagaLayar(); });
jagaLayar();

// Ganti inisial dengan foto begitu fotonya siap, tanpa menggambar ulang kartu
function gantiFoto(ids) {
  ids.forEach((id) => {
    const c = D.calon.find((x) => x.id === id);
    if (!c) return;
    document.querySelectorAll(`[data-fid="${id}"]`).forEach((el) => { el.outerHTML = htmlFoto(c); });
  });
}

async function muatPublik() {
  try {
    if (!API_URL) throw new Error('API_URL di config.js belum diisi');
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ aksi: 'publik' })
    });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error);
    D = j.data;
    perbaruiBerita();
    tampilRingkasan();
    if (!menuBuka) tampilKecamatan(); // daftar kecamatan yang sedang dibuka tidak ditutup paksa
    // Foto dimuat di latar belakang: kartu tampil dulu (inisial), foto menyusul. Foto kecamatan yang sedang tampil didahulukan.
    muatFoto(gantiFoto, (c) => desaKec(kecAktif).some((d) => d.id === c.desaId)).catch(() => {});
    document.querySelector('#jamUpdate').textContent = new Date()
      .toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Makassar' }) + ' WITA';
    document.querySelector('#live').classList.remove('putus');
    waktu.textContent = 'Diperbarui ' + new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Makassar' });
  } catch (err) {
    document.querySelector('#live').classList.add('putus');
    if (D) waktu.textContent = 'Gagal memperbarui, mencoba lagi...';
    else isi.innerHTML = `<div class="kartu">Data belum bisa dimuat: ${esc(err.message)}</div>`;
  }
  setTimeout(muatPublik, 60000);
}

muatPublik();
