import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./index.css";
import { ArrowRight, CheckCircle2, ChevronLeft, LoaderCircle, Mail, ShieldCheck } from "lucide-react";
import { createUserProfile } from "../lib/createUser";
import LegalClickwrapBlock from "./LegalClickwrapBlock";
import {
  clearPendingVerificationEmail,
  clearVerifiedEmail,
  getAuthCallbackRedirectUrl,
  getOAuthSignInErrorMessage,
  isMissingPkceVerifierError,
  isEmailPasswordUser,
  isSupabaseUserEmailVerified,
  mapEmailSignInError,
  mapEmailSignUpError,
  mapOAuthCallbackError,
  mapVerificationCallbackError,
  mapVerificationResendError,
  maskEmailAddress,
  readPendingVerificationEmail,
  readVerificationResendCooldown,
  readVerifiedEmail,
  storePendingVerificationEmail,
  storeVerificationResendCooldown,
  storeVerifiedEmail,
} from "./authEmailFlow";
import {
  buildLocalCurrentLegalDocuments,
  buildLegalAcceptancePayload,
  fetchCurrentLegalStatus,
  normalizeCurrentLegalDocuments,
  recordLegalAcceptance,
} from "./legalAcceptanceClient";
import { clearSupabaseAuthStorage, clearSupabasePkceState, getSupabaseClient } from "./supabaseClient";
import { buildTalySiteUrl, CANONICAL_TALY_PUBLIC_ORIGIN } from "./siteConfig";
import { completeSupabaseAuthCallback, startSupabaseOAuthRedirect } from "./oauthAuthFlow";
import { clearStaleOAuthBrowserState } from "./staleOAuthState";
import PublicTalyHeader from "./PublicTalyHeader";

const TALY_REDIRECT_AFTER_LOGIN_KEY = "redirect_after_login";
const AUTH_REQUEST_TIMEOUT_MS = 15_000;
const OAUTH_START_TIMEOUT_MS = 10_000;
const OAUTH_REDIRECT_UI_TIMEOUT_MS = 8_000;
const OAUTH_EXTERNAL_HANDOFF_TIMEOUT_MS = 30_000;
const EXPIRED_SIGN_IN_LINK_MESSAGE = "Your sign-in session expired. Please start again.";
const AUTH_TEMPORARILY_UNAVAILABLE_MESSAGE = "Sign-in is temporarily unavailable. Please try again later.";
const authRouteMatcher = /^\/auth\/(signin|signup|verify|verified|callback|reset-password)\/?$/;
const acceptTermsMatcher = /^\/accept-terms\/?$/;

function isAuthRoute(pathname = "") {
  return authRouteMatcher.test(pathname) || acceptTermsMatcher.test(pathname);
}

function getRouteKey(pathname = "/") {
  if (acceptTermsMatcher.test(pathname)) {
    return "accept-terms";
  }

  const match = pathname.match(/^\/auth\/([^/]+)/);
  return match?.[1] || "signin";
}

function sanitizeRedirectPath(candidate = "") {
  const trimmed = String(candidate || "").trim();

  if (!trimmed || !trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/";
  }

  if (isAuthRoute(trimmed)) {
    return "/";
  }

  return trimmed;
}

function readStoredRedirect() {
  if (typeof window === "undefined") {
    return "/";
  }

  try {
    return sanitizeRedirectPath(window.localStorage.getItem(TALY_REDIRECT_AFTER_LOGIN_KEY) || "/");
  } catch {
    return "/";
  }
}

function writeStoredRedirect(pathname = "/") {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(TALY_REDIRECT_AFTER_LOGIN_KEY, sanitizeRedirectPath(pathname));
  } catch {}
}

function clearStoredRedirect() {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.removeItem(TALY_REDIRECT_AFTER_LOGIN_KEY);
  } catch {}
}

function resolveRedirectTarget(search = "") {
  if (typeof window === "undefined") {
    return "/";
  }

  const params = new URLSearchParams(search || window.location.search || "");
  const redirectParam = params.get("redirect") || params.get("next") || "";
  const resolved = sanitizeRedirectPath(redirectParam || readStoredRedirect());
  writeStoredRedirect(resolved);
  return resolved;
}

function navigate(pathname = "/", { replace = false } = {}) {
  if (typeof window === "undefined") {
    return;
  }

  const method = replace ? "replaceState" : "pushState";
  window.history[method](null, "", pathname);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function buildRouteHref(pathname, redirectPath) {
  const safeRedirect = sanitizeRedirectPath(redirectPath);
  return safeRedirect && safeRedirect !== "/"
    ? `${pathname}?redirect=${encodeURIComponent(safeRedirect)}`
    : pathname;
}

function isNonCanonicalAuthHost() {
  if (typeof window === "undefined") {
    return false;
  }

  return window.location.hostname === "talyvote.com" && authRouteMatcher.test(window.location.pathname);
}

function getCanonicalAuthUrl(pathname = "/auth/signin") {
  return new URL(pathname, `${CANONICAL_TALY_PUBLIC_ORIGIN}/`).toString();
}

function hasExpiredReason(search = "") {
  return new URLSearchParams(search || "").get("reason") === "expired";
}

function getRouteCopy(routeKey = "signin", expiredReason = false) {
  if (routeKey === "signin" && expiredReason) {
    return {
      eyebrow: "Sign-in expired",
      title: "Your sign-in session expired",
      body: "Start again with a clean Google sign-in.",
    };
  }

  switch (routeKey) {
    case "signup":
      return {
        eyebrow: "Create account",
        title: "Join TALY in seconds",
        body: "Quick email signup on mobile, iPad, and desktop with a faster handoff into the app.",
      };
    case "verify":
      return {
        eyebrow: "Verify email",
        title: "Check your inbox",
        body: "Open the verification link, then TALY will bring you straight in.",
      };
    case "verified":
      return {
        eyebrow: "Email ready",
        title: "Your account is confirmed",
        body: "Finish the quick handoff back into TALY.",
      };
    case "reset-password":
      return {
        eyebrow: "Reset password",
        title: "Get back in fast",
        body: "Request a reset or set a new password without leaving the flow.",
      };
    case "accept-terms":
      return {
        eyebrow: "One more step",
        title: "Review current terms",
        body: "Accept the latest TALY terms once, then continue into the app.",
      };
    case "callback":
      return {
        eyebrow: "Finishing sign-in",
        title: "Connecting your session",
        body: "TALY is verifying your account and preparing the app.",
      };
    default:
      return {
        eyebrow: "Sign in",
        title: "Welcome back to TALY",
        body: "Fast login built for phones, tablets, and desktop so you can get straight to battles.",
      };
  }
}

function normalizePublicErrorMessage(errorLike) {
  return String(
    errorLike instanceof Error
      ? errorLike.message
      : errorLike?.message || errorLike?.error_description || errorLike?.error || errorLike || "",
  ).trim();
}

function getSafePasswordResetError(errorLike) {
  const rawMessage = normalizePublicErrorMessage(errorLike);
  const message = rawMessage.toLowerCase();

  if (
    rawMessage === "Use a password with at least 8 characters." ||
    rawMessage === "Passwords must match."
  ) {
    return rawMessage;
  }

  if (
    message.includes("network") ||
    message.includes("fetch") ||
    message.includes("connection") ||
    message.includes("timed out") ||
    message.includes("too long")
  ) {
    return "Connection issue. Please try again.";
  }

  if (
    message.includes("expired") ||
    message.includes("invalid") ||
    message.includes("token") ||
    message.includes("code verifier") ||
    message.includes("pkce")
  ) {
    return "That password reset link is invalid or expired. Please request a new one.";
  }

  return "Password reset failed. Please try again.";
}

function syncUserProfileAfterAuth(session, source = "auth_app_callback") {
  const startedAt = Date.now();

  void createUserProfile(session)
    .then((result) => {
      const { error } = result || {};

      console.info("[TALY_AUTH_TIMING]", {
        event: "profile_sync_finished",
        source,
        durationMs: Date.now() - startedAt,
        ok: !error,
      });
    })
    .catch((error) => {
      console.warn("[TALY_AUTH_TIMING]", {
        event: "profile_sync_failed",
        source,
        durationMs: Date.now() - startedAt,
        message: error instanceof Error ? error.message : String(error || ""),
      });
    });
}

function buildTimeoutError(message) {
  const error = new Error(message);
  error.name = "AuthTimeoutError";
  return error;
}

function withTimeout(promise, timeoutMs, message) {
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

export default function AuthApp() {
  const [routeKey, setRouteKey] = useState(() =>
    typeof window === "undefined" ? "signin" : getRouteKey(window.location.pathname),
  );
  const [redirectTarget, setRedirectTarget] = useState(() =>
    typeof window === "undefined" ? "/" : resolveRedirectTarget(window.location.search),
  );
  const [expiredReason, setExpiredReason] = useState(() =>
    typeof window === "undefined" ? false : hasExpiredReason(window.location.search),
  );
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState(() => readVerifiedEmail() || readPendingVerificationEmail() || "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [status, setStatus] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [socialBusyProvider, setSocialBusyProvider] = useState("");
  const [resetMode, setResetMode] = useState("request");
  const [signupAccepted, setSignupAccepted] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [verificationCooldownUntil, setVerificationCooldownUntil] = useState(() => readVerificationResendCooldown());
  const [legalLoading, setLegalLoading] = useState(false);
  const [legalStatus, setLegalStatus] = useState({
    acceptance_required: false,
    current_documents: buildLocalCurrentLegalDocuments(),
    error: "",
  });
  const oauthRedirectTimeoutRef = useRef(0);
  const supabase = useMemo(() => getSupabaseClient(), []);
  const routeCopy = useMemo(() => getRouteCopy(routeKey, expiredReason), [expiredReason, routeKey]);
  const pendingEmail = useMemo(() => readPendingVerificationEmail() || email, [email, routeKey]);
  const clearOAuthRedirectTimeout = useCallback(() => {
    if (oauthRedirectTimeoutRef.current) {
      window.clearTimeout(oauthRedirectTimeoutRef.current);
      oauthRedirectTimeoutRef.current = 0;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearOAuthRedirectTimeout();
    };
  }, [clearOAuthRedirectTimeout]);
  const maskedPendingEmail = useMemo(() => maskEmailAddress(pendingEmail), [pendingEmail]);
  const resendSecondsRemaining = Math.max(0, Math.ceil((verificationCooldownUntil - Date.now()) / 1000));
  const currentLegalDocuments = useMemo(
    () => normalizeCurrentLegalDocuments(legalStatus.current_documents),
    [legalStatus.current_documents],
  );
  const termsDocument = currentLegalDocuments.find((document) => document.document_type === "terms");
  const privacyDocument = currentLegalDocuments.find((document) => document.document_type === "privacy");
  const legalLinksReady = Boolean(termsDocument?.published_url) && Boolean(privacyDocument?.published_url);

  useEffect(() => {
    if (typeof document === "undefined") {
      return undefined;
    }

    document.documentElement.classList.add("taly-app-ready");
    return undefined;
  }, []);

  const redirectToApp = useCallback(
    (nextPath = redirectTarget) => {
      clearVerifiedEmail();
      clearStoredRedirect();
      navigate(sanitizeRedirectPath(nextPath || "/"), { replace: true });
    },
    [redirectTarget],
  );

  const startFreshSignIn = useCallback(() => {
    clearOAuthRedirectTimeout();
    clearSupabaseAuthStorage();
    window.history.replaceState(null, "", "/auth/signin");
    window.location.replace(getCanonicalAuthUrl("/auth/signin"));
  }, [clearOAuthRedirectTimeout]);

  const openRoute = useCallback(
    (nextRouteKey) => {
      const nextPath = nextRouteKey === "accept-terms" ? "/accept-terms" : `/auth/${nextRouteKey}`;
      setStatus("");
      setErrorMessage("");
      setBusy(false);
      setRouteKey(nextRouteKey);
      navigate(buildRouteHref(nextPath, redirectTarget));
    },
    [redirectTarget],
  );

  const openVerificationForEmail = useCallback(
    (nextEmail = "", message = "Check your inbox to verify your TALY account.") => {
      const normalizedEmail = String(nextEmail || "").trim().toLowerCase();

      if (normalizedEmail) {
        storePendingVerificationEmail(normalizedEmail);
        setEmail(normalizedEmail);
      }

      setSession(null);
      setPassword("");
      setConfirmPassword("");
      openRoute("verify");
      setStatus(message);
    },
    [openRoute],
  );

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    if (isNonCanonicalAuthHost()) {
      window.location.replace(getCanonicalAuthUrl(`${window.location.pathname}${window.location.search}${window.location.hash}`));
      return undefined;
    }

    const handleRouteChange = () => {
      setRouteKey(getRouteKey(window.location.pathname));
      setRedirectTarget(resolveRedirectTarget(window.location.search));
      setExpiredReason(hasExpiredReason(window.location.search));
    };

    window.addEventListener("popstate", handleRouteChange);
    return () => {
      window.removeEventListener("popstate", handleRouteChange);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const clearOpeningProviderState = () => {
      setBusy(false);
      setSocialBusyProvider("");
      setStatus("");
    };

    window.addEventListener("pageshow", clearOpeningProviderState);
    window.addEventListener("focus", clearOpeningProviderState);

    return () => {
      window.removeEventListener("pageshow", clearOpeningProviderState);
      window.removeEventListener("focus", clearOpeningProviderState);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const preloadApp = () => {
      void import("./App");
    };

    if ("requestIdleCallback" in window) {
      const idleId = window.requestIdleCallback(preloadApp, { timeout: 900 });
      return () => window.cancelIdleCallback(idleId);
    }

    const timeoutId = globalThis.setTimeout(preloadApp, 300);
    return () => globalThis.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    if (!verificationCooldownUntil) {
      return undefined;
    }

    if (verificationCooldownUntil <= Date.now()) {
      storeVerificationResendCooldown(0);
      setVerificationCooldownUntil(0);
      return undefined;
    }

    const timerId = window.setInterval(() => {
      if (verificationCooldownUntil <= Date.now()) {
        storeVerificationResendCooldown(0);
        setVerificationCooldownUntil(0);
      }
    }, 1000);

    return () => {
      window.clearInterval(timerId);
    };
  }, [verificationCooldownUntil]);

  useEffect(() => {
    if (!supabase) {
      return undefined;
    }

    let active = true;

    const handleSession = async (nextSession) => {
      if (!active) {
        return;
      }

      if (nextSession?.user && isEmailPasswordUser(nextSession.user) && !isSupabaseUserEmailVerified(nextSession.user)) {
        const unverifiedEmail = String(nextSession.user.email || "").trim().toLowerCase();
        setSession(null);
        if (unverifiedEmail) {
          storePendingVerificationEmail(unverifiedEmail);
          setEmail(unverifiedEmail);
        }
        await supabase.auth.signOut().catch(() => {});

        if (!active) {
          return;
        }

        const currentRouteKey = typeof window === "undefined" ? routeKey : getRouteKey(window.location.pathname);
        if (!["verify", "callback", "reset-password"].includes(currentRouteKey)) {
          openVerificationForEmail(unverifiedEmail, "Please verify your email before signing in.");
        }
        return;
      }

      setSession(nextSession || null);
    };

    void supabase.auth.getSession().then(({ data }) => {
      void handleSession(data.session || null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) {
        return;
      }

      void handleSession(nextSession || null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [openVerificationForEmail, routeKey, supabase]);

  useEffect(() => {
    if (!session?.user?.email) {
      return;
    }

    setEmail((current) => current || String(session.user.email || "").trim().toLowerCase());
  }, [session?.user?.email]);

  useEffect(() => {
    if (!supabase || routeKey !== "accept-terms" || !session?.user?.id) {
      return;
    }

    let active = true;
    setLegalLoading(true);

    fetchCurrentLegalStatus({
      userId: session.user.id,
      email: session.user.email || "",
    })
      .then((result) => {
        if (!active) {
          return;
        }

        setLegalStatus({
          acceptance_required: Boolean(result?.acceptance_required),
          current_documents: normalizeCurrentLegalDocuments(result?.current_documents),
          error: "",
        });
      })
      .catch((error) => {
        if (!active) {
          return;
        }

        setLegalStatus({
          acceptance_required: false,
          current_documents: buildLocalCurrentLegalDocuments(),
          error: "We couldn't load the current TALY terms right now.",
        });
      })
      .finally(() => {
        if (active) {
          setLegalLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [routeKey, session?.user?.email, session?.user?.id, supabase]);

  useEffect(() => {
    if (!supabase || routeKey !== "callback") {
      return;
    }

    let active = true;

    const finishCallback = async () => {
      setBusy(true);
      setSocialBusyProvider("");
      setStatus("Finishing sign-in...");
      setErrorMessage("");

      try {
        const nextSession = await completeSupabaseAuthCallback({
          supabase,
          locationLike: window.location,
          timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
        });

        if (!active) {
          return;
        }

        if (isEmailPasswordUser(nextSession.user) && !isSupabaseUserEmailVerified(nextSession.user)) {
          throw new Error("That verification link is invalid or expired.");
        }

        syncUserProfileAfterAuth(nextSession);
        clearPendingVerificationEmail();
        storeVerifiedEmail(nextSession.user.email || "");
        if (nextSession.user.email) {
          setEmail(String(nextSession.user.email || "").trim().toLowerCase());
        }

        setStatus("Signed in. Opening TALY...");
        redirectToApp();
      } catch (error) {
        if (!active) {
          return;
        }

        const {
          data: { session: currentSession } = { session: null },
        } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
        const resolvedAuthProvider = String(
          currentSession?.user?.app_metadata?.provider ||
          currentSession?.user?.identities?.[0]?.provider ||
          "",
        ).trim().toLowerCase();
        const isSocialSession = Boolean(currentSession?.user) && !isEmailPasswordUser(currentSession.user);
        const resolvedAuthProviderLabel =
          resolvedAuthProvider === "apple" ? "Apple" : resolvedAuthProvider === "google" ? "Google" : "Social";
        setBusy(false);
        setSocialBusyProvider("");
        setStatus("");
        const isExpiredSignInLink = isMissingPkceVerifierError(error);
        setErrorMessage(
          isExpiredSignInLink
            ? EXPIRED_SIGN_IN_LINK_MESSAGE
            : isSocialSession
              ? mapOAuthCallbackError(error, resolvedAuthProviderLabel)
              : mapVerificationCallbackError(error),
        );
      }
    };

    void finishCallback();

    return () => {
      active = false;
    };
  }, [openRoute, redirectTarget, redirectToApp, routeKey, supabase]);

  useEffect(() => {
    if (!supabase || routeKey !== "reset-password") {
      return;
    }

    let active = true;

    const hydrateResetMode = async () => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");
      const authError = params.get("error_description") || params.get("error");

      if (authError) {
        setErrorMessage(mapVerificationCallbackError(authError));
        return;
      }

      if (!code) {
        setResetMode("request");
        return;
      }

      setBusy(true);
      setStatus("Preparing your password reset...");
      try {
        const { error } = await withTimeout(
          supabase.auth.exchangeCodeForSession(code),
          AUTH_REQUEST_TIMEOUT_MS,
          "Password reset verification took too long. Please try again.",
        );
        if (error) {
          throw error;
        }
        const {
          data: { session: resetSession },
        } = await withTimeout(
          supabase.auth.getSession(),
          AUTH_REQUEST_TIMEOUT_MS,
          "Session check took too long. Please request a new reset link.",
        );
        if (!active) {
          return;
        }
        if (resetSession?.user?.email) {
          setEmail(String(resetSession.user.email || "").trim().toLowerCase());
        }
        setResetMode("update");
        setStatus("Create a new password to finish signing in.");
      } catch (error) {
        if (!active) {
          return;
        }
        setResetMode("request");
        setErrorMessage(getSafePasswordResetError(error));
      } finally {
        if (active) {
          setBusy(false);
        }
      }
    };

    void hydrateResetMode();

    return () => {
      active = false;
    };
  }, [routeKey, supabase]);

  useEffect(() => {
    if (!session?.user?.id) {
      return;
    }

    if (isEmailPasswordUser(session.user) && !isSupabaseUserEmailVerified(session.user)) {
      return;
    }

    if (routeKey === "signin" || routeKey === "signup" || routeKey === "verified") {
      redirectToApp();
    }
  }, [redirectToApp, routeKey, session]);

  const submitSignIn = useCallback(async () => {
    if (!supabase) {
      setErrorMessage(AUTH_TEMPORARILY_UNAVAILABLE_MESSAGE);
      return;
    }

    setBusy(true);
    setStatus("Signing you in...");
    setErrorMessage("");

    const normalizedEmail = email.trim().toLowerCase();
    let signInResult;

    try {
      signInResult = await withTimeout(
        supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        }),
        AUTH_REQUEST_TIMEOUT_MS,
        "Sign in took too long. Check your connection and try again.",
      );
    } catch (error) {
      setBusy(false);
      setErrorMessage(mapEmailSignInError(error).message);
      return;
    }

    const { data, error } = signInResult;

    if (error || !data?.session) {
      const mapped = mapEmailSignInError(error);
      if (mapped.kind === "unverified") {
        openVerificationForEmail(normalizedEmail, mapped.message);
        return;
      }

      setBusy(false);
      setErrorMessage(mapped.message);
      return;
    }

    if (isEmailPasswordUser(data.session.user) && !isSupabaseUserEmailVerified(data.session.user)) {
      await supabase.auth.signOut().catch(() => {});
      openVerificationForEmail(normalizedEmail, "Please verify your email before signing in.");
      return;
    }

    void createUserProfile(data.session).catch(() => {});
    setStatus("Signed in. Opening TALY...");
    redirectToApp();
  }, [email, openVerificationForEmail, password, redirectToApp, supabase]);

  const submitSignUp = useCallback(async () => {
    if (!supabase) {
      setErrorMessage(AUTH_TEMPORARILY_UNAVAILABLE_MESSAGE);
      return;
    }

    setBusy(true);
    setStatus("Creating your account...");
    setErrorMessage("");

    const normalizedEmail = email.trim().toLowerCase();
    const redirectTo = getAuthCallbackRedirectUrl();
    let signUpResult;

    try {
      signUpResult = await withTimeout(
        supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            emailRedirectTo: redirectTo,
            data: {
              signup_method: "email",
            },
          },
        }),
        AUTH_REQUEST_TIMEOUT_MS,
        "Account creation took too long. Check your connection and try again.",
      );
    } catch (error) {
      setBusy(false);
      setErrorMessage(mapEmailSignUpError(error));
      return;
    }

    const { data, error } = signUpResult;

    if (error) {
      setBusy(false);
      setErrorMessage(mapEmailSignUpError(error));
      return;
    }

    if (data?.session) {
      await supabase.auth.signOut().catch(() => {});
    }

    openVerificationForEmail(normalizedEmail, "Check your inbox to verify your TALY account.");
  }, [email, openVerificationForEmail, password, supabase]);

  const submitPasswordReset = useCallback(async () => {
    if (!supabase) {
      setErrorMessage(AUTH_TEMPORARILY_UNAVAILABLE_MESSAGE);
      return;
    }

    setBusy(true);
    setStatus(resetMode === "update" ? "Saving your new password..." : "Sending reset email...");
    setErrorMessage("");

    try {
      if (resetMode === "update") {
        if (!password || password.length < 8) {
          throw new Error("Use a password with at least 8 characters.");
        }

        if (password !== confirmPassword) {
          throw new Error("Passwords must match.");
        }

        const { error } = await withTimeout(
          supabase.auth.updateUser({ password }),
          AUTH_REQUEST_TIMEOUT_MS,
          "Password update took too long. Please try again.",
        );
        if (error) {
          throw error;
        }

        setStatus("Password updated. Signing you in...");
        redirectToApp();
        return;
      }

      const { error } = await withTimeout(
        supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
          redirectTo: buildTalySiteUrl("/auth/reset-password"),
        }),
        AUTH_REQUEST_TIMEOUT_MS,
        "Password reset email took too long. Check your connection and try again.",
      );

      if (error) {
        throw error;
      }

      setStatus("Password reset link sent. Check your email.");
    } catch (error) {
      setErrorMessage(getSafePasswordResetError(error));
    } finally {
      setBusy(false);
    }
  }, [confirmPassword, email, password, redirectToApp, resetMode, supabase]);

  const submitAcceptTerms = useCallback(async () => {
    if (!supabase || !session?.access_token || !session?.user?.id) {
      setErrorMessage("Sign in to continue.");
      openRoute("signin");
      return;
    }

    setBusy(true);
    setStatus("Saving your acceptance...");
    setErrorMessage("");

    try {
      await recordLegalAcceptance({
        accessToken: session.access_token,
        payload: buildLegalAcceptancePayload({
          context: "accept_terms",
          buttonLabel: "Accept and Continue",
          email: session.user.email || "",
          userId: session.user.id,
          path: "/accept-terms",
        }),
      });

      redirectToApp();
    } catch (error) {
      setErrorMessage("We couldn't save your acceptance. Please try again.");
      setBusy(false);
    }
  }, [openRoute, redirectToApp, session?.access_token, session?.user?.email, session?.user?.id, supabase]);

  const submitSocial = useCallback(
    async (provider, label, { fullCleanup = false } = {}) => {
      if (!supabase) {
        setErrorMessage(AUTH_TEMPORARILY_UNAVAILABLE_MESSAGE);
        return;
      }

      setBusy(true);
      setSocialBusyProvider(provider);
      setStatus(`Opening ${label}...`);
      setErrorMessage("");
      clearOAuthRedirectTimeout();
      oauthRedirectTimeoutRef.current = window.setTimeout(() => {
        setBusy(false);
        setSocialBusyProvider((current) => (current === provider ? "" : current));
        setStatus("");
        setErrorMessage((current) => current || getOAuthSignInErrorMessage(label));
      }, OAUTH_REDIRECT_UI_TIMEOUT_MS);

      try {
        writeStoredRedirect(redirectTarget);
        if (fullCleanup) {
          await supabase.auth.signOut().catch(() => {});
          clearStaleOAuthBrowserState();
        } else {
          clearSupabasePkceState();
        }
        const oauthUrl = await startSupabaseOAuthRedirect({
          supabase,
          provider,
          label,
          timeoutMs: OAUTH_START_TIMEOUT_MS,
          timeoutMessage: `${label} sign-in took too long to open. Check your connection and try again.`,
        });
        clearOAuthRedirectTimeout();
        if (provider === "apple") {
          setBusy(false);
          setSocialBusyProvider("");
          setStatus("");
        } else {
          setStatus(`Opening ${label} sign-in...`);
        }
        if (oauthUrl) {
          try {
            if (provider === "apple") {
              window.location.replace(oauthUrl);
            } else {
              window.location.assign(oauthUrl);
            }
          } catch {}
        }
        if (provider === "apple") {
          return;
        }

        oauthRedirectTimeoutRef.current = window.setTimeout(() => {
          if (document.visibilityState === "hidden") {
            return;
          }

          setBusy(false);
          setSocialBusyProvider((current) => (current === provider ? "" : current));
          setStatus(`${label} sign-in is still opening. If nothing happened, tap ${label} again.`);
          if (oauthUrl) {
            try {
              window.location.assign(oauthUrl);
            } catch {}
          }
        }, OAUTH_EXTERNAL_HANDOFF_TIMEOUT_MS);
      } catch (error) {
        clearOAuthRedirectTimeout();
        setBusy(false);
        setSocialBusyProvider("");
        setStatus("");
        setErrorMessage(mapOAuthCallbackError(error, label));
      }
    },
    [clearOAuthRedirectTimeout, redirectTarget, supabase],
  );

  const startFreshGoogleSignIn = useCallback(() => {
    void submitSocial("google", "Google", { fullCleanup: true });
  }, [submitSocial]);

  const resendVerification = useCallback(async () => {
    if (!supabase) {
      setErrorMessage(AUTH_TEMPORARILY_UNAVAILABLE_MESSAGE);
      return;
    }

    if (!pendingEmail || resendSecondsRemaining > 0) {
      return;
    }

    setBusy(true);
    setStatus("Sending another verification email...");
    setErrorMessage("");

    try {
      const { error } = await withTimeout(
        supabase.auth.resend({
          type: "signup",
          email: pendingEmail,
          options: {
            emailRedirectTo: getAuthCallbackRedirectUrl(),
          },
        }),
        AUTH_REQUEST_TIMEOUT_MS,
        "Verification email took too long to send. Please try again.",
      );

      if (error) {
        throw error;
      }

      const nextCooldown = Date.now() + 60_000;
      storeVerificationResendCooldown(nextCooldown);
      setVerificationCooldownUntil(nextCooldown);
      setStatus("Verification email sent.");
    } catch (error) {
      setErrorMessage(mapVerificationResendError(error));
    } finally {
      setBusy(false);
    }
  }, [pendingEmail, resendSecondsRemaining, supabase]);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase());
  const passwordValid = password.length >= 8;
  const canSubmitSignIn = emailValid && passwordValid && !busy;
  const canSubmitSignUp = canSubmitSignIn && password === confirmPassword && signupAccepted && legalLinksReady;
  const canSubmitReset =
    resetMode === "update"
      ? password.length >= 8 && password === confirmPassword && !busy
      : emailValid && !busy;
  const termsDocumentLinks = currentLegalDocuments
    .map((document) => document?.published_url)
    .filter(Boolean)
    .slice(0, 2);

  return (
    <main className="taly-auth-shell">
      <PublicTalyHeader />
      <div className="auth-route-shell taly-auth-route-shell">
        <div className="auth-route-inner">
          <section className="glass-card auth-standalone-panel taly-auth-panel">
            <div className="taly-auth-hero">
              <div className="taly-auth-brand-row">
                <a className="taly-auth-back-link" href="/battles">
                  <ChevronLeft className="h-4 w-4" />
                  <span>Back to TALY</span>
                </a>
                <span className="profile-status-pill">{routeCopy.eyebrow}</span>
              </div>
              <div className="profile-auth-hero-copy">
                <h1 className="auth-title-ios">{routeCopy.title}</h1>
                <p className="profile-helper-copy">{routeCopy.body}</p>
              </div>
            </div>

            {routeKey === "signin" || routeKey === "signup" ? (
              <div className="profile-field-grid">
                {routeKey === "signin" && expiredReason ? (
                  <div className="taly-auth-message-stack">
                    <div className="taly-auth-icon-badge">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <p className="profile-helper-copy">{EXPIRED_SIGN_IN_LINK_MESSAGE}</p>
                    <button type="button" className="auth-primary-button" onClick={startFreshGoogleSignIn} disabled={busy}>
                      {socialBusyProvider === "google" ? (
                        <>
                          <LoaderCircle className="h-4 w-4 taly-spin" />
                          Opening Google...
                        </>
                      ) : (
                        "Start fresh sign-in"
                      )}
                    </button>
                  </div>
                ) : null}
                <div className="taly-auth-social-grid">
                  <button
                    type="button"
                    className="auth-provider-button auth-provider-button-google"
                    onClick={() => submitSocial("google", "Google")}
                    disabled={busy}
                    aria-busy={socialBusyProvider === "google"}
                  >
                    {socialBusyProvider === "google" ? (
                      <>
                        <LoaderCircle className="h-4 w-4 taly-spin" />
                        Opening Google...
                      </>
                    ) : (
                      "Continue with Google"
                    )}
                  </button>
                  <button
                    type="button"
                    className="auth-provider-button auth-provider-button-apple"
                    onClick={() => submitSocial("apple", "Apple")}
                    disabled={busy}
                    aria-busy={socialBusyProvider === "apple"}
                  >
                    {socialBusyProvider === "apple" ? (
                      <>
                        <LoaderCircle className="h-4 w-4 taly-spin" />
                        Opening Apple...
                      </>
                    ) : (
                      "Continue with Apple"
                    )}
                  </button>
                </div>

                <div className="taly-auth-divider">
                  <span>or use email</span>
                </div>

                <label className="profile-field">
                  <span>Email</span>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                  />
                </label>

                <label className="profile-field">
                  <span>Password</span>
                  <input
                    type="password"
                    autoComplete={routeKey === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 8 characters"
                  />
                </label>

                {routeKey === "signup" ? (
                  <>
                    <label className="profile-field">
                      <span>Confirm password</span>
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        placeholder="Repeat your password"
                      />
                    </label>

                    <LegalClickwrapBlock
                      checkboxId="auth-signup-legal-clickwrap"
                      checked={signupAccepted}
                      onCheckedChange={setSignupAccepted}
                      termsUrl={termsDocument?.published_url || "/terms"}
                      privacyUrl={privacyDocument?.published_url || "/privacy"}
                      disabled={!legalLinksReady}
                      errorMessage={legalLinksReady ? "" : "Terms and Privacy links are loading. Please try again."}
                      linkConnectorText=" and "
                      trailingText=", and I consent to the use of electronic records and electronic signatures."
                      noticeText="By creating an account, I acknowledge that I am providing an electronic signature and agree to be legally bound by these terms."
                    />
                  </>
                ) : (
                  <button type="button" className="auth-inline-link auth-inline-link-subtle taly-auth-inline-button" onClick={() => openRoute("reset-password")}>
                    Forgot password?
                  </button>
                )}

                <button
                  type="button"
                  className="auth-primary-button"
                  onClick={routeKey === "signup" ? submitSignUp : submitSignIn}
                  disabled={routeKey === "signup" ? !canSubmitSignUp : !canSubmitSignIn}
                >
                  {busy ? <LoaderCircle className="h-4 w-4 taly-spin" /> : <ArrowRight className="h-4 w-4" />}
                  <span>{routeKey === "signup" ? "Create Account" : "Sign In"}</span>
                </button>

                <p className="auth-legal-copy">
                  {routeKey === "signup" ? "Already have an account?" : "Need an account?"}{" "}
                  <button
                    type="button"
                    className="auth-inline-link auth-inline-link-strong taly-auth-inline-button"
                    onClick={() => openRoute(routeKey === "signup" ? "signin" : "signup")}
                  >
                    {routeKey === "signup" ? "Sign in" : "Create one"}
                  </button>
                </p>
              </div>
            ) : null}

            {routeKey === "verify" ? (
              <div className="taly-auth-message-stack">
                <div className="taly-auth-icon-badge">
                  <Mail className="h-5 w-5" />
                </div>
                <p className="profile-helper-copy">
                  {maskedPendingEmail
                    ? `We sent a verification link to ${maskedPendingEmail}.`
                    : "We sent your verification link. Open it to continue."}
                </p>
                <button type="button" className="auth-primary-button" onClick={resendVerification} disabled={busy || resendSecondsRemaining > 0}>
                  <span>{resendSecondsRemaining > 0 ? `Resend in ${resendSecondsRemaining}s` : "Resend email"}</span>
                </button>
                <button type="button" className="auth-ghost-button" onClick={() => openRoute("signin")}>
                  Back to sign in
                </button>
              </div>
            ) : null}

            {routeKey === "verified" ? (
              <div className="taly-auth-message-stack">
                <div className="taly-auth-icon-badge success">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <p className="profile-helper-copy">Your email is verified. Continue into TALY.</p>
                <button type="button" className="auth-primary-button" onClick={() => redirectToApp()}>
                  Continue
                </button>
              </div>
            ) : null}

            {routeKey === "callback" ? (
              <div className="taly-auth-message-stack">
                {!errorMessage ? (
                  <div className="taly-auth-icon-badge">
                    <LoaderCircle className="h-5 w-5 taly-spin" />
                  </div>
                ) : null}
                <p className="profile-helper-copy">
                  {errorMessage ? "We couldn't finish sign-in." : "Verifying your account and loading TALY."}
                </p>
                {errorMessage ? (
                  <a className="auth-ghost-button" href={getCanonicalAuthUrl("/auth/signin")} onClick={startFreshSignIn}>
                    Start fresh sign-in
                  </a>
                ) : null}
              </div>
            ) : null}

            {routeKey === "reset-password" ? (
              <div className="profile-field-grid">
                <label className="profile-field">
                  <span>Email</span>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    disabled={resetMode === "update"}
                  />
                </label>

                {resetMode === "update" ? (
                  <>
                    <label className="profile-field">
                      <span>New password</span>
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="At least 8 characters"
                      />
                    </label>
                    <label className="profile-field">
                      <span>Confirm password</span>
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        placeholder="Repeat your password"
                      />
                    </label>
                  </>
                ) : null}

                <button type="button" className="auth-primary-button" onClick={submitPasswordReset} disabled={!canSubmitReset}>
                  {resetMode === "update" ? "Save new password" : "Send reset email"}
                </button>
                <button type="button" className="auth-ghost-button" onClick={() => openRoute("signin")}>
                  Back to sign in
                </button>
              </div>
            ) : null}

            {routeKey === "accept-terms" ? (
              <div className="taly-auth-message-stack taly-auth-legal-stack">
                <div className="taly-auth-icon-badge">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <p className="profile-helper-copy">
                  Accept the current TALY terms once to finish entering the app.
                </p>
                {termsDocumentLinks.length ? (
                  <div className="taly-auth-legal-links">
                    {termsDocumentLinks.map((href, index) => (
                      <a key={`${href}-${index}`} className="auth-legal-link" href={href} target="_blank" rel="noreferrer">
                        {index === 0 ? "Open Terms" : "Open Privacy"}
                      </a>
                    ))}
                  </div>
                ) : null}
                <label className="taly-auth-checkbox">
                  <input type="checkbox" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} />
                  <span>I reviewed the current TALY terms and privacy documents.</span>
                </label>
                <button type="button" className="auth-primary-button" onClick={submitAcceptTerms} disabled={!termsAccepted || busy}>
                  {busy ? "Saving..." : "Accept and Continue"}
                </button>
                {legalStatus.acceptance_required === false && !legalLoading ? (
                  <button type="button" className="auth-ghost-button" onClick={() => redirectToApp()}>
                    Continue to TALY
                  </button>
                ) : null}
              </div>
            ) : null}

            {status ? <p className="profile-helper-copy auth-status-copy">{status}</p> : null}
            {errorMessage ? <p className="auth-field-error">{errorMessage}</p> : null}
            {legalStatus.error && routeKey === "accept-terms" ? <p className="auth-field-error">{legalStatus.error}</p> : null}
          </section>
        </div>
      </div>
    </main>
  );
}
