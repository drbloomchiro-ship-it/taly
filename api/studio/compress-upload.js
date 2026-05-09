import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { applyUploadCors, handleUploadCorsPreflight } from "../../server/_lib/cors.js";

export const config = {
  api: {
    bodyParser: false,
    responseLimit: false,
  },
};

const MAX_INPUT_BYTES = 160 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 192 * 1024 * 1024;

function readHeader(req, name) {
  return String(req?.headers?.[name.toLowerCase()] || req?.headers?.[name] || "").trim();
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_INPUT_BYTES) {
        reject(new Error("Video is too large to optimize for upload."));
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
  if (handleUploadCorsPreflight(req, res)) {
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.statusCode = 405;
    applyUploadCors(req, res);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Method not allowed." }));
    return;
  }

  let workdir = "";

  try {
    const input = await readRequestBody(req);
    if (input.length === 0) {
      res.statusCode = 400;
      applyUploadCors(req, res);
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Missing video file." }));
      return;
    }

    workdir = await mkdtemp(join(tmpdir(), "taly-upload-compress-"));
    const extension = extname(readHeader(req, "x-taly-file-name")) || ".mp4";
    const inputPath = join(workdir, `source${extension}`);
    const outputPath = join(workdir, "upload-ready.mp4");
    const optimizationMode = readHeader(req, "x-taly-optimization-mode").toLowerCase();
    const faststartOnly = optimizationMode === "faststart";

    await writeFile(inputPath, input);
    await runFfmpeg(
      faststartOnly
        ? [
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
          ]
        : [
            "-hide_banner",
            "-y",
            "-i",
            inputPath,
            "-map",
            "0:v:0",
            "-map",
            "0:a?",
            "-vf",
            "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-profile:v",
            "high",
            "-pix_fmt",
            "yuv420p",
            "-crf",
            "18",
            "-maxrate",
            "18000k",
            "-bufsize",
            "36000k",
            "-threads",
            "0",
            "-movflags",
            "+faststart",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ac",
            "2",
            "-ar",
            "44100",
            "-shortest",
            outputPath,
          ],
    );

    const output = await readFile(outputPath);
    if (output.length > MAX_OUTPUT_BYTES) {
      throw new Error("Video is still too large after optimization.");
    }

    res.statusCode = 200;
    applyUploadCors(req, res);
    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Content-Length", String(output.length));
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-TALY-Optimized", faststartOnly ? "faststart" : "true");
    res.end(output);
  } catch (error) {
    res.statusCode = /too large/i.test(error?.message || "") ? 413 : 400;
    applyUploadCors(req, res);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: error?.message || "Video optimization failed." }));
  } finally {
    if (workdir) {
      rm(workdir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
