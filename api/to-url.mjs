import { toUrl } from '../lib/scrape-toUrl.mjs';
import { readBody } from './_read.mjs';
export const config = { api: { bodyParser: false } };
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ status: false, message: 'Pakai POST' });
  try {
    const buf = await readBody(req);
    if (!buf.length) return res.status(400).json({ status: false, message: 'File kosong' });
    let filename = 'file';
    try { filename = decodeURIComponent(req.headers['x-filename'] || 'file'); } catch {}
    const mime = req.headers['x-mime'] || 'application/octet-stream';
    const [meta, out] = await toUrl(buf, { filename, mime });
    if (meta.status >= 400) return res.status(meta.status).json({ status: false, message: out?.message || meta.message || 'Upload gagal' });
    const d = out.data[0];
    res.json({ status: true, url: d.directUrl, name: d.file.name, size: d.file.sizeText, retention: d.retention });
  } catch (e) { res.status(500).json({ status: false, message: e.message }); }
}
