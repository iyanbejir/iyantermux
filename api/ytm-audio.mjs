import { Readable } from 'node:stream';
import { stream } from '../lib/youtube-music.mjs';

const UA = 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)';
const cache = new Map(); // id -> {url, exp}

async function resolve(id, force) {
  const c = cache.get(id);
  if (!force && c && c.exp > Date.now()) return c;
  const [meta, res] = await stream(id);
  if (meta.status !== 200) throw new Error(res?.message || 'Gagal ambil stream');
  const item = res.data[0];
  const list = item.audio || [];
  const pick = [...list].sort((a, b) => {
    const am = a.mimeType?.includes('mp4') ? 1 : 0, bm = b.mimeType?.includes('mp4') ? 1 : 0;
    return bm - am || (b.bitrate || 0) - (a.bitrate || 0);
  })[0] || item.bestAudio;
  if (!pick?.url) throw new Error('Stream audio tidak tersedia');
  const e = { url: pick.url, mime: (pick.mimeType || 'audio/mp4').split(';')[0], exp: Date.now() + 3 * 3600e3 };
  cache.set(id, e);
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  return e;
}

export default async function handler(req, res) {
  const id = String(req.query?.id || '').trim();
  if (!/^[\w-]{6,20}$/.test(id)) return res.status(400).json({ status: false, message: 'id tidak valid' });
  try {
    const range = req.headers.range || 'bytes=0-';
    const m = /bytes=(\d+)-(\d*)/.exec(range) || [];
    const start = Number(m[1] || 0);
    const end = m[2] ? Number(m[2]) : start + 2 * 1024 * 1024 - 1;
    let e = await resolve(id, false);
    const go = (u) => fetch(u, { headers: { Range: `bytes=${start}-${end}`, 'User-Agent': UA } });
    let up = await go(e.url);
    if (up.status === 403 || up.status === 410) { e = await resolve(id, true); up = await go(e.url); }
    if (!up.ok && up.status !== 206) return res.status(502).json({ status: false, message: `Upstream ${up.status}` });
    res.status(206);
    res.setHeader('Content-Type', e.mime);
    res.setHeader('Accept-Ranges', 'bytes');
    const cr = up.headers.get('content-range'); if (cr) res.setHeader('Content-Range', cr);
    const cl = up.headers.get('content-length'); if (cl) res.setHeader('Content-Length', cl);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    Readable.fromWeb(up.body).pipe(res);
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ status: false, message: err.message });
  }
}
