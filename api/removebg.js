// api/removebg.js — Remove BG v1 + v2 dalam SATU file (hemat slot Serverless Function)
//   v1 (lokal, model lite)  : POST /api/removebg            body: gambar mentah -> { status, image(base64), width, height, ... }
//   v2 (EZRemove AI)        : POST /api/removebg?v=2        body: gambar mentah -> { status, job_id }
//                             GET  /api/removebg?v=2&job=ID                     -> { status, state:'processing'|'done', url }
process.env.REMOVEBG_CACHE_DIR = process.env.REMOVEBG_CACHE_DIR || '/tmp/removebg';

// ── v2 config (sumber: XvnSynC, EZRemove AI) ──
const BASE = 'https://api.ezremove.ai/api/ez-remove/v3/background-remove';
const SERIAL = '5382f8a0338a3262b3c04d5aa3633396';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36';

async function readBody(req, maxBytes) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'binary');
  const chunks = []; let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > maxBytes) throw new Error('File terlalu besar');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

// ── v1: engine lokal ──
async function handleV1(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ status: false, message: 'Pakai POST' });
  const { removeBackground } = require('../lib/scrape-removebg.js'); // lazy: v2 tidak ikut memuat model
  const buf = await readBody(req, 4.4 * 1024 * 1024);
  if (!buf.length) return res.status(400).json({ status: false, message: 'File kosong' });
  const t0 = Date.now();
  const r = await removeBackground(
    { buffer: buf, base64: buf.toString('base64'), filename: 'image.jpg' },
    { engine: 'local', model: process.env.REMOVEBG_MODEL || 'lite', keepBase64: true }
  );
  const o = r.data.output;
  return res.json({ status: true, image: o.image_base64, width: o.width, height: o.height, ms: Date.now() - t0, model: r.data.engine?.model, runtime: r.data.engine?.runtime });
}

// ── v2: EZRemove AI (create job / cek status) ──
async function handleV2(req, res) {
  if (req.method === 'POST') {
    const buf = await readBody(req, 4 * 1024 * 1024);
    if (!buf || !buf.length) return res.status(400).json({ status: false, message: 'Gambar kosong.' });
    if (buf.length > 4 * 1024 * 1024) return res.status(413).json({ status: false, message: 'Gambar terlalu besar (maks 4 MB).' });
    const isPng = buf[0] === 0x89 && buf[1] === 0x50;
    const isWebp = buf[8] === 0x57 && buf[9] === 0x45;
    const type = isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg';
    const form = new FormData();
    form.append('mode', 'general_v2');
    form.append('image_file', new Blob([buf], { type }), 'image.' + (isPng ? 'png' : isWebp ? 'webp' : 'jpg'));
    const r = await fetch(BASE + '/create-job', {
      method: 'POST', body: form,
      headers: { 'Product-Serial': SERIAL, 'User-Agent': UA, Referer: 'https://ezremove.ai/', Origin: 'https://ezremove.ai', Accept: 'application/json, text/plain, */*' },
      signal: AbortSignal.timeout(25000),
    });
    const j = await r.json().catch(() => null);
    const jobId = j && j.result && j.result.job_id;
    if (!jobId) return res.status(502).json({ status: false, message: (j && j.message) || 'Gagal membuat job.' });
    return res.status(200).json({ status: true, job_id: jobId });
  }

  const job = String((req.query && req.query.job) || '');
  if (!/^[\w-]{4,80}$/.test(job)) return res.status(400).json({ status: false, message: 'job_id tidak valid.' });
  const r = await fetch(`${BASE}/get-job/${job}`, {
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'User-Agent': UA, Referer: 'https://ezremove.ai/' },
    signal: AbortSignal.timeout(15000),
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
}

module.exports = async (req, res) => {
  try {
    const q = req.query || {};
    const v2 = String(q.v || '') === '2' || q.job !== undefined;
    return await (v2 ? handleV2 : handleV1)(req, res);
  } catch (e) {
    return res.status(500).json({ status: false, message: e.message || 'Terjadi kesalahan.' });
  }
};
module.exports.config = { api: { bodyParser: false }, maxDuration: 60 };
