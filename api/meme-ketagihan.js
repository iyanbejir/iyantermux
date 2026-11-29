const { generateCanvas } = require('../lib/canvas-memeKetagihan.js');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ status: false, message: 'Pakai POST' });
  try {
    let b = req.body;
    if (typeof b === 'string') b = JSON.parse(b || '{}');
    const title = String(b?.title || '').trim().slice(0, 120);
    const description = String(b?.description || '').trim().slice(0, 300);
    if (!title) return res.status(400).json({ status: false, message: 'Judul wajib diisi' });
    const buf = await generateCanvas({ title, description, format: 'png' });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buf);
  } catch (e) { res.status(500).json({ status: false, message: e.message }); }
};
