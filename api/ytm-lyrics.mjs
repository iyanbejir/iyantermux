const KEY = 'AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX30';
const CTX = { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241127.01.00', hl: 'en', gl: 'US' } };
const H = { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36' };
const call = async (ep, body) => {
  const r = await fetch(`https://music.youtube.com/youtubei/v1/${ep}?key=${KEY}`, { method: 'POST', headers: H, body: JSON.stringify({ context: CTX, ...body }) });
  if (!r.ok) throw new Error(`${ep} ${r.status}`);
  return r.json();
};
const find = (o, k) => { if (!o || typeof o !== 'object') return; if (k in o) return o[k]; for (const v of Object.values(o)) { const x = find(v, k); if (x) return x; } };

export default async function handler(req, res) {
  const id = String(req.query?.id || '').trim();
  if (!/^[\w-]{6,20}$/.test(id)) return res.status(400).json({ status: false, message: 'id tidak valid' });
  try {
    const nx = await call('next', { videoId: id, isAudioOnly: true });
    const tabs = find(nx, 'tabs') || [];
    const lt = tabs.map((t) => t.tabRenderer).find((t) => t && /lyrics/i.test(t.title || '') && t.endpoint?.browseEndpoint?.browseId);
    if (!lt) return res.status(404).json({ status: false, message: 'Lirik tidak ada' });
    const br = await call('browse', { browseId: lt.endpoint.browseEndpoint.browseId });
    const sh = find(br, 'musicDescriptionShelfRenderer');
    const text = (sh?.description?.runs || []).map((r) => r.text).join('');
    if (!text) return res.status(404).json({ status: false, message: 'Lirik tidak ada' });
    const source = (sh.footer?.runs || []).map((r) => r.text).join('') || 'YouTube Music';
    res.setHeader('Cache-Control', 's-maxage=86400');
    res.json({ status: true, data: { text, source } });
  } catch (e) { res.status(500).json({ status: false, message: e.message }); }
}
