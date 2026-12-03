// api/auralys.js  (Vercel serverless) - proxy ke Auralys Canvas API
// GET /api/auralys?image=<url>&lagu1=..&lagu2=..&lagu3=..&lagu4=..
module.exports = async (req, res) => {
  try {
    const q = req.query || {};
    const image = String(q.image || '');
    if (!/^https?:\/\//i.test(image)) return res.status(400).json({ status: false, message: 'URL gambar tidak valid.' });
    const p = new URLSearchParams({
      image,
      lagu1: String(q.lagu1 || 'December').slice(0, 60),
      lagu2: String(q.lagu2 || 'just give me a reason').slice(0, 60),
      lagu3: String(q.lagu3 || 'gunslinger').slice(0, 60),
      lagu4: String(q.lagu4 || 'payphone').slice(0, 60)
    });
    const r = await fetch('https://apiii-xrina.my.id/canvas/auralys?' + p, { signal: AbortSignal.timeout(55000) });
    const buf = Buffer.from(await r.arrayBuffer());
    const c = buf.toString('utf8', 0, 1);
    if (!buf.length || c === '{' || c === '[') {
      let m = 'Respons API bukan gambar.';
      try { const j = JSON.parse(buf.toString('utf8')); m = j.message || j.error || m; } catch (e) {}
      return res.status(502).json({ status: false, message: m });
    }
    res.setHeader('Content-Type', r.headers.get('content-type') || 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buf);
  } catch (e) {
    res.status(500).json({ status: false, message: e.message || 'Gagal memproses Auralys.' });
  }
};
module.exports.config = { maxDuration: 60 };
