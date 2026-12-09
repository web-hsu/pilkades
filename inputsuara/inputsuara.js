const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const jumlah = (a) => a.reduce((x, y) => x + Number(y), 0);

let token = sessionStorage.getItem('tokenInput');
let D = null;
let layar = { nama: 'beranda' };   // beranda | desa (daftar desa sebuah kecamatan) | form (semua TPS desa)
let timer;
const sedangEdit = new Set();   // nomor TPS (desa yang sedang dibuka) yang dibuka untuk diedit
const ang = (x) => Number(x).toLocaleString('id-ID');

function pesan(teks, salah) {
  const el = $('#pesan');
  el.textContent = teks;
  el.className = salah ? 'salah' : 'sukses';
  el.style.display = 'block';
  clearTimeout(timer);
  timer = setTimeout(() => (el.style.display = 'none'), 4500);
}

async function api(aksi, data) {
  if (!API_URL) throw new Error('API_URL di config.js belum diisi');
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

async function muat() { D = await api('muat'); }

function keluar() {
  token = null; D = null; layar = { nama: 'beranda' };
  sessionStorage.removeItem('tokenInput');
  render();
}

const jmlTps = (d) => Math.max(1, Math.floor(Number(d.jmlTps)) || 1);
const barisDesa = (d) => D.suara.filter((s) => s.desaId === d.id);
// hasil satu TPS (data lama tanpa nomor TPS dianggap TPS 1)
const suaraTps = (d, n) => barisDesa(d).find((s) => (Number(s.tps) || 1) === n);
const terisi = (d) => Math.min(jmlTps(d), barisDesa(d).length);
const selesai = (d) => terisi(d) >= jmlTps(d);
const desaKec = (kid) => D.desa.filter((d) => d.kecId === kid);

function render() {
  $('#keluar').hidden = !D;
  if (layar.nama !== 'form') sedangEdit.clear();
  window.scrollTo(0, 0);
  $('#isi').scrollTop = 0; // yang bergulir kini area isi, bukan halaman
  const dF = D && layar.nama === 'form' && D.desa.find((x) => x.id === layar.desa);
  $('#isi').className = D && (layar.nama !== 'form' || (dF && jmlTps(dF) > 1)) ? 'lebar' : '';
  if (!D) return renderLogin();
  if (layar.nama === 'desa') return renderDesa();
  if (layar.nama === 'form') return renderForm();
  renderBeranda();
}

function renderLogin() {
  $('#isi').innerHTML = `
    <form class="kartu sx-login" data-form="login">
      <h2><span aria-hidden="true">&#128272;</span> Login Input Suara</h2>
      <p class="sx-login-info">Masukkan password untuk mengisi hasil suara Pilkades Serentak.</p>
      <label>Password<input name="pin" type="password" required autocomplete="current-password" autofocus placeholder="Masukkan password"></label>
      <button>Masuk</button>
    </form>`;
}

const IKON = {
  kosong: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  sebagian: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>',
  penuh: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/></svg>'
};

function renderBeranda() {
  const kec = D.kecamatan.filter((k) => desaKec(k.id).length);
  const semua = D.desa.filter((d) => kec.some((k) => k.id === d.kecId));
  const sudah = semua.filter(selesai).length;
  const tpsSudah = semua.reduce((a, d) => a + terisi(d), 0), tpsSemua = semua.reduce((a, d) => a + jmlTps(d), 0);
  $('#isi').innerHTML = `
    <div class="ringkas"><span><b>${sudah}/${semua.length}</b> desa selesai &middot; <b>${tpsSudah}/${tpsSemua}</b> TPS diinput</span><small>Pilih kecamatan untuk mengisi hasil suara</small></div>
    <div class="rak">${kec.map((k) => {
      const desa = desaKec(k.id), n = desa.filter(selesai).length;
      const adaIsi = desa.some((d) => terisi(d));
      const tpsN = desa.reduce((a, d) => a + terisi(d), 0), tpsM = desa.reduce((a, d) => a + jmlTps(d), 0);
      const status = n === desa.length ? 'penuh' : adaIsi ? 'sebagian' : 'kosong';
      const ket = n === desa.length ? 'Semua desa sudah diinput' : `${desa.length - n} desa belum selesai`;
      return `<button class="kartu-kec ${status}" data-kec="${esc(k.id)}">
        <span class="ikon">${IKON[status]}</span>
        <span class="teks">
          <span class="label">${esc(k.nama)}</span>
          <span class="angka-besar">${n}<small> / ${desa.length} desa</small></span>
          <span class="tps"><b>TPS ${tpsN} / ${tpsM}</b> diinput</span>
          <span class="sub">${ket}</span>
        </span>
        <i class="garis"><i style="width:${(n / desa.length) * 100}%"></i></i>
      </button>`;
    }).join('') || '<div class="kartu">Belum ada data kecamatan.</div>'}</div>`;
}

function renderDesa() {
  const k = D.kecamatan.find((x) => x.id === layar.kec);
  $('#isi').innerHTML = `
    <button class="kecil ghost kembali" data-beranda>&lsaquo; Semua kecamatan</button>
    <h2>Kecamatan ${esc(k.nama)}</h2>
    <p class="redup">Pilih desa.</p>
    <div class="papan desa">${desaKec(k.id).map((d) => {
      const t = terisi(d), m = jmlTps(d);
      const label = m === 1 ? (t ? 'Sudah diinput' : 'Belum diinput') : t >= m ? `Selesai (${m} TPS)` : `${t} dari ${m} TPS`;
      return `<button class="pilih" data-desa="${esc(d.id)}">
        <span><b>${esc(d.nama)}${d.jenis === 'PAW' ? ' <small class="paw">PAW</small>' : ''}</b>${m > 1 ? `<small>${m} TPS</small>` : ''}</span>
        <span class="lencana ${t >= m ? 'ok' : 'belum'}">${label}</span>
      </button>`;
    }).join('')}</div>`;
}

const angkaInput = (nama, label, val) =>
  `<label>${label}<input name="${esc(nama)}" type="number" inputmode="numeric" min="0" step="1" required value="${val ?? ''}"></label>`;

// Tiga tombol sejajar: Simpan | Edit | Kosongkan
function tombolAksi(n, mode) {
  // mode: 'baru' (belum ada data), 'lihat' (data tersimpan, hanya baca), 'edit' (sedang mengedit data tersimpan)
  const simpan = mode === 'lihat'
    ? '<button type="button" class="b-simpan" disabled>Simpan</button>'
    : '<button class="b-simpan">Simpan</button>';
  const edit = mode === 'edit'
    ? `<button type="button" class="b-edit" data-batal="${n}">Batal</button>`
    : `<button type="button" class="b-edit" data-edit="${n}">Edit</button>`;
  const kosong = `<button type="button" class="b-kosong" data-kosong="${n}">Kosongkan</button>`;
  return `<div class="aksi-form tiga">${simpan}${edit}${kosong}</div>`;
}

// Satu TPS: bila sudah ada suara tampil sebagai angka, bila belum / sedang diedit tampil sebagai kolom isian
function formTps(d, calon, n, banyak) {
  const lama = suaraTps(d, n);
  const judul = banyak
    ? `<h3>TPS ${n}${lama ? ' <span class="lencana ok">Sudah diinput</span>' : ''}</h3>`
    : (lama ? '<p><span class="lencana ok">Sudah diinput</span></p>' : '');
  const waktu = lama ? `<p class="redup">Diinput ${esc(new Date(lama.waktu).toLocaleString('id-ID'))}</p>` : '';

  if (lama && !sedangEdit.has(n)) {
    const sah = jumlah(calon.map((c) => lama.suara[c.id] || 0));
    return `<section class="kartu hasil-tps" data-tps="${n}">
      ${judul}${waktu}
      <ul class="daftar-hasil">
        ${calon.map((c) => `<li><span class="nomor">${esc(c.noUrut)}</span><span class="nm">${esc(c.nama)}</span><b>${ang(lama.suara[c.id] || 0)}</b></li>`).join('')}
        <li class="sub"><span class="nm">Suara tidak sah</span><b>${ang(lama.tidakSah || 0)}</b></li>
        <li class="total"><span class="nm">Total suara masuk</span><b>${ang(sah + Number(lama.tidakSah || 0))}</b></li>
      </ul>
      ${tombolAksi(n, 'lihat')}
    </section>`;
  }
  return `<form class="kartu" data-form="simpan" data-tps="${n}">
    ${judul}${waktu}
    ${lama ? '<p class="redup">Sedang mengedit. Angka lama akan diganti setelah disimpan.</p>' : ''}
    ${calon.map((c) => angkaInput(c.id, `<span class="nomor">${esc(c.noUrut)}</span><span class="nm">${esc(c.nama)}</span>`, lama?.suara[c.id])).join('')}
    ${angkaInput('tidakSah', '<span class="nm">Suara tidak sah</span>', lama?.tidakSah)}
    ${tombolAksi(n, lama ? 'edit' : 'baru')}
  </form>`;
}

// Kartu satu TPS dari data terbaru
function kartuTps(d, n) {
  const calon = D.calon.filter((c) => c.desaId === d.id).sort((a, b) => a.noUrut - b.noUrut);
  return formTps(d, calon, n, jmlTps(d) > 1);
}

// Semua TPS desa langsung tampil berdampingan, tanpa memilih TPS lebih dulu
function renderForm() {
  const d = D.desa.find((x) => x.id === layar.desa);
  const k = D.kecamatan.find((x) => x.id === d.kecId);
  const calon = D.calon.filter((c) => c.desaId === d.id).sort((a, b) => a.noUrut - b.noUrut);
  const banyak = jmlTps(d) > 1;
  const kembali = `<button class="kecil ghost kembali" data-kec="${esc(k.id)}">&lsaquo; Daftar desa</button>`;
  if (!calon.length) {
    $('#isi').innerHTML = `${kembali}<div class="kartu">Calon desa ${esc(d.nama)} belum diisi oleh Admin Kecamatan.</div>`;
    return;
  }
  $('#isi').innerHTML = `
    ${kembali}
    <p class="redup">Kecamatan ${esc(k.nama)}</p>
    <h2>Desa ${esc(d.nama)}${d.jenis === 'PAW' ? ' <small class="paw">PAW</small>' : ''}</h2>
    ${banyak ? `<p class="redup" id="infoTps">${terisi(d)} dari ${jmlTps(d)} TPS sudah diinput. Isi dan simpan tiap TPS di kolomnya masing-masing.</p>` : ''}
    <div class="${banyak ? 'form-tps' : ''}">${Array.from({ length: jmlTps(d) }, (_, i) => formTps(d, calon, i + 1, banyak)).join('')}</div>`;
}

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, tombol = f.querySelector('button');
  const data = Object.fromEntries(new FormData(f));
  tombol.disabled = true;
  try {
    if (f.dataset.form === 'login') {
      token = (await api('login', { id: 'INPUT', pin: data.pin, halaman: 'inputsuara' })).token;
      sessionStorage.setItem('tokenInput', token);
      await muat();
      render();
    } else {
      const { tidakSah, ...suara } = data;
      const total = jumlah(Object.values(suara));
      const n = Number(f.dataset.tps) || 1;
      const banyak = jmlTps(D.desa.find((x) => x.id === layar.desa)) > 1;
      if (!confirm(`${banyak ? 'TPS ' + n + ': s' : 'S'}uara sah ${total}, tidak sah ${tidakSah}. Simpan?`)) { tombol.disabled = false; return; }
      await api('simpanSuaraDesa', { desaId: layar.desa, tps: n, suara, tidakSah });
      await muat();
      sedangEdit.delete(n);
      const d2 = D.desa.find((x) => x.id === layar.desa);
      pesan(banyak ? `TPS ${n} desa ${d2.nama} berhasil disimpan` : 'Data berhasil disimpan');
      // tetap di halaman: kolom TPS ini berubah menjadi angka hasil (tombol Edit Data), isian TPS lain tidak hilang
      f.outerHTML = kartuTps(d2, n);
      const info = document.querySelector('#infoTps');
      if (info) info.textContent = `${terisi(d2)} dari ${jmlTps(d2)} TPS sudah diinput. Isi dan simpan tiap TPS di kolomnya masing-masing.`;
    }
  } catch (err) {
    pesan(err.message, true);
    tombol.disabled = false;
  }
});

// Kosongkan: bila data sudah tersimpan, hasil suara TPS ini dihapus dari server sehingga statusnya kembali "Belum diinput".
// Bila belum pernah disimpan, hanya isian di layar yang dikosongkan.
async function kosongkanTps(b, n) {
  const d = D.desa.find((x) => x.id === layar.desa);
  if (!d) return;
  const ambil = () => document.querySelector(`#isi [data-tps="${n}"]`);
  if (!suaraTps(d, n)) {
    const el = ambil();
    el?.querySelectorAll('input').forEach((i) => (i.value = ''));
    el?.querySelector('input')?.focus();
    return;
  }
  const banyak = jmlTps(d) > 1, nama = `${banyak ? 'TPS ' + n + ' ' : ''}desa ${d.nama}`;
  if (!confirm(`Kosongkan hasil suara ${nama}?\n\nData yang sudah tersimpan dihapus dan statusnya kembali "Belum diinput".`)) return;
  b.disabled = true;
  try {
    await api('hapusSuaraTps', { desaId: d.id, tps: n });
    await muat();
    sedangEdit.delete(n);
    const d2 = D.desa.find((x) => x.id === layar.desa);
    if (ambil()) ambil().outerHTML = kartuTps(d2, n);
    const info = document.querySelector('#infoTps');
    if (info) info.textContent = `${terisi(d2)} dari ${jmlTps(d2)} TPS sudah diinput. Isi dan simpan tiap TPS di kolomnya masing-masing.`;
    pesan(`Hasil suara ${nama} dikosongkan`);
  } catch (err) {
    pesan(err.message, true);
    b.disabled = false;
  }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'keluar') { api('logout').catch(() => {}); keluar(); }
  else if ('beranda' in b.dataset) { layar = { nama: 'beranda' }; render(); }
  else if (b.dataset.kec) { layar = { nama: 'desa', kec: b.dataset.kec }; render(); }
  else if (b.dataset.kosong) kosongkanTps(b, Number(b.dataset.kosong));
  else if (b.dataset.edit || b.dataset.batal) {
    const n = Number(b.dataset.edit || b.dataset.batal);
    const d = D.desa.find((x) => x.id === layar.desa);
    const ada = d && suaraTps(d, n);
    const ambil = () => document.querySelector(`#isi [data-tps="${n}"]`);

    if (b.dataset.edit && !ada) {            // belum ada data: langsung fokus ke isian pertama
      ambil()?.querySelector('input')?.focus();
      return;
    }
    if (b.dataset.edit) sedangEdit.add(n);
    if (b.dataset.batal) sedangEdit.delete(n);

    if (ambil() && d) {
      ambil().outerHTML = kartuTps(d, n);
    }
  }
  else if (b.dataset.desa) { layar = { nama: 'form', desa: b.dataset.desa }; render(); }
});

render();
if (token) muat().then(render).catch((e) => pesan(e.message, true));
