const QUALITY_SESSION_KEY = "taly-quality-session-v1";
const QUALITY_EVENT_QUEUE_KEY = "taly-quality-event-queue-v1";
const VIEWER_BATTLE_SIGNAL_KEY = "taly-viewer-battle-signals-v1";
const MAX_QUEUED_EVENTS = 120;
const MAX_EVENT_BATCH = 28;
const MAX_VIEWER_SIGNAL_BATTLES = 160;
const TELEMETRY_ENDPOINT = "/api/telemetry/events";

let pendingFlushTimer = null;

function getSafeStorage(kind = "localStorage") {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window[kind] || null;
  } catch {
    return null;
  }
}

function createId(prefix = "taly") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function clampNumber(value, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return min;
  }

  return Math.min(Math.max(parsed, min), max);
}

function sanitizeString(value = "", maxLength = 320) {
  return String(value ?? "")
    .replace(/\0/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/(bearer\s+)[a-z0-9._-]+/gi, "$1[redacted-token]")
    .trim()
    .slice(0, maxLength);
}

function sanitizeMetadata(value, depth = 0) {
  if (depth > 3) {
    return "[truncated]";
  }

  if (value == null) {
    return value;
  }

  if (typeof value === "string") {
    return sanitizeString(value, 500);
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, 24).map((entry) => sanitizeMetadata(entry, depth + 1));
  }

  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !/password|secret|token|authorization|cookie|email/i.test(key))
        .slice(0, 28)
        .map(([key, entry]) => [sanitizeString(key, 80), sanitizeMetadata(entry, depth + 1)]),
    );
  }

  return sanitizeString(value, 240);
}

function readJsonStorage(key, fallback, kind = "localStorage") {
  const storage = getSafeStorage(kind);

  if (!storage) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(storage.getItem(key) || "");
    return parsed == null ? fallback : parsed;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key, value, kind = "localStorage") {
  const storage = getSafeStorage(kind);

  if (!storage) {
    return;
  }

  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore browser storage pressure. Telemetry must never break viewing.
  }
}

function readEventQueue() {
  const saved = readJsonStorage(QUALITY_EVENT_QUEUE_KEY, []);
  return Array.isArray(saved) ? saved : [];
}

function writeEventQueue(events) {
  writeJsonStorage(QUALITY_EVENT_QUEUE_KEY, events.slice(-MAX_QUEUED_EVENTS));
}

function removeEventsFromQueue(eventIds) {
  const idSet = new Set(eventIds);
  writeEventQueue(readEventQueue().filter((event) => !idSet.has(event?.id)));
}

function scheduleQualityFlush({ delay = 1200 } = {}) {
  if (typeof window === "undefined" || pendingFlushTimer) {
    return;
  }

  pendingFlushTimer = window.setTimeout(() => {
    pendingFlushTimer = null;
    void flushTalyQualityEvents();
  }, delay);
}

function getCurrentRoute() {
  if (typeof window === "undefined") {
    return "";
  }

  try {
    return `${window.location.pathname || "/"}${window.location.search || ""}`.slice(0, 260);
  } catch {
    return "";
  }
}

export function getTalyQualitySession() {
  const storage = getSafeStorage("sessionStorage") || getSafeStorage("localStorage");
  const now = new Date().toISOString();

  if (!storage) {
    return {
      id: createId("tqs"),
      startedAt: now,
      lastSeenAt: now,
    };
  }

  try {
    const saved = JSON.parse(storage.getItem(QUALITY_SESSION_KEY) || "null");
    if (saved?.id) {
      const nextSession = {
        ...saved,
        id: sanitizeString(saved.id, 80),
        startedAt: sanitizeString(saved.startedAt || now, 40),
        lastSeenAt: now,
      };
      storage.setItem(QUALITY_SESSION_KEY, JSON.stringify(nextSession));
      return nextSession;
    }
  } catch {
    // Fall through and create a clean session.
  }

  const session = {
    id: createId("tqs"),
    startedAt: now,
    lastSeenAt: now,
  };

  try {
    storage.setItem(QUALITY_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage pressure.
  }

  return session;
}

export function trackTalyQualityEvent(eventName, metadata = {}, options = {}) {
  const normalizedName = sanitizeString(eventName, 96);

  if (!normalizedName) {
    return null;
  }

  const session = getTalyQualitySession();
  const eventRecord = {
    id: createId("tqe"),
    eventName: normalizedName,
    sessionId: session.id,
    userId: sanitizeString(options.userId || metadata.userId || "", 120),
    surface: sanitizeString(options.surface || metadata.surface || "", 80),
    route: sanitizeString(options.route || getCurrentRoute(), 280),
    metadata: sanitizeMetadata(metadata),
    createdAt: new Date().toISOString(),
    clientVersion: "quality-foundation-2026-05",
  };

  writeEventQueue([...readEventQueue(), eventRecord]);
  scheduleQualityFlush({ delay: options.flushSoon ? 80 : 1200 });
  return eventRecord;
}

export async function flushTalyQualityEvents({ useBeacon = false } = {}) {
  if (typeof window === "undefined") {
    return { ok: false, skipped: "server" };
  }

  const events = readEventQueue().slice(0, MAX_EVENT_BATCH);

  if (events.length === 0) {
    return { ok: true, sent: 0 };
  }

  const eventIds = events.map((event) => event.id).filter(Boolean);
  const body = JSON.stringify({
    events,
    sentAt: new Date().toISOString(),
  });

  if (useBeacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    try {
      const accepted = navigator.sendBeacon(TELEMETRY_ENDPOINT, new Blob([body], { type: "application/json" }));
      if (accepted) {
        removeEventsFromQueue(eventIds);
        return { ok: true, sent: events.length, transport: "beacon" };
      }
    } catch {
      // Fall back to fetch below.
    }
  }

  try {
    const response = await fetch(TELEMETRY_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body,
      keepalive: body.length < 60000,
    });

    if (response.ok) {
      removeEventsFromQueue(eventIds);
      return { ok: true, sent: events.length, transport: "fetch" };
    }

    return { ok: false, status: response.status };
  } catch {
    return { ok: false, skipped: "network" };
  }
}

function readViewerBattleSignals() {
  const saved = readJsonStorage(VIEWER_BATTLE_SIGNAL_KEY, {});
  return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
}

function writeViewerBattleSignals(signals) {
  const entries = Object.entries(signals)
    .filter(([battleId]) => battleId)
    .sort(([, left], [, right]) => {
      const leftTime = Date.parse(left?.lastInteractedAt || left?.lastViewedAt || "");
      const rightTime = Date.parse(right?.lastInteractedAt || right?.lastViewedAt || "");
      return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
    })
    .slice(0, MAX_VIEWER_SIGNAL_BATTLES);

  writeJsonStorage(VIEWER_BATTLE_SIGNAL_KEY, Object.fromEntries(entries));
}

function mutateViewerBattleSignal(battleId, updater) {
  const normalizedBattleId = sanitizeString(battleId, 140);

  if (!normalizedBattleId || typeof updater !== "function") {
    return null;
  }

  const signals = readViewerBattleSignals();
  const current = signals[normalizedBattleId] && typeof signals[normalizedBattleId] === "object"
    ? signals[normalizedBattleId]
    : {};
  const now = new Date().toISOString();
  const next = {
    ...current,
    battleId: normalizedBattleId,
    lastInteractedAt: now,
    ...updater(current, now),
  };

  signals[normalizedBattleId] = sanitizeMetadata(next);
  writeViewerBattleSignals(signals);
  return signals[normalizedBattleId];
}

export function getTalyViewerBattleSignals() {
  return readViewerBattleSignals();
}

/**
 * @param {{ battleId?: string, surface?: string, userId?: string }} options
 */
export function recordTalyBattleView({ battleId, surface = "", userId = "" } = {}) {
  const signal = mutateViewerBattleSignal(battleId, (current, now) => ({
    views: clampNumber(current.views || 0, 0, 100000) + 1,
    lastViewedAt: now,
  }));

  trackTalyQualityEvent(
    "battle_view",
    {
      battleId,
      signal,
      surface,
    },
    { surface, userId },
  );
}

/**
 * @param {{ battleId?: string, percentWatched?: number, completed?: boolean, surface?: string, userId?: string }} options
 */
export function recordTalyBattleWatch({
  battleId,
  percentWatched = 0,
  completed = false,
  surface = "",
  userId = "",
} = {}) {
  const percent = clampNumber(percentWatched, 0, 100);
  const skipped = !completed && percent < 20;
  const signal = mutateViewerBattleSignal(battleId, (current, now) => {
    const previousWatchScore = clampNumber(current.watchScore || 0, 0, 100);
    const nextWatchScore = previousWatchScore > 0 ? previousWatchScore * 0.64 + percent * 0.36 : percent;

    return {
      watchEvents: clampNumber(current.watchEvents || 0, 0, 100000) + 1,
      watchScore: Number(nextWatchScore.toFixed(1)),
      completions: clampNumber(current.completions || 0, 0, 100000) + (completed ? 1 : 0),
      skips: clampNumber(current.skips || 0, 0, 100000) + (skipped ? 1 : 0),
      lastWatchAt: now,
    };
  });

  trackTalyQualityEvent(
    "battle_watch",
    {
      battleId,
      percentWatched: percent,
      completed,
      skipped,
      signal,
      surface,
    },
    { surface, userId, flushSoon: completed || skipped },
  );
}

/**
 * @param {{ battleId?: string, side?: string, surface?: string, userId?: string }} options
 */
export function recordTalyBattleVote({ battleId, side = "", surface = "", userId = "" } = {}) {
  const signal = mutateViewerBattleSignal(battleId, (current, now) => ({
    votes: clampNumber(current.votes || 0, 0, 100000) + 1,
    lastVotedSide: side === "B" ? "B" : "A",
    lastVoteAt: now,
  }));

  trackTalyQualityEvent(
    "battle_vote",
    {
      battleId,
      side: side === "B" ? "B" : "A",
      signal,
      surface,
    },
    { surface, userId, flushSoon: true },
  );
}

/**
 * @param {{ battleId?: string, side?: string, blocked?: boolean, reason?: string, surface?: string, userId?: string }} options
 */
export function recordTalyBattleComment({
  battleId,
  side = "",
  blocked = false,
  reason = "",
  surface = "",
  userId = "",
} = {}) {
  const signal = mutateViewerBattleSignal(battleId, (current, now) => ({
    comments: clampNumber(current.comments || 0, 0, 100000) + (blocked ? 0 : 1),
    blockedComments: clampNumber(current.blockedComments || 0, 0, 100000) + (blocked ? 1 : 0),
    lastCommentAt: now,
  }));

  trackTalyQualityEvent(
    blocked ? "battle_comment_blocked" : "battle_comment",
    {
      battleId,
      side: side === "B" ? "B" : "A",
      reason,
      signal,
      surface,
    },
    { surface, userId, flushSoon: true },
  );
}

/**
 * @param {{ battleId?: string, channel?: string, surface?: string, userId?: string }} options
 */
export function recordTalyBattleShare({ battleId, channel = "", surface = "", userId = "" } = {}) {
  const signal = mutateViewerBattleSignal(battleId, (current, now) => ({
    shares: clampNumber(current.shares || 0, 0, 100000) + 1,
    lastShareAt: now,
  }));

  trackTalyQualityEvent(
    "battle_share",
    {
      battleId,
      channel,
      signal,
      surface,
    },
    { surface, userId, flushSoon: true },
  );
}

/**
 * @param {Record<string, any>} battle
 */
function getBattleCreatedAtMs(battle = {}) {
  const candidates = [
    battle.createdAt,
    battle.created_at,
    battle.publishedAt,
    battle.published_at,
    battle.uploadedAt,
    battle.lastVoteAt,
  ];

  for (const candidate of candidates) {
    const parsed = Date.parse(candidate || "");
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return 0;
}

/**
 * @param {{ battle?: Record<string, any>, meta?: Record<string, any>, viewerSignals?: Record<string, any>, surface?: string }} options
 */
export function buildTalyRecommendationSignal({ battle = {}, meta = {}, viewerSignals = {}, surface = "" } = {}) {
  const battleId = sanitizeString(battle?.id || "", 140);
  const viewerSignal = battleId && viewerSignals && typeof viewerSignals === "object" ? viewerSignals[battleId] || {} : {};
  const votesA = clampNumber(battle?.votesA || 0, 0, 100000000);
  const votesB = clampNumber(battle?.votesB || 0, 0, 100000000);
  const totalVotes = votesA + votesB;
  const voteGapPercent = totalVotes > 0 ? (Math.abs(votesA - votesB) / totalVotes) * 100 : 100;
  const completionRate = clampNumber(meta.completionRate ?? battle.completionRate ?? 0, 0, 100);
  const votesPerMinute = clampNumber(meta.votesPerMinute ?? battle.votesPerMinute ?? 0, 0, 10000);
  const commentsPerMinute = clampNumber(meta.commentsPerMinute ?? battle.commentsPerMinute ?? 0, 0, 10000);
  const momentumScore = clampNumber(meta.momentumScore ?? battle.momentumScore ?? 0, 0, 10000);
  const skipRate = clampNumber(battle.skipRate ?? battle.skip_rate ?? 0, 0, 100);
  const createdAtMs = getBattleCreatedAtMs(battle);
  const ageHours = createdAtMs > 0 ? (Date.now() - createdAtMs) / 3600000 : 72;
  const freshnessScore = ageHours <= 6 ? 8 : ageHours <= 24 ? 5 : ageHours <= 72 ? 2 : 0;
  const closeRaceScore = totalVotes >= 4 && voteGapPercent <= 8 ? 8 : totalVotes >= 2 && voteGapPercent <= 18 ? 4 : 0;
  const liveScore = surface === "live"
    ? Math.min(12, votesPerMinute * 5 + commentsPerMinute * 18 + closeRaceScore * 0.4)
    : 0;
  const viewerScore =
    clampNumber(viewerSignal.views || 0, 0, 20) * 0.42 +
    clampNumber(viewerSignal.watchScore || 0, 0, 100) * 0.08 +
    clampNumber(viewerSignal.votes || 0, 0, 10) * 4.4 +
    clampNumber(viewerSignal.comments || 0, 0, 10) * 3.6 +
    clampNumber(viewerSignal.shares || 0, 0, 10) * 5.2 +
    clampNumber(viewerSignal.completions || 0, 0, 10) * 2.7 -
    clampNumber(viewerSignal.skips || 0, 0, 10) * 5.5;
  const qualityScore = completionRate * 0.08 + Math.min(10, momentumScore * 0.06);
  const penalty = skipRate > 64 ? 12 : skipRate > 46 ? 6 : 0;
  const score = clampNumber(
    freshnessScore + closeRaceScore + liveScore + viewerScore + qualityScore - penalty,
    -24,
    38,
  );
  const reasons = [
    freshnessScore >= 5 ? "fresh" : "",
    closeRaceScore >= 4 ? "close race" : "",
    liveScore >= 5 ? "live momentum" : "",
    viewerScore >= 5 ? "viewer fit" : "",
    completionRate >= 72 ? "strong retention" : "",
  ].filter(Boolean);

  return {
    score: Number(score.toFixed(2)),
    tier: score >= 20 ? "hot" : score >= 10 ? "rising" : score <= -8 ? "cooldown" : "steady",
    reasons,
  };
}

export function reviewTalyCommunityText(text = "", { maxLength = 220 } = {}) {
  const cleaned = sanitizeString(text, maxLength);
  const normalized = cleaned.toLowerCase();
  const signals = [];

  if (!cleaned) {
    return {
      ok: false,
      severity: "empty",
      message: "Write a comment before posting.",
      signals: ["empty"],
      cleanedText: "",
    };
  }

  const urlMatches = normalized.match(/https?:\/\/|www\.|\.com\b|\.net\b|\.org\b/g) || [];
  if (urlMatches.length > 0) {
    signals.push("link");
  }

  if (urlMatches.length > 1 || /\b(onlyfans|telegram|whatsapp|cashapp|crypto giveaway)\b/i.test(normalized)) {
    signals.push("spam");
  }

  if (/\b(kill yourself|self harm|go die)\b/i.test(normalized)) {
    signals.push("harm");
  }

  if (/\b(nude|porn|explicit sexual|underage|minor)\b/i.test(normalized)) {
    signals.push("sexual-safety");
  }

  if (/(.)\1{8,}/.test(normalized) || normalized.split(/\s+/).some((word) => word.length > 42)) {
    signals.push("flood");
  }

  const blocked = signals.some((signal) => ["spam", "harm", "sexual-safety", "flood"].includes(signal));

  return {
    ok: !blocked,
    severity: blocked ? "blocked" : signals.length ? "review" : "clear",
    message: blocked ? "Keep comments clear, safe, and battle-ready." : "",
    signals,
    cleanedText: cleaned,
  };
}

export function startTalyPerformanceMonitoring({
  route = "",
  surface = "",
  userId = "",
  captureDiagnostic = null,
} = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  const observers = [];
  const reportedKeys = new Set();
  let cumulativeLayoutShift = 0;
  let latestLargestContentfulPaint = 0;

  const report = (eventName, metadata = {}, { level = "info", diagnostic = false } = {}) => {
    const key = `${eventName}:${metadata.name || metadata.threshold || ""}`;
    if (reportedKeys.has(key)) {
      return;
    }

    reportedKeys.add(key);
    trackTalyQualityEvent(
      eventName,
      {
        ...metadata,
        route,
        surface,
      },
      { route, surface, userId, flushSoon: level !== "info" },
    );

    if (diagnostic && typeof captureDiagnostic === "function") {
      try {
        captureDiagnostic({
          level,
          route,
          context: "quality-monitor",
          action: eventName,
          message: metadata.message || eventName,
          metadata,
        });
      } catch {
        // Diagnostics should never affect app rendering.
      }
    }
  };

  const observe = (type, callback, options = {}) => {
    if (typeof PerformanceObserver !== "function") {
      return;
    }

    try {
      const observer = new PerformanceObserver(callback);
      observer.observe({ type, buffered: true, ...options });
      observers.push(observer);
    } catch {
      // Some browsers do not expose every performance entry type.
    }
  };

  observe("largest-contentful-paint", (list) => {
    const entries = list.getEntries();
    const latest = entries[entries.length - 1];
    latestLargestContentfulPaint = latest?.startTime || latestLargestContentfulPaint;

    if (latestLargestContentfulPaint > 3200) {
      report(
        "perf_lcp_slow",
        {
          valueMs: Math.round(latestLargestContentfulPaint),
          threshold: 3200,
        },
        { level: "warning", diagnostic: true },
      );
    }
  });

  observe("layout-shift", (list) => {
    list.getEntries().forEach((entry) => {
      if (!entry.hadRecentInput) {
        cumulativeLayoutShift += entry.value || 0;
      }
    });

    if (cumulativeLayoutShift >= 0.16) {
      report(
        "perf_cls_high",
        {
          value: Number(cumulativeLayoutShift.toFixed(3)),
          threshold: 0.16,
        },
        { level: "warning", diagnostic: true },
      );
    }
  });

  observe("longtask", (list) => {
    const longestTask = list
      .getEntries()
      .reduce((longest, entry) => Math.max(longest, entry.duration || 0), 0);

    if (longestTask > 220) {
      report(
        "perf_long_task",
        {
          valueMs: Math.round(longestTask),
          threshold: 220,
        },
        { level: "warning" },
      );
    }
  });

  const handleWindowError = (event) => {
    report(
      "runtime_error",
      {
        message: sanitizeString(event?.message || "Runtime error", 260),
        source: sanitizeString(event?.filename || "", 180),
      },
      { level: "error", diagnostic: true },
    );
  };

  const handleUnhandledRejection = (event) => {
    report(
      "runtime_rejection",
      {
        message: sanitizeString(event?.reason?.message || event?.reason || "Unhandled promise rejection", 260),
      },
      { level: "error", diagnostic: true },
    );
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      if (latestLargestContentfulPaint > 0) {
        trackTalyQualityEvent(
          "perf_page_hide",
          {
            lcpMs: Math.round(latestLargestContentfulPaint),
            cls: Number(cumulativeLayoutShift.toFixed(3)),
            route,
            surface,
          },
          { route, surface, userId, flushSoon: true },
        );
      }

      void flushTalyQualityEvents({ useBeacon: true });
    }
  };

  window.addEventListener("error", handleWindowError);
  window.addEventListener("unhandledrejection", handleUnhandledRejection);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("pagehide", handleVisibilityChange);

  trackTalyQualityEvent("page_quality_ready", { route, surface }, { route, surface, userId });

  return () => {
    observers.forEach((observer) => observer.disconnect());
    window.removeEventListener("error", handleWindowError);
    window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("pagehide", handleVisibilityChange);
  };
}

export function startTalyLiveRoomPresence({
  roomId = "live",
  battleIds = [],
  surface = "live",
  userId = "",
  loadSupabaseClient = null,
  onPresence = null,
} = {}) {
  if (typeof window === "undefined" || typeof loadSupabaseClient !== "function") {
    trackTalyQualityEvent("live_presence_local", { roomId, battleIds, surface }, { surface, userId });
    return () => {};
  }

  let cancelled = false;
  let channel = null;
  const normalizedRoomId = sanitizeString(roomId, 80) || "live";
  const normalizedBattleIds = Array.isArray(battleIds)
    ? battleIds.map((battleId) => sanitizeString(battleId, 140)).filter(Boolean).slice(0, 24)
    : [];

  loadSupabaseClient()
    .then((client) => {
      if (cancelled || !client || typeof client.channel !== "function") {
        trackTalyQualityEvent(
          "live_presence_local",
          { roomId: normalizedRoomId, battleIds: normalizedBattleIds, reason: "no-realtime-client" },
          { surface, userId },
        );
        return;
      }

      channel = client.channel(`taly-live-room:${normalizedRoomId}`, {
        config: {
          presence: {
            key: sanitizeString(userId || getTalyQualitySession().id, 100),
          },
        },
      });

      channel.on("presence", { event: "sync" }, () => {
        const state = typeof channel.presenceState === "function" ? channel.presenceState() : {};
        const audienceCount = Object.values(state || {}).reduce(
          (total, entries) => total + (Array.isArray(entries) ? entries.length : 0),
          0,
        );

        if (typeof onPresence === "function") {
          onPresence({
            roomId: normalizedRoomId,
            audienceCount,
            battleIds: normalizedBattleIds,
          });
        }
      });

      channel.subscribe((status) => {
        trackTalyQualityEvent(
          "live_presence_status",
          {
            roomId: normalizedRoomId,
            status,
            battleIds: normalizedBattleIds,
          },
          { surface, userId },
        );

        if (status === "SUBSCRIBED" && typeof channel.track === "function") {
          void channel.track({
            userId: sanitizeString(userId || getTalyQualitySession().id, 100),
            battleIds: normalizedBattleIds,
            route: getCurrentRoute(),
            joinedAt: new Date().toISOString(),
          });
        }
      });
    })
    .catch((error) => {
      trackTalyQualityEvent(
        "live_presence_status",
        {
          roomId: normalizedRoomId,
          status: "client_error",
          message: sanitizeString(error?.message || "Unable to start live presence", 220),
        },
        { surface, userId, flushSoon: true },
      );
    });

  return () => {
    cancelled = true;
    if (channel) {
      try {
        if (typeof channel.untrack === "function") {
          void channel.untrack();
        }
        if (typeof channel.unsubscribe === "function") {
          void channel.unsubscribe();
        }
      } catch {
        // Ignore realtime cleanup failures.
      }
    }
  };
}
