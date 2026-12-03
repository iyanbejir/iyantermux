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
    const isPng = buf[0] === 0x89 && buf[1] === 0x50, isJpg = buf[0] === 0xFF && buf[1] === 0xD8, isWebp = buf[8] === 0x57 && buf[9] === 0x45;
    if (!buf.length || !(isPng || isJpg || isWebp)) {
      const txt = buf.toString('utf8', 0, 300);
      let m = 'API Auralys tidak mengembalikan gambar (HTTP ' + r.status + ').';
      try { const j = JSON.parse(txt); m = j.message || j.error || m; } catch (e) { if (txt.trim()) m += ' ' + txt.trim().slice(0, 120); }
      return res.status(502).json({ status: false, message: m });
    }
    res.setHeader('Content-Type', isPng ? 'image/png' : isJpg ? 'image/jpeg' : 'image/webp');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buf);
  } catch (e) {
    res.status(500).json({ status: false, message: e.message || 'Gagal memproses Auralys.' });
  }
};
module.exports.config = { maxDuration: 60 };
