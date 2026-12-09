const $ = (s) => document.querySelector(s);
const NAMA_ROLE = { super: 'Superadmin', kec: 'Admin Kecamatan', desa: 'Admin Desa', petugas: 'Petugas Desa' };

// Halaman: 'login' (Admin Kecamatan, hanya ID) atau 'spadmin' (Superadmin, hanya PIN). Ditentukan di index.html tiap halaman.
const HALAMAN = window.HALAMAN || 'login';
const ROLE_HALAMAN = { login: 'kec', spadmin: 'super' };
const KUNCI_TOKEN = 'token_' + HALAMAN;
let token = sessionStorage.getItem(KUNCI_TOKEN);
let D = null;          // data dari server
let tabAktif = 'rekap';
let layarSuara = { nama: 'beranda' }; // tab Input Hasil Suara: beranda | desa | tps | form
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
  if (D.user.role === 'super' && tabAktif === 'rekap') tabAktif = 'dashboard'; // Superadmin memakai Dashboard
  render(); // menu tampil dulu; foto menyusul di latar belakang
  // Superadmin: foto hanya diperlukan di tab Data Calon (Dashboard dan Input Suara tanpa foto, jauh lebih ringan)
  if (D.user.role === 'super' && tabAktif !== 'calon') return;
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
  token = null; D = null; tabAktif = 'rekap'; layarSuara = { nama: 'beranda' };
  sessionStorage.removeItem(KUNCI_TOKEN);
  render();
}

/* ---------- Tampilan ---------- */

function renderRekap() {
  $('#isi').innerHTML = '<p><button class="kecil" data-segar>Segarkan data</button></p>' + htmlRekap();
}

function render() {
  $('#isi').className = D && (tabAktif === 'dashboard' || (tabAktif === 'suara' && ['beranda', 'desa'].includes(layarSuara.nama))) ? 'lebar' : '';
  $('#keluar').hidden = $('#tab').hidden = $('#burger').hidden = !D;
  document.body.classList.toggle('masuk', !!D);
  if (!D) { $('#siapa').textContent = ''; return renderLogin(); }
  const u = D.user;
  $('#siapa').textContent = `${NAMA_ROLE[u.role]} · ${u.nama}`;

  const tabs = [u.role === 'super' ? ['dashboard', 'Dashboard'] : ['rekap', 'Rekap Suara']].concat({
    super: [['suara', 'Input Hasil Suara'], ['kec', 'Kecamatan'], ['calon', 'Data Calon']],
    kec: [['desa', 'Desa'], ['calon', 'Data Calon']],
    desa: [['petugas', 'Petugas & TPS'], ['input', 'Input Suara']],
    petugas: [['input', 'Input Suara']]
  }[u.role]);
  $('#tab').innerHTML = tabs.map(([k, v]) =>
    `<button data-tab="${k}" class="${k === tabAktif ? 'aktif' : ''}">${v}</button>`).join('');

  ({ rekap: renderRekap, kec: renderKec, desa: renderDesa, calon: renderCalon,
     petugas: renderPetugas, input: renderInput, suara: renderSuara, dashboard: renderDashboard })[tabAktif]();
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

/* ---------- Dashboard (Superadmin): ringkasan ringan tanpa foto ---------- */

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

  const kecRows = D.kecamatan.map((k) => {
    const ds = D.desa.filter((d) => d.kecId === k.id), ids = ds.map((d) => d.id);
    const rows = D.suara.filter((r) => ids.includes(r.desaId));
    const n = ds.reduce((a, d) => a + tpsMasuk(d), 0), m = ds.reduce((a, d) => a + totalTps(d), 0);
    return { k, ds, n, m, desaSelesai: ds.filter((d) => tpsMasuk(d) >= totalTps(d)).length, sah: sah(rows), ts: tidakSah(rows) };
  });

  const namaDesa = (id) => D.desa.find((d) => d.id === id);
  const terbaru = [...D.suara].sort((a, b) => String(b.waktu).localeCompare(String(a.waktu))).slice(0, 6);
  const tanpaCalon = D.desa.filter((d) => !D.calon.some((c) => c.desaId === d.id));

  $('#isi').innerHTML = `
    <div class="db-kepala">
      <div><h2>Dashboard</h2><p class="redup">Ringkasan Quick Count Pilkades Serentak. Hasil hitung cepat, bukan hasil resmi.</p></div>
      <div class="db-aksi">
        <button class="kecil" data-tab="suara">Input Hasil Suara</button>
        <button class="kecil ghost" data-tab="calon">Data Calon</button>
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
          ${kecRows.map((r) => `
          <div class="db-baris">
            <span><b>${esc(r.k.nama)}</b></span>
            <span>${r.desaSelesai}/${r.ds.length}</span>
            <span>${r.n}/${r.m}</span>
            <span class="db-sah">${dbAngka(r.sah)}</span>
            <span class="db-sah">${dbAngka(r.ts)}</span>
            <i class="sx-bar ${r.m && r.n >= r.m ? 'penuh' : ''}"><i style="width:${persen(r.n, r.m)}%"></i></i>
          </div>`).join('') || '<p class="redup">Belum ada kecamatan.</p>'}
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
  render();
  window.scrollTo(0, 0);
}

function renderSuara() {
  ({ beranda: siBeranda, desa: siDesa, tps: siTps, form: siForm })[layarSuara.nama]();
}

function siBeranda() {
  const kec = D.kecamatan.filter((k) => siDesaKec(k.id).length);
  const semua = D.desa.filter((d) => kec.some((k) => k.id === d.kecId));
  const sudah = semua.filter(siSelesai).length;
  const tpsN = semua.reduce((a, d) => a + siTerisi(d), 0), tpsM = semua.reduce((a, d) => a + siJmlTps(d), 0);
  $('#isi').innerHTML = `
    <div class="sx-ringkas">
      <div><h2>Input Hasil Suara</h2><p class="redup">Pilih kecamatan, lalu desa, untuk mengisi hasil suara.</p></div>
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

function siTps() {
  const d = D.desa.find((x) => x.id === layarSuara.desa);
  const k = D.kecamatan.find((x) => x.id === d.kecId);
  $('#isi').innerHTML = `
    <button class="sx-kembali" data-skec="${esc(k.id)}">&lsaquo; Daftar desa</button>
    <div class="sx-kepala"><h2>Desa ${esc(d.nama)}${siPaw(d)}</h2>
      <p class="redup">Kecamatan ${esc(k.nama)} &middot; ${siTerisi(d)} dari ${siJmlTps(d)} TPS sudah diinput. Pilih TPS.</p></div>
    <div class="sx-daftar">${Array.from({ length: siJmlTps(d) }, (_, i) => i + 1).map((n) => {
      const ada = siSuaraTps(d, n);
      return `<button class="sx-desa ${ada ? 'ok' : 'belum'}" data-sdesa="${esc(d.id)}" data-stps="${n}">
        <span class="sx-info"><b>TPS ${n}</b></span>
        <span class="sx-lencana ${ada ? 'ok' : 'belum'}">${ada ? 'Sudah diinput' : 'Belum diinput'}</span>
      </button>`;
    }).join('')}</div>`;
}

function siHitung(sah, tidakSah) {
  return `Suara sah <b>${sah}</b> &middot; Tidak sah <b>${tidakSah}</b> &middot; Total <b>${sah + tidakSah}</b>`;
}

function siForm() {
  const d = D.desa.find((x) => x.id === layarSuara.desa);
  const k = D.kecamatan.find((x) => x.id === d.kecId);
  const calon = D.calon.filter((c) => c.desaId === d.id).sort((a, b) => a.noUrut - b.noUrut);
  const banyak = siJmlTps(d) > 1, n = layarSuara.tps || 1;
  const lama = siSuaraTps(d, n);
  const kembali = banyak
    ? `<button class="sx-kembali" data-sdesa="${esc(d.id)}">&lsaquo; Pilih TPS</button>`
    : `<button class="sx-kembali" data-skec="${esc(k.id)}">&lsaquo; Daftar desa</button>`;
  if (!calon.length) {
    $('#isi').innerHTML = `${kembali}<div class="kartu">Calon desa ${esc(d.nama)} belum diisi. Isi dulu di menu Data Calon.</div>`;
    return;
  }
  const angka = (name, label, val) =>
    `<label class="sx-isi"><span class="sx-nama">${label}</span><input name="${esc(name)}" type="number" inputmode="numeric" min="0" step="1" required value="${val ?? ''}"></label>`;
  const sah0 = lama ? jumlah(Object.values(lama.suara)) : 0, ts0 = lama ? Number(lama.tidakSah) || 0 : 0;
  $('#isi').innerHTML = `
    ${kembali}
    <form class="kartu sx-form" data-form="inputSuara">
      <p class="redup">Kecamatan ${esc(k.nama)}</p>
      <h2>Desa ${esc(d.nama)}${siPaw(d)}${banyak ? ` &middot; TPS ${n}` : ''}</h2>
      ${lama ? `<p class="sx-info-lama">Sudah pernah diinput ${esc(new Date(lama.waktu).toLocaleString('id-ID'))}. Data akan diperbarui.</p>` : ''}
      ${calon.map((c) => angka(c.id, `<span class="nomor">${esc(c.noUrut)}</span>${esc(c.nama)}`, lama?.suara[c.id])).join('')}
      ${angka('tidakSah', 'Suara tidak sah', lama?.tidakSah)}
      <div class="sx-jumlah" id="sxJumlah">${siHitung(sah0, ts0)}</div>
      <button>${lama ? 'Perbarui' : 'Simpan'} Hasil Suara</button>
    </form>`;
}

async function simpanInput(f) {
  const tombol = f.querySelector('button');
  const { tidakSah, ...suara } = Object.fromEntries(new FormData(f));
  const d = D.desa.find((x) => x.id === layarSuara.desa), n = layarSuara.tps || 1;
  const nama = `Desa ${d.nama}${siJmlTps(d) > 1 ? ' - TPS ' + n : ''}`;
  if (!confirm(`${nama}\nSuara sah ${jumlah(Object.values(suara))}, tidak sah ${tidakSah}. Simpan?`)) return;
  tombol.disabled = true;
  try {
    await api('simpanSuaraDesa', { desaId: d.id, tps: n, suara, tidakSah });
    D = await api('muat');
    const d2 = D.desa.find((x) => x.id === d.id);
    // beberapa TPS: lanjut ke pilihan TPS sampai semuanya terisi; selain itu kembali ke daftar desa
    siGo(siJmlTps(d2) > 1 && !siSelesai(d2) ? { nama: 'tps', desa: d2.id } : { nama: 'desa', kec: d2.kecId });
    pesan(`${nama} berhasil disimpan`);
  } catch (err) {
    pesan(err.message, true);
    tombol.disabled = false;
  }
}

// Jumlah suara di formulir diperbarui saat mengetik
document.addEventListener('input', (e) => {
  const f = e.target.closest && e.target.closest('[data-form="inputSuara"]');
  const el = f && f.querySelector('#sxJumlah');
  if (!el) return;
  const { tidakSah, ...suara } = Object.fromEntries(new FormData(f));
  el.innerHTML = siHitung(jumlah(Object.values(suara).map((v) => v || 0)), Number(tidakSah) || 0);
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
  if (aksi === 'inputSuara') return simpanInput(f);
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
    if (b.dataset.tab) { tabAktif = b.dataset.tab; if (tabAktif === 'suara') layarSuara = { nama: 'beranda' }; document.body.classList.remove('menu-buka'); await muat(); }
    else if (b.id === 'burger') document.body.classList.toggle('menu-buka');
    else if (b.id === 'keluar') { api('logout').catch(() => {}); keluar(); }
    else if ('segar' in b.dataset) { await muat(); pesan('Data diperbarui'); }
    else if ('sberanda' in b.dataset) siGo({ nama: 'beranda' });
    else if (b.dataset.skec) siGo({ nama: 'desa', kec: b.dataset.skec });
    else if (b.dataset.sdesa) {
      const d = D.desa.find((x) => x.id === b.dataset.sdesa);
      siGo(b.dataset.stps ? { nama: 'form', desa: d.id, tps: Number(b.dataset.stps) }
        : siJmlTps(d) > 1 ? { nama: 'tps', desa: d.id } : { nama: 'form', desa: d.id, tps: 1 });
    }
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
