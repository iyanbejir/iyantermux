// Ambil stiker dari komentar video TikTok (port dari scrape-tiktokstiker.js, tanpa axios/cheerio)
// GET/POST ?url=<link tiktok>&limit=30&replies=0   |   GET ?dl=<url cdn tiktok> untuk download
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const H = { 'User-Agent': UA, Accept: 'application/json, text/plain, */*', 'Accept-Language': 'en-US,en;q=0.9,id;q=0.8', Referer: 'https://www.tiktok.com/', Origin: 'https://www.tiktok.com' };
const CDN = /(^|\.)(tiktokcdn|tiktokcdn-us|byteimg|ibytedtos|muscdn|tiktokv)\.(com|us|net)$/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function walk(n, out, path, d) {
  if (!n || typeof n !== 'object' || d > 5) return;
  for (const k of Object.keys(n)) {
    const v = n[k], p = path + '.' + k;
    if (Array.isArray(v) && typeof v[0] === 'string' && /^https?:/.test(v[0])) out.push({ url: v[0], anim: /animat|awebp/i.test(p + v[0]) });
    else if (typeof v === 'string' && /^https?:\/\//.test(v)) out.push({ url: v, anim: /animat|awebp/i.test(p + v) });
    else walk(v, out, p, d + 1);
  }
}
function stickerOf(c) {
  const h = c.cmt_sticker_struct || c.composer_sticker || c.cmt_emote_struct || c.sticker || c.composer_emote || c.emote || c.gif_sticker;
  if (!h || typeof h !== 'object') return null;
  const a = []; walk(h, a, '', 0);
  if (!a.length) return null;
  const an = a.find(x => x.anim), st = a.find(x => !x.anim);
  const best = an || st;
  return { id: String(h.id ?? h.sticker_id ?? h.emote_id ?? '') || null, url: best.url, animated: !!an, animated_url: an ? an.url : null, static_url: st ? st.url : null };
}
async function resolveId(input) {
  let u; try { u = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); } catch (e) { throw new Error('URL tidak valid.'); }
  if (!/(^|\.)tiktok\.com$/i.test(u.hostname)) throw new Error('URL bukan host TikTok.');
  const pick = s => (String(s).match(/(?:video|photo)\/(\d{6,})/) || String(s).match(/\/(\d{15,})/) || [])[1] || null;
  let id = pick(u.pathname), author = (u.pathname.match(/\/@([^/]+)/) || [])[1] || null;
  if (!id) {
    const r = await fetch(u.href, { headers: H, redirect: 'follow' });
    id = pick(r.url);
    author = author || (r.url.match(/\/@([^/]+)/) || [])[1] || null;
  }
  if (!id) throw new Error('video_id tidak ditemukan dari URL.');
  return { id, author, canonical: 'https://www.tiktok.com/@' + (author || 'user') + '/video/' + id };
}

module.exports = async (req, res) => {
  const q = { ...(req.query || {}), ...((req.body && typeof req.body === 'object') ? req.body : {}) };
  const fail = (c, m) => res.status(c).json({ status: false, message: m });
  try {
    if (q.dl) { // proxy download (hanya CDN TikTok)
      let d; try { d = new URL(String(q.dl)); } catch (e) { return fail(400, 'URL tidak valid.'); }
      if (d.protocol !== 'https:' || !CDN.test(d.hostname)) return fail(400, 'Host tidak diizinkan.');
      const r = await fetch(d.href, { headers: H });
      if (!r.ok) return fail(502, 'CDN HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      const ct = r.headers.get('content-type') || 'application/octet-stream';
      const ext = /webp/.test(ct) ? 'webp' : /gif/.test(ct) ? 'gif' : /png/.test(ct) ? 'png' : /jpe?g/.test(ct) ? 'jpg' : 'bin';
      res.setHeader('Content-Type', ct);
      res.setHeader('Content-Disposition', 'attachment; filename="tiktok-sticker.' + ext + '"');
      return res.status(200).send(buf);
    }
    const input = String(q.url || '').trim();
    if (!input) return fail(400, 'URL TikTok kosong.');
    const limit = Math.min(Math.max(parseInt(q.limit) || 30, 1), 100);
    const withReplies = q.replies === '1' || q.replies === 1 || q.replies === true;
    const deadline = Date.now() + 8500; // jaga batas waktu serverless
    const v = await resolveId(input);
    const seen = new Set(), stickers = [], threads = []; let scanned = 0, verification = false;
    const take = (c, parent) => {
      if (!c || c.cid == null || seen.has(String(c.cid))) return;
      seen.add(String(c.cid)); scanned++;
      if (!parent && Number(c.reply_comment_total) > 0) threads.push(String(c.cid));
      const s = stickerOf(c);
      if (s && stickers.length < limit) stickers.push({ comment_id: String(c.cid), parent_comment_id: parent || null, user: (c.user && (c.user.unique_id || c.user.nickname)) || null, text: typeof c.text === 'string' ? c.text : null, ...s });
    };
    const H2 = { ...H, Referer: v.canonical };
    let cursor = 0;
    for (let page = 0; page < 8 && stickers.length < limit && Date.now() < deadline; page++) {
      const r = await fetch('https://www.tiktok.com/api/comment/list/?' + new URLSearchParams({ aid: 1988, aweme_id: v.id, count: 50, cursor }), { headers: H2 });
      const j = await r.json().catch(() => null);
      if (!j || !('comments' in j || 'has_more' in j || 'status_code' in j)) { if (!page) return fail(502, 'TikTok menolak permintaan (HTTP ' + r.status + '). Coba lagi nanti.'); break; }
      if (j.status_code === 10204) { verification = true; break; }
      (j.comments || []).forEach(c => take(c, null));
      const nc = Number(j.cursor); cursor = nc > cursor ? nc : cursor + 50;
      if (!(j.has_more === 1 || j.has_more === true)) break;
      await sleep(150);
    }
    if (withReplies) {
      for (const cid of threads) {
        if (stickers.length >= limit || Date.now() > deadline) break;
        const r = await fetch('https://www.tiktok.com/api/comment/list/reply/?' + new URLSearchParams({ aid: 1988, item_id: v.id, comment_id: cid, count: 50, cursor: 0 }), { headers: H2 });
        const j = await r.json().catch(() => null);
        ((j && j.comments) || []).forEach(c => take(c, cid));
        await sleep(120);
      }
    }
    if (verification && !stickers.length) return fail(429, 'TikTok meminta verifikasi. Coba lagi nanti.');
    return res.status(200).json({ status: true, video: { id: v.id, author: v.author, url: v.canonical }, scanned, replies_scanned: withReplies, count: stickers.length, stickers });
  } catch (e) { return fail(500, e.message || 'Terjadi kesalahan.'); }
};
