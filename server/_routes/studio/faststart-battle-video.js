import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { getSupabaseAdminClient, resolveAuthenticatedUserFromRequest } from "../../_lib/supabase-admin.js";
import { BATTLE_VIDEOS_BUCKET } from "../../_lib/battle-video-storage.js";
import { applyUploadCors, handleUploadCorsPreflight } from "../../_lib/cors.js";

export const config = {
  api: {
    bodyParser: false,
    responseLimit: false,
  },
};

const MAX_FASTSTART_BYTES = 160 * 1024 * 1024;
const JSON_BODY_MAX_BYTES = 16 * 1024;

function readRequestJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > JSON_BODY_MAX_BYTES) {
        reject(new Error("Fast-start request is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        resolve({});
      }
    });
    req.on("error", reject);
  });
}

function sendJson(req, res, statusCode, payload) {
  res.statusCode = statusCode;
  applyUploadCors(req, res);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) {
      reject(new Error("FFmpeg is not available."));
      return;
    }

    const child = spawn(ffmpegPath, args, {
      stdio: ["ignore", "ignore", "pipe"],
    });
    const errors = [];

    child.stderr.on("data", (chunk) => {
      errors.push(chunk);
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(Buffer.concat(errors).toString("utf8") || `FFmpeg exited with ${code}.`));
    });
  });
}

export default async function handler(req, res) {
  if (handleUploadCorsPreflight(req, res)) {
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(req, res, 405, { error: "Method not allowed." });
    return;
  }

  let workdir = "";

  try {
    const user = await resolveAuthenticatedUserFromRequest(req);
    const userId = String(user?.id || "").trim();
    const body = await readRequestJson(req);
    const bucket = String(body?.bucket || BATTLE_VIDEOS_BUCKET).trim();
    const storagePath = String(body?.storagePath || "").trim();
    const declaredSize = Number(body?.fileSize || 0);

    if (bucket !== BATTLE_VIDEOS_BUCKET) {
      sendJson(req, res, 400, { error: "Unsupported upload bucket." });
      return;
    }

    if (!storagePath || !storagePath.startsWith(`${userId}/`) || storagePath.includes("..")) {
      sendJson(req, res, 403, { error: "Upload path does not belong to the signed-in user." });
      return;
    }

    if (declaredSize > MAX_FASTSTART_BYTES) {
      sendJson(req, res, 200, { ok: true, optimized: false, skipped: "file-too-large" });
      return;
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const { data, error: downloadError } = await supabaseAdmin.storage.from(bucket).download(storagePath);

    if (downloadError || !data) {
      throw downloadError || new Error("Unable to download uploaded battle video.");
    }

    const input = Buffer.from(await data.arrayBuffer());
    if (input.length === 0) {
      sendJson(req, res, 200, { ok: true, optimized: false, skipped: "empty-video" });
      return;
    }

    if (input.length > MAX_FASTSTART_BYTES) {
      sendJson(req, res, 200, { ok: true, optimized: false, skipped: "file-too-large" });
      return;
    }

    workdir = await mkdtemp(join(tmpdir(), "taly-faststart-video-"));
    const inputPath = join(workdir, "source-video");
    const outputPath = join(workdir, "faststart.mp4");

    await writeFile(inputPath, input);
    await runFfmpeg([
      "-hide_banner",
      "-y",
      "-i",
      inputPath,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-c",
      "copy",
      "-movflags",
      "+faststart",
      "-avoid_negative_ts",
      "make_zero",
      outputPath,
    ]);

    const output = await readFile(outputPath);
    const { error: uploadError } = await supabaseAdmin.storage.from(bucket).upload(storagePath, output, {
      cacheControl: "31536000",
      contentType: "video/mp4",
      upsert: true,
    });

    if (uploadError) {
      throw uploadError;
    }

    sendJson(req, res, 200, { ok: true, optimized: true, storagePath, bytes: output.length });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Fast-start optimization failed.";
    const statusCode = /token|auth|signed-in|permission|forbidden/i.test(message) ? 401 : 200;
    console.warn("[TALY_FASTSTART_VIDEO] Optimization failed.", { message });
    sendJson(req, res, statusCode, {
      ok: statusCode === 200,
      optimized: false,
      error: statusCode === 401 ? "Authentication is required to optimize this video." : "Fast-start optimization failed.",
    });
  } finally {
    if (workdir) {
      rm(workdir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
