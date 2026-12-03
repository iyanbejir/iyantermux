// api/mediadown.js  (Vercel serverless) - scraper MediaDown (sumber: XvnSynC)
// GET /api/mediadown?url=<link sosmed>
const SOURCE = 'https://mediadownn.vercel.app/';
const HEADERS = {
  'Accept': 'application/json, text/plain, */*',
  'Referer': SOURCE,
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
};
const isUrl = v => typeof v === 'string' && /^https?:\/\//i.test(v.trim());
function pick(sources, keys) {
  for (const s of sources) {
    if (!s || typeof s !== 'object') continue;
    for (const k of keys) { const v = s[k]; if (v !== undefined && v !== null && String(v).trim() !== '') return v; }
  }
  return null;
}
function normalize(sources, input) {
  const list = [], seen = new Set();
  const push = (type, quality, ext, url) => {
    if (!isUrl(url)) return;
    const u = url.trim();
    if (u === input || seen.has(u)) return;
    seen.add(u);
    list.push({ type: type || 'media', quality: quality || null, extension: ext || null, url: u });
  };
  for (const s of sources) {
    if (!s || typeof s !== 'object') continue;
    if (Array.isArray(s.formats)) for (const f of s.formats) {
      if (f && typeof f === 'object') push(f.type || f.kind || f.media_type, f.quality || f.resolution, f.extension || f.ext || f.format, f.downloadUrl || f.download_url || f.url || f.link);
    }
    for (const key of ['media', 'medias', 'links', 'items']) {
      if (!Array.isArray(s[key])) continue;
      for (const it of s[key]) {
        if (typeof it === 'string') push('media', null, null, it);
        else if (it && typeof it === 'object') push(it.type || it.kind || it.media_type, it.quality || it.resolution, it.extension || it.ext || it.format, it.downloadUrl || it.download_url || it.url || it.link);
      }
    }
  }
  if (!list.length) {
    push(pick(sources, ['media_type', 'mediaType', 'type', 'kind']) || 'media', pick(sources, ['quality', 'resolution']), pick(sources, ['extension', 'ext', 'format']),
      pick(sources, ['downloadUrl', 'download_url', 'video_url', 'videoUrl', 'media_url', 'mediaUrl', 'hd', 'sd', 'url', 'link']));
  }
  return list;
}
function platformOf(u, explicit) {
  if (explicit && String(explicit).trim()) return String(explicit).trim().toLowerCase();
  u = String(u || '').toLowerCase();
  if (u.includes('instagram.com')) return 'instagram';
  if (u.includes('tiktok.com')) return 'tiktok';
  if (u.includes('youtube.com') || u.includes('youtu.be')) return 'youtube';
  if (u.includes('twitter.com') || u.includes('x.com')) return 'twitter';
  if (u.includes('facebook.com') || u.includes('fb.watch')) return 'facebook';
  return null;
}
module.exports = async (req, res) => {
  try {
    const target = String((req.query && req.query.url) || '').trim();
    if (!isUrl(target)) return res.status(400).json({ status: false, message: 'URL media sosial tidak valid.' });
    const r = await fetch(`${SOURCE}api/download?url=${encodeURIComponent(target)}`, { headers: HEADERS, signal: AbortSignal.timeout(25000) });
    if (!r.ok) return res.status(502).json({ status: false, message: `API sumber gagal (HTTP ${r.status}).` });
    const raw = await r.json().catch(() => null);
    if (!raw || typeof raw !== 'object') return res.status(502).json({ status: false, message: 'Respons API tidak valid.' });
    const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
    const c = [obj(raw.result), obj(raw.data), raw].filter(Boolean);
    const data = {
      platform: platformOf(target, pick(c, ['platform', 'source_platform'])),
      author: pick(c, ['author', 'creator', 'username', 'channel']),
      title: pick(c, ['title', 'caption', 'desc', 'description', 'name']),
      thumbnail: pick(c, ['thumbnail', 'thumb', 'cover', 'image', 'poster']),
      media: normalize(c, target)
    };
    if (!data.media.length && !data.title && !data.thumbnail) return res.status(404).json({ status: false, message: 'Link media tidak ditemukan.' });
    res.status(200).json({ status: true, data });
  } catch (e) {
    res.status(500).json({ status: false, message: e.message || 'Terjadi kesalahan.' });
  }
};
module.exports.config = { maxDuration: 30 };
