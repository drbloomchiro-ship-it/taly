import { clearSupabaseAuthStorage, clearSupabasePkceState } from "./supabaseClient.js";
import { CANONICAL_TALY_PUBLIC_ORIGIN } from "./siteConfig.js";

const EXPIRED_SIGN_IN_PATH = "/auth/signin?reason=expired";

function getCombinedParams(locationLike) {
  const params = new URLSearchParams(locationLike?.search || "");
  const hashParams = new URLSearchParams(String(locationLike?.hash || "").replace(/^#/, ""));

  hashParams.forEach((value, key) => {
    if (!params.has(key)) {
      params.set(key, value);
    }
  });

  return params;
}

function hasPkceOrStateError(value = "") {
  const message = String(value || "").toLowerCase();

  return (
    message.includes("bad_oauth_state") ||
    message.includes("oauth state") ||
    message.includes("state not found") ||
    message.includes("state expired") ||
    message.includes("pkce") ||
    message.includes("code verifier") ||
    message.includes("auth code and code verifier")
  );
}

export function isStaleOAuthErrorUrl(locationLike) {
  const params = getCombinedParams(locationLike);
  if (params.get("code") || params.get("token_hash")) {
    return false;
  }

  const error = params.get("error") || "";
  const errorCode = params.get("error_code") || "";
  const description = params.get("error_description") || "";
  const combined = `${error} ${errorCode} ${description}`;

  if (String(errorCode).toLowerCase() === "bad_oauth_state") {
    return true;
  }

  if (String(error).toLowerCase() === "invalid_request" && hasPkceOrStateError(description)) {
    return true;
  }

  return hasPkceOrStateError(combined);
}

export function clearStaleOAuthBrowserState() {
  clearSupabaseAuthStorage();
  clearSupabasePkceState();
}

export function getExpiredSignInUrl() {
  return `${CANONICAL_TALY_PUBLIC_ORIGIN}${EXPIRED_SIGN_IN_PATH}`;
}

export function redirectStaleOAuthErrorToExpiredSignIn(locationLike = typeof window !== "undefined" ? window.location : null) {
  if (typeof window === "undefined" || !locationLike || !isStaleOAuthErrorUrl(locationLike)) {
    return false;
  }

  try {
    clearStaleOAuthBrowserState();
  } catch {}

  window.location.replace(getExpiredSignInUrl());
  return true;
}
