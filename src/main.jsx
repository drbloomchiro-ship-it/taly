import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import BugReportCenter from "./BugReportCenter";
import BootApp from "./BootApp";
import { installBugDiagnosticsCapture } from "./internalDiagnostics";
import { CANONICAL_TALY_PUBLIC_ORIGIN, isDisallowedPublicAppUrl, sanitizePublicAppUrl } from "./siteConfig";
import { redirectStaleOAuthErrorToExpiredSignIn } from "./staleOAuthState";

const MODULE_RECOVERY_KEY = "taly-module-recovery-v1";
const MODULE_RECOVERY_QUERY = "taly_refresh";
function redirectNonCanonicalTalyHostBeforeBoot() {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    if (window.location.hostname !== "talyvote.com") {
      return false;
    }

    window.location.replace(`${CANONICAL_TALY_PUBLIC_ORIGIN}${window.location.pathname}${window.location.search}${window.location.hash}`);
    return true;
  } catch {
    return false;
  }
}

/**
 * @typedef {Window & typeof globalThis & { __talyPublicUrlGuardInstalled?: boolean }} TalyWindow
 */

function installPublicUrlNavigationGuard() {
  /** @type {TalyWindow | undefined} */
  const talyWindow = typeof window !== "undefined" ? window : undefined;

  if (!talyWindow || talyWindow.__talyPublicUrlGuardInstalled) {
    return;
  }

  talyWindow.__talyPublicUrlGuardInstalled = true;

  try {
    if (isDisallowedPublicAppUrl(window.location.href)) {
      window.location.replace(sanitizePublicAppUrl(window.location.href));
      return;
    }
  } catch {
    // Keep booting if the browser refuses early URL inspection.
  }

  const sanitizeHistoryUrl = (url) => {
    if (typeof url !== "string" || !isDisallowedPublicAppUrl(url)) {
      return url;
    }

    return sanitizePublicAppUrl(url);
  };

  const originalPushState = window.history.pushState;
  const originalReplaceState = window.history.replaceState;

  window.history.pushState = function pushState(state, title, url) {
    return originalPushState.call(this, state, title, sanitizeHistoryUrl(url));
  };

  window.history.replaceState = function replaceState(state, title, url) {
    return originalReplaceState.call(this, state, title, sanitizeHistoryUrl(url));
  };

  window.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      /** @type {HTMLAnchorElement | null | undefined} */
      const link = target?.closest?.("a[href]");
      if (!link || !isDisallowedPublicAppUrl(link.href)) {
        return;
      }

      event.preventDefault();
      window.location.assign(sanitizePublicAppUrl(link.href));
    },
    true,
  );

  window.addEventListener(
    "submit",
    (event) => {
      const form = event.target instanceof HTMLFormElement ? event.target : null;
      if (!form?.action || !isDisallowedPublicAppUrl(form.action)) {
        return;
      }

      form.action = sanitizePublicAppUrl(form.action);
    },
    true,
  );
}

if (!redirectStaleOAuthErrorToExpiredSignIn() && !redirectNonCanonicalTalyHostBeforeBoot()) {
  installPublicUrlNavigationGuard();
}
installBugDiagnosticsCapture();

function isLikelyModuleLoadFailure(error) {
  const message = String(error?.message || error?.reason?.message || error || "").toLowerCase();
  return (
    message.includes("importing a module script failed") ||
    message.includes("failed to fetch dynamically imported module") ||
    message.includes("error loading dynamically imported module") ||
    message.includes("unable to preload")
  );
}

function recoverFromModuleLoadFailure(error) {
  if (typeof window === "undefined" || !isLikelyModuleLoadFailure(error)) {
    return false;
  }

  try {
    const currentValue = window.sessionStorage.getItem(MODULE_RECOVERY_KEY);
    const recoveryAlreadyAttempted = currentValue === "attempted";

    if (recoveryAlreadyAttempted) {
      return false;
    }

    window.sessionStorage.setItem(MODULE_RECOVERY_KEY, "attempted");
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set(MODULE_RECOVERY_QUERY, String(Date.now()));
    window.location.replace(nextUrl.toString());
    return true;
  } catch {
    window.location.reload();
    return true;
  }
}

if (typeof window !== "undefined") {
  window.__talyRecoverFromModuleLoadFailure = recoverFromModuleLoadFailure;
  window.addEventListener("vite:preloadError", (event) => {
    if (recoverFromModuleLoadFailure(event?.payload)) {
      event.preventDefault();
    }
  });
}

function getSpeedInsightsRoute() {
  if (typeof window === "undefined") {
    return "/";
  }

  return window.location.pathname || "/";
}

function shouldRenderSpeedInsights() {
  if (typeof window === "undefined") {
    return false;
  }

  const hostname = String(window.location.hostname || "").toLowerCase();
  return !["localhost", "127.0.0.1", "::1", ""].includes(hostname);
}

const talyViewportMetrics = {
  appHeight: 0,
  battleHeight: 0,
  width: 0,
  rafId: 0,
};

function setRootCssPixelValue(name, value) {
  if (typeof document === "undefined" || !Number.isFinite(value) || value <= 0) {
    return;
  }

  const nextValue = `${Math.round(value)}px`;
  if (document.documentElement.style.getPropertyValue(name) !== nextValue) {
    document.documentElement.style.setProperty(name, nextValue);
  }
}

function syncTalyViewportHeight(event = null) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  const viewport = window.visualViewport;
  const layoutHeight = Math.max(320, Math.round(window.innerHeight || document.documentElement.clientHeight || 0));
  const layoutWidth = Math.max(320, Math.round(window.innerWidth || document.documentElement.clientWidth || 0));
  const visualHeight = Math.max(320, Math.round(viewport?.height || layoutHeight));
  const visualWidth = Math.max(320, Math.round(viewport?.width || layoutWidth));
  const eventType = event?.type || "";
  const widthChanged = talyViewportMetrics.width && Math.abs(layoutWidth - talyViewportMetrics.width) > 2;
  const heightChangedSignificantly =
    talyViewportMetrics.battleHeight && Math.abs(layoutHeight - talyViewportMetrics.battleHeight) > 96;

  talyViewportMetrics.appHeight = layoutHeight;
  talyViewportMetrics.width = layoutWidth;

  if (
    !talyViewportMetrics.battleHeight ||
    eventType === "orientationchange" ||
    widthChanged ||
    heightChangedSignificantly
  ) {
    talyViewportMetrics.battleHeight = layoutHeight;
  }

  setRootCssPixelValue("--taly-app-height", talyViewportMetrics.appHeight);
  setRootCssPixelValue("--taly-app-width", visualWidth);
  setRootCssPixelValue("--taly-battle-height", talyViewportMetrics.battleHeight);
  setRootCssPixelValue("--taly-visual-viewport-offset-top", Math.max(0, viewport?.offsetTop || 0));
  setRootCssPixelValue(
    "--taly-visual-viewport-offset-bottom",
    Math.max(0, layoutHeight - (visualHeight + (viewport?.offsetTop || 0))),
  );
}

function syncTalyDeviceClasses() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  const userAgent = window.navigator.userAgent || "";
  const platform = window.navigator.platform || "";
  const maxTouchPoints = window.navigator.maxTouchPoints || 0;
  const isIpadLikeDevice = /iPad/i.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);

  document.documentElement.classList.toggle("taly-ipad-device", isIpadLikeDevice);
}

syncTalyViewportHeight();
syncTalyDeviceClasses();

if (typeof window !== "undefined") {
  const scheduleViewportSync = (event) => {
    if (talyViewportMetrics.rafId) {
      window.cancelAnimationFrame(talyViewportMetrics.rafId);
    }

    talyViewportMetrics.rafId = window.requestAnimationFrame(() => {
      talyViewportMetrics.rafId = 0;
      syncTalyViewportHeight(event);
    });
  };

  window.addEventListener("resize", scheduleViewportSync, { passive: true });
  window.addEventListener("orientationchange", scheduleViewportSync, { passive: true });
  window.visualViewport?.addEventListener("resize", scheduleViewportSync, { passive: true });
  window.addEventListener("pageshow", syncTalyDeviceClasses, { passive: true });
}

function SpeedInsightsRouteTracker() {
  const [route, setRoute] = useState(getSpeedInsightsRoute);
  const [SpeedInsightsComponent, setSpeedInsightsComponent] = useState(null);
  const speedInsightsEnabled = shouldRenderSpeedInsights();

  useEffect(() => {
    const updateRoute = () => {
      setRoute(getSpeedInsightsRoute());
    };

    const originalPushState = window.history.pushState;
    const originalReplaceState = window.history.replaceState;

    window.history.pushState = function pushState(...args) {
      const result = originalPushState.apply(this, args);
      updateRoute();
      return result;
    };

    window.history.replaceState = function replaceState(...args) {
      const result = originalReplaceState.apply(this, args);
      updateRoute();
      return result;
    };

    window.addEventListener("popstate", updateRoute);
    window.addEventListener("hashchange", updateRoute);

    return () => {
      window.history.pushState = originalPushState;
      window.history.replaceState = originalReplaceState;
      window.removeEventListener("popstate", updateRoute);
      window.removeEventListener("hashchange", updateRoute);
    };
  }, []);

  useEffect(() => {
    if (!speedInsightsEnabled) {
      return undefined;
    }

    let cancelled = false;
    let idleId = 0;
    let timeoutId = 0;

    const loadSpeedInsights = () => {
      import("@vercel/speed-insights/react")
        .then((module) => {
          if (!cancelled) {
            setSpeedInsightsComponent(() => module.SpeedInsights);
          }
        })
        .catch(() => {});
    };

    const queueLoad = () => {
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(loadSpeedInsights, { timeout: 3200 });
        return;
      }

      timeoutId = window.setTimeout(loadSpeedInsights, 1800);
    };

    if (document.readyState === "complete") {
      queueLoad();
    } else {
      window.addEventListener("load", queueLoad, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener("load", queueLoad);
      if (idleId && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [speedInsightsEnabled]);

  return speedInsightsEnabled && SpeedInsightsComponent ? <SpeedInsightsComponent route={route} /> : null;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BootApp />
    <BugReportCenter />
    <SpeedInsightsRouteTracker />
  </React.StrictMode>
);
