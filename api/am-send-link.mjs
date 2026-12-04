// api/am-send-link.mjs
// AM Premium V2 — pakai axios, meniru persis implementasi resmi dari author plugin
// (Plugins/developer/alightmotion5.js), bukan fetch/undici, karena fingerprint klien
// undici lebih sering kena bot-challenge Cloudflare dibanding axios (http/https Node biasa).
import axios from 'axios';
import crypto from 'node:crypto';

const BASE_URL = 'https://am.noxxyrorr.biz.id';

function client(deviceFP, vipKey = null) {
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json, text/plain, */*',
    'Origin': BASE_URL,
    'Referer': `${BASE_URL}/`,
    'X-Device-FP': deviceFP
  };
  if (vipKey) headers['X-VIP-Key'] = vipKey;

  return axios.create({
    baseURL: BASE_URL,
    timeout: 25000,
    headers,
    validateStatus: () => true
  });
}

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

    const response = await client(deviceFP, vipKey).post('/api/send-link', {
      email,
      ...(vipKey && { vipKey })
    });

    const data = response.data;
    const isJson = data && typeof data === 'object';

    if (!isJson || !data.ok) {
      const snippet = (isJson ? JSON.stringify(data) : String(data || ''))
        .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 150);
      return res.status(502).json({
        ok: false,
        message: (isJson && data.message) || (snippet
          ? `Upstream HTTP ${response.status}: ${snippet}`
          : `Upstream HTTP ${response.status}: respon kosong dari server AM (kemungkinan down / memblokir IP Vercel)`)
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
