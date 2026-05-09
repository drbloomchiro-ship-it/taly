import nodemailer from "nodemailer";

const DEFAULT_ALERT_DEDUPE_WINDOW_MS = 15 * 60 * 1000;
const MAX_ALERT_DETAIL_DEPTH = 4;
const MAX_ALERT_DETAIL_ENTRIES = 32;
const alertDedupeStore = new Map();

function normalizeString(value = "", maxLength = 700) {
  return String(value ?? "")
    .replace(/\0/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/(bearer\s+)[a-z0-9._-]+/gi, "$1[redacted-token]")
    .replace(/(sk|pk|rk)_(live|test)_[a-z0-9_]+/gi, "[redacted-stripe-key]")
    .trim()
    .slice(0, maxLength);
}

function sanitizeAlertDetails(value, depth = 0) {
  if (depth > MAX_ALERT_DETAIL_DEPTH) {
    return "[truncated]";
  }

  if (value == null) {
    return value;
  }

  if (typeof value === "string") {
    return normalizeString(value, 700);
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, MAX_ALERT_DETAIL_ENTRIES).map((entry) => sanitizeAlertDetails(entry, depth + 1));
  }

  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !/password|secret|token|authorization|cookie|card|private|session|key/i.test(key))
        .slice(0, MAX_ALERT_DETAIL_ENTRIES)
        .map(([key, entry]) => [normalizeString(key, 90), sanitizeAlertDetails(entry, depth + 1)]),
    );
  }

  return normalizeString(value, 240);
}

function getPositiveIntegerEnv(name, fallback, { min = 60_000, max = 24 * 60 * 60 * 1000 } = {}) {
  const parsed = Number.parseInt(String(process.env[name] || ""), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(parsed, min), max);
}

function isTruthyEnvFlag(value) {
  return ["1", "true", "yes", "on"].includes(String(value || "").trim().toLowerCase());
}

function isExplicitlyFalseEnvFlag(value) {
  return ["0", "false", "no", "off"].includes(String(value || "").trim().toLowerCase());
}

export function areMonitoringAlertsEnabled() {
  const configured = String(process.env.MONITORING_ALERTS_ENABLED || "").trim();

  if (isExplicitlyFalseEnvFlag(configured)) {
    return false;
  }

  if (isTruthyEnvFlag(configured)) {
    return true;
  }

  return String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "production";
}

function getAlertRecipient() {
  return String(
    process.env.MONITORING_ALERT_EMAIL ||
      process.env.ALERT_EMAIL ||
      process.env.ADMIN_CONTACT_EMAIL ||
      process.env.SUPPORT_CONTACT_EMAIL ||
      process.env.BUG_REPORT_CONTACT_EMAIL ||
      "",
  ).trim();
}

function getMailTransport() {
  const host = String(process.env.SMTP_HOST || "").trim();
  const port = Number.parseInt(String(process.env.SMTP_PORT || "").trim(), 10);
  const user = String(process.env.SMTP_USER || "").trim();
  const pass = String(process.env.SMTP_PASS || "").trim();
  const from = String(process.env.SMTP_FROM || "").trim();

  if (!host || !Number.isFinite(port) || !user || !pass || !from) {
    return null;
  }

  return {
    transporter: nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    }),
    from: /[<]|\bTALY\b/i.test(from) ? from : `TALY <${from}>`,
  };
}

function shouldSendDedupeKey(key) {
  const now = Date.now();
  const windowMs = getPositiveIntegerEnv("MONITORING_ALERT_DEDUPE_WINDOW_MS", DEFAULT_ALERT_DEDUPE_WINDOW_MS);
  const lastSentAt = alertDedupeStore.get(key) || 0;

  for (const [entryKey, timestamp] of alertDedupeStore.entries()) {
    if (now - timestamp > windowMs) {
      alertDedupeStore.delete(entryKey);
    }
  }

  if (lastSentAt && now - lastSentAt < windowMs) {
    return false;
  }

  alertDedupeStore.set(key, now);
  return true;
}

function buildAlertBody({ source, severity, title, summary, details }) {
  const sanitizedDetails = sanitizeAlertDetails(details || {});

  return [
    "TALY production monitoring alert",
    "",
    `Severity: ${normalizeString(severity || "error", 40)}`,
    `Source: ${normalizeString(source || "production", 80)}`,
    `Title: ${normalizeString(title || "TALY production alert", 160)}`,
    `Time: ${new Date().toISOString()}`,
    "",
    "Summary:",
    normalizeString(summary || "A production check reported an issue.", 1200),
    "",
    "Details:",
    JSON.stringify(sanitizedDetails, null, 2),
  ].join("\n");
}

export async function sendMonitoringAlert({
  source = "production",
  severity = "error",
  title = "TALY production alert",
  summary = "A production check reported an issue.",
  details = {},
  dedupeKey = "",
  force = false,
} = {}) {
  const normalizedSource = normalizeString(source, 80) || "production";
  const normalizedTitle = normalizeString(title, 160) || "TALY production alert";
  const normalizedSeverity = normalizeString(severity, 40) || "error";
  const normalizedSummary = normalizeString(summary, 1200);
  const sanitizedDetails = sanitizeAlertDetails(details);
  const dedupe = normalizeString(dedupeKey || `${normalizedSource}:${normalizedTitle}:${normalizedSummary}`, 300);

  const logPayload = {
    source: normalizedSource,
    severity: normalizedSeverity,
    title: normalizedTitle,
    summary: normalizedSummary,
    details: sanitizedDetails,
  };

  if (normalizedSeverity === "critical" || normalizedSeverity === "error") {
    console.error("[TALY_MONITORING_ALERT]", logPayload);
  } else {
    console.warn("[TALY_MONITORING_ALERT]", logPayload);
  }

  if (!force && !areMonitoringAlertsEnabled()) {
    return { sent: false, reason: "disabled" };
  }

  if (!shouldSendDedupeKey(dedupe)) {
    return { sent: false, reason: "deduped" };
  }

  const recipient = getAlertRecipient();
  const mail = getMailTransport();

  if (!recipient || !mail) {
    console.warn("[TALY_MONITORING_ALERT] Email delivery skipped because monitoring mail is not configured.", {
      hasRecipient: Boolean(recipient),
      hasMailTransport: Boolean(mail),
    });
    return { sent: false, reason: "mail_not_configured" };
  }

  try {
    await mail.transporter.sendMail({
      from: mail.from,
      to: recipient,
      subject: `[TALY ${normalizedSeverity.toUpperCase()}] ${normalizedTitle}`,
      text: buildAlertBody({
        source: normalizedSource,
        severity: normalizedSeverity,
        title: normalizedTitle,
        summary: normalizedSummary,
        details: sanitizedDetails,
      }),
    });

    return { sent: true, reason: "" };
  } catch (error) {
    console.error("[TALY_MONITORING_ALERT] Email delivery failed.", {
      message: normalizeString(error instanceof Error ? error.message : "unknown_error", 240),
    });
    return { sent: false, reason: "mail_failed" };
  }
}

function getEventName(event = {}) {
  return normalizeString(event.event_name || event.eventName || event.name || "", 96).toLowerCase();
}

function getEventSearchText(event = {}) {
  const metadata =
    event?.metadata && typeof event.metadata === "object"
      ? JSON.stringify(sanitizeAlertDetails(event.metadata))
      : String(event?.metadata || "");

  return `${getEventName(event)} ${event?.surface || ""} ${event?.route || ""} ${metadata}`.toLowerCase();
}

export function classifyMonitoringTelemetryEvent(event = {}) {
  const searchText = getEventSearchText(event);

  if (/(stripe|checkout|billing|subscription|payment|webhook).*(fail|error|failed|timeout|unavailable)/i.test(searchText)) {
    return {
      source: "stripe",
      severity: "critical",
      title: "Stripe payment flow failure",
    };
  }

  if (/(auth|oauth|signin|sign-in|signup|sign-up|callback|session).*(fail|error|failed|expired|timeout)/i.test(searchText)) {
    return {
      source: "auth",
      severity: "error",
      title: "Auth flow failure",
    };
  }

  if (/(video|mux|playback|autoplay|upload|ingest).*(fail|error|failed|timeout|stalled)/i.test(searchText)) {
    return {
      source: "video",
      severity: "error",
      title: "Video flow failure",
    };
  }

  if (/(api[-_ ]?failure|fetch[-_ ]?failure|request_failed|server_error|5\d\d|network).*(fail|error|failed|timeout)?/i.test(searchText)) {
    return {
      source: "api",
      severity: "error",
      title: "API request failure",
    };
  }

  if (/(slow[-_ ]?query|query_slow|database_latency|db_timeout|supabase.*timeout)/i.test(searchText)) {
    return {
      source: "database",
      severity: "warning",
      title: "Database latency warning",
    };
  }

  return null;
}

export async function sendMonitoringAlertsForTelemetryEvents(events = []) {
  const classifiedEvents = events
    .map((event) => ({ event, classification: classifyMonitoringTelemetryEvent(event) }))
    .filter(({ classification }) => classification)
    .slice(0, 6);

  if (classifiedEvents.length === 0) {
    return [];
  }

  const groupedEvents = new Map();
  classifiedEvents.forEach(({ event, classification }) => {
    const key = `${classification.source}:${classification.title}`;
    const current = groupedEvents.get(key) || {
      classification,
      events: [],
    };
    current.events.push(event);
    groupedEvents.set(key, current);
  });

  const results = [];
  for (const { classification, events: groupEvents } of groupedEvents.values()) {
    const firstEvent = groupEvents[0] || {};
    results.push(
      await sendMonitoringAlert({
        ...classification,
        summary: `${groupEvents.length} production telemetry event(s) matched ${classification.source} alert rules.`,
        details: {
          count: groupEvents.length,
          route: firstEvent.route || "",
          surface: firstEvent.surface || "",
          events: groupEvents.map((event) => ({
            eventName: event.event_name || event.eventName || event.name || "",
            route: event.route || "",
            surface: event.surface || "",
            receivedAt: event.received_at || event.createdAt || "",
            metadata: event.metadata || {},
          })),
        },
        dedupeKey: `telemetry:${classification.source}:${classification.title}:${firstEvent.route || ""}`,
      }),
    );
  }

  return results;
}
