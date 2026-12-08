// Dashboard publik: hanya baca. Rotasi kecamatan mengikuti jam (sama di semua perangkat).
let D = null;
const isi = document.querySelector('#isi');
const waktu = document.querySelector('#waktu');
const berita = document.querySelector('#berita');
const judul = document.querySelector('#judul');

const KUNCI_CACHE = 'publik-data-v1';
const DETIK_PER_DESA = 3;   // lama tayang per desa; naikkan agar lebih lambat
const JEDA_AWAL = 3;        // detik diam di bagian atas
const JEDA_AKHIR = 4;       // detik diam di bagian bawah
const TAYANG_MIN = 10;      // detik minimal per kecamatan

let kecAktif = null, J = null;            // J = jadwal rotasi
let tertunda = null;                      // data baru, diterapkan saat kembali ke kecamatan pertama
let sedangMuat = false, terakhirCoba = 0, terakhirSukses = 0;
let teksTerakhir = '', siklusKe = null, disentuh = false, tahanTimer;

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
  berita.style.animationDuration = Math.max(15, teks.length / 7) + 's';
}

const kecPeserta = () => D.kecamatan.filter((k) => D.desa.some((d) => d.kecId === k.id));

// Jadwal tetap: durasi tiap kecamatan dihitung dari jumlah desanya, lalu diputar berdasarkan jam
function hitungJadwal() {
  let mulai = 0;
  const slot = kecPeserta().map((k) => {
    const n = D.desa.filter((d) => d.kecId === k.id).length;
    const dur = Math.max(TAYANG_MIN, JEDA_AWAL + JEDA_AKHIR + n * DETIK_PER_DESA);
    const s = { k, mulai, dur };
    mulai += dur;
    return s;
  });
  return { slot, total: mulai };
}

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
}

// Ganti inisial dengan foto begitu foto selesai diunduh
function segarkanFoto(ids) {
  const set = new Set(ids);
  const peta = new Map(D.calon.map((c) => [c.id, c]));
  isi.querySelectorAll('span.foto[data-fid]').forEach((el) => {
    if (set.has(el.dataset.fid) && peta.has(el.dataset.fid)) el.outerHTML = htmlFoto(peta.get(el.dataset.fid));
  });
}

const prioritasKec = (c) => D.desa.find((d) => d.id === c.desaId)?.kecId === kecAktif;

function terapkan(data, dariCache) {
  const teks = JSON.stringify(data);
  const sama = teks === teksTerakhir;
  teksTerakhir = teks;
  D = data;
  if (!dariCache) {
    try { localStorage.setItem(KUNCI_CACHE, teks); } catch {}
    waktu.textContent = 'Diperbarui ' + new Date(terakhirSukses).toLocaleTimeString('id-ID');
  } else {
    waktu.textContent = 'Data tersimpan, memperbarui...';
  }
  J = hitungJadwal();
  siklusKe = null;
  if (!sama) {
    perbaruiBerita();
    tampilKecamatan();
  }
  muatFoto(segarkanFoto, prioritasKec).catch(() => {});
}

async function muatData(segera) {
  sedangMuat = true;
  terakhirCoba = Date.now();
  try {
    if (!API_URL) throw new Error('API_URL di config.js belum diisi');
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ aksi: 'publik' })
    });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error);
    terakhirSukses = Date.now();
    if (!D || segera) terapkan(j.data);
    else tertunda = j.data;           // diterapkan saat kembali ke kecamatan pertama
  } catch (err) {
    if (!D) isi.innerHTML = `<div class="kartu">Data belum bisa dimuat: ${esc(err.message)}. Mencoba lagi...</div>`;
    else waktu.textContent = 'Gagal memperbarui, mencoba lagi...';
  }
  sedangMuat = false;
}

// Satu loop: tentukan kecamatan + posisi gulir dari jam, dan atur kapan data diambil
function gulir() {
  if (D && J && J.slot.length) {
    const detik = Date.now() / 1000;
    const t = detik % J.total;
    const siklus = Math.floor(detik / J.total);
    const s = J.slot.find((x) => t >= x.mulai && t < x.mulai + x.dur) || J.slot[0];

    // Kembali ke kecamatan pertama: terapkan data yang sudah diambil
    if (siklusKe !== null && siklus !== siklusKe && tertunda) {
      const baru = tertunda;
      tertunda = null;
      terapkan(baru);
      return requestAnimationFrame(gulir);
    }
    siklusKe = siklus;

    if (s.k.id !== kecAktif) {
      kecAktif = s.k.id;
      tampilKecamatan();
      muatFoto(segarkanFoto, prioritasKec).catch(() => {});
    }

    // Mulai ambil data saat kecamatan terakhir tampil, agar siap ketika siklus mengulang
    if (!sedangMuat && !tertunda && s === J.slot[J.slot.length - 1] && Date.now() - terakhirCoba > 20000) muatData();

    if (!disentuh) {
      const batas = isi.scrollHeight - isi.clientHeight;
      const p = Math.min(1, Math.max(0, (t - s.mulai - JEDA_AWAL) / (s.dur - JEDA_AWAL - JEDA_AKHIR)));
      isi.scrollTop = batas * p;
    }
  } else if (!D && !sedangMuat && Date.now() - terakhirCoba > 8000) {
    muatData(true);   // belum ada data sama sekali: coba terus
  }
  requestAnimationFrame(gulir);
}
requestAnimationFrame(gulir);

// Sentuhan/geser menahan gerakan 2 detik, lalu kembali mengikuti jam
const tahan = () => {
  disentuh = true;
  clearTimeout(tahanTimer);
  tahanTimer = setTimeout(() => (disentuh = false), 2000);
};
addEventListener('touchstart', () => { disentuh = true; clearTimeout(tahanTimer); }, { passive: true });
['touchend', 'touchcancel'].forEach((n) => addEventListener(n, tahan));
addEventListener('wheel', tahan, { passive: true });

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

// Jaga layar tetap menyala; bila tab lama tersembunyi, segarkan data langsung
const jagaLayar = () => navigator.wakeLock?.request('screen').catch(() => {});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  jagaLayar();
  if (D && !sedangMuat && Date.now() - terakhirSukses > 5 * 60 * 1000) muatData(true);
});
jagaLayar();

// ---- Mulai: tampilkan cache dulu (instan), lalu ambil data terbaru ----
try {
  const c = localStorage.getItem(KUNCI_CACHE);
  if (c) terapkan(JSON.parse(c), true);
} catch {}
muatData(true);
