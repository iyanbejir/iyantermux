// Bypass shortlink/safelink via sannxyz.my.id (port dari skiplink.js)
const BASE = 'https://sannxyz.my.id/';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BAD = /sannxyz\.my\.id|sfl\.gl/i;

function csrf(html) {
  let m = html.match(/<input[^>]*name=["']([^"']*csrf[^"']*)["'][^>]*value=["']([^"']*)["']/i);
  if (m) return { name: m[1], hash: m[2] };
  m = html.match(/<input[^>]*value=["']([^"']*)["'][^>]*name=["']([^"']*csrf[^"']*)["']/i);
  return m ? { name: m[2], hash: m[1] } : { name: 'csrf_test_name', hash: '' };
}
function pickUrl(p) {
  if (p && typeof p === 'object') {
    for (const k of ['skip_link', 'skiplink', 'url', 'target', 'destination', 'link', 'result']) {
      if (typeof p[k] === 'string' && /^https?:\/\//i.test(p[k]) && !BAD.test(p[k])) return p[k].trim();
    }
    const h = typeof p.html === 'string' ? p.html : '';
    const m = h.match(/data-(?:url|link|href|target)=["'](https?:\/\/[^"']+)["']/i) || h.match(/href=["'](https?:\/\/[^"']+)["']/i);
    if (m && !BAD.test(m[1])) return m[1].trim();
    const all = (JSON.stringify(p).match(/https?:\/\/[^\s"'<>\\)]+/gi) || []).filter(u => !BAD.test(u));
    return all[0] || null;
  }
  const all = (String(p || '').match(/https?:\/\/[^\s"'<>\\)]+/gi) || []).filter(u => !BAD.test(u));
  return all[0] || null;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (c, m) => res.status(c).json({ status: false, message: m });
  try {
    let raw = (req.body && req.body.url) || (req.query && req.query.url) || '';
    raw = String(raw).trim();
    if (!raw) return fail(400, 'URL kosong.');
    if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
    let u; try { u = new URL(raw); } catch (e) { return fail(400, 'Format URL tidak valid.'); }
    if (!u.hostname.includes('.')) return fail(400, 'Format URL tidak valid.');

    const page = await fetch(BASE, { headers: { 'User-Agent': UA } });
    if (!page.ok) return fail(502, 'Gagal memuat layanan bypass (HTTP ' + page.status + ').');
    const cookie = (page.headers.getSetCookie ? page.headers.getSetCookie() : []).map(c => c.split(';')[0]).join('; ');
    const t = csrf(await page.text());
    if (!t.hash) return fail(502, 'Token CSRF tidak ditemukan.');

    const body = new URLSearchParams(); body.append(t.name, t.hash); body.append('url', u.href);
    const r = await fetch(BASE + 'process', {
      method: 'POST', body: body.toString(),
      headers: { 'User-Agent': UA, Accept: 'application/json, text/plain, */*', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Origin: 'https://sannxyz.my.id', Referer: BASE, ...(cookie ? { Cookie: cookie } : {}) },
    });
    const txt = await r.text(); let data = txt; try { data = JSON.parse(txt); } catch (e) {}
    const msg = data && typeof data === 'object' && typeof data.message === 'string' ? data.message : null;
    if (r.status >= 400 || (data && data.ok === false)) return fail(r.status >= 400 ? r.status : 400, msg || 'Permintaan gagal (HTTP ' + r.status + ').');
    const url = pickUrl(data);
    if (!url) return fail(404, msg || 'Link tujuan tidak ditemukan.');
    return res.status(200).json({ status: true, input: u.href, url, host: u.hostname, message: msg });
  } catch (e) { return fail(500, e.message || 'Terjadi kesalahan.'); }
};
