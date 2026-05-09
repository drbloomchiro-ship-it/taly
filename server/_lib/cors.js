const DEFAULT_ALLOWED_ORIGINS = [
  "https://www.talyvote.com",
];

function readAllowedOrigins() {
  return String(process.env.TALY_ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function applyUploadCors(req, res, { methods = "POST, OPTIONS", headers = "" } = {}) {
  const origin = String(req?.headers?.origin || req?.headers?.Origin || "").trim();
  const allowedOrigins = new Set([...DEFAULT_ALLOWED_ORIGINS, ...readAllowedOrigins()]);
  let isVercelPreviewOrigin = false;

  try {
    isVercelPreviewOrigin = /\.vercel\.app$/i.test(new URL(origin).hostname);
  } catch {}

  if (origin && (allowedOrigins.has(origin) || isVercelPreviewOrigin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  res.setHeader("Access-Control-Allow-Methods", methods);
  res.setHeader(
    "Access-Control-Allow-Headers",
    headers ||
      [
        "authorization",
        "content-type",
        "x-taly-bucket",
        "x-taly-storage-path",
        "x-taly-file-name",
        "x-taly-file-size",
      ].join(", "),
  );
  res.setHeader("Access-Control-Max-Age", "86400");
}

export function handleUploadCorsPreflight(req, res, options = {}) {
  applyUploadCors(req, res, options);

  if (req.method !== "OPTIONS") {
    return false;
  }

  res.statusCode = 204;
  res.end();
  return true;
}
