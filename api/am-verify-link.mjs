// api/am-verify-link.mjs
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

    // Menggunakan got-scraping untuk menembus 403 Cloudflare
    const response = await gotScraping({
      url: `${BASE_URL}/api/verify-link`,
      method: 'POST',
      json: {
        email,
        magicLink,
        cookie,
        ...(vipKey ? { vipKey } : {})
      },
      headers: {
        'X-Device-FP': deviceFP,
        ...(vipKey ? { 'X-VIP-Key': vipKey } : {})
      },
      timeout: { request: 30000 },
      throwHttpErrors: false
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
          stage: 'verify-link',
          status: response.statusCode,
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
      message: error.message || 'Gagal memproses verifikasi',
      debug: {
        stage: 'verify-link-request',
        status: error.response?.statusCode || null,
        error: error.code || error.message
      }
    });
  }
}