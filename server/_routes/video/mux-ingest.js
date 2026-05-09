import { isIP } from "node:net";
import { applyUploadCors, handleUploadCorsPreflight } from "../../_lib/cors.js";
import { readJsonBody } from "../../_lib/stripe.js";
import { resolveAuthenticatedUserFromRequest } from "../../_lib/supabase-admin.js";
import { createMuxAssetFromUrl, isMuxVideoConfigured } from "../../_lib/mux-video.js";

const DEFAULT_MUX_INGEST_SOURCE_VERIFY_TIMEOUT_MS = 4000;

function sendJson(req, res, statusCode, payload) {
  res.statusCode = statusCode;
  applyUploadCors(req, res, {
    headers: "authorization, content-type",
  });
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function normalizeString(value = "") {
  return String(value || "").trim();
}

function normalizeSide(value = "A") {
  return normalizeString(value).toUpperCase() === "B" ? "B" : "A";
}

function parsePositiveInteger(value, fallback, { min = 500, max = 15000 } = {}) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(parsed, min), max);
}

function getMuxIngestSourceVerifyTimeoutMs() {
  return parsePositiveInteger(
    process.env.MUX_INGEST_SOURCE_VERIFY_TIMEOUT_MS,
    DEFAULT_MUX_INGEST_SOURCE_VERIFY_TIMEOUT_MS,
  );
}

function getConfiguredAllowedHosts() {
  return [
    process.env.SUPABASE_URL,
    process.env.VITE_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.TALY_VIDEO_CDN_BASE_URL,
    process.env.NEXT_PUBLIC_TALY_VIDEO_CDN_BASE_URL,
    process.env.VITE_TALY_VIDEO_CDN_BASE_URL,
    process.env.MUX_INGEST_ALLOWED_ORIGINS,
    process.env.TALY_MUX_INGEST_ALLOWED_ORIGINS,
  ]
    .flatMap((value) => String(value || "").split(","))
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      try {
        return new URL(value).hostname.toLowerCase();
      } catch {
        return value.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
      }
    })
    .filter(Boolean);
}

function isTalyOwnedHost(hostname = "") {
  const normalizedHost = hostname.toLowerCase();
  return normalizedHost === "talyvote.com" || normalizedHost.endsWith(".talyvote.com");
}

function isLocalOrPrivateHost(hostname = "") {
  const normalizedHost = hostname.toLowerCase().replace(/^\[/, "").replace(/\]$/, "");
  if (
    normalizedHost === "localhost" ||
    normalizedHost === "0.0.0.0" ||
    normalizedHost === "::1" ||
    normalizedHost.endsWith(".local")
  ) {
    return true;
  }

  if (isIP(normalizedHost) === 6) {
    return normalizedHost.startsWith("fc") || normalizedHost.startsWith("fd") || normalizedHost.startsWith("fe8");
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(normalizedHost);
  if (!ipv4Match) {
    return false;
  }

  const octets = ipv4Match.slice(1).map((value) => Number(value));
  return (
    octets[0] === 10 ||
    octets[0] === 127 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 169 && octets[1] === 254) ||
    (octets[0] === 192 && octets[1] === 168)
  );
}

function isConfiguredAllowedHost(hostname = "") {
  const normalizedHost = hostname.toLowerCase();
  return getConfiguredAllowedHosts()
    .filter((allowedHost) => !allowedHost.endsWith(".supabase.co"))
    .some((allowedHost) => normalizedHost === allowedHost);
}

function isVerifiedSupabaseBattleVideoUrl(url, userId) {
  const normalizedUserId = normalizeString(userId);
  if (!normalizedUserId) {
    return false;
  }

  const allowedSupabaseHosts = getConfiguredAllowedHosts().filter((host) => host.endsWith(".supabase.co"));
  if (!allowedSupabaseHosts.includes(url.hostname.toLowerCase())) {
    return false;
  }

  const pathname = decodeURIComponent(url.pathname);
  const publicPrefix = `/storage/v1/object/public/battle-videos/${normalizedUserId}/`;
  const signedPrefix = `/storage/v1/object/sign/battle-videos/${normalizedUserId}/`;
  return pathname.startsWith(publicPrefix) || pathname.startsWith(signedPrefix);
}

export function isApprovedMuxIngestUrl(value = "", userId = "") {
  try {
    const normalizedValue = normalizeString(value);
    if (!normalizedValue.startsWith("https://")) {
      return false;
    }

    const url = new URL(normalizedValue);
    if (url.protocol !== "https:") {
      return false;
    }
    if (isLocalOrPrivateHost(url.hostname)) {
      return false;
    }
    if (isTalyOwnedHost(url.hostname)) {
      return true;
    }
    if (isVerifiedSupabaseBattleVideoUrl(url, userId)) {
      return true;
    }
    return isConfiguredAllowedHost(url.hostname);
  } catch {
    return false;
  }
}

function isRedirectStatus(statusCode) {
  return statusCode >= 300 && statusCode < 400;
}

function isApprovedProbeResponse(response) {
  if (!response || response.redirected || isRedirectStatus(Number(response.status))) {
    return false;
  }

  return response.ok || Number(response.status) === 206;
}

async function fetchMuxIngestSourceWithoutRedirect(value, { method = "HEAD", fetchImpl = globalThis.fetch } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error("Mux ingest source verification timed out."));
  }, getMuxIngestSourceVerifyTimeoutMs());

  try {
    return await fetchImpl(value, {
      method,
      redirect: "manual",
      signal: controller.signal,
      headers: method === "GET" ? { Range: "bytes=0-0" } : {},
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function verifyMuxIngestSourceUrl(value = "", userId = "", options = {}) {
  if (!isApprovedMuxIngestUrl(value, userId)) {
    return false;
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    return false;
  }

  try {
    const headResponse = await fetchMuxIngestSourceWithoutRedirect(value, {
      method: "HEAD",
      fetchImpl,
    });

    if (isApprovedProbeResponse(headResponse)) {
      return true;
    }

    if (![405, 501].includes(Number(headResponse?.status))) {
      return false;
    }

    const getResponse = await fetchMuxIngestSourceWithoutRedirect(value, {
      method: "GET",
      fetchImpl,
    });
    return isApprovedProbeResponse(getResponse);
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (handleUploadCorsPreflight(req, res, {
    headers: "authorization, content-type",
  })) {
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(req, res, 405, { error: "Method not allowed." });
    return;
  }

  if (!isMuxVideoConfigured()) {
    sendJson(req, res, 501, {
      configured: false,
      error: "Mux video is not configured.",
    });
    return;
  }

  try {
    const user = await resolveAuthenticatedUserFromRequest(req);
    const body = await readJsonBody(req);
    const inputUrl = normalizeString(body?.inputUrl || body?.url);
    const ownerUserId = normalizeString(body?.ownerUserId);

    if (!inputUrl || !(await verifyMuxIngestSourceUrl(inputUrl, user.id))) {
      sendJson(req, res, 403, { error: "Mux ingest only accepts approved TALY-owned or verified upload URLs." });
      return;
    }

    if (ownerUserId && ownerUserId !== user.id) {
      sendJson(req, res, 403, { error: "Video owner does not match the signed-in user." });
      return;
    }

    const { asset, videoPlayback } = await createMuxAssetFromUrl({
      inputUrl,
      battleId: normalizeString(body?.battleId),
      side: normalizeSide(body?.side),
      title: normalizeString(body?.title || body?.fileName || "TALY battle video"),
      creatorId: user.id,
      source: "taly-upload",
    });

    sendJson(req, res, 200, {
      ok: true,
      configured: true,
      assetId: asset?.id || "",
      videoPlayback,
    });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Mux video ingest failed.";
    const statusCode =
      Number(error?.statusCode) ||
      (/token|auth|signed-in|permission|forbidden|unauthorized/i.test(message) ? 401 : 400);
    console.warn("[TALY_MUX_INGEST] Request failed.", { message });

    sendJson(req, res, statusCode, {
      error: statusCode === 401 ? "Authentication is required to ingest video." : "Mux video ingest failed.",
      diagnosticCode: "mux-ingest-failed",
    });
  }
}
