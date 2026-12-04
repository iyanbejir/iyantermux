// api/am-verify-link.mjs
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

    const { email, magicLink, cookie, fp, customOrderId, vipKey = null } = body || {};

    if (!email || !magicLink) {
      return res.status(400).json({ ok: false, message: 'Email & magic link wajib diisi' });
    }

    if (!/^https?:\/\//i.test(magicLink)) {
      return res.status(400).json({ ok: false, message: 'Magic link tidak valid' });
    }

    if (typeof cookie !== 'string' || !cookie) {
      return res.status(400).json({ ok: false, message: 'Cookie sesi tidak ditemukan. Kirim ulang magic link.' });
    }

    const deviceFP = fp || crypto.randomBytes(16).toString('hex');

    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/plain, */*',
      'Origin': BASE_URL,
      'Referer': `${BASE_URL}/`,
      'X-Device-FP': deviceFP,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    };
    if (vipKey) headers['X-VIP-Key'] = vipKey;

    const response = await fetch(`${BASE_URL}/api/verify-link`, {
      method: 'POST',
      headers: headers,
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        email,
        magicLink,
        cookie,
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
        debug: { stage: 'verify-link', status: response.status, upstreamMessage: data?.message || null }
      });
    }

    if (customOrderId && data.userData) {
      data.userData.orderId = customOrderId;
    }

    return res.status(200).json(data);

  } catch (error) {
    console.error('[AM V2 VERIFY ERROR]', error);
    return res.status(502).json({
      ok: false,
      message: error.message || 'Gagal memproses verifikasi',
      debug: { stage: 'verify-link-request', error: error.code || error.message }
    });
  }
}