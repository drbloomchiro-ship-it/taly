import { existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const projectRoot = process.cwd();
const baseUrl = process.env.TALY_AUDIT_BASE_URL || "http://127.0.0.1:5173";
const baseOrigin = new URL(baseUrl).origin;
const isLocalBase = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(baseUrl);
const canonicalOrigin = "https://www.talyvote.com";
const fixtureVideoPath = path.join(projectRoot, "public/effects/effect-soft-pulse.mp4");
const auditOnly = String(process.env.TALY_AUDIT_ONLY || "").trim().toLowerCase();

const devices = [
  {
    name: "mobile",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  },
  {
    name: "ipad",
    viewport: { width: 820, height: 1180 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  },
  {
    name: "desktop",
    viewport: { width: 1440, height: 1000 },
    isMobile: false,
    hasTouch: false,
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36",
  },
];

const crawlRoutes = [
  "/",
  "/battles",
  "/coins",
  "/plans",
  "/advertising",
  "/creator-dashboard",
  "/creator-studio",
  "/leaderboards",
  "/auth/signin",
  "/auth/signup",
  "/auth/verify",
  "/auth/verified",
  "/auth/reset-password",
  "/auth/callback",
  "/terms",
  "/privacy",
];

const apiChecks = [
  { method: "GET", path: "/api/legal/current", ok: [200] },
  { method: "GET", path: "/api/economy/public-feed?limit=2", ok: [200] },
  { method: "GET", path: "/api/economy/gift", ok: [405] },
  { method: "GET", path: "/api/economy/vote", ok: [405] },
  { method: "GET", path: "/api/stripe/billing-portal", ok: [405] },
  { method: "GET", path: "/api/stripe/campaign-status", ok: [400, 401] },
  { method: "GET", path: "/api/stripe/checkout-campaign", ok: [405] },
  { method: "GET", path: "/api/stripe/checkout-coins", ok: [405] },
  { method: "GET", path: "/api/stripe/checkout-plans", ok: [405] },
  { method: "GET", path: "/api/stripe/create-checkout-session", ok: [405] },
  { method: "GET", path: "/api/stripe/finalize-coins", ok: [405] },
  { method: "GET", path: "/api/stripe/latest-coins-purchase", ok: [400, 401] },
  { method: "GET", path: "/api/stripe/onboarding-link", ok: [405] },
  { method: "GET", path: "/api/stripe/payout-status", ok: [401] },
  { method: "GET", path: "/api/stripe/subscription-status", ok: [401] },
  { method: "GET", path: "/api/stripe/webhook", ok: [405] },
  { method: "GET", path: "/api/studio/compress-upload", ok: [405] },
  { method: "GET", path: "/api/studio/faststart-battle-video", ok: [405] },
  { method: "GET", path: "/api/studio/moderate-battle-video", ok: [405] },
  { method: "GET", path: "/api/studio/render-mp4", ok: [405] },
  { method: "GET", path: "/api/studio/signed-battle-upload", ok: [405] },
  { method: "GET", path: "/api/studio/upload-battle-video", ok: [405] },
  { method: "GET", path: "/api/studio/video-edit", ok: [405] },
  { method: "GET", path: "/api/video/mux-backfill", ok: [405] },
  { method: "GET", path: "/api/video/mux-direct-upload", ok: [405] },
  { method: "GET", path: "/api/video/mux-ingest", ok: [405] },
  { method: "GET", path: "/api/webhooks/mux", ok: [405] },
  { method: "GET", path: "/api/auth/callback/google", ok: [307, 308] },
  { method: "GET", path: "/api/auth/callback/apple", ok: [200] },
];

const criticalHeaderRoutes = new Set([
  "/battles",
  "/coins",
  "/plans",
  "/advertising",
  "/creator-dashboard",
  "/creator-studio",
  "/leaderboards",
]);

function makeFailure(label, details = {}) {
  return { label, ...details };
}

function isIgnoredConsole(text = "") {
  return /favicon|ResizeObserver loop|WebSocket connection to 'ws:\/\/127\.0\.0\.1:5173\/' failed|Failed to load resource: the server responded with a status of 404/i.test(
    text,
  );
}

function shouldIgnoreFailedRequest(url = "", errorText = "") {
  if (/net::ERR_ABORTED/i.test(errorText)) {
    return true;
  }

  if (isLocalBase && /\/api\/telemetry\/events/.test(url)) {
    return true;
  }

  return false;
}

async function waitForApp(page) {
  await page.waitForLoadState("domcontentloaded", { timeout: 5000 }).catch(() => {});
  await page.locator("#root, body").first().waitFor({ state: "attached", timeout: 5000 }).catch(() => {});
  await page
    .waitForFunction(
      () => {
        const text = document.body?.innerText || "";
        const isLaunchFallback = /Opening TALY|Preparing the secure TALY screen/i.test(text);
        const hasReadyMarker = document.documentElement.classList.contains("taly-app-ready");
        const hasUsableSurface = Boolean(document.querySelector("button, a, input, textarea, video"));
        return (hasReadyMarker && !isLaunchFallback) || (hasUsableSurface && !isLaunchFallback);
      },
      null,
      { timeout: 6000 },
    )
    .catch(() => {});
  await page.waitForTimeout(300);
}

async function firstVisible(page, selector) {
  const locators = page.locator(selector);
  const count = await locators.count();
  for (let index = 0; index < count; index += 1) {
    const locator = locators.nth(index);
    if (await locator.isVisible().catch(() => false)) {
      await locator.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
      return locator;
    }
  }

  return null;
}

async function clickFirstVisible(page, selectors, label) {
  for (const selector of selectors) {
    const locator = await firstVisible(page, selector);
    if (!locator) {
      continue;
    }

    await locator.click({ timeout: 4000 });
    return { ok: true, selector };
  }

  return { ok: false, label };
}

function buildSupabaseStubSource({ signedIn = true } = {}) {
  const now = new Date().toISOString();
  const session = {
    access_token: "full-audit-access-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "full-audit-refresh-token",
    user: {
      id: "00000000-0000-4000-8000-000000000001",
      aud: "authenticated",
      role: "authenticated",
      email: "full-audit@talyvote.com",
      email_confirmed_at: now,
      confirmed_at: now,
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: { name: "TALY Audit", full_name: "TALY Audit", email_verified: true },
      identities: [{ provider: "email" }],
    },
  };

  return `
    (() => {
      const session = ${JSON.stringify(session)};
      let currentSession = ${JSON.stringify(Boolean(signedIn))} ? session : null;
      const empty = { data: null, error: null };
      const setSignedInState = (nextSession) => {
        currentSession = nextSession;
        if (nextSession) {
          window.localStorage.setItem("taly-auth-v1", "signed-in");
          window.localStorage.setItem("taly-preview-account-v1", JSON.stringify({
            displayName: "TALY Audit",
            handle: "@talyaudit",
            email: nextSession.user.email,
            avatar: "/brand/taly-icon-192.png"
          }));
        } else {
          window.localStorage.removeItem("taly-auth-v1");
          window.localStorage.removeItem("taly-preview-account-v1");
          window.localStorage.removeItem("taly-selected-plan-v1");
          window.localStorage.removeItem("taly-plan-state-v2");
        }
      };
      const makeChain = () => {
        const chain = new Proxy(function () {}, {
          get(_target, prop) {
            if (prop === "then") return (resolve) => Promise.resolve(empty).then(resolve);
            if (prop === "catch") return Promise.resolve(empty).catch.bind(Promise.resolve(empty));
            if (prop === "finally") return Promise.resolve(empty).finally.bind(Promise.resolve(empty));
            if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve(empty);
            return () => chain;
          },
          apply() {
            return chain;
          },
        });
        return chain;
      };

      setSignedInState(currentSession);

      globalThis.__talySupabaseClient = {
        auth: {
          getSession: async () => ({ data: { session: currentSession }, error: null }),
          getUser: async () => ({ data: { user: currentSession?.user || null }, error: null }),
          refreshSession: async () => ({ data: { session: currentSession }, error: null }),
          signUp: async ({ email }) => ({
            data: { user: { ...session.user, email, identities: [{ provider: "email" }] }, session: null },
            error: null
          }),
          signInWithPassword: async ({ email }) => {
            const nextSession = { ...session, user: { ...session.user, email } };
            setSignedInState(nextSession);
            return {
              data: { session: nextSession, user: nextSession.user },
              error: null
            };
          },
          signInWithOAuth: async ({ provider, options } = {}) => {
            const providerName = String(provider || "").trim().toLowerCase();
            const url = new URL("https://talyvote.supabase.co/auth/v1/authorize");
            url.searchParams.set("provider", providerName);
            url.searchParams.set("redirect_to", options?.redirectTo || "https://www.talyvote.com/auth/callback");
            fetch(url.toString(), { mode: "no-cors" }).catch(() => {});
            return { data: { url: url.toString(), provider: providerName }, error: null };
          },
          resetPasswordForEmail: async () => ({ data: {}, error: null }),
          resend: async () => ({ data: {}, error: null }),
          exchangeCodeForSession: async () => ({ data: { session }, error: null }),
          signOut: async () => {
            setSignedInState(null);
            return { error: null };
          },
          onAuthStateChange: (callback) => {
            setTimeout(() => callback(currentSession ? "SIGNED_IN" : "SIGNED_OUT", currentSession), 20);
            return { data: { subscription: { unsubscribe() {} } } };
          },
        },
        from: () => makeChain(),
        rpc: async () => empty,
        channel: () => ({
          on() { return this; },
          subscribe(callback) {
            setTimeout(() => callback?.("SUBSCRIBED"), 0);
            return this;
          },
          unsubscribe() {},
        }),
        removeChannel: async () => "ok",
        storage: {
          from: () => ({
            upload: async () => empty,
            getPublicUrl: () => ({ data: { publicUrl: "" } }),
            createSignedUrl: async () => ({ data: { signedUrl: "" }, error: null }),
          }),
        },
      };
      globalThis.__talySupabaseClientPkceNoUrlSessionV2 = globalThis.__talySupabaseClient;
    })();
  `;
}

async function installAuthenticatedMocks(context, { signedIn = true } = {}) {
  await context.addInitScript(buildSupabaseStubSource({ signedIn }));
  await context.addInitScript(() => {
    const originalOpen = window.open.bind(window);
    const originalFetch = window.fetch.bind(window);
    window.__talyAuditFetchLog = [];
    window.__talyAuditWindowOpenLog = [];
    window.open = (...args) => {
      const openedAt = Date.now();
      let openedWindow = null;
      try {
        openedWindow = originalOpen(...args);
        window.__talyAuditWindowOpenLog.push({
          args: args.map((value) => String(value || "")),
          returnedWindow: Boolean(openedWindow),
          closed: Boolean(openedWindow?.closed),
          openedAt,
        });
        return openedWindow;
      } catch (error) {
        window.__talyAuditWindowOpenLog.push({
          args: args.map((value) => String(value || "")),
          returnedWindow: false,
          error: error instanceof Error ? error.message : String(error),
          openedAt,
        });
        throw error;
      }
    };
    window.fetch = async (...args) => {
      const [resource, init = {}] = args;
      const startedAt = Date.now();
      const url =
        typeof resource === "string"
          ? resource
          : resource instanceof URL
            ? resource.toString()
            : resource?.url || "";
      const method =
        String(init?.method || resource?.method || "GET")
          .trim()
          .toUpperCase() || "GET";

      try {
        const response = await originalFetch(...args);
        window.__talyAuditFetchLog.push({
          url,
          method,
          status: response.status,
          ok: response.ok,
          ms: Date.now() - startedAt,
        });
        return response;
      } catch (error) {
        window.__talyAuditFetchLog.push({
          url,
          method,
          error: error instanceof Error ? error.message : String(error),
          ms: Date.now() - startedAt,
        });
        throw error;
      }
    };
  });

  await context.route("**/api/legal/current**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        current_documents: [
          { id: "terms", type: "terms", version: "launch", published_url: "/terms" },
          { id: "privacy", type: "privacy", version: "launch", published_url: "/privacy" },
        ],
        acceptance_required: false,
        latest_acceptance: { id: "audit-acceptance", user_id: "00000000-0000-4000-8000-000000000001" },
      }),
    });
  });
  await context.route("**/api/legal/accept**", async (route) => {
    const acceptance = {
      id: "creator-audit-acceptance",
      user_id: "00000000-0000-4000-8000-000000000001",
      agreement_version: "TALY-CREATOR-v1.0",
      accepted_at: new Date().toISOString(),
      accepted_at_utc: new Date().toISOString(),
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        acceptance_required: false,
        acceptance,
        latest_acceptance: acceptance,
      }),
    });
  });
  await context.route("**/api/economy/vote**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await context.route("**/api/economy/gift**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await context.route("**/api/economy/growth-boot**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        summary: {
          referralCode: "TALYAUDIT",
          currentStreak: 1,
          totalReferralCount: 0,
          boosted: false,
        },
      }),
    });
  });
  await context.route("**/api/economy/referral-activity**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        summary: {
          referralCode: "TALYAUDIT",
          currentStreak: 1,
          totalReferralCount: 0,
          boosted: false,
        },
      }),
    });
  });
  await context.route("**/api/stripe/checkout-coins**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        session_id: "cs_test_full_audit_coins",
        checkout_url: "https://checkout.stripe.com/c/pay/cs_test_full_audit_coins",
      }),
    });
  });
  await context.route("**/api/stripe/create-checkout-session**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        session_id: "cs_test_full_audit_plan",
        url: "https://checkout.stripe.com/c/pay/cs_test_full_audit_plan",
      }),
    });
  });
  await context.route("**/api/stripe/checkout-campaign**", async (route) => {
    const body = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        session_id: "cs_test_full_audit_ads",
        checkout_url: "https://checkout.stripe.com/c/pay/cs_test_full_audit_ads",
        campaign_id: body?.supabase_campaign_id || "00000000-0000-4000-8000-000000000002",
      }),
    });
  });
  await context.route("**/api/stripe/onboarding-link**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        url: "https://connect.stripe.com/setup/s/full_audit_connect",
        stripeAccountId: "acct_full_audit",
        stripeOnboardingStarted: true,
        onboardingCompleted: false,
        payoutStatus: "onboarding_incomplete",
      }),
    });
  });
  await context.route("**/api/stripe/payout-status**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        payoutStatus: "not_started",
        stripeAccountId: "",
        payoutStatusLastCheckedAt: new Date().toISOString(),
      }),
    });
  });
  await context.route("https://checkout.stripe.com/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Stripe Checkout Audit</title>" });
  });
  await context.route("https://connect.stripe.com/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Stripe Connect Audit</title>" });
  });
}

async function installAuthFlowMocks(context) {
  await installAuthenticatedMocks(context, { signedIn: false });
}

async function evaluateRouteLayout(page) {
  return await page.evaluate((args) => {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const visible = (node) => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity || 1) > 0
      );
    };
    const intentionallyHiddenControl = (node) =>
      node.matches('input[type="file"], input[type="hidden"], [aria-hidden="true"], [tabindex="-1"]') ||
      node.closest('[aria-hidden="true"], .sr-only');
    const visibleInteractive = Array.from(document.querySelectorAll("button, a, input, textarea, select"))
      .filter(visible)
      .filter((node) => !intentionallyHiddenControl(node))
      .slice(0, 220);
    const isScrollableControl = (node) =>
      Boolean(
        node.closest(
          [
            ".taly-v2-actions",
            ".taly-v2-vote-buttons",
            ".app-brand-chip",
            ".creator-studio-live-scroll-row",
            ".creator-studio-live-mobile-sheet-snap-row",
            ".studio-standalone-mobile-command-row",
            ".studio-standalone-mobile-timeline-shell",
            ".profile-menu-button",
          ].join(", "),
        ),
      );
    const clipped = visibleInteractive
      .map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          text: (node.textContent || node.getAttribute("aria-label") || node.getAttribute("placeholder") || "")
            .replace(/\s+/g, " ")
            .trim(),
          tag: node.tagName.toLowerCase(),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          scrollWidth: Math.round(node.scrollWidth || 0),
          scrollHeight: Math.round(node.scrollHeight || 0),
          scrollable: isScrollableControl(node),
        };
      })
      .filter((entry) => entry.text && !entry.scrollable && (entry.scrollWidth > entry.width + 4 || entry.scrollHeight > entry.height + 4))
      .slice(0, 12);
    const offscreen = visibleInteractive
      .map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          text: (node.textContent || node.getAttribute("aria-label") || node.getAttribute("placeholder") || "")
            .replace(/\s+/g, " ")
            .trim(),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          scrollable: isScrollableControl(node),
        };
      })
      .filter((entry) => !entry.scrollable && (entry.left < -8 || entry.right > viewportWidth + 8 || entry.top < -120))
      .slice(0, 12);
    const header = Array.from(document.querySelectorAll(".app-header")).find(visible);
    const headerLabels = header
      ? Array.from(header.querySelectorAll("button, a"))
          .filter(visible)
          .map((node) => (node.getAttribute("aria-label") || node.textContent || "").replace(/\s+/g, " ").trim())
          .filter(Boolean)
      : [];
    const anchors = Array.from(document.querySelectorAll("a[href]"))
      .map((node) => node.href)
      .filter(Boolean);
    const disallowedPublicDomains = anchors.filter((href) => {
      try {
        const parsed = new URL(href, window.location.href);
        if (parsed.origin === args.baseOrigin) {
          return false;
        }
        if (parsed.hostname === "talyvote.com" || parsed.hostname === "www.talyvote.com") {
          return false;
        }
        return /(^|\.)taly\.app$|(^|\.)vercel\.app$|localhost|127\.0\.0\.1/i.test(parsed.hostname);
      } catch {
        return false;
      }
    });
    const html = document.documentElement.innerHTML;
    const publicDevText = /(debug coins|sample rankings|smoke test|https?:\/\/(?:[^/"']+\.)?(?:taly\.app|vercel\.app))/i.test(html);
    const navigation = performance.getEntriesByType("navigation")[0];

    return {
      path: window.location.pathname,
      finalUrl: window.location.href,
      title: document.title,
      bodyText: document.body.innerText.slice(0, 800),
      visibleInteractiveCount: visibleInteractive.length,
      clipped,
      offscreen,
      headerLabels,
      disallowedPublicDomains,
      publicDevText,
      videoCount: document.querySelectorAll("video").length,
      timings: navigation
        ? {
            domContentLoaded: Math.round(navigation.domContentLoadedEventEnd),
            load: Math.round(navigation.loadEventEnd),
            transferSize: Math.round(navigation.transferSize || 0),
          }
        : null,
      expectedCanonical: args.canonicalOrigin,
    };
  }, { canonicalOrigin, baseOrigin });
}

async function crawlDevice(browser, device) {
  const context = await browser.newContext({ ...device, deviceScaleFactor: device.name === "desktop" ? 1 : 2 });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const badResponses = [];
  const routes = [];

  page.on("console", (message) => {
    if (message.type() === "error" && !isIgnoredConsole(message.text())) {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("requestfailed", (request) => {
    const failure = request.failure();
    if (!shouldIgnoreFailedRequest(request.url(), failure?.errorText || "")) {
      failedRequests.push(`${request.method()} ${request.url()} ${failure?.errorText || ""}`);
    }
  });
  page.on("response", (response) => {
    const status = response.status();
    const url = response.url();
    const useful = url.startsWith(baseOrigin) || /\/api\//.test(url);
    const expectedAuthOrMethod =
      (/\/api\/stripe\/(payout-status|subscription-status|latest-coins-purchase|campaign-status)/.test(url) && [400, 401].includes(status)) ||
      (/\/api\/studio\//.test(url) && [400, 401, 405].includes(status)) ||
      (isLocalBase && /\/api\/telemetry\/events/.test(url) && status === 404);

    if (useful && status >= 400 && !expectedAuthOrMethod) {
      badResponses.push(`${status} ${url}`);
    }
  });

  for (const route of crawlRoutes) {
    const started = Date.now();
    const response = await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded", timeout: 30000 }).catch((error) => ({ error }));
    await waitForApp(page);
    const layout = await evaluateRouteLayout(page);
    routes.push({
      route,
      status: typeof response?.status === "function" ? response.status() : response?.error ? 0 : null,
      durationMs: Date.now() - started,
      layout,
      screenshotPath: `/tmp/taly-full-${device.name}-${route.replace(/[^a-z0-9]+/gi, "-") || "root"}.png`,
    });
    await page.screenshot({ path: routes.at(-1).screenshotPath, fullPage: false }).catch(() => {});
  }

  await context.close();

  return {
    device: device.name,
    routes,
    consoleErrors,
    pageErrors,
    failedRequests,
    badResponses,
  };
}

function summarizeCrawlFailures(result) {
  const failures = [];
  if (result.consoleErrors.length) {
    failures.push(makeFailure(`${result.device}: console errors`, { errors: result.consoleErrors.slice(0, 6) }));
  }
  if (result.pageErrors.length) {
    failures.push(makeFailure(`${result.device}: page errors`, { errors: result.pageErrors.slice(0, 6) }));
  }
  if (result.failedRequests.length) {
    failures.push(makeFailure(`${result.device}: failed requests`, { requests: result.failedRequests.slice(0, 6) }));
  }
  if (result.badResponses.length) {
    failures.push(makeFailure(`${result.device}: bad responses`, { responses: result.badResponses.slice(0, 6) }));
  }

  for (const route of result.routes) {
    const { layout } = route;
    if (route.status && route.status >= 500) {
      failures.push(makeFailure(`${result.device}${route.route}: server error`, { status: route.status }));
    }
    if (route.durationMs > 12000) {
      failures.push(makeFailure(`${result.device}${route.route}: slow route load`, { durationMs: route.durationMs }));
    }
    if (criticalHeaderRoutes.has(route.layout.path) && layout.headerLabels.length < 7) {
      failures.push(makeFailure(`${result.device}${route.route}: missing shared header`, { headerLabels: layout.headerLabels }));
    }
    if (layout.visibleInteractiveCount < 2) {
      failures.push(makeFailure(`${result.device}${route.route}: too few visible controls`, { count: layout.visibleInteractiveCount }));
    }
    if (layout.clipped.length) {
      failures.push(makeFailure(`${result.device}${route.route}: clipped controls`, { clipped: layout.clipped.slice(0, 4) }));
    }
    if (layout.offscreen.length) {
      failures.push(makeFailure(`${result.device}${route.route}: offscreen controls`, { offscreen: layout.offscreen.slice(0, 4) }));
    }
    if (layout.disallowedPublicDomains.length) {
      failures.push(makeFailure(`${result.device}${route.route}: disallowed public domains`, { domains: layout.disallowedPublicDomains.slice(0, 6) }));
    }
    if (layout.publicDevText) {
      failures.push(makeFailure(`${result.device}${route.route}: public dev or fixture text detected`, { sample: layout.bodyText }));
    }
  }

  return failures;
}

async function auditApiRoutes() {
  const results = [];

  for (const check of apiChecks) {
    const url = `${baseUrl}${check.path}`;
    try {
      const response = await fetch(url, {
        method: check.method,
        redirect: "manual",
        headers: { Accept: "application/json,text/html;q=0.8,*/*;q=0.5" },
      });
      const body = await response.text();
      const isViteFallback = isLocalBase && response.status === 200 && /^(<!doctype html|import\s)/i.test(body.trim());
      results.push({
        ...check,
        status: response.status,
        ok: isViteFallback || check.ok.includes(response.status),
        skipped: isViteFallback,
        sample: body.slice(0, 260),
      });
    } catch (error) {
      results.push({ ...check, status: 0, ok: false, sample: error instanceof Error ? error.message : String(error) });
    }
  }

  return results;
}

async function auditBattlesFlow(browser, device) {
  const context = await browser.newContext({ ...device, deviceScaleFactor: device.name === "desktop" ? 1 : 2 });
  await installAuthenticatedMocks(context);
  const page = await context.newPage();
  const failures = [];
  const actions = [];
  const consoleErrors = [];
  const pageErrors = [];
  const responseErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !isIgnoredConsole(message.text())) {
      const location = message.location();
      consoleErrors.push({
        text: message.text(),
        url: location.url || "",
        lineNumber: location.lineNumber || 0,
        columnNumber: location.columnNumber || 0,
      });
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("response", (response) => {
    const status = response.status();
    const url = response.url();
    const expected =
      (/\/api\/stripe\/(payout-status|subscription-status|latest-coins-purchase|campaign-status)/.test(url) && [400, 401].includes(status)) ||
      (/\/api\/studio\//.test(url) && [400, 401, 405].includes(status));

    if (status >= 400 && !expected) {
      responseErrors.push(`${status} ${response.request().method()} ${url}`);
    }
  });

  await page.goto(`${baseUrl}/battles`, { waitUntil: "domcontentloaded" });
  await waitForApp(page);
  await page.waitForSelector(".taly-v2-card, [data-battle-card-id]", { timeout: 15000 });
  await page.waitForTimeout(1200);

  const videoBefore = await page.evaluate(() => {
    const videos = Array.from(document.querySelectorAll("video"));
    return videos.map((video) => {
      const rect = video.getBoundingClientRect();
      return {
        muted: video.muted,
        loop: video.loop,
        paused: video.paused,
        currentTime: Number(video.currentTime || 0),
        readyState: video.readyState,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        active: video.dataset.talyVideoActive || "",
      };
    });
  });
  await page.waitForTimeout(1300);
  const videoAfter = await page.evaluate(() => {
    const videos = Array.from(document.querySelectorAll("video"));
    return videos.map((video) => ({
      muted: video.muted,
      loop: video.loop,
      paused: video.paused,
      currentTime: Number(video.currentTime || 0),
      readyState: video.readyState,
      active: video.dataset.talyVideoActive || "",
    }));
  });
  const playable = videoAfter.some((video, index) => {
    const before = videoBefore[index] || {};
    return video.muted && video.loop && video.readyState >= 2 && (video.currentTime > before.currentTime || !video.paused);
  });
  if (!playable) {
    failures.push(makeFailure(`${device.name}: battle video autoplay/loop/muted validation failed`, { videoBefore, videoAfter }));
  }
  actions.push({ name: "video", videoBefore, videoAfter });

  const audioClick = await clickFirstVisible(page, [".taly-v2-sound-button", 'button[aria-label*="sound" i]'], "sound");
  await page.waitForTimeout(700);
  const audioState = await page.evaluate(() =>
    Array.from(document.querySelectorAll("video")).map((video) => ({
      muted: video.muted,
      paused: video.paused,
      volume: Number(video.volume || 0),
      active: video.dataset.talyVideoActive || "",
    })),
  );
  const audibleCount = audioState.filter((video) => !video.paused && !video.muted && video.volume > 0).length;
  if (!audioClick.ok || audibleCount > 1) {
    failures.push(makeFailure(`${device.name}: mute/unmute flow failed`, { audioClick, audioState }));
  }
  actions.push({ name: "mute-unmute", audioClick, audioState });

  await page.mouse.wheel(0, Math.round(device.viewport.height * 0.85));
  await page.waitForTimeout(900);
  const scrollVideoState = await page.evaluate(() => {
    const videos = Array.from(document.querySelectorAll("video"));
    return {
      count: videos.length,
      visibleSized: videos.filter((video) => {
        const rect = video.getBoundingClientRect();
        return rect.width >= 120 && rect.height >= 160;
      }).length,
      active: videos.filter((video) => video.dataset.talyVideoActive === "true").length,
    };
  });
  if (scrollVideoState.count === 0 || scrollVideoState.visibleSized === 0) {
    failures.push(makeFailure(`${device.name}: scroll broke battle video playback`, { scrollVideoState }));
  }
  actions.push({ name: "scroll-video", scrollVideoState });

  const interactionChecks = [
    {
      name: "vote",
      selectors: ['button:has-text("Vote")', ".taly-v2-vote-buttons button"],
      verify: async () => ({ ok: true }),
    },
    {
      name: "comments",
      selectors: ['button[aria-label="Open comments"]', 'button[aria-label*="comment" i]'],
      verify: async () => ({
        ok: await page.locator(".taly-v2-comments-panel textarea, textarea").first().isVisible({ timeout: 3000 }).catch(() => false),
      }),
    },
    {
      name: "gifts",
      selectors: ['button[aria-label*="Send gift" i]', 'button[aria-label*="gift" i]'],
      verify: async () => ({
        ok: (await page.locator(".taly-v2-gift-option").count().catch(() => 0)) >= 6,
      }),
    },
    {
      name: "save",
      selectors: ['button[aria-label*="Save" i]', 'button[aria-label*="Bookmark" i]'],
      verify: async () => ({ ok: true }),
    },
    {
      name: "share",
      selectors: ['button[aria-label="Share battle"]', 'button[aria-label="Share"]', 'button:has-text("Share")'],
      verify: async () => ({
        ok:
          (await page
            .locator(".taly-share-modal, .taly-share-modal-backdrop, .taly-share-toast")
            .first()
            .isVisible({ timeout: 4000 })
            .catch(() => false)) || /share|copied/i.test(await page.locator("body").innerText().catch(() => "")),
      }),
    },
    {
      name: "hashtags",
      selectors: ['button[aria-label="Hashtags"]', 'button[aria-label*="Hashtag" i]', 'button:has-text("#")'],
      verify: async () => ({ ok: true }),
    },
    {
      name: "search",
      selectors: ['.app-header button[aria-label="Search"]', 'button[aria-label="Search"]'],
      verify: async () => ({
        ok:
          (await page
            .locator(".header-search-popup, .header-search-input, input[placeholder*='Search' i], [role='dialog']")
            .first()
            .isVisible({ timeout: 4000 })
            .catch(() => false)) ||
          /search/i.test(await page.locator("body").innerText().catch(() => "")),
      }),
    },
    {
      name: "ai",
      selectors: ['.app-header button[aria-label="TALY AI"]', 'button[aria-label*="AI" i]', 'button:has-text("AI")'],
      verify: async () => ({
        ok: /TALY AI|Ask TALY|AI/i.test(await page.locator("body").innerText().catch(() => "")),
      }),
    },
    {
      name: "profile",
      selectors: [".profile-menu-button", 'button[aria-label*="Profile" i]'],
      verify: async () => ({
        ok: /profile|account|log out/i.test(await page.locator("body").innerText().catch(() => "")),
      }),
    },
  ];

  for (const check of interactionChecks) {
    await page.keyboard.press("Escape").catch(() => {});
    const clicked = await clickFirstVisible(page, check.selectors, check.name);
    await page.waitForTimeout(600);
    const verified = clicked.ok ? await check.verify() : { ok: false };
    actions.push({ name: check.name, clicked, verified });
    if (!clicked.ok || !verified.ok) {
      failures.push(makeFailure(`${device.name}: ${check.name} interaction failed`, { clicked, verified }));
    }
  }

  if (consoleErrors.length) {
    failures.push(makeFailure(`${device.name}: interaction console errors`, { consoleErrors }));
  }
  if (responseErrors.length) {
    failures.push(makeFailure(`${device.name}: interaction bad responses`, { responseErrors: responseErrors.slice(0, 8) }));
  }
  if (pageErrors.length) {
    failures.push(makeFailure(`${device.name}: interaction page errors`, { pageErrors }));
  }

  await context.close();
  return { device: device.name, actions, failures };
}

async function auditAuthFlows(browser) {
  const context = await browser.newContext(devices[0]);
  await installAuthFlowMocks(context);
  const page = await context.newPage();
  const failures = [];
  const oauth = [];

  for (const provider of ["Google", "Apple"]) {
    let authorizeUrl = "";
    await page.route("**/auth/v1/authorize**", async (route) => {
      authorizeUrl = route.request().url();
      await route.fulfill({ status: 204, body: "" });
    });
    await page.goto(`${baseUrl}/auth/signin`, { waitUntil: "domcontentloaded" });
    await waitForApp(page);
    await page.getByRole("button", { name: new RegExp(`continue with ${provider}`, "i") }).click({ timeout: 4000 });
    await page.waitForTimeout(700);
    const parsed = authorizeUrl ? new URL(authorizeUrl) : null;
    const ok =
      Boolean(parsed) &&
      parsed.hostname.endsWith("supabase.co") &&
      parsed.pathname.includes("/auth/v1/authorize") &&
      parsed.searchParams.get("provider") === provider.toLowerCase() &&
      parsed.searchParams.get("redirect_to") === `${canonicalOrigin}/auth/callback`;
    oauth.push({ provider, ok, authorizeUrl });
    if (!ok) {
      failures.push(makeFailure(`oauth ${provider}: invalid authorize redirect`, { authorizeUrl }));
    }
    await page.unroute("**/auth/v1/authorize**").catch(() => {});
  }

  await page.goto(`${baseUrl}/auth/signup`, { waitUntil: "domcontentloaded" });
  await waitForApp(page);
  await page.locator('input[type="email"]').fill("full-audit@talyvote.com");
  const passwordFields = page.locator('input[type="password"]');
  await passwordFields.nth(0).fill("LaunchAudit123!");
  await passwordFields.nth(1).fill("LaunchAudit123!");
  await page.locator("#auth-signup-legal-clickwrap").check({ force: true }).catch(async () => {
    await page.getByText(/I agree|electronic signature/i).click({ timeout: 2000 }).catch(() => {});
  });
  await page.getByRole("button", { name: /create account/i }).click({ timeout: 4000 });
  await page.waitForTimeout(900);
  const signupState = {
    url: page.url(),
    text: await page.locator("body").innerText().catch(() => ""),
  };
  if (!/\/auth\/verify/.test(new URL(signupState.url).pathname) || !/verify|inbox/i.test(signupState.text)) {
    failures.push(makeFailure("email signup: did not reach verification state", signupState));
  }

  await page.goto(`${baseUrl}/auth/signin`, { waitUntil: "domcontentloaded" });
  await waitForApp(page);
  await page.locator('input[type="email"]').fill("full-audit@talyvote.com");
  await page.locator('input[type="password"]').fill("LaunchAudit123!");
  await page.getByRole("button", { name: /sign in/i }).click({ timeout: 4000 });
  await page.waitForTimeout(1000);
  const signinState = { url: page.url(), text: await page.locator("body").innerText().catch(() => "") };
  if (/couldn|error|try again/i.test(signinState.text)) {
    failures.push(makeFailure("email signin: visible error after mocked sign in", signinState));
  }

  await page.goto(`${baseUrl}/battles`, { waitUntil: "domcontentloaded" });
  await waitForApp(page);
  await clickFirstVisible(page, [".profile-menu-button", 'button[aria-label*="Profile" i]'], "profile menu");
  await page.getByRole("button", { name: /log out/i }).click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(500);
  const logoutState = await page.evaluate(() => ({
    auth: window.localStorage.getItem("taly-auth-v1"),
    text: document.body.innerText.slice(0, 600),
  }));
  if (logoutState.auth === "signed-in") {
    failures.push(makeFailure("logout: auth marker still signed in", logoutState));
  }

  await context.close();
  return { oauth, signupState, signinState, logoutState, failures };
}

async function auditPaymentFlows(browser, device) {
  const context = await browser.newContext({ ...device, deviceScaleFactor: device.name === "desktop" ? 1 : 2 });
  await installAuthenticatedMocks(context);
  const page = await context.newPage();
  const failures = [];
  const flows = [];

  async function collectCreatorDiagnostics() {
    return await page.evaluate(() => {
      const visible = (node) => {
        const rect = node.getBoundingClientRect();
        const style = window.getComputedStyle(node);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      };

      return {
        windowOpenLog: Array.isArray(window.__talyAuditWindowOpenLog)
          ? window.__talyAuditWindowOpenLog.slice(-10)
          : [],
        fetchLog: Array.isArray(window.__talyAuditFetchLog) ? window.__talyAuditFetchLog.slice(-20) : [],
        fallbackHref: document.getElementById("taly-stripe-checkout-fallback")?.querySelector("a")?.href || "",
        inputs: Array.from(document.querySelectorAll("input, select, textarea"))
          .map((node, index) => ({
            index,
            placeholder: node.getAttribute("placeholder") || "",
            value: node.type === "password" ? "[password]" : node.value || "",
            checked: Boolean(node.checked),
            disabled: Boolean(node.disabled),
            visible: visible(node),
          }))
          .filter((entry) => entry.visible)
          .slice(-20),
        buttons: Array.from(document.querySelectorAll("button"))
          .map((button, index) => {
            const rect = button.getBoundingClientRect();
            return {
              index,
              text: (button.textContent || button.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim(),
              disabled: Boolean(button.disabled),
              ariaDisabled: button.getAttribute("aria-disabled") || "",
              className: String(button.className || ""),
              visible: visible(button),
              rect: {
                x: Math.round(rect.x),
                y: Math.round(rect.y),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
              },
            };
          })
          .filter((entry) => entry.visible && /open stripe|continue|agree|review|connect|close|back/i.test(entry.text))
          .slice(-40),
      };
    }).catch((error) => ({ error: error instanceof Error ? error.message : String(error) }));
  }

  async function runStripeFlow(name, route, action) {
    try {
      await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded" });
      await waitForApp(page);
      if (name === "creator-connect") {
        await page.evaluate(() => {
          window.localStorage.setItem("taly-selected-plan-v1", "Elite");
          window.localStorage.setItem(
            "taly-plan-state-v2",
            JSON.stringify({
              planName: "Elite",
              billingStatus: "active",
              billingProvider: "stripe",
              stripeCustomerId: "cus_full_audit",
              stripeSubscriptionId: "sub_full_audit",
              subscriptionBillingInterval: "monthly",
              subscriptionVerifiedAt: new Date().toISOString(),
            }),
          );
        });
        await page.reload({ waitUntil: "domcontentloaded" });
        await waitForApp(page);
      }
      const existingPages = new Set(context.pages());
      const popupPromise = Promise.race([
        page.waitForEvent("popup", { timeout: 8000 }),
        context
          .waitForEvent("page", { timeout: 8000 })
          .then((newPage) => (newPage === page || existingPages.has(newPage) ? null : newPage)),
      ]).catch(() => null);
      await action();
      const popup = await popupPromise;
      const openedPages = context.pages().filter((candidate) => candidate !== page && !existingPages.has(candidate));
      const candidatePopups = Array.from(new Set([popup, ...openedPages].filter(Boolean)));
      await Promise.all(
        candidatePopups.map(async (candidate) => {
          await candidate.waitForLoadState("domcontentloaded", { timeout: 8000 }).catch(() => {});
          await candidate
            .waitForURL((url) => url.hostname === "checkout.stripe.com" || url.hostname === "connect.stripe.com", {
              timeout: 8000,
            })
            .catch(() => {});
        }),
      );
      await page.waitForURL((url) => url.hostname === "checkout.stripe.com" || url.hostname === "connect.stripe.com", {
        timeout: 8000,
      }).catch(() => {});
      const finalUrl = page.url();
      const popupUrls = candidatePopups.map((candidate) => candidate.url()).filter(Boolean);
      const stripePopupUrl =
        popupUrls.find((url) => /^https:\/\/(checkout|connect)\.stripe\.com\//.test(url)) || popup?.url() || "";
      const stripeUrl = stripePopupUrl || finalUrl;
      const ok = /^https:\/\/(checkout|connect)\.stripe\.com\//.test(stripeUrl);
      flows.push({ name, finalUrl, stripePopupUrl, popupUrls, ok });
      await Promise.all(candidatePopups.map((candidate) => candidate.close().catch(() => {})));
      if (!ok) {
        const pageText =
          name === "creator-connect" ? await page.locator("body").innerText().catch(() => "") : "";
        const diagnostics = name === "creator-connect" ? await collectCreatorDiagnostics() : null;
        failures.push(
          makeFailure(`${device.name}: ${name} did not open Stripe`, {
            finalUrl,
            stripePopupUrl,
            pageText: pageText.slice(0, 1000),
            diagnostics,
          }),
        );
      }
    } catch (error) {
      const finalUrl = page.url();
      const message = error instanceof Error ? error.message : String(error);
      flows.push({ name, finalUrl, ok: false, error: message });
      failures.push(makeFailure(`${device.name}: ${name} flow threw before Stripe handoff`, { finalUrl, error: message }));
    }
  }

  await runStripeFlow("coins", "/coins", async () => {
    const button = page.getByRole("button", { name: /buy 100 coins/i }).first();
    await button.waitFor({ timeout: 10000 });
    await button.click({ timeout: 4000 });
  });

  await runStripeFlow("plans", "/plans", async () => {
    const button = page.getByRole("button", { name: /unlock elite|upgrade to elite|opening/i }).first();
    await button.waitFor({ timeout: 10000 });
    await button.click({ timeout: 4000 });
  });

  await runStripeFlow("advertising", "/advertising", async () => {
    if (existsSync(fixtureVideoPath)) {
      await page.locator('input[type="file"][accept*="video"]').first().setInputFiles(fixtureVideoPath);
      await page
        .waitForFunction(
          () =>
            Array.from(document.querySelectorAll("video")).some((video) => String(video.currentSrc || video.src || "").startsWith("blob:")) ||
            /Summary|Content:/i.test(document.body.innerText || ""),
          null,
          { timeout: 8000 },
        )
        .catch(() => {});
    }
    await page.getByText(/I confirm I am authorized/i).click({ timeout: 4000 }).catch(() => {});
    await page.locator('label:has-text("I confirm I am authorized") input[type="checkbox"]').first().check({ force: true }).catch(() => {});
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll("button")).some(
          (button) => /launch campaign/i.test(button.textContent || "") && !button.disabled,
        ),
      null,
      { timeout: 8000 },
    );
    const button = page.getByRole("button", { name: /launch campaign/i }).first();
    await button.waitFor({ timeout: 10000 });
    await button.click({ timeout: 4000 });
  });

  await runStripeFlow("creator-connect", "/creator-dashboard", async () => {
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll("button")).some((button) =>
          /review|sign now|open stripe|connect payouts|connect with stripe/i.test(button.textContent || ""),
        ),
      null,
      { timeout: 10000 },
    );

    const openStripeSummary = await firstVisible(page, ".creator-onboarding-summary-button:has-text(\"Open Stripe\")");
    if (openStripeSummary) {
      await openStripeSummary.click({ timeout: 4000 });
    } else {
      await clickFirstVisible(
        page,
        [
          ".creator-onboarding-summary-button:has-text(\"Review\")",
          ".creator-onboarding-summary-button:has-text(\"Sign now\")",
          "button:has-text(\"Open creator setup\")",
          "button:has-text(\"Connect payouts\")",
        ],
        "creator setup entry",
      );
      await clickFirstVisible(page, ["button:has-text(\"View Full Agreement\")"], "view creator agreement");
      await clickFirstVisible(page, ["button.creator-agreement-continue-button", "button:has-text(\"Continue\")"], "creator agreement continue");
      await page.locator('input[placeholder="Enter your full legal name"]').first().fill("TALY Audit");
      await page.locator(".creator-esign-checkbox-row input").check({ force: true }).catch(async () => {
        await page.getByText(/I agree to the TALY Creator Agreement/i).click({ timeout: 2000 }).catch(() => {});
      });
      await clickFirstVisible(page, ["button:has-text(\"Agree & Start Earning\")"], "creator agreement submit");
    }

    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll("button")).some((button) =>
          /open stripe verification|continue to payout setup|connect payouts|connect with stripe/i.test(button.textContent || "") &&
            !button.disabled,
        ),
      null,
      { timeout: 10000 },
    );

    const legalNameField = await firstVisible(page, 'input[placeholder="Enter your full legal name"]');
    if (legalNameField) {
      await legalNameField.fill("TALY Audit").catch(() => {});
    }

    const openedVerification = await clickFirstVisible(
      page,
      [
        "button:has-text(\"Open Stripe verification\")",
        "button:has-text(\"Connect payouts\")",
        "button:has-text(\"Connect with Stripe\")",
      ],
      "creator Stripe handoff",
    );

    if (!openedVerification.ok) {
      await clickFirstVisible(page, ["button:has-text(\"Continue to payout setup\")"], "creator payout setup continue");
      await clickFirstVisible(
        page,
        ["button:has-text(\"Connect payouts\")", "button:has-text(\"Connect with Stripe\")"],
        "creator Stripe payout handoff",
      );
    }
  });

  await context.close();
  return { device: device.name, flows, failures };
}

const browser = await chromium.launch({ headless: true });
const report = {
  baseUrl,
  generatedAt: new Date().toISOString(),
  devices: [],
  api: [],
  auth: null,
  payments: [],
  failures: [],
};

try {
  for (const device of devices) {
    if (auditOnly === "payments") {
      const payments = await auditPaymentFlows(browser, device);
      report.payments.push(payments);
      report.failures.push(...payments.failures);
      continue;
    }
    if (auditOnly === "interactions") {
      const interactions = await auditBattlesFlow(browser, device);
      report.devices.push({ device: device.name, interactions });
      report.failures.push(...interactions.failures);
      continue;
    }

    const crawl = await crawlDevice(browser, device);
    const interactions = await auditBattlesFlow(browser, device);
    const payments = await auditPaymentFlows(browser, device);
    report.devices.push({ device: device.name, crawl, interactions });
    report.payments.push(payments);
    report.failures.push(...summarizeCrawlFailures(crawl), ...interactions.failures, ...payments.failures);
  }

  if (auditOnly !== "payments") {
    report.auth = await auditAuthFlows(browser);
    report.failures.push(...report.auth.failures);
  }
} finally {
  await browser.close();
}

if (auditOnly !== "payments") {
  report.api = await auditApiRoutes();
  report.failures.push(
    ...report.api
      .filter((result) => !result.ok)
      .map((result) =>
        makeFailure(`api ${result.method} ${result.path}: unexpected status`, {
          expected: result.ok,
          status: result.status,
          sample: result.sample,
        }),
      ),
  );
}

console.log(JSON.stringify(report, null, 2));

if (report.failures.length > 0) {
  process.exitCode = 1;
}
