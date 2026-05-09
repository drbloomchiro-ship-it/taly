const buckets = new Map();

function normalizeHeaderValue(value = "") {
  return String(Array.isArray(value) ? value[0] : value || "").split(",")[0].trim();
}

export function getClientIpAddress(req) {
  return (
    normalizeHeaderValue(req?.headers?.["x-forwarded-for"]) ||
    normalizeHeaderValue(req?.headers?.["x-real-ip"]) ||
    normalizeHeaderValue(req?.socket?.remoteAddress) ||
    "unknown"
  );
}

export function consumeRateLimit(key, { maxRequests, windowMs }) {
  const normalizedKey = String(key || "").trim();
  const limit = Math.max(1, Number(maxRequests) || 1);
  const interval = Math.max(1000, Number(windowMs) || 60000);

  if (!normalizedKey) {
    return { allowed: false, retryAfterSeconds: Math.ceil(interval / 1000) };
  }

  const now = Date.now();
  const windowStart = now - interval;
  const entries = (buckets.get(normalizedKey) || []).filter((timestamp) => timestamp > windowStart);

  if (entries.length >= limit) {
    const oldest = entries[0] || now;
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + interval - now) / 1000)),
    };
  }

  entries.push(now);
  buckets.set(normalizedKey, entries);
  return { allowed: true, retryAfterSeconds: 0 };
}
