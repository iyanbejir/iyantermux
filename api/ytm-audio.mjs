import { Readable } from 'node:stream';

const CLIENTS = [
  { name: 'ANDROID_VR', id: '28', ver: '1.60.19',
    ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    ctx: { clientName: 'ANDROID_VR', clientVersion: '1.60.19', deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32, osName: 'Android', osVersion: '12L', hl: 'en', gl: 'US' } },
  { name: 'IOS', id: '5', ver: '20.10.4',
    ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    ctx: { clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82', hl: 'en', gl: 'US' } },
  { name: 'TV_EMBED', id: '85', ver: '2.0',
    ua: 'Mozilla/5.0 (PlayStation; PlayStation 4/12.00) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.4 Safari/605.1.15',
    ctx: { clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', clientVersion: '2.0', hl: 'en', gl: 'US' }, embed: true },
];
const cache = new Map(); // id -> {url, mime, ua, exp}

async function tryClient(c, id) {
  const out = { client: c.name };
  try {
    const body = { context: { client: c.ctx, ...(c.embed ? { thirdParty: { embedUrl: 'https://www.youtube.com/' } } : {}) },
      videoId: id, contentCheckOk: true, racyCheckOk: true };
    const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST', signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json', 'User-Agent': c.ua, 'X-YouTube-Client-Name': c.id, 'X-YouTube-Client-Version': c.ver, Origin: 'https://www.youtube.com' },
      body: JSON.stringify(body) });
    out.http = r.status;
    const j = await r.json();
    out.playability = j.playabilityStatus?.status; out.reason = (j.playabilityStatus?.reason || '').slice(0, 120);
    const fm = [...(j.streamingData?.adaptiveFormats || []), ...(j.streamingData?.formats || [])]
      .filter((f) => f.url && f.mimeType?.startsWith('audio/'));
    out.audioCount = fm.length;
    fm.sort((a, b) => ((b.mimeType.includes('mp4') ? 1 : 0) - (a.mimeType.includes('mp4') ? 1 : 0)) || (b.bitrate || 0) - (a.bitrate || 0));
    for (const f of fm.slice(0, 2)) {
      const p = await fetch(f.url, { headers: { Range: 'bytes=0-1', 'User-Agent': c.ua }, signal: AbortSignal.timeout(8000) });
      out.probe = p.status;
      if (p.status === 200 || p.status === 206) {
        return { ok: { url: f.url, mime: f.mimeType.split(';')[0], ua: c.ua, exp: Date.now() + 2 * 3600e3, client: c.name }, out };
      }
    }
  } catch (e) { out.error = String(e?.message || e).slice(0, 120); }
  return { out };
}

async function resolve(id, force, log) {
  const c = cache.get(id);
  if (!force && c && c.exp > Date.now()) return c;
  for (const cl of CLIENTS) {
    const { ok, out } = await tryClient(cl, id);
    log.push(out);
    if (ok) { cache.set(id, ok); if (cache.size > 100) cache.delete(cache.keys().next().value); return ok; }
  }
  throw new Error('Semua klien YouTube ditolak');
}

export default async function handler(req, res) {
  const id = String(req.query?.id || '').trim();
  if (!/^[\w-]{6,20}$/.test(id)) return res.status(400).json({ status: false, message: 'id tidak valid' });
  const log = [];
  try {
    if (req.query?.debug) {
      try { await resolve(id, true, log); } catch (e) { return res.status(502).json({ status: false, message: e.message, log }); }
      return res.json({ status: true, log });
    }
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || 'bytes=0-') || [];
    const start = Number(m[1] || 0);
    const end = m[2] ? Number(m[2]) : start + 2 * 1024 * 1024 - 1;
    let e = await resolve(id, false, log);
    const go = (x) => fetch(x.url, { headers: { Range: `bytes=${start}-${end}`, 'User-Agent': x.ua } });
    let up = await go(e);
    if (up.status === 403 || up.status === 410) { e = await resolve(id, true, log); up = await go(e); }
    if (!up.ok && up.status !== 206) return res.status(502).json({ status: false, message: `Upstream ${up.status}`, log });
    res.status(206);
    res.setHeader('Content-Type', e.mime);
    res.setHeader('Accept-Ranges', 'bytes');
    const cr = up.headers.get('content-range'); if (cr) res.setHeader('Content-Range', cr);
    const cl = up.headers.get('content-length'); if (cl) res.setHeader('Content-Length', cl);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    Readable.fromWeb(up.body).pipe(res);
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ status: false, message: err.message, log });
  }
}
