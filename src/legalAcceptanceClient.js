import { LEGAL_DOCUMENTS } from "./legalDocuments";
import { getPublicAppOrigin } from "./siteConfig";

const TALY_LEGAL_SESSION_KEY = "taly-legal-session-v1";
const TALY_LEGAL_STATUS_CACHE_TTL_MS = 60_000;
const TALY_LEGAL_REQUEST_TIMEOUT_MS = 12_000;
const currentLegalStatusCache = new Map();
const currentLegalStatusInflight = new Map();

function buildQuery(params = {}) {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    const normalized = String(value || "").trim();
    if (normalized) {
      searchParams.set(key, normalized);
    }
  });

  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

function getCurrentOrigin() {
  return getPublicAppOrigin();
}

function resolvePublishedUrl(publishedUrl = "", origin = getCurrentOrigin()) {
  try {
    return new URL(String(publishedUrl || "/"), `${origin.replace(/\/$/, "")}/`).toString();
  } catch {
    return String(publishedUrl || "");
  }
}

export function buildLocalCurrentLegalDocuments(origin = getCurrentOrigin()) {
  return Object.values(LEGAL_DOCUMENTS).map((document) => ({
    id: `${document.documentType}:${document.version}`,
    document_type: document.documentType,
    version: document.version,
    title: document.title,
    published_url: resolvePublishedUrl(document.publishedUrl, origin),
  }));
}

export function normalizeCurrentLegalDocuments(documents = []) {
  const normalizedDocuments = Array.isArray(documents)
    ? documents.filter((document) => document && typeof document === "object")
    : [];

  return normalizedDocuments.length > 0 ? normalizedDocuments : buildLocalCurrentLegalDocuments();
}

function buildFallbackCurrentLegalStatus({ userId = "", email = "", error = "" } = {}) {
  const currentDocuments = buildLocalCurrentLegalDocuments();
  const termsDocument = currentDocuments.find((document) => document.document_type === "terms");
  const privacyDocument = currentDocuments.find((document) => document.document_type === "privacy");

  return {
    current_documents: currentDocuments,
    current_terms_version: termsDocument?.version || null,
    current_legal_document_signature: currentDocuments
      .filter((document) => document?.document_type && document?.version)
      .map((document) => `${document.document_type}:${document.version}`)
      .sort()
      .join("|"),
    latest_acceptance: null,
    acceptance_required: false,
    user_has_accepted_terms: false,
    privacy_version: privacyDocument?.version || null,
    status_unavailable: true,
    fallback_reason: String(error || "legal_status_unavailable"),
    user_id: String(userId || "").trim() || null,
    email: String(email || "").trim().toLowerCase() || null,
  };
}

function getLegalStatusCacheKey({ flow = "terms", userId = "", email = "" } = {}) {
  return [
    flow,
    String(userId || "").trim(),
    String(email || "").trim().toLowerCase(),
    getCurrentOrigin(),
  ].join(":");
}

function readCachedLegalStatus(cacheKey) {
  const cached = currentLegalStatusCache.get(cacheKey);
  if (!cached || Date.now() - cached.cachedAt > TALY_LEGAL_STATUS_CACHE_TTL_MS) {
    return null;
  }

  return cached.payload;
}

async function requestLegalJson(path, options = {}) {
  if (typeof fetch !== "function") {
    throw new Error("TALY legal requests are unavailable in this environment.");
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId =
    controller && typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), TALY_LEGAL_REQUEST_TIMEOUT_MS)
      : 0;
  const payloadPreview =
    options?.body && typeof options.body === "string"
      ? (() => {
          try {
            const parsedBody = JSON.parse(options.body);
            return parsedBody && typeof parsedBody === "object" ? Object.keys(parsedBody).sort() : [];
          } catch {
            return [];
          }
        })()
      : [];

  let response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
      signal: controller?.signal || options.signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("TALY legal request took too long. Please try again.");
    }
    throw error;
  } finally {
    if (timeoutId) {
      window.clearTimeout(timeoutId);
    }
  }

  const rawPayload = await response.text().catch(() => "");
  const payload = (() => {
    if (!rawPayload) {
      return {};
    }

    try {
      return JSON.parse(rawPayload);
    } catch {
      return {};
    }
  })();

  if (!response.ok) {
    const rawErrorText = rawPayload && rawPayload.length < 240 ? rawPayload.trim() : "";
    if (import.meta.env.DEV && typeof console !== "undefined") {
      console.error("[TALY_LEGAL] request failed", {
        path,
        method: options.method || "GET",
        status: response.status,
        payloadKeys: payloadPreview,
        error: String(payload?.error || rawErrorText || "TALY legal request failed."),
      });
    }
    throw new Error(String(payload?.error || rawErrorText || "TALY legal request failed."));
  }

  if (import.meta.env.DEV && typeof console !== "undefined" && options.method === "POST") {
    console.info("[TALY_LEGAL] request succeeded", {
      path,
      method: options.method,
      payloadKeys: payloadPreview,
      responseKeys: payload && typeof payload === "object" ? Object.keys(payload).sort() : [],
    });
  }

  return payload;
}

export function getLegalSessionId() {
  if (typeof window === "undefined") {
    return "";
  }

  try {
    const existing = String(window.sessionStorage.getItem(TALY_LEGAL_SESSION_KEY) || "").trim();
    if (existing) {
      return existing;
    }

    const nextValue =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `taly-legal-${Date.now()}`;

    window.sessionStorage.setItem(TALY_LEGAL_SESSION_KEY, nextValue);
    return nextValue;
  } catch {
    return "";
  }
}

export function getLegalLocale() {
  if (typeof navigator === "undefined") {
    return "";
  }

  return String(navigator.languages?.[0] || navigator.language || "").trim();
}

export function getLegalPlatformLabel() {
  if (typeof window === "undefined") {
    return "web";
  }

  if (window["Capacitor"]?.isNativePlatform?.()) {
    return "app";
  }

  return "web";
}

export function buildLegalAcceptancePayload({
  context = "",
  buttonLabel = "",
  email = "",
  userId = "",
  path = "",
} = {}) {
  return {
    user_id: String(userId || "").trim() || null,
    email: String(email || "").trim().toLowerCase() || null,
    context: String(context || "").trim(),
    path: String(path || "").trim(),
    checkbox_value: true,
    button_clicked: String(buttonLabel || "").trim(),
    locale: getLegalLocale() || null,
    platform: getLegalPlatformLabel(),
    session_id: getLegalSessionId() || null,
  };
}

export function buildCreatorAgreementAcceptancePayload({
  context = "creator_onboarding",
  buttonLabel = "Agree & Sign",
  email = "",
  fullName = "",
  path = "",
  checkboxValue = false,
  reviewCompleted = false,
  reviewMethod = "",
  viewFullAgreementClicked = false,
  electronicSignatureMethod = "typed_name_clickwrap",
} = {}) {
  return {
    ...buildLegalAcceptancePayload({
      context,
      buttonLabel,
      email,
      path,
    }),
    flow: "creator_agreement",
    full_name: String(fullName || "").trim(),
    checkbox_value: Boolean(checkboxValue),
    review_completed: Boolean(reviewCompleted),
    review_method: String(reviewMethod || "").trim(),
    view_full_agreement_clicked: Boolean(viewFullAgreementClicked),
    electronic_signature_method: String(electronicSignatureMethod || "").trim(),
  };
}

export async function fetchCurrentLegalStatus({ userId = "", email = "", force = false } = {}) {
  const cacheKey = getLegalStatusCacheKey({ userId, email });
  if (!force) {
    const cached = readCachedLegalStatus(cacheKey);
    if (cached) {
      return cached;
    }

    const inflight = currentLegalStatusInflight.get(cacheKey);
    if (inflight) {
      return await inflight;
    }
  }

  const requestPromise = requestLegalJson(
    `/api/legal/current${buildQuery({
      user_id: userId,
      email,
    })}`,
    {
      method: "GET",
    },
  )
    .then((payload) => {
      const normalizedPayload = {
        ...payload,
        current_documents: normalizeCurrentLegalDocuments(payload?.current_documents),
      };
      currentLegalStatusCache.set(cacheKey, {
        cachedAt: Date.now(),
        payload: normalizedPayload,
      });
      return normalizedPayload;
    })
    .catch((error) => {
      const fallback = buildFallbackCurrentLegalStatus({
        userId,
        email,
        error: error instanceof Error ? error.message : "legal_status_unavailable",
      });
      currentLegalStatusCache.set(cacheKey, {
        cachedAt: Date.now(),
        payload: fallback,
      });
      return fallback;
    })
    .finally(() => {
      currentLegalStatusInflight.delete(cacheKey);
    });

  currentLegalStatusInflight.set(cacheKey, requestPromise);
  return await requestPromise;
}

export async function fetchCreatorAgreementStatus({ userId = "", email = "" } = {}) {
  return await requestLegalJson(
    `/api/legal/current${buildQuery({
      flow: "creator_agreement",
      user_id: userId,
      email,
    })}`,
    {
      method: "GET",
    },
  );
}

export async function recordLegalAcceptance({
  accessToken = "",
  payload = {},
} = {}) {
  return await requestLegalJson("/api/legal/accept", {
    method: "POST",
    headers: accessToken
      ? {
          Authorization: `Bearer ${accessToken}`,
        }
      : {},
    body: JSON.stringify(payload),
  });
}

export async function recordCreatorAgreementAcceptance({
  accessToken = "",
  payload = {},
} = {}) {
  return await recordLegalAcceptance({
    accessToken,
    payload: {
      ...payload,
      flow: "creator_agreement",
    },
  });
}
