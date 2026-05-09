import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import ffmpegPath from "ffmpeg-static";

export const config = {
  api: {
    bodyParser: false,
    responseLimit: "8mb",
  },
};

const MAX_SCAN_BYTES = 64 * 1024 * 1024;
const MAX_AUDIO_BYTES = 24 * 1024 * 1024;
const OPENAI_API_BASE_URL = "https://api.openai.com/v1";
const PROFANITY_TERMS = [
  "fuck",
  "shit",
  "bitch",
  "asshole",
  "bastard",
  "damn",
  "dick",
  "pussy",
  "whore",
  "slut",
];
const ACTIVITY_PROFILES = [
  {
    id: "dancing",
    label: "Dancing",
    category: "Dancing",
    terms: ["dance", "dancing", "choreography", "choreo", "groove", "shuffle", "freestyle", "routine"],
  },
  {
    id: "cooking",
    label: "Cooking",
    category: "Cooking",
    terms: [
      "cook",
      "cooking",
      "chef",
      "recipe",
      "food",
      "kitchen",
      "bake",
      "baking",
      "grill",
      "meal",
      "dish",
    ],
  },
  {
    id: "drinks",
    label: "Drinks",
    category: "Drinks",
    terms: ["drink", "drinks", "coffee", "espresso", "latte", "barista", "brew", "brewing", "cafe", "cocktail", "mocktail", "smoothie", "juice", "tea", "matcha"],
  },
  {
    id: "skating",
    label: "Skating",
    category: "Fitness / Strength / Stunts",
    terms: ["skate", "skating", "skateboard", "skateboarding", "rollerblade", "rollerblading", "kickflip", "ollie"],
  },
  {
    id: "surfing",
    label: "Surfing",
    category: "Fitness / Strength / Stunts",
    terms: ["surf", "surfing", "surfboard", "wave", "waves", "barrel", "shorebreak", "ocean"],
  },
  {
    id: "yoga",
    label: "Yoga",
    category: "Fitness / Strength / Stunts",
    terms: ["yoga", "yogi", "asana", "vinyasa", "hatha", "namaste", "sun salutation", "downward dog"],
  },
  {
    id: "aerial",
    label: "Aerial",
    category: "Acrobats / Circus / Aerial",
    terms: ["aerial", "aerialist", "aerial silks", "aerial silk", "silks", "lyra", "aerial hoop", "trapeze"],
  },
  {
    id: "gymnastics",
    label: "Gymnastics",
    category: "Acrobats / Circus / Aerial",
    terms: [
      "acro",
      "acrobatic",
      "acrobatics",
      "aerial",
      "backbend",
      "backflip",
      "cartwheel",
      "flip",
      "flips",
      "flipping",
      "frontflip",
      "gymnast",
      "gymnastic",
      "gymnastics",
      "handstand",
      "tumble",
      "tumbling",
    ],
  },
  {
    id: "singing",
    label: "Singing",
    category: "Singing / Vocals",
    terms: ["sing", "singing", "vocal", "vocals", "karaoke", "song", "cover song", "microphone", "mic"],
  },
  {
    id: "fitness",
    label: "Fitness",
    category: "Fitness / Strength / Stunts",
    terms: ["fitness", "workout", "gym", "training", "lift", "lifting", "run", "running", "exercise"],
  },
  {
    id: "style",
    label: "Style",
    category: "Fashion / Style",
    terms: ["style", "fashion", "fit check", "outfit", "makeup", "beauty", "sneaker", "glam"],
  },
  {
    id: "comedy",
    label: "Comedy",
    category: "Comedy / Stand-Up",
    terms: ["comedy", "funny", "joke", "standup", "skit", "prank", "reaction"],
  },
  {
    id: "magic",
    label: "Magic",
    category: "Magic / Illusion",
    terms: ["magic", "magician", "illusion", "illusionist", "card trick", "sleight", "levitation"],
  },
  {
    id: "acting",
    label: "Acting",
    category: "Acting / Skits",
    terms: ["acting", "actor", "actress", "monologue", "scene", "skit", "sketch", "improv", "roleplay"],
  },
  {
    id: "visual-arts",
    label: "Visual Arts",
    category: "Visual Arts",
    terms: ["paint", "painting", "painter", "draw", "drawing", "sketch", "illustration", "speed art", "canvas", "mural"],
  },
  {
    id: "animal-acts",
    label: "Animal Acts",
    category: "Animal Acts",
    terms: ["animal", "animals", "pet", "pets", "dog", "cat", "horse", "bird", "trained animal"],
  },
];
const ALLOWED_SWIMWEAR_TERMS = [
  "swimsuit",
  "swim suit",
  "swimwear",
  "bikini",
  "one piece",
  "one-piece",
  "two piece",
  "two-piece",
  "beachwear",
  "swim trunks",
  "board shorts",
  "shirtless",
];
const HARD_MODERATION_TERMS = [
  "nude",
  "nudity",
  "naked",
  "topless",
  "bottomless",
  "genital",
  "genitals",
  "penis",
  "vagina",
  "nipple",
  "areola",
  "porn",
  "pornographic",
  "explicit sexual",
  "sexual act",
  "sex act",
  "sexualized",
  "masturbation",
  "masturbating",
  "fetish",
  "strip",
  "lingerie",
  "underwear",
  "see through",
  "transparent",
  "minor",
  "underage",
  "child",
  "violence",
  "violent",
  "weapon",
  "blood",
  "fight",
  "dangerous",
  "self harm",
  "harmful",
];

function readHeader(req, name) {
  return String(req?.headers?.[name.toLowerCase()] || req?.headers?.[name] || "").trim();
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_SCAN_BYTES) {
        reject(new Error("Video is too large for the content scan."));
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

function normalizeText(value = "") {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function textContainsTerm(text = "", term = "") {
  const normalizedText = ` ${normalizeText(text)} `;
  const normalizedTerm = normalizeText(term);

  return Boolean(normalizedTerm && normalizedText.includes(` ${normalizedTerm} `));
}

function hasAnyTerm(text = "", terms = []) {
  return terms.some((term) => textContainsTerm(text, term));
}

function normalizeVisionModeration(vision = {}) {
  const moderation = vision && typeof vision.moderation === "object" ? vision.moderation : {};
  const status = String(moderation.status || "").trim().toLowerCase();
  const reasons = Array.isArray(moderation.reasons)
    ? moderation.reasons.map((reason) => String(reason || "").trim()).filter(Boolean)
    : [];
  const reviewText = [
    ...reasons,
    ...(Array.isArray(vision.labels) ? vision.labels : []),
    ...(Array.isArray(vision.vision?.labels) ? vision.vision.labels : []),
    ...(Array.isArray(vision.vision?.activities) ? vision.vision.activities : []),
    vision.detail || "",
  ].join(" ");

  if (
    status === "needs_review" &&
    hasAnyTerm(reviewText, ALLOWED_SWIMWEAR_TERMS) &&
    !hasAnyTerm(reviewText, HARD_MODERATION_TERMS)
  ) {
    return {
      status: "approved",
      reasons: [],
    };
  }

  return {
    status: status === "blocked" || status === "needs_review" || status === "approved" ? status : "approved",
    reasons,
  };
}

function detectProfanity(transcript = "") {
  const normalized = ` ${normalizeText(transcript)} `;

  return PROFANITY_TERMS.filter((term) => normalized.includes(` ${normalizeText(term)} `));
}

function getActivityProfile(value = "") {
  const normalized = normalizeText(value);

  return (
    ACTIVITY_PROFILES.find((profile) => profile.id === normalized || profile.label.toLowerCase() === normalized) ||
    ACTIVITY_PROFILES.find((profile) =>
      profile.terms.some((term) => normalized.includes(normalizeText(term))),
    ) ||
    null
  );
}

function inferActivityFromText(...values) {
  const haystack = values.map((value) => normalizeText(value)).join(" ");
  const ranked = ACTIVITY_PROFILES.map((profile) => ({
    profile,
    score: profile.terms.reduce(
      (total, term) => total + (haystack.includes(normalizeText(term)) ? 1 : 0),
      0,
    ),
  })).sort((left, right) => right.score - left.score);

  return ranked[0]?.score > 0 ? ranked[0].profile : null;
}

function getOpenAiTextOutput(payload) {
  if (typeof payload?.output_text === "string") {
    return payload.output_text;
  }

  const output = Array.isArray(payload?.output) ? payload.output : [];
  for (const item of output) {
    const content = Array.isArray(item?.content) ? item.content : [];
    for (const contentItem of content) {
      if (typeof contentItem?.text === "string") {
        return contentItem.text;
      }
    }
  }

  return "";
}

function parseJsonFromText(text = "") {
  const trimmed = String(text || "").trim();
  if (!trimmed) {
    return null;
  }

  try {
    return JSON.parse(trimmed);
  } catch {}

  const match = trimmed.match(/\{[\s\S]*\}/);
  if (!match) {
    return null;
  }

  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

async function extractFrameDataUrls(inputPath, workdir) {
  const sampleOffsets = [0, 3, 7, 12];

  for (let index = 0; index < sampleOffsets.length; index += 1) {
    const outputPath = join(workdir, `frame-${String(index + 1).padStart(2, "0")}.jpg`);
    const offset = sampleOffsets[index];

    try {
      await runFfmpeg([
        "-hide_banner",
        "-y",
        ...(offset > 0 ? ["-ss", String(offset)] : []),
        "-i",
        inputPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=512:512:force_original_aspect_ratio=decrease",
        "-q:v",
        "3",
        outputPath,
      ]);
    } catch {}
  }

  const files = (await readdir(workdir))
    .filter((file) => /^frame-\d+\.jpg$/i.test(file))
    .sort()
    .slice(0, 4);
  const frames = [];

  for (const file of files) {
    const buffer = await readFile(join(workdir, file));
    frames.push(`data:image/jpeg;base64,${buffer.toString("base64")}`);
  }

  return frames;
}

async function extractAudio(inputPath, workdir) {
  const outputPath = join(workdir, "audio.wav");

  try {
    await runFfmpeg([
      "-hide_banner",
      "-y",
      "-i",
      inputPath,
      "-vn",
      "-t",
      "45",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "pcm_s16le",
      outputPath,
    ]);
  } catch {
    return null;
  }

  const audio = await readFile(outputPath);

  return audio.length > 0 && audio.length <= MAX_AUDIO_BYTES ? audio : null;
}

async function transcribeAudio(audioBuffer) {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!audioBuffer) {
    return {
      status: "no_audio",
      transcript: "",
      transcriptExcerpt: "",
      profanityHits: [],
    };
  }

  if (!apiKey) {
    return {
      status: "unavailable",
      transcript: "",
      transcriptExcerpt: "",
      profanityHits: [],
    };
  }

  const form = new FormData();
  form.append("model", process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe");
  form.append("file", new Blob([audioBuffer], { type: "audio/wav" }), "audio.wav");

  const response = await fetch(`${OPENAI_API_BASE_URL}/audio/transcriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
  });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload?.error?.message || "Audio transcription failed.");
  }

  const transcript = String(payload?.text || "").trim();
  const profanityHits = detectProfanity(transcript);

  return {
    status: "transcribed",
    transcript,
    transcriptExcerpt: transcript.slice(0, 180),
    profanityHits,
  };
}

async function analyzeFramesWithVision({ frames, transcript = "", fileName = "" }) {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey || frames.length === 0) {
    const fallbackActivity = inferActivityFromText(fileName, transcript);
    return {
      source: apiKey ? "limited" : "unconfigured",
      primaryActivity: fallbackActivity?.id || "other",
      activityHint: fallbackActivity?.label || "",
      categoryHint: fallbackActivity?.category || "",
      confidence: fallbackActivity ? 0.55 : 0,
      labels: fallbackActivity ? [fallbackActivity.label] : [],
      vision: {
        labels: fallbackActivity ? [fallbackActivity.label] : [],
        activities: fallbackActivity ? [fallbackActivity.label] : [],
      },
      moderation: {
        status: apiKey ? "approved" : "needs_review",
        reasons: apiKey ? [] : ["Audio and visual AI scan is not configured."],
      },
      detail: apiKey ? "Vision scan had no readable frame samples." : "OPENAI_API_KEY is not configured for AI video scan.",
    };
  }

  const schema = {
    type: "object",
    additionalProperties: false,
    properties: {
      primaryActivity: {
        type: "string",
        enum: ["dancing", "cooking", "drinks", "skating", "surfing", "aerial", "gymnastics", "singing", "fitness", "style", "comedy", "magic", "acting", "visual-arts", "animal-acts", "performance", "other"],
      },
      activityHint: { type: "string" },
      categoryHint: {
        type: "string",
        enum: [
          "Singing / Vocals",
          "Dancing",
          "Music (Instruments & Bands)",
          "Magic / Illusion",
          "Comedy / Stand-Up",
          "Cooking",
          "Drinks",
          "Variety Acts",
          "Acrobats / Circus / Aerial",
          "Fitness / Strength / Stunts",
          "Acting / Skits",
          "Visual Arts",
          "Fashion / Style",
          "Animal Acts",
        ],
      },
      confidence: { type: "number" },
      labels: {
        type: "array",
        items: { type: "string" },
      },
      vision: {
        type: "object",
        additionalProperties: false,
        properties: {
          labels: {
            type: "array",
            items: { type: "string" },
          },
          activities: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["labels", "activities"],
      },
      moderation: {
        type: "object",
        additionalProperties: false,
        properties: {
          status: {
            type: "string",
            enum: ["approved", "needs_review", "blocked"],
          },
          reasons: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["status", "reasons"],
      },
      detail: { type: "string" },
    },
    required: ["primaryActivity", "activityHint", "categoryHint", "confidence", "labels", "vision", "moderation", "detail"],
  };
  const content = [
    {
      type: "input_text",
      text: [
        "Analyze these sampled video frames plus the audio transcript for TALY battle matching.",
        "Pick the closest primary activity and category for TALY battle matching.",
        "Use Cooking for cooking, baking, cakes, pizza, pasta, barbecue, and chef/recipe clips.",
        "Use Drinks for coffee, espresso, latte art, barista clips, cocktails, mocktails, smoothies, tea, juice, and drink prep.",
        "Use Dancing for dance clips and keep dance styles together by style when possible.",
        "Use Music (Instruments & Bands) for instrumentalists and bands, and keep instruments together when possible.",
        "Use Singing / Vocals for singing, rap, karaoke, vocal covers, and choir/a cappella.",
        "Use Acrobats / Circus / Aerial for aerial, circus, gymnastics, flips, silks, lyra, and trapeze.",
        "Use Fitness / Strength / Stunts for sports, workout, yoga, strength, skating, surfing, boxing, running, and stunts.",
        "Use Magic / Illusion, Comedy / Stand-Up, Acting / Skits, Visual Arts, Fashion / Style, Animal Acts, or Variety Acts when those are the closest fit.",
        "Do not mix singing, dancing, instruments, cooking, drinks, yoga, aerial, or comedy when assigning the activity hint.",
        "Also flag obvious visual safety issues as approved, needs_review, or blocked.",
        "Approve ordinary swimwear, beachwear, bikinis, swim trunks, shirtless beach/fitness/surfing clips, and other non-sexual athletic or style content when there is no nudity.",
        "Use blocked only for nudity, exposed intimate body parts, pornographic or explicit sexual activity, sexualized minors, dangerous violence, or clear policy-violating content.",
        "Use needs_review only when the sampled frames or transcript show an ambiguous safety issue beyond ordinary swimwear or non-sexual skin exposure.",
        `File name: ${fileName || "Video"}`,
        `Audio transcript excerpt: ${transcript ? transcript.slice(0, 1200) : "(none)"}`,
      ].join("\n"),
    },
    ...frames.map((frame) => ({
      type: "input_image",
      image_url: frame,
      detail: "low",
    })),
  ];
  const response = await fetch(`${OPENAI_API_BASE_URL}/responses`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_VISION_MODEL || process.env.OPENAI_MODEL || "gpt-4.1-mini",
      input: [
        {
          role: "user",
          content,
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "taly_battle_video_content_scan",
          schema,
          strict: true,
        },
      },
    }),
  });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload?.error?.message || "Vision scan failed.");
  }

  const parsed = parseJsonFromText(getOpenAiTextOutput(payload)) || {};
  const activity = getActivityProfile(parsed.primaryActivity || parsed.activityHint || "") || inferActivityFromText(
    fileName,
    transcript,
    Array.isArray(parsed.labels) ? parsed.labels.join(" ") : "",
  );

  return {
    source: "ai",
    ...parsed,
    primaryActivity: activity?.id || parsed.primaryActivity || "other",
    activityHint: activity?.label || parsed.activityHint || "",
    categoryHint: activity?.category || parsed.categoryHint || "",
    confidence: Number.isFinite(Number(parsed.confidence)) ? Number(parsed.confidence) : activity ? 0.7 : 0.4,
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  let workdir = "";

  try {
    const body = await readRequestBody(req);
    if (!body.length) {
      sendJson(res, 400, { error: "Missing video file." });
      return;
    }

    const fileName = readHeader(req, "x-taly-file-name") || "video.mp4";
    const extension = extname(fileName) || ".mp4";
    workdir = await mkdtemp(join(tmpdir(), "taly-battle-scan-"));
    const inputPath = join(workdir, `source${extension}`);

    await writeFile(inputPath, body);

    const [frames, audioBuffer] = await Promise.all([
      extractFrameDataUrls(inputPath, workdir),
      extractAudio(inputPath, workdir),
    ]);
    const audio = await transcribeAudio(audioBuffer);
    const vision = await analyzeFramesWithVision({
      frames,
      transcript: audio.transcript,
      fileName,
    });
    const profanityHits = audio.profanityHits;
    const normalizedModeration = normalizeVisionModeration(vision);
    const moderationStatus =
      profanityHits.length > 0
        ? "blocked"
        : audio.status === "unavailable" || vision.source === "unconfigured"
          ? "needs_review"
        : normalizedModeration.status;
    const activity = getActivityProfile(vision.primaryActivity || vision.activityHint || "") || inferActivityFromText(
      fileName,
      audio.transcript,
      Array.isArray(vision.labels) ? vision.labels.join(" ") : "",
    );
    const labels = [
      ...(Array.isArray(vision.labels) ? vision.labels : []),
      ...(Array.isArray(vision.vision?.labels) ? vision.vision.labels : []),
      activity?.label || "",
    ]
      .map((label) => String(label || "").trim())
      .filter(Boolean)
      .filter((label, index, array) => array.indexOf(label) === index)
      .slice(0, 8);

    sendJson(res, 200, {
      status: "scanned",
      source: vision.source || "ai",
      primaryActivity: activity?.id || vision.primaryActivity || "other",
      activityHint: activity?.label || vision.activityHint || "",
      categoryHint: activity?.category || vision.categoryHint || "Variety Acts",
      confidence: Number.isFinite(Number(vision.confidence)) ? Number(vision.confidence) : 0,
      labels,
      vision: {
        labels,
        activities: [
          activity?.label || vision.activityHint || "",
          ...(Array.isArray(vision.vision?.activities) ? vision.vision.activities : []),
        ].filter(Boolean).slice(0, 5),
        sampledFrames: frames.length,
      },
      audio: {
        status: audio.status,
        profanityHits,
        transcriptExcerpt: audio.transcriptExcerpt,
      },
      moderation: {
        status: moderationStatus,
        reasons: [
          ...(profanityHits.length > 0 ? ["Profanity detected in audio transcript."] : []),
          ...(audio.status === "unavailable" ? ["Audio profanity scan is unavailable."] : []),
          ...normalizedModeration.reasons,
        ].filter(Boolean).slice(0, 5),
      },
      detail: vision.detail || "Video frames and audio transcript checked.",
    });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Video content scan failed.";
    const statusCode = /too large/i.test(message) ? 413 : 500;
    sendJson(res, statusCode, { error: message });
  } finally {
    if (workdir) {
      rm(workdir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
