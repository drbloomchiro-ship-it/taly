const STRIPE_CHECKOUT_FALLBACK_ID = "taly-stripe-checkout-fallback";

function writePendingCheckoutDocument(pendingWindow, label = "secure checkout") {
  if (!pendingWindow?.document) {
    return;
  }

  const safeLabel = String(label || "secure checkout").replace(/[<>&"]/g, "");

  try {
    pendingWindow.document.open();
    pendingWindow.document.write(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>TALY Checkout</title>
    <style>
      :root { color-scheme: dark; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: #05070c;
        color: #fff;
        font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      main {
        width: min(86vw, 420px);
        display: grid;
        gap: 16px;
        text-align: center;
      }
      .mark {
        width: 56px;
        height: 56px;
        margin: 0 auto;
        border-radius: 18px;
        background: linear-gradient(135deg, #38bdf8, #a855f7 62%, #facc15);
        box-shadow: 0 18px 50px rgba(168, 85, 247, 0.26);
      }
      h1 {
        margin: 0;
        font-size: clamp(1.35rem, 5vw, 1.9rem);
        line-height: 1.1;
      }
      p {
        margin: 0;
        color: rgba(255, 255, 255, 0.68);
        line-height: 1.5;
      }
    </style>
  </head>
  <body>
    <main>
      <div class="mark" aria-hidden="true"></div>
      <h1>Preparing ${safeLabel}</h1>
      <p>TALY is opening Stripe secure checkout.</p>
    </main>
  </body>
</html>`);
    pendingWindow.document.close();
  } catch {}
}

export function openPendingStripeCheckoutWindow(label = "secure checkout") {
  if (typeof window === "undefined") {
    return null;
  }

  if (window.__talyAllowIntermediateStripeWindow !== true) {
    return null;
  }

  let pendingWindow = null;
  try {
    pendingWindow = window.open("", "_blank");
  } catch {
    return null;
  }

  if (!pendingWindow) {
    return null;
  }

  writePendingCheckoutDocument(pendingWindow, label);
  return pendingWindow;
}

export function closePendingStripeCheckoutWindow(pendingWindow) {
  try {
    if (pendingWindow && !pendingWindow.closed) {
      pendingWindow.close();
    }
  } catch {}
}

function removeExistingFallback() {
  if (typeof document === "undefined") {
    return;
  }

  document.getElementById(STRIPE_CHECKOUT_FALLBACK_ID)?.remove();
}

function showManualCheckoutFallback(targetUrl) {
  if (typeof document === "undefined") {
    return;
  }

  removeExistingFallback();

  const fallback = document.createElement("div");
  fallback.id = STRIPE_CHECKOUT_FALLBACK_ID;
  fallback.setAttribute("role", "alert");
  fallback.style.position = "fixed";
  fallback.style.left = "max(16px, env(safe-area-inset-left))";
  fallback.style.right = "max(16px, env(safe-area-inset-right))";
  fallback.style.bottom = "calc(96px + env(safe-area-inset-bottom))";
  fallback.style.zIndex = "9999";
  fallback.style.display = "grid";
  fallback.style.gap = "10px";
  fallback.style.padding = "14px";
  fallback.style.border = "1px solid rgba(250, 204, 21, 0.38)";
  fallback.style.borderRadius = "18px";
  fallback.style.background = "rgba(10, 14, 24, 0.96)";
  fallback.style.boxShadow = "0 18px 48px rgba(0, 0, 0, 0.38)";
  fallback.style.color = "#fff";
  fallback.style.fontFamily = "Inter, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";

  const copy = document.createElement("span");
  copy.textContent = "Stripe checkout is ready. Tap continue if your browser did not open it automatically.";
  copy.style.fontSize = "0.86rem";
  copy.style.lineHeight = "1.4";

  const link = document.createElement("a");
  link.href = targetUrl;
  link.target = "_self";
  link.rel = "noreferrer";
  link.textContent = "Continue to secure checkout";
  link.style.display = "inline-flex";
  link.style.alignItems = "center";
  link.style.justifyContent = "center";
  link.style.minHeight = "44px";
  link.style.borderRadius = "14px";
  link.style.background = "#facc15";
  link.style.color = "#111827";
  link.style.fontWeight = "800";
  link.style.textDecoration = "none";

  fallback.append(copy, link);
  document.body.appendChild(fallback);
}

export function showStripeCheckoutFallback(url) {
  const targetUrl = String(url || "").trim();
  if (!targetUrl) {
    return false;
  }

  try {
    const parsedUrl = new URL(targetUrl);
    if (parsedUrl.protocol !== "https:" || !/(^|\.)stripe\.com$/i.test(parsedUrl.hostname)) {
      return false;
    }
  } catch {
    return false;
  }

  showManualCheckoutFallback(targetUrl);
  return true;
}

function clickSameTabCheckoutLink(targetUrl) {
  if (typeof document === "undefined") {
    return;
  }

  const link = document.createElement("a");
  link.href = targetUrl;
  link.target = "_self";
  link.rel = "noreferrer";
  link.style.position = "fixed";
  link.style.left = "-9999px";
  link.style.top = "0";
  document.body.appendChild(link);

  try {
    link.click();
  } catch {
    // The location assignment below is the next fallback.
  } finally {
    window.setTimeout(() => {
      link.remove();
    }, 0);
  }
}

export function redirectToStripeHostedUrl(url, options = {}) {
  const targetUrl = String(url || "").trim();
  const pendingWindow = options?.pendingWindow || null;

  if (!targetUrl || typeof window === "undefined") {
    return false;
  }

  try {
    const parsedUrl = new URL(targetUrl);
    if (parsedUrl.protocol !== "https:" || !/(^|\.)stripe\.com$/i.test(parsedUrl.hostname)) {
      console.error("[TALY_STRIPE_WORKFLOW] Refused non-Stripe redirect URL", {
        host: parsedUrl.hostname || "",
      });
      return false;
    }
  } catch {
    console.error("[TALY_STRIPE_WORKFLOW] Refused invalid Stripe redirect URL");
    return false;
  }

  removeExistingFallback();

  if (pendingWindow && !pendingWindow.closed) {
    try {
      pendingWindow.location.replace(targetUrl);
      return true;
    } catch {
      try {
        pendingWindow.location.href = targetUrl;
        return true;
      } catch {}
    }
  }

  try {
    window.location.assign(targetUrl);
  } catch {
    try {
      window.location.href = targetUrl;
    } catch {
      try {
        window.open(targetUrl, "_self", "noopener,noreferrer");
      } catch {}
    }
  }

  clickSameTabCheckoutLink(targetUrl);

  window.setTimeout(() => {
    if (document.visibilityState === "hidden") {
      return;
    }

    showManualCheckoutFallback(targetUrl);

    try {
      if (window.location.href !== targetUrl) {
        window.location.href = targetUrl;
      }
    } catch {
      showManualCheckoutFallback(targetUrl);
      return;
    }

    window.setTimeout(() => {
      if (document.visibilityState !== "hidden" && window.location.href !== targetUrl) {
        showManualCheckoutFallback(targetUrl);
      }
    }, 700);
  }, 350);

  return true;
}
