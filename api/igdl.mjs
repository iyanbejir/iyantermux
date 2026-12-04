// api/igdl.mjs
// Instagram Downloader (video / foto / carousel) — ESM + native fetch (tanpa axios),
// sama polanya dengan api/am-send-link.mjs. GET /api/igdl?url=https://www.instagram.com/p/xxxx/
// Parser diambil dari snippet Instagram Downloader.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IG_HOST = /^(?:[a-z0-9-]+\.)?instagram\.com$/i;

function extractShortcode(inputUrl) {
  const m = String(inputUrl || '').match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

function unescapeIgString(str) {
  if (typeof str !== "string") return "";
  return str
    .replace(/\\u0026/g, "&")
    .replace(/\\\//g, "/")
    .replace(/\\n/g, "\n")
    .replace(/\\"/g, '"')
    .replace(/\\u([\dA-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function collectJsonObjects(root, maxNodes = 4000) {
  const results = [];
  const queue = [root];
  const seen = new Set();
  let count = 0;

  while (queue.length > 0 && count < maxNodes) {
    const curr = queue.shift();
    count++;
    if (!curr || typeof curr !== "object" || seen.has(curr)) continue;
    seen.add(curr);
    results.push(curr);

    if (Array.isArray(curr)) {
      for (let i = 0; i < curr.length; i++) {
        if (curr[i] && typeof curr[i] === "object") queue.push(curr[i]);
      }
    } else {
      for (const key of Object.keys(curr)) {
        const val = curr[key];
        if (val && typeof val === "object") queue.push(val);
      }
    }
  }
  return results;
}

function findBestMediaNode(html) {
  const scriptRegex = /<script[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const candidates = [];
  let match;

  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      const objs = collectJsonObjects(parsed);
      for (const obj of objs) {
        if (
          obj &&
          typeof obj === "object" &&
          (obj.edge_sidecar_to_children ||
            obj.carousel_media ||
            obj.display_url ||
            obj.video_url ||
            Array.isArray(obj.video_versions) ||
            Array.isArray(obj.image_versions2?.candidates))
        ) {
          candidates.push(obj);
        }
      }
    } catch (_) {}
  }

  candidates.sort((a, b) => {
    const scoreA =
      (a.edge_sidecar_to_children?.edges?.length || a.carousel_media?.length || 0) * 10 +
      (a.video_url || a.video_versions ? 5 : 0) +
      (a.display_url || a.image_versions2 ? 2 : 0);
    const scoreB =
      (b.edge_sidecar_to_children?.edges?.length || b.carousel_media?.length || 0) * 10 +
      (b.video_url || b.video_versions ? 5 : 0) +
      (b.display_url || b.image_versions2 ? 2 : 0);
    return scoreB - scoreA;
  });

  return candidates[0] || null;
}

function getBestImageUrl(node) {
  if (!node || typeof node !== "object") return null;
  const candidates = node.image_versions2?.candidates;
  if (Array.isArray(candidates) && candidates.length > 0) {
    const sorted = [...candidates].sort((a, b) => (b.width || 0) - (a.width || 0));
    if (sorted[0]?.url) return unescapeIgString(sorted[0].url);
  }
  if (typeof node.display_url === "string" && node.display_url) {
    return unescapeIgString(node.display_url);
  }
  return null;
}

function getBestVideoUrl(node) {
  if (!node || typeof node !== "object") return null;
  if (typeof node.video_url === "string" && node.video_url) {
    return unescapeIgString(node.video_url);
  }
  const versions = node.video_versions;
  if (Array.isArray(versions) && versions.length > 0) {
    const sorted = [...versions].sort((a, b) => (b.width || 0) - (a.width || 0));
    if (sorted[0]?.url) return unescapeIgString(sorted[0].url);
  }
  return null;
}

function getDuration(node) {
  if (!node || typeof node !== "object") return 0;
  if (typeof node.video_duration === "number") return node.video_duration;
  if (typeof node.duration === "number") return node.duration;
  return 0;
}

function extractCaption(node, html) {
  const edgeText = node?.edge_media_to_caption?.edges?.[0]?.node?.text;
  if (typeof edgeText === "string" && edgeText.trim()) return edgeText.trim();

  if (typeof node?.caption === "string" && node.caption.trim()) return node.caption.trim();
  if (typeof node?.caption?.text === "string" && node.caption.text.trim()) return node.caption.text.trim();

  const ogDesc = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([\s\S]*?)["']/i);
  if (ogDesc?.[1]) {
    const decoded = unescapeIgString(ogDesc[1]).trim();
    const quoted = decoded.match(/:\s*["“]([\s\S]*?)["”]\s*$/);
    return quoted ? quoted[1].trim() : decoded;
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return titleMatch?.[1] ? unescapeIgString(titleMatch[1]).trim() : "";
}

function extractCreator(node, html) {
  const ownerUsername =
    node?.owner?.username ||
    node?.user?.username ||
    node?.caption?.user?.username ||
    "";
  if (ownerUsername) return ownerUsername;

  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([\s\S]*?)["']/i);
  if (ogTitle?.[1]) {
    const decoded = unescapeIgString(ogTitle[1]).trim();
    const userMatch = decoded.match(/^([^\s(]+)\s+on Instagram/i) || decoded.match(/\(@([^)]+)\)/);
    if (userMatch?.[1]) return userMatch[1].replace(/^@/, "").trim();
  }
  return "";
}

function buildMediaList(node, html) {
  const media = [];

  const sidecarEdges = node?.edge_sidecar_to_children?.edges;
  if (Array.isArray(sidecarEdges) && sidecarEdges.length > 0) {
    for (const edge of sidecarEdges) {
      const child = edge?.node;
      if (!child) continue;
      const isVideo = Boolean(child.is_video || child.video_url || Array.isArray(child.video_versions));
      const videoUrl = getBestVideoUrl(child);
      const imageUrl = getBestImageUrl(child);
      if (isVideo && videoUrl) {
        media.push({
          type: "video",
          url: videoUrl,
          duration: getDuration(child)
        });
      } else if (imageUrl) {
        media.push({
          type: "image",
          url: imageUrl,
          duration: 0
        });
      }
    }
    if (media.length > 0) return media;
  }

  const carouselItems = node?.carousel_media;
  if (Array.isArray(carouselItems) && carouselItems.length > 0) {
    for (const item of carouselItems) {
      if (!item) continue;
      const videoUrl = getBestVideoUrl(item);
      const imageUrl = getBestImageUrl(item);
      const isVideo = Boolean(item.media_type === 2 || videoUrl);
      if (isVideo && videoUrl) {
        media.push({
          type: "video",
          url: videoUrl,
          duration: getDuration(item)
        });
      } else if (imageUrl) {
        media.push({
          type: "image",
          url: imageUrl,
          duration: 0
        });
      }
    }
    if (media.length > 0) return media;
  }

  const singleVideo = getBestVideoUrl(node);
  const singleImage = getBestImageUrl(node);
  if (singleVideo) {
    media.push({
      type: "video",
      url: singleVideo,
      duration: getDuration(node)
    });
  } else if (singleImage) {
    media.push({
      type: "image",
      url: singleImage,
      duration: 0
    });
  }

  if (media.length === 0 && typeof html === "string") {
    const ogVideo = html.match(/<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["']([\s\S]*?)["']/i);
    const ogImage = html.match(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([\s\S]*?)["']/i);
    if (ogVideo?.[1]) {
      media.push({
        type: "video",
        url: unescapeIgString(ogVideo[1]),
        duration: 0
      });
    } else if (ogImage?.[1]) {
      media.push({
        type: "image",
        url: unescapeIgString(ogImage[1]),
        duration: 0
      });
    }
  }

  return media;
}

// Fallback: halaman embed publik (sering tetap terbuka walau halaman utama kena login wall)
function parseEmbed(html) {
  let node = null;
  const m = html.match(/"contextJSON":"((?:\\.|[^"\\])*)"/);
  if (m) {
    try {
      const json = JSON.parse(JSON.parse('"' + m[1] + '"'));
      node = json?.context?.media || json?.gql_data?.shortcode_media || null;
    } catch (_) {}
  }
  let media = node ? buildMediaList(node, '') : [];
  if (media.length === 0) {
    const img = html.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/i);
    if (img?.[1]) media = [{ type: 'image', url: unescapeIgString(img[1]).replace(/&amp;/g, '&'), duration: 0 }];
  }
  return { node, media };
}

async function getHtml(url, extra = {}) {
  const r = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
    headers: {
      'User-Agent': UA,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
      ...extra
    }
  });
  return { status: r.status, html: await r.text() };
}

async function scrape(targetUrl) {
  const shortcode = extractShortcode(targetUrl);
  if (!shortcode) return { ok: false, status: 400, error: 'Shortcode postingan Instagram tidak ditemukan pada URL' };

  let lastStatus = 0;

  // 1) halaman utama
  try {
    const { status, html } = await getHtml(`https://www.instagram.com/p/${shortcode}/`);
    lastStatus = status;
    if (status < 400 && html) {
      const node = findBestMediaNode(html);
      const media = buildMediaList(node, html);
      if (media.length > 0) {
        const ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([\s\S]*?)["']/i);
        return {
          ok: true,
          data: {
            shortcode,
            title: extractCaption(node, html),
            creator: extractCreator(node, html),
            thumbnail: getBestImageUrl(node) || (ogImg?.[1] ? unescapeIgString(ogImg[1]) : '') || media.find(x => x.type === 'image')?.url || '',
            durasi: getDuration(node) || media.reduce((s, x) => s + (x.duration || 0), 0),
            media
          }
        };
      }
    }
  } catch (_) {}

  // 2) fallback embed
  try {
    const { status, html } = await getHtml(`https://www.instagram.com/p/${shortcode}/embed/captioned/`, { Referer: 'https://www.instagram.com/' });
    lastStatus = status || lastStatus;
    if (status < 400 && html) {
      const { node, media } = parseEmbed(html);
      if (media.length > 0) {
        const cap = node?.edge_media_to_caption?.edges?.[0]?.node?.text || '';
        return {
          ok: true,
          data: {
            shortcode,
            title: String(cap).trim() || extractCaption(node, html),
            creator: node?.owner?.username || extractCreator(node, html),
            thumbnail: getBestImageUrl(node) || media.find(x => x.type === 'image')?.url || '',
            durasi: getDuration(node) || media.reduce((s, x) => s + (x.duration || 0), 0),
            media
          }
        };
      }
    }
  } catch (_) {}

  return {
    ok: false,
    status: 502,
    error: `Instagram tidak mengembalikan media (HTTP ${lastStatus || '-'}). Postingan private/dihapus, atau Instagram memblokir IP server.`
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ status: false, message: 'Method not allowed' });
  }
  const url = String((req.query && req.query.url) || '').trim();
  let host = '';
  try { host = new URL(url).hostname; } catch (_) {}
  if (!IG_HOST.test(host)) {
    return res.status(400).json({ status: false, message: 'Link Instagram tidak valid' });
  }
  try {
    const r = await scrape(url);
    if (!r.ok) return res.status(r.status).json({ status: false, message: r.error });
    return res.status(200).json({ status: true, data: r.data });
  } catch (e) {
    return res.status(502).json({ status: false, message: e?.message || 'Gagal mengambil data Instagram' });
  }
}
