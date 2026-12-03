
// api/am-send-link.mjs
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

    const { email, vipKey = null } = body || {};

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        ok: false,
        message: 'Email tidak valid'
      });
    }

    const deviceFP = crypto.randomBytes(16).toString('hex');
    const api = createClient(deviceFP, vipKey);

    const response = await api.post('/api/send-link', {
      email,
      ...(vipKey ? { vipKey } : {})
    });

    const data = response.data;

    if (response.status < 200 ||
        response.status >= 300 ||
        !data?.ok) {
      return res.status(502).json({
        ok: false,
        message: data?.message || `Upstream HTTP ${response.status}`,
        debug: {
          stage: 'send-link',
          status: response.status,
          upstreamMessage: data?.message || null
        }
      });
    }

    return res.status(200).json({
      ...data,
      fp: deviceFP
    });

  } catch (error) {
    console.error('[AM V2 SEND ERROR]', error);

    return res.status(502).json({
      ok: false,
      message: error.response?.data?.message ||
        error.message ||
        'Gagal menghubungi AM API',
      debug: {
        stage: 'send-link-request',
        status: error.response?.status || null,
        error: error.code || error.message
      }
    });
  }
}
