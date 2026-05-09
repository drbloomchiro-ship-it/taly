import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

export const config = {
  api: {
    bodyParser: false,
    responseLimit: false,
  },
};

const MAX_RENDER_BYTES = 192 * 1024 * 1024;

const EXPORT_QUALITY_PROFILES = {
  platform: {
    crf: "18",
    maxrate: "12000k",
    bufsize: "24000k",
    audioBitrate: "192k",
  },
  "1080p": {
    crf: "16",
    maxrate: "24000k",
    bufsize: "48000k",
    audioBitrate: "256k",
  },
  "4k": {
    crf: "16",
    maxrate: "45000k",
    bufsize: "90000k",
    audioBitrate: "256k",
  },
};

function readHeader(req, name) {
  return String(req?.headers?.[name.toLowerCase()] || req?.headers?.[name] || "").trim();
}

function getRenderQualityProfile(req) {
  const requestUrl = new URL(req.url || "/api/studio/render-mp4", "http://localhost");
  const rawQuality = readHeader(req, "x-taly-export-quality") || requestUrl.searchParams.get("quality") || "1080p";
  const key = String(rawQuality || "").trim().toLowerCase();
  return EXPORT_QUALITY_PROFILES[key] || EXPORT_QUALITY_PROFILES["1080p"];
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_RENDER_BYTES) {
        reject(new Error("Rendered video is too large for MP4 conversion."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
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
      res.end(JSON.stringify({ error: "Missing rendered video." }));
      return;
    }

    workdir = await mkdtemp(join(tmpdir(), "taly-studio-render-"));
    const inputPath = join(workdir, "edit.webm");
    const outputPath = join(workdir, "edit.mp4");
    const qualityProfile = getRenderQualityProfile(req);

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
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      qualityProfile.crf,
      "-maxrate",
      qualityProfile.maxrate,
      "-bufsize",
      qualityProfile.bufsize,
      "-profile:v",
      "high",
      "-pix_fmt",
      "yuv420p",
      "-threads",
      "0",
      "-movflags",
      "+faststart",
      "-c:a",
      "aac",
      "-b:a",
      qualityProfile.audioBitrate,
      "-shortest",
      outputPath,
    ]);

    const output = await readFile(outputPath);
    res.statusCode = 200;
    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Content-Length", String(output.length));
    res.setHeader("Cache-Control", "no-store");
    res.end(output);
  } catch (error) {
    res.statusCode = /too large/i.test(error?.message || "") ? 413 : 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: error?.message || "MP4 conversion failed." }));
  } finally {
    if (workdir) {
      rm(workdir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
