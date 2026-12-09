const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const jumlah = (a) => a.reduce((x, y) => x + Number(y), 0);

let token = sessionStorage.getItem('tokenInput');
let D = null;
let layar = { nama: 'beranda' };   // beranda | desa (daftar desa sebuah kecamatan) | tps (pilih TPS) | form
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

const jmlTps = (d) => Math.max(1, Math.floor(Number(d.jmlTps)) || 1);
const barisDesa = (d) => D.suara.filter((s) => s.desaId === d.id);
// hasil satu TPS (data lama tanpa nomor TPS dianggap TPS 1)
const suaraTps = (d, n) => barisDesa(d).find((s) => (Number(s.tps) || 1) === n);
const terisi = (d) => Math.min(jmlTps(d), barisDesa(d).length);
const selesai = (d) => terisi(d) >= jmlTps(d);
const desaKec = (kid) => D.desa.filter((d) => d.kecId === kid);

function render() {
  $('#keluar').hidden = !D;
  window.scrollTo(0, 0);
  $('#isi').className = D && layar.nama !== 'form' && layar.nama !== 'tps' ? 'lebar' : '';
  if (!D) return renderLogin();
  if (layar.nama === 'desa') return renderDesa();
  if (layar.nama === 'tps') return renderTps();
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

function renderTps() {
  const d = D.desa.find((x) => x.id === layar.desa);
  const k = D.kecamatan.find((x) => x.id === d.kecId);
  $('#isi').innerHTML = `
    <button class="kecil ghost kembali" data-kec="${esc(k.id)}">&lsaquo; Daftar desa</button>
    <h2>Desa ${esc(d.nama)}${d.jenis === 'PAW' ? ' <small class="paw">PAW</small>' : ''}</h2>
    <p class="redup">Kecamatan ${esc(k.nama)} &middot; ${terisi(d)} dari ${jmlTps(d)} TPS sudah diinput. Pilih TPS.</p>
    <div class="papan desa">${Array.from({ length: jmlTps(d) }, (_, i) => i + 1).map((n) => {
      const ada = suaraTps(d, n);
      return `<button class="pilih" data-desa="${esc(d.id)}" data-tps="${n}">
        <span><b>TPS ${n}</b></span>
        <span class="lencana ${ada ? 'ok' : 'belum'}">${ada ? 'Sudah diinput' : 'Belum diinput'}</span>
      </button>`;
    }).join('')}</div>`;
}

function renderForm() {
  const d = D.desa.find((x) => x.id === layar.desa);
  const k = D.kecamatan.find((x) => x.id === d.kecId);
  const calon = D.calon.filter((c) => c.desaId === d.id).sort((a, b) => a.noUrut - b.noUrut);
  const banyak = jmlTps(d) > 1, n = layar.tps || 1;
  const lama = suaraTps(d, n);
  const kembali = banyak
    ? `<button class="kecil ghost kembali" data-desa="${esc(d.id)}" data-pilihtps>&lsaquo; Pilih TPS</button>`
    : `<button class="kecil ghost kembali" data-kec="${esc(k.id)}">&lsaquo; Daftar desa</button>`;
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
      <h2>Desa ${esc(d.nama)}${d.jenis === 'PAW' ? ' <small class="paw">PAW</small>' : ''}${banyak ? ` &middot; TPS ${n}` : ''}</h2>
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
      const desa = D.desa.find((x) => x.id === layar.desa), n = layar.tps || 1;
      await api('simpanSuaraDesa', { desaId: layar.desa, tps: n, suara, tidakSah });
      await muat();
      const d2 = D.desa.find((x) => x.id === desa.id);
      // desa dengan beberapa TPS: lanjut ke pilihan TPS sampai semuanya terisi
      layar = jmlTps(d2) > 1 && !selesai(d2) ? { nama: 'tps', desa: d2.id } : { nama: 'beranda' };
      render();
      pesan(jmlTps(d2) > 1 ? `TPS ${n} desa ${d2.nama} berhasil disimpan` : 'Data berhasil disimpan');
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
  else if (b.dataset.desa) {
    const d = D.desa.find((x) => x.id === b.dataset.desa);
    layar = b.dataset.tps ? { nama: 'form', desa: d.id, tps: Number(b.dataset.tps) }
      : jmlTps(d) > 1 ? { nama: 'tps', desa: d.id } : { nama: 'form', desa: d.id, tps: 1 };
    render();
  }
});

render();
if (token) muat().then(render).catch((e) => pesan(e.message, true));
