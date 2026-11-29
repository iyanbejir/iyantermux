import { audio } from './_lib/ytm.mjs';

// GET /api/ytm-audio?id=VIDEOID
// Proxy audio per-potongan (Range). Dipakai sebagai <audio src> sehingga bisa jalan di latar belakang.
// URL googlevideo terikat ke IP server yang mengambilnya, jadi aliran harus lewat sini (bukan langsung dari browser).
const CACHE = globalThis.__ytmAudioCache ||= new Map();   // id -> { url, mime, length, exp }
const CHUNK = 2 * 1024 * 1024;                            // 2MB per respons, aman dari batas ukuran respons Vercel
const IOS_UA = 'com.google.ios.youtube/21.03.38 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)';

async function resolve(id, force = false) {
  const c = CACHE.get(id);
  if (!force && c && c.exp > Date.now()) return c;
  const [meta, body] = await audio(id);
  if (meta.status !== 200) throw Object.assign(new Error(meta.error || 'gagal'), { status: meta.status });
  const list = (body.data[0].audio || []).filter(f => f.url);
  // utamakan AAC/mp4 (didukung semua browser, termasuk iOS), lalu bitrate tertinggi
  const mp4 = list.filter(f => /audio\/mp4/.test(f.mimeType || ''));
  const pool = mp4.length ? mp4 : list;
  const best = pool.reduce((a, b) => (!a || (b.bitrate || 0) > (a.bitrate || 0) ? b : a), null);
  if (!best) throw Object.assign(new Error('format audio tidak ditemukan'), { status: 404 });
  const entry = { url: best.url, mime: (best.mimeType || 'audio/mp4').split(';')[0], length: best.contentLength || null, exp: Date.now() + 25 * 60 * 1000 };
  CACHE.set(id, entry);
  if (CACHE.size > 200) CACHE.delete(CACHE.keys().next().value);
  return entry;
}

async function upstream(entry, start, end) {
  return fetch(entry.url, { headers: { Range: `bytes=${start}-${end}`, 'User-Agent': IOS_UA, Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/' } });
}

export default async function handler(req, res) {
  const id = String(req.query?.id || '');
  if (!/^[\w-]{11}$/.test(id)) return res.status(400).end('id tidak valid');
  try {
    let entry = await resolve(id);
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    const start = m && m[1] ? Number(m[1]) : 0;
    let end = m && m[2] ? Number(m[2]) : start + CHUNK - 1;
    end = Math.min(end, start + CHUNK - 1, entry.length ? entry.length - 1 : Infinity);

    let up = await upstream(entry, start, end);
    if (up.status === 403 || up.status === 410) { entry = await resolve(id, true); up = await upstream(entry, start, end); }
    if (!(up.status === 200 || up.status === 206)) return res.status(502).end('upstream ' + up.status);

    const buf = Buffer.from(await up.arrayBuffer());
    const cr = /\/(\d+)$/.exec(up.headers.get('content-range') || '');
    const total = Number(entry.length) || (cr ? Number(cr[1]) : null);
    const realEnd = start + buf.length - 1;

    res.status(206);
    res.setHeader('Content-Type', entry.mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', buf.length);
    res.setHeader('Content-Range', `bytes ${start}-${realEnd}/${total || '*'}`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.end(buf);
  } catch (e) {
    res.status(e.status && e.status >= 400 && e.status < 600 ? e.status : 500).end(String(e.message || e));
  }
}
