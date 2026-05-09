import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { buildVideoEditPlan } from "../../server/_lib/video-editing.js";

export const config = {
  api: {
    bodyParser: false,
    responseLimit: "64mb",
  },
};

const MAX_EDIT_BYTES = 58 * 1024 * 1024;

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_EDIT_BYTES) {
        reject(new Error("Video is too large for this editing endpoint."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function parseJsonHeader(req, name, fallback) {
  const raw = req.headers[name];
  if (!raw) {
    return fallback;
  }

  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

function getEditRequest(req) {
  const url = new URL(req.url || "/api/studio/video-edit", "http://localhost");
  const mode = String(url.searchParams.get("mode") || req.headers["x-taly-edit-mode"] || "").trim().toLowerCase();

  if (mode === "crop") {
    return {
      mode,
      crop: {
        x: url.searchParams.get("x") ?? req.headers["x-taly-crop-x"],
        y: url.searchParams.get("y") ?? req.headers["x-taly-crop-y"],
        width: url.searchParams.get("width") ?? req.headers["x-taly-crop-width"],
        height: url.searchParams.get("height") ?? req.headers["x-taly-crop-height"],
      },
    };
  }

  return {
    mode,
    time: {
      start: url.searchParams.get("start") ?? req.headers["x-taly-trim-start"],
      end: url.searchParams.get("end") ?? req.headers["x-taly-trim-end"],
      segments: parseJsonHeader(req, "x-taly-trim-segments", null),
    },
  };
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

async function runEditPlan(editPlan) {
  if (editPlan.type === "segmented-cut") {
    for (const args of editPlan.plan.segmentArgs) {
      await runFfmpeg(args);
    }
    await writeFile(editPlan.plan.concatListPath, editPlan.plan.concatListText);
    await runFfmpeg(editPlan.plan.concatArgs);
    return;
  }

  await runFfmpeg(editPlan.args);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Method not allowed." }));
    return;
  }

  let workdir = "";

  try {
    const input = await readRequestBody(req);
    if (input.length === 0) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Missing video file." }));
      return;
    }

    workdir = await mkdtemp(join(tmpdir(), "taly-video-edit-"));
    const extension = extname(String(req.headers["x-taly-file-name"] || "")) || ".mp4";
    const inputPath = join(workdir, `source${extension}`);
    const outputPath = join(workdir, "edited.mp4");
    const request = getEditRequest(req);
    const editPlan = buildVideoEditPlan({
      mode: request.mode,
      inputPath,
      outputPath,
      workdir,
      time: request.time,
      crop: request.crop,
    });

    await writeFile(inputPath, input);
    await runEditPlan(editPlan);

    const output = await readFile(outputPath);
    res.statusCode = 200;
    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Content-Length", String(output.length));
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-TALY-Edit-Mode", editPlan.mode);
    res.end(output);
  } catch (error) {
    res.statusCode = /too large/i.test(error?.message || "") ? 413 : 400;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: error?.message || "Video edit failed." }));
  } finally {
    if (workdir) {
      rm(workdir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
