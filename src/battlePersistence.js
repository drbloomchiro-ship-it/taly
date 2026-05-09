const BATTLE_VIDEO_OWNER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function decodePathCandidate(value = "") {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function extractBattleVideoOwnerIdFromUrl(value = "") {
  const rawValue = String(value || "").trim();

  if (!rawValue) {
    return "";
  }

  const candidates = [rawValue];

  try {
    const parsedUrl = new URL(rawValue, "https://taly.local");
    candidates.push(parsedUrl.pathname);
  } catch {
    // Keep parsing the raw path below.
  }

  for (const candidate of candidates) {
    const normalizedPath = decodePathCandidate(String(candidate || "").split("?")[0]).replace(/^\/+/, "");
    const bucketMatch = normalizedPath.match(
      /(?:^|\/)battle-videos\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:\/|$)/i,
    );

    if (bucketMatch?.[1]) {
      return bucketMatch[1];
    }

    const firstPathSegment = normalizedPath.split("/")[0] || "";

    if (BATTLE_VIDEO_OWNER_ID_PATTERN.test(firstPathSegment)) {
      return firstPathSegment;
    }
  }

  return "";
}

function sanitizeContenderMetadata(contender = {}) {
  const video = String(contender?.video || "").trim();

  return {
    label: String(contender?.label || "").trim() || "A",
    creator: String(contender?.creator || "").trim(),
    creatorHandle: String(contender?.creatorHandle || "").trim(),
    creatorUserId: String(contender?.creatorUserId || "").trim() || extractBattleVideoOwnerIdFromUrl(video),
    clipTitle: String(contender?.clipTitle || "").trim(),
    avatar: String(contender?.avatar || "").trim(),
    video,
    videoPlayback: sanitizeVideoPlaybackMetadata(contender?.videoPlayback),
    note: String(contender?.note || "").trim(),
    treatment: contender?.treatment || null,
    contentScan: sanitizeVideoScanMetadata(contender?.contentScan),
    likes: Number.isFinite(Number(contender?.likes)) ? Number(contender.likes) : 0,
    comments: Number.isFinite(Number(contender?.comments)) ? Number(contender.comments) : 0,
  };
}

function sanitizeVideoPlaybackMetadata(playback = null) {
  if (!playback || typeof playback !== "object") {
    return null;
  }

  return {
    provider: String(playback.provider || "").trim(),
    status: String(playback.status || "").trim(),
    assetId: String(playback.assetId || playback.asset_id || "").trim(),
    uploadId: String(playback.uploadId || playback.upload_id || "").trim(),
    playbackId: String(playback.playbackId || playback.playback_id || "").trim(),
    hlsUrl: String(playback.hlsUrl || playback.hls_url || "").trim(),
    mp4Url: String(playback.mp4Url || playback.mp4_url || "").trim(),
    posterUrl: String(playback.posterUrl || playback.poster_url || "").trim(),
    thumbnailUrl: String(playback.thumbnailUrl || playback.thumbnail_url || playback.posterUrl || playback.poster_url || "").trim(),
    staticRenditionsReady: Boolean(playback.staticRenditionsReady || playback.static_renditions_ready),
    staticRenditions: Array.isArray(playback.staticRenditions)
      ? playback.staticRenditions
          .map((rendition) => ({
            name: String(rendition?.name || "").trim(),
            resolution: String(rendition?.resolution || "").trim(),
            status: String(rendition?.status || "").trim(),
            url: String(rendition?.url || "").trim(),
          }))
          .filter((rendition) => rendition.name || rendition.url)
          .slice(0, 8)
      : [],
    originalUrl: String(playback.originalUrl || playback.original_url || "").trim(),
    updatedAt: String(playback.updatedAt || playback.updated_at || "").trim(),
  };
}

function sanitizeVideoScanMetadata(scan = null) {
  if (!scan || typeof scan !== "object") {
    return null;
  }

  return {
    status: String(scan.status || "").trim(),
    source: String(scan.source || "").trim(),
    categoryHint: String(scan.categoryHint || "").trim(),
    activityHint: String(scan.activityHint || "").trim(),
    styleLane: String(scan.styleLane || "").trim(),
    confidence: Number.isFinite(Number(scan.confidence)) ? Number(scan.confidence) : 0,
    labels: Array.isArray(scan.labels) ? scan.labels.map((label) => String(label || "").trim()).filter(Boolean).slice(0, 8) : [],
    signals: Array.isArray(scan.signals) ? scan.signals.map((signal) => String(signal || "").trim()).filter(Boolean).slice(0, 8) : [],
    moderationStatus: String(scan.moderationStatus || "").trim(),
    moderationReasons: Array.isArray(scan.moderationReasons)
      ? scan.moderationReasons.map((reason) => String(reason || "").trim()).filter(Boolean).slice(0, 5)
      : [],
    profanityHits: Array.isArray(scan.profanityHits)
      ? scan.profanityHits.map((hit) => String(hit || "").trim()).filter(Boolean).slice(0, 5)
      : [],
    transcriptStatus: String(scan.transcriptStatus || "").trim(),
    transcriptExcerpt: String(scan.transcriptExcerpt || "").trim().slice(0, 180),
    metrics: scan.metrics && typeof scan.metrics === "object"
      ? {
          duration: Number(scan.metrics.duration || 0),
          width: Number(scan.metrics.width || 0),
          height: Number(scan.metrics.height || 0),
          sampledFrames: Number(scan.metrics.sampledFrames || 0),
          motionEnergy: Number(scan.metrics.motionEnergy || 0),
        }
      : null,
  };
}

export function buildSupabaseBattleMetadataPayload(battle, overrides = {}) {
  const nextBattle = {
    ...(battle && typeof battle === "object" ? battle : {}),
    ...(overrides && typeof overrides === "object" ? overrides : {}),
  };

  return {
    localBattleId: String(nextBattle.id || "").trim(),
    battleRound: String(nextBattle.battle || "").trim(),
    source: String(nextBattle.source || "").trim(),
    visibility: String(nextBattle.visibility || "public").trim(),
    scheduledFor: String(nextBattle.scheduledFor || "").trim(),
    coverFrameId: String(nextBattle.coverFrameId || "").trim(),
    matchedCategory: String(nextBattle.matchedCategory || "").trim(),
    matchedBattleId: String(nextBattle.matchedBattleId || "").trim(),
    matchedBattleSummary: String(nextBattle.matchedBattleSummary || "").trim(),
    matchReason: String(nextBattle.matchReason || "").trim(),
    matchReasonSignals: Array.isArray(nextBattle.matchReasonSignals)
      ? nextBattle.matchReasonSignals.map((signal) => String(signal || "").trim()).filter(Boolean).slice(0, 5)
      : [],
    videoScan: sanitizeVideoScanMetadata(nextBattle.videoScan || nextBattle.contenderA?.contentScan),
    matchingState: String(nextBattle.matchingState || "").trim(),
    queuedForMatch: Boolean(nextBattle.queuedForMatch),
    ownerHandle: String(nextBattle.ownerHandle || "").trim(),
    ownerDisplayName: String(nextBattle.ownerDisplayName || "").trim(),
    creatorUploadSequence: Number(nextBattle.creatorUploadSequence || 0),
    battleControlId: String(nextBattle.battleControlId || "").trim(),
    planTierAtPublish: String(nextBattle.planTierAtPublish || "").trim(),
    clipLengthSeconds: Number(nextBattle.clipLengthSeconds || 0),
    hashtags: Array.isArray(nextBattle.hashtags) ? nextBattle.hashtags.filter(Boolean) : [],
    starterComment:
      nextBattle.starterComment && typeof nextBattle.starterComment === "object"
        ? nextBattle.starterComment
        : null,
    votesA: Number(nextBattle.votesA || 0),
    votesB: Number(nextBattle.votesB || 0),
    likesA: Number.isFinite(Number(nextBattle.likesA))
      ? Number(nextBattle.likesA)
      : Number(nextBattle.contenderA?.likes || 0),
    likesB: Number.isFinite(Number(nextBattle.likesB))
      ? Number(nextBattle.likesB)
      : Number(nextBattle.contenderB?.likes || 0),
    commentsA: Number.isFinite(Number(nextBattle.commentsA))
      ? Number(nextBattle.commentsA)
      : Number(nextBattle.contenderA?.comments || 0),
    commentsB: Number.isFinite(Number(nextBattle.commentsB))
      ? Number(nextBattle.commentsB)
      : Number(nextBattle.contenderB?.comments || 0),
    gifts: Number(nextBattle.gifts || 0),
    contenderA: sanitizeContenderMetadata(nextBattle.contenderA),
    contenderB: sanitizeContenderMetadata(nextBattle.contenderB),
  };
}
