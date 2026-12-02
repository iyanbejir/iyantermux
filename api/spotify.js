// Proxy pencarian Spotify (SpotMP3) supaya browser tidak kena blokir CORS.
// Taruh di folder api/ proyekmu (Vercel): GET /api/spotify?q=judul&limit=10&offset=0
// Jika proyekmu memakai ESM ("type":"module"), ganti baris terakhir jadi: export default handler;
const UA = 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const q = String(req.query.q || '').trim().replace(/\s+/g, ' ');
  if (!q || q.length > 300) return res.status(400).json({ status: false, message: 'Parameter q wajib diisi (maks 300 karakter).' });
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
  try {
    const url = 'https://spotmp3.net/api/v1/search?' + new URLSearchParams({ q, limit: String(limit), offset: String(offset) });
    const r = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json, text/plain, */*', 'Accept-Language': 'en-US,en;q=0.9', Referer: 'https://spotmp3.net/', Origin: 'https://spotmp3.net' },
      signal: AbortSignal.timeout(20000),
    });
    const text = await r.text();
    let body; try { body = JSON.parse(text); } catch { body = null; }
    if (!r.ok || !body) return res.status(r.ok ? 502 : r.status).json({ status: false, message: body?.error?.message || `SpotMP3 membalas HTTP ${r.status}` });
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    return res.status(200).json(body);
  } catch (e) {
    return res.status(502).json({ status: false, message: e.name === 'TimeoutError' ? 'SpotMP3 terlalu lama merespons.' : 'Gagal menghubungi SpotMP3.' });
  }
}
module.exports = handler;
