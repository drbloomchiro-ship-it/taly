import React, { Suspense, lazy, useEffect, useState } from "react";
import { BugReportErrorFallback } from "./BugReportCenter";

const AdminBugReportsPage = lazy(() => import("./AdminBugReportsPage"));
const AuthApp = lazy(() => import("./AuthApp"));
const CreatorStudioStandalone = lazy(() => import("./CreatorStudioStandalone"));
const LegacyApp = lazy(() => import("./App"));
const TalyV2App = lazy(() => import("./TalyV2App"));

function markAppReady() {
  if (typeof document === "undefined") {
    return;
  }

  document.documentElement.classList.add("taly-app-ready");

  try {
    if (typeof window !== "undefined" && typeof window.__talyReleaseInitialScrollLock === "function") {
      window.__talyReleaseInitialScrollLock();
    }
  } catch {}
}

function RouteLoadingFallback({ label = "Opening TALY" }) {
  return (
    <main
      aria-busy="true"
      aria-live="polite"
      style={{
        minHeight: "var(--taly-app-height, 100dvh)",
        display: "grid",
        placeItems: "center",
        padding: "24px",
        background: "#05070c",
        color: "#fff",
        fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
      }}
    >
      <section
        style={{
          width: "min(100%, 420px)",
          display: "grid",
          gap: "12px",
          padding: "22px",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: "18px",
          background: "rgba(255,255,255,0.06)",
          boxShadow: "0 24px 70px rgba(0,0,0,0.32)",
        }}
      >
        <strong style={{ fontSize: "1.35rem", lineHeight: 1.1 }}>{label}</strong>
        <p style={{ margin: 0, color: "rgba(255,255,255,0.72)", lineHeight: 1.5 }}>
          Preparing the secure TALY screen.
        </p>
      </section>
    </main>
  );
}

function StartupError() {
  useEffect(() => {
    markAppReady();
  }, []);

  return <BugReportErrorFallback />;
}

function isLikelyModuleLoadFailure(error) {
  const message = String(error?.message || error || "").toLowerCase();
  return (
    message.includes("importing a module script failed") ||
    message.includes("failed to fetch dynamically imported module") ||
    message.includes("error loading dynamically imported module") ||
    message.includes("unable to preload")
  );
}

class BootErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    if (
      isLikelyModuleLoadFailure(error) &&
      typeof window !== "undefined" &&
      typeof window.__talyRecoverFromModuleLoadFailure === "function" &&
      window.__talyRecoverFromModuleLoadFailure(error)
    ) {
      return;
    }
  }

  render() {
    if (this.state.error) {
      return <StartupError />;
    }

    return this.props.children;
  }
}

export default function BootApp() {
  const [pathname, setPathname] = useState(() =>
    typeof window === "undefined" ? "/" : window.location.pathname,
  );

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const handlePathChange = () => {
      setPathname(window.location.pathname);
    };

    window.addEventListener("popstate", handlePathChange);
    return () => {
      window.removeEventListener("popstate", handlePathChange);
    };
  }, []);

  const normalizedPathname = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const isCreatorStudioRoute = /^\/creator-studio\/?$/.test(pathname);
  const isAdminBugReportsRoute = /^\/admin\/bug-reports\/?$/.test(pathname);
  const isAuthRoute = /^\/auth\/(signin|signup|verify|verified|callback|reset-password)\/?$/.test(pathname);
  const isAcceptTermsRoute = /^\/accept-terms\/?$/.test(pathname);
  const isV2BattleFeedRoute =
    normalizedPathname === "/" ||
    normalizedPathname === "/home" ||
    normalizedPathname === "/feed" ||
    normalizedPathname === "/battles" ||
    /^\/battles\/[^/]+$/.test(normalizedPathname);
  const isV2LegalRoute = /^\/(?:terms|dmca|copyright|community-guidelines|guidelines)$/.test(normalizedPathname);
  const RootComponent = isAdminBugReportsRoute
    ? AdminBugReportsPage
    : isCreatorStudioRoute
    ? CreatorStudioStandalone
    : isAuthRoute || isAcceptTermsRoute
      ? AuthApp
      : isV2BattleFeedRoute || isV2LegalRoute
        ? TalyV2App
        : LegacyApp;
  const routeFallbackLabel =
    isAuthRoute || isAcceptTermsRoute
      ? "Opening secure sign-in"
      : isAdminBugReportsRoute
        ? "Opening bug reports"
      : isCreatorStudioRoute
        ? "Opening Creator Studio"
        : "Opening TALY";

  return (
    <BootErrorBoundary>
      <Suspense fallback={<RouteLoadingFallback label={routeFallbackLabel} />}>
        <RootComponent />
      </Suspense>
    </BootErrorBoundary>
  );
}
