// Dashboard publik: hanya baca, diperbarui otomatis tiap 60 detik.
let D = null;
const isi = document.querySelector('#isi');
const waktu = document.querySelector('#waktu');
const berita = document.querySelector('#berita');
const sorotan = document.querySelector('#sorotan');
let giliran = 0;

// Teks berjalan: satu berita per desa, yang terbaru lebih dulu
function perbaruiBerita() {
  const daftar = D.desa.map(dataDesa).filter((x) => x.masuk)
    .sort((a, b) => String(b.waktu).localeCompare(String(a.waktu)));
  const teks = daftar.map((x) => {
    const awal = `Desa ${x.d.nama}, Kec. ${x.kec}: `;
    const akhir = ` (TPS masuk ${x.masuk}/${x.tps})`;
    if (!x.teratas.length) return awal + 'belum ada suara sah' + akhir;
    const n = x.teratas[0].n;
    const nama = x.teratas.map((t) => t.nama).join(' dan ');
    const kata = x.teratas.length > 1 ? 'seri' : x.lengkap ? 'memperoleh suara terbanyak' : 'unggul sementara';
    return `${awal}${nama} ${kata}, ${angkaID(n)} suara (${persen(n, x.total)}%)${akhir}`;
  }).join('   ●   ') || 'Menunggu suara pertama masuk';
  if (berita.textContent === teks) return; // agar animasi tidak mengulang dari awal
  berita.textContent = teks;
  berita.style.animationDuration = Math.max(15, teks.length / 7) + 's';
}

// Sorotan: berganti desa tiap 7 detik
function tampilSorotan() {
  if (!D) return;
  const daftar = D.desa.map(dataDesa).filter((x) => x.masuk);
  sorotan.innerHTML = daftar.length ? kartuDesa(daftar[giliran % daftar.length]) : '';
}
setInterval(() => { giliran++; tampilSorotan(); }, 7000);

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
    isi.innerHTML = htmlRekap();
    perbaruiBerita();
    tampilSorotan();
    waktu.textContent = 'Diperbarui ' + new Date().toLocaleTimeString('id-ID');
  } catch (err) {
    if (D) waktu.textContent = 'Gagal memperbarui, mencoba lagi...';
    else isi.innerHTML = `<div class="kartu">Data belum bisa dimuat: ${esc(err.message)}</div>`;
  }
  setTimeout(muatPublik, 60000);
}

muatPublik();
