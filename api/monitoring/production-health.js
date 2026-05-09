import { getRequestOrigin, getStripeClient, sendJson } from "../../server/_lib/stripe.js";
import { getSupabaseAdminClient, isMissingSupabaseResource } from "../../server/_lib/supabase-admin.js";
import { checkMuxVideoApiHealth, isMuxVideoConfigured } from "../../server/_lib/mux-video.js";
import { sendMonitoringAlert } from "../../server/_lib/monitoring-alerts.js";

const DEFAULT_CHECK_TIMEOUT_MS = 9000;
const DEFAULT_SLOW_CHECK_MS = 2000;

function normalizeString(value = "", maxLength = 500) {
  return String(value ?? "")
    .replace(/\0/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/(bearer\s+)[a-z0-9._-]+/gi, "$1[redacted-token]")
    .replace(/(sk|pk|rk)_(live|test)_[a-z0-9_]+/gi, "[redacted-stripe-key]")
    .trim()
    .slice(0, maxLength);
}

function parsePositiveInteger(value, fallback, { min = 500, max = 30000 } = {}) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(parsed, min), max);
}

function getCheckTimeoutMs() {
  return parsePositiveInteger(process.env.MONITORING_CHECK_TIMEOUT_MS, DEFAULT_CHECK_TIMEOUT_MS);
}

function getSlowCheckMs() {
  return parsePositiveInteger(process.env.MONITORING_SLOW_CHECK_MS, DEFAULT_SLOW_CHECK_MS);
}

function getBearerToken(req) {
  const header = String(req?.headers?.authorization || req?.headers?.Authorization || "").trim();
  return header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
}

function isProductionRuntime() {
  return (
    String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "production" ||
    String(process.env.NODE_ENV || "").trim().toLowerCase() === "production"
  );
}

export function isAuthorizedMonitoringRequest(req) {
  const cronSecret = String(process.env.CRON_SECRET || "").trim();
  if (!cronSecret) {
    return !isProductionRuntime();
  }

  return getBearerToken(req) === cronSecret;
}

function getRequestUrl(req) {
  return new URL(req?.url || "/api/monitoring/production-health", getRequestOrigin(req));
}

function isVercelCronRequest(req) {
  const userAgent = String(req?.headers?.["user-agent"] || "").toLowerCase();
  const vercelCronHeader = String(req?.headers?.["x-vercel-cron"] || "").trim();
  return userAgent.includes("vercel-cron") || Boolean(vercelCronHeader);
}

async function withTimeout(label, operation, timeoutMs = getCheckTimeoutMs()) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms.`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([operation(), timeout]);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchJsonWithTimeout(label, url, options = {}) {
  const controller = new AbortController();
  const timeoutMs = getCheckTimeoutMs();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error(`${label} timed out after ${timeoutMs}ms.`));
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.headers || {}),
      },
    });
    const payload = await response.json().catch(() => ({}));
    return {
      status: response.status,
      ok: response.ok,
      payload,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function runCheck(name, checkFn, { critical = true, slowMs = getSlowCheckMs() } = {}) {
  const startedAt = Date.now();

  try {
    const result = await withTimeout(name, checkFn);
    const durationMs = Date.now() - startedAt;
    const status = result?.status || (durationMs > slowMs ? "warn" : "pass");
    const message =
      result?.message ||
      (durationMs > slowMs ? `${name} completed slowly in ${durationMs}ms.` : `${name} passed.`);

    return {
      name,
      status,
      critical,
      durationMs,
      message: normalizeString(message),
      details: result?.details || {},
    };
  } catch (error) {
    return {
      name,
      status: critical ? "fail" : "warn",
      critical,
      durationMs: Date.now() - startedAt,
      message: normalizeString(error instanceof Error ? error.message : "Health check failed."),
      details: {},
    };
  }
}

async function checkSupabaseAuthProviders() {
  const supabaseUrl = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const anonKey = String(process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "").trim();

  if (!supabaseUrl || !anonKey) {
    return {
      status: "fail",
      message: "Supabase URL or anon key is not configured.",
    };
  }

  const { status, ok, payload } = await fetchJsonWithTimeout(
    "supabase auth settings",
    `${supabaseUrl.replace(/\/$/, "")}/auth/v1/settings`,
    {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
    },
  );

  if (!ok) {
    return {
      status: "fail",
      message: `Supabase auth settings returned HTTP ${status}.`,
    };
  }

  const providers = payload?.external || {};
  const missingProviders = ["apple", "google"].filter((provider) => providers?.[provider] !== true);
  const emailEnabled = payload?.external?.email !== false;
  const emailConfirmationsEnabled = payload?.mailer_autoconfirm === false;

  if (missingProviders.length > 0 || !emailEnabled || !emailConfirmationsEnabled) {
    return {
      status: "warn",
      message: "Supabase auth provider settings need review.",
      details: {
        apple: providers?.apple === true,
        google: providers?.google === true,
        email: emailEnabled,
        emailConfirmationsEnabled,
      },
    };
  }

  return {
    status: "pass",
    message: "Supabase auth providers are enabled.",
    details: {
      apple: true,
      google: true,
      email: true,
      emailConfirmationsEnabled: true,
    },
  };
}

async function checkSupabaseDatabase() {
  const supabase = getSupabaseAdminClient();
  const tableChecks = [
    { table: "battles", required: true },
    { table: "user_app_state", required: true },
    { table: "taly_quality_events", required: false },
  ];
  const results = [];

  for (const tableCheck of tableChecks) {
    const startedAt = Date.now();
    const { error, count } = await supabase
      .from(tableCheck.table)
      .select("*", { count: "estimated", head: true })
      .limit(1);
    const durationMs = Date.now() - startedAt;

    if (error) {
      if (!tableCheck.required && isMissingSupabaseResource(error)) {
        results.push({
          table: tableCheck.table,
          status: "warn",
          durationMs,
          message: "Optional monitoring table is not present.",
        });
        continue;
      }

      throw new Error(`${tableCheck.table} query failed: ${error.message || "unknown Supabase error"}`);
    }

    results.push({
      table: tableCheck.table,
      status: durationMs > getSlowCheckMs() ? "warn" : "pass",
      durationMs,
      estimatedCount: count ?? null,
    });
  }

  const slowTables = results.filter((result) => result.status === "warn");
  return {
    status: slowTables.length > 0 ? "warn" : "pass",
    message: slowTables.length > 0 ? "Supabase query latency exceeded the monitoring threshold." : "Supabase database checks passed.",
    details: {
      tables: results,
    },
  };
}

function getConfiguredStripePriceIds() {
  return Array.from(
    new Set(
      [
        process.env.STRIPE_PRICE_PRO_MONTHLY,
        process.env.STRIPE_PRICE_PRO_ANNUAL,
        process.env.STRIPE_PRICE_ELITE_MONTHLY,
        process.env.STRIPE_PRICE_ELITE_ANNUAL,
        process.env.STRIPE_PRO_MONTHLY_PRICE_ID,
        process.env.STRIPE_PRO_ANNUAL_PRICE_ID,
        process.env.STRIPE_ELITE_MONTHLY_PRICE_ID,
        process.env.STRIPE_ELITE_ANNUAL_PRICE_ID,
        process.env.STRIPE_COIN_PACK_100_PRICE_ID,
        process.env.STRIPE_COIN_PACK_500_PRICE_ID,
        process.env.STRIPE_COIN_PACK_1000_PRICE_ID,
        process.env.STRIPE_COIN_PACK_2200_PRICE_ID,
        process.env.STRIPE_COIN_PACK_5000_PRICE_ID,
        process.env.STRIPE_COIN_PACK_10000_PRICE_ID,
      ]
        .map((value) => String(value || "").trim())
        .filter(Boolean),
    ),
  );
}

async function checkStripeLiveConfiguration() {
  const stripeSecretKey = String(process.env.STRIPE_SECRET_KEY || "").trim();
  const webhookSecret = String(process.env.STRIPE_WEBHOOK_SECRET || "").trim();
  const connectWebhookSecret = String(process.env.STRIPE_CONNECT_WEBHOOK_SECRET || "").trim();

  if (!stripeSecretKey.startsWith("sk_live_")) {
    return {
      status: "fail",
      message: "Production Stripe secret key is not a live key.",
    };
  }

  if (!webhookSecret) {
    return {
      status: "fail",
      message: "Stripe webhook signing secret is missing.",
    };
  }

  const stripe = getStripeClient();
  const account = await stripe.accounts.retrieve();
  const balance = await stripe.balance.retrieve();
  const priceIds = getConfiguredStripePriceIds();
  const priceResults = [];

  for (const priceId of priceIds) {
    const price = await stripe.prices.retrieve(priceId);
    priceResults.push({
      id: price.id,
      livemode: Boolean(price.livemode),
      active: Boolean(price.active),
      currency: price.currency,
      type: price.type,
    });
  }

  const accountWebhookEndpoints = await stripe.webhookEndpoints.list({ limit: 100 });
  const talyWebhook = accountWebhookEndpoints.data.find((endpoint) =>
    String(endpoint.url || "").includes("talyvote.com/api/stripe/webhook"),
  );
  const nonLivePrices = priceResults.filter((price) => !price.livemode);
  const inactivePrices = priceResults.filter((price) => !price.active);

  if (
    nonLivePrices.length > 0 ||
    inactivePrices.length > 0 ||
    !talyWebhook ||
    talyWebhook.status !== "enabled"
  ) {
    return {
      status: "fail",
      message: "Stripe live configuration needs review.",
      details: {
        accountLivemode: Boolean(account?.id),
        balanceLivemode: Boolean(balance?.livemode),
        configuredPriceCount: priceResults.length,
        nonLivePriceCount: nonLivePrices.length,
        inactivePriceCount: inactivePrices.length,
        hasProductionWebhook: Boolean(talyWebhook),
        productionWebhookEnabled: talyWebhook?.status === "enabled",
        connectWebhookSecretConfigured: Boolean(connectWebhookSecret),
      },
    };
  }

  if (!connectWebhookSecret) {
    return {
      status: "warn",
      message: "Stripe account webhook is live; Connect webhook signing secret still needs dashboard verification.",
      details: {
        configuredPriceCount: priceResults.length,
        productionWebhookEnabled: true,
        connectWebhookSecretConfigured: false,
        chargesEnabled: Boolean(account?.charges_enabled),
        payoutsEnabled: Boolean(account?.payouts_enabled),
      },
    };
  }

  return {
    status: "pass",
    message: "Stripe live account, prices, and webhook endpoint are reachable.",
    details: {
      configuredPriceCount: priceResults.length,
      productionWebhookEnabled: true,
      connectWebhookSecretConfigured: true,
      chargesEnabled: Boolean(account?.charges_enabled),
      payoutsEnabled: Boolean(account?.payouts_enabled),
    },
  };
}

async function checkMuxConfiguration() {
  if (!isMuxVideoConfigured()) {
    return {
      status: "fail",
      message: "Mux video API credentials are not configured.",
    };
  }

  const muxHealth = await checkMuxVideoApiHealth();
  return {
    status: "pass",
    message: "Mux video API is reachable.",
    details: muxHealth,
  };
}

async function checkPublicApiSurface(req) {
  const origin = getRequestOrigin(req);
  const probes = [
    {
      name: "public feed",
      url: `${origin}/api/economy/public-feed?limit=1`,
      expected: [200],
    },
    {
      name: "subscription status auth boundary",
      url: `${origin}/api/stripe/subscription-status`,
      expected: [401],
    },
    {
      name: "mux upload method boundary",
      url: `${origin}/api/video/mux-direct-upload`,
      expected: [405],
    },
  ];
  const results = [];

  for (const probe of probes) {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort(new Error(`${probe.name} probe timed out after ${getCheckTimeoutMs()}ms.`));
    }, getCheckTimeoutMs());
    let response;
    try {
      response = await fetch(probe.url, {
        method: "GET",
        signal: controller.signal,
        headers: {
          Accept: "application/json",
        },
      });
    } finally {
      clearTimeout(timeoutId);
    }
    results.push({
      name: probe.name,
      status: response.status,
      durationMs: Date.now() - startedAt,
      ok: probe.expected.includes(response.status),
    });
  }

  const failedProbe = results.find((result) => !result.ok);
  return {
    status: failedProbe ? "fail" : "pass",
    message: failedProbe ? "One or more public API probes returned an unexpected status." : "Public API probes passed.",
    details: {
      probes: results,
    },
  };
}

async function checkVercelRuntime() {
  const runtime = {
    vercelEnv: process.env.VERCEL_ENV || "",
    vercelRegion: process.env.VERCEL_REGION || "",
    nodeEnv: process.env.NODE_ENV || "",
    cronSecretConfigured: Boolean(process.env.CRON_SECRET),
  };

  if (runtime.vercelEnv !== "production") {
    return {
      status: "warn",
      message: "Health check is not running in the production Vercel environment.",
      details: runtime,
    };
  }

  return {
    status: "pass",
    message: "Vercel production runtime markers are present.",
    details: runtime,
  };
}

function buildAlertSummary(checks) {
  return checks
    .filter((check) => check.status === "fail" || check.status === "warn")
    .map((check) => `${check.name}: ${check.status} - ${check.message}`)
    .join("\n");
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET" && req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  if (!isAuthorizedMonitoringRequest(req)) {
    sendJson(res, 401, { error: "Unauthorized." });
    return;
  }

  const url = getRequestUrl(req);
  const shouldSendAlerts = url.searchParams.get("alert") !== "0" && (isVercelCronRequest(req) || url.searchParams.get("alert") === "1");
  const checks = [
    await runCheck("vercel-runtime", checkVercelRuntime, { critical: false }),
    await runCheck("supabase-auth", checkSupabaseAuthProviders, { critical: true }),
    await runCheck("supabase-database", checkSupabaseDatabase, { critical: true }),
    await runCheck("stripe-live", checkStripeLiveConfiguration, { critical: true }),
    await runCheck("mux-video", checkMuxConfiguration, { critical: true }),
    await runCheck("public-api", () => checkPublicApiSurface(req), { critical: true }),
  ];
  const failedChecks = checks.filter((check) => check.status === "fail");
  const warningChecks = checks.filter((check) => check.status === "warn");
  const ok = failedChecks.length === 0;
  const checkedAt = new Date().toISOString();

  if (shouldSendAlerts && (failedChecks.length > 0 || warningChecks.length > 0)) {
    await sendMonitoringAlert({
      source: "production-health",
      severity: failedChecks.length > 0 ? "critical" : "warning",
      title: failedChecks.length > 0 ? "Production health check failed" : "Production health check warning",
      summary: buildAlertSummary(checks),
      details: {
        checkedAt,
        failedChecks,
        warningChecks,
      },
      dedupeKey: `production-health:${failedChecks.map((check) => check.name).join(",")}:${warningChecks.map((check) => check.name).join(",")}`,
    });
  }

  sendJson(res, ok ? 200 : 503, {
    ok,
    checkedAt,
    status: ok ? (warningChecks.length > 0 ? "warn" : "pass") : "fail",
    checks,
  });
}
