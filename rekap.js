// Dipakai halaman depan dan halaman login. Membaca variabel global D.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const calonDesa = (id) => D.calon.filter((c) => c.desaId === id).sort((a, b) => a.noUrut - b.noUrut);
const jumlah = (arr) => arr.reduce((a, b) => a + Number(b), 0);
const persen = (a, b) => (b ? (a / b) * 100 : 0).toFixed(1);

function htmlRekap() {
  const masuk = D.suara.length, totalTps = D.tps.length;
  const sah = jumlah(D.suara.flatMap((s) => Object.values(s.suara)));
  const tidakSah = jumlah(D.suara.map((s) => s.tidakSah));
  const dpt = jumlah(D.tps.map((t) => t.dpt));

  const kartuDesa = (d) => {
    const sm = D.suara.filter((s) => s.desaId === d.id);
    const tps = D.tps.filter((t) => t.desaId === d.id).length;
    const hasil = calonDesa(d.id).map((c) => ({ ...c, n: jumlah(sm.map((s) => s.suara[c.id] || 0)) }));
    const total = jumlah(hasil.map((h) => h.n));
    const maks = Math.max(0, ...hasil.map((h) => h.n));
    const seri = hasil.filter((h) => h.n === maks).length > 1;
    return `<div class="kartu"><h3>${esc(d.nama)}</h3>
      <p class="redup">TPS masuk ${sm.length}/${tps} · Suara sah ${total} · Tidak sah ${jumlah(sm.map((s) => s.tidakSah))}</p>
      ${hasil.map((h) => `
        <div>${h.noUrut}. ${esc(h.nama)}: <b>${h.n}</b> (${persen(h.n, total)}%)
          ${maks && h.n === maks ? (seri ? ' · Seri' : ' · Unggul') : ''}</div>
        <div class="bar"><i style="width:${persen(h.n, total)}%"></i></div>`).join('') || '<p class="redup">Belum ada calon.</p>'}
    </div>`;
  };

  return `
    <div class="angka">
      <div class="kartu">TPS masuk<b>${masuk}/${totalTps}</b></div>
      <div class="kartu">Partisipasi dari total DPT<b>${persen(sah + tidakSah, dpt)}%</b></div>
      <div class="kartu">Suara sah<b>${sah}</b></div>
      <div class="kartu">Tidak sah<b>${tidakSah}</b></div>
    </div>
    <p class="redup">Hasil hitung cepat, bukan hasil resmi.</p>
    ${D.kecamatan.map((k) => {
      const desa = D.desa.filter((d) => d.kecId === k.id);
      return desa.length ? `<h2>Kecamatan ${esc(k.nama)}</h2>${desa.map(kartuDesa).join('')}` : '';
    }).join('') || '<div class="kartu">Belum ada data.</div>'}`;
}
