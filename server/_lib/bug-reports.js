import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { z } from "zod";

import { getRequestIpAddress, getRequestUserAgent, requireAdminAuditToken } from "./legal.js";
import {
  getSupabaseAdminClient,
  getSupabasePublicReadClient,
  isMissingSupabaseResource,
  isSupabaseRequestTimeoutError,
  resolveAuthenticatedUserFromRequest,
} from "./supabase-admin.js";
import { readJsonBody, sendJson } from "./stripe.js";

const BUG_REPORT_ERROR = "We couldn’t submit your report right now. Please try again.";
const BUG_REPORT_SUCCESS = "Thanks. TALY received your report.";
const BUG_SCREENSHOT_BUCKET = "bug-report-screenshots";
const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024;
const BUG_REPORT_STORAGE_TIMEOUT_MS = 2500;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MIN_SUBMISSION_GAP_MS = 10 * 1000;
const MAX_REPORTS_PER_WINDOW = 5;
const rateLimitStore = new Map();

const textField = (maxLength) =>
  z.preprocess((value) => sanitizeText(value, maxLength, true), z.string().max(maxLength).optional());

const requiredTextField = (maxLength) =>
  z.preprocess((value) => sanitizeText(value, maxLength, true), z.string().min(1).max(maxLength));

const bugReportSchema = z.object({
  issueSummary: requiredTextField(2000),
  expectedAction: requiredTextField(1200),
  stepsToReproduce: textField(2500),
  deviceInfo: textField(700),
  contactEmail: z.preprocess(
    (value) => sanitizeText(value, 160, false),
    z.string().email().max(160).or(z.literal("")).optional(),
  ),
  route: textField(500),
  featureArea: textField(120),
  source: textField(80),
  includeDiagnostics: z.boolean().optional(),
  diagnostics: z.unknown().optional(),
  screenshot: z
    .object({
      name: textField(180),
      type: textField(80),
      size: z.number().optional(),
      dataUrl: z.string().max(MAX_SCREENSHOT_BYTES * 2).optional(),
    })
    .nullable()
    .optional(),
});

function sanitizeText(value = "", maxLength = 500, multiline = false) {
  const normalized = String(value ?? "")
    .replace(/\0/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, (match) => match)
    .replace(/(bearer\s+)[a-z0-9._-]+/gi, "$1[redacted-token]")
    .trim();

  const collapsed = multiline
    ? normalized
        .split("\n")
        .map((line) => line.replace(/[^\S\n]+/g, " ").trim())
        .join("\n")
        .trim()
    : normalized.replace(/\s+/g, " ").trim();

  return collapsed.slice(0, maxLength);
}

function redactString(value = "") {
  return String(value || "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/(bearer\s+)[a-z0-9._-]+/gi, "$1[redacted-token]")
    .replace(/(password|secret|token|authorization|cookie|access_token|refresh_token|session)/gi, "[redacted]")
    .slice(0, 700);
}

function sanitizeDiagnostics(value, depth = 0) {
  if (depth > 4) {
    return "[truncated]";
  }

  if (value == null) {
    return value;
  }

  if (typeof value === "string") {
    return redactString(value);
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, 30).map((entry) => sanitizeDiagnostics(entry, depth + 1));
  }

  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !/password|secret|token|authorization|cookie|card|localstorage|sessionstorage|private|message/i.test(key))
        .slice(0, 40)
        .map(([key, entry]) => [sanitizeText(key, 80, false), sanitizeDiagnostics(entry, depth + 1)]),
    );
  }

  return redactString(value);
}

function getRateLimitKey(req) {
  return `bug:${sanitizeText(getRequestIpAddress(req) || "unknown", 100, false)}`;
}

function enforceRateLimit(req) {
  const now = Date.now();
  const key = getRateLimitKey(req);
  const current = rateLimitStore.get(key) || [];
  const windowEntries = current.filter((timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS);

  if (windowEntries.length > 0 && now - windowEntries[windowEntries.length - 1] < MIN_SUBMISSION_GAP_MS) {
    throw new Error("rapid_submission");
  }

  if (windowEntries.length >= MAX_REPORTS_PER_WINDOW) {
    throw new Error("rate_limited");
  }

  windowEntries.push(now);
  rateLimitStore.set(key, windowEntries);
}

function getOptionalSupabaseAdminClient() {
  try {
    return getSupabaseAdminClient({ timeoutMs: BUG_REPORT_STORAGE_TIMEOUT_MS });
  } catch (error) {
    console.warn("[TALY_BUG_REPORT] Supabase admin unavailable; using public report insert fallback.", {
      message: error?.message || "unknown",
    });
    return null;
  }
}

function getBugReportInsertClient(supabaseAdmin) {
  if (supabaseAdmin) {
    return supabaseAdmin;
  }

  const publicClient = getSupabasePublicReadClient({ timeoutMs: BUG_REPORT_STORAGE_TIMEOUT_MS });
  if (!publicClient) {
    throw new Error("Bug report storage is not configured on this deployment.");
  }

  return publicClient;
}

function hasBearerAccessToken(req) {
  const authorizationHeader = String(
    req?.headers?.authorization || req?.headers?.Authorization || "",
  ).trim();

  return authorizationHeader.startsWith("Bearer ") && authorizationHeader.slice("Bearer ".length).trim().length > 0;
}

async function resolveOptionalUser(req) {
  if (!hasBearerAccessToken(req)) {
    return null;
  }

  try {
    return await resolveAuthenticatedUserFromRequest(req, {
      timeoutMs: BUG_REPORT_STORAGE_TIMEOUT_MS,
      maxAttempts: 1,
      retryDelayMs: 0,
    });
  } catch {
    return null;
  }
}

async function ensureScreenshotBucket(supabase) {
  try {
    await supabase.storage.createBucket(BUG_SCREENSHOT_BUCKET, {
      public: false,
      fileSizeLimit: MAX_SCREENSHOT_BYTES,
      allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"],
    });
  } catch (error) {
    const message = String(error?.message || "").toLowerCase();
    if (!message.includes("already exists")) {
      console.warn("[TALY_BUG_REPORT] Screenshot bucket check failed.", { message: error?.message || "unknown" });
    }
  }
}

function parseScreenshot(screenshot) {
  if (!screenshot?.dataUrl) {
    return null;
  }

  const type = sanitizeText(screenshot.type || "", 80, false).toLowerCase();
  if (!["image/png", "image/jpeg", "image/webp"].includes(type)) {
    throw new Error("unsupported_screenshot");
  }

  const match = String(screenshot.dataUrl || "").match(/^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error("invalid_screenshot");
  }

  const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (!buffer.length || buffer.length > MAX_SCREENSHOT_BYTES) {
    throw new Error("invalid_screenshot_size");
  }

  return { buffer, contentType: match[1].toLowerCase() };
}

async function uploadScreenshot(supabase, screenshot, reportId) {
  const parsed = parseScreenshot(screenshot);
  if (!parsed) {
    return { screenshotUrl: null, storagePath: "" };
  }

  await ensureScreenshotBucket(supabase);
  const extension = parsed.contentType === "image/png" ? "png" : parsed.contentType === "image/webp" ? "webp" : "jpg";
  const storagePath = `${reportId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(BUG_SCREENSHOT_BUCKET).upload(storagePath, parsed.buffer, {
    contentType: parsed.contentType,
    upsert: false,
  });

  if (error) {
    throw error;
  }

  const { data } = await supabase.storage.from(BUG_SCREENSHOT_BUCKET).createSignedUrl(storagePath, 60 * 60 * 24 * 7);
  return { screenshotUrl: data?.signedUrl || null, storagePath };
}

function getScreenshotFailureCode(error) {
  const message = String(error?.message || "").toLowerCase();
  if (message.includes("unsupported_screenshot")) return "unsupported_type";
  if (message.includes("invalid_screenshot_size")) return "too_large";
  if (message.includes("invalid_screenshot")) return "invalid_data";
  if (message.includes("maximum") || message.includes("too large") || message.includes("exceeded")) return "too_large";
  return "storage_unavailable";
}

async function prepareScreenshotAttachment(supabaseAdmin, screenshot, reportId) {
  if (!screenshot?.dataUrl) {
    return { screenshotUrl: null, storagePath: "", status: "" };
  }

  if (!supabaseAdmin) {
    return {
      screenshotUrl: null,
      storagePath: "",
      status: "skipped_admin_unavailable",
    };
  }

  try {
    return {
      ...(await uploadScreenshot(supabaseAdmin, screenshot, reportId)),
      status: "uploaded",
    };
  } catch (error) {
    const status = `skipped_${getScreenshotFailureCode(error)}`;
    console.warn("[TALY_BUG_REPORT] Screenshot skipped; report will still be saved.", {
      status,
      message: error?.message || "unknown",
    });
    return { screenshotUrl: null, storagePath: "", status };
  }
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

async function sendInternalBugEmail(report, req) {
  const recipient = String(process.env.BUG_REPORT_CONTACT_EMAIL || process.env.SUPPORT_CONTACT_EMAIL || process.env.ADMIN_CONTACT_EMAIL || "").trim();
  const mail = getMailTransport();
  if (!recipient || !mail) {
    console.warn("[TALY_BUG_REPORT] Internal email skipped because mail is not configured.");
    return false;
  }

  const text = [
    "TALY Bug Report",
    "",
    `Report ID: ${report.id}`,
    `Route: ${report.route || "Not provided"}`,
    `Priority: ${report.priority}`,
    `Status: ${report.status}`,
    `User ID: ${report.user_id || "Not provided"}`,
    `Contact: ${report.contact_email || "Not provided"}`,
    `User agent: ${report.user_agent || getRequestUserAgent(req) || "Not provided"}`,
    `Screenshot: ${report.screenshot_url || "Not provided"}`,
    "",
    "What happened:",
    report.issue_summary,
    "",
    "Trying to do:",
    report.expected_action,
    "",
    "Steps:",
    report.steps_to_reproduce || "Not provided",
  ].join("\n");

  await mail.transporter.sendMail({
    from: mail.from,
    to: recipient,
    replyTo: report.contact_email || undefined,
    subject: `[TALY Bug] ${report.issue_summary.slice(0, 90)}`,
    text,
  });

  return true;
}

async function createBugReport(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: BUG_REPORT_ERROR });
    return;
  }

  try {
    enforceRateLimit(req);
    const body = await readJsonBody(req);
    const parsed = bugReportSchema.parse({
      ...body,
      includeDiagnostics: Boolean(body?.includeDiagnostics),
    });
    const user = await resolveOptionalUser(req);
    const supabaseAdmin = getOptionalSupabaseAdminClient();
    const supabase = getBugReportInsertClient(supabaseAdmin);
    const reportId = crypto.randomUUID();
    const diagnostics = parsed.includeDiagnostics ? sanitizeDiagnostics(parsed.diagnostics || {}) : null;
    const { screenshotUrl, storagePath, status: screenshotStatus } = await prepareScreenshotAttachment(
      supabaseAdmin,
      parsed.screenshot,
      reportId,
    );
    const reportDiagnostics =
      diagnostics || storagePath || screenshotStatus
        ? {
            ...(diagnostics || {}),
            ...(storagePath ? { screenshot_path: storagePath } : {}),
            ...(screenshotStatus && screenshotStatus !== "uploaded" ? { screenshot_status: screenshotStatus } : {}),
          }
        : null;
    const report = {
      id: reportId,
      user_id: user?.id || null,
      contact_email: parsed.contactEmail || user?.email || null,
      route: parsed.route || diagnostics?.route || "",
      issue_summary: parsed.issueSummary,
      expected_action: parsed.expectedAction,
      steps_to_reproduce: parsed.stepsToReproduce || "",
      diagnostics: reportDiagnostics,
      screenshot_url: screenshotUrl,
      status: "new",
      priority: "normal",
      source: parsed.source || "web",
      app_version: diagnostics?.appVersion || "",
      user_agent: parsed.deviceInfo || diagnostics?.userAgent || getRequestUserAgent(req) || "",
    };

    let savedReport = report;
    let storageStatus = "saved";

    try {
      const { data, error } = await supabase.from("bug_reports").insert(report).select("*").single();
      if (error) {
        throw error;
      }
      savedReport = data || report;
    } catch (storageError) {
      storageStatus = isSupabaseRequestTimeoutError(storageError) ? "storage_timeout" : "storage_unavailable";
      console.error("[TALY_BUG_REPORT] Storage failed; report accepted via fallback.", {
        reportId,
        status: storageStatus,
        message: storageError?.message || "unknown",
      });
    }

    await sendInternalBugEmail(savedReport, req).catch((error) => {
      console.error("[TALY_BUG_REPORT] Internal email failed.", { message: error?.message || "unknown" });
    });

    sendJson(res, 200, { ok: true, message: BUG_REPORT_SUCCESS, storageStatus });
  } catch (error) {
    console.error("[TALY_BUG_REPORT] Submission failed.", {
      message: error?.message || "unknown",
      name: error?.name || "Error",
    });

    if (error instanceof z.ZodError || /screenshot/.test(String(error?.message || ""))) {
      sendJson(res, 400, { error: BUG_REPORT_ERROR });
      return;
    }

    if (["rapid_submission", "rate_limited"].includes(error?.message)) {
      sendJson(res, 429, { error: BUG_REPORT_ERROR });
      return;
    }

    sendJson(res, 500, { error: BUG_REPORT_ERROR });
  }
}

async function signScreenshotUrls(supabase, reports) {
  return Promise.all(
    reports.map(async (report) => {
      const storagePath = report?.diagnostics?.screenshot_path || "";
      if (!storagePath) {
        return report;
      }

      const { data } = await supabase.storage.from(BUG_SCREENSHOT_BUCKET).createSignedUrl(storagePath, 60 * 60);
      return { ...report, screenshot_url: data?.signedUrl || report.screenshot_url || "" };
    }),
  );
}

async function adminBugReports(req, res) {
  try {
    await requireAdminAuditToken(req);
    const supabase = getSupabaseAdminClient();

    if (req.method === "GET") {
      const { data, error } = await supabase
        .from("bug_reports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) {
        throw error;
      }

      const reports = await signScreenshotUrls(supabase, data || []);
      sendJson(res, 200, { reports });
      return;
    }

    if (req.method === "PATCH") {
      const body = await readJsonBody(req);
      const id = sanitizeText(body?.id || "", 80, false);
      const patch = {};
      if (["new", "investigating", "fixed", "closed"].includes(body?.status)) patch.status = body.status;
      if (["low", "normal", "high", "urgent"].includes(body?.priority)) patch.priority = body.priority;
      if (typeof body?.notes === "string") patch.notes = sanitizeText(body.notes, 3000, true);

      if (!id || Object.keys(patch).length === 0) {
        sendJson(res, 400, { error: "Unable to update report." });
        return;
      }

      const { data, error } = await supabase.from("bug_reports").update(patch).eq("id", id).select("*").single();
      if (error) {
        throw error;
      }

      sendJson(res, 200, { report: data });
      return;
    }

    sendJson(res, 405, { error: "Method not allowed." });
  } catch (error) {
    console.error("[TALY_BUG_REPORT_ADMIN] Request failed.", { message: error?.message || "unknown" });
    if (isMissingSupabaseResource(error)) {
      sendJson(res, 500, { error: "Bug report storage is not ready." });
      return;
    }
    sendJson(res, error?.statusCode || 500, { error: "Admin authorization required." });
  }
}

export async function bugReportHandler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  await createBugReport(req, res);
}

export async function adminBugReportsHandler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  await adminBugReports(req, res);
}
