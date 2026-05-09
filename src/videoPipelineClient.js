function normalizeUrl(value = "") {
  return String(value || "").trim();
}

function normalizeMuxPlayback(payload = null) {
  const playback = payload?.videoPlayback || payload?.playback || null;

  if (!playback || typeof playback !== "object") {
    return null;
  }

  return {
    provider: String(playback.provider || "mux").trim() || "mux",
    status: String(playback.status || "").trim(),
    assetId: String(playback.assetId || "").trim(),
    uploadId: String(playback.uploadId || "").trim(),
    playbackId: String(playback.playbackId || "").trim(),
    hlsUrl: normalizeUrl(playback.hlsUrl),
    mp4Url: normalizeUrl(playback.mp4Url),
    posterUrl: normalizeUrl(playback.posterUrl),
    thumbnailUrl: normalizeUrl(playback.thumbnailUrl || playback.posterUrl),
    staticRenditionsReady: Boolean(playback.staticRenditionsReady),
    staticRenditions: Array.isArray(playback.staticRenditions) ? playback.staticRenditions : [],
    originalUrl: normalizeUrl(playback.originalUrl),
    updatedAt: String(playback.updatedAt || "").trim(),
  };
}

export async function requestMuxVideoIngest({
  inputUrl = "",
  battleId = "",
  side = "A",
  title = "",
  fileName = "",
  ownerUserId = "",
  accessToken = "",
  signal = null,
} = {}) {
  const sourceUrl = normalizeUrl(inputUrl);
  const token = String(accessToken || "").trim();

  if (!sourceUrl || !token) {
    return null;
  }

  const response = await fetch("/api/video/mux-ingest", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      inputUrl: sourceUrl,
      battleId,
      side,
      title,
      fileName,
      ownerUserId,
    }),
    signal,
  });

  const payload = await response.json().catch(() => ({}));

  if (response.status === 501 || payload?.configured === false) {
    return null;
  }

  if (!response.ok) {
    throw new Error(String(payload?.error || "Mux video ingest failed."));
  }

  return normalizeMuxPlayback(payload);
}
