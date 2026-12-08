// Dashboard publik: hanya baca, diperbarui otomatis tiap 60 detik.
let D = null;
const isi = document.querySelector('#isi');
const waktu = document.querySelector('#waktu');
const berita = document.querySelector('#berita');
const jalan = document.querySelector('#jalan'); // pembungkus yang bergerak (waktu + berita)
const judul = document.querySelector('#judul');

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

// Hasil per kecamatan bergulir otomatis dari desa pertama sampai terakhir, lalu ganti kecamatan
let kecAktif = null;

const kecPeserta = () => D.kecamatan.filter((k) => D.desa.some((d) => d.kecId === k.id));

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
  judul.innerHTML = `<div class="judul-kec"><h2>Kecamatan ${esc(k.nama)}</h2></div>`;
  isi.innerHTML = `
    <div class="grid">${D.desa.filter((d) => d.kecId === k.id).map((d) => kartuDesa(dataDesa(d), true)).join('')}</div>`;
  sesuaikanSkala();
}

// Kartu desa tertinggi harus muat utuh dalam satu layar, supaya saat guliran berhenti di bawah
// (sebelum pindah kecamatan) tidak ada nama desa atau calon yang terpotong.
// Bila perlu seluruh daftar diperkecil (skala), jumlah kolom otomatis bertambah.
const SKALA_MIN = 0.5;
function sesuaikanSkala() {
  const grid = isi.querySelector('.grid');
  if (!grid) return;
  grid.style.transform = grid.style.width = grid.style.marginBottom = '';
  const kartu = grid.querySelectorAll(':scope > .kartu');
  if (!kartu.length || !isi.clientHeight) return;
  const tersedia = isi.clientHeight - 12;
  const tertinggi = () => Math.max(...Array.from(kartu, (k) => k.offsetHeight));
  let s = 1;
  while (s > SKALA_MIN && tertinggi() * s > tersedia) {
    s = Math.max(SKALA_MIN, Math.floor((s - 0.025) * 1000) / 1000);
    grid.style.width = (100 / s) + '%';
  }
  if (s >= 1) return;
  grid.style.transformOrigin = '0 0';
  grid.style.transform = `scale(${s})`;
  grid.style.marginBottom = (14 - grid.offsetHeight * (1 - s)) + 'px';
}
let ukuranLama = innerHeight + 'x' + innerWidth;
addEventListener('resize', () => {
  const u = innerHeight + 'x' + innerWidth;
  if (u !== ukuranLama) { ukuranLama = u; sesuaikanSkala(); }
});

const KECEPATAN = 55;     // piksel per detik; naikkan agar lebih cepat
const JEDA_AWAL = 3;      // detik diam di bagian atas
const JEDA_AKHIR = 4;     // detik diam di bagian bawah
const TAYANG_MIN = 10;    // detik minimal bila isi muat dalam satu layar
const JEDA_TRANSISI = 2.5; // detik menunggu animasi pergantian kecamatan (transisi.js) selesai

let posisi = 0, diam = 0, tayang = -JEDA_TRANSISI, sebelumnya = 0, disentuh = false;

function kecamatanBerikutnya() {
  const daftar = kecPeserta();
  const i = daftar.findIndex((k) => k.id === kecAktif);
  if (daftar.length > 1) {
    kecAktif = daftar[(i + 1) % daftar.length].id;
    tampilKecamatan();
  }
  posisi = diam = 0;
  tayang = -JEDA_TRANSISI; // guliran baru mulai setelah nama kecamatan dan semua kartu tampil
  isi.scrollTop = 0;
}

function gulir(saatIni) {
  const dt = Math.min((saatIni - sebelumnya) / 1000, 0.1);
  sebelumnya = saatIni;
  if (!disentuh && D) {
    const batas = isi.scrollHeight - isi.clientHeight;
    tayang += dt;
    if (tayang > JEDA_AWAL) {
      if (posisi < batas - 1) {
        posisi = Math.min(batas, posisi + KECEPATAN * dt);
        isi.scrollTop = posisi;
      } else {
        diam += dt;
        if (diam >= JEDA_AKHIR && tayang >= TAYANG_MIN) kecamatanBerikutnya();
      }
    }
  }
  requestAnimationFrame(gulir);
}
requestAnimationFrame(gulir);

// Sentuhan menahan gerakan sementara, lalu dilanjutkan dari posisi terakhir
addEventListener('touchstart', () => (disentuh = true), { passive: true });
['touchend', 'touchcancel'].forEach((n) => addEventListener(n, () => {
  setTimeout(() => { posisi = isi.scrollTop; disentuh = false; }, 2000);
}));
addEventListener('wheel', () => requestAnimationFrame(() => (posisi = isi.scrollTop)), { passive: true });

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
    await muatFoto().catch(() => {});
    perbaruiBerita();
    tampilKecamatan();
    waktu.textContent = 'Diperbarui ' + new Date().toLocaleTimeString('id-ID');
  } catch (err) {
    if (D) waktu.textContent = 'Gagal memperbarui, mencoba lagi...';
    else isi.innerHTML = `<div class="kartu">Data belum bisa dimuat: ${esc(err.message)}</div>`;
  }
  setTimeout(muatPublik, 60000);
}

muatPublik();
