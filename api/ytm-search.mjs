import { search } from './_lib/ytm.mjs';

// GET /api/ytm-search?q=judul  ->  { status:true, data:[{videoId,title,subtitle,thumbnail,type,duration}] }
export default async function handler(req, res) {
  const q = String(req.query?.q || '').trim();
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  if (!q) return res.status(400).json({ status: false, error: 'q wajib diisi' });

  const [meta, body] = await search(q, 'all');
  if (meta.status !== 200) return res.status(502).json({ status: false, error: meta.error || 'gagal mencari' });

  const first = body.data?.[0] || {};
  const all = [first.topResult, ...(first.results || [])].filter(Boolean);
  const seen = new Set();
  const data = [];
  for (const it of all) {
    const items = it.items?.length ? [it, ...it.items] : [it];       // topResult bisa membawa daftar lagu
    for (const x of items) {
      if (!['song', 'video'].includes(x.type) || !/^[\w-]{11}$/.test(x.id || '') || seen.has(x.id)) continue;
      seen.add(x.id);
      data.push({
        videoId: x.id,
        title: x.title,
        subtitle: x.subtitle,
        thumbnail: x.thumbnails?.length ? x.thumbnails[x.thumbnails.length - 1].url : '',
        type: x.type,
        duration: x.durationSeconds || null
      });
    }
  }
  res.status(200).json({ status: true, data: data.slice(0, 12) });
}
