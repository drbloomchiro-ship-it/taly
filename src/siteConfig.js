export const CANONICAL_TALY_PUBLIC_ORIGIN = "https://www.talyvote.com";
const DEFAULT_TALY_SITE_URL = CANONICAL_TALY_PUBLIC_ORIGIN;
/** @type {Record<string, any>} */
const viteEnv = import.meta.env || {};
const isDevelopmentRuntime = Boolean(viteEnv.DEV) || viteEnv.MODE === "development";
const talyAppStoreEnvUrl =
  viteEnv.NEXT_PUBLIC_TALY_APP_STORE_URL || viteEnv.VITE_TALY_APP_STORE_URL || "";
const talyPlayStoreEnvUrl =
  viteEnv.NEXT_PUBLIC_TALY_PLAY_STORE_URL || viteEnv.VITE_TALY_PLAY_STORE_URL || "";

function isLocalhost(hostname = "") {
  return ["localhost", "127.0.0.1", "::1", ""].includes(String(hostname || "").trim().toLowerCase());
}

function isVercelAppHost(hostname = "") {
  return /\.vercel\.app$/i.test(String(hostname || "").trim());
}

function isTalyVoteHost(hostname = "") {
  return /(^|\.)talyvote\.com$/i.test(String(hostname || "").trim());
}

function normalizeSiteUrl(candidate = "") {
  const trimmed = String(candidate || "").trim();

  if (!trimmed) {
    return getPublicAppOrigin();
  }

  try {
    const url = new URL(trimmed);

    if (isVercelAppHost(url.hostname)) {
      return getPublicAppOrigin();
    }

    if (isTalyVoteHost(url.hostname)) {
      return CANONICAL_TALY_PUBLIC_ORIGIN;
    }

    return url.origin.replace(/\/$/, "");
  } catch {
    return getPublicAppOrigin();
  }
}

export function getPublicAppOrigin() {
  if (typeof window !== "undefined" && window.location?.origin) {
    const { hostname, origin } = window.location;

    if (isDevelopmentRuntime && isLocalhost(hostname)) {
      return origin.replace(/\/$/, "");
    }
  }

  return CANONICAL_TALY_PUBLIC_ORIGIN;
}

export function sanitizePublicAppUrl(value = "/", fallbackPath = "/") {
  const publicOrigin = getPublicAppOrigin();
  const fallbackUrl = new URL(fallbackPath || "/", `${publicOrigin}/`);

  try {
    const baseOrigin = typeof window !== "undefined" && window.location?.origin ? window.location.origin : publicOrigin;
    const url = new URL(String(value || fallbackPath || "/"), `${baseOrigin}/`);
    const shouldRewrite = isVercelAppHost(url.hostname) || isTalyVoteHost(url.hostname);

    if (shouldRewrite) {
      if (isVercelAppHost(url.hostname)) {
        console.error("[TALY_URL_GUARD] Rewriting Vercel public URL to canonical TALY origin.", {
          host: url.hostname,
          path: `${url.pathname}${url.search}${url.hash}`,
        });
      }

      return `${publicOrigin}${url.pathname}${url.search}${url.hash}`;
    }

    return url.toString();
  } catch {
    return fallbackUrl.toString();
  }
}

export function isDisallowedPublicAppUrl(value = "") {
  try {
    const baseOrigin =
      typeof window !== "undefined" && window.location?.origin ? window.location.origin : CANONICAL_TALY_PUBLIC_ORIGIN;
    const url = new URL(String(value || ""), `${baseOrigin}/`);
    return isVercelAppHost(url.hostname);
  } catch {
    return false;
  }
}

export const TALY_PUBLIC_SITE_URL = getPublicAppOrigin();

function normalizeStoreUrl(candidate = "") {
  const trimmed = String(candidate || "").trim();

  if (!trimmed) {
    return "";
  }

  try {
    const url = new URL(trimmed);

    if (!/^https?:$/i.test(url.protocol)) {
      return "";
    }

    return url.toString();
  } catch {
    return "";
  }
}

export const TALY_APP_STORE_URL = normalizeStoreUrl(talyAppStoreEnvUrl);

export const TALY_PLAY_STORE_URL = normalizeStoreUrl(talyPlayStoreEnvUrl);

export const TALY_STORE_URLS = [TALY_APP_STORE_URL, TALY_PLAY_STORE_URL].filter(Boolean);

export function buildTalySiteUrl(pathname = "/", query = {}) {
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const url = new URL(normalizedPath, `${getPublicAppOrigin()}/`);

  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") {
      return;
    }

    url.searchParams.set(key, String(value));
  });

  return url.toString();
}
