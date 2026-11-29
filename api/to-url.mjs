import { readBody } from './_read.mjs';
export const config = { api: { bodyParser: false } };

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const hash = String(process.env.CATBOX_USERHASH || '').trim();

const post = async (url, form) => {
  const r = await fetch(url, { method: 'POST', body: form, headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(25000) });
  const t = (await r.text()).trim();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 80)}`);
  return t;
};
const mk = (buf, mime, name, field, extra = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  f.append(field, new Blob([buf], { type: mime }), name);
  return f;
};

const PROVIDERS = [
  { name: 'catbox', keep: hash ? 'Permanen' : 'Lama (tanpa batas pasti)', run: async (b, m, n) => {
    const t = await post('https://catbox.moe/user/api.php', mk(b, m, n, 'fileToUpload', { reqtype: 'fileupload', ...(hash ? { userhash: hash } : {}) }));
    if (!/^https?:\/\//.test(t)) throw new Error(t.slice(0, 80)); return t; } },
  { name: 'litterbox', keep: '72 jam', run: async (b, m, n) => {
    const t = await post('https://litterbox.catbox.moe/resources/internals/api.php', mk(b, m, n, 'fileToUpload', { reqtype: 'fileupload', time: '72h' }));
    if (!/^https?:\/\//.test(t)) throw new Error(t.slice(0, 80)); return t; } },
  { name: 'uguu', keep: '48 jam', run: async (b, m, n) => {
    const j = JSON.parse(await post('https://uguu.se/upload', mk(b, m, n, 'files[]')));
    const u = j?.files?.[0]?.url; if (!u) throw new Error('tanpa url'); return u; } },
  { name: 'tmpfiles', keep: '60 menit', run: async (b, m, n) => {
    const j = JSON.parse(await post('https://tmpfiles.org/api/v1/upload', mk(b, m, n, 'file')));
    const u = j?.data?.url; if (!u) throw new Error('tanpa url'); return u.replace('tmpfiles.org/', 'tmpfiles.org/dl/').replace(/^http:/, 'https:'); } },
];

const size = (n) => n > 1048576 ? (n / 1048576).toFixed(2) + ' MB' : (n / 1024).toFixed(1) + ' KB';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ status: false, message: 'Pakai POST' });
  try {
    const buf = await readBody(req);
    if (!buf.length) return res.status(400).json({ status: false, message: 'File kosong' });
    let name = 'file';
    try { name = decodeURIComponent(req.headers['x-filename'] || 'file'); } catch {}
    name = name.replace(/[^\w.\- ]+/g, '_').slice(0, 100) || 'file';
    if (/\.(exe|scr|cpl|jar)$/i.test(name)) return res.status(415).json({ status: false, message: 'Tipe file tidak diizinkan' });
    const mime = req.headers['x-mime'] || 'application/octet-stream';
    const errs = [];
    for (const p of PROVIDERS) {
      try {
        const url = await p.run(buf, mime, name);
        return res.json({ status: true, url, name, size: size(buf.length), retention: p.keep, via: p.name });
      } catch (e) { errs.push(`${p.name}: ${e.message}`); }
    }
    res.status(502).json({ status: false, message: 'Semua layanan upload gagal. ' + errs.join(' | ') });
  } catch (e) { res.status(500).json({ status: false, message: 'Error: ' + (e?.message || e) }); }
}
