import { mirrorSupabasePkceState } from "./supabaseClient.js";
import { CANONICAL_TALY_PUBLIC_ORIGIN } from "./siteConfig.js";

export const TALY_AUTH_CALLBACK_REDIRECT_TO = `${CANONICAL_TALY_PUBLIC_ORIGIN}/auth/callback`;
const TALY_AUTH_BUSY_MESSAGE = "TALY sign-in is temporarily busy. Please try again in a minute.";
const AUTH_HEALTH_TIMEOUT_MS = 4_000;
/** @type {Record<string, any>} */
const viteEnv = import.meta.env || {};
const supabaseAuthUrl = String(viteEnv.VITE_SUPABASE_URL || viteEnv.SUPABASE_URL || "").replace(/\/$/, "");
const supabaseAnonKey = String(viteEnv.VITE_SUPABASE_ANON_KEY || viteEnv.SUPABASE_ANON_KEY || "").trim();
const authReachabilityChecksEnabled =
  String(viteEnv.VITE_TALY_AUTH_REACHABILITY_CHECKS || "").trim().toLowerCase() === "true";

function buildTimeoutError(message) {
  const error = new Error(message);
  error.name = "AuthTimeoutError";
  return error;
}

function withAuthTimeout(promise, timeoutMs, message) {
  let timeoutId;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = globalThis.setTimeout(() => {
      reject(buildTimeoutError(message));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    globalThis.clearTimeout(timeoutId);
  });
}

function getUrlDebugParts(locationLike) {
  const searchParams = new URLSearchParams(locationLike?.search || "");
  const hashParams = new URLSearchParams(String(locationLike?.hash || "").replace(/^#/, ""));
  const searchKeys = [];
  const hashKeys = [];

  searchParams.forEach((_, key) => {
    searchKeys.push(key);
  });

  hashParams.forEach((_, key) => {
    hashKeys.push(key);
  });

  return {
    origin: locationLike?.origin || "",
    pathname: locationLike?.pathname || "",
    searchKeys,
    hashKeys,
  };
}

export function logTalyAuthDebug(event, metadata = {}) {
  if (typeof console === "undefined") {
    return;
  }

  console.info("[TALY_AUTH_TIMING]", {
    event,
    ...metadata,
  });
}

export function buildSupabaseOAuthAuthorizeUrl(provider = "") {
  const providerName = String(provider || "").trim().toLowerCase();

  if (!supabaseAuthUrl || !providerName) {
    return "";
  }

  const url = new URL("/auth/v1/authorize", `${supabaseAuthUrl}/`);
  url.searchParams.set("provider", providerName);
  url.searchParams.set("redirect_to", TALY_AUTH_CALLBACK_REDIRECT_TO);
  if (providerName === "google") {
    url.searchParams.set("prompt", "select_account");
  }
  return url.toString();
}

function hasUsableOAuthUrl(value = "") {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" && url.pathname.includes("/auth/v1/authorize");
  } catch {
    return false;
  }
}

async function assertSupabaseAuthReachable() {
  if (!supabaseAuthUrl || typeof fetch !== "function" || typeof AbortController === "undefined") {
    return;
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), AUTH_HEALTH_TIMEOUT_MS);

  try {
    await fetch(`${supabaseAuthUrl}/auth/v1/settings`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
      headers: supabaseAnonKey
        ? {
            apikey: supabaseAnonKey,
          }
        : undefined,
    });
  } catch {
    throw new Error(TALY_AUTH_BUSY_MESSAGE);
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

function checkSupabaseAuthReachability(providerName = "") {
  if (!authReachabilityChecksEnabled) {
    return;
  }

  void assertSupabaseAuthReachable().catch((error) => {
    logTalyAuthDebug("auth_reachability_check_failed", {
      provider: providerName,
      message: error instanceof Error ? error.message : String(error || ""),
    });
  });
}

async function getConfirmedSupabaseSession(supabase, timeoutMs) {
  const startedAt = Date.now();
  let lastSession = null;

  while (Date.now() - startedAt < timeoutMs) {
    const {
      data: { session },
      error,
    } = await withAuthTimeout(
      supabase.auth.getSession(),
      Math.min(5_000, timeoutMs),
      "Session check took too long. Please try signing in again.",
    );

    if (error) {
      throw error;
    }

    if (session?.user?.id) {
      return session;
    }

    lastSession = session || null;
    await new Promise((resolve) => globalThis.setTimeout(resolve, 250));
  }

  return lastSession;
}

function normalizeEmailOtpType(value = "") {
  const type = String(value || "").trim().toLowerCase();
  const supportedTypes = new Set(["signup", "invite", "magiclink", "recovery", "email_change", "email"]);

  return supportedTypes.has(type) ? type : "signup";
}

function getOAuthProviderOptions(providerName = "") {
  const options = {
    redirectTo: TALY_AUTH_CALLBACK_REDIRECT_TO,
  };

  if (providerName === "google") {
    options.queryParams = {
      prompt: "select_account",
    };
  }

  return options;
}

/**
 * @param {{
 *   supabase?: any,
 *   provider?: string,
 *   label?: string,
 *   timeoutMs?: number,
 *   timeoutMessage?: string,
 * }} options
 */
export async function startSupabaseOAuthProvider({
  supabase,
  provider,
  label,
  timeoutMs = 10_000,
  timeoutMessage = "",
} = {}) {
  const providerName = String(provider || "").trim().toLowerCase();
  const providerLabel = String(label || providerName || "OAuth");

  if (!supabase?.auth || !providerName) {
    throw new Error(`${providerLabel} sign-in is not configured.`);
  }

  logTalyAuthDebug("provider_clicked", {
    provider: providerName,
    redirectTo: TALY_AUTH_CALLBACK_REDIRECT_TO,
  });

  checkSupabaseAuthReachability(providerName);

  const response = await withAuthTimeout(
    supabase.auth.signInWithOAuth({
      provider: providerName,
      options: {
        ...getOAuthProviderOptions(providerName),
        skipBrowserRedirect: true,
      },
    }),
    timeoutMs,
    timeoutMessage || `${providerLabel} sign-in took too long to open. Check your connection and try again.`,
  );

  if (response?.error) {
    logTalyAuthDebug("oauth_response_error", {
      provider: providerName,
      message: response.error.message || String(response.error),
    });
    throw response.error;
  }

  const sdkUrl = response?.data?.url || "";
  if (hasUsableOAuthUrl(sdkUrl)) {
    return response;
  }

  throw new Error(`${providerLabel} sign-in is not configured.`);
}

/**
 * @param {{
 *   supabase?: any,
 *   provider?: string,
 *   label?: string,
 *   timeoutMs?: number,
 *   timeoutMessage?: string,
 * }} options
 */
export function startSupabaseOAuthRedirect({
  supabase,
  provider,
  label,
  timeoutMs = 10_000,
  timeoutMessage = "",
} = {}) {
  const providerName = String(provider || "").trim().toLowerCase();
  const providerLabel = String(label || providerName || "OAuth");
  const startedAt = Date.now();

  if (!supabase?.auth || !providerName) {
    return Promise.reject(new Error(`${providerLabel} sign-in is not configured.`));
  }

  logTalyAuthDebug("provider_redirect_started", {
    provider: providerName,
    redirectTo: TALY_AUTH_CALLBACK_REDIRECT_TO,
  });

  checkSupabaseAuthReachability(providerName);

  return withAuthTimeout(
    supabase.auth.signInWithOAuth({
      provider: providerName,
      options: {
        ...getOAuthProviderOptions(providerName),
        skipBrowserRedirect: true,
      },
    }),
    timeoutMs,
    timeoutMessage || `${providerLabel} sign-in took too long to open. Check your connection and try again.`,
  ).then((response) => {
    if (response?.error) {
      throw response.error;
    }

    mirrorSupabasePkceState();

    const url = response?.data?.url || "";
    if (hasUsableOAuthUrl(url) && typeof window !== "undefined") {
      logTalyAuthDebug("provider_redirect_url_ready", {
        provider: providerName,
        durationMs: Date.now() - startedAt,
      });
      return url;
    }

    if (hasUsableOAuthUrl(url)) {
      logTalyAuthDebug("provider_redirect_url_ready", {
        provider: providerName,
        durationMs: Date.now() - startedAt,
      });
      return url;
    }

    throw new Error(`${providerLabel} sign-in is not configured.`);
  });
}

/**
 * @param {{
 *   supabase?: any,
 *   provider?: string,
 *   label?: string,
 *   timeoutMs?: number,
 *   timeoutMessage?: string,
 * }} options
 */
export async function startSupabaseOAuthProviderLegacy({
  supabase,
  provider,
  label,
  timeoutMs = 10_000,
  timeoutMessage = "",
} = {}) {
  const providerName = String(provider || "").trim().toLowerCase();
  const providerLabel = String(label || providerName || "OAuth");

  if (!supabase?.auth || !providerName) {
    throw new Error(`${providerLabel} sign-in is not configured.`);
  }

  const oauthResponsePromise = supabase.auth.signInWithOAuth({
    provider: providerName,
    options: {
      ...getOAuthProviderOptions(providerName),
      skipBrowserRedirect: false,
    },
  });

  const response = await withAuthTimeout(
    oauthResponsePromise,
    timeoutMs,
    timeoutMessage || `${providerLabel} sign-in took too long to open. Check your connection and try again.`,
  );

  if (response?.error) {
    logTalyAuthDebug("oauth_response_error", {
      provider: providerName,
      message: response.error.message || String(response.error),
    });
    throw response.error;
  }

  return response;
}

/**
 * @param {{ supabase?: any, locationLike?: Location | { search?: string, hash?: string, pathname?: string, origin?: string }, timeoutMs?: number }} options
 */
export async function completeSupabaseAuthCallback({ supabase, locationLike, timeoutMs = 15_000 } = {}) {
  const callbackStartedAt = Date.now();
  const currentLocation =
    locationLike || (typeof window !== "undefined" ? window.location : { search: "", hash: "", pathname: "", origin: "" });

  if (!supabase?.auth) {
    throw new Error("Supabase auth is not configured.");
  }

  logTalyAuthDebug("callback_url_received", getUrlDebugParts(currentLocation));

  const search = new URLSearchParams(currentLocation.search || "");
  const hash = new URLSearchParams(String(currentLocation.hash || "").replace(/^#/, ""));
  const authError = search.get("error_description") || hash.get("error_description") || search.get("error") || hash.get("error");

  if (authError) {
    throw new Error(authError);
  }

  const providerName = String(search.get("provider") || hash.get("provider") || "").trim().toLowerCase();
  const directIdToken = search.get("id_token") || hash.get("id_token");
  const directNonce = search.get("nonce") || hash.get("nonce") || "";
  const code = search.get("code") || hash.get("code");

  if (providerName === "apple" && directIdToken) {
    const tokenStartedAt = Date.now();
    const tokenPayload = {
      provider: "apple",
      token: directIdToken,
    };

    if (directNonce) {
      tokenPayload.nonce = directNonce;
    }

    const { error } = await withAuthTimeout(
      supabase.auth.signInWithIdToken(tokenPayload),
      timeoutMs,
      "Apple session creation took too long. Please try again.",
    );

    if (error) {
      throw error;
    }

    logTalyAuthDebug("callback_token_exchange_finished", {
      provider: "apple",
      method: "signInWithIdToken",
      durationMs: Date.now() - tokenStartedAt,
    });
  } else if (code) {
    mirrorSupabasePkceState();

    const tokenStartedAt = Date.now();
    const { error } = await withAuthTimeout(
      supabase.auth.exchangeCodeForSession(code),
      timeoutMs,
      "Sign-in verification took too long. Please try again.",
    );

    if (error) {
      const existingSession = await getConfirmedSupabaseSession(supabase, Math.min(2_000, timeoutMs)).catch(() => null);
      if (existingSession?.user?.id) {
        return existingSession;
      }

      throw error;
    }

    logTalyAuthDebug("callback_token_exchange_finished", {
      provider: providerName || "oauth",
      method: "exchangeCodeForSession",
      durationMs: Date.now() - tokenStartedAt,
    });
  } else {
    const tokenHash = search.get("token_hash") || hash.get("token_hash");
    const otpType = normalizeEmailOtpType(search.get("type") || hash.get("type"));

    if (tokenHash) {
      const tokenStartedAt = Date.now();
      const { error } = await withAuthTimeout(
        supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: otpType,
        }),
        timeoutMs,
        "Email verification took too long. Please try again.",
      );

      if (error) {
        throw error;
      }

      logTalyAuthDebug("callback_token_exchange_finished", {
        provider: "email",
        method: "verifyOtp",
        durationMs: Date.now() - tokenStartedAt,
      });
    }

    if (!tokenHash && (hash.get("access_token") || hash.get("refresh_token"))) {
      throw new Error("Your sign-in session expired. Please start again.");
    }
  }

  const sessionStartedAt = Date.now();
  const session = await getConfirmedSupabaseSession(supabase, timeoutMs);

  logTalyAuthDebug("session_found", {
    found: Boolean(session?.user?.id),
    userId: session?.user?.id || "",
    sessionDurationMs: Date.now() - sessionStartedAt,
    totalDurationMs: Date.now() - callbackStartedAt,
  });

  if (!session?.user?.id) {
    throw new Error("TALY could not create your sign-in session. Please try signing in again.");
  }

  return session;
}
