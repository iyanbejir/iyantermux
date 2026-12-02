/**
 * /api/ytm-audio?id=<videoId>
 * Ambil stream audio (pakai logika probePlayer dari scrape-ytmusik.js), lalu di-proxy
 * ke <audio> biasa dengan dukungan Range. Karena pakai <audio> (bukan iframe),
 * lagu tetap jalan saat layar mati / aplikasi di latar belakang.
 *
 * Kompatibel: Vercel (api/ytm-audio.js) dan Express (app.get('/api/ytm-audio', handler)).
 * Butuh: npm i axios
 */
const axios = require('axios');

const GL = (process.env.YTM_GL || 'ID').toUpperCase();
const HL = process.env.YTM_HL || 'en';
const UA_DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const UA_IOS = 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
const UA_VR = 'com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
const CLIENT_VERSION = process.env.YTM_CLIENT_VERSION || '1.20261027.10.00';

const CLIENTS = [
  {
    id: 'IOS', ua: UA_IOS,
    url: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
    headers: { 'X-Ios-Bundle-Identifier': 'com.google.ios.youtube' },
    context: { client: { clientName: 'IOS', clientVersion: '20.10.4', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.21E236', hl: HL, gl: GL, utcOffsetMinutes: 420, timeZone: 'Asia/Jakarta' } }
  },
  {
    id: 'ANDROID_VR', ua: UA_VR,
    url: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
    headers: {},
    context: { client: { clientName: 'ANDROID_VR', clientVersion: '1.61.48', deviceMake: 'Oculus', deviceModel: 'Quest 3', osName: 'Android', osVersion: '12L', androidSdkVersion: 32, hl: HL, gl: GL } }
  },
  {
    id: 'WEB_REMIX', ua: UA_DESKTOP,
    url: 'https://music.youtube.com/youtubei/v1/player?prettyPrint=false',
    headers: { Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/', 'X-Youtube-Client-Name': '67', 'X-Youtube-Client-Version': CLIENT_VERSION },
    context: { client: { clientName: 'WEB_REMIX', clientVersion: CLIENT_VERSION, hl: HL, gl: GL } }
  }
];

const cache = new Map(); // videoId -> { url, mime, ua, headers, exp }

function pickAudio(formats) {
  const audios = formats.filter((f) => f.url && /^audio\//.test(f.mimeType || ''));
  const byBitrate = (a, b) => (b.bitrate || 0) - (a.bitrate || 0);
  const mp4 = audios.filter((f) => /^audio\/mp4/.test(f.mimeType)).sort(byBitrate)[0];
  return mp4 || audios.sort(byBitrate)[0] || null;
}

async function resolveStream(videoId, force, trace) {
  trace = trace || [];
  const hit = cache.get(videoId);
  if (!force && hit && hit.exp > Date.now()) return hit;
  for (const c of CLIENTS) {
    try {
      const body = { context: c.context, videoId, contentCheckOk: true, racyCheckOk: true };
      const res = await axios.post(c.url, body, {
        headers: Object.assign({ 'Content-Type': 'application/json', 'User-Agent': c.ua, 'Accept-Language': `${HL},en;q=0.9` }, c.headers),
        timeout: 15000
      });
      const d = res.data || {};
      const ps = d.playabilityStatus || {};
      const sd = d.streamingData || {};
      const all = [].concat(sd.formats || [], sd.adaptiveFormats || []);
      const best = ps.status === 'OK' ? pickAudio(all) : null;
      trace.push({ client: c.id, status: ps.status || null, reason: ps.reason || null, formats: all.length, formats_with_url: all.filter((f) => f.url).length, has_cipher: all.some((f) => f.signatureCipher || f.cipher), has_hls: !!sd.hlsManifestUrl, audio_picked: !!best });
      if (!best) continue;
      const ttl = Math.max(60, (parseInt(sd.expiresInSeconds, 10) || 1200) - 120) * 1000;
      const out = {
        url: best.url,
        mime: String(best.mimeType).split(';')[0],
        size: parseInt(best.contentLength, 10) || null,
        ua: c.ua,
        headers: c.id === 'WEB_REMIX' ? { Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/' } : {},
        exp: Date.now() + ttl
      };
      cache.set(videoId, out);
      if (cache.size > 200) cache.delete(cache.keys().next().value);
      return out;
    } catch (e) { trace.push({ client: c.id, error: e.message, http: e.response && e.response.status || null }); }
  }
  return null;
}

const CHUNK = 2 * 1024 * 1024; // googlevideo menolak / men-throttle Range open-ended -> minta per potongan

function parseRange(h) {
  const m = /bytes=(\d*)-(\d*)/.exec(h || '');
  const start = m && m[1] ? parseInt(m[1], 10) : 0;
  const reqEnd = m && m[2] ? parseInt(m[2], 10) : Infinity;
  const end = Math.min(reqEnd, start + CHUNK - 1);
  return { start, end };
}

async function openUpstream(info, start, end) {
  const base = { responseType: 'stream', timeout: 20000, validateStatus: (s) => s < 400 };
  try {
    return await axios.get(info.url, Object.assign({}, base, {
      headers: Object.assign({ 'User-Agent': info.ua, Range: `bytes=${start}-${end}` }, info.headers)
    }));
  } catch (e) {
    if (e.response && e.response.data && e.response.data.destroy) { try { e.response.data.destroy(); } catch (x) {} }
    if (!(e.response && e.response.status === 403)) throw e;
    const u = info.url + (info.url.indexOf('?') > -1 ? '&' : '?') + `range=${start}-${end}`; // cara yt-dlp
    return axios.get(u, Object.assign({}, base, { headers: Object.assign({ 'User-Agent': info.ua }, info.headers) }));
  }
}

async function handler(req, res) {
  const id = String((req.query && req.query.id) || '');
  if (!/^[\w-]{11}$/.test(id)) { res.statusCode = 400; res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ status: false, error: 'id tidak valid' })); }
  const { start, end } = parseRange(req.headers.range);
  const trace = [];
  if (req.query && req.query.debug) {
    const info = await resolveStream(id, true, trace);
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ ok: !!info, mime: info && info.mime, trace }, null, 2));
  }
  if (req.query && req.query.debug === 'fetch') {
    const info = await resolveStream(id, true, trace);
    const out = { resolved: !!info, trace };
    if (info) {
      try {
        const r = await openUpstream(info, 0, 1023);
        out.upstream = { status: r.status, content_type: r.headers['content-type'], content_range: r.headers['content-range'], content_length: r.headers['content-length'] };
        r.data.destroy();
      } catch (e) { out.upstream = { error: e.message, http: e.response && e.response.status || null }; }
    }
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify(out, null, 2));
  }
  let up = null;
  try {
    let info = await resolveStream(id, false, trace);
    if (!info) throw new Error('stream tidak ditemukan: ' + JSON.stringify(trace));
    try {
      up = await openUpstream(info, start, end);
    } catch (e) {
      info = await resolveStream(id, true, trace); // URL kedaluwarsa / 403 -> ambil ulang sekali
      if (!info) throw e;
      up = await openUpstream(info, start, end);
    }
    const h = up.headers;
    const cl = parseInt(h['content-length'], 10);
    let crange = h['content-range'] || null;
    if (!crange && info.size && cl) crange = `bytes ${start}-${start + cl - 1}/${info.size}`; // fallback param range= tidak ngasih Content-Range
    res.statusCode = crange ? 206 : up.status;
    res.setHeader('Content-Type', (cache.get(id) || {}).mime || h['content-type'] || 'audio/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    if (h['content-length']) res.setHeader('Content-Length', h['content-length']);
    if (crange) res.setHeader('Content-Range', crange);
    res.setHeader('Cache-Control', 'private, no-store');
    req.on('close', () => { try { up.data.destroy(); } catch (e) {} });
    up.data.on('error', () => { try { res.end(); } catch (e) {} });
    up.data.pipe(res);
  } catch (e) {
    if (up && up.data) { try { up.data.destroy(); } catch (e2) {} }
    if (!res.headersSent) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: false, error: e.message || 'gagal' }));
    } else { try { res.end(); } catch (e2) {} }
  }
}

module.exports = handler;
module.exports.config = { maxDuration: 60 };
