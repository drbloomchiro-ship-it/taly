import { applyUploadCors, handleUploadCorsPreflight } from "../../_lib/cors.js";
import { getRequestOrigin, readJsonBody } from "../../_lib/stripe.js";
import { backfillMuxAssets, isMuxVideoConfigured } from "../../_lib/mux-video.js";

function sendJson(req, res, statusCode, payload) {
  res.statusCode = statusCode;
  applyUploadCors(req, res, {
    headers: "authorization, content-type",
  });
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function readLimit(req, body = {}) {
  try {
    const url = new URL(req.url || "/api/video/mux-backfill", getRequestOrigin(req));
    return Number(body?.limit || url.searchParams.get("limit") || 10);
  } catch {
    return Number(body?.limit || 10);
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
    const body = await readJsonBody(req).catch(() => ({}));
    const result = await backfillMuxAssets({
      req,
      limit: readLimit(req, body),
    });

    sendJson(req, res, 200, {
      ok: true,
      configured: true,
      ...result,
    });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Mux backfill failed.";
    const statusCode = Number(error?.statusCode) || (/unauthorized|forbidden/i.test(message) ? 401 : 400);
    console.warn("[TALY_MUX_BACKFILL] Request failed.", { message });

    sendJson(req, res, statusCode, {
      error: statusCode === 401 ? "Mux backfill authorization failed." : "Mux backfill failed.",
      diagnosticCode: "mux-backfill-failed",
    });
  }
}
