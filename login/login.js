const $ = (s) => document.querySelector(s);
const NAMA_ROLE = { kec: 'Admin Kecamatan' };

// File ini khusus halaman /login (Admin Kecamatan, hanya ID Login). Halaman Superadmin memakai spadmin/spadmin.js sendiri.
const HALAMAN = 'login';
const ROLE = 'kec';
const KUNCI_TOKEN = 'token_' + HALAMAN;
let token = sessionStorage.getItem(KUNCI_TOKEN);
let D = null;          // data dari server
let tabAktif = 'dashboard';
let layarSuara = { nama: 'desa' }; // tab Input Hasil Suara: desa | tps | form
let dataWaktu = 0;     // kapan data terakhir diambil dari server
let sedangMuat = null; // pembaruan latar belakang yang sedang berjalan
let fotoSiap = false;  // foto calon sudah diunduh
const USIA_DATA = 20000; // data dianggap lama setelah 20 detik
const TAB_AMAN = () => tabAktif === 'dashboard' || (tabAktif === 'suara' && layarSuara.nama !== 'form');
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
  kcBatasi(D);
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
// Admin Kecamatan hanya melihat dan mengelola kecamatannya sendiri (server juga sudah membatasi; ini lapisan kedua)
function kcBatasi(data) {
  const id = data.user && data.user.id;
  if (!id) return;
  data.kecamatan = data.kecamatan.filter((k) => k.id === id);
  data.desa = data.desa.filter((d) => d.kecId === id);
}
const kcIkut = (d) => String(d.ikut).toUpperCase() !== 'TIDAK';
function kcPisah(data) {
  data.desa = data.desa.filter(kcIkut);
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
  token = null; D = null; tabAktif = 'dashboard'; layarSuara = { nama: 'desa' };
  sessionStorage.removeItem(KUNCI_TOKEN);
  dataWaktu = 0; sedangMuat = null; fotoSiap = false;
  pmReset();
  render();
}

/* ---------- Tampilan ---------- */

function render() {
  $('#isi').className = D && (tabAktif === 'dashboard' || tabAktif === 'pemilih' || (tabAktif === 'suara' && (layarSuara.nama === 'desa' || (layarSuara.nama === 'form' && siJmlTps(D.desa.find((x) => x.id === layarSuara.desa) || {}) > 1)))) ? 'lebar' : '';
  $('#tab').hidden = $('#burger').hidden = !D;
  document.body.classList.toggle('masuk', !!D);
  if (!D) { $('#siapa').textContent = ''; return renderLogin(); }
  const u = D.user;
  $('#siapa').textContent = u.nama === NAMA_ROLE[u.role] ? u.nama : `${NAMA_ROLE[u.role]} · ${u.nama}`;

  renderMenu();
  ({ dashboard: renderDashboard, suara: renderSuara, calon: renderCalon, pemilih: pmRender })[tabAktif]();
}

// Menu samping: Dashboard, Data Calon, Data Pemilih, Input Hasil Suara, lalu tombol Keluar di bawah.
function renderMenu() {
  const tombol = ([k, v]) => `<button data-tab="${k}" class="${k === tabAktif ? 'aktif' : ''}">${v}</button>`;
  $('#tab').innerHTML = tombol(['dashboard', 'Dashboard']) + tombol(['calon', 'Data Calon']) + tombol(['pemilih', 'Data Pemilih']) + tombol(['suara', 'Input Hasil Suara']) +
    '<button id="keluar" class="sa-keluar ghost">Keluar</button>';
}

function renderLogin() {
  $('#isi').innerHTML = `
    <form class="kartu sx-login" data-form="login">
      <h2><span aria-hidden="true">&#128272;</span> Login Admin Kecamatan</h2>
      <p class="sx-login-info">Masukkan ID Login untuk mengelola Pilkades Serentak di kecamatan Anda.</p>
      <label>ID Login<input name="id" required autocomplete="username" autocapitalize="none" spellcheck="false" autofocus placeholder="Masukkan ID Login"></label>
      <button>Masuk</button>
      <p class="redup sx-login-info" style="margin:14px 0 0;font-size:13px">ID Login diberikan oleh Superadmin.</p>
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

let kecPilih = '', desaPilih = '';

function renderCalon() {
  const kec = D.kecamatan.filter((k) => D.desa.some((d) => d.kecId === k.id));
  if (!kec.length) {
    $('#isi').innerHTML = '<div class="kartu">Belum ada desa peserta Pilkades di kecamatan ini.</div>';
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
      <p class="redup" style="margin:0 0 10px">Kecamatan <strong>${esc(D.user.nama)}</strong></p>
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
    $('#isi').innerHTML = '<div class="kartu">Belum ada desa peserta Pilkades di kecamatan ini.</div>';
    return;
  }
  if (!kec.some((k) => k.id === pmKec)) pmKec = kec[0].id;
  const desa = D.desa.filter((d) => d.kecId === pmKec);
  if (!desa.some((d) => d.id === pmDesa)) pmDesa = desa[0].id;
  const opsi = (rows, pilih) => rows.map((r) =>
    `<option value="${esc(r.id)}" ${r.id === pilih ? 'selected' : ''}>${esc(r.nama)}</option>`).join('');

  $('#isi').innerHTML = `
    <div class="kartu">
      <p class="redup" style="margin:0 0 10px">Kecamatan <strong>${esc(D.user.nama)}</strong></p>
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

/* ---------- Input Hasil Suara (Admin Kecamatan) ---------- */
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
  ({ desa: siDesa, form: siForm })[layarSuara.nama]();
}

function siDesa() {
  const k = D.kecamatan.find((x) => x.id === D.user.id) || D.kecamatan[0];
  const desa = siDesaKec(k.id);
  $('#isi').innerHTML = `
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
});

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
  if (el.id === 'pmDesa') { pmDesa = el.value; pmCari = ''; pmRender(); return; }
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
  if (aksi === 'pemilih') return pmSimpan(f);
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
      if (tabAktif === 'suara') layarSuara = { nama: 'desa' };
      document.body.classList.remove('menu-buka');
      render(); siapkanFoto(); segarkanLatar(); // tampil seketika, tanpa menunggu server
      $('#isi').scrollTop = 0;
    }
    else if (b.id === 'burger') document.body.classList.toggle('menu-buka');
    else if (b.id === 'keluar') { api('logout').catch(() => {}); keluar(); }
    else if ('segar' in b.dataset) { await muat(); pesan('Data diperbarui'); }
    else if ('pmtambah' in b.dataset) pmBuka();
    else if (b.dataset.pmubah) pmBuka(b.dataset.pmubah);
    else if (b.dataset.pmhapus) await pmHapus(b.dataset.pmhapus);
    else if ('pmtutup' in b.dataset) pmTutup();
    else if ('pmulang' in b.dataset) { pmGalat = ''; pmGambar(); pmMuat(pmDesa); }
    else if (b.dataset.skosong) await siKosongkan(b, Number(b.dataset.skosong));
    else if (b.dataset.sedit) siUbahMode(Number(b.dataset.sedit), true);
    else if (b.dataset.sbatal) siUbahMode(Number(b.dataset.sbatal), false);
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

