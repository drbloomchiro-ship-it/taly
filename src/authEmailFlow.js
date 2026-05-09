import { buildTalySiteUrl } from "./siteConfig.js";

const PENDING_EMAIL_KEY = "taly-pending-verification-email";
const VERIFIED_EMAIL_KEY = "taly-verified-email";
const RESEND_COOLDOWN_KEY = "taly-verification-resend-available-at";

function safeStorage(method, ...args) {
  if (typeof window === "undefined") {
    return "";
  }

  try {
    return window.sessionStorage[method](...args);
  } catch {
    return "";
  }
}

export function getAuthCallbackRedirectUrl() {
  return buildTalySiteUrl("/auth/callback");
}

export function maskEmailAddress(value = "") {
  const email = String(value || "").trim().toLowerCase();

  if (!email || !email.includes("@")) {
    return "";
  }

  const [localPart, domainPart] = email.split("@");
  const [domainName = "", tld = ""] = domainPart.split(".");
  const localVisible = localPart.slice(0, Math.min(2, localPart.length));
  const domainVisible = domainName.slice(0, Math.min(2, domainName.length));

  return `${localVisible}${localPart.length > 2 ? "***" : "*"}@${domainVisible}${domainName.length > 2 ? "***" : "*"}${tld ? `.${tld}` : ""}`;
}

export function storePendingVerificationEmail(email = "") {
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (!normalizedEmail) {
    return;
  }

  safeStorage("setItem", PENDING_EMAIL_KEY, normalizedEmail);
}

export function readPendingVerificationEmail() {
  return String(safeStorage("getItem", PENDING_EMAIL_KEY) || "").trim().toLowerCase();
}

export function clearPendingVerificationEmail() {
  safeStorage("removeItem", PENDING_EMAIL_KEY);
}

export function storeVerifiedEmail(email = "") {
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (!normalizedEmail) {
    return;
  }

  safeStorage("setItem", VERIFIED_EMAIL_KEY, normalizedEmail);
}

export function readVerifiedEmail() {
  return String(safeStorage("getItem", VERIFIED_EMAIL_KEY) || "").trim().toLowerCase();
}

export function clearVerifiedEmail() {
  safeStorage("removeItem", VERIFIED_EMAIL_KEY);
}

export function storeVerificationResendCooldown(timestamp = 0) {
  const nextValue = Number(timestamp || 0);

  if (!Number.isFinite(nextValue) || nextValue <= 0) {
    safeStorage("removeItem", RESEND_COOLDOWN_KEY);
    return;
  }

  safeStorage("setItem", RESEND_COOLDOWN_KEY, String(nextValue));
}

export function readVerificationResendCooldown() {
  const rawValue = Number(safeStorage("getItem", RESEND_COOLDOWN_KEY) || 0);
  return Number.isFinite(rawValue) ? rawValue : 0;
}

export function isSupabaseUserEmailVerified(user) {
  if (!user) {
    return false;
  }

  return Boolean(
    user.email_confirmed_at ||
      user.confirmed_at ||
      user.user_metadata?.email_verified ||
      user.app_metadata?.email_verified,
  );
}

export function isEmailPasswordUser(user) {
  if (!user) {
    return false;
  }

  const provider =
    String(user.app_metadata?.provider || "").trim().toLowerCase() ||
    String(user.user_metadata?.provider || "").trim().toLowerCase();

  if (provider) {
    return provider === "email";
  }

  return Array.isArray(user.identities)
    ? user.identities.some((identity) => String(identity?.provider || "").toLowerCase() === "email")
    : true;
}

export function looksLikeObfuscatedSignUpResponse(data) {
  const identities = Array.isArray(data?.user?.identities) ? data.user.identities : null;
  return Boolean(data?.user && !data?.session && identities && identities.length === 0);
}

function normalizeMessage(errorLike) {
  return String(
    errorLike instanceof Error
      ? errorLike.message
      : errorLike?.message || errorLike?.error_description || errorLike?.error || "",
  )
    .trim()
    .toLowerCase();
}

export function mapEmailSignUpError(errorLike) {
  const message = normalizeMessage(errorLike);

  if (!message) {
    return "We couldn’t complete sign up. Please try again or use sign in if you already have an account.";
  }

  if (
    message.includes("network") ||
    message.includes("fetch") ||
    message.includes("connection") ||
    message.includes("timed out")
  ) {
    return "Connection issue. Please try again.";
  }

  if (
    message.includes("already") ||
    message.includes("registered") ||
    message.includes("exists") ||
    message.includes("duplicate")
  ) {
    return "We couldn’t complete sign up. Please try again or use sign in if you already have an account.";
  }

  return "We couldn’t complete sign up. Please try again or use sign in if you already have an account.";
}

export function mapEmailSignInError(errorLike) {
  const message = normalizeMessage(errorLike);

  if (!message) {
    return {
      kind: "unknown",
      message: "We couldn’t sign you in. Please try again.",
    };
  }

  if (
    message.includes("email not confirmed") ||
    message.includes("email_not_confirmed") ||
    message.includes("not confirmed")
  ) {
    return {
      kind: "unverified",
      message: "Please verify your email before signing in.",
    };
  }

  if (
    message.includes("invalid login") ||
    message.includes("invalid_credentials") ||
    message.includes("invalid credentials") ||
    message.includes("invalid email or password")
  ) {
    return {
      kind: "credentials",
      message: "Email or password didn’t match. Try again.",
    };
  }

  if (
    message.includes("network") ||
    message.includes("fetch") ||
    message.includes("connection") ||
    message.includes("timed out")
  ) {
    return {
      kind: "network",
      message: "Connection issue. Please try again.",
    };
  }

  return {
    kind: "unknown",
    message: "We couldn’t sign you in. Please try again.",
  };
}

export function mapVerificationResendError(errorLike) {
  const message = normalizeMessage(errorLike);

  if (
    message.includes("network") ||
    message.includes("fetch") ||
    message.includes("connection") ||
    message.includes("timed out")
  ) {
    return "Connection issue. Please try again.";
  }

  return "We couldn’t send another verification email right now. Please try again.";
}

export function mapVerificationCallbackError(errorLike) {
  const message = normalizeMessage(errorLike);

  if (
    message.includes("expired") ||
    message.includes("otp_expired") ||
    message.includes("token has expired")
  ) {
    return "That verification link is invalid or expired.";
  }

  if (
    message.includes("invalid") ||
    message.includes("token") ||
    message.includes("verification") ||
    message.includes("code verifier")
  ) {
    return "We couldn’t verify your email. Please request a new verification email.";
  }

  if (
    message.includes("network") ||
    message.includes("fetch") ||
    message.includes("connection") ||
    message.includes("timed out")
  ) {
    return "Connection issue. Please try again.";
  }

  return "We couldn’t verify your email. Please request a new verification email.";
}

export function getOAuthSignInErrorMessage(providerLabel = "Social") {
  return `${providerLabel} sign-in could not be completed. Please try again.`;
}

export function isMissingPkceVerifierError(errorLike) {
  const message = normalizeMessage(errorLike);

  return (
    message.includes("pkce") ||
    message.includes("code verifier") ||
    message.includes("auth code and code verifier") ||
    message.includes("invalid flow state")
  );
}

export function mapOAuthCallbackError(errorLike, providerLabel = "Social") {
  const message = normalizeMessage(errorLike);

  if (isMissingPkceVerifierError(message)) {
    return "This sign-in link expired. Please start again.";
  }

  if (
    message.includes("access_denied") ||
    message.includes("cancelled") ||
    message.includes("canceled") ||
    message.includes("user cancelled") ||
    message.includes("user canceled")
  ) {
    return `${providerLabel} sign-in was canceled. Try again when you're ready.`;
  }

  if (
    message.includes("duplicate") ||
    (message.includes("email") &&
      (message.includes("already") || message.includes("registered") || message.includes("exists")))
  ) {
    return "That email is already linked to another TALY sign-in method. Sign in with the existing method first, then try again.";
  }

  return getOAuthSignInErrorMessage(providerLabel);
}

export function getAuthErrorParams(locationLike) {
  const search = new URLSearchParams(locationLike?.search || "");
  const hash = new URLSearchParams(String(locationLike?.hash || "").replace(/^#/, ""));

  return {
    search,
    hash,
    error:
      search.get("error_description") ||
      search.get("error") ||
      hash.get("error_description") ||
      hash.get("error") ||
      "",
  };
}
