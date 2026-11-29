process.env.REMOVEBG_CACHE_DIR = process.env.REMOVEBG_CACHE_DIR || '/tmp/removebg';
const { removeBackground } = require('../lib/scrape-removebg.js');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ status: false, message: 'Pakai POST' });
  try {
    let buf = req.body;
    if (!Buffer.isBuffer(buf)) {
      const ch = []; let n = 0;
      for await (const c of req) { n += c.length; if (n > 4.4 * 1024 * 1024) throw new Error('File terlalu besar'); ch.push(c); }
      buf = Buffer.concat(ch);
    }
    if (!buf.length) return res.status(400).json({ status: false, message: 'File kosong' });
    const t0 = Date.now();
    const r = await removeBackground({ buffer: buf, base64: buf.toString('base64'), filename: 'image.jpg' },
      { engine: 'local', model: process.env.REMOVEBG_MODEL || 'lite', keepBase64: true });
    const o = r.data.output;
    res.json({ status: true, image: o.image_base64, width: o.width, height: o.height, ms: Date.now() - t0, model: r.data.engine?.model, runtime: r.data.engine?.runtime });
  } catch (e) { res.status(500).json({ status: false, message: e.message }); }
};
module.exports.config = { api: { bodyParser: false } };
