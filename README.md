# Update Iyan Console

1. Timpa `index.html` lama dengan yang baru.
2. Copy folder `api/` dan `lib/` ke root project (HAPUS api/ytm-search.js lama kalau ada; yang dipakai sekarang api/ytm-search.mjs).
3. Gabungkan `vercel.json` (kalau udah punya, tambahin bagian "functions") dan dependencies dari `package.json.snippet.json` ke package.json lu, lalu `npm install`.
4. Deploy ke Vercel.

File baru: api/ytm-audio.mjs, ytm-lyrics.mjs, meme-ketagihan.js, to-url.mjs, removebg.js, _read.mjs (helper).
Opsional env: CATBOX_USERHASH, REMOVEBG_MODEL=full.
Catatan: upload dibatasi ~4MB (batas body Vercel). Kalau "type":"module" belum ada di package.json, file .mjs tetap jalan.
