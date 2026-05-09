import { createClient } from "@supabase/supabase-js";
import { getClientIpAddress, consumeRateLimit } from "../../_lib/request-rate-limit.js";
import { resolveAuthenticatedUserFromRequest } from "../../_lib/supabase-admin.js";

const PIXABAY_VIDEO_LOOKUP_URL = "https://pixabay.com/api/videos/";
const MAX_IMPORT_BYTES = 80 * 1024 * 1024;
const MAX_TALY_VIDEO_DURATION_SECONDS = 60;
const STORAGE_BUCKET = "battle-videos";
const REQUEST_BODY_MAX_BYTES = 1024 * 1024;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const IMPORT_USER_RATE_LIMIT = 10;
const IMPORT_IP_RATE_LIMIT = 30;
const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
]);

export const config = {
  api: {
    bodyParser: false,
  },
};

let cachedSupabaseAdminClient = null;

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
  }
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function getPixabayApiKey() {
  return String(process.env.PIXABAY_API_KEY || process.env.PIXABAY_KEY || "").trim();
}

function getSupabaseUrl() {
  return String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
}

function getSupabaseServiceRoleKey() {
  return String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || "").trim();
}

function getSupabaseAdminClient() {
  if (cachedSupabaseAdminClient) {
    return cachedSupabaseAdminClient;
  }

  const supabaseUrl = getSupabaseUrl();
  const serviceRoleKey = getSupabaseServiceRoleKey();

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Media import is temporarily unavailable.");
  }

  cachedSupabaseAdminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedSupabaseAdminClient;
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (error) => {
      if (settled) {
        return;
      }
      settled = true;
      reject(error);
      if (typeof req.destroy === "function") {
        req.destroy();
      }
    };

    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > REQUEST_BODY_MAX_BYTES) {
        fail(new HttpError(413, "Import request is too large."));
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) {
        return;
      }
      settled = true;
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new HttpError(400, "Import request must be valid JSON."));
      }
    });
    req.on("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

function sanitizePathSegment(value = "") {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "pixabay";
}

function getExtensionFromContentType(contentType) {
  if (contentType.includes("webm")) {
    return "webm";
  }
  if (contentType.includes("quicktime")) {
    return "mov";
  }
  if (contentType.includes("m4v")) {
    return "m4v";
  }
  return "mp4";
}

function chooseVideoVariant(videos = {}, preferredUrl = "") {
  const variants = [videos.large, videos.medium, videos.small, videos.tiny].filter(Boolean);
  const matchingVariant = variants.find((variant) => preferredUrl && variant?.url === preferredUrl);

  return matchingVariant || variants[0] || Object.values(videos).find(Boolean) || null;
}

async function lookupPixabayVideo({ apiKey, assetId }) {
  const lookupUrl = new URL(PIXABAY_VIDEO_LOOKUP_URL);
  lookupUrl.searchParams.set("key", apiKey);
  lookupUrl.searchParams.set("id", String(assetId));

  const response = await fetch(lookupUrl, {
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error("Pixabay asset could not be verified.");
  }

  const payload = await response.json();
  const hit = Array.isArray(payload?.hits) ? payload.hits[0] : null;

  if (!hit?.id) {
    throw new Error("Pixabay asset was not found.");
  }

  return hit;
}

async function downloadVideoBinary(url) {
  const response = await fetch(url, {
    headers: {
      Accept: "video/mp4,video/webm,video/quicktime,*/*;q=0.1",
    },
  });

  if (!response.ok) {
    throw new HttpError(502, "Pixabay video could not be downloaded.");
  }

  const contentType = String(response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_VIDEO_TYPES.has(contentType)) {
    throw new HttpError(415, "Pixabay returned an unsupported video format.");
  }

  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > MAX_IMPORT_BYTES) {
    throw new HttpError(413, "Pixabay video is too large to import.");
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length) {
    throw new HttpError(502, "Pixabay video download was empty.");
  }
  if (buffer.length > MAX_IMPORT_BYTES) {
    throw new HttpError(413, "Pixabay video is too large to import.");
  }

  return { buffer, contentType };
}

async function requireAuthenticatedUser(req, res) {
  try {
    const user = await resolveAuthenticatedUserFromRequest(req);
    if (user?.id) {
      return user;
    }
  } catch {}

  sendJson(res, 401, { error: "Sign in is required to import stock assets." });
  return null;
}

function enforceRateLimit(req, res, userId) {
  const ipAddress = getClientIpAddress(req);
  const checks = [
    consumeRateLimit(`pixabay:import:user:${userId}`, {
      maxRequests: IMPORT_USER_RATE_LIMIT,
      windowMs: RATE_LIMIT_WINDOW_MS,
    }),
    consumeRateLimit(`pixabay:import:ip:${ipAddress}`, {
      maxRequests: IMPORT_IP_RATE_LIMIT,
      windowMs: RATE_LIMIT_WINDOW_MS,
    }),
  ];
  const blocked = checks.find((check) => !check.allowed);

  if (!blocked) {
    return true;
  }

  res.setHeader("Retry-After", String(blocked.retryAfterSeconds));
  sendJson(res, 429, { error: "Too many stock asset imports. Please wait and try again." });
  return false;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const user = await requireAuthenticatedUser(req, res);
    if (!user) {
      return;
    }
    if (!enforceRateLimit(req, res, user.id)) {
      return;
    }

    const apiKey = getPixabayApiKey();
    if (!apiKey) {
      sendJson(res, 503, { error: "Stock asset import is temporarily unavailable. Try uploading your own media instead." });
      return;
    }

    const payload = await readRequestBody(req);
    const assetId = String(payload?.id || payload?.assetId || payload?.raw?.providerId || "").trim();
    const requestedType = String(payload?.type || "video").trim().toLowerCase();

    if (!assetId) {
      sendJson(res, 400, { error: "Choose a Pixabay video to import." });
      return;
    }

    if (requestedType !== "video") {
      sendJson(res, 400, { error: "Only Pixabay videos can be imported for TALY battle media." });
      return;
    }

    const hit = await lookupPixabayVideo({ apiKey, assetId });
    if (Number(hit.duration || 0) > MAX_TALY_VIDEO_DURATION_SECONDS) {
      sendJson(res, 400, { error: "Pixabay video must be 1 minute or shorter for TALY battle media." });
      return;
    }

    const chosenVariant = chooseVideoVariant(hit.videos, payload?.sourceUrl || payload?.videoUrl || "");

    if (!chosenVariant?.url) {
      sendJson(res, 400, { error: "Pixabay video source is unavailable." });
      return;
    }

    const { buffer, contentType } = await downloadVideoBinary(chosenVariant.url);
    const supabase = getSupabaseAdminClient();
    const extension = getExtensionFromContentType(contentType);
    const safeUserId = sanitizePathSegment(user.id);
    const safeAssetId = sanitizePathSegment(assetId);
    const safeCreator = sanitizePathSegment(hit.user || "creator");
    const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const storagePath = `${safeUserId}/pixabay/${safeCreator}/${safeAssetId}-${uniqueSuffix}.${extension}`;

    const { error: uploadError } = await supabase.storage.from(STORAGE_BUCKET).upload(storagePath, buffer, {
      cacheControl: "31536000",
      upsert: false,
      contentType,
    });

    if (uploadError) {
      throw new Error("Stock asset import upload failed.");
    }

    const { data: publicUrlData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);
    const publicUrl = String(publicUrlData?.publicUrl || "").trim();

    if (!publicUrl) {
      throw new Error("Imported video URL could not be created.");
    }

    sendJson(res, 200, {
      publicUrl,
      path: storagePath,
      storagePath,
      bucket: STORAGE_BUCKET,
      fileName: `pixabay-${safeAssetId}.${extension}`,
      kind: "video",
      source: "pixabay",
      mimeType: contentType,
      fileSize: buffer.length,
      sizeBytes: buffer.length,
      durationSeconds: Number(hit.duration || 0),
      duration: Number(hit.duration || 0),
      width: Number(chosenVariant.width || 0),
      height: Number(chosenVariant.height || 0),
      provider: {
        name: "Pixabay",
        assetId: String(hit.id || assetId),
        pageUrl: String(hit.pageURL || payload?.providerPageUrl || ""),
        creator: String(hit.user || payload?.user || ""),
        tags: String(hit.tags || payload?.tags || ""),
      },
    });
  } catch (error) {
    const statusCode = error instanceof HttpError ? error.statusCode : 400;
    sendJson(res, statusCode, {
      error: error instanceof Error && error.message ? error.message : "Pixabay import failed.",
    });
  }
}
