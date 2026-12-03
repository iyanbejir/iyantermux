// api/am-send-link.mjs
// AM Premium V2 - Got-Scraping Proxy (Bypass Cloudflare 403)
// Compatible dengan alightmotion5.js

import { gotScraping } from 'got-scraping';
import crypto from 'node:crypto';

const BASE_URL = 'https://am.noxxyrorr.biz.id';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({
      ok: false,
      message: 'Method not allowed'
    });
  }

  try {
    let body = req.body;

    // Handle body jika berupa string (kadang terjadi di Vercel)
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

    // Menggunakan got-scraping untuk menembus 403 Cloudflare
    const response = await gotScraping({
      url: `${BASE_URL}/api/send-link`,
      method: 'POST',
      json: {
        email,
        ...(vipKey ? { vipKey } : {})
      },
      headers: {
        'X-Device-FP': deviceFP,
        ...(vipKey ? { 'X-VIP-Key': vipKey } : {})
      },
      timeout: { request: 30000 },
      throwHttpErrors: false // Kita handle error manual
    });

    let data;
    try {
      data = JSON.parse(response.body);
    } catch {
      data = { ok: false, message: 'Invalid JSON response from upstream' };
    }

    if (
      response.statusCode < 200 ||
      response.statusCode >= 300 ||
      !data?.ok
    ) {
      return res.status(502).json({
        ok: false,
        message: data?.message || `Upstream HTTP ${response.statusCode}`,
        debug: {
          stage: 'send-link',
          status: response.statusCode,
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
      message: error.message || 'Gagal menghubungi AM API',
      debug: {
        stage: 'send-link-request',
        status: error.response?.statusCode || null,
        error: error.code || error.message
      }
    });
  }
}