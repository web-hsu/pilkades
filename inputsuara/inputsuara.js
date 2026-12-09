const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const jumlah = (a) => a.reduce((x, y) => x + Number(y), 0);

let token = sessionStorage.getItem('tokenInput');
let D = null;
let layar = { nama: 'beranda' };   // beranda | desa (daftar desa sebuah kecamatan) | form
let timer;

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

const suaraDesa = (id) => D.suara.find((s) => s.desaId === id);
const desaKec = (kid) => D.desa.filter((d) => d.kecId === kid);

function render() {
  $('#keluar').hidden = !D;
  window.scrollTo(0, 0);
  $('#isi').className = D && layar.nama !== 'form' ? 'lebar' : '';
  if (!D) return renderLogin();
  if (layar.nama === 'desa') return renderDesa();
  if (layar.nama === 'form') return renderForm();
  renderBeranda();
}

function renderLogin() {
  $('#isi').innerHTML = `
    <form class="kartu" data-form="login">
      <h2>Masuk</h2>
      <label>Password<input name="pin" type="password" required autocomplete="current-password" autofocus></label>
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
  const sudah = semua.filter((d) => suaraDesa(d.id)).length;
  $('#isi').innerHTML = `
    <div class="ringkas"><span><b>${sudah} dari ${semua.length}</b> desa sudah diinput</span><small>Pilih kecamatan untuk mengisi hasil suara</small></div>
    <div class="rak">${kec.map((k) => {
      const desa = desaKec(k.id), n = desa.filter((d) => suaraDesa(d.id)).length;
      const status = n === desa.length ? 'penuh' : n ? 'sebagian' : 'kosong';
      const ket = n === desa.length ? 'Semua desa sudah diinput' : `${desa.length - n} desa belum diinput`;
      return `<button class="kartu-kec ${status}" data-kec="${esc(k.id)}">
        <span class="ikon">${IKON[status]}</span>
        <span class="teks">
          <span class="label">${esc(k.nama)}</span>
          <span class="angka-besar">${n}<small> / ${desa.length} desa</small></span>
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
      const ada = suaraDesa(d.id);
      return `<button class="pilih" data-desa="${esc(d.id)}">
        <span><b>${esc(d.nama)}${d.jenis === 'PAW' ? ' <small class="paw">PAW</small>' : ''}</b></span>
        <span class="lencana ${ada ? 'ok' : 'belum'}">${ada ? 'Sudah diinput' : 'Belum diinput'}</span>
      </button>`;
    }).join('')}</div>`;
}

function renderForm() {
  const d = D.desa.find((x) => x.id === layar.desa);
  const k = D.kecamatan.find((x) => x.id === d.kecId);
  const calon = D.calon.filter((c) => c.desaId === d.id).sort((a, b) => a.noUrut - b.noUrut);
  const lama = suaraDesa(d.id);
  const kembali = `<button class="kecil ghost kembali" data-kec="${esc(k.id)}">&lsaquo; Daftar desa</button>`;
  if (!calon.length) {
    $('#isi').innerHTML = `${kembali}<div class="kartu">Calon desa ${esc(d.nama)} belum diisi oleh Admin Kecamatan.</div>`;
    return;
  }
  const angka = (nama, label, val) =>
    `<label>${label}<input name="${esc(nama)}" type="number" inputmode="numeric" min="0" step="1" required value="${val ?? ''}"></label>`;
  $('#isi').innerHTML = `
    ${kembali}
    <form class="kartu" data-form="simpan">
      <p class="redup">Kecamatan ${esc(k.nama)}</p>
      <h2>Desa ${esc(d.nama)}${d.jenis === 'PAW' ? ' <small class="paw">PAW</small>' : ''}</h2>
      ${lama ? `<p class="redup">Sudah pernah diinput ${esc(new Date(lama.waktu).toLocaleString('id-ID'))}. Data akan diperbarui.</p>` : ''}
      ${calon.map((c) => angka(c.id, `<span class="nomor">${esc(c.noUrut)}</span> ${esc(c.nama)}`, lama?.suara[c.id])).join('')}
      ${angka('tidakSah', 'Suara tidak sah', lama?.tidakSah)}
      <button>${lama ? 'Perbarui' : 'Simpan'} Hasil Suara</button>
    </form>`;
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
      if (!confirm(`Suara sah ${total}, tidak sah ${tidakSah}. Simpan?`)) { tombol.disabled = false; return; }
      await api('simpanSuaraDesa', { desaId: layar.desa, suara, tidakSah });
      await muat();
      layar = { nama: 'beranda' };
      render();
      pesan('Data berhasil disimpan');
    }
  } catch (err) {
    pesan(err.message, true);
    tombol.disabled = false;
  }
});

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'keluar') { api('logout').catch(() => {}); keluar(); }
  else if ('beranda' in b.dataset) { layar = { nama: 'beranda' }; render(); }
  else if (b.dataset.kec) { layar = { nama: 'desa', kec: b.dataset.kec }; render(); }
  else if (b.dataset.desa) { layar = { nama: 'form', desa: b.dataset.desa }; render(); }
});

render();
if (token) muat().then(render).catch((e) => pesan(e.message, true));
