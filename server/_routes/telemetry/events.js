import { readJsonBody, sendJson } from "../../_lib/stripe.js";
import { getSupabaseAdminClient, isMissingSupabaseResource } from "../../_lib/supabase-admin.js";
import { sendMonitoringAlertsForTelemetryEvents } from "../../_lib/monitoring-alerts.js";

const MAX_EVENTS_PER_REQUEST = 40;
const MAX_METADATA_BYTES = 6000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 120;
const rateLimitStore = new Map();

function getRequestIpAddress(req) {
  return String(
    req?.headers?.["x-forwarded-for"] ||
      req?.headers?.["x-real-ip"] ||
      req?.socket?.remoteAddress ||
      "unknown",
  )
    .split(",")[0]
    .trim()
    .slice(0, 80);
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

function safeMetadata(value) {
  const sanitized = sanitizeMetadata(value || {});
  const serialized = JSON.stringify(sanitized);

  if (serialized.length <= MAX_METADATA_BYTES) {
    return sanitized;
  }

  return {
    truncated: true,
    bytes: serialized.length,
  };
}

function normalizeEvent(event, req) {
  if (!event || typeof event !== "object") {
    return null;
  }

  const eventName = sanitizeString(event.eventName || event.name || "", 96);

  if (!eventName) {
    return null;
  }

  return {
    id: sanitizeString(event.id || "", 120),
    event_name: eventName,
    session_id: sanitizeString(event.sessionId || event.session_id || "", 120),
    user_id: sanitizeString(event.userId || event.user_id || "", 140),
    surface: sanitizeString(event.surface || "", 80),
    route: sanitizeString(event.route || "", 280),
    metadata: safeMetadata(event.metadata || {}),
    client_created_at: sanitizeString(event.createdAt || event.created_at || "", 48),
    received_at: new Date().toISOString(),
    request_ip: getRequestIpAddress(req),
    user_agent: sanitizeString(req?.headers?.["user-agent"] || "", 260),
  };
}

function enforceRateLimit(req) {
  const ipAddress = getRequestIpAddress(req);
  const now = Date.now();
  const key = `telemetry:${ipAddress}`;
  const current = rateLimitStore.get(key) || [];
  const windowEntries = current.filter((timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS);

  if (windowEntries.length >= MAX_REQUESTS_PER_WINDOW) {
    return false;
  }

  windowEntries.push(now);
  rateLimitStore.set(key, windowEntries);
  return true;
}

async function storeTelemetryEvents(events) {
  let supabase;

  try {
    supabase = getSupabaseAdminClient();
  } catch {
    return {
      stored: false,
      reason: "supabase_not_configured",
    };
  }

  const { error } = await supabase.from("taly_quality_events").insert(events);

  if (error) {
    if (isMissingSupabaseResource(error)) {
      return {
        stored: false,
        reason: "telemetry_table_missing",
      };
    }

    throw error;
  }

  return {
    stored: true,
    reason: "",
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  if (!enforceRateLimit(req)) {
    sendJson(res, 429, { error: "Too many telemetry requests." });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const rawEvents = Array.isArray(body?.events)
      ? body.events
      : body?.event && typeof body.event === "object"
        ? [body.event]
        : [];
    const events = rawEvents
      .slice(0, MAX_EVENTS_PER_REQUEST)
      .map((event) => normalizeEvent(event, req))
      .filter(Boolean);

    if (events.length === 0) {
      sendJson(res, 200, { ok: true, accepted: 0, stored: false });
      return;
    }

    const storageResult = await storeTelemetryEvents(events);
    await sendMonitoringAlertsForTelemetryEvents(events);

    sendJson(res, 202, {
      ok: true,
      accepted: events.length,
      stored: storageResult.stored,
      reason: storageResult.reason,
    });
  } catch (error) {
    console.error("[TALY_TELEMETRY] Telemetry payload could not be processed.", {
      message: error instanceof Error ? error.message : "unknown_error",
    });
    sendJson(res, Number(error?.statusCode) || 400, {
      ok: false,
      error: Number(error?.statusCode) === 413 ? "Telemetry payload is too large." : "Telemetry payload could not be processed.",
    });
  }
}
