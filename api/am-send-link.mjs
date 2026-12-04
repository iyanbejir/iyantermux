// api/am-send-link.mjs
// AM Premium V2 - Native Fetch (Fix Vercel FUNCTION_INVOCATION_FAILED)
import crypto from 'node:crypto';

const BASE_URL = 'https://am.noxxyrorr.biz.id';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, message: 'Method not allowed' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }

    const { email, vipKey = null } = body || {};

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ ok: false, message: 'Email tidak valid' });
    }

    const deviceFP = crypto.randomBytes(16).toString('hex');

    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/plain, */*',
      'Origin': BASE_URL,
      'Referer': `${BASE_URL}/`,
      'X-Device-FP': deviceFP,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    };
    if (vipKey) headers['X-VIP-Key'] = vipKey;

    const response = await fetch(`${BASE_URL}/api/send-link`, {
      method: 'POST',
      headers: headers,
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        email,
        ...(vipKey ? { vipKey } : {})
      })
    });

    const textData = await response.text();
    let data;
    try {
      data = JSON.parse(textData);
    } catch {
      const snippet = textData.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 100);
      data = { ok: false, message: snippet
        ? `Upstream HTTP ${response.status}: ${snippet}`
        : `Upstream HTTP ${response.status}: respon kosong dari server AM (kemungkinan down / memblokir IP Vercel)` };
    }

    if (!response.ok || !data?.ok) {
      return res.status(502).json({
        ok: false,
        message: data?.message || `Upstream HTTP ${response.status}`,
        debug: { stage: 'send-link', status: response.status, upstreamMessage: data?.message || null }
      });
    }

    return res.status(200).json({ ...data, fp: deviceFP });

  } catch (error) {
    console.error('[AM V2 SEND ERROR]', error);
    return res.status(502).json({
      ok: false,
      message: error.message || 'Gagal menghubungi AM API',
      debug: { stage: 'send-link-request', error: error.code || error.message }
    });
  }
}