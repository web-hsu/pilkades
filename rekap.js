// Dipakai halaman depan dan halaman login. Membaca variabel global D.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const calonDesa = (id) => D.calon.filter((c) => c.desaId === id).sort((a, b) => a.noUrut - b.noUrut);
const jumlah = (arr) => arr.reduce((a, b) => a + Number(b), 0);
const persen = (a, b) => (b ? (a / b) * 100 : 0).toFixed(1);

const angkaID = (n) => Number(n).toLocaleString('id-ID');
const FOTO = {};   // foto di memori + IndexedDB, hanya diunduh bila baru/berubah

// ---- Cache foto permanen di IndexedDB ----
const idb = new Promise((ok) => {
  try {
    const r = indexedDB.open('foto-calon', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('f');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ok(null);
  } catch { ok(null); }
});

async function idbSemuaFoto() {
  const db = await idb;
  if (!db) return {};
  return new Promise((ok) => {
    const out = {};
    try {
      const q = db.transaction('f').objectStore('f').openCursor();
      q.onsuccess = () => {
        const c = q.result;
        if (c) { out[c.key] = c.value; c.continue(); } else ok(out);
      };
      q.onerror = () => ok(out);
    } catch { ok(out); }
  });
}

async function idbSimpan(id, nilai) {
  const db = await idb;
  if (!db) return;
  try { db.transaction('f', 'readwrite').objectStore('f').put(nilai, id); } catch {}
}

let cacheFotoDimuat, fotoJalan = false, fotoUlang = false;

// saatMuat(ids): dipanggil setiap ada foto baru yang siap ditampilkan
// utama(calon): true bila foto calon itu perlu didahulukan
async function muatFoto(saatMuat, utama) {
  if (fotoJalan) { fotoUlang = true; return; }
  fotoJalan = true;
  try {
    do { fotoUlang = false; await muatFotoSekali(saatMuat, utama); } while (fotoUlang);
  } finally { fotoJalan = false; }
}

async function muatFotoSekali(saatMuat, utama) {
  if (!cacheFotoDimuat) {
    cacheFotoDimuat = idbSemuaFoto().then((h) => {
      const ids = [];
      for (const id in h) if (!FOTO[id]) { FOTO[id] = h[id]; ids.push(id); }
      if (ids.length && saatMuat) saatMuat(ids);
    });
  }
  await cacheFotoDimuat;

  const perlu = D.calon.filter((c) => c.fotoV && FOTO[c.id]?.v !== c.fotoV);
  if (utama) perlu.sort((a, b) => Number(!!utama(b)) - Number(!!utama(a)));
  const antrean = [];
  for (let i = 0; i < perlu.length; i += 15) antrean.push(perlu.slice(i, i + 15));

  const kerja = async () => {
    while (antrean.length) {
      const bagian = antrean.shift();
      try {
        const res = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ aksi: 'foto', data: { ids: bagian.map((c) => c.id) } })
        });
        const j = await res.json();
        if (!j.ok) continue;
        const ids = [];
        bagian.forEach((c) => {
          if (j.data[c.id]) {
            FOTO[c.id] = { v: c.fotoV, src: j.data[c.id] };
            idbSimpan(c.id, FOTO[c.id]);
            ids.push(c.id);
          }
        });
        if (ids.length && saatMuat) saatMuat(ids);
      } catch {}
    }
  };
  await Promise.all([kerja(), kerja(), kerja()]);
}

function htmlFoto(c) {
  if (FOTO[c.id]) return `<img class="foto" data-fid="${esc(c.id)}" src="${esc(FOTO[c.id].src)}" alt="Foto ${esc(c.nama)}">`;
  const inisial = String(c.nama).split(/\s+/).slice(-2).map((k) => k[0]).join('').toUpperCase();
  return `<span class="foto" data-fid="${esc(c.id)}">${esc(inisial)}</span>`;
}

function dataDesa(d) {
  const sm = D.suara.filter((s) => s.desaId === d.id);
  const tps = D.tps.filter((t) => t.desaId === d.id);
  const hasil = calonDesa(d.id).map((c) => ({ ...c, n: jumlah(sm.map((s) => s.suara[c.id] || 0)) }));
  const total = jumlah(hasil.map((h) => h.n));
  const maks = Math.max(0, ...hasil.map((h) => h.n));
  const teratas = maks ? hasil.filter((h) => h.n === maks) : [];
  const tidakSah = jumlah(sm.map((s) => s.tidakSah));
  const langsung = sm.some((s) => s.langsung);
  // jumlah TPS: dari data petugas bila ada, selain itu dari pengaturan desa (input langsung per TPS)
  const jmlTps = tps.length || Math.max(1, Number(d.jmlTps) || 1);
  return {
    d, hasil, total, teratas, tidakSah,
    kec: D.kecamatan.find((k) => k.id === d.kecId)?.nama || '',
    masuk: sm.length, tps: jmlTps,
    langsung,
    lengkap: langsung ? sm.length >= jmlTps : (tps.length > 0 && sm.length === tps.length),
    hadir: total + tidakSah, dpt: jumlah(tps.map((t) => t.dpt)),
    waktu: sm.map((s) => s.waktu).filter(Boolean).sort().pop(),
    // nomor TPS desa ini dan nomor TPS yang suaranya sudah masuk
    nomorTps: tps.length ? tps.map((t) => Number(t.tps)).sort((a, b) => a - b)
      : Array.from({ length: jmlTps }, (_, i) => i + 1),
    tpsMasuk: sm.map((s) => Number(s.tps) || 1)
  };
}

// Informasi TPS di kartu dashboard publik: ringkasan + satu kotak kecil per TPS
function infoTps(x) {
  const ada = new Set(x.tpsMasuk);
  const sudah = x.nomorTps.filter((n) => ada.has(n)).length;
  const kotak = x.nomorTps.map((n) =>
    `<span class="tps ${ada.has(n) ? 'ok' : ''}">TPS ${esc(n)}</span>`).join('');
  return `<div class="info-tps"><span class="ringkas-tps">TPS masuk <b>${sudah}</b> dari <b>${x.nomorTps.length}</b></span><span class="daftar-tps">${kotak}</span></div>`;
}

// Judul kartu di dashboard publik
function judulSorotan(x) {
  return `<div class="wilayah"><span>DESA</span><h3>${esc(x.d.nama)}${x.d.jenis === 'PAW' ? ' <small class="paw">PAW</small>' : ''}</h3></div>`;
}

function kartuDesa(x, sorot) {
  const label = x.teratas.length > 1 ? 'Seri' : x.lengkap ? '&#9733; Suara terbanyak' : 'Unggul sementara';
  return `<article class="kartu">
    <span class="status ${x.lengkap ? 'penuh' : ''}">${x.lengkap ? 'Semua TPS masuk' : x.masuk ? 'Sedang dihitung' : 'Belum ada suara'}</span>
    ${sorot ? judulSorotan(x) + infoTps(x) : `<h3>Desa ${esc(x.d.nama)}${x.d.jenis === 'PAW' ? ' <small class="paw">PAW</small>' : ''}</h3>
    <p class="redup">Kecamatan ${esc(x.kec)} · ${x.masuk} dari ${x.tps} TPS</p>`}
    ${sorot ? '' : `<div class="masuk">Suara masuk <b>${angkaID(x.hadir)}</b> dari ${angkaID(x.dpt)} DPT <b>${persen(x.hadir, x.dpt)}%</b></div>
    <div class="bar"><i style="width:${persen(x.hadir, x.dpt)}%"></i></div>`}
    ${x.hasil.map((h) => {
      const top = x.teratas.some((t) => t.id === h.id);
      return `<div class="calon ${top ? 'top' : ''}">
        <span class="nomor">${esc(h.noUrut)}</span>${htmlFoto(h)}
        <div class="info"><b>${esc(h.nama)}</b>${top ? `<span class="lencana">${label}</span>` : ''}
          <div class="bar"><i style="width:${persen(h.n, x.total)}%"></i></div></div>
        <div class="nilai"><b>${angkaID(h.n)}</b><span>${persen(h.n, x.total)}%</span></div>
      </div>`;
    }).join('') || '<p class="redup">Belum ada calon.</p>'}
    <p class="redup">${sorot ? '' : 'Tidak sah ' + angkaID(x.tidakSah)}${x.waktu ? (sorot ? '' : ' · ') + 'Diperbarui ' +
      new Date(x.waktu).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</p>
  </article>`;
}

function htmlRekap(ringkasan = true) {
  const dpt = jumlah(D.tps.map((t) => t.dpt));
  const sah = jumlah(D.suara.flatMap((s) => Object.values(s.suara)));
  const tidakSah = jumlah(D.suara.map((s) => s.tidakSah));
  const kotak = `
    <div class="angka">
      <div class="kartu">TPS masuk<b>${D.suara.length}/${D.tps.length}</b></div>
      <div class="kartu">Partisipasi dari total DPT<b>${persen(sah + tidakSah, dpt)}%</b></div>
      <div class="kartu">Suara sah<b>${angkaID(sah)}</b></div>
      <div class="kartu">Tidak sah<b>${angkaID(tidakSah)}</b></div>
    </div>`;
  return `${ringkasan ? kotak : ''}
    <p class="redup">Hasil hitung cepat, bukan hasil resmi.</p>
    ${D.kecamatan.map((k) => {
      const desa = D.desa.filter((d) => d.kecId === k.id);
      return desa.length ? `<h2>Kecamatan ${esc(k.nama)}</h2><div class="grid">${desa.map((d) => kartuDesa(dataDesa(d))).join('')}</div>` : '';
    }).join('') || '<div class="kartu">Belum ada data.</div>'}`;
}
