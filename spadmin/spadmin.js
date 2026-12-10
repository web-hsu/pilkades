const $ = (s) => document.querySelector(s);
const NAMA_ROLE = { super: 'Superadmin' };

// File ini khusus halaman /spadmin (Superadmin, hanya PIN). Halaman Admin Kecamatan memakai login/login.js sendiri.
const HALAMAN = 'spadmin';
const ROLE = 'super';
const KUNCI_TOKEN = 'token_' + HALAMAN;
let token = sessionStorage.getItem(KUNCI_TOKEN);
let D = null;          // data dari server
let tabAktif = 'dashboard';
let layarSuara = { nama: 'beranda' }; // tab Input Hasil Suara: beranda | desa | tps | form
let dataWaktu = 0;     // kapan data terakhir diambil dari server
let sedangMuat = null; // pembaruan latar belakang yang sedang berjalan
let fotoSiap = false;  // foto calon sudah diunduh
const USIA_DATA = 20000; // data dianggap lama setelah 20 detik
const TAB_AMAN = () => tabAktif === 'dashboard' || tabAktif === 'laporan' || (tabAktif === 'suara' && layarSuara.nama !== 'form');
let kcPilih = '';        // kecamatan terpilih di menu Kecamatan
let jdBukaSetup = false; // menu "Setup Pilkades" sedang terbuka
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
  kcPisah(D);
  dataWaktu = Date.now();
  if (!lama || !lama.calon) return;
  const peta = new Map(lama.calon.map((c) => [c.id, c]));
  D.calon.forEach((c) => {
    const o = peta.get(c.id);
    if (!o || o.fotoV !== c.fotoV) return;
    for (const k in o) if (!(k in c)) c[k] = o[k];
  });
}

// Desa yang tidak ikut Pilkades disisihkan: seluruh menu lain hanya melihat desa peserta.
// Daftar lengkap tetap ada di D.desaSemua (dipakai menu Kecamatan).
const kcIkut = (d) => String(d.ikut).toUpperCase() !== 'TIDAK';
function kcPisah(data) {
  data.desaSemua = data.desa;
  data.desa = data.desaSemua.filter(kcIkut);
  const ids = new Set(data.desa.map((d) => d.id));
  ['calon', 'suara', 'tps', 'petugas'].forEach((k) => {
    if (data[k]) data[k] = data[k].filter((x) => ids.has(x.desaId));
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
  token = null; D = null; tabAktif = 'dashboard'; layarSuara = { nama: 'beranda' }; jdBukaSetup = false;
  sessionStorage.removeItem(KUNCI_TOKEN);
  dataWaktu = 0; sedangMuat = null; fotoSiap = false;
  pmReset();
  render();
}

/* ---------- Tampilan ---------- */

function render() {
  $('#isi').className = D && (tabAktif === 'dashboard' || tabAktif === 'pemilih' || tabAktif === 'laporan' || (tabAktif === 'suara' && (['beranda', 'desa'].includes(layarSuara.nama) || (layarSuara.nama === 'form' && siJmlTps(D.desa.find((x) => x.id === layarSuara.desa) || {}) > 1)))) ? 'lebar' : '';
  $('#tab').hidden = $('#burger').hidden = !D;
  document.body.classList.toggle('masuk', !!D);
  if (!D) { $('#siapa').textContent = ''; return renderLogin(); }
  const u = D.user;
  $('#siapa').textContent = u.nama === NAMA_ROLE[u.role] ? u.nama : `${NAMA_ROLE[u.role]} · ${u.nama}`;

  renderMenu();
  ({ dashboard: renderDashboard, suara: renderSuara, laporan: lpRender, kec: renderKec, calon: renderCalon, pemilih: pmRender, akun: akRender, jadwal: jdRender })[tabAktif]();
}

// Menu samping. "Setup Pilkades" membuka daftar submenu di bawahnya.
const JD_SUBMENU = [['jadwal', 'Jadwal Pilkades'], ['kec', 'Tempat Pilkades']];

function renderMenu() {
  const tombol = ([k, v]) => `<button data-tab="${k}" class="${k === tabAktif ? 'aktif' : ''}">${v}</button>`;
  const buka = jdBukaSetup;
  const setup =
    `<button class="jd-grup ${buka ? 'buka' : ''}" data-grup="setup" aria-expanded="${buka}"><span>Setup Pilkades</span><i class="jd-panah" aria-hidden="true"></i></button>` +
    JD_SUBMENU.map(([k, v]) =>
      `<button class="jd-sub ${k === tabAktif ? 'aktif' : ''}" data-tab="${k}" ${buka ? '' : 'hidden'}>${v}</button>`).join('');
  // Urutan: Dashboard, Setup Pilkades (dengan submenu), Data Calon, Data Pemilih, Input Hasil Suara, Kelola Akun Petugas
  $('#tab').innerHTML = tombol(['dashboard', 'Dashboard']) + setup + tombol(['calon', 'Data Calon']) + tombol(['pemilih', 'Data Pemilih']) + tombol(['suara', 'Input Hasil Suara']) + tombol(['laporan', 'Laporan Hasil Suara']) + tombol(['akun', 'Kelola Akun Petugas']) +
    '<button id="keluar" class="sa-keluar ghost">Keluar</button>';
}

function renderLogin() {
  $('#isi').innerHTML = `
    <form class="kartu sx-login" data-form="login">
      <h2><span aria-hidden="true">&#128272;</span> Login Superadmin</h2>
      <p class="sx-login-info">Masukkan PIN Superadmin untuk mengelola Pilkades Serentak.</p>
      <input type="hidden" name="id" value="SUPER">
      <label>PIN<input name="pin" type="password" required autocomplete="current-password" autofocus placeholder="Masukkan PIN"></label>
      <button>Masuk</button>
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
  // Kecamatan sudah lengkap; form Tambah Kecamatan hanya muncul bila belum ada satu pun
  if (!D.kecamatan.length) {
    $('#isi').innerHTML = form('tambahKecamatan', 'Tambah Kecamatan', '<label>Nama kecamatan<input name="nama" required></label>' + inputPin);
    return;
  }

  if (!D.kecamatan.some((k) => k.id === kcPilih)) kcPilih = D.kecamatan[0].id;
  const desa = D.desaSemua.filter((d) => d.kecId === kcPilih);
  const opsi = D.kecamatan.map((k) =>
    `<option value="${esc(k.id)}" ${k.id === kcPilih ? 'selected' : ''}>${esc(k.nama)}</option>`).join('');
  const ikutN = desa.filter(kcIkut).length;
  const tpsN = desa.filter(kcIkut).reduce((a, d) => a + siJmlTps(d), 0);
  const kNama = D.kecamatan.find((k) => k.id === kcPilih).nama;
  const tambahDesa = form('tambahDesaSuper', 'Tambah Desa', `
    <p class="redup">Desa baru ditambahkan ke Kecamatan ${esc(kNama)} dan langsung ikut Pilkades.</p>
    <input type="hidden" name="kecId" value="${esc(kcPilih)}">
    <label>Nama desa<input name="nama" required></label>
    <label>Jenis<select name="jenis"><option value="Serentak">Serentak</option><option value="PAW">PAW (Pergantian Antar Waktu)</option></select></label>
    <label>Jumlah TPS<input name="jmlTps" type="number" inputmode="numeric" min="1" step="1" required value="1"></label>`);

  $('#isi').innerHTML = `
    <div class="sx-kepala"><h2>Tempat Pilkades</h2><p class="redup">Tentukan desa yang melaksanakan Pilkades dan jumlah TPS yang digunakan.</p></div>
    <div class="kartu">
      <label>Kecamatan<select id="pilihKecamatan">${opsi}</select></label>
    </div>
    <form class="kartu" data-form="desaPilkades">
      <h3>Desa Peserta Pilkades <span id="kcRingkas" class="redup">(${ikutN} dari ${desa.length} desa &middot; ${tpsN} TPS)</span></h3>
      <p class="redup">Centang desa yang melaksanakan Pilkades, lalu isi jumlah TPS yang digunakan.</p>
      ${desa.map((d) => {
        const ikut = kcIkut(d);
        const rows = D.suara.filter((s) => s.desaId === d.id);
        const kunci = rows.length > 0;
        const minTps = Math.max(1, ...rows.map((s) => Number(s.tps) || 1));
        return `<div class="kc-baris ${ikut ? '' : 'mati'}" data-kcbaris="${esc(d.id)}">
          <label class="kc-cek"><input type="checkbox" data-kcikut ${ikut ? 'checked' : ''} ${kunci ? 'disabled' : ''}>
            <span>${esc(d.nama)}${siPaw(d)}${kunci ? '<small class="redup"> &middot; suara sudah masuk</small>' : ''}</span></label>
          <label class="kc-tps">TPS<input type="number" inputmode="numeric" min="${minTps}" step="1" data-kctps value="${siJmlTps(d)}" ${ikut ? '' : 'disabled'}></label>
        </div>`;
      }).join('') || '<p class="redup">Belum ada desa di kecamatan ini. Desa ditambahkan oleh Admin Kecamatan.</p>'}
      ${desa.length ? '<button>Simpan</button>' : ''}
    </form>` + tambahDesa;
}

async function kcSimpan(f) {
  const tombol = f.querySelector('button');
  const desa = [...f.querySelectorAll('[data-kcbaris]')].map((r) => ({
    id: r.dataset.kcbaris,
    ikut: r.querySelector('[data-kcikut]').checked,
    jmlTps: r.querySelector('[data-kctps]').value
  }));
  tombol.disabled = true;
  try {
    await api('simpanDesaPilkades', { kecId: kcPilih, desa });
    fotoSiap = false; // desa yang baru ikut perlu foto calonnya diunduh
    await muat();
    pesan('Desa peserta Pilkades tersimpan');
  } catch (err) {
    pesan(err.message, true);
    tombol.disabled = false;
  }
}

// Ringkasan di judul ikut berubah saat dicentang / jumlah TPS diubah
function kcHitung(f) {
  let n = 0, t = 0;
  const baris = f.querySelectorAll('[data-kcbaris]');
  baris.forEach((r) => {
    if (r.querySelector('[data-kcikut]').checked) { n++; t += Math.max(1, Math.floor(Number(r.querySelector('[data-kctps]').value)) || 1); }
  });
  const el = f.querySelector('#kcRingkas');
  if (el) el.innerHTML = `(${n} dari ${baris.length} desa &middot; ${t} TPS)`;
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
      <label>Kecamatan<select id="pilihKec">${opsi(kec, kecPilih)}</select></label>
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

/* ---------- Data Pemilih ---------- */
// Nama fungsi diawali "pm" agar tidak bentrok dengan rekap.js

let pmKec = '', pmDesa = '', pmCari = '', pmGalat = '';
const pmCache = {};      // desaId -> daftar pemilih desa itu (diambil dari server saat desa dibuka)
const PM_BATAS = 100;    // baris yang digambar sekaligus; sisanya lewat pencarian

function pmReset() {
  pmTutup();
  Object.keys(pmCache).forEach((k) => delete pmCache[k]);
  pmKec = pmDesa = pmCari = pmGalat = '';
}

function pmRender() {
  const kec = D.kecamatan.filter((k) => D.desa.some((d) => d.kecId === k.id));
  if (!kec.length) {
    $('#isi').innerHTML = '<div class="kartu">Belum ada desa. Desa ditambahkan oleh Admin Kecamatan.</div>';
    return;
  }
  if (!kec.some((k) => k.id === pmKec)) pmKec = kec[0].id;
  const desa = D.desa.filter((d) => d.kecId === pmKec);
  if (!desa.some((d) => d.id === pmDesa)) pmDesa = desa[0].id;
  const opsi = (rows, pilih) => rows.map((r) =>
    `<option value="${esc(r.id)}" ${r.id === pilih ? 'selected' : ''}>${esc(r.nama)}</option>`).join('');

  $('#isi').innerHTML = `
    <div class="kartu">
      <label>Kecamatan<select id="pmKec">${opsi(kec, pmKec)}</select></label>
      <label>Desa<select id="pmDesa">${opsi(desa, pmDesa)}</select></label>
    </div>
    <div class="kartu pm-kartu">
      <div class="pm-kepala">
        <h3 id="pmJudul">Daftar Pemilih</h3>
        <button class="kecil" data-pmtambah>Tambah Data Pemilih</button>
      </div>
      <input id="pmCari" type="search" autocomplete="off" placeholder="Cari nama, NIK, RT, TPS, alamat, atau no. undangan..." value="${esc(pmCari)}">
      <div id="pmTabel" class="pm-tabel"></div>
    </div>`;
  pmGambar();
  if (!pmCache[pmDesa]) pmMuat(pmDesa);
}

async function pmMuat(id) {
  pmGalat = '';
  try {
    pmCache[id] = (await api('daftarPemilih', { desaId: id })).pemilih;
  } catch (err) {
    pmGalat = err.message;
  }
  if (D && tabAktif === 'pemilih' && pmDesa === id) pmGambar(); // abaikan jawaban desa yang sudah ditinggalkan
}

// Hanya tabel dan judulnya yang digambar ulang, jadi kolom pencarian tetap utuh saat mengetik
function pmGambar() {
  const el = $('#pmTabel');
  if (!el) return;
  const rows = pmCache[pmDesa];
  if (!rows) {
    $('#pmJudul').textContent = 'Daftar Pemilih';
    el.innerHTML = pmGalat
      ? `<p class="db-peringatan">${esc(pmGalat)}</p><button class="kecil ghost" data-pmulang>Coba lagi</button>`
      : '<p class="redup">Memuat data pemilih...</p>';
    return;
  }
  const q = pmCari.trim().toLowerCase();
  const cocok = q
    ? rows.filter((r) => [r.nama, r.nik, r.rt, r.tps, r.alamat, r.noUndangan].join(' ').toLowerCase().includes(q))
    : rows;
  $('#pmJudul').textContent = `Daftar Pemilih (${rows.length})` + (q ? ` · ${cocok.length} cocok` : '');
  if (!cocok.length) {
    el.innerHTML = `<p class="redup">${rows.length ? 'Tidak ada pemilih yang cocok dengan pencarian.' : 'Belum ada data pemilih di desa ini.'}</p>`;
    return;
  }
  el.innerHTML = `
    <table class="pm-tbl">
      <thead><tr><th>Nama</th><th>RT</th><th>TPS</th><th>NIK</th><th>Undangan</th><th></th></tr></thead>
      <tbody>${cocok.slice(0, PM_BATAS).map((r) => `
        <tr>
          <td><b>${esc(r.nama)}</b>${r.alamat ? `<small>${esc(r.alamat)}</small>` : ''}</td>
          <td>${esc(r.rt)}</td>
          <td>${esc(String(r.tps).padStart(2, '0'))}</td>
          <td>${esc(r.nik)}</td>
          <td>${esc(r.noUndangan)}</td>
          <td class="pm-aksi"><button class="kecil ghost" data-pmubah="${esc(r.id)}">Ubah</button><button class="kecil bahaya" data-pmhapus="${esc(r.id)}">Hapus</button></td>
        </tr>`).join('')}
      </tbody>
    </table>` +
    (cocok.length > PM_BATAS ? `<p class="redup">Menampilkan ${PM_BATAS} dari ${cocok.length} pemilih. Gunakan kolom pencarian untuk mempersempit.</p>` : '');
}

function pmBuka(id) {
  pmTutup();
  const d = D.desa.find((x) => x.id === pmDesa);
  const lama = id ? (pmCache[pmDesa] || []).find((r) => r.id === id) : null;
  if (id && !lama) return;
  const tpsOpsi = Array.from({ length: siJmlTps(d) }, (_, i) => i + 1).map((n) =>
    `<option value="${n}" ${lama && Number(lama.tps) === n ? 'selected' : ''}>TPS ${n}</option>`).join('');
  const el = document.createElement('div');
  el.id = 'pmModal';
  el.className = 'pm-lapis';
  el.innerHTML = `
    <form class="pm-modal" data-form="pemilih" autocomplete="off">
      <h3>${lama ? 'Ubah Data Pemilih' : 'Tambah Data Pemilih'}</h3>
      <p class="redup">Desa ${esc(d.nama)}</p>
      ${lama ? `<input type="hidden" name="id" value="${esc(lama.id)}">` : ''}
      <label>NIK (16 digit)<input name="nik" required inputmode="numeric" pattern="[0-9]{16}" maxlength="16" placeholder="6307..." value="${lama ? esc(lama.nik) : ''}"></label>
      <label>Nama Lengkap<input name="nama" required maxlength="80" value="${lama ? esc(lama.nama) : ''}"></label>
      <label>RT<input name="rt" required inputmode="numeric" pattern="[0-9]{1,3}" maxlength="3" placeholder="001" value="${lama ? esc(lama.rt) : ''}"></label>
      <label>Alamat<input name="alamat" maxlength="150" value="${lama ? esc(lama.alamat) : ''}"></label>
      <label>TPS<select name="tps">${tpsOpsi}</select></label>
      <p class="redup pm-catatan">No. undangan dibuat otomatis${lama ? ` (${esc(lama.noUndangan)})` : ''}.</p>
      <p class="db-peringatan" id="pmGalatForm" hidden></p>
      <div class="pm-aksi-form"><button type="button" class="ghost" data-pmtutup>Batal</button><button>Simpan</button></div>
    </form>`;
  document.body.appendChild(el);
  el.querySelector('input[name="nik"]').focus();
}

function pmTutup() {
  const el = document.getElementById('pmModal');
  if (el) el.remove();
}

async function pmSimpan(f) {
  const tombol = f.querySelector('button:not([data-pmtutup])');
  const data = Object.fromEntries(new FormData(f));
  data.desaId = pmDesa;
  const baru = !data.id;
  tombol.disabled = true;
  try {
    await api(baru ? 'tambahPemilih' : 'ubahPemilih', data);
    pmTutup();
    if (baru) { pmCari = ''; const c = $('#pmCari'); if (c) c.value = ''; } // pemilih baru pasti terlihat
    await pmMuat(data.desaId);
    pesan(baru ? 'Data pemilih tersimpan' : 'Data pemilih diperbarui');
  } catch (err) {
    const g = document.getElementById('pmGalatForm'); // pesan di dalam kotak isian, agar tidak tertutup
    if (g) { g.textContent = err.message; g.hidden = false; } else pesan(err.message, true);
    tombol.disabled = false;
  }
}

async function pmHapus(id) {
  const r = (pmCache[pmDesa] || []).find((x) => x.id === id);
  if (!r || !confirm(`Hapus data pemilih ${r.nama}?`)) return;
  try {
    await api('hapusPemilih', { id });
    await pmMuat(pmDesa);
    pesan('Data pemilih dihapus');
  } catch (err) {
    pesan(err.message, true);
  }
}

document.addEventListener('mousedown', (e) => { if (e.target.id === 'pmModal') pmTutup(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pmTutup(); });

/* ---------- Kelola Akun Petugas: ID Login Admin Kecamatan ---------- */
// Nama fungsi diawali "ak" agar tidak bentrok dengan rekap.js

function akRender() {
  const rows = [...D.kecamatan].sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
  $('#isi').innerHTML = `
    <div class="sx-kepala"><h2>Kelola Akun Petugas</h2>
      <p class="redup">Petugas kecamatan masuk di halaman /login hanya dengan ID Login. Perbarui ID Login bila perlu; ID lama langsung tidak berlaku.</p></div>
    <div class="kartu pm-kartu">
      <div class="pm-kepala"><h3>Akun Kecamatan (${rows.length})</h3></div>
      <div class="pm-tabel">${rows.length ? `
        <div class="ak-daftar" role="table">
          <div class="ak-baris ak-kepala" role="row"><span role="columnheader">Kecamatan</span><span role="columnheader">ID Login</span><span role="columnheader">Kelola Akun</span></div>${rows.map((r) => `
          <div class="ak-baris" role="row">
            <span class="ak-nama" role="cell">${esc(r.nama)}</span>
            <span class="ak-kol" role="cell"><span class="ak-id">${esc(String(r.id).toLowerCase())}</span></span>
            <span class="ak-kol" role="cell"><button class="kecil" data-akubah="${esc(r.id)}">Perbarui ID Login</button></span>
          </div>`).join('')}
        </div>` : '<p class="redup">Belum ada kecamatan.</p>'}
      </div>
    </div>`;
}

function akBuka(id) {
  pmTutup();
  const r = D.kecamatan.find((x) => x.id === id);
  if (!r) return;
  const el = document.createElement('div');
  el.id = 'pmModal';
  el.className = 'pm-lapis';
  el.innerHTML = `
    <form class="pm-modal" data-form="akunKec" autocomplete="off">
      <h3>Perbarui ID Login</h3>
      <p class="redup">Kecamatan ${esc(r.nama)} &middot; ID saat ini <b>${esc(String(r.id).toLowerCase())}</b></p>
      <input type="hidden" name="id" value="${esc(r.id)}">
      <label>ID Login baru (4 sampai 20 huruf kecil atau angka, diawali huruf)
        <input name="idBaru" required minlength="4" maxlength="20" pattern="[a-z][a-z0-9]{3,19}" value="${esc(String(r.id).toLowerCase())}" autocapitalize="none" spellcheck="false">
      </label>
      <button type="button" class="kecil ghost" data-akacak>Buat ID acak</button>
      <p class="redup pm-catatan">ID lama langsung tidak berlaku, dan petugas yang sedang masuk akan keluar otomatis. Bagikan ID baru kepada petugas kecamatan.</p>
      <p class="db-peringatan" id="pmGalatForm" hidden></p>
      <div class="pm-aksi-form"><button type="button" class="ghost" data-pmtutup>Batal</button><button>Simpan</button></div>
    </form>`;
  document.body.appendChild(el);
  const i = el.querySelector('input[name="idBaru"]');
  i.focus();
  i.select();
}

// "KC" + 6 karakter acak, sama bentuknya dengan ID bawaan
function akAcak() {
  const b = new Uint8Array(3);
  crypto.getRandomValues(b);
  return 'kc' + [...b].map((n) => n.toString(16).padStart(2, '0')).join('');
}

async function akSimpan(f) {
  const tombol = f.querySelector('button:not([data-pmtutup]):not([data-akacak])');
  const data = Object.fromEntries(new FormData(f));
  data.idBaru = String(data.idBaru || '').trim().toLowerCase();
  tombol.disabled = true;
  try {
    await api('ubahIdKecamatan', data);
    pmTutup();
    await muat();
    pesan('ID Login diperbarui');
  } catch (err) {
    const g = document.getElementById('pmGalatForm');
    if (g) { g.textContent = err.message; g.hidden = false; } else pesan(err.message, true);
    tombol.disabled = false;
  }
}

/* ---------- Setup Pilkades: Jadwal Pilkades ---------- */
// Nama fungsi diawali "jd" agar tidak bentrok dengan rekap.js

const jdTanggal = (t) => new Date(t + 'T00:00:00');
const jdPanjang = (t) => jdTanggal(t).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function jdRender() {
  const tgl = (D.jadwal && D.jadwal.tanggal) || '';
  let status = '<p class="jd-kosong">Tanggal Pilkades belum ditentukan.</p>';
  if (tgl) {
    const hariIni = new Date();
    hariIni.setHours(0, 0, 0, 0);
    const selisih = Math.round((jdTanggal(tgl) - hariIni) / 86400000);
    const ket = selisih > 0 ? `${selisih} hari lagi` : selisih === 0 ? 'Hari ini' : 'Sudah terlaksana';
    status = `<span>Pilkades Serentak dilaksanakan</span><b>${esc(jdPanjang(tgl))}</b><small>${ket}</small>`;
  }
  $('#isi').innerHTML = `
    <div class="sx-kepala"><h2>Jadwal Pilkades</h2><p class="redup">Tentukan tanggal pelaksanaan Pilkades Serentak.</p></div>
    <div class="jd-status ${tgl ? '' : 'kosong'}">${status}</div>
    <form class="kartu sx-form" data-form="simpanJadwal">
      <h3>Tanggal Pelaksanaan</h3>
      <label>Tanggal Pilkades<input name="tanggal" type="date" required value="${esc(tgl)}"></label>
      <button>Simpan Jadwal</button>
    </form>
    ${tgl ? '<p><button class="kecil bahaya" data-hapus="hapusJadwal" data-id="jadwal">Hapus jadwal</button></p>' : ''}`;
}

/* ---------- Dashboard: ringkasan ringan tanpa foto ---------- */

const dbAngka = (n) => Number(n).toLocaleString('id-ID');

function renderDashboard() {
  // TPS desa: sebanyak yang terdaftar (jmlTps atau petugas), mana yang lebih besar
  const totalTps = (d) => Math.max(siJmlTps(d), D.tps.filter((t) => t.desaId === d.id).length);
  const tpsMasuk = (d) => Math.min(totalTps(d), siBarisDesa(d).length);
  const sah = (rows) => rows.reduce((a, r) => a + jumlah(Object.values(r.suara)), 0);
  const tidakSah = (rows) => rows.reduce((a, r) => a + (Number(r.tidakSah) || 0), 0);
  const persen = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  const tpsN = D.desa.reduce((a, d) => a + tpsMasuk(d), 0), tpsM = D.desa.reduce((a, d) => a + totalTps(d), 0);
  const desaN = D.desa.filter((d) => tpsMasuk(d) >= totalTps(d)).length;
  const sahAll = sah(D.suara), tsAll = tidakSah(D.suara);

  const kartu = (label, nilai, ket, kelas) =>
    `<div class="db-kartu ${kelas || ''}"><span>${label}</span><b>${nilai}</b><small>${ket}</small></div>`;

  // Satu baris per kecamatan
  const tabelRows = D.kecamatan.map((k) => {
    const ds = D.desa.filter((d) => d.kecId === k.id), ids = ds.map((d) => d.id);
    const rows = D.suara.filter((r) => ids.includes(r.desaId));
    const selesai = ds.filter((d) => tpsMasuk(d) >= totalTps(d)).length;
    return { nama: k.nama, c2: `${selesai}/${ds.length}`, n: ds.reduce((a, d) => a + tpsMasuk(d), 0), m: ds.reduce((a, d) => a + totalTps(d), 0), sah: sah(rows), ts: tidakSah(rows) };
  });

  const namaDesa = (id) => D.desa.find((d) => d.id === id);
  const terbaru = [...D.suara].sort((a, b) => String(b.waktu).localeCompare(String(a.waktu))).slice(0, 6);
  const tanpaCalon = D.desa.filter((d) => !D.calon.some((c) => c.desaId === d.id));

  $('#isi').innerHTML = `
    <div class="db-kepala">
      <div><h2>Dashboard</h2><p class="redup">Ringkasan Quick Count Pilkades Serentak. Hasil hitung cepat, bukan hasil resmi.</p></div>
      <div class="db-aksi">
        <button class="kecil ghost" data-segar>Segarkan data</button>
      </div>
    </div>

    <div class="db-hero">
      <div><span>Progres input suara</span><b>${persen(tpsN, tpsM)}%</b><small>${dbAngka(tpsN)} dari ${dbAngka(tpsM)} TPS sudah masuk</small></div>
      <i class="sx-bar"><i style="width:${persen(tpsN, tpsM)}%"></i></i>
    </div>

    <div class="db-stat">
      ${kartu('Kecamatan', dbAngka(D.kecamatan.length), 'terdaftar')}
      ${kartu('Desa', dbAngka(D.desa.length), `${dbAngka(desaN)} desa selesai`)}
      ${kartu('Calon Kades', dbAngka(D.calon.length), 'seluruh desa')}
      ${kartu('TPS masuk', `${dbAngka(tpsN)}<small>/${dbAngka(tpsM)}</small>`, 'sudah diinput')}
      ${kartu('Suara sah', dbAngka(sahAll), 'seluruh TPS masuk', 'hijau')}
      ${kartu('Suara tidak sah', dbAngka(tsAll), 'seluruh TPS masuk', 'kuning')}
    </div>

    <div class="db-dua">
      <div class="kartu">
        <h3>Per Kecamatan</h3>
        <div class="db-tabel">
          <div class="db-baris db-judul"><span>Kecamatan</span><span>Desa</span><span>TPS</span><span class="db-sah">Suara sah</span><span class="db-sah">Tidak sah</span><span></span></div>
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

/* ---------- Input Hasil Suara (Superadmin) ---------- */
// Nama fungsi diawali "si" agar tidak bentrok dengan rekap.js

const siJmlTps = (d) => Math.max(1, Math.floor(Number(d.jmlTps)) || 1);
const siBarisDesa = (d) => D.suara.filter((s) => s.desaId === d.id);
// hasil satu TPS (data lama tanpa nomor TPS dianggap TPS 1)
const siSuaraTps = (d, n) => siBarisDesa(d).find((s) => (Number(s.tps) || 1) === n);
const siTerisi = (d) => Math.min(siJmlTps(d), siBarisDesa(d).length);
const siSelesai = (d) => siTerisi(d) >= siJmlTps(d);
const siDesaKec = (kid) => D.desa.filter((d) => d.kecId === kid);
const siPaw = (d) => (d.jenis === 'PAW' ? ' <small class="paw">PAW</small>' : '');

const SI_IKON = {
  kosong: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  sebagian: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>',
  penuh: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/></svg>'
};

function siGo(layar) {
  layarSuara = layar;
  siEdit.clear();
  render();
  window.scrollTo(0, 0);
  $('#isi').scrollTop = 0; // yang bergulir kini area isi, bukan halaman
}

function renderSuara() {
  ({ beranda: siBeranda, desa: siDesa, form: siForm })[layarSuara.nama]();
}

function siBeranda() {
  const kec = D.kecamatan.filter((k) => siDesaKec(k.id).length);
  const semua = D.desa.filter((d) => kec.some((k) => k.id === d.kecId));
  const sudah = semua.filter(siSelesai).length;
  const tpsN = semua.reduce((a, d) => a + siTerisi(d), 0), tpsM = semua.reduce((a, d) => a + siJmlTps(d), 0);
  $('#isi').innerHTML = `
    <div class="sx-ringkas">
      <div><h2>Input Hasil Suara</h2><p class="redup">Pilih kecamatan, lalu desa, untuk mengisi, memperbaiki, atau menghapus hasil suara.</p></div>
      <div class="sx-stat">
        <div><b>${sudah}<small>/${semua.length}</small></b><span>Desa selesai</span></div>
        <div><b>${tpsN}<small>/${tpsM}</small></b><span>TPS diinput</span></div>
      </div>
      <i class="sx-bar"><i style="width:${tpsM ? (tpsN / tpsM) * 100 : 0}%"></i></i>
    </div>
    <div class="sx-rak">${kec.map((k) => {
      const desa = siDesaKec(k.id), n = desa.filter(siSelesai).length;
      const tN = desa.reduce((a, d) => a + siTerisi(d), 0), tM = desa.reduce((a, d) => a + siJmlTps(d), 0);
      const status = n === desa.length ? 'penuh' : tN ? 'sebagian' : 'kosong';
      return `<button class="sx-kartu ${status}" data-skec="${esc(k.id)}" title="${desa.length - n} desa belum selesai">
        <span class="sx-ikon">${SI_IKON[status]}</span>
        <span class="sx-teks">
          <span class="sx-label">${esc(k.nama)}</span>
          <span class="sx-besar">${n}<small> / ${desa.length} desa</small></span>
          <span class="sx-tps">TPS ${tN} / ${tM} diinput</span>
        </span>
        <i class="sx-bar"><i style="width:${(n / desa.length) * 100}%"></i></i>
      </button>`;
    }).join('') || '<div class="kartu">Belum ada desa. Desa ditambahkan oleh Admin Kecamatan.</div>'}</div>`;
}

function siDesa() {
  const k = D.kecamatan.find((x) => x.id === layarSuara.kec);
  const desa = siDesaKec(k.id);
  $('#isi').innerHTML = `
    <button class="sx-kembali" data-sberanda>&lsaquo; Semua kecamatan</button>
    <div class="sx-kepala"><h2>Kecamatan ${esc(k.nama)}</h2><p class="redup">${desa.filter(siSelesai).length} dari ${desa.length} desa selesai. Pilih desa.</p></div>
    <div class="sx-daftar">${desa.map((d) => {
      const t = siTerisi(d), m = siJmlTps(d);
      const status = t >= m ? 'ok' : t ? 'sebagian' : 'belum';
      const label = m === 1 ? (t ? 'Sudah diinput' : 'Belum diinput') : t >= m ? `Selesai (${m} TPS)` : `${t} dari ${m} TPS`;
      return `<button class="sx-desa ${status}" data-sdesa="${esc(d.id)}">
        <span class="sx-info"><b>${esc(d.nama)}${siPaw(d)}</b><small>${m} TPS</small></span>
        <span class="sx-lencana ${status}">${label}</span>
        <i class="sx-bar"><i style="width:${(t / m) * 100}%"></i></i>
      </button>`;
    }).join('')}</div>`;
}

function siHitung(sah, tidakSah) {
  return `Suara sah <b>${sah}</b> &middot; Tidak sah <b>${tidakSah}</b> &middot; Total <b>${sah + tidakSah}</b>`;
}

const siEdit = new Set(); // nomor TPS (desa yang sedang dibuka) yang dibuka untuk diedit
const siAng = (x) => Number(x).toLocaleString('id-ID');

// Tiga tombol sejajar: Simpan | Edit | Kosongkan
// mode: 'baru' (belum ada data), 'lihat' (data tersimpan, hanya baca), 'edit' (sedang mengedit data tersimpan)
function siTombol(n, mode) {
  const simpan = mode === 'lihat'
    ? '<button type="button" class="b-simpan" disabled>Simpan</button>'
    : '<button class="b-simpan">Simpan</button>';
  const edit = mode === 'edit'
    ? `<button type="button" class="b-edit" data-sbatal="${n}">Batal</button>`
    : `<button type="button" class="b-edit" data-sedit="${n}">Edit</button>`;
  return `<div class="sx-aksi-tiga">${simpan}${edit}<button type="button" class="b-kosong" data-skosong="${n}">Kosongkan</button></div>`;
}

const siAngka = (nama, label, val) =>
  `<label class="sx-isi"><span class="sx-nama">${label}</span><input name="${esc(nama)}" type="number" inputmode="numeric" min="0" step="1" required value="${val ?? ''}"></label>`;

// Satu TPS: bila sudah ada suara tampil sebagai angka, bila belum / sedang diedit tampil sebagai kolom isian
function siKartuTps(d, n) {
  const calon = D.calon.filter((c) => c.desaId === d.id).sort((a, b) => a.noUrut - b.noUrut);
  const banyak = siJmlTps(d) > 1;
  const lama = siSuaraTps(d, n);
  const judul = banyak
    ? `<h3>TPS ${n}${lama ? ' <span class="sx-lencana ok">Sudah diinput</span>' : ''}</h3>`
    : (lama ? '<p><span class="sx-lencana ok">Sudah diinput</span></p>' : '');
  const waktu = lama ? `<p class="redup">Diinput ${esc(new Date(lama.waktu).toLocaleString('id-ID'))}</p>` : '';

  if (lama && !siEdit.has(n)) {
    const sah = jumlah(calon.map((c) => lama.suara[c.id] || 0));
    return `<section class="kartu sx-hasil" data-tps="${n}">
      ${judul}${waktu}
      <ul class="sx-daftar-hasil">
        ${calon.map((c) => `<li><span class="nomor">${esc(c.noUrut)}</span><span class="nm">${esc(c.nama)}</span><b>${siAng(lama.suara[c.id] || 0)}</b></li>`).join('')}
        <li class="sub"><span class="nm">Suara tidak sah</span><b>${siAng(lama.tidakSah || 0)}</b></li>
        <li class="total"><span class="nm">Total suara masuk</span><b>${siAng(sah + Number(lama.tidakSah || 0))}</b></li>
      </ul>
      ${siTombol(n, 'lihat')}
    </section>`;
  }
  return `<form class="kartu sx-form-tps" data-form="inputSuara" data-tps="${n}">
    ${judul}${waktu}
    ${lama ? '<p class="redup">Sedang mengedit. Angka lama akan diganti setelah disimpan.</p>' : ''}
    ${calon.map((c) => siAngka(c.id, `<span class="nomor">${esc(c.noUrut)}</span>${esc(c.nama)}`, lama?.suara[c.id])).join('')}
    ${siAngka('tidakSah', 'Suara tidak sah', lama?.tidakSah)}
    ${siTombol(n, lama ? 'edit' : 'baru')}
  </form>`;
}

const siInfoTeks = (d) => `${siTerisi(d)} dari ${siJmlTps(d)} TPS sudah diinput. Isi dan simpan tiap TPS di kolomnya masing-masing.`;

// Semua TPS desa langsung tampil berdampingan, tanpa memilih TPS lebih dulu
function siForm() {
  const d = D.desa.find((x) => x.id === layarSuara.desa);
  const k = D.kecamatan.find((x) => x.id === d.kecId);
  const banyak = siJmlTps(d) > 1;
  const kembali = `<button class="sx-kembali" data-skec="${esc(k.id)}">&lsaquo; Daftar desa</button>`;
  if (!D.calon.some((c) => c.desaId === d.id)) {
    $('#isi').innerHTML = `${kembali}<div class="kartu">Calon desa ${esc(d.nama)} belum diisi. Isi dulu di menu Data Calon.</div>`;
    return;
  }
  $('#isi').innerHTML = `
    ${kembali}
    <div class="sx-kepala"><p class="redup">Kecamatan ${esc(k.nama)}</p><h2>Desa ${esc(d.nama)}${siPaw(d)}</h2>
      ${banyak ? `<p class="redup" id="sxInfoTps">${siInfoTeks(d)}</p>` : ''}</div>
    <div class="${banyak ? 'sx-form-banyak' : 'sx-form-satu'}">${Array.from({ length: siJmlTps(d) }, (_, i) => siKartuTps(d, i + 1)).join('')}</div>`;
}

// Ganti kartu satu TPS tanpa menggambar ulang kartu TPS lain (isian TPS lain tidak hilang)
function siGantiKartu(d, n) {
  const el = document.querySelector(`#isi [data-tps="${n}"]`);
  if (el) el.outerHTML = siKartuTps(d, n);
  const info = $('#sxInfoTps');
  if (info) info.textContent = siInfoTeks(d);
}

async function simpanInput(f) {
  const tombol = f.querySelector('.b-simpan');
  const { tidakSah, ...suara } = Object.fromEntries(new FormData(f));
  const d = D.desa.find((x) => x.id === layarSuara.desa), n = Number(f.dataset.tps) || 1;
  const nama = `Desa ${d.nama}${siJmlTps(d) > 1 ? ' - TPS ' + n : ''}`;
  if (!confirm(`${nama}\nSuara sah ${jumlah(Object.values(suara))}, tidak sah ${tidakSah}. Simpan?`)) return;
  tombol.disabled = true;
  try {
    await api('simpanSuaraDesa', { desaId: d.id, tps: n, suara, tidakSah });
    terapkanData(await api('muat'));
    siEdit.delete(n);
    siGantiKartu(D.desa.find((x) => x.id === d.id), n); // kolom TPS ini berubah menjadi angka hasil
    pesan(`${nama} berhasil disimpan`);
  } catch (err) {
    pesan(err.message, true);
    tombol.disabled = false;
  }
}

// Kosongkan: bila sudah tersimpan, hasil TPS dihapus dari server (status kembali "Belum diinput").
// Bila belum pernah disimpan, hanya isian di layar yang dikosongkan.
async function siKosongkan(b, n) {
  const d = D.desa.find((x) => x.id === layarSuara.desa);
  if (!d) return;
  if (!siSuaraTps(d, n)) {
    const el = document.querySelector(`#isi [data-tps="${n}"]`);
    el?.querySelectorAll('input').forEach((i) => (i.value = ''));
    el?.querySelector('input')?.focus();
    return;
  }
  const nama = `${siJmlTps(d) > 1 ? 'TPS ' + n + ' ' : ''}desa ${d.nama}`;
  if (!confirm(`Kosongkan hasil suara ${nama}?\n\nData yang sudah tersimpan dihapus dan statusnya kembali "Belum diinput".`)) return;
  b.disabled = true;
  try {
    await api('hapusSuaraTps', { desaId: d.id, tps: n });
    terapkanData(await api('muat'));
    siEdit.delete(n);
    siGantiKartu(D.desa.find((x) => x.id === d.id), n);
    pesan(`Hasil suara ${nama} dikosongkan`);
  } catch (err) {
    pesan(err.message, true);
    b.disabled = false;
  }
}

// Buka / batalkan mode edit satu TPS
function siUbahMode(n, buka) {
  const d = D.desa.find((x) => x.id === layarSuara.desa);
  if (!d) return;
  if (buka && !siSuaraTps(d, n)) { document.querySelector(`#isi [data-tps="${n}"] input`)?.focus(); return; }
  if (buka) siEdit.add(n); else siEdit.delete(n);
  siGantiKartu(d, n);
}

document.addEventListener('input', (e) => {
  if (e.target.id === 'pmCari') { pmCari = e.target.value; pmGambar(); return; }
  if (e.target.dataset && e.target.dataset.kctps !== undefined) return kcHitung(e.target.closest('form'));
});

/* ---------- Laporan Hasil Suara (unduh) ---------- */
// Hanya desa yang SELURUH TPS-nya sudah diinput yang masuk laporan. Nama fungsi diawali "lp" agar tidak bentrok dengan rekap.js

let lpKec = ''; // '' = semua kecamatan (Admin Kecamatan hanya punya satu)

const lpNamaKec = (id) => (D.kecamatan.find((k) => k.id === id) || {}).nama || '';
const lpPersen = (a, b) => (b ? (a / b * 100).toFixed(2).replace('.', ',') + '%' : '0,00%');
const lpTgl = () => new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

// Hasil satu desa: jumlah per calon (seluruh TPS), per TPS, suara sah, tidak sah
function lpHasil(d) {
  const calon = D.calon.filter((c) => c.desaId === d.id).sort((a, b) => a.noUrut - b.noUrut);
  const rows = siBarisDesa(d).slice().sort((a, b) => (Number(a.tps) || 1) - (Number(b.tps) || 1));
  const n = (r, c) => Number(r.suara[c.id]) || 0;
  const per = calon.map((c) => ({ c, tps: rows.map((r) => n(r, c)), jml: rows.reduce((a, r) => a + n(r, c), 0) }));
  const sah = per.reduce((a, x) => a + x.jml, 0);
  const tsTps = rows.map((r) => Number(r.tidakSah) || 0), ts = tsTps.reduce((a, x) => a + x, 0);
  return { d, rows, per, sah, tsTps, ts, total: sah + ts };
}

function lpData() {
  const urut = (a, b) => lpNamaKec(a.kecId).localeCompare(lpNamaKec(b.kecId), 'id') || String(a.nama).localeCompare(String(b.nama), 'id');
  const semua = D.desa.filter((d) => !lpKec || d.kecId === lpKec).sort(urut);
  const selesai = semua.filter((d) => siSelesai(d) && D.calon.some((c) => c.desaId === d.id));
  return { semua, selesai, belum: semua.filter((d) => !selesai.includes(d)) };
}

function lpRender() {
  const { semua, selesai, belum } = lpData();
  const super_ = D.user.role === 'super';
  const hasil = selesai.map(lpHasil);
  const pilih = super_ ? `<label>Kecamatan<select id="lpKec"><option value="">Semua kecamatan</option>${D.kecamatan.map((k) =>
    `<option value="${esc(k.id)}" ${k.id === lpKec ? 'selected' : ''}>${esc(k.nama)}</option>`).join('')}</select></label>` : `<p class="redup" style="margin:0">Kecamatan <strong>${esc(D.user.nama)}</strong></p>`;
  const mati = selesai.length ? '' : 'disabled';
  $('#isi').innerHTML = `
    <div class="sx-kepala"><h2>Laporan Hasil Suara</h2><p class="redup">Unduh hasil suara desa yang seluruh TPS-nya sudah diinput. Hasil hitung cepat, bukan hasil resmi.</p></div>
    <div class="kartu">
      ${pilih}
      <p class="lp-ringkas"><b>${selesai.length}</b> dari ${semua.length} desa siap diunduh${belum.length ? ` &middot; ${belum.length} desa belum selesai tidak ikut dilaporkan` : ''}.</p>
      <div class="lp-aksi">
        <button class="kecil" data-lpxls="rekap" ${mati}>Unduh Excel (rekap per desa)</button>
        <button class="kecil" data-lpxls="tps" ${mati}>Unduh Excel (rinci per TPS)</button>
        <button class="kecil ghost" data-lpcetak ${mati}>Cetak / Simpan PDF</button>
      </div>
    </div>
    <div class="kartu pm-kartu">
      <div class="pm-kepala"><h3>Desa Siap Dilaporkan (${selesai.length})</h3></div>
      <div class="pm-tabel">${hasil.length ? `
        <table class="pm-tbl">
          <thead><tr><th>Desa</th><th>Kecamatan</th><th>TPS</th><th>Suara sah</th><th>Tidak sah</th><th>Total</th></tr></thead>
          <tbody>${hasil.map((h) => `
            <tr><td><b>${esc(h.d.nama)}</b></td><td>${esc(lpNamaKec(h.d.kecId))}</td><td>${siJmlTps(h.d)}</td>
              <td>${siAng(h.sah)}</td><td>${siAng(h.ts)}</td><td>${siAng(h.total)}</td></tr>`).join('')}
          </tbody>
        </table>` : '<p class="redup">Belum ada desa yang seluruh TPS-nya selesai diinput.</p>'}
      </div>
      ${belum.length ? `<p class="redup" style="margin-top:12px">Belum selesai: ${belum.slice(0, 12).map((d) => esc(d.nama)).join(', ')}${belum.length > 12 ? ', dan lainnya' : ''}.</p>` : ''}
    </div>`;
}

// File Excel (HTML tabel berekstensi .xls: terbuka langsung di Excel, tanpa pustaka tambahan)
function lpUnduhXls(nama, judul, kepala, baris) {
  const lebar = kepala.length;
  const td = (v, t) => `<td${t ? ' style="font-weight:bold;background:#e6eef7"' : ''}>${esc(v)}</td>`;
  const tr = (cells, t) => `<tr>${cells.map((v) => td(v, t)).join('')}</tr>`;
  const html = '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table border="1">' +
    `<tr><td colspan="${lebar}" style="font-weight:bold;font-size:14pt">${esc(judul)}</td></tr>` +
    `<tr><td colspan="${lebar}">Hasil hitung cepat sementara, bukan hasil resmi. Dicetak ${esc(lpTgl())}.</td></tr>` +
    tr(kepala, true) + baris.map((b) => (Array.isArray(b) ? tr(b) : tr(b.sel, true))).join('') + '</table></body></html>';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿', html], { type: 'application/vnd.ms-excel;charset=utf-8' }));
  a.download = nama;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function lpNamaFile(jenis) {
  const kec = lpKec ? lpNamaKec(lpKec) : D.user.role === 'kec' ? D.user.nama : 'Semua-Kecamatan';
  return `Laporan-Suara-${jenis}-${kec}-${new Date().toLocaleDateString('sv-SE')}.xls`.replace(/[^A-Za-z0-9._-]+/g, '-');
}

function lpExcel(jenis) {
  const hasil = lpData().selesai.map(lpHasil);
  if (!hasil.length) return pesan('Belum ada desa yang selesai diinput', true);
  const judul = 'Laporan Hasil Hitung Cepat Pilkades Serentak Kab. Hulu Sungai Utara';
  const baris = [];
  if (jenis === 'rekap') {
    hasil.forEach((h) => {
      const awal = [lpNamaKec(h.d.kecId), h.d.nama, h.d.jenis || 'Serentak', siJmlTps(h.d)];
      h.per.forEach((x) => baris.push([...awal, x.c.noUrut, x.c.nama, x.jml, lpPersen(x.jml, h.sah)]));
      baris.push({ sel: [...awal, '', 'Suara sah', h.sah, ''] });
      baris.push({ sel: [...awal, '', 'Suara tidak sah', h.ts, ''] });
      baris.push({ sel: [...awal, '', 'Total suara masuk', h.total, ''] });
    });
    return lpUnduhXls(lpNamaFile('Rekap-Desa'), judul, ['Kecamatan', 'Desa', 'Jenis', 'Jumlah TPS', 'No. Urut', 'Nama Calon / Uraian', 'Suara', 'Persen'], baris);
  }
  hasil.forEach((h) => h.rows.forEach((r, i) => {
    const t = Number(r.tps) || 1, awal = [lpNamaKec(h.d.kecId), h.d.nama, t];
    h.per.forEach((x) => baris.push([...awal, x.c.noUrut, x.c.nama, x.tps[i]]));
    const sah = h.per.reduce((a, x) => a + x.tps[i], 0);
    baris.push({ sel: [...awal, '', 'Suara sah', sah] });
    baris.push({ sel: [...awal, '', 'Suara tidak sah', h.tsTps[i]] });
    baris.push({ sel: [...awal, '', 'Total suara masuk', sah + h.tsTps[i]] });
  }));
  lpUnduhXls(lpNamaFile('Rinci-TPS'), judul, ['Kecamatan', 'Desa', 'TPS', 'No. Urut', 'Nama Calon / Uraian', 'Suara'], baris);
}

// Foto calon diunduh dari server hanya saat dibutuhkan (maks. 40 per permintaan), lalu disimpan di D.calon
async function lpMuatFoto(hasil) {
  const perlu = hasil.flatMap((h) => h.per.map((x) => x.c)).filter((c) => c.fotoV && !c.foto);
  for (let i = 0; i < perlu.length; i += 40) {
    const bagian = perlu.slice(i, i + 40), peta = await api('foto', { ids: bagian.map((c) => c.id) });
    bagian.forEach((c) => { if (peta[c.id]) c.foto = peta[c.id]; });
  }
}
const lpFoto = (c) => (c.foto && String(c.foto).startsWith('data:image/') ? `<img src="${c.foto}" alt="">` : '<span class="nof">-</span>');

// Narasi rangkuman di bawah kop laporan (ditulis dari data yang tampil di laporan)
function lpNarasi(dt, hasil) {
  const { semua, selesai } = dt;
  const kecN = new Set(semua.map((d) => d.kecId)).size;
  const tpsN = semua.reduce((a, d) => a + siJmlTps(d), 0);
  const calonN = D.calon.filter((c) => semua.some((d) => d.id === c.desaId)).length;
  const sah = hasil.reduce((a, h) => a + h.sah, 0), ts = hasil.reduce((a, h) => a + h.ts, 0);
  const satuKec = lpKec || D.user.role === 'kec';
  const wilayah = satuKec ? `di Kecamatan ${lpKec ? lpNamaKec(lpKec) : D.user.nama}` : `pada ${kecN} kecamatan`;
  const tgl = D.jadwal && D.jadwal.tanggal
    ? new Date(D.jadwal.tanggal + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const akhir = hasil.flatMap((h) => h.rows.map((r) => r.waktu)).filter(Boolean).sort().pop();
  const zona = { timeZone: 'Asia/Makassar' };
  const hari = akhir ? new Date(akhir).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', ...zona }) : '';
  const jam = akhir ? new Date(akhir).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', ...zona }).replace(':', '.') + ' WITA' : '';
  let s = `Pemilihan Kepala Desa (Pilkades) Serentak Kabupaten Hulu Sungai Utara${tgl ? ` dilaksanakan pada ${tgl}` : ''} di ${semua.length} desa ${wilayah} dengan ${tpsN} TPS, diikuti ${calonN} calon kepala desa. ` +
    `Hingga laporan ini disusun, ${selesai.length} dari ${semua.length} desa telah selesai diinput seluruh TPS-nya, dengan ${siAng(sah)} suara sah dan ${siAng(ts)} suara tidak sah (total ${siAng(sah + ts)} suara masuk). `;
  if (akhir) s += selesai.length === semua.length ? `Hitung cepat selesai pada ${hari} pukul ${jam}.` : `Data terakhir masuk pada ${hari} pukul ${jam}; hitung cepat masih berlangsung.`;
  return s;
}

// Cetak / simpan PDF lewat dialog cetak browser (pilih "Simpan sebagai PDF")
async function lpCetak() {
  const dt = lpData(), hasil = dt.selesai.map(lpHasil);
  if (!hasil.length) return pesan('Belum ada desa yang selesai diinput', true);
  pesan('Menyiapkan laporan dan foto calon...');
  try { await lpMuatFoto(hasil); } catch (err) { pesan('Foto calon tidak dapat dimuat, laporan dibuat tanpa foto', true); }
  const blok = hasil.map((h) => {
    const banyak = h.rows.length > 1;
    const kepalaTps = banyak ? h.rows.map((r) => `<th class="n">TPS ${Number(r.tps) || 1}</th>`).join('') : '';
    const sel = (a) => (banyak ? a.map((v) => `<td class="n">${siAng(v)}</td>`).join('') : '');
    return `<section>
      <h2>Desa ${esc(h.d.nama)}${h.d.jenis === 'PAW' ? ' (PAW)' : ''}</h2>
      <p class="ket">Kecamatan ${esc(lpNamaKec(h.d.kecId))} &middot; ${siJmlTps(h.d)} TPS</p>
      <table class="hs"><colgroup><col class="c-no"><col class="c-ft"><col>${h.rows.map(() => (banyak ? '<col class="c-n">' : '')).join('')}<col class="c-n"><col class="c-p"></colgroup><thead><tr><th class="no">No</th><th class="ft">Foto</th><th>Nama Calon</th>${kepalaTps}<th class="n">Jumlah</th><th class="n">Persen</th></tr></thead><tbody>
        ${h.per.map((x) => `<tr><td class="no">${esc(x.c.noUrut)}</td><td class="ft">${lpFoto(x.c)}</td><td>${esc(x.c.nama)}</td>${sel(x.tps)}<td class="n"><b>${siAng(x.jml)}</b></td><td class="n">${lpPersen(x.jml, h.sah)}</td></tr>`).join('')}
        <tr class="sub"><td colspan="3">Suara sah</td>${sel(h.rows.map((_, i) => h.per.reduce((a, x) => a + x.tps[i], 0)))}<td class="n">${siAng(h.sah)}</td><td></td></tr>
        <tr class="sub"><td colspan="3">Suara tidak sah</td>${sel(h.tsTps)}<td class="n">${siAng(h.ts)}</td><td></td></tr>
        <tr class="tot"><td colspan="3">Total suara masuk</td>${sel(h.rows.map((_, i) => h.per.reduce((a, x) => a + x.tps[i], 0) + h.tsTps[i]))}<td class="n">${siAng(h.total)}</td><td></td></tr>
      </tbody></table></section>`;
  }).join('');
  const logo = (f) => new URL('../' + f, location.href).href; // logo ada satu folder di atas halaman ini
  const kec = lpKec ? `Kecamatan ${esc(lpNamaKec(lpKec))}` : D.user.role === 'kec' ? `Kecamatan ${esc(D.user.nama)}` : 'Seluruh Kecamatan';
  const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Laporan Hasil Suara Pilkades</title><style>
    @page { size:A4; margin:14mm; }
    body { font:12px/1.4 Arial,Helvetica,sans-serif; color:#111; margin:0; }
    .kop { display:flex; align-items:center; gap:14px; margin:0 0 10px; padding-bottom:8px; border-bottom:3px double #0a2a5e; } .kop > div { flex:1; text-align:center; } .kop img { height:56px; width:auto; object-fit:contain; }
    h1 { margin:0 0 2px; font-size:17px; } .sub0 { margin:0 0 4px; font-size:13px; font-weight:700; }
    .cat { margin:0 0 14px; font-size:11px; color:#444; }
    section { margin:0 0 16px; break-inside:avoid; page-break-inside:avoid; }
    h2 { margin:0; font-size:14px; } .ket { margin:0 0 4px; color:#444; }
    table.hs { width:100%; table-layout:fixed; border-collapse:collapse; } .c-no { width:32px; } .c-ft { width:54px; } .c-n { width:60px; } .c-p { width:66px; } .hs .no { text-align:center; } .hs td { overflow-wrap:anywhere; } .hs th, .hs td { padding:4px 7px; border:1px solid #999; text-align:left; }
    .hs .ft { width:46px; text-align:center; } .ft img { display:block; width:40px; height:50px; object-fit:cover; margin:0 auto; border:1px solid #999; } .nof { color:#999; }
    .hs th { background:#e6eef7; } .hs .n { text-align:right; white-space:nowrap; } .sub td { background:#f6f6f6; } .tot td { font-weight:700; background:#e6eef7; }
    table.lay { width:100%; border-collapse:collapse; } table.lay > tbody > tr > td, table.lay > tfoot > tr > td { padding:0; border:0; }
    .narasi { margin:0 0 8px; text-align:justify; line-height:1.55; }
    .kaki { margin-top:10px; padding-top:6px; border-top:1px solid #999; text-align:center; font-size:10.5px; color:#444; line-height:1.4; }
  </style></head><body>
  <table class="lay"><tbody><tr><td>
    <div class="kop">
      <img src="${logo('logo-pemda.png')}" alt="" onerror="this.style.visibility='hidden'">
      <div><h1>Laporan Hasil Hitung Cepat Pilkades Serentak</h1><p class="sub0">Kab. Hulu Sungai Utara &middot; ${kec}</p></div>
      <img src="${logo('logo-bangkit.png')}" alt="" onerror="this.style.visibility='hidden'">
    </div>
    <p class="narasi">${esc(lpNarasi(dt, hasil))}</p>
    <p class="cat">Hasil hitung cepat sementara, bukan hasil resmi. Hanya desa yang seluruh TPS-nya sudah diinput (${hasil.length} desa). Dicetak ${esc(lpTgl())}.</p>
    ${blok}
  </td></tr></tbody>
  <tfoot><tr><td><div class="kaki">Web ini menampilkan hasil hitung cepat sementara, bukan hasil resmi<br>Support by Dinas Pemberdayaan Masyarakat dan Desa</div></td></tr></tfoot></table>
  </body></html>`;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const w = f.contentWindow;
  w.document.open();
  w.document.write(html);
  w.document.close();
  await Promise.all([...w.document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
  w.focus();
  w.print();
  setTimeout(() => f.remove(), 3000);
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
  if (el.id === 'pilihKecamatan') { kcPilih = el.value; renderKec(); return; }
  if (el.dataset.kcikut !== undefined) {
    const r = el.closest('[data-kcbaris]');
    r.classList.toggle('mati', !el.checked);
    r.querySelector('[data-kctps]').disabled = !el.checked;
    kcHitung(el.closest('form'));
    return;
  }
  if (el.id === 'pmKec') { pmKec = el.value; pmDesa = ''; pmCari = ''; pmRender(); return; }
  if (el.id === 'lpKec') { lpKec = el.value; lpRender(); return; }
  if (el.id === 'pmDesa') { pmDesa = el.value; pmCari = ''; pmRender(); return; }
  if (el.id === 'pilihKec') { kecPilih = el.value; renderCalon(); return; }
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
  if (aksi === 'inputSuara') return simpanInput(f);
  if (aksi === 'desaPilkades') return kcSimpan(f);
  if (aksi === 'pemilih') return pmSimpan(f);
  if (aksi === 'akunKec') return akSimpan(f);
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
    if (b.dataset.grup) { jdBukaSetup = !jdBukaSetup; renderMenu(); } // hanya menu; isian di halaman tidak terhapus
    else if (b.dataset.tab) {
      tabAktif = b.dataset.tab;
      if (JD_SUBMENU.some(([k]) => k === tabAktif)) jdBukaSetup = true;
      if (tabAktif === 'suara') layarSuara = { nama: 'beranda' };
      document.body.classList.remove('menu-buka');
      render(); siapkanFoto(); segarkanLatar(); // tampil seketika, tanpa menunggu server
      $('#isi').scrollTop = 0;
    }
    else if (b.id === 'burger') document.body.classList.toggle('menu-buka');
    else if (b.id === 'keluar') { api('logout').catch(() => {}); keluar(); }
    else if ('segar' in b.dataset) { await muat(); pesan('Data diperbarui'); }
    else if (b.dataset.lpxls) lpExcel(b.dataset.lpxls);
    else if ('lpcetak' in b.dataset) await lpCetak();
    else if (b.dataset.akubah) akBuka(b.dataset.akubah);
    else if ('akacak' in b.dataset) { const i = document.querySelector('#pmModal input[name="idBaru"]'); if (i) { i.value = akAcak(); i.focus(); } }
    else if ('pmtambah' in b.dataset) pmBuka();
    else if (b.dataset.pmubah) pmBuka(b.dataset.pmubah);
    else if (b.dataset.pmhapus) await pmHapus(b.dataset.pmhapus);
    else if ('pmtutup' in b.dataset) pmTutup();
    else if ('pmulang' in b.dataset) { pmGalat = ''; pmGambar(); pmMuat(pmDesa); }
    else if (b.dataset.skosong) await siKosongkan(b, Number(b.dataset.skosong));
    else if (b.dataset.sedit) siUbahMode(Number(b.dataset.sedit), true);
    else if (b.dataset.sbatal) siUbahMode(Number(b.dataset.sbatal), false);
    else if ('sberanda' in b.dataset) siGo({ nama: 'beranda' });
    else if (b.dataset.skec) siGo({ nama: 'desa', kec: b.dataset.skec });
    else if (b.dataset.sdesa) siGo({ nama: 'form', desa: b.dataset.sdesa });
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

// ID Login kecamatan selalu huruf kecil, juga saat diketik
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t && t.name === 'idBaru') { const p = t.selectionStart; t.value = t.value.toLowerCase(); try { t.setSelectionRange(p, p); } catch (_) {} }
});
