import {
  getSupabaseAdminClient,
  resolveAuthenticatedUserFromAccessToken,
  resolveAuthenticatedUserFromRequest,
} from "../../_lib/supabase-admin.js";
import {
  BATTLE_VIDEO_ALLOWED_MIME_TYPES,
  BATTLE_VIDEO_MAX_UPLOAD_BYTES,
  BATTLE_VIDEOS_BUCKET,
  ensureBattleVideosBucketReady,
  ensureBattleVideosStoragePoliciesReady,
} from "../../_lib/battle-video-storage.js";
import { applyUploadCors, handleUploadCorsPreflight } from "../../_lib/cors.js";

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  applyUploadCors(null, res);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

function normalizeContentType(value = "") {
  return String(value || "")
    .trim()
    .toLowerCase()
    .split(";")[0]
    .trim();
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > 128 * 1024) {
        reject(new Error("Signed upload request is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  if (handleUploadCorsPreflight(req, res)) {
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const rawBody = await readRequestBody(req);
    const payload = rawBody ? JSON.parse(rawBody) : {};
    const requestAccessToken = String(payload?.accessToken || "").trim();
    const user = requestAccessToken
      ? await resolveAuthenticatedUserFromAccessToken(requestAccessToken)
      : await resolveAuthenticatedUserFromRequest(req);
    const userId = String(user?.id || "").trim();
    const bucket = String(payload?.bucket || BATTLE_VIDEOS_BUCKET).trim();
    const storagePath = String(payload?.storagePath || "").trim();
    const contentType = normalizeContentType(payload?.contentType);
    const fileSize = Number(payload?.fileSize || 0);

    if (bucket !== BATTLE_VIDEOS_BUCKET) {
      sendJson(res, 400, { error: "Unsupported upload bucket." });
      return;
    }

    if (!storagePath || !storagePath.startsWith(`${userId}/`) || storagePath.includes("..")) {
      sendJson(res, 403, { error: "Upload path does not belong to the signed-in user." });
      return;
    }

    if (fileSize > BATTLE_VIDEO_MAX_UPLOAD_BYTES) {
      sendJson(res, 413, {
        error: `Video is larger than TALY's ${BATTLE_VIDEO_MAX_UPLOAD_BYTES} byte upload limit.`,
      });
      return;
    }

    if (contentType && !BATTLE_VIDEO_ALLOWED_MIME_TYPES.includes(contentType)) {
      sendJson(res, 415, { error: `Unsupported video content type: ${contentType}.` });
      return;
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const bucketReady = await ensureBattleVideosBucketReady(supabaseAdmin);
    const storagePolicyReady = await ensureBattleVideosStoragePoliciesReady();

    if (bucketReady?.ok === false && fileSize > Number(bucketReady.maxUploadBytes || 0)) {
      const maxUploadBytes = Number(bucketReady.maxUploadBytes || 0);
      sendJson(res, 422, {
        error: `TALY project storage is capped at ${maxUploadBytes} bytes, below the app upload target. Upload a smaller export or raise the Supabase global Storage limit to at least ${BATTLE_VIDEO_MAX_UPLOAD_BYTES} bytes for large video uploads.`,
        maxUploadBytes,
        targetMaxUploadBytes: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
        storageLimitAction: bucketReady.action,
        bucketReportedMaxUploadBytes: bucketReady.bucketReportedMaxUploadBytes || 0,
        globalLimitRepairAction: bucketReady.globalLimitRepairAction || "",
      });
      return;
    }

    const { data, error } = await supabaseAdmin.storage.from(bucket).createSignedUploadUrl(storagePath, {
      upsert: true,
    });

    if (error) {
      throw error;
    }

    sendJson(res, 200, {
      bucket,
      path: data?.path || storagePath,
      token: data?.token || "",
      signedUrl: data?.signedUrl || "",
      maxUploadBytes: bucketReady?.maxUploadBytes || BATTLE_VIDEO_MAX_UPLOAD_BYTES,
      targetMaxUploadBytes: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
      storageLimitAction: bucketReady?.action || "",
      storagePolicyAction: storagePolicyReady?.action || "",
      storagePolicyReady: storagePolicyReady?.ok !== false,
      bucketReportedMaxUploadBytes: bucketReady?.bucketReportedMaxUploadBytes || 0,
      globalLimitRepairAction: bucketReady?.globalLimitRepairAction || "",
      allowedMimeTypes: BATTLE_VIDEO_ALLOWED_MIME_TYPES,
    });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Signed upload setup failed.";
    const statusCode = /token|auth|signed-in|permission|forbidden/i.test(message) ? 401 : 400;
    sendJson(res, statusCode, { error: message });
  }
}
