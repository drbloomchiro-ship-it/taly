const PRIVATE_DIAGNOSTICS_KEY = "taly-private-diagnostics-v1";
const INTERNAL_ACCESS_KEY = "taly-internal-access-v1";
const MAX_PRIVATE_DIAGNOSTICS = 160;
const MAX_BUG_DIAGNOSTICS = 20;
const DIAGNOSTIC_INSTALL_KEY = "__talyBugDiagnosticsInstalled";

function getSafeStorage() {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

function redactString(value = "") {
  return String(value || "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/(bearer\s+)[a-z0-9._-]+/gi, "$1[redacted-token]")
    .replace(/(token|secret|password|authorization|access_token|refresh_token|cookie|session)/gi, "[redacted]");
}

function sanitizeMetadata(value, depth = 0) {
  if (depth > 3) {
    return "[truncated]";
  }

  if (value == null) {
    return value;
  }

  if (typeof value === "string") {
    return redactString(value).slice(0, 400);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, 12).map((entry) => sanitizeMetadata(entry, depth + 1));
  }

  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !/password|secret|token|authorization|cookie|email/i.test(key))
        .slice(0, 16)
        .map(([key, entry]) => [key, sanitizeMetadata(entry, depth + 1)]),
    );
  }

  return String(value);
}

function readDiagnostics() {
  const storage = getSafeStorage();

  if (!storage) {
    return [];
  }

  try {
    const saved = storage.getItem(PRIVATE_DIAGNOSTICS_KEY);
    const parsed = JSON.parse(saved || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeDiagnostics(entries) {
  const storage = getSafeStorage();

  if (!storage) {
    return;
  }

  try {
    storage.setItem(PRIVATE_DIAGNOSTICS_KEY, JSON.stringify(entries.slice(0, MAX_PRIVATE_DIAGNOSTICS)));
  } catch {
    // Ignore storage failures for internal diagnostics.
  }
}

export function capturePrivateDiagnostic({
  level = "error",
  route = "",
  context = "",
  action = "",
  message = "",
  metadata = {},
} = {}) {
  const nextEntry = {
    id: `diag-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    level: String(level || "error"),
    route: redactString(route || (typeof window !== "undefined" ? window.location.pathname : "")),
    context: redactString(context),
    action: redactString(action),
    message: redactString(message || "Unknown issue"),
    metadata: sanitizeMetadata(metadata),
    timestamp: new Date().toISOString(),
  };

  const current = readDiagnostics();
  writeDiagnostics([nextEntry, ...current]);
  return nextEntry;
}

export function getPrivateDiagnostics() {
  return readDiagnostics();
}

export function clearPrivateDiagnostics() {
  const storage = getSafeStorage();
  if (!storage) {
    return;
  }

  try {
    storage.removeItem(PRIVATE_DIAGNOSTICS_KEY);
  } catch {
    // Ignore storage failures for internal diagnostics.
  }
}

function getDeviceType() {
  if (typeof window === "undefined") {
    return "server";
  }

  const width = Number(window.innerWidth || 0);
  const userAgent = window.navigator?.userAgent || "";
  const platform = window.navigator?.platform || "";
  const maxTouchPoints = window.navigator?.maxTouchPoints || 0;

  if (/iPad/i.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)) {
    return "ipad";
  }

  if (/Mobi|Android|iPhone|iPod/i.test(userAgent) || width <= 780) {
    return "mobile";
  }

  if (width <= 1366 && maxTouchPoints > 0) {
    return "tablet";
  }

  return "desktop";
}

function getFeatureAreaFromPath(pathname = "") {
  const path = String(pathname || "").toLowerCase();
  if (path.startsWith("/auth")) return "auth";
  if (path.startsWith("/creator-studio")) return "creator-studio";
  if (path.startsWith("/admin")) return "admin";
  if (path.includes("safety")) return "safety";
  if (path.includes("help") || path.includes("support")) return "help";
  if (path.includes("profile")) return "profile";
  if (path.includes("coin") || path.includes("plan")) return "billing";
  if (path.includes("battle") || path === "/" || path === "/feed") return "battle-feed";
  return path.replace(/^\/+/, "").split("/")[0] || "app";
}

function getAppVersion() {
  /** @type {Record<string, string | boolean | undefined>} */
  const env = import.meta.env || {};
  return (
    env.VITE_TALY_APP_VERSION ||
    env.VITE_VERCEL_GIT_COMMIT_SHA ||
    env.VERCEL_GIT_COMMIT_SHA ||
    env.MODE ||
    ""
  );
}

function normalizeDiagnosticEntry(entry = {}) {
  return {
    id: redactString(entry.id || `diag-${Date.now()}`).slice(0, 120),
    level: redactString(entry.level || "error").slice(0, 40),
    route: redactString(entry.route || "").slice(0, 300),
    context: redactString(entry.context || "").slice(0, 120),
    action: redactString(entry.action || "").slice(0, 120),
    message: redactString(entry.message || "Unknown issue").slice(0, 500),
    metadata: sanitizeMetadata(entry.metadata || {}),
    timestamp: redactString(entry.timestamp || new Date().toISOString()).slice(0, 80),
  };
}

function captureConsoleError(args = []) {
  const message = args
    .map((entry) => {
      if (entry instanceof Error) {
        return entry.message;
      }
      if (typeof entry === "string") {
        return entry;
      }
      return "";
    })
    .filter(Boolean)
    .join(" ")
    .slice(0, 500);

  if (message) {
    capturePrivateDiagnostic({
      level: "error",
      context: "console",
      action: "console.error",
      message,
    });
  }
}

export function installBugDiagnosticsCapture() {
  if (typeof window === "undefined" || window[DIAGNOSTIC_INSTALL_KEY]) {
    return;
  }

  window[DIAGNOSTIC_INSTALL_KEY] = true;

  window.addEventListener("error", (event) => {
    capturePrivateDiagnostic({
      level: "error",
      context: "window",
      action: "error",
      message: event?.message || "Window error",
      metadata: {
        filename: event?.filename || "",
        lineno: event?.lineno || 0,
        colno: event?.colno || 0,
      },
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    capturePrivateDiagnostic({
      level: "error",
      context: "window",
      action: "unhandledrejection",
      message: event?.reason?.message || event?.reason || "Unhandled promise rejection",
    });
  });

  const originalConsoleError = window.console?.error;
  if (typeof originalConsoleError === "function") {
    window.console.error = (...args) => {
      captureConsoleError(args);
      return originalConsoleError.apply(window.console, args);
    };
  }

  const originalFetch = window.fetch;
  if (typeof originalFetch === "function") {
    window.fetch = async (...args) => {
      const startedAt = Date.now();
      const input = args[0];
      const url = typeof input === "string" || input instanceof URL ? String(input) : input?.url || "";
      const method = String(args[1]?.method || (input instanceof Request ? input.method : "") || "GET").toUpperCase();
      try {
        const response = await originalFetch(...args);
        if (!response.ok && String(url).startsWith("/api/")) {
          capturePrivateDiagnostic({
            level: "warn",
            context: "network",
            action: "api-failure",
            message: `${method} ${new URL(url, window.location.origin).pathname} failed with ${response.status}`,
            metadata: {
              endpoint: new URL(url, window.location.origin).pathname,
              status: response.status,
              durationMs: Date.now() - startedAt,
            },
          });
        }
        return response;
      } catch (error) {
        if (String(url).startsWith("/api/")) {
          capturePrivateDiagnostic({
            level: "error",
            context: "network",
            action: "fetch-failure",
            message: `${method} ${new URL(url, window.location.origin).pathname} failed`,
            metadata: {
              endpoint: new URL(url, window.location.origin).pathname,
              durationMs: Date.now() - startedAt,
              reason: error?.message || "network failure",
            },
          });
        }
        throw error;
      }
    };
  }
}

export function buildSafeBugDiagnostics({ userId = "", route = "", featureArea = "" } = {}) {
  const pathname = route || (typeof window !== "undefined" ? window.location.pathname : "");
  const entries = getPrivateDiagnostics().slice(0, MAX_BUG_DIAGNOSTICS).map(normalizeDiagnosticEntry);
  const failedApiEvents = entries.filter((entry) => entry.context === "network");
  const consoleErrorEvents = entries.filter((entry) => entry.context === "console");

  return {
    route: redactString(pathname).slice(0, 300),
    timestamp: new Date().toISOString(),
    deviceType: getDeviceType(),
    userAgent: redactString(typeof navigator !== "undefined" ? navigator.userAgent : "").slice(0, 500),
    appVersion: redactString(String(getAppVersion() || "")).slice(0, 120),
    userId: redactString(userId).slice(0, 140),
    featureArea: redactString(featureArea || getFeatureAreaFromPath(pathname)).slice(0, 120),
    recentClientErrors: entries.filter((entry) => entry.level === "error").slice(0, MAX_BUG_DIAGNOSTICS),
    failedApiSummary: failedApiEvents.map((entry) => entry.metadata).slice(0, MAX_BUG_DIAGNOSTICS),
    consoleErrorSummary: consoleErrorEvents.map((entry) => entry.message).slice(0, MAX_BUG_DIAGNOSTICS),
    networkFailureSummary: failedApiEvents.map((entry) => entry.message).slice(0, MAX_BUG_DIAGNOSTICS),
    recentEvents: entries,
  };
}

export function openBugReportFlow(detail = {}) {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(new CustomEvent("taly:open-bug-report", { detail }));
}

export function hasInternalAccess(search = "", pathname = "") {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    const params = new URLSearchParams(search || window.location.search || "");
    if (params.get("internal") === "1" || params.get("qa") === "1") {
      window.localStorage.setItem(INTERNAL_ACCESS_KEY, "true");
      return true;
    }

    if (String(pathname || window.location.pathname || "").startsWith("/admin/")) {
      return true;
    }

    return window.localStorage.getItem(INTERNAL_ACCESS_KEY) === "true";
  } catch {
    return false;
  }
}
