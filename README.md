# Quick Count Pilkades Serentak

Tampilan di GitHub Pages, data di Google Spreadsheet (Apps Script).

| Role | Tugas | ID Login |
|---|---|---|
| Superadmin | Tambah kecamatan + PIN admin kecamatan | `SUPER` |
| Admin Kecamatan | Tambah desa + PIN admin desa, data calon kades | `KC...` |
| Admin Desa | Tambah petugas (nomor TPS, DPT, PIN) | `DS...` |
| Petugas Desa | Input hasil suara TPS-nya | `PT...` |

## 1. Backend (Google Apps Script)
1. Buat Google Spreadsheet baru, buka **Ekstensi > Apps Script**.
2. Tempel isi `apps-script/Kode.gs`.
3. Ganti `PIN_SUPERADMIN_AWAL` (di editor Apps Script saja, **jangan** di GitHub).
4. Pilih fungsi `setup`, klik **Run**, berikan izin.
5. Kembalikan nilai `PIN_SUPERADMIN_AWAL` ke `GANTI-PIN-INI`, simpan.
6. **Deploy > New deployment > Web app**. Execute as: *Me*. Who has access: *Anyone*.
7. Salin URL yang berakhiran `/exec`.

## 2. Frontend (GitHub Pages)
1. Isi `API_URL` di `config.js` dengan URL tadi.
2. Buat repository baru di GitHub, unggah semua isi folder ini.
3. **Settings > Pages > Deploy from a branch > main / (root)**.
4. Buka alamat `https://<username>.github.io/<nama-repo>/`.

Jika `Kode.gs` diubah: **Deploy > Manage deployments > Edit > New version**.

## Data simulasi
- Buat: jalankan fungsi `buatSimulasi` (editor Apps Script atau menu **Quick Count** di Spreadsheet).
- ID Login dan PIN simulasi ada di sheet `AkunSimulasi`.
- Hapus: jalankan `hapusSimulasi`. Data asli tidak ikut terhapus.
- Hapus data simulasi sebelum aplikasi dipakai sungguhan.

## Alamat halaman
- Dashboard publik (tanpa login): `https://<username>.github.io/<nama-repo>/`
- Login petugas dan admin: `https://<username>.github.io/<nama-repo>/login/`

## Memperbarui dari versi lama
Ganti `Kode.gs`, jalankan `perbaruiSheet` sekali, lalu deploy **New version**.

## Foto calon
Diunggah oleh Admin Kecamatan di menu **Calon Kades** (otomatis dipotong 4:5 dan diperkecil).

## Layar penuh
- HP: Chrome > menu > **Tambahkan ke Layar utama** > Instal, lalu buka dari ikonnya.
- Komputer/TV: tekan **F11**, atau jalankan `chrome --kiosk <alamat-dashboard>`.
- Di browser biasa: ketuk atau klik layar satu kali.

## Aturan
- PIN disimpan dalam bentuk hash; 5 kali salah diblokir 15 menit.
- Satu petugas untuk satu TPS. Total suara tidak boleh melebihi DPT.
- Daftar calon terkunci setelah ada suara masuk di desa itu.
- Setiap perubahan tercatat di sheet `Log`.
- Jangan bagikan Spreadsheet ke orang yang tidak berwenang.

## Sebelum hari pemilihan
Lakukan simulasi dengan jumlah petugas mendekati kondisi nyata. Apps Script
memiliki batas eksekusi serentak, sehingga kiriman bisa gagal saat sangat ramai.
