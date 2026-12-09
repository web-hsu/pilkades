const $ = (s) => document.querySelector(s);
const NAMA_ROLE = { kec: 'Admin Kecamatan' };

// File ini khusus halaman /login (Admin Kecamatan, hanya ID). Halaman Superadmin memakai spadmin/spadmin.js sendiri.
const HALAMAN = 'login';
const ROLE = 'kec';
const KUNCI_TOKEN = 'token_' + HALAMAN;
let token = sessionStorage.getItem(KUNCI_TOKEN);
let D = null;          // data dari server
let tabAktif = 'dashboard';
let dataWaktu = 0;     // kapan data terakhir diambil dari server
let sedangMuat = null; // pembaruan latar belakang yang sedang berjalan
let fotoSiap = false;  // foto calon sudah diunduh
const USIA_DATA = 20000; // data dianggap lama setelah 20 detik
const TAB_AMAN = () => tabAktif === 'dashboard';
let timer;

function pesan(teks, salah) {
  const el = $('#pesan');
  el.textContent = teks;
  el.className = salah ? 'salah' : '';
  el.style.display = 'block';
  clearTimeout(timer);
  timer = setTimeout(() => (el.style.display = 'none'), 4000);
}

async function api(aksi, data) {
  if (!API_URL) throw new Error('API_URL di config.js belum diisi');
  // text/plain agar tidak memicu preflight CORS di Apps Script
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ aksi, data, token })
  });
  const j = await res.json();
  if (!j.ok) {
    if (j.error === 'SESI_HABIS') { keluar(); throw new Error('Sesi habis, silakan masuk lagi'); }
    throw new Error(j.error);
  }
  return j.data;
}

async function muat(data) {
  terapkanData(data || await api('muat'));
  if (D.user.role !== ROLE) { keluar(); throw new Error('Akun ini tidak dapat digunakan di halaman ini'); }
  render(); // menu tampil dulu; foto menyusul di latar belakang
  siapkanFoto();
}

// Simpan data dari server. Foto yang sudah terunduh dipertahankan selama fotonya tidak berubah.
function terapkanData(baru) {
  const lama = D;
  D = baru;
  dataWaktu = Date.now();
  if (!lama || !lama.calon) return;
  const peta = new Map(lama.calon.map((c) => [c.id, c]));
  D.calon.forEach((c) => {
    const o = peta.get(c.id);
    if (!o || o.fotoV !== c.fotoV) return;
    for (const k in o) if (!(k in c)) c[k] = o[k];
  });
}

// Foto hanya diunduh sekali, dan hanya saat tab Data Calon dibuka
function siapkanFoto() {
  if (!D || tabAktif !== 'calon' || fotoSiap) return;
  fotoSiap = true;
  muatFoto().then(() => {
    // jangan gambar ulang form yang sedang diisi
    if (D && tabAktif === 'calon') {
      document.querySelectorAll('[data-thumb]').forEach((el) => {
        const c = D.calon.find((x) => x.id === el.dataset.thumb);
        if (c) el.innerHTML = htmlFoto(c);
      });
    }
  }).catch(() => { fotoSiap = false; });
}

// Pindah menu langsung memakai data yang sudah ada; data diperbarui diam-diam di latar belakang bila sudah lama
function segarkanLatar() {
  if (!D || sedangMuat || Date.now() - dataWaktu < USIA_DATA) return;
  sedangMuat = api('muat').then((baru) => {
    if (!D) return; // sudah keluar
    terapkanData(baru);
    if (TAB_AMAN()) render(); // hanya layar tanpa isian yang digambar ulang
  }).catch(() => {}).finally(() => { sedangMuat = null; });
}

function keluar() {
  token = null; D = null; tabAktif = 'dashboard';
  sessionStorage.removeItem(KUNCI_TOKEN);
  dataWaktu = 0; sedangMuat = null; fotoSiap = false;
  render();
}

/* ---------- Tampilan ---------- */

function render() {
  $('#isi').className = D && tabAktif === 'dashboard' ? 'lebar' : '';
  $('#keluar').hidden = $('#tab').hidden = $('#burger').hidden = !D;
  document.body.classList.toggle('masuk', !!D);
  if (!D) { $('#siapa').textContent = ''; return renderLogin(); }
  const u = D.user;
  $('#siapa').textContent = `${NAMA_ROLE[u.role]} · ${u.nama}`;

  const tabs = [['dashboard', 'Dashboard'], ['desa', 'Desa'], ['calon', 'Data Calon']];
  $('#tab').innerHTML = tabs.map(([k, v]) =>
    `<button data-tab="${k}" class="${k === tabAktif ? 'aktif' : ''}">${v}</button>`).join('');

  ({ dashboard: renderDashboard, desa: renderDesa, calon: renderCalon })[tabAktif]();
}

function renderLogin() {
  $('#isi').innerHTML = `
    <form class="kartu" data-form="login">
      <h2>Masuk Admin Kecamatan</h2>
      <label>ID Login<input name="id" required autocomplete="username" autocapitalize="characters" autofocus></label>
      <button>Masuk</button>
      <p class="redup">ID Login diberikan oleh Superadmin.</p>
    </form>`;
}

const inputPin = '';
const form = (aksi, judul, isian) =>
  `<form class="kartu" data-form="${aksi}"><h3>${judul}</h3>${isian}<button>Simpan</button></form>`;

function daftar(judul, rows) {
  return `<div class="kartu"><h3>${judul} (${rows.length})</h3>${rows.join('') || '<p class="redup">Belum ada data.</p>'}</div>`;
}

function baris(judul, ket, id, hapus) {
  return `<div class="baris"><div><b>${esc(judul)}</b><div class="redup">${ket}</div></div><div class="aksi">
    <button class="kecil bahaya" data-hapus="${hapus}" data-id="${id}">Hapus</button></div></div>`;
}

function renderDesa() {
  $('#isi').innerHTML =
    form('tambahDesa', 'Tambah Desa', '<label>Nama desa<input name="nama" required></label>' + inputPin) +
    daftar('Daftar Desa', D.desa.map((d) =>
      baris(d.nama, `ID Login: <b>${d.id}</b>`, d.id, 'hapusDesa')));
}

let kecPilih = '', desaPilih = '';

function renderCalon() {
  const kec = D.kecamatan.filter((k) => D.desa.some((d) => d.kecId === k.id));
  if (!kec.length) {
    $('#isi').innerHTML = '<div class="kartu">Belum ada desa. Desa ditambahkan oleh Admin Kecamatan.</div>';
    return;
  }
  if (!kec.some((k) => k.id === kecPilih)) kecPilih = kec[0].id;
  const desa = D.desa.filter((d) => d.kecId === kecPilih);
  if (!desa.some((d) => d.id === desaPilih)) desaPilih = desa[0].id;
  const opsi = (rows, pilih) => rows.map((r) =>
    `<option value="${r.id}" ${r.id === pilih ? 'selected' : ''}>${esc(r.nama)}</option>`).join('');
  const calon = calonDesa(desaPilih);
  const kunci = D.suara.some((s) => s.desaId === desaPilih);
  const noBaru = Math.max(0, ...calon.map((c) => Number(c.noUrut))) + 1;

  $('#isi').innerHTML = `
    <div class="kartu">
      <label>Desa<select id="pilihDesa">${opsi(desa, desaPilih)}</select></label>
      ${kunci ? '<p class="redup">Suara desa ini sudah masuk: calon tidak bisa ditambah atau dihapus. Nama dan foto masih bisa diperbaiki.</p>' : ''}
    </div>
    <div class="kartu"><h3>Daftar Calon (${calon.length})</h3>
      ${calon.map((c) => `
        <form class="baris-calon" data-form="ubahCalon">
          <input type="hidden" name="id" value="${c.id}">
          <span data-thumb="${c.id}">${htmlFoto(c)}</span>
          <div class="isian">
            <label>No. urut<input name="noUrut" type="number" min="1" required value="${esc(c.noUrut)}" ${kunci ? 'readonly' : ''}></label>
            <label>Nama calon<input name="nama" required value="${esc(c.nama)}"></label>
          </div>
          <div class="aksi">
            <button class="kecil">Simpan</button>
            <label class="unggah">${c.fotoV ? 'Ganti foto' : 'Unggah foto'}<input type="file" accept="image/*" data-foto="${c.id}" hidden></label>
            ${kunci ? '' : `<button type="button" class="kecil bahaya" data-hapus="hapusCalon" data-id="${c.id}">Hapus</button>`}
          </div>
        </form>`).join('') || '<p class="redup">Belum ada calon.</p>'}
    </div>` +
    (kunci ? '' : form('tambahCalon', 'Tambah Calon Kepala Desa', `
      <input type="hidden" name="desaId" value="${desaPilih}">
      <label>Nomor urut<input name="noUrut" type="number" min="1" required value="${noBaru}"></label>
      <label>Nama calon<input name="nama" required></label>
      <label>Foto calon (opsional)<input name="foto" type="file" accept="image/*"></label>`));
}

/* ---------- Dashboard: ringkasan ringan tanpa foto ---------- */

const dbAngka = (n) => Number(n).toLocaleString('id-ID');

const dbJmlTps = (d) => Math.max(1, Math.floor(Number(d.jmlTps)) || 1);
const dbBarisDesa = (d) => D.suara.filter((s) => s.desaId === d.id);

function renderDashboard() {
  // TPS desa: sebanyak yang terdaftar (jmlTps atau petugas), mana yang lebih besar
  const totalTps = (d) => Math.max(dbJmlTps(d), D.tps.filter((t) => t.desaId === d.id).length);
  const tpsMasuk = (d) => Math.min(totalTps(d), dbBarisDesa(d).length);
  const sah = (rows) => rows.reduce((a, r) => a + jumlah(Object.values(r.suara)), 0);
  const tidakSah = (rows) => rows.reduce((a, r) => a + (Number(r.tidakSah) || 0), 0);
  const persen = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  const tpsN = D.desa.reduce((a, d) => a + tpsMasuk(d), 0), tpsM = D.desa.reduce((a, d) => a + totalTps(d), 0);
  const desaN = D.desa.filter((d) => tpsMasuk(d) >= totalTps(d)).length;
  const sahAll = sah(D.suara), tsAll = tidakSah(D.suara);

  const kartu = (label, nilai, ket, kelas) =>
    `<div class="db-kartu ${kelas || ''}"><span>${label}</span><b>${nilai}</b><small>${ket}</small></div>`;

  // Satu baris per desa di kecamatan ini
  const tabelRows = D.desa.map((d) => {
    const rows = dbBarisDesa(d);
    return { nama: d.nama, c2: d.jenis || '-', n: tpsMasuk(d), m: totalTps(d), sah: sah(rows), ts: tidakSah(rows) };
  });

  const namaDesa = (id) => D.desa.find((d) => d.id === id);
  const terbaru = [...D.suara].sort((a, b) => String(b.waktu).localeCompare(String(a.waktu))).slice(0, 6);
  const tanpaCalon = D.desa.filter((d) => !D.calon.some((c) => c.desaId === d.id));

  $('#isi').innerHTML = `
    <div class="db-kepala">
      <div><h2>Dashboard &middot; Kecamatan ${esc(D.user.nama)}</h2><p class="redup">Ringkasan Quick Count Pilkades Serentak. Hasil hitung cepat, bukan hasil resmi.</p></div>
      <div class="db-aksi">
        <button class="kecil" data-tab="desa">Kelola Desa</button>
        <button class="kecil ghost" data-tab="calon">Data Calon</button>
        <button class="kecil ghost" data-segar>Segarkan data</button>
      </div>
    </div>

    <div class="db-hero">
      <div><span>Progres input suara</span><b>${persen(tpsN, tpsM)}%</b><small>${dbAngka(tpsN)} dari ${dbAngka(tpsM)} TPS sudah masuk</small></div>
      <i class="sx-bar"><i style="width:${persen(tpsN, tpsM)}%"></i></i>
    </div>

    <div class="db-stat lima">
      ${kartu('Desa', dbAngka(D.desa.length), `${dbAngka(desaN)} desa selesai`)}
      ${kartu('Calon Kades', dbAngka(D.calon.length), 'di kecamatan ini')}
      ${kartu('TPS masuk', `${dbAngka(tpsN)}<small>/${dbAngka(tpsM)}</small>`, 'sudah diinput')}
      ${kartu('Suara sah', dbAngka(sahAll), 'seluruh TPS masuk', 'hijau')}
      ${kartu('Suara tidak sah', dbAngka(tsAll), 'seluruh TPS masuk', 'kuning')}
    </div>

    <div class="db-dua">
      <div class="kartu">
        <h3>Per Desa</h3>
        <div class="db-tabel">
          <div class="db-baris db-judul"><span>Desa</span><span>Jenis</span><span>TPS</span><span class="db-sah">Suara sah</span><span class="db-sah">Tidak sah</span><span></span></div>
          ${tabelRows.map((r) => `
          <div class="db-baris">
            <span><b>${esc(r.nama)}</b></span>
            <span>${esc(r.c2)}</span>
            <span>${r.n}/${r.m}</span>
            <span class="db-sah">${dbAngka(r.sah)}</span>
            <span class="db-sah">${dbAngka(r.ts)}</span>
            <i class="sx-bar ${r.m && r.n >= r.m ? 'penuh' : ''}"><i style="width:${persen(r.n, r.m)}%"></i></i>
          </div>`).join('') || '<p class="redup">Belum ada data.</p>'}
        </div>
      </div>

      <div class="db-kolom">
        <div class="kartu">
          <h3>Input Terbaru</h3>
          ${terbaru.map((r) => {
            const d = namaDesa(r.desaId);
            return `<div class="db-log"><div><b>${esc(d ? d.nama : '-')}</b> <small>TPS ${esc(r.tps || 1)}</small></div>
              <small>${new Date(r.waktu).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></div>`;
          }).join('') || '<p class="redup">Belum ada suara yang masuk.</p>'}
        </div>
        <div class="kartu">
          <h3>Perlu Diperhatikan</h3>
          ${tanpaCalon.length
            ? `<p class="db-peringatan">${tanpaCalon.length} desa belum punya calon:</p><p class="redup">${tanpaCalon.slice(0, 8).map((d) => esc(d.nama)).join(', ')}${tanpaCalon.length > 8 ? ', dan lainnya' : ''}</p>`
            : '<p class="db-aman">Semua desa sudah memiliki data calon.</p>'}
        </div>
      </div>
    </div>`;
}

/* ---------- Aksi ---------- */

// Potong rasio 4:5 dan kompres agar muat dalam satu sel Spreadsheet
async function kecilkan(file) {
  const img = await createImageBitmap(file);
  const kanvas = document.createElement('canvas');
  kanvas.width = 240;
  kanvas.height = 300;
  const skala = Math.max(240 / img.width, 300 / img.height);
  const w = img.width * skala, h = img.height * skala;
  const ctx = kanvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 240, 300);
  ctx.drawImage(img, (240 - w) / 2, (300 - h) / 2, w, h);
  let mutu = 0.82, hasil = kanvas.toDataURL('image/jpeg', mutu);
  while (hasil.length > 45000 && mutu > 0.3) hasil = kanvas.toDataURL('image/jpeg', (mutu -= 0.1));
  return hasil;
}

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.id === 'pilihDesa') { desaPilih = el.value; renderCalon(); return; }
  if (!el.dataset.foto || !el.files[0]) return;
  try {
    pesan('Mengunggah foto...');
    await api('ubahFoto', { id: el.dataset.foto, foto: await kecilkan(el.files[0]) });
    fotoSiap = false; // foto berubah: unduh ulang
    await muat();
    pesan('Foto tersimpan');
  } catch (err) {
    pesan(err.message, true);
  }
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, aksi = f.dataset.form;
  const tombol = f.querySelector('button');
  const data = Object.fromEntries(new FormData(f));
  tombol.disabled = true;
  try {
    if (data.foto instanceof File) data.foto = data.foto.size ? await kecilkan(data.foto) : '';
    if (aksi === 'login') data.halaman = HALAMAN;
    const hasil = await api(aksi, data);
    if (aksi === 'login') {
      token = hasil.token;
      sessionStorage.setItem(KUNCI_TOKEN, token);
      await muat(hasil.data); // data awal sudah ikut dalam jawaban login
      tombol.disabled = false;
      return;
    } else if (hasil.id) {
      alert(`Berhasil. ID Login: ${hasil.id}\nBagikan ID ini hanya kepada yang bersangkutan.`);
    } else {
      pesan('Tersimpan');
    }
    await muat();
  } catch (err) {
    pesan(err.message, true);
  }
  tombol.disabled = false;
});

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  try {
    if (b.dataset.tab) {
      tabAktif = b.dataset.tab;
      document.body.classList.remove('menu-buka');
      render(); siapkanFoto(); segarkanLatar(); // tampil seketika, tanpa menunggu server
    }
    else if (b.id === 'burger') document.body.classList.toggle('menu-buka');
    else if (b.id === 'keluar') { api('logout').catch(() => {}); keluar(); }
    else if ('segar' in b.dataset) { await muat(); pesan('Data diperbarui'); }
    else if (b.dataset.hapus) {
      if (!confirm('Hapus data ini?')) return;
      await api(b.dataset.hapus, { id: b.dataset.id }); await muat();
    }
  } catch (err) {
    pesan(err.message, true);
  }
});

render();
if (token) muat().catch((e) => pesan(e.message, true));
