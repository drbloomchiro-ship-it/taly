import { createClient } from "@supabase/supabase-js";

/** @type {Record<string, any>} */
const viteEnv = import.meta.env || {};
const supabaseUrl = viteEnv.VITE_SUPABASE_URL;
const supabaseAnonKey = viteEnv.VITE_SUPABASE_ANON_KEY;
const SUPABASE_CLIENT_CACHE_KEY = "__talySupabaseClientPkceNoUrlSessionV2";
const LEGACY_SUPABASE_AUTH_KEY = "supabase.auth.token";
const PKCE_COOKIE_MAX_AGE_SECONDS = 10 * 60;

let supabaseClient;

function readCachedSupabaseClient() {
  if (typeof globalThis === "undefined") {
    return undefined;
  }

  return globalThis[SUPABASE_CLIENT_CACHE_KEY];
}

function writeCachedSupabaseClient(value) {
  if (typeof globalThis === "undefined") {
    return;
  }

  globalThis[SUPABASE_CLIENT_CACHE_KEY] = value;
}

function getSupabaseProjectRef() {
  try {
    return new URL(supabaseUrl || "").hostname.split(".")[0] || "";
  } catch {
    return "";
  }
}

function removeStorageKey(storage, key) {
  try {
    storage.removeItem(key);
  } catch {}
}

function safeGetStorage(storageName) {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    /** @type {Storage | null} */
    const storage = storageName === "localStorage" ? window.localStorage : window.sessionStorage;
    if (!storage) {
      return null;
    }

    storage.getItem("__taly_supabase_storage_probe__");
    return storage;
  } catch {
    return null;
  }
}

function isPkceVerifierKey(key = "") {
  return String(key || "").endsWith("-code-verifier");
}

function getCookie(name) {
  if (typeof document === "undefined" || !name) {
    return null;
  }

  const encodedName = `${encodeURIComponent(name)}=`;
  const cookies = String(document.cookie || "").split("; ");
  const match = cookies.find((cookie) => cookie.startsWith(encodedName));

  if (!match) {
    return null;
  }

  return decodeURIComponent(match.slice(encodedName.length));
}

function setCookie(name, value, maxAgeSeconds = PKCE_COOKIE_MAX_AGE_SECONDS) {
  if (typeof document === "undefined" || !name) {
    return;
  }

  const secure = typeof window !== "undefined" && window.location?.protocol === "https:" ? "; Secure" : "";
  document.cookie = [
    `${encodeURIComponent(name)}=${encodeURIComponent(value)}`,
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    "SameSite=Lax",
    secure,
  ].join("; ");
}

function removeCookie(name) {
  setCookie(name, "", 0);
}

function getStoragePkceKeys(storage) {
  if (!storage) {
    return [];
  }

  const keys = [];

  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);

      if (key && isPkceVerifierKey(key)) {
        keys.push(key);
      }
    }
  } catch {}

  return keys;
}

function clearAuthStorage(storage) {
  if (!storage) {
    return;
  }

  const projectRef = getSupabaseProjectRef();
  const keysToRemove = new Set([
    LEGACY_SUPABASE_AUTH_KEY,
    "redirect_after_login",
    "taly-pending-verification-email",
    "taly-verified-email",
    "taly-verification-resend-available-at",
    "taly-auth-callback-in-progress",
    "taly-oauth-in-progress",
    "taly-oauth-provider",
    "taly-oauth-started-at",
    "taly-callback-exchange-started-at",
    "taly-session-exchange-in-progress",
  ]);

  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key) {
        continue;
      }

      const normalizedKey = key.toLowerCase();
      const isTalyOAuthScratchKey =
        normalizedKey.startsWith("taly-") &&
        (normalizedKey.includes("auth") ||
          normalizedKey.includes("oauth") ||
          normalizedKey.includes("pkce") ||
          normalizedKey.includes("callback") ||
          normalizedKey.includes("code-verifier") ||
          normalizedKey.includes("session-exchange"));

      if ((projectRef && key.startsWith(`sb-${projectRef}-`)) || key === LEGACY_SUPABASE_AUTH_KEY || isTalyOAuthScratchKey) {
        keysToRemove.add(key);
      }
    }
  } catch {}

  keysToRemove.forEach((key) => removeStorageKey(storage, key));
}

function clearAuthCookies() {
  if (typeof document === "undefined") {
    return;
  }

  const projectRef = getSupabaseProjectRef();

  String(document.cookie || "")
    .split("; ")
    .map((cookie) => cookie.split("=")[0])
    .filter(Boolean)
    .map((key) => decodeURIComponent(key))
    .filter((key) => (projectRef && key.startsWith(`sb-${projectRef}-`)) || key === LEGACY_SUPABASE_AUTH_KEY)
    .forEach(removeCookie);
}

export function clearSupabasePkceState() {
  if (typeof window === "undefined") {
    return;
  }

  const clearStoragePkceKeys = (storage) => {
    if (!storage) {
      return;
    }

    getStoragePkceKeys(storage).forEach((key) => removeStorageKey(storage, key));
  };

  clearStoragePkceKeys(safeGetStorage("localStorage"));
  clearStoragePkceKeys(safeGetStorage("sessionStorage"));

  if (typeof document !== "undefined") {
    String(document.cookie || "")
      .split("; ")
      .map((cookie) => cookie.split("=")[0])
      .filter(Boolean)
      .map((key) => decodeURIComponent(key))
      .filter(isPkceVerifierKey)
      .forEach(removeCookie);
  }
}

export function mirrorSupabasePkceState() {
  if (typeof window === "undefined") {
    return;
  }

  const localStorage = safeGetStorage("localStorage");
  const sessionStorage = safeGetStorage("sessionStorage");
  const keys = [...getStoragePkceKeys(localStorage), ...getStoragePkceKeys(sessionStorage)];

  Array.from(new Set(keys)).forEach((key) => {
    const value = sessionStorage?.getItem(key) || localStorage?.getItem(key) || getCookie(key) || "";

    if (!value) {
      return;
    }

    try {
      sessionStorage?.setItem(key, value);
    } catch {}

    removeStorageKey(localStorage, key);
    removeCookie(key);
  });
}

export function clearSupabaseAuthStorage() {
  if (typeof window === "undefined") {
    return;
  }

  clearAuthStorage(safeGetStorage("localStorage"));
  clearAuthStorage(safeGetStorage("sessionStorage"));
  clearAuthCookies();
}

function createSupabaseAuthStorage() {
  const getPrimaryStorageName = (key) => (isPkceVerifierKey(key) ? "sessionStorage" : "localStorage");
  const getSecondaryStorageName = (key) => (isPkceVerifierKey(key) ? "localStorage" : "sessionStorage");

  const getStorageValue = (storageName, key) => {
    try {
      return safeGetStorage(storageName)?.getItem(key) || null;
    } catch {
      return null;
    }
  };

  const setStorageValue = (storageName, key, value) => {
    try {
      safeGetStorage(storageName)?.setItem(key, value);
    } catch {}
  };

  const removeStorageValue = (storageName, key) => {
    try {
      safeGetStorage(storageName)?.removeItem(key);
    } catch {}
  };

  return {
    getItem(key) {
      const primaryValue = getStorageValue(getPrimaryStorageName(key), key);
      if (primaryValue) {
        return primaryValue;
      }

      const legacyStorageValue = getStorageValue(getSecondaryStorageName(key), key);
      if (legacyStorageValue) {
        return legacyStorageValue;
      }

      return isPkceVerifierKey(key) ? getCookie(key) : null;
    },
    setItem(key, value) {
      setStorageValue(getPrimaryStorageName(key), key, value);
      removeStorageValue(getSecondaryStorageName(key), key);
      removeCookie(key);
    },
    removeItem(key) {
      removeStorageValue("localStorage", key);
      removeStorageValue("sessionStorage", key);
      removeCookie(key);
    },
  };
}

export async function signOutSupabaseSession() {
  const supabase = getSupabaseClient();

  try {
    await supabase?.auth?.signOut?.({ scope: "global" });
  } catch {
    try {
      await supabase?.auth?.signOut?.();
    } catch {}
  } finally {
    clearSupabaseAuthStorage();
  }
}

export function getSupabaseClient() {
  const cachedGlobalClient = readCachedSupabaseClient();
  if (cachedGlobalClient !== undefined) {
    supabaseClient = cachedGlobalClient;
    return supabaseClient;
  }

  if (supabaseClient !== undefined) {
    return supabaseClient;
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    supabaseClient = null;
    writeCachedSupabaseClient(supabaseClient);
    return supabaseClient;
  }

  supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: "pkce",
      storage: createSupabaseAuthStorage(),
    },
  });
  writeCachedSupabaseClient(supabaseClient);

  return supabaseClient;
}

export function hasSupabaseConfig() {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export async function getSupabaseAuthSettings() {
  if (!supabaseUrl || !supabaseAnonKey || typeof fetch !== "function") {
    return null;
  }

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
      },
    });

    if (!response.ok) {
      return null;
    }

    return await response.json();
  } catch {
    return null;
  }
}
