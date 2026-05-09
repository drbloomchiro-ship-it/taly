import crypto from "node:crypto";

import {
  ensurePublicUserRowAdmin,
  getSupabaseAdminClient,
  isMissingSupabaseResource,
  resolveAuthenticatedUserFromRequest,
  resolveAuthenticatedUserIdFromRequest,
} from "./supabase-admin.js";
import { sendJson } from "./stripe.js";
import {
  AGREEMENT_VERSION,
  CREATOR_AGREEMENT_ACCEPTANCE_EVENT,
  CREATOR_AGREEMENT_SIGNATURE_METHOD,
  VIRTUAL_ITEMS_COINS_POLICY_VERSION,
} from "../../src/creatorAgreementConfig.js";
import { LEGAL_ACCEPTANCE_CHECKBOX_LABEL, LEGAL_ACCEPTANCE_ESIGN_NOTICE, LEGAL_DOCUMENTS, getLegalDocumentSnapshot } from "../../src/legalDocuments.js";

const LEGAL_DOCUMENT_VERSION_CACHE_TTL_MS = 30 * 60 * 1000;
const seededLegalDocumentVersionsCache = new Map();
const seededLegalDocumentVersionsInFlight = new Map();

function createSha256Hash(value) {
  return crypto.createHash("sha256").update(String(value || ""), "utf8").digest("hex");
}

function normalizeOrigin(origin = "") {
  const trimmed = String(origin || "").trim();
  if (!trimmed) {
    return "";
  }

  try {
    const url = new URL(trimmed);
    if (/\.vercel\.app$/i.test(url.hostname) || /(^|\.)talyvote\.com$/i.test(url.hostname)) {
      return "https://www.talyvote.com";
    }
    return url.origin.replace(/\/$/, "");
  } catch {
    return trimmed.replace(/\/$/, "");
  }
}

function resolvePublishedUrl(origin, publishedUrl) {
  const normalizedOrigin = normalizeOrigin(origin) || "https://www.talyvote.com";
  return new URL(String(publishedUrl || "/"), `${normalizedOrigin}/`).toString();
}

function getForwardedHeader(req, key) {
  return String(req?.headers?.[key] || "").trim();
}

export function getRequestIpAddress(req) {
  const forwardedFor = getForwardedHeader(req, "x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }

  return (
    getForwardedHeader(req, "x-real-ip") ||
    getForwardedHeader(req, "cf-connecting-ip") ||
    String(req?.socket?.remoteAddress || "").trim()
  );
}

export function getRequestUserAgent(req) {
  return String(req?.headers?.["user-agent"] || "").trim();
}

export function getRequestCountry(req) {
  return (
    getForwardedHeader(req, "x-vercel-ip-country") ||
    getForwardedHeader(req, "cf-ipcountry") ||
    getForwardedHeader(req, "x-country-code") ||
    ""
  );
}

export function buildCurrentLegalDocuments(origin = "https://www.talyvote.com") {
  return Object.values(LEGAL_DOCUMENTS).map((document) => {
    const archivedMarkdown = getLegalDocumentSnapshot(document.documentType);
    return {
      id: `${document.documentType}:${document.version}`,
      document_type: document.documentType,
      version: document.version,
      content_hash: createSha256Hash(archivedMarkdown),
      effective_at: LEGAL_DOCUMENTS.terms.version === document.version ? "2026-04-19T00:00:00.000Z" : "2026-04-19T00:00:00.000Z",
      archived_markdown: archivedMarkdown,
      published_url: resolvePublishedUrl(origin, document.publishedUrl),
      created_at: "2026-04-19T00:00:00.000Z",
      title: document.title,
    };
  });
}

export function buildCurrentLegalDocumentSignature(currentDocuments = []) {
  return currentDocuments
    .filter((document) => document?.document_type && document?.version)
    .map((document) => `${String(document.document_type).trim()}:${String(document.version).trim()}`)
    .sort()
    .join("|");
}

function parseTimestampMs(value = "") {
  const timestamp = Date.parse(String(value || ""));
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function getCurrentLegalDocumentsEffectiveAtMs(currentDocuments = []) {
  return currentDocuments.reduce((latestTimestamp, document) => {
    const timestamp = parseTimestampMs(document?.effective_at || document?.created_at);
    if (!timestamp) {
      return latestTimestamp;
    }

    return Math.max(latestTimestamp, timestamp);
  }, 0);
}

export function hasAcceptedCurrentLegalDocuments({
  latestAcceptance = null,
  userRow = null,
  currentDocuments = [],
} = {}) {
  const termsDocument = currentDocuments.find((document) => document.document_type === "terms");
  const privacyDocument = currentDocuments.find((document) => document.document_type === "privacy");
  const currentTermsVersion = String(termsDocument?.version || "").trim();
  const currentPrivacyVersion = String(privacyDocument?.version || "").trim();
  const currentDocumentSignature = buildCurrentLegalDocumentSignature(currentDocuments);
  const currentEffectiveAtMs = getCurrentLegalDocumentsEffectiveAtMs(currentDocuments);
  const sources = [
    latestAcceptance
      ? {
          accepted: Boolean(latestAcceptance.agreed_to_terms) || Boolean(latestAcceptance.id),
          version: String(latestAcceptance.terms_version || "").trim(),
          privacyVersion: String(latestAcceptance.privacy_version || "").trim(),
          acceptedAt: latestAcceptance.accepted_at_utc || latestAcceptance.created_at,
        }
      : null,
    userRow
      ? {
          accepted: Boolean(userRow.has_accepted_terms),
          version: String(userRow.accepted_terms_version || "").trim(),
          acceptedAt: userRow.accepted_terms_at || userRow.created_at,
        }
      : null,
  ].filter(Boolean);

  return sources.some((source) => {
    if (!source.accepted) {
      return false;
    }

    if (source.version && source.version === currentDocumentSignature) {
      return true;
    }

    if (
      source.version &&
      source.version === currentTermsVersion &&
      source.privacyVersion &&
      source.privacyVersion === currentPrivacyVersion
    ) {
      return true;
    }

    const acceptedAtMs = parseTimestampMs(source.acceptedAt);
    const acceptedAfterCurrentDocuments =
      Boolean(acceptedAtMs) && (!currentEffectiveAtMs || acceptedAtMs >= currentEffectiveAtMs);

    if (source.version && source.version === currentTermsVersion) {
      return acceptedAfterCurrentDocuments;
    }

    if (!source.version) {
      return acceptedAfterCurrentDocuments;
    }

    return false;
  });
}

function buildLegalDocumentVersionCacheKey(origin, currentDocuments = []) {
  const normalizedOrigin = normalizeOrigin(origin) || "https://www.talyvote.com";
  const documentSignature = currentDocuments
    .map((document) => `${document.id}:${document.content_hash}`)
    .join("|");

  return `${normalizedOrigin}:${documentSignature}`;
}

export async function ensureCurrentLegalDocumentVersions(origin) {
  const supabase = getSupabaseAdminClient();
  const currentDocuments = buildCurrentLegalDocuments(origin);
  const cacheKey = buildLegalDocumentVersionCacheKey(origin, currentDocuments);
  const cachedSeed = seededLegalDocumentVersionsCache.get(cacheKey);
  const now = Date.now();

  if (cachedSeed && now - cachedSeed.seededAt < LEGAL_DOCUMENT_VERSION_CACHE_TTL_MS) {
    return currentDocuments;
  }

  const existingSeedPromise = seededLegalDocumentVersionsInFlight.get(cacheKey);
  if (existingSeedPromise) {
    await existingSeedPromise;
    return currentDocuments;
  }

  const seedPromise = (async () => {
    try {
      const { error } = await supabase.from("legal_document_versions").upsert(
        currentDocuments.map((document) => ({
          id: document.id,
          document_type: document.document_type,
          version: document.version,
          content_hash: document.content_hash,
          effective_at: document.effective_at,
          archived_html_or_markdown: document.archived_markdown,
          published_url: document.published_url,
          created_at: document.created_at,
        })),
        { onConflict: "id" },
      );

      if (error && !isMissingSupabaseResource(error)) {
        throw error;
      }
    } catch (error) {
      if (!isMissingSupabaseResource(error)) {
        throw error;
      }
    } finally {
      seededLegalDocumentVersionsInFlight.delete(cacheKey);
    }
  })();

  seededLegalDocumentVersionsInFlight.set(cacheKey, seedPromise);
  await seedPromise;
  seededLegalDocumentVersionsCache.set(cacheKey, {
    seededAt: now,
  });

  return currentDocuments;
}

async function findLatestAcceptance({ userId = "", email = "" } = {}) {
  const supabase = getSupabaseAdminClient();
  const normalizedUserId = String(userId || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (!normalizedUserId && !normalizedEmail) {
    return null;
  }

  let query = supabase
    .from("terms_acceptances")
    .select("*")
    .order("accepted_at_utc", { ascending: false })
    .limit(1);

  if (normalizedUserId) {
    query = query.eq("user_id", normalizedUserId);
  } else {
    query = query.eq("email", normalizedEmail);
  }

  const { data, error } = await query.maybeSingle();
  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return data || null;
}

async function findLatestUserConsent({ userId = "", email = "" } = {}) {
  const supabase = getSupabaseAdminClient();
  const normalizedUserId = String(userId || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (!normalizedUserId && !normalizedEmail) {
    return null;
  }

  let query = supabase
    .from("user_consents")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(1);

  if (normalizedUserId) {
    query = query.eq("user_id", normalizedUserId);
  } else {
    query = query.eq("email", normalizedEmail);
  }

  const { data, error } = await query.maybeSingle();
  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return data || null;
}

async function findUserRowByActor({ userId = "", email = "" } = {}) {
  const supabase = getSupabaseAdminClient();
  const normalizedUserId = String(userId || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (!normalizedUserId && !normalizedEmail) {
    return null;
  }

  let query = supabase.from("users").select("*").limit(1);

  if (normalizedUserId) {
    query = query.eq("id", normalizedUserId);
  } else {
    query = query.eq("email", normalizedEmail);
  }

  const { data, error } = await query.maybeSingle();
  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return data || null;
}

export async function getLegalAcceptanceStatus({ origin, userId = "", email = "" } = {}) {
  let currentDocuments;

  try {
    currentDocuments = await ensureCurrentLegalDocumentVersions(origin);
  } catch (error) {
    console.warn("[TALY_LEGAL] Falling back to bundled legal document versions", {
      userId: String(userId || "").trim() || null,
      emailProvided: Boolean(String(email || "").trim()),
      error: error instanceof Error ? error.message : "unknown_error",
    });
    currentDocuments = buildCurrentLegalDocuments(origin);
  }

  const termsDocument = currentDocuments.find((document) => document.document_type === "terms");
  const privacyDocument = currentDocuments.find((document) => document.document_type === "privacy");
  let latestAcceptance = null;
  let userRow = null;
  let statusUnavailable = false;

  try {
    latestAcceptance = await findLatestUserConsent({ userId, email });
    userRow = await findUserRowByActor({ userId, email });
  } catch (error) {
    if (!isMissingSupabaseResource(error)) {
      console.warn("[TALY_LEGAL] Unable to read current user legal status", {
        userId: String(userId || "").trim() || null,
        emailProvided: Boolean(String(email || "").trim()),
        error: error instanceof Error ? error.message : "unknown_error",
      });
      statusUnavailable = true;
    }
  }

  if (!latestAcceptance && !statusUnavailable) {
    try {
      latestAcceptance = await findLatestAcceptance({ userId, email });
    } catch (error) {
      if (!isMissingSupabaseResource(error)) {
        console.warn("[TALY_LEGAL] Unable to read legacy legal acceptance status", {
          userId: String(userId || "").trim() || null,
          emailProvided: Boolean(String(email || "").trim()),
          error: error instanceof Error ? error.message : "unknown_error",
        });
        statusUnavailable = true;
      }
    }
  }

  const currentTermsVersion = String(termsDocument?.version || "").trim();
  const currentLegalDocumentSignature = buildCurrentLegalDocumentSignature(currentDocuments);
  const acceptedCurrentTerms = hasAcceptedCurrentLegalDocuments({
    latestAcceptance,
    userRow,
    currentDocuments,
  });

  return {
    current_documents: currentDocuments,
    current_terms_version: currentTermsVersion || null,
    current_legal_document_signature: currentLegalDocumentSignature || null,
    latest_acceptance: latestAcceptance,
    acceptance_required: !acceptedCurrentTerms,
    checkbox_label_text: LEGAL_ACCEPTANCE_CHECKBOX_LABEL,
    esign_notice_text: LEGAL_ACCEPTANCE_ESIGN_NOTICE,
    user_has_accepted_terms: Boolean(userRow?.has_accepted_terms) && acceptedCurrentTerms,
    privacy_version: privacyDocument?.version || null,
    status_unavailable: statusUnavailable,
  };
}

async function findLatestCreatorAgreementAcceptance({ userId = "", email = "" } = {}) {
  const supabase = getSupabaseAdminClient();
  const normalizedUserId = String(userId || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (!normalizedUserId && !normalizedEmail) {
    return null;
  }

  let query = supabase
    .from("creator_agreement_acceptances")
    .select("*")
    .order("accepted_at_utc", { ascending: false })
    .limit(1);

  if (normalizedUserId) {
    query = query.eq("user_id", normalizedUserId);
  } else {
    query = query.eq("email", normalizedEmail);
  }

  const { data, error } = await query.maybeSingle();
  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return data || null;
}

async function getCreatorIdentitySnapshot(userId = "") {
  const normalizedUserId = String(userId || "").trim();
  if (!normalizedUserId) {
    return {
      username: null,
      display_name: null,
    };
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("users")
    .select("username, display_name")
    .eq("id", normalizedUserId)
    .maybeSingle();

  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return {
    username: sanitizeCreatorAgreementField(data?.username, 120) || null,
    display_name: sanitizeCreatorAgreementField(data?.display_name, 160) || null,
  };
}

export async function getCreatorAgreementStatus({ userId = "", email = "", origin = "https://www.talyvote.com" } = {}) {
  const latestAcceptance = await findLatestCreatorAgreementAcceptance({ userId, email });

  return {
    agreement_version: AGREEMENT_VERSION,
    agreement_url: resolvePublishedUrl(origin, "/terms/creator-agreement"),
    latest_acceptance: latestAcceptance,
    acceptance_required:
      !latestAcceptance || String(latestAcceptance.agreement_version || "").trim() !== AGREEMENT_VERSION,
    event_type: CREATOR_AGREEMENT_ACCEPTANCE_EVENT,
  };
}

function isProductionRuntime() {
  return (
    String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "production" ||
    String(process.env.NODE_ENV || "").trim().toLowerCase() === "production"
  );
}

function readAdminAuditToken() {
  return String(process.env.TALY_ADMIN_AUDIT_TOKEN || "").trim();
}

function normalizeAdminRoles(value) {
  if (Array.isArray(value)) {
    return value.flatMap(normalizeAdminRoles);
  }

  return String(value || "")
    .split(/[,\s]+/)
    .map((role) => role.trim().toLowerCase())
    .filter(Boolean);
}

function hasAdminClaim(user) {
  const appMetadata = user?.app_metadata && typeof user.app_metadata === "object" ? user.app_metadata : {};
  const userMetadata = user?.user_metadata && typeof user.user_metadata === "object" ? user.user_metadata : {};
  const roles = new Set([
    ...normalizeAdminRoles(appMetadata.role),
    ...normalizeAdminRoles(appMetadata.roles),
    ...normalizeAdminRoles(appMetadata.taly_role),
    ...normalizeAdminRoles(appMetadata.taly_roles),
    ...normalizeAdminRoles(userMetadata.taly_role),
    ...normalizeAdminRoles(userMetadata.taly_roles),
  ]);

  return (
    appMetadata.is_admin === true ||
    appMetadata.taly_admin === true ||
    userMetadata.taly_admin === true ||
    roles.has("admin") ||
    roles.has("taly_admin") ||
    roles.has("support_admin")
  );
}

function assertAdminAuthorizationError() {
  const error = new Error("Admin authorization required.");
  error.statusCode = 401;
  throw error;
}

export async function requireAdminAuditToken(req) {
  try {
    const user = await resolveAuthenticatedUserFromRequest(req);
    if (hasAdminClaim(user)) {
      return user;
    }
  } catch {}

  const configuredToken = readAdminAuditToken();
  const legacyAdminTokenAllowed =
    !isProductionRuntime() || String(process.env.TALY_ALLOW_LEGACY_ADMIN_TOKEN || "").trim().toLowerCase() === "true";

  if (!configuredToken || !legacyAdminTokenAllowed) {
    assertAdminAuthorizationError();
  }

  const providedToken = String(req?.headers?.["x-taly-admin-token"] || "").trim();
  if (!providedToken || providedToken !== configuredToken) {
    assertAdminAuthorizationError();
  }

  return { id: "legacy-admin-token", app_metadata: { taly_admin: true } };
}

export async function resolveAcceptanceActor(req, body = {}, options = {}) {
  const providedUserId = String(options?.actor?.user_id || options?.actor?.userId || "").trim();
  const providedEmail = String(options?.actor?.email || "").trim().toLowerCase();
  if (providedUserId || providedEmail) {
    return {
      user_id: providedUserId || null,
      email: providedEmail || null,
    };
  }

  let resolvedUserId = "";

  if (!options.skipAuthResolve) {
    try {
      resolvedUserId = await resolveAuthenticatedUserIdFromRequest(req, options.authOptions || {});
    } catch {}
  }

  const email =
    String(body?.email || "").trim().toLowerCase() ||
    String(body?.user_email || "").trim().toLowerCase();
  const bodyUserId = String(body?.user_id || "").trim();

  return {
    user_id: resolvedUserId || bodyUserId || null,
    email: email || null,
  };
}

export async function insertTermsAcceptance(
  req,
  body = {},
  { origin = "https://www.talyvote.com", actor = null, skipAuthResolve = false, authOptions = null } = {},
) {
  const supabase = getSupabaseAdminClient();
  const resolvedActor = await resolveAcceptanceActor(req, body, {
    actor,
    skipAuthResolve,
    authOptions,
  });
  let currentDocuments;

  try {
    currentDocuments = await ensureCurrentLegalDocumentVersions(origin);
  } catch (error) {
    console.warn("[TALY_LEGAL] Recording acceptance with bundled legal document versions", {
      userId: String(resolvedActor.user_id || "").trim() || null,
      emailProvided: Boolean(String(resolvedActor.email || "").trim()),
      error: error instanceof Error ? error.message : "unknown_error",
    });
    currentDocuments = buildCurrentLegalDocuments(origin);
  }
  const termsDocument = currentDocuments.find((document) => document.document_type === "terms");
  const privacyDocument = currentDocuments.find((document) => document.document_type === "privacy");
  const checkboxValue = Boolean(body?.checkbox_value);
  const buttonLabel = String(body?.button_clicked || body?.button_label || "").trim();
  const context = String(body?.context || "").trim();
  const path = String(body?.path || "").trim();

  if (!checkboxValue) {
    throw new Error("The TALY agreement checkbox must be checked before continuing.");
  }

  if (!buttonLabel) {
    throw new Error("The acceptance record requires the exact button label that was clicked.");
  }

  if (!context) {
    throw new Error("The acceptance record requires an action context.");
  }

  if (!path) {
    throw new Error("The acceptance record requires the exact path where acceptance occurred.");
  }

  const acceptedAt = new Date().toISOString();
  const termsVersion = termsDocument?.version || null;
  const privacyVersion = privacyDocument?.version || null;
  const legalDocumentSignature = buildCurrentLegalDocumentSignature(currentDocuments) || termsVersion;
  const insertPayload = {
    id: typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `taly-user-consent-${Date.now()}`,
    user_id: resolvedActor.user_id,
    email: resolvedActor.email,
    agreed_to_terms: true,
    terms_version: legalDocumentSignature,
    ip_address: getRequestIpAddress(req) || null,
    user_agent: getRequestUserAgent(req) || null,
    created_at: acceptedAt,
  };

  const { data, error } = await supabase.from("user_consents").insert(insertPayload).select("*").single();
  if (error) {
    if (!isMissingSupabaseResource(error)) {
      throw error;
    }
  }

  if (resolvedActor.user_id) {
    const existingUserRow = await ensurePublicUserRowAdmin(resolvedActor.user_id);
    const { error: userUpdateError } = await supabase.from("users").upsert(
      {
        id: resolvedActor.user_id,
        email: resolvedActor.email || existingUserRow?.email || null,
        display_name: existingUserRow?.display_name || "TALY User",
        username: existingUserRow?.username || null,
        avatar_url: existingUserRow?.avatar_url || null,
        created_at: existingUserRow?.created_at || acceptedAt,
        has_accepted_terms: true,
        accepted_terms_version: legalDocumentSignature,
      },
      { onConflict: "id" },
    );

    if (userUpdateError && !isMissingSupabaseResource(userUpdateError)) {
      throw userUpdateError;
    }
  }

  return {
    acceptance: {
      ...(data || insertPayload),
      accepted_at_utc: acceptedAt,
      context,
      path,
      session_id: String(body?.session_id || "").trim() || null,
      checkbox_value: true,
      checkbox_label_text: LEGAL_ACCEPTANCE_CHECKBOX_LABEL,
      esign_notice_text: LEGAL_ACCEPTANCE_ESIGN_NOTICE,
      button_clicked: buttonLabel,
      button_label: buttonLabel,
      locale: String(body?.locale || "").trim() || null,
      platform: String(body?.platform || "").trim() || null,
      legal_document_signature: legalDocumentSignature,
      terms_document_version: termsVersion,
      privacy_version: privacyVersion,
      terms_hash: termsDocument?.content_hash || null,
      privacy_hash: privacyDocument?.content_hash || null,
    },
    current_documents: currentDocuments,
  };
}

function sanitizeCreatorAgreementField(value, maxLength = 255) {
  return String(value || "").replace(/\0/g, "").trim().slice(0, maxLength);
}

function isDuplicateRecordError(error) {
  const message = String(error?.message || error?.details || "").toLowerCase();
  return message.includes("duplicate key") || message.includes("unique");
}

function normalizeCreatorAgreementReviewMethod(reviewMethod = "", viewFullAgreementClicked = false) {
  if (viewFullAgreementClicked) {
    return "view_full_agreement";
  }

  const normalized = sanitizeCreatorAgreementField(reviewMethod, 80).toLowerCase();
  if (normalized === "view_full_agreement") {
    return "view_full_agreement";
  }

  return "scroll";
}

export async function insertCreatorAgreementAcceptance(req, body = {}, { origin = "https://www.talyvote.com" } = {}) {
  const supabase = getSupabaseAdminClient();
  const actor = await resolveAcceptanceActor(req, body);
  const resolvedUserId = String(actor.user_id || "").trim();
  const checkboxValue = Boolean(body?.checkbox_value);
  const fullName = sanitizeCreatorAgreementField(body?.full_name, 160);
  const buttonLabel = sanitizeCreatorAgreementField(body?.button_clicked || body?.button_label || "", 120);
  const context = sanitizeCreatorAgreementField(body?.context, 120);
  const path = sanitizeCreatorAgreementField(body?.path, 240);
  const reviewCompleted = Boolean(body?.review_completed);
  const reviewMethod = sanitizeCreatorAgreementField(body?.review_method, 80);
  const viewFullAgreementClicked = Boolean(body?.view_full_agreement_clicked);
  const electronicSignatureMethod = sanitizeCreatorAgreementField(
    body?.electronic_signature_method || CREATOR_AGREEMENT_SIGNATURE_METHOD,
    80,
  );
  const termsVersion = sanitizeCreatorAgreementField(LEGAL_DOCUMENTS?.terms?.version, 80) || null;
  const privacyVersion = sanitizeCreatorAgreementField(LEGAL_DOCUMENTS?.privacy?.version, 80) || null;
  const coinsPolicyVersion = sanitizeCreatorAgreementField(VIRTUAL_ITEMS_COINS_POLICY_VERSION, 80) || null;

  if (!resolvedUserId) {
    throw new Error("You must be signed in to accept the creator agreement.");
  }

  if (!fullName) {
    throw new Error("The creator agreement requires your full legal name.");
  }

  if (fullName.split(/\s+/).filter(Boolean).length < 1 || fullName.length < 2) {
    throw new Error("The creator agreement requires a valid full legal name.");
  }

  if (!checkboxValue) {
    throw new Error("The creator agreement checkbox must be checked before continuing.");
  }

  const normalizedReviewMethod = normalizeCreatorAgreementReviewMethod(reviewMethod, viewFullAgreementClicked);
  const validReviewMethod =
    viewFullAgreementClicked ||
    normalizedReviewMethod === "scroll" ||
    normalizedReviewMethod === "view_full_agreement";

  if (!reviewCompleted || !validReviewMethod) {
    throw new Error("You must review the creator agreement before signing.");
  }

  if (!buttonLabel || !context || !path) {
    throw new Error("The creator agreement acceptance record is incomplete.");
  }

  if (electronicSignatureMethod !== CREATOR_AGREEMENT_SIGNATURE_METHOD) {
    throw new Error("The creator agreement signature method is invalid.");
  }

  const existingAcceptance = await findLatestCreatorAgreementAcceptance({
    userId: resolvedUserId,
    email: actor.email || "",
  });

  if (existingAcceptance && String(existingAcceptance.agreement_version || "").trim() === AGREEMENT_VERSION) {
    return {
      acceptance: existingAcceptance,
      agreement_version: AGREEMENT_VERSION,
      event_type: CREATOR_AGREEMENT_ACCEPTANCE_EVENT,
      agreement_url: resolvePublishedUrl(origin, "/terms/creator-agreement"),
      acceptance_required: false,
    };
  }

  const acceptedAtUtc = new Date().toISOString();
  const ensuredUserRow = await ensurePublicUserRowAdmin(resolvedUserId);
  const identitySnapshot = {
    username: sanitizeCreatorAgreementField(ensuredUserRow?.username, 120) || null,
    display_name: sanitizeCreatorAgreementField(ensuredUserRow?.display_name, 160) || null,
  };
  const metadataJson = {
    agreement_url: resolvePublishedUrl(origin, "/terms/creator-agreement"),
    button_clicked: buttonLabel,
    checkbox_value: true,
    context,
    electronic_signature_method: electronicSignatureMethod,
    linked_documents: {
      creator_agreement_version: AGREEMENT_VERSION,
      terms_version: termsVersion,
      privacy_version: privacyVersion,
      coins_policy_version: coinsPolicyVersion,
    },
    locale: sanitizeCreatorAgreementField(body?.locale, 80) || null,
    platform: sanitizeCreatorAgreementField(body?.platform, 40) || null,
    review_completed: true,
    review_method: viewFullAgreementClicked ? "view_full_agreement" : normalizedReviewMethod || "summary",
    session_id: sanitizeCreatorAgreementField(body?.session_id, 120) || null,
    source_route: path,
    typed_name_present: Boolean(fullName),
    username_snapshot: identitySnapshot.username,
    display_name_snapshot: identitySnapshot.display_name,
    view_full_agreement_clicked: viewFullAgreementClicked,
  };
  const insertPayload = {
    id: typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `taly-creator-agreement-${Date.now()}`,
    user_id: resolvedUserId,
    email: actor.email,
    username: identitySnapshot.username,
    display_name: identitySnapshot.display_name,
    full_name: fullName,
    agreement_version: AGREEMENT_VERSION,
    accepted_at_utc: acceptedAtUtc,
    ip_address: getRequestIpAddress(req) || null,
    user_agent: getRequestUserAgent(req) || null,
    country: getRequestCountry(req) || null,
    session_id: metadataJson.session_id,
    context,
    path,
    source_route: path,
    checkbox_value: true,
    button_clicked: buttonLabel,
    acceptance_event_name: CREATOR_AGREEMENT_ACCEPTANCE_EVENT,
    electronic_signature_method: electronicSignatureMethod,
    typed_name_present: true,
    review_completed: true,
    review_method: metadataJson.review_method,
    locale: metadataJson.locale,
    platform: metadataJson.platform,
    metadata_json: metadataJson,
    created_at: acceptedAtUtc,
  };

  if (process.env.NODE_ENV !== "production") {
    console.info("[TALY_CREATOR_AGREEMENT] insert attempt", {
      table: "creator_agreement_acceptances",
      userId: resolvedUserId,
      agreementVersion: AGREEMENT_VERSION,
      payloadKeys: Object.keys(insertPayload).sort(),
      reviewMethod: insertPayload.review_method,
    });
  }

  const { data, error } = await supabase
    .from("creator_agreement_acceptances")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[TALY_CREATOR_AGREEMENT] insert failed", {
        table: "creator_agreement_acceptances",
        userId: resolvedUserId,
        agreementVersion: AGREEMENT_VERSION,
        reviewMethod: insertPayload.review_method,
        error: {
          message: error.message || "",
          details: error.details || "",
          hint: error.hint || "",
          code: error.code || "",
        },
      });
    }
    if (isDuplicateRecordError(error)) {
      const duplicateAcceptance = await findLatestCreatorAgreementAcceptance({
        userId: resolvedUserId,
        email: actor.email || "",
      });

      if (duplicateAcceptance) {
        return {
          acceptance: duplicateAcceptance,
          agreement_version: AGREEMENT_VERSION,
          event_type: CREATOR_AGREEMENT_ACCEPTANCE_EVENT,
          agreement_url: resolvePublishedUrl(origin, "/terms/creator-agreement"),
          acceptance_required: false,
        };
      }
    }

    throw error;
  }

  return {
    acceptance: data || insertPayload,
    agreement_version: AGREEMENT_VERSION,
    event_type: CREATOR_AGREEMENT_ACCEPTANCE_EVENT,
    agreement_url: resolvePublishedUrl(origin, "/terms/creator-agreement"),
    acceptance_required: false,
  };
}

export function sendLegalError(res, error, fallback = "Unable to process the legal acceptance request.") {
  res.setHeader("Cache-Control", "no-store, max-age=0, must-revalidate");
  const statusCode = Number(error?.statusCode) || 500;
  console.warn("[TALY_LEGAL] Request failed.", {
    statusCode,
    message: error instanceof Error ? error.message : "unknown_error",
  });
  sendJson(res, statusCode, {
    error: statusCode === 401 ? "Authorization is required." : fallback,
  });
}
