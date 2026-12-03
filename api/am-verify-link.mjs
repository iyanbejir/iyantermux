
// api/am-verify-link.mjs
// AM Premium V2 - Axios Proxy
// Compatible dengan alightmotion5.js

import axios from 'axios';
import crypto from 'node:crypto';

const BASE_URL = 'https://am.noxxyrorr.biz.id';

function createClient(deviceFP, vipKey = null) {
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
    timeout: 30000,
    headers,
    validateStatus: () => true
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({
      ok: false,
      message: 'Method not allowed'
    });
  }

  try {
    let body = req.body;

    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }

    const {
      email,
      magicLink,
      cookie,
      fp,
      customOrderId,
      vipKey = null
    } = body || {};

    if (!email || !magicLink) {
      return res.status(400).json({
        ok: false,
        message: 'Email & magic link wajib diisi'
      });
    }

    if (!/^https?:\/\//i.test(magicLink)) {
      return res.status(400).json({
        ok: false,
        message: 'Magic link tidak valid'
      });
    }

    if (typeof cookie !== 'string' || !cookie) {
      return res.status(400).json({
        ok: false,
        message: 'Cookie sesi tidak ditemukan. Kirim ulang magic link.'
      });
    }

    const deviceFP = fp || crypto.randomBytes(16).toString('hex');
    const api = createClient(deviceFP, vipKey);

    // Samakan payload dengan plugin alightmotion5.js.
    const verifyBody = {
      email,
      magicLink,
      cookie,
      ...(vipKey ? { vipKey } : {})
    };

    // customOrderId tidak dikirim ke upstream.
    const response = await api.post(
      '/api/verify-link',
      verifyBody
    );

    const data = response.data;

    if (
      response.status < 200 ||
      response.status >= 300 ||
      !data?.ok
    ) {
      return res.status(502).json({
        ok: false,
        message: data?.message || `Upstream HTTP ${response.status}`,
        debug: {
          stage: 'verify-link',
          status: response.status,
          upstreamMessage: data?.message || null
        }
      });
    }

    // Hanya mengatur ID yang ditampilkan setelah
    // upstream mengonfirmasi verifikasi berhasil.
    if (customOrderId && data.userData) {
      data.userData.orderId = customOrderId;
    }

    return res.status(200).json(data);

  } catch (error) {
    console.error('[AM V2 VERIFY ERROR]', error);

    return res.status(502).json({
      ok: false,
      message: error.response?.data?.message ||
        error.message ||
        'Gagal memproses verifikasi',
      debug: {
        stage: 'verify-link-request',
        status: error.response?.status || null,
        error: error.code || error.message
      }
    });
  }
}
