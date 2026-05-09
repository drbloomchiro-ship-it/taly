import nodemailer from "nodemailer";
import { z } from "zod";

import { getRequestIpAddress, getRequestUserAgent } from "./legal.js";
import { readJsonBody, sendJson } from "./stripe.js";

const SUCCESS_MESSAGE = "Your request has been submitted.";
const ERROR_MESSAGE = "We couldn’t submit your request right now. Please try again.";
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MIN_SUBMISSION_GAP_MS = 15 * 1000;
const MAX_SUBMISSIONS_PER_WINDOW = 4;
const MAX_SOURCE_PAGE_LENGTH = 500;
const rateLimitStore = new Map();

const emailField = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .email();

const optionalShortText = (maxLength = 160) =>
  z.preprocess((value) => sanitizeText(value, { maxLength }), z.string().max(maxLength).optional());

const requiredShortText = (maxLength = 160) =>
  z.preprocess((value) => sanitizeText(value, { maxLength }), z.string().min(1).max(maxLength));

const requiredLongText = (maxLength = 2000) =>
  z.preprocess((value) => sanitizeText(value, { maxLength, multiline: true }), z.string().min(1).max(maxLength));

const optionalLongText = (maxLength = 2000) =>
  z.preprocess((value) => sanitizeText(value, { maxLength, multiline: true }), z.string().max(maxLength).optional());

const checkboxField = z.boolean().refine(Boolean);

export const dmcaNoticeSchema = z.object({
  fullName: requiredShortText(160),
  companyOrRightsHolder: optionalShortText(160),
  email: z.preprocess((value) => sanitizeText(value, { maxLength: 160 }), emailField),
  phone: optionalShortText(40),
  copyrightedWorkDescription: requiredLongText(3000),
  infringingUrl: requiredLongText(1000),
  additionalDetails: optionalLongText(2500),
  goodFaithCheckbox: checkboxField,
  perjuryCheckbox: checkboxField,
  signature: requiredShortText(160),
  honeypot: optionalShortText(200),
  sourcePage: optionalShortText(MAX_SOURCE_PAGE_LENGTH),
  turnstileToken: optionalShortText(2000),
});

export const dmcaCounterNoticeSchema = z.object({
  fullName: requiredShortText(160),
  email: z.preprocess((value) => sanitizeText(value, { maxLength: 160 }), emailField),
  phone: optionalShortText(40),
  removedContentUrl: requiredLongText(1000),
  explanation: requiredLongText(3000),
  consentToJurisdictionCheckbox: checkboxField,
  perjuryCheckbox: checkboxField,
  signature: requiredShortText(160),
  honeypot: optionalShortText(200),
  sourcePage: optionalShortText(MAX_SOURCE_PAGE_LENGTH),
  turnstileToken: optionalShortText(2000),
});

export const privacyRequestSchema = z.object({
  fullName: requiredShortText(160),
  email: z.preprocess((value) => sanitizeText(value, { maxLength: 160 }), emailField),
  requestType: z.enum([
    "Access my data",
    "Delete my data",
    "Delete my account",
    "Update my account information",
    "Other",
  ]),
  username: optionalShortText(80),
  details: requiredLongText(3000),
  acknowledgementCheckbox: checkboxField,
  honeypot: optionalShortText(200),
  sourcePage: optionalShortText(MAX_SOURCE_PAGE_LENGTH),
  turnstileToken: optionalShortText(2000),
});

export const generalContactSchema = z.object({
  fullName: requiredShortText(160),
  email: z.preprocess((value) => sanitizeText(value, { maxLength: 160 }), emailField),
  subject: requiredShortText(200),
  message: requiredLongText(3000),
  honeypot: optionalShortText(200),
  sourcePage: optionalShortText(MAX_SOURCE_PAGE_LENGTH),
  turnstileToken: optionalShortText(2000),
});

function sanitizeText(value, { maxLength = 500, multiline = false } = {}) {
  const normalized = String(value ?? "")
    .replace(/\0/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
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

function normalizeBoolean(value) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "on" || normalized === "1" || normalized === "yes";
  }

  return Boolean(value);
}

function getConfiguredRecipient(options = {}) {
  const adminFallback = String(process.env.ADMIN_CONTACT_EMAIL || "").trim();
  const envKeys = [
    ...(Array.isArray(options.destinationEnvKeys) ? options.destinationEnvKeys : []),
    options.destinationEnvKey,
  ].filter(Boolean);
  const specific = envKeys.map((envKey) => String(process.env[envKey] || "").trim()).find(Boolean);
  return specific || adminFallback;
}

function getMailTransport() {
  const host = String(process.env.SMTP_HOST || "").trim();
  const port = Number.parseInt(String(process.env.SMTP_PORT || "").trim(), 10);
  const user = String(process.env.SMTP_USER || "").trim();
  const pass = String(process.env.SMTP_PASS || "").trim();
  const from = String(process.env.SMTP_FROM || "").trim();

  if (!host || !Number.isFinite(port) || !user || !pass || !from) {
    throw new Error("Secure mail transport is not configured.");
  }

  return {
    transporter: nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: {
        user,
        pass,
      },
    }),
    from: getBrandedSender(from),
  };
}

function getBrandedSender(from) {
  if (/[<]/.test(from) || /\bTALY\b/i.test(from)) {
    return from;
  }

  return `TALY <${from}>`;
}

function enforceRateLimit(endpointKey, ipAddress) {
  const now = Date.now();
  const rateKey = `${endpointKey}:${ipAddress || "unknown"}`;
  const currentEntries = rateLimitStore.get(rateKey) || [];
  const windowEntries = currentEntries.filter((timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS);

  if (windowEntries.length > 0 && now - windowEntries[windowEntries.length - 1] < MIN_SUBMISSION_GAP_MS) {
    throw new Error("rapid_submission");
  }

  if (windowEntries.length >= MAX_SUBMISSIONS_PER_WINDOW) {
    throw new Error("rate_limited");
  }

  windowEntries.push(now);
  rateLimitStore.set(rateKey, windowEntries);
}

function formatField(label, value) {
  const normalizedValue = String(value ?? "").trim();
  return `${label}: ${normalizedValue || "Not provided"}`;
}

function buildEmailBody({
  heading,
  fields,
  ipAddress,
  userAgent,
  sourcePage,
  timestamp,
}) {
  return [
    heading,
    "",
    ...fields,
    "",
    "Request Metadata",
    "----------------",
    formatField("IP address", ipAddress),
    formatField("User agent", userAgent),
    formatField("Timestamp", timestamp),
    formatField("Source page", sourcePage),
  ].join("\n");
}

function buildConfirmationEmailBody({ teamLabel, submittedSubject }) {
  const reviewTeam = teamLabel || "the correct TALY team";
  const subjectLine = String(submittedSubject || "").trim();

  return [
    "TALY received your request.",
    "",
    `${reviewTeam} will review it and route it to the right place if needed.`,
    "",
    subjectLine ? `Request subject: ${subjectLine}` : "",
    "",
    "For urgent safety issues, use in-app reporting where available.",
    "",
    "TALY",
  ]
    .filter((line, index, lines) => line || lines[index - 1] !== "")
    .join("\n");
}

export async function submitSecureLegalRequest(req, res, options) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: ERROR_MESSAGE });
    return;
  }

  try {
    const rawBody = await readJsonBody(req);
    const sanitizedBody = {
      ...rawBody,
      honeypot: sanitizeText(rawBody?.honeypot, { maxLength: 200 }),
      sourcePage: sanitizeText(rawBody?.sourcePage, { maxLength: MAX_SOURCE_PAGE_LENGTH }),
      turnstileToken: sanitizeText(rawBody?.turnstileToken, { maxLength: 2000 }),
      goodFaithCheckbox: normalizeBoolean(rawBody?.goodFaithCheckbox),
      perjuryCheckbox: normalizeBoolean(rawBody?.perjuryCheckbox),
      consentToJurisdictionCheckbox: normalizeBoolean(rawBody?.consentToJurisdictionCheckbox),
      acknowledgementCheckbox: normalizeBoolean(rawBody?.acknowledgementCheckbox),
    };

    if (sanitizedBody.honeypot) {
      sendJson(res, 400, { error: ERROR_MESSAGE });
      return;
    }

    const parsed = options.schema.parse(sanitizedBody);
    const ipAddress = sanitizeText(getRequestIpAddress(req), { maxLength: 200 });
    const userAgent = sanitizeText(getRequestUserAgent(req), { maxLength: 500 });
    enforceRateLimit(options.endpointKey, ipAddress);

    const recipient = getConfiguredRecipient(options);
    if (!recipient) {
      throw new Error("missing_recipient");
    }

    const { transporter, from } = options.mailTransport || getMailTransport();
    const timestamp = new Date().toISOString();
    const text = buildEmailBody({
      heading: options.heading,
      fields: options.buildFields(parsed),
      ipAddress,
      userAgent,
      sourcePage: parsed.sourcePage,
      timestamp,
    });

    await transporter.sendMail({
      from,
      to: recipient,
      replyTo: parsed.email,
      subject: options.subject,
      text,
    });

    await transporter.sendMail({
      from,
      to: parsed.email,
      subject: "TALY received your request",
      text: buildConfirmationEmailBody({
        teamLabel: options.teamLabel,
        submittedSubject: parsed.subject || parsed.requestType,
      }),
    });

    sendJson(res, 200, { message: SUCCESS_MESSAGE });
  } catch (error) {
    console.error("secure_contact_submission_failed", {
      endpointKey: options?.endpointKey || "unknown",
      message: error?.message || "unknown_error",
      name: error?.name || "Error",
    });

    if (error instanceof z.ZodError) {
      sendJson(res, 400, { error: ERROR_MESSAGE });
      return;
    }

    if (error?.message === "rate_limited" || error?.message === "rapid_submission") {
      sendJson(res, 429, { error: ERROR_MESSAGE });
      return;
    }

    sendJson(res, 500, { error: ERROR_MESSAGE });
  }
}
