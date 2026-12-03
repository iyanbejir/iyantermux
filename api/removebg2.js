// api/removebg2.js  (Vercel serverless) - Remove BG v2 (sumber: XvnSynC, EZRemove AI)
// POST /api/removebg2        body: gambar mentah (octet-stream)  -> { status, job_id }
// GET  /api/removebg2?job=ID                                       -> { status, state:'processing'|'done', url }
const BASE = 'https://api.ezremove.ai/api/ez-remove/v3/background-remove';
const SERIAL = '5382f8a0338a3262b3c04d5aa3633396';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36';

async function readBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'binary');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

module.exports = async (req, res) => {
  try {
    if (req.method === 'POST') {
      const buf = await readBody(req);
      if (!buf || !buf.length) return res.status(400).json({ status: false, message: 'Gambar kosong.' });
      if (buf.length > 4 * 1024 * 1024) return res.status(413).json({ status: false, message: 'Gambar terlalu besar (maks 4 MB).' });
      const isPng = buf[0] === 0x89 && buf[1] === 0x50;
      const isWebp = buf[8] === 0x57 && buf[9] === 0x45;
      const type = isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg';
      const form = new FormData();
      form.append('mode', 'general_v2');
      form.append('image_file', new Blob([buf], { type }), 'image.' + (isPng ? 'png' : isWebp ? 'webp' : 'jpg'));
      const r = await fetch(BASE + '/create-job', {
        method: 'POST',
        body: form,
        headers: { 'Product-Serial': SERIAL, 'User-Agent': UA, 'Referer': 'https://ezremove.ai/', 'Origin': 'https://ezremove.ai', 'Accept': 'application/json, text/plain, */*' },
        signal: AbortSignal.timeout(25000)
      });
      const j = await r.json().catch(() => null);
      const jobId = j && j.result && j.result.job_id;
      if (!jobId) return res.status(502).json({ status: false, message: (j && j.message) || 'Gagal membuat job.' });
      return res.status(200).json({ status: true, job_id: jobId });
    }

    const job = String((req.query && req.query.job) || '');
    if (!/^[\w-]{4,80}$/.test(job)) return res.status(400).json({ status: false, message: 'job_id tidak valid.' });
    const r = await fetch(`${BASE}/get-job/${job}`, {
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'User-Agent': UA, 'Referer': 'https://ezremove.ai/' },
      signal: AbortSignal.timeout(15000)
    });
    const j = await r.json().catch(() => null);
    const result = j && j.result;
    if (!result) return res.status(502).json({ status: false, message: 'Respons status tidak valid.' });
    if (result.status === 2) {
      const url = result.output && result.output.preview && result.output.preview[0];
      if (!url) return res.status(502).json({ status: false, message: 'URL hasil tidak ditemukan.' });
      return res.status(200).json({ status: true, state: 'done', url });
    }
    if (result.status !== 1) return res.status(502).json({ status: false, message: result.error || 'Proses gagal di server.' });
    return res.status(200).json({ status: true, state: 'processing' });
  } catch (e) {
    res.status(500).json({ status: false, message: e.message || 'Terjadi kesalahan.' });
  }
};
module.exports.config = { maxDuration: 30 };
