# Iyan Console - cara pasang (merge ke repo iyantermux)

1. HAPUS dari repo: api/ytm-search.js (lama), package.json.snippet.json
   (api/ytm-search.mjs menggantikan; kalau dua-duanya ada Vercel error "conflicting paths").
2. Upload/timpa semua file di zip ini ke root repo (index.html, package.json, vercel.json, api/, lib/).
3. JANGAN hapus api/shop.js, api/am-send-link.mjs, api/am-verify-link.mjs (tidak ada di zip ini, biarkan yang lama).
4. Commit -> tunggu deploy Vercel "Ready".

Perubahan penting:
- vercel.json: entri api/ytm-audio.mjs DIHAPUS (file itu tidak ada & tidak dipakai lagi, entri yang tidak cocok
  dengan file bikin build gagal). "memory": 3008 dihapus (Hobby tidak mengizinkan).
- package.json: node 26.x + @supabase/supabase-js (untuk shop).
- index.html: lagu YouTube diputar pakai embed resmi YouTube.
