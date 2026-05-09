const HLS_MIME_TYPES = [
  "application/vnd.apple.mpegurl",
  "application/x-mpegURL",
  "audio/mpegurl",
  "audio/x-mpegurl",
];

let nativeHlsSupportCache = null;
let hlsModulePromise = null;
let muxEmbedModulePromise = null;

function normalizeUrl(value = "") {
  return String(value || "").trim();
}

function getMuxDataEnvironmentKey() {
  try {
    return String(import.meta.env.VITE_MUX_DATA_ENV_KEY || "").trim();
  } catch {
    return "";
  }
}

export function isHlsPlaybackUrl(value = "") {
  const normalized = normalizeUrl(value).split("?")[0].toLowerCase();
  return normalized.endsWith(".m3u8");
}

export function canVideoPlayHlsNatively(video = null) {
  if (nativeHlsSupportCache !== null) {
    return nativeHlsSupportCache;
  }

  const hasVideoElementClass = typeof HTMLVideoElement !== "undefined";
  const probe =
    hasVideoElementClass && video instanceof HTMLVideoElement
      ? video
      : typeof document !== "undefined"
        ? document.createElement("video")
        : null;

  if (!probe || typeof probe.canPlayType !== "function") {
    nativeHlsSupportCache = false;
    return nativeHlsSupportCache;
  }

  nativeHlsSupportCache = HLS_MIME_TYPES.some((type) => Boolean(probe.canPlayType(type)));
  return nativeHlsSupportCache;
}

export function shouldUseNativeVideoSrc(value = "") {
  const source = normalizeUrl(value);
  return Boolean(source && (!isHlsPlaybackUrl(source) || canVideoPlayHlsNatively()));
}

export function getNativeVideoElementSrc(value = "") {
  return shouldUseNativeVideoSrc(value) ? normalizeUrl(value) : undefined;
}

export function getPreferredBattleVideoPlaybackSource(contender = {}) {
  const playback = contender?.videoPlayback && typeof contender.videoPlayback === "object" ? contender.videoPlayback : {};
  const provider = String(playback.provider || "").trim().toLowerCase();
  const status = String(playback.status || "").trim().toLowerCase();
  const hlsUrl = normalizeUrl(playback.hlsUrl || playback.hls_url);
  const mp4Url = normalizeUrl(playback.mp4Url || playback.mp4_url || playback.staticRenditionUrl);
  const fallbackUrl = normalizeUrl(contender?.video);

  if (provider === "mux" && status === "ready" && hlsUrl) {
    return hlsUrl;
  }

  if (provider === "mux" && mp4Url) {
    return mp4Url;
  }

  return fallbackUrl;
}

export function getBattleVideoPosterUrl(contender = {}) {
  const playback = contender?.videoPlayback && typeof contender.videoPlayback === "object" ? contender.videoPlayback : {};
  return normalizeUrl(playback.posterUrl || playback.poster_url || playback.thumbnailUrl || playback.thumbnail_url);
}

function destroyManagedHls(video) {
  const currentHls = video?.__talyHls;

  if (currentHls && typeof currentHls.destroy === "function") {
    try {
      currentHls.destroy();
    } catch {}
  }

  if (video) {
    video.__talyHls = null;
    video.dataset.talyHlsSource = "";
  }
}

function destroyMuxDataMonitor(video) {
  const wasMonitorActive = Boolean(video?.__talyMuxMonitorActive);
  const mux = video?.__talyMuxModule;

  if (video?.__talyMuxMonitorIdleId && typeof window !== "undefined" && typeof window.cancelIdleCallback === "function") {
    try {
      window.cancelIdleCallback(video.__talyMuxMonitorIdleId);
    } catch {}
  }

  if (video?.__talyMuxMonitorTimeoutId && typeof window !== "undefined") {
    try {
      window.clearTimeout(video.__talyMuxMonitorTimeoutId);
    } catch {}
  }

  if (video) {
    video.__talyMuxMonitorIdleId = 0;
    video.__talyMuxMonitorTimeoutId = 0;
    video.__talyMuxMonitorActive = false;
    video.__talyMuxModule = null;
    if (video.dataset) {
      video.dataset.talyMuxDataSource = "";
    }
  }

  if (!wasMonitorActive) {
    return;
  }

  try {
    mux?.destroyMonitor?.(video);
  } catch {}
}

export function detachTalyVideoSource(video) {
  if (typeof HTMLVideoElement === "undefined" || !(video instanceof HTMLVideoElement)) {
    return;
  }

  destroyMuxDataMonitor(video);
  destroyManagedHls(video);

  try {
    video.removeAttribute("src");
    video.load();
  } catch {}
}

async function loadHlsModule() {
  if (!hlsModulePromise) {
    hlsModulePromise = import("hls.js");
  }

  return hlsModulePromise;
}

export async function primeTalyHlsPlaybackEngine() {
  if (typeof document === "undefined" || canVideoPlayHlsNatively()) {
    return false;
  }

  try {
    const module = await loadHlsModule();
    const Hls = module.default || module.Hls || module;
    return Boolean(Hls?.isSupported?.());
  } catch {
    return false;
  }
}

async function loadMuxEmbedModule() {
  if (!muxEmbedModulePromise) {
    muxEmbedModulePromise = import("mux-embed");
  }

  return muxEmbedModulePromise;
}

function buildMuxDataMetadata(video, source) {
  const battleId = String(video.dataset.talyBattleId || "").trim();
  const side = String(video.dataset.talyVideoSide || "").trim();
  const playbackProvider = String(video.dataset.talyVideoProvider || "").trim();
  const videoTitle = String(video.dataset.talyVideoTitle || "").trim();
  const playerName = String(video.dataset.talyMuxPlayerName || "").trim() || "TALY Feed Player";
  const videoId = [battleId, side].filter(Boolean).join(":") || source;

  return {
    env_key: getMuxDataEnvironmentKey(),
    player_name: playerName,
    player_version: "taly-web",
    video_id: videoId,
    video_title: videoTitle || battleId || "TALY battle video",
    video_stream_type: "on-demand",
    video_cdn: playbackProvider === "mux" || source.includes("stream.mux.com") ? "mux" : "supabase",
    video_source_url: source,
    custom_1: battleId,
    custom_2: side,
    custom_3: playbackProvider || "direct",
  };
}

function startMuxDataMonitor(video, source, options = {}) {
  if (options.monitor === false) {
    return;
  }

  const envKey = getMuxDataEnvironmentKey();

  if (!envKey || typeof HTMLVideoElement === "undefined" || !(video instanceof HTMLVideoElement)) {
    return;
  }

  const normalizedSource = normalizeUrl(source);
  if (!normalizedSource || video.dataset.talyMuxDataSource === normalizedSource) {
    return;
  }

  destroyMuxDataMonitor(video);
  video.dataset.talyMuxDataSource = normalizedSource;

  const startMonitor = () => loadMuxEmbedModule()
    .then((module) => {
      if (video.dataset.talyMuxDataSource !== normalizedSource) {
        return;
      }

      const mux = module.default || module;
      const metadata = buildMuxDataMetadata(video, normalizedSource);
      mux.monitor(video, {
        debug: false,
        disableCookies: true,
        respectDoNotTrack: true,
        hlsjs: options.hls || undefined,
        Hls: options.Hls || undefined,
        data: {
          ...metadata,
          player_init_time: mux?.utils?.now?.() || Date.now(),
        },
      });
      video.__talyMuxModule = mux;
      video.__talyMuxMonitorActive = true;
    })
    .catch(() => {
      if (video.dataset.talyMuxDataSource === normalizedSource) {
        video.dataset.talyMuxDataSource = "";
      }
    });

  if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
    video.__talyMuxMonitorIdleId = window.requestIdleCallback(startMonitor, { timeout: 2400 });
    return;
  }

  if (typeof window !== "undefined") {
    video.__talyMuxMonitorTimeoutId = window.setTimeout(startMonitor, 1400);
    return;
  }

  startMonitor();
}

export function attachTalyVideoSource(video, source, options = {}) {
  if (typeof HTMLVideoElement === "undefined" || !(video instanceof HTMLVideoElement)) {
    return false;
  }

  const normalizedSource = normalizeUrl(source);

  if (!normalizedSource) {
    detachTalyVideoSource(video);
    return false;
  }

  if (!isHlsPlaybackUrl(normalizedSource) || canVideoPlayHlsNatively(video)) {
    destroyManagedHls(video);

    const currentSource = normalizeUrl(video.currentSrc || video.getAttribute("src"));
    if (currentSource !== normalizedSource) {
      video.src = normalizedSource;
      video.setAttribute("src", normalizedSource);
      try {
        video.load();
      } catch {}
    } else if (video.networkState === HTMLMediaElement.NETWORK_EMPTY) {
      try {
        video.load();
      } catch {}
    }

    startMuxDataMonitor(video, normalizedSource, options);
    return true;
  }

  if (video.dataset.talyHlsSource === normalizedSource && video.__talyHls) {
    return true;
  }

  destroyManagedHls(video);
  video.dataset.talyHlsSource = normalizedSource;

  try {
    video.removeAttribute("src");
    video.load();
  } catch {}

  loadHlsModule()
    .then((module) => {
      const Hls = module.default || module.Hls || module;

      if (video.dataset.talyHlsSource !== normalizedSource || !Hls?.isSupported?.()) {
        if (video.dataset.talyHlsSource === normalizedSource) {
          video.src = normalizedSource;
          video.setAttribute("src", normalizedSource);
        }
        return;
      }

      const hls = new Hls({
        autoStartLoad: true,
        abrEwmaDefaultEstimate: 500_000,
        backBufferLength: 4,
        capLevelToPlayerSize: true,
        lowLatencyMode: true,
        maxBufferLength: 6,
        maxMaxBufferLength: 8,
        progressive: true,
        startFragPrefetch: true,
        startLevel: 0,
      });

      video.__talyHls = hls;
      startMuxDataMonitor(video, normalizedSource, { ...options, hls, Hls });
      hls.attachMedia(video);
      hls.loadSource(normalizedSource);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (video.dataset.talyHlsSource !== normalizedSource || options.shouldPlay === false) {
          return;
        }

        const playResult = video.play();
        if (playResult && typeof playResult.catch === "function") {
          playResult.catch(() => {});
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data = {}) => {
        if (!data?.fatal || video.dataset.talyHlsSource !== normalizedSource) {
          return;
        }

        try {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
            return;
          }

          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
        } catch {}

        destroyManagedHls(video);
        try {
          video.src = normalizedSource;
          video.setAttribute("src", normalizedSource);
          startMuxDataMonitor(video, normalizedSource, options);
        } catch {}
      });
    })
    .catch(() => {
      if (video.dataset.talyHlsSource !== normalizedSource) {
        return;
      }

      try {
        video.src = normalizedSource;
        video.setAttribute("src", normalizedSource);
        startMuxDataMonitor(video, normalizedSource, options);
      } catch {}
    });

  return true;
}
