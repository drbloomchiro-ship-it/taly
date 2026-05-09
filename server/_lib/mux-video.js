import { createHmac, timingSafeEqual } from "node:crypto";
import { getSupabaseAdminClient } from "./supabase-admin.js";

const MUX_API_BASE_URL = "https://api.mux.com/video/v1";
const MUX_STREAM_BASE_URL = "https://stream.mux.com";
const MUX_IMAGE_BASE_URL = "https://image.mux.com";
const MUX_STATIC_RENDITION_RESOLUTIONS = ["720p", "480p", "audio-only"];
const VIDEO_PLAYBACK_SIDES = ["A", "B"];
const DEFAULT_MUX_REQUEST_TIMEOUT_MS = 8000;

function normalizeString(value = "") {
  return String(value || "").trim();
}

function isTruthyEnvFlag(value) {
  return ["1", "true", "yes", "on"].includes(normalizeString(value).toLowerCase());
}

function parsePositiveInteger(value, fallback, { min = 1000, max = 25000 } = {}) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(parsed, min), max);
}

function getMuxRequestTimeoutMs() {
  return parsePositiveInteger(process.env.MUX_REQUEST_TIMEOUT_MS, DEFAULT_MUX_REQUEST_TIMEOUT_MS);
}

function getMuxTokenId() {
  return normalizeString(process.env.MUX_TOKEN_ID || process.env.MUX_ACCESS_TOKEN_ID);
}

function getMuxTokenSecret() {
  return normalizeString(process.env.MUX_TOKEN_SECRET || process.env.MUX_ACCESS_TOKEN_SECRET);
}

export function isMuxVideoConfigured() {
  return Boolean(getMuxTokenId() && getMuxTokenSecret());
}

function getMuxAuthorizationHeader() {
  const tokenId = getMuxTokenId();
  const tokenSecret = getMuxTokenSecret();

  if (!tokenId || !tokenSecret) {
    throw new Error("Mux video is not configured on this deployment.");
  }

  return `Basic ${Buffer.from(`${tokenId}:${tokenSecret}`).toString("base64")}`;
}

async function muxApiFetch(path, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error(`Mux request timed out after ${getMuxRequestTimeoutMs()}ms.`));
  }, getMuxRequestTimeoutMs());

  let response;
  try {
    response = await fetch(`${MUX_API_BASE_URL}${path}`, {
      ...options,
      signal: options.signal || controller.signal,
      headers: {
        Authorization: getMuxAuthorizationHeader(),
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timeoutId);
  }

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      payload?.error?.message ||
      payload?.error?.messages?.[0] ||
      payload?.message ||
      `Mux request failed with status ${response.status}.`;
    const error = new Error(message);
    error.statusCode = response.status;
    error.payload = payload;
    throw error;
  }

  return payload?.data || payload;
}

export async function checkMuxVideoApiHealth() {
  const startedAt = Date.now();
  const assets = await muxApiFetch("/assets?limit=1", {
    method: "GET",
  });
  return {
    configured: true,
    durationMs: Date.now() - startedAt,
    assetSampleCount: Array.isArray(assets) ? assets.length : Array.isArray(assets?.data) ? assets.data.length : 0,
    videoQuality: getMuxVideoQuality(),
    maxResolutionTier: getMuxMaxResolutionTier(),
    hlsMaxResolution: getMuxHlsMaxResolution(),
    staticRenditions: MUX_STATIC_RENDITION_RESOLUTIONS,
  };
}

function getMuxVideoQuality() {
  const configuredQuality = normalizeString(process.env.MUX_VIDEO_QUALITY).toLowerCase();
  return ["basic", "plus", "premium"].includes(configuredQuality) ? configuredQuality : "basic";
}

function getMuxMaxResolutionTier() {
  const configuredTier = normalizeString(process.env.MUX_MAX_RESOLUTION_TIER).toLowerCase();
  return ["1080p", "1440p", "2160p"].includes(configuredTier) ? configuredTier : "1080p";
}

function getMuxHlsMaxResolution() {
  const configuredResolution = normalizeString(process.env.MUX_HLS_MAX_RESOLUTION).toLowerCase();
  return ["270p", "360p", "480p", "540p", "720p", "1080p", "1440p", "2160p"].includes(configuredResolution)
    ? configuredResolution
    : "720p";
}

function buildMuxPassthrough({ battleId = "", side = "A", source = "taly" } = {}) {
  return JSON.stringify({
    battleId: normalizeString(battleId).slice(0, 80),
    side: side === "B" ? "B" : "A",
    source: normalizeString(source).slice(0, 32) || "taly",
  }).slice(0, 255);
}

function buildMuxAssetSettings({
  title = "",
  creatorId = "",
  battleId = "",
  side = "A",
  source = "taly",
  inputUrl = "",
  directUpload = false,
} = {}) {
  const externalId = normalizeString(battleId)
    ? `battle:${normalizeString(battleId).slice(0, 96)}:${side === "B" ? "B" : "A"}`
    : "";
  const settings = {
    playback_policies: ["public"],
    video_quality: getMuxVideoQuality(),
    max_resolution_tier: getMuxMaxResolutionTier(),
    static_renditions: MUX_STATIC_RENDITION_RESOLUTIONS.map((resolution) => ({ resolution })),
    passthrough: buildMuxPassthrough({ battleId, side, source }),
    meta: {
      title: normalizeString(title || "TALY battle video").slice(0, 512),
      creator_id: normalizeString(creatorId).slice(0, 128),
      external_id: externalId.slice(0, 128),
    },
  };

  if (!directUpload) {
    settings.inputs = [{ url: normalizeString(inputUrl) }];
  }

  return settings;
}

function getPublicPlaybackId(asset = {}) {
  const playbackIds = Array.isArray(asset?.playback_ids) ? asset.playback_ids : [];
  return (
    playbackIds.find((entry) => normalizeString(entry?.policy).toLowerCase() === "public")?.id ||
    playbackIds[0]?.id ||
    ""
  );
}

function normalizeMuxStaticRenditions(asset = {}, playbackId = getPublicPlaybackId(asset)) {
  const rawRenditions = Array.isArray(asset?.static_renditions)
    ? asset.static_renditions
    : Array.isArray(asset?.static_renditions?.files)
      ? asset.static_renditions.files
      : [];

  return rawRenditions
    .map((rendition) => {
      const name = normalizeString(rendition?.name);
      return {
        name,
        resolution: normalizeString(rendition?.resolution),
        status: normalizeString(rendition?.status),
        url: playbackId && name ? `${MUX_STREAM_BASE_URL}/${playbackId}/${name}` : "",
      };
    })
    .filter((rendition) => rendition.name || rendition.url);
}

function pickMuxMp4Url(staticRenditions = []) {
  const readyMp4s = staticRenditions.filter(
    (rendition) => rendition.name.endsWith(".mp4") && normalizeString(rendition.status).toLowerCase() === "ready",
  );

  return (
    readyMp4s.find((rendition) => rendition.resolution === "720p")?.url ||
    readyMp4s.find((rendition) => rendition.resolution === "480p")?.url ||
    readyMp4s.find((rendition) => rendition.name === "highest.mp4")?.url ||
    readyMp4s[0]?.url ||
    ""
  );
}

export function normalizeMuxAssetPlayback(asset = {}, originalUrl = "") {
  const playbackId = getPublicPlaybackId(asset);
  const staticRenditions = normalizeMuxStaticRenditions(asset, playbackId);
  const hlsMaxResolution = getMuxHlsMaxResolution();
  const hlsUrl = playbackId
    ? `${MUX_STREAM_BASE_URL}/${playbackId}.m3u8${hlsMaxResolution ? `?max_resolution=${hlsMaxResolution}` : ""}`
    : "";
  const posterUrl = playbackId
    ? `${MUX_IMAGE_BASE_URL}/${playbackId}/thumbnail.webp?width=720&height=1280&fit_mode=smartcrop`
    : "";

  return {
    provider: "mux",
    status: normalizeString(asset?.status || "preparing"),
    assetId: normalizeString(asset?.id),
    uploadId: normalizeString(asset?.upload_id || asset?.uploadId),
    playbackId: normalizeString(playbackId),
    hlsUrl,
    mp4Url: pickMuxMp4Url(staticRenditions),
    posterUrl,
    thumbnailUrl: posterUrl,
    staticRenditionsReady: staticRenditions.some(
      (rendition) => rendition.name.endsWith(".mp4") && normalizeString(rendition.status).toLowerCase() === "ready",
    ),
    staticRenditions,
    originalUrl: normalizeString(originalUrl),
    updatedAt: new Date().toISOString(),
  };
}

export async function createMuxAssetFromUrl({
  inputUrl = "",
  battleId = "",
  side = "A",
  title = "",
  creatorId = "",
  source = "taly-import",
} = {}) {
  const normalizedInputUrl = normalizeString(inputUrl);

  if (!normalizedInputUrl) {
    throw new Error("A public video URL is required for Mux ingest.");
  }

  const asset = await muxApiFetch("/assets", {
    method: "POST",
    body: JSON.stringify(
      buildMuxAssetSettings({
        inputUrl: normalizedInputUrl,
        battleId,
        side,
        title,
        creatorId,
        source,
      }),
    ),
  });

  return {
    asset,
    videoPlayback: normalizeMuxAssetPlayback(asset, normalizedInputUrl),
  };
}

export async function createMuxDirectUpload({
  origin = "*",
  battleId = "",
  side = "A",
  title = "",
  creatorId = "",
} = {}) {
  const upload = await muxApiFetch("/uploads", {
    method: "POST",
    body: JSON.stringify({
      cors_origin: normalizeString(origin) || "*",
      timeout: 3600,
      new_asset_settings: buildMuxAssetSettings({
        battleId,
        side,
        title,
        creatorId,
        source: "taly-direct-upload",
        directUpload: true,
      }),
    }),
  });

  return {
    upload,
    uploadId: normalizeString(upload?.id),
    uploadUrl: normalizeString(upload?.url),
  };
}

function parseMuxSignatureHeader(header = "") {
  return Object.fromEntries(
    normalizeString(header)
      .split(",")
      .map((part) => part.trim().split("="))
      .filter(([key, value]) => key && value),
  );
}

export function verifyMuxWebhookSignature(rawBody = "", signatureHeader = "", secret = process.env.MUX_WEBHOOK_SECRET || "") {
  const normalizedSecret = normalizeString(secret);

  if (!normalizedSecret) {
    return process.env.NODE_ENV !== "production" && !process.env.VERCEL_ENV;
  }

  const parts = parseMuxSignatureHeader(signatureHeader);
  const timestamp = normalizeString(parts.t);
  const signature = normalizeString(parts.v1);

  if (!timestamp || !signature) {
    return false;
  }

  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > 300) {
    return false;
  }

  const expectedSignature = createHmac("sha256", normalizedSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  const expectedBuffer = Buffer.from(expectedSignature, "hex");
  const signatureBuffer = Buffer.from(signature, "hex");

  return expectedBuffer.length === signatureBuffer.length && timingSafeEqual(expectedBuffer, signatureBuffer);
}

function parseMuxBattleReference(asset = {}) {
  const passthrough = normalizeString(asset?.passthrough);
  const metaExternalId = normalizeString(asset?.meta?.external_id);

  try {
    const parsed = JSON.parse(passthrough);
    if (parsed && typeof parsed === "object") {
      return {
        battleId: normalizeString(parsed.battleId),
        side: parsed.side === "B" ? "B" : "A",
      };
    }
  } catch {}

  const externalMatch = metaExternalId.match(/^battle:(.+):(A|B)$/i);
  if (externalMatch) {
    return {
      battleId: normalizeString(externalMatch[1]),
      side: externalMatch[2].toUpperCase() === "B" ? "B" : "A",
    };
  }

  return { battleId: "", side: "" };
}

export async function getMuxAsset(assetId = "") {
  const normalizedAssetId = normalizeString(assetId);
  if (!normalizedAssetId) {
    throw new Error("Mux asset id is required.");
  }

  return muxApiFetch(`/assets/${encodeURIComponent(normalizedAssetId)}`);
}

async function findBattleRowsForMuxAsset(supabase, assetId = "", battleId = "") {
  const rowsById = new Map();

  for (const side of VIDEO_PLAYBACK_SIDES) {
    const contenderKey = side === "B" ? "contenderB" : "contenderA";
    const { data } = await supabase
      .from("battles")
      .select("id, battle_metadata")
      .eq(`battle_metadata->${contenderKey}->videoPlayback->>assetId`, assetId)
      .limit(20);

    if (Array.isArray(data)) {
      data.forEach((row) => rowsById.set(row.id, row));
    }
  }

  if (battleId) {
    const { data } = await supabase
      .from("battles")
      .select("id, battle_metadata")
      .eq("id", battleId)
      .limit(1);

    if (Array.isArray(data)) {
      data.forEach((row) => rowsById.set(row.id, row));
    }
  }

  return [...rowsById.values()];
}

function updateBattleMetadataWithMuxPlayback(metadata = {}, playback = {}, preferredSide = "") {
  const nextMetadata = metadata && typeof metadata === "object" ? { ...metadata } : {};
  let updated = false;

  for (const side of VIDEO_PLAYBACK_SIDES) {
    if (preferredSide && preferredSide !== side) {
      continue;
    }

    const contenderKey = side === "B" ? "contenderB" : "contenderA";
    const contender = nextMetadata[contenderKey] && typeof nextMetadata[contenderKey] === "object"
      ? nextMetadata[contenderKey]
      : null;

    if (!contender) {
      continue;
    }

    const existingPlayback = contender.videoPlayback && typeof contender.videoPlayback === "object"
      ? contender.videoPlayback
      : {};
    const matchesAsset = !playback.assetId || existingPlayback.assetId === playback.assetId || preferredSide === side;

    if (!matchesAsset) {
      continue;
    }

    nextMetadata[contenderKey] = {
      ...contender,
      videoPlayback: {
        ...existingPlayback,
        ...playback,
        originalUrl: playback.originalUrl || existingPlayback.originalUrl || contender.video || "",
      },
    };
    updated = true;
  }

  return updated ? nextMetadata : metadata;
}

export async function applyMuxAssetToBattleRows(asset = {}, originalUrl = "") {
  const supabase = getSupabaseAdminClient();
  const playback = normalizeMuxAssetPlayback(asset, originalUrl);
  const reference = parseMuxBattleReference(asset);
  const rows = await findBattleRowsForMuxAsset(supabase, playback.assetId, reference.battleId);
  let updatedCount = 0;

  for (const row of rows) {
    const metadata = row?.battle_metadata && typeof row.battle_metadata === "object" ? row.battle_metadata : {};
    const nextMetadata = updateBattleMetadataWithMuxPlayback(metadata, playback, reference.side);

    if (nextMetadata === metadata) {
      continue;
    }

    const { error } = await supabase
      .from("battles")
      .update({ battle_metadata: nextMetadata })
      .eq("id", row.id);

    if (!error) {
      updatedCount += 1;
    }
  }

  return {
    updatedCount,
    videoPlayback: playback,
  };
}

export async function processMuxWebhookEvent(event = {}) {
  const type = normalizeString(event?.type);
  const data = event?.data && typeof event.data === "object" ? event.data : {};
  const rawAssetId = normalizeString(data?.asset_id || data?.assetId || data?.id || event?.object?.id);

  if (!rawAssetId) {
    return { handled: false, updatedCount: 0 };
  }

  if (
    ![
      "video.asset.ready",
      "video.asset.errored",
      "video.asset.updated",
      "video.asset.static_rendition.ready",
      "video.asset.static_rendition.errored",
      "video.upload.asset_created",
    ].includes(type)
  ) {
    return { handled: false, updatedCount: 0 };
  }

  const asset = await getMuxAsset(rawAssetId);
  const result = await applyMuxAssetToBattleRows(asset);

  return {
    handled: true,
    type,
    ...result,
  };
}

function isBackfillAuthorized(req) {
  const bearer = normalizeString(req?.headers?.authorization || "").replace(/^Bearer\s+/i, "");
  const backfillSecret = normalizeString(process.env.MUX_BACKFILL_SECRET || process.env.CRON_SECRET);
  return Boolean(backfillSecret && bearer && bearer === backfillSecret);
}

export async function backfillMuxAssets({ req, limit = 10 } = {}) {
  if (!isBackfillAuthorized(req)) {
    const error = new Error("Unauthorized.");
    error.statusCode = 401;
    throw error;
  }

  const supabase = getSupabaseAdminClient();
  const normalizedLimit = Math.max(1, Math.min(25, Number(limit) || 10));
  const { data: rows, error } = await supabase
    .from("battles")
    .select("id, title, creator_id, battle_metadata, created_at")
    .in("status", ["active", "live", "queued", "ended", "matched"])
    .order("created_at", { ascending: false })
    .limit(normalizedLimit * 4);

  if (error) {
    throw error;
  }

  const processed = [];

  for (const row of Array.isArray(rows) ? rows : []) {
    if (processed.length >= normalizedLimit) {
      break;
    }

    const metadata = row?.battle_metadata && typeof row.battle_metadata === "object" ? row.battle_metadata : {};

    for (const side of VIDEO_PLAYBACK_SIDES) {
      if (processed.length >= normalizedLimit) {
        break;
      }

      const contenderKey = side === "B" ? "contenderB" : "contenderA";
      const contender = metadata[contenderKey] && typeof metadata[contenderKey] === "object" ? metadata[contenderKey] : null;
      const inputUrl = normalizeString(contender?.video);
      const alreadyMuxed = normalizeString(contender?.videoPlayback?.provider).toLowerCase() === "mux";

      if (!contender || !inputUrl || alreadyMuxed || inputUrl.startsWith("blob:") || inputUrl.includes("stream.mux.com")) {
        continue;
      }

      const { videoPlayback } = await createMuxAssetFromUrl({
        inputUrl,
        battleId: row.id,
        side,
        title: row.title,
        creatorId: row.creator_id,
        source: "taly-backfill",
      });
      const nextMetadata = updateBattleMetadataWithMuxPlayback(metadata, videoPlayback, side);

      await supabase.from("battles").update({ battle_metadata: nextMetadata }).eq("id", row.id);
      processed.push({
        battleId: row.id,
        side,
        assetId: videoPlayback.assetId,
        status: videoPlayback.status,
      });
    }
  }

  return {
    processed,
    count: processed.length,
  };
}
