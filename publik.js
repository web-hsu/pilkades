// Dashboard publik: hanya baca, diperbarui otomatis tiap 60 detik.
let D = null;
const isi = document.querySelector('#isi');
const waktu = document.querySelector('#waktu');
const berita = document.querySelector('#berita');

// Teks berjalan: satu berita per desa, yang terbaru lebih dulu
function perbaruiBerita() {
  const daftar = D.desa.map(dataDesa).filter((x) => x.masuk)
    .sort((a, b) => String(b.waktu).localeCompare(String(a.waktu)));
  const teks = daftar.map((x) => {
    const awal = `Desa ${x.d.nama}, Kec. ${x.kec}: `;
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

// Hasil ditampilkan bergantian per kecamatan; lama tayang mengikuti jumlah desa
let kecAktif = null;
let jadwal;

const kecPeserta = () => D.kecamatan.filter((k) => D.desa.some((d) => d.kecId === k.id));

function tampilKecamatan() {
  const daftar = kecPeserta();
  if (!daftar.length) {
    isi.innerHTML = '<div class="kartu">Belum ada data.</div>';
    return;
  }
  const i = Math.max(0, daftar.findIndex((k) => k.id === kecAktif));
  const k = daftar[i];
  kecAktif = k.id;
  isi.innerHTML = `
    <div class="judul-kec"><h2>Kecamatan ${esc(k.nama)}</h2><span>${i + 1} / ${daftar.length}</span></div>
    <div class="grid">${D.desa.filter((d) => d.kecId === k.id).map((d) => kartuDesa(dataDesa(d), true)).join('')}</div>
    <p class="redup">Hasil hitung cepat, bukan hasil resmi.</p>`;
}

function jadwalkan() {
  clearTimeout(jadwal);
  const n = D.desa.filter((d) => d.kecId === kecAktif).length;
  jadwal = setTimeout(() => {
    const daftar = kecPeserta();
    if (daftar.length > 1) {
      const i = daftar.findIndex((k) => k.id === kecAktif);
      kecAktif = daftar[(i + 1) % daftar.length].id;
      tampilKecamatan();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    jadwalkan();
  }, Math.max(10, n * 7) * 1000);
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
    await muatFoto().catch(() => {});
    const pertama = !kecAktif;
    perbaruiBerita();
    tampilKecamatan();
    if (pertama && kecAktif) jadwalkan();
    waktu.textContent = 'Diperbarui ' + new Date().toLocaleTimeString('id-ID');
  } catch (err) {
    if (D) waktu.textContent = 'Gagal memperbarui, mencoba lagi...';
    else isi.innerHTML = `<div class="kartu">Data belum bisa dimuat: ${esc(err.message)}</div>`;
  }
  setTimeout(muatPublik, 60000);
}

muatPublik();
