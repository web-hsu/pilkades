const $ = (s) => document.querySelector(s);
const NAMA_ROLE = { super: 'Superadmin', kec: 'Admin Kecamatan', desa: 'Admin Desa', petugas: 'Petugas Desa' };

// Halaman: 'login' (Admin Kecamatan, hanya ID) atau 'spadmin' (Superadmin, hanya PIN). Ditentukan di index.html tiap halaman.
const HALAMAN = window.HALAMAN || 'login';
const ROLE_HALAMAN = { login: 'kec', spadmin: 'super' };
const KUNCI_TOKEN = 'token_' + HALAMAN;
let token = sessionStorage.getItem(KUNCI_TOKEN);
let D = null;          // data dari server
let tabAktif = 'rekap';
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
  D = data || await api('muat');
  if (D.user.role !== ROLE_HALAMAN[HALAMAN]) { keluar(); throw new Error('Akun ini tidak dapat digunakan di halaman ini'); }
  render(); // menu tampil dulu; foto menyusul di latar belakang
  muatFoto().then(() => {
    // jangan gambar ulang form yang sedang diisi
    if (D && tabAktif === 'rekap') render();
    else if (D && tabAktif === 'calon') {
      document.querySelectorAll('[data-thumb]').forEach((el) => {
        const c = D.calon.find((x) => x.id === el.dataset.thumb);
        if (c) el.innerHTML = htmlFoto(c);
      });
    }
  }).catch(() => {});
}

function keluar() {
  token = null; D = null; tabAktif = 'rekap';
  sessionStorage.removeItem(KUNCI_TOKEN);
  render();
}

/* ---------- Tampilan ---------- */

function renderRekap() {
  $('#isi').innerHTML = '<p><button class="kecil" data-segar>Segarkan data</button></p>' + htmlRekap();
}

function render() {
  $('#keluar').hidden = $('#tab').hidden = $('#burger').hidden = !D;
  document.body.classList.toggle('masuk', !!D);
  if (!D) { $('#siapa').textContent = ''; return renderLogin(); }
  const u = D.user;
  $('#siapa').textContent = `${NAMA_ROLE[u.role]} · ${u.nama}`;

  const tabs = [['rekap', 'Rekap Suara']].concat({
    super: [['kec', 'Kecamatan'], ['calon', 'Calon Kades']],
    kec: [['desa', 'Desa'], ['calon', 'Calon Kades']],
    desa: [['petugas', 'Petugas & TPS'], ['input', 'Input Suara']],
    petugas: [['input', 'Input Suara']]
  }[u.role]);
  $('#tab').innerHTML = tabs.map(([k, v]) =>
    `<button data-tab="${k}" class="${k === tabAktif ? 'aktif' : ''}">${v}</button>`).join('');

  ({ rekap: renderRekap, kec: renderKec, desa: renderDesa, calon: renderCalon,
     petugas: renderPetugas, input: renderInput })[tabAktif]();
}

function renderLogin() {
  const super_ = HALAMAN === 'spadmin';
  $('#isi').innerHTML = `
    <form class="kartu" data-form="login">
      <h2>${super_ ? 'Masuk Superadmin' : 'Masuk Admin Kecamatan'}</h2>
      ${super_
        ? '<input type="hidden" name="id" value="SUPER"><label>PIN<input name="pin" type="password" required autocomplete="current-password" autofocus></label>'
        : '<label>ID Login<input name="id" required autocomplete="username" autocapitalize="characters" autofocus></label>'}
      <button>Masuk</button>
      ${super_ ? '' : '<p class="redup">ID Login diberikan oleh Superadmin.</p>'}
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

function renderKec() {
  $('#isi').innerHTML =
    form('tambahKecamatan', 'Tambah Kecamatan', '<label>Nama kecamatan<input name="nama" required></label>' + inputPin) +
    daftar('Daftar Kecamatan', D.kecamatan.map((k) =>
      baris(k.nama, `ID Login: <b>${k.id}</b>`, k.id, 'hapusKecamatan')));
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
      ${D.user.role === 'super' ? `<label>Kecamatan<select id="pilihKec">${opsi(kec, kecPilih)}</select></label>` : ''}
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

function renderPetugas() {
  $('#isi').innerHTML =
    form('tambahPetugas', 'Tambah Petugas', `
      <label>Nama petugas<input name="nama" required></label>
      <label>Nomor TPS<input name="tps" type="number" min="1" required></label>
      <label>Jumlah DPT di TPS<input name="dpt" type="number" min="1" required></label>` + inputPin) +
    daftar('Daftar Petugas', D.petugas.map((p) =>
      baris(p.nama, `TPS ${p.tps} · DPT ${p.dpt} · ID Login: <b>${p.id}</b>`, p.id, 'hapusPetugas')));
}

let tpsPilih = '';

function renderInput() {
  const u = D.user;
  const desaId = u.role === 'desa' ? u.id : u.desaId;
  const calon = calonDesa(desaId);
  if (!calon.length) {
    $('#isi').innerHTML = '<div class="kartu">Data calon belum diisi oleh Admin Kecamatan.</div>';
    return;
  }
  let target = D.petugas[0], pilih = '';
  if (u.role === 'desa') {
    if (!D.petugas.length) {
      $('#isi').innerHTML = '<div class="kartu">Tambahkan TPS terlebih dahulu di menu Petugas &amp; TPS.</div>';
      return;
    }
    const daftar = [...D.petugas].sort((a, b) => a.tps - b.tps);
    target = daftar.find((p) => p.id === tpsPilih) || daftar[0];
    tpsPilih = target.id;
    pilih = `<label>TPS<select id="pilihTps">${daftar.map((p) =>
      `<option value="${p.id}" ${p.id === target.id ? 'selected' : ''}>TPS ${esc(p.tps)} - ${esc(p.nama)}${D.suara.some((s) => s.petugasId === p.id) ? ' (sudah ada)' : ''}</option>`).join('')}</select></label>`;
  }
  const lama = D.suara.find((s) => s.petugasId === target.id);
  const angka = (name, label, val) =>
    `<label>${label}<input name="${name}" type="number" inputmode="numeric" min="0" required value="${val ?? ''}"></label>`;
  $('#isi').innerHTML = `
    <form class="kartu" data-form="simpanSuara">
      <h2>Hasil Suara TPS ${esc(target.tps)}</h2>
      ${pilih}
      <input type="hidden" name="petugasId" value="${target.id}">
      <p class="redup">DPT: ${esc(target.dpt)}${lama ? ' · Terakhir dikirim ' + new Date(lama.waktu).toLocaleString('id-ID') : ''}</p>
      ${calon.map((c) => angka(c.id, `${c.noUrut}. ${esc(c.nama)}`, lama?.suara[c.id])).join('')}
      ${angka('tidakSah', 'Suara tidak sah', lama?.tidakSah)}
      <button>${lama ? 'Perbarui' : 'Kirim'} Hasil</button>
    </form>`;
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
  if (el.id === 'pilihTps') { tpsPilih = el.value; renderInput(); return; }
  if (el.id === 'pilihKec') { kecPilih = el.value; renderCalon(); return; }
  if (el.id === 'pilihDesa') { desaPilih = el.value; renderCalon(); return; }
  if (!el.dataset.foto || !el.files[0]) return;
  try {
    pesan('Mengunggah foto...');
    await api('ubahFoto', { id: el.dataset.foto, foto: await kecilkan(el.files[0]) });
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
  let data = Object.fromEntries(new FormData(f));
  if (aksi === 'simpanSuara') {
    const { tidakSah, petugasId, ...suara } = data;
    data = { suara, tidakSah, petugasId };
    const total = jumlah(Object.values(suara));
    if (!confirm(`Suara sah ${total}, tidak sah ${tidakSah}. Kirim?`)) return;
  }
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
    if (b.dataset.tab) { tabAktif = b.dataset.tab; document.body.classList.remove('menu-buka'); await muat(); }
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
