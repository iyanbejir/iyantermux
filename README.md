# Iyan Console — paket untuk panel Pterodactyl

Satu server Node.js yang menyajikan website + pencarian lagu + stream audio.
Karena audio dikirim lewat `<audio>` asli, musik **tetap jalan di latar belakang / layar mati**.

## Isi paket
```
index.html          -> website kamu (sudah memakai pemutar <audio> baru)
server.js           -> server (tanpa dependensi npm)
package.json
api/ytm-search.js   -> pencarian YouTube Music
README.md
cookies.txt         -> OPSIONAL (lihat bagian Troubleshooting)
```
`yt-dlp` TIDAK perlu diunggah: server mengunduhnya sendiri ke folder `bin/` saat pertama menyala.

## Requirements panel
- Egg **Node.js**, versi **18 / 20 / 22** (minimal 18, karena memakai `fetch` bawaan).
- Panel boleh akses internet keluar (ke github.com dan youtube.com).
- Ruang disk ~50 MB (binary yt-dlp ~35 MB), RAM 256 MB sudah cukup.
- Satu port yang bisa diakses publik (port bawaan server panel, dibaca otomatis dari `SERVER_PORT`).
- Ingin pakai HTTPS? Pakai domain/reverse proxy dari hostingmu atau Cloudflare. Website dan API satu alamat, jadi tidak ada masalah mixed-content.

## Cara pasang
1. Di panel, buka **File Manager**, hapus file bawaan egg (kalau ada).
2. Unggah semua file di atas (atau unggah `ytm-panel.zip` lalu klik **Unarchive**). Pastikan `server.js` dan `index.html` ada di folder paling atas, dan `ytm-search.js` ada di dalam folder `api/`.
3. Tab **Startup**: set **Main file / Startup file** = `server.js`. (Kalau egg meminta `npm install`, biarkan saja, tidak ada dependensi.)
4. Klik **Start**. Di console harus muncul:
   ```
   Server jalan di port xxxxx
   [yt-dlp] mengunduh versi terbaru…
   [yt-dlp] siap
   ```
5. Buka `http://IP:PORT/` (atau domainmu). Itu websitenya.

## Cek berjalan
- `/health` -> harus `"ytdlp":"2025.xx.xx"` (versi, bukan ERROR).
- `/api/ytm-search?q=ada band` -> JSON hasil.
- `/api/ytm-stream?id=dQw4w9WgXcQ` -> harus langsung memutar audio.

## Kalau websitenya tetap di tempat lain (misal Vercel)
Tidak wajib. Tapi kalau mau, di `index.html` ubah:
`const YTM_API = 'https://alamat-panelmu';` (harus HTTPS kalau website-nya HTTPS).

## Troubleshooting
- **`[yt-dlp] unduh gagal`** : panel memblokir internet keluar ke GitHub. Unduh manual `yt-dlp_linux` dari
  https://github.com/yt-dlp/yt-dlp/releases/latest, ganti namanya jadi `yt-dlp`, unggah ke folder `bin/`.
  Kalau panelmu Alpine (musl), pakai `yt-dlp_musllinux`.
- **`Sign in to confirm you're not a bot`** : IP panel diblokir YouTube. Coba:
  1. Ekspor cookies YouTube dari browser (ekstensi "Get cookies.txt LOCALLY", format Netscape), simpan sebagai `cookies.txt` di folder paling atas, restart server. Pakai akun cadangan, bukan akun utama.
  2. Atau pindah ke host lain / jalankan di HP lewat Termux (IP rumahan).
- **Port tidak bisa dibuka** : cek tab **Network** di panel, pastikan ada allocation yang dipakai server.
- Lagu sempat jalan lalu gagal beberapa jam kemudian: normal, URL audio kedaluwarsa. Server otomatis mengambil ulang saat itu terjadi.
