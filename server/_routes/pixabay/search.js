import { getClientIpAddress, consumeRateLimit } from "../../_lib/request-rate-limit.js";
import { resolveAuthenticatedUserFromRequest } from "../../_lib/supabase-admin.js";

const PIXABAY_VIDEO_SEARCH_URL = "https://pixabay.com/api/videos/";
const PIXABAY_IMAGE_SEARCH_URL = "https://pixabay.com/api/";
const DEFAULT_PER_PAGE = 12;
const MAX_PER_PAGE = 24;
const MAX_TALY_VIDEO_DURATION_SECONDS = 60;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const SEARCH_USER_RATE_LIMIT = 60;
const SEARCH_IP_RATE_LIMIT = 120;

function getPixabayApiKey() {
  return String(process.env.PIXABAY_API_KEY || process.env.PIXABAY_KEY || "").trim();
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function parsePositiveInteger(value, fallback, max) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    return fallback;
  }
  return Math.min(Math.floor(number), max);
}

function readSearchParams(req) {
  const url = new URL(req.url || "/api/pixabay/search", "http://localhost");
  const body = req.body && typeof req.body === "object" ? req.body : {};

  return {
    q: String(url.searchParams.get("q") || body.q || "").trim(),
    type: String(url.searchParams.get("type") || body.type || "video").trim().toLowerCase(),
    page: parsePositiveInteger(url.searchParams.get("page") || body.page, 1, 100),
    perPage: parsePositiveInteger(url.searchParams.get("perPage") || body.perPage, DEFAULT_PER_PAGE, MAX_PER_PAGE),
  };
}

async function requireAuthenticatedUser(req, res) {
  try {
    const user = await resolveAuthenticatedUserFromRequest(req);
    if (user?.id) {
      return user;
    }
  } catch {}

  sendJson(res, 401, { error: "Sign in is required to search stock assets." });
  return null;
}

function enforceRateLimit(req, res, userId) {
  const ipAddress = getClientIpAddress(req);
  const checks = [
    consumeRateLimit(`pixabay:search:user:${userId}`, {
      maxRequests: SEARCH_USER_RATE_LIMIT,
      windowMs: RATE_LIMIT_WINDOW_MS,
    }),
    consumeRateLimit(`pixabay:search:ip:${ipAddress}`, {
      maxRequests: SEARCH_IP_RATE_LIMIT,
      windowMs: RATE_LIMIT_WINDOW_MS,
    }),
  ];
  const blocked = checks.find((check) => !check.allowed);

  if (!blocked) {
    return true;
  }

  res.setHeader("Retry-After", String(blocked.retryAfterSeconds));
  sendJson(res, 429, { error: "Too many stock asset searches. Please wait and try again." });
  return false;
}

function chooseVideoVariant(videos = {}) {
  return videos.large || videos.medium || videos.small || videos.tiny || Object.values(videos).find(Boolean) || {};
}

function normalizeVideoItem(hit) {
  const variant = chooseVideoVariant(hit?.videos);
  const previewUrl = String(hit?.videos?.tiny?.url || hit?.videos?.small?.url || variant?.url || "").trim();

  return {
    id: String(hit?.id || ""),
    type: "video",
    duration: Number(hit?.duration || 0),
    width: Number(variant?.width || hit?.videos?.large?.width || 0),
    height: Number(variant?.height || hit?.videos?.large?.height || 0),
    tags: String(hit?.tags || ""),
    user: String(hit?.user || ""),
    previewUrl,
    thumbnailUrl: String(hit?.picture_id ? `https://i.vimeocdn.com/video/${hit.picture_id}_295x166.jpg` : previewUrl),
    providerPageUrl: String(hit?.pageURL || ""),
    source: "pixabay",
    raw: {
      providerId: String(hit?.id || ""),
    },
  };
}

function normalizeImageItem(hit) {
  return {
    id: String(hit?.id || ""),
    type: "image",
    duration: 0,
    width: Number(hit?.imageWidth || 0),
    height: Number(hit?.imageHeight || 0),
    tags: String(hit?.tags || ""),
    user: String(hit?.user || ""),
    previewUrl: String(hit?.webformatURL || hit?.previewURL || ""),
    thumbnailUrl: String(hit?.previewURL || hit?.webformatURL || ""),
    providerPageUrl: String(hit?.pageURL || ""),
    source: "pixabay",
    raw: {
      providerId: String(hit?.id || ""),
    },
  };
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  const user = await requireAuthenticatedUser(req, res);
  if (!user) {
    return;
  }
  if (!enforceRateLimit(req, res, user.id)) {
    return;
  }

  const params = readSearchParams(req);
  const type = params.type === "image" ? "image" : "video";

  if (!params.q) {
    sendJson(res, 200, {
      source: "pixabay",
      type,
      total: 0,
      totalHits: 0,
      items: [],
    });
    return;
  }

  const apiKey = getPixabayApiKey();
  if (!apiKey) {
    sendJson(res, 503, { error: "Stock asset search is temporarily unavailable. Try uploading your own media instead." });
    return;
  }

  try {
    const searchUrl = new URL(type === "image" ? PIXABAY_IMAGE_SEARCH_URL : PIXABAY_VIDEO_SEARCH_URL);
    searchUrl.searchParams.set("key", apiKey);
    searchUrl.searchParams.set("q", params.q);
    searchUrl.searchParams.set("page", String(params.page));
    searchUrl.searchParams.set("per_page", String(params.perPage));
    searchUrl.searchParams.set("safesearch", "true");

    if (type === "image") {
      searchUrl.searchParams.set("image_type", "photo");
    }

    const response = await fetch(searchUrl, {
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      sendJson(res, response.status, { error: "Pixabay search failed. Please try again." });
      return;
    }

    const payload = await response.json();
    const hits = Array.isArray(payload?.hits) ? payload.hits : [];
    const items = hits
      .map(type === "image" ? normalizeImageItem : normalizeVideoItem)
      .filter((item) => item.id && (item.type !== "video" || item.duration <= MAX_TALY_VIDEO_DURATION_SECONDS));

    sendJson(res, 200, {
      source: "pixabay",
      type,
      total: Number(payload?.total || 0),
      totalHits: Number(payload?.totalHits || 0),
      items,
    });
  } catch {
    sendJson(res, 502, { error: "Pixabay search is unavailable right now." });
  }
}
