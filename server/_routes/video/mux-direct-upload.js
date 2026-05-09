import { applyUploadCors, handleUploadCorsPreflight } from "../../_lib/cors.js";
import { getRequestOrigin, readJsonBody } from "../../_lib/stripe.js";
import { resolveAuthenticatedUserFromRequest } from "../../_lib/supabase-admin.js";
import { createMuxDirectUpload, isMuxVideoConfigured } from "../../_lib/mux-video.js";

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
    const ownerUserId = normalizeString(body?.ownerUserId);

    if (ownerUserId && ownerUserId !== user.id) {
      sendJson(req, res, 403, { error: "Video owner does not match the signed-in user." });
      return;
    }

    const upload = await createMuxDirectUpload({
      origin: normalizeString(body?.corsOrigin) || getRequestOrigin(req),
      battleId: normalizeString(body?.battleId),
      side: normalizeSide(body?.side),
      title: normalizeString(body?.title || body?.fileName || "TALY battle video"),
      creatorId: user.id,
    });

    sendJson(req, res, 200, {
      ok: true,
      configured: true,
      ...upload,
    });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Mux direct upload setup failed.";
    const statusCode =
      Number(error?.statusCode) ||
      (/token|auth|signed-in|permission|forbidden|unauthorized/i.test(message) ? 401 : 400);
    console.warn("[TALY_MUX_DIRECT_UPLOAD] Request failed.", { message });

    sendJson(req, res, statusCode, {
      error: statusCode === 401 ? "Authentication is required to create a Mux upload." : "Mux direct upload setup failed.",
      diagnosticCode: "mux-direct-upload-failed",
    });
  }
}
