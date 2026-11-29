// scraper dimuat saat dibutuhkan saja (cadangan), supaya fungsi ini tetap jalan walau nama foldernya `_lib` atau `lib`
async function loadSong() {
  try { return (await import('./_lib/ytm.mjs')).song; } catch (e) {}
  try { return (await import('./lib/ytm.mjs')).song; } catch (e) {}
  return null;
}

// GET /api/ytm-lyrics?id=&title=&artist=&duration=
// -> { ok:true, synced:[{t,text}]|null, plain:string|null, source }
const clean = (s) => String(s || '')
  .replace(/\s*[\(\[][^\)\]]*(official|video|audio|lyric|lirik|cover|mv|live|remaster|slowed|reverb|speed)[^\)\]]*[\)\]]/ig, '')
  .replace(/\s*[-–|]\s*(official|lyrics?|lirik).*$/i, '')
  .replace(/\s+/g, ' ').trim();

function parseLrc(lrc) {
  const out = [];
  for (const line of String(lrc || '').split('\n')) {
    const m = /^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/.exec(line.trim());
    if (m) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text: m[3].trim() });
  }
  return out.length ? out : null;
}

async function lrclib(title, artist, duration) {
  const H = { 'User-Agent': 'IyanConsole/1.0' };
  const tryGet = async () => {
    if (!artist || !duration) return null;
    const u = `https://lrclib.net/api/get?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}&duration=${Math.round(duration)}`;
    const r = await fetch(u, { headers: H }); return r.ok ? r.json() : null;
  };
  const trySearch = async () => {
    const u = `https://lrclib.net/api/search?q=${encodeURIComponent((title + ' ' + (artist || '')).trim())}`;
    const r = await fetch(u, { headers: H }); if (!r.ok) return null;
    const list = await r.json();
    if (!Array.isArray(list) || !list.length) return null;
    const close = duration ? list.filter(x => Math.abs((x.duration || 0) - duration) <= 6) : list;
    const pool = close.length ? close : list;
    return pool.find(x => x.syncedLyrics) || pool.find(x => x.plainLyrics) || null;
  };
  const hit = (await tryGet().catch(() => null)) || (await trySearch().catch(() => null));
  if (!hit) return null;
  const synced = parseLrc(hit.syncedLyrics);
  const plain = hit.plainLyrics || null;
  return synced || plain ? { synced, plain, source: 'LRCLIB' } : null;
}

export default async function handler(req, res) {
  const { id } = req.query || {};
  const title = clean(req.query?.title);
  const artist = String(req.query?.artist || '').split(/[,&]/)[0].trim();
  const duration = Number(req.query?.duration) || 0;
  res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');

  const manual = clean(req.query?.q);                     // pencarian manual dari kolom di menu lirik
  let found = manual ? await lrclib(manual, '', duration) : (title ? await lrclib(title, artist, duration) : null);
  if (!found && manual) found = await lrclib(manual, '', 0);
  if (!found && /^[\w-]{11}$/.test(id || '')) {          // cadangan: lirik bawaan YouTube Music (tanpa waktu)
    try {
      const song = await loadSong();
      const [meta, body] = song ? await song(id) : [{ status: 0 }, {}];
      const l = meta.status === 200 ? body.data[0]?.lyrics : null;
      if (l?.text) found = { synced: null, plain: l.text, source: l.source || 'YouTube Music' };
    } catch (e) {}
  }
  if (!found) return res.status(404).json({ ok: false, message: 'Lirik tidak ditemukan' });
  res.status(200).json({ ok: true, ...found });
}
