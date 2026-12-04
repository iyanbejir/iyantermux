// api/am-verify-link.mjs
// AM Premium V2 — pakai axios, meniru persis implementasi resmi dari author plugin.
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

    const payload = { email, magicLink, cookie };
    if (customOrderId) payload.customOrderId = customOrderId;
    if (vipKey) payload.vipKey = vipKey;

    const response = await client(deviceFP, vipKey).post('/api/verify-link', payload);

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
