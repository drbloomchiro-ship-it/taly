import { getSupabaseAdminClient, resolveAuthenticatedUserFromRequest } from "../../_lib/supabase-admin.js";
import {
  BATTLE_VIDEOS_BUCKET,
  ensureBattleVideosBucketReady,
  ensureBattleVideosStoragePoliciesReady,
} from "../../_lib/battle-video-storage.js";
import { applyUploadCors, handleUploadCorsPreflight } from "../../_lib/cors.js";

export const config = {
  api: {
    bodyParser: false,
    responseLimit: false,
  },
};

const SERVER_FALLBACK_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
const MAX_UPLOAD_BYTES = SERVER_FALLBACK_UPLOAD_MAX_BYTES;

function readHeader(req, name) {
  return String(req?.headers?.[name.toLowerCase()] || req?.headers?.[name] || "").trim();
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
      if (totalBytes > MAX_UPLOAD_BYTES) {
        reject(new Error("Video is too large for protected upload."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  applyUploadCors(null, res);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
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
    const user = await resolveAuthenticatedUserFromRequest(req);
    const userId = String(user?.id || "").trim();
    const bucket = readHeader(req, "x-taly-bucket") || BATTLE_VIDEOS_BUCKET;
    const storagePath = readHeader(req, "x-taly-storage-path");
    const contentType = normalizeContentType(readHeader(req, "content-type")) || "video/mp4";
    const declaredSize = Number(readHeader(req, "x-taly-file-size") || 0);

    if (bucket !== BATTLE_VIDEOS_BUCKET) {
      sendJson(res, 400, { error: "Unsupported upload bucket." });
      return;
    }

    if (!storagePath || !storagePath.startsWith(`${userId}/`) || storagePath.includes("..")) {
      sendJson(res, 403, { error: "Upload path does not belong to the signed-in user." });
      return;
    }

    if (declaredSize > SERVER_FALLBACK_UPLOAD_MAX_BYTES) {
      sendJson(res, 413, {
        error: "This video is larger than TALY's protected server upload fallback.",
        maxUploadBytes: SERVER_FALLBACK_UPLOAD_MAX_BYTES,
        diagnosticCode: "server-fallback-size-limit",
      });
      return;
    }

    const body = await readRequestBody(req);
    if (!body.length) {
      sendJson(res, 400, { error: "Missing video upload body." });
      return;
    }

    const supabaseAdmin = getSupabaseAdminClient();
    await ensureBattleVideosBucketReady(supabaseAdmin);
    await ensureBattleVideosStoragePoliciesReady();
    const { error } = await supabaseAdmin.storage.from(bucket).upload(storagePath, body, {
      cacheControl: "31536000",
      contentType,
      upsert: true,
    });

    if (error) {
      throw error;
    }

    sendJson(res, 200, { ok: true, bucket, storagePath, uploadRoute: "protected-server" });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Protected upload failed.";
    const statusCode = /token|auth|signed-in|permission|forbidden/i.test(message) ? 401 : 400;
    console.warn("[TALY_PROTECTED_UPLOAD] Request failed.", { message });
    sendJson(res, statusCode, {
      error: statusCode === 401 ? "Authentication is required to upload this video." : "Protected upload failed.",
      diagnosticCode: "protected-server-upload-failed",
    });
  }
}
