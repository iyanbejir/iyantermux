// GET /api/ytm-audio?id=VIDEOID            -> audio (206, per potongan 2MB) untuk <audio src>
// GET /api/ytm-audio?id=VIDEOID&debug=1    -> JSON diagnosa tiap klien (buat cek kenapa gagal)
const CACHE = globalThis.__ytmAudioCache ||= new Map();   // id -> { url, ua, mime, length, exp, client }
const CHUNK = 2 * 1024 * 1024;
const KEY = 'AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX30';

const IOS_UA = 'com.google.ios.youtube/21.03.38 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)';
const VR_UA = 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
const AND_UA = 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip';

const CLIENTS = [
  { name: 'IOS', host: `https://music.youtube.com/youtubei/v1/player?key=${KEY}`, ua: IOS_UA, cn: '5', cv: '21.03.38',
    client: { clientName: 'IOS', clientVersion: '21.03.38', deviceModel: 'iPhone16,2', hl: 'en', gl: 'ID', userAgent: IOS_UA, osName: 'iPhone', osVersion: '18.1.0.22B83' } },
  { name: 'ANDROID_VR', host: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false', ua: VR_UA, cn: '28', cv: '1.60.19',
    client: { clientName: 'ANDROID_VR', clientVersion: '1.60.19', deviceMake: 'Oculus', deviceModel: 'Quest 3', osName: 'Android', osVersion: '12L', androidSdkVersion: 32, hl: 'en', gl: 'ID', userAgent: VR_UA } },
  { name: 'ANDROID', host: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false', ua: AND_UA, cn: '3', cv: '20.10.38',
    client: { clientName: 'ANDROID', clientVersion: '20.10.38', osName: 'Android', osVersion: '11', androidSdkVersion: 30, hl: 'en', gl: 'ID', userAgent: AND_UA } }
];

async function tryClient(c, id) {
  const log = { client: c.name };
  try {
    const r = await fetch(c.host, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': c.ua, 'X-YouTube-Client-Name': c.cn, 'X-YouTube-Client-Version': c.cv, Origin: 'https://www.youtube.com' },
      body: JSON.stringify({ context: { client: c.client, user: { lockedSafetyMode: false }, request: { useSsl: true } }, videoId: id, contentCheckOk: true, racyCheckOk: true,
        playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS' } } })
    });
    log.http = r.status;
    const j = await r.json();
    log.playability = j.playabilityStatus?.status || null;
    if (j.playabilityStatus?.reason) log.reason = j.playabilityStatus.reason;
    const fm = [...(j.streamingData?.adaptiveFormats || []), ...(j.streamingData?.formats || [])];
    const audio = fm.filter(f => /^audio\//.test(f.mimeType || ''));
    const withUrl = audio.filter(f => f.url);
    log.audioFormats = audio.length; log.withUrl = withUrl.length;
    if (!withUrl.length) { log.error = (log.playability && log.playability !== 'OK' ? `${log.playability}: ${log.reason || '-'}` : (audio.length ? 'format butuh tanda tangan/SABR (tanpa url langsung)' : 'tidak ada format audio')); return { log }; }
    const mp4 = withUrl.filter(f => /audio\/mp4/.test(f.mimeType));
    const pool = mp4.length ? mp4 : withUrl;
    const best = pool.reduce((a, b) => (!a || (b.bitrate || 0) > (a.bitrate || 0) ? b : a), null);
    // probe: pastikan URL benar-benar bisa diunduh dari server ini
    const p = await fetch(best.url, { headers: { Range: 'bytes=0-1', 'User-Agent': c.ua } });
    log.probe = p.status;
    if (!(p.status === 200 || p.status === 206)) { log.error = 'googlevideo menolak (' + p.status + ')'; return { log }; }
    const cr = /\/(\d+)$/.exec(p.headers.get('content-range') || '');
    const entry = { url: best.url, ua: c.ua, mime: (best.mimeType || 'audio/mp4').split(';')[0], length: Number(best.contentLength) || (cr ? Number(cr[1]) : null), exp: Date.now() + 20 * 60 * 1000, client: c.name };
    log.ok = true;
    return { log, entry };
  } catch (e) { log.error = String(e.message || e); return { log }; }
}

async function resolve(id, debug) {
  const logs = [];
  for (const c of CLIENTS) {
    const { log, entry } = await tryClient(c, id);
    logs.push(log);
    if (entry) { if (!debug) { CACHE.set(id, entry); if (CACHE.size > 200) CACHE.delete(CACHE.keys().next().value); } return { entry, logs }; }
  }
  return { entry: null, logs };
}

const getUp = (e, s, en) => fetch(e.url, { headers: { Range: `bytes=${s}-${en}`, 'User-Agent': e.ua } });

export default async function handler(req, res) {
  const id = String(req.query?.id || '');
  if (!/^[\w-]{11}$/.test(id)) return res.status(400).end('id tidak valid');
  const debug = !!req.query?.debug;
  try {
    let entry = debug ? null : CACHE.get(id);
    if (entry && entry.exp < Date.now()) entry = null;
    if (!entry) {
      const r = await resolve(id, debug);
      if (debug) return res.status(200).json({ id, ok: !!r.entry, attempts: r.logs });
      entry = r.entry;
      if (!entry) return res.status(502).end('Semua klien gagal: ' + r.logs.map(l => `${l.client}=${l.error || l.http}`).join(' | '));
    }
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    const start = m && m[1] ? Number(m[1]) : 0;
    let end = m && m[2] ? Number(m[2]) : start + CHUNK - 1;
    end = Math.min(end, start + CHUNK - 1, entry.length ? entry.length - 1 : Infinity);

    let up = await getUp(entry, start, end);
    if (up.status === 403 || up.status === 410) {      // URL kadaluarsa -> ambil ulang sekali
      CACHE.delete(id);
      const r = await resolve(id, false);
      if (!r.entry) return res.status(502).end('URL kadaluarsa & gagal diperbarui');
      entry = r.entry; up = await getUp(entry, start, end);
    }
    if (!(up.status === 200 || up.status === 206)) return res.status(502).end('googlevideo ' + up.status);

    const buf = Buffer.from(await up.arrayBuffer());
    const cr = /\/(\d+)$/.exec(up.headers.get('content-range') || '');
    const total = Number(entry.length) || (cr ? Number(cr[1]) : null);
    res.status(206);
    res.setHeader('Content-Type', entry.mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', buf.length);
    res.setHeader('Content-Range', `bytes ${start}-${start + buf.length - 1}/${total || '*'}`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.end(buf);
  } catch (e) {
    res.status(500).end(String(e.message || e));
  }
}
