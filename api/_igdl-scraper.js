/*
# Name : Instagram Downloader [Support Video/Photo Carousel]
# Type : CJS
# Url : https://Instagram.com
# Source : https://whatsapp.com/channel/0029VbDWBmtA89MamPba8q3f
*/
const axios = require("axios");

const sampleInput = "https://www.instagram.com/p/DbLHcpVjoDy/?img_index=3&igsh=MXdqNTczaDVobGI5aw==";

const DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,id;q=0.8",
  "X-IG-App-ID": "936619743392459",
  "X-IG-D": "www",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Dest": "document"
};

function extractShortcode(inputUrl) {
  try {
    const parsed = new URL(inputUrl);
    const match = parsed.pathname.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
    return match ? match[1] : null;
  } catch (_) {
    const fallback = String(inputUrl || "").match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
    return fallback ? fallback[1] : null;
  }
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

async function scrape(input) {
  const source = "https://www.instagram.com/";
  const targetUrl = typeof input === "string" ? input.trim() : "";

  if (!targetUrl) {
    return {
      ok: false,
      source,
      input,
      status: 400,
      error: "Input URL postingan Instagram tidak valid atau kosong",
      responseData: null
    };
  }

  const shortcode = extractShortcode(targetUrl);
  if (!shortcode) {
    return {
      ok: false,
      source,
      input: targetUrl,
      status: 400,
      error: "Shortcode postingan Instagram tidak ditemukan pada URL",
      responseData: null
    };
  }

  try {
    const canonicalUrl = `https://www.instagram.com/p/${shortcode}/`;
    const response = await axios.get(targetUrl, {
      headers: {
        ...DEFAULT_HEADERS,
        Referer: canonicalUrl
      },
      timeout: 20000,
      maxRedirects: 5,
      validateStatus: () => true
    });

    const status = response.status;
    const html = typeof response.data === "string" ? response.data : JSON.stringify(response.data || "");

    if (!html || status >= 400) {
      return {
        ok: false,
        source,
        input: targetUrl,
        status,
        error: `Gagal mengambil halaman postingan (HTTP ${status})`,
        responseData: typeof response.data === "object" ? response.data : null
      };
    }

    const mediaNode = findBestMediaNode(html);
    const title = extractCaption(mediaNode, html);
    const creator = extractCreator(mediaNode, html);
    const media = buildMediaList(mediaNode, html);

    const ogImageMatch = html.match(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([\s\S]*?)["']/i);
    const thumbnail =
      getBestImageUrl(mediaNode) ||
      (ogImageMatch?.[1] ? unescapeIgString(ogImageMatch[1]) : "") ||
      media.find((m) => m.type === "image")?.url ||
      "";

    const totalDuration = media.reduce((sum, item) => sum + (typeof item.duration === "number" ? item.duration : 0), 0);
    const durasi = getDuration(mediaNode) || totalDuration || 0;

    if (media.length === 0 && !title && !creator) {
      return {
        ok: false,
        source,
        input: targetUrl,
        status,
        error: "Konten postingan tidak tersedia secara publik atau memerlukan autentikasi",
        responseData: { shortcode, titleLength: html.length }
      };
    }

    const result = {
      shortcode,
      title,
      creator,
      thumbnail,
      durasi,
      media
    };

    return {
      ok: true,
      source,
      input: targetUrl,
      status,
      data: result,
      result,
      media
    };
  } catch (err) {
    return {
      ok: false,
      source,
      input: targetUrl,
      status: err?.response?.status || 500,
      error: err?.message || "Terjadi kesalahan saat mengambil data postingan",
      responseData: err?.response?.data || null
    };
  }
}

module.exports = { scrape, sampleInput };

if (require.main === module) {
  (async () => {
    try {
      const input = process.argv[2];

      if (!input) {
        console.log("Usage: node igdl.js <instagram_url>");
        process.exitCode = 1;
        return;
      }

      console.log("[*] Scraping Instagram...\n");

      const res = await scrape(input);

      if (!res.ok) {
        console.log("[!] Scraping gagal\n");
        console.log(JSON.stringify(res, null, 2));
        process.exitCode = 1;
        return;
      }

      console.log("[✓] Scraping berhasil\n");

      console.log(JSON.stringify({
        ok: res.ok,
        source: res.source,
        input: res.input,
        status: res.status,
        ...res.data
      }, null, 2));

    } catch (err) {
      console.error("[!] Error:", err.message);
      process.exitCode = 1;
    }
  })();
}