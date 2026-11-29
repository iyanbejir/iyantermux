export async function readBody(req, max = 4.4 * 1024 * 1024) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'binary');
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Error('File terlalu besar (maks ~4MB)'); chunks.push(c); }
  return Buffer.concat(chunks);
}
