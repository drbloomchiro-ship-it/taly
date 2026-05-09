import Stripe from "stripe";
import { createHash } from "node:crypto";
import { COIN_BUNDLES } from "../../coinPacks.js";

const planCatalog = {
  pro: {
    tier: "pro",
    displayName: "Pro",
    monthly: {
      unitAmount: 499,
      lookupKey: "STRIPE_PRO_MONTHLY_PRICE_ID",
    },
    annual: {
      unitAmount: 4999,
      lookupKey: "STRIPE_PRO_ANNUAL_PRICE_ID",
    },
  },
  elite: {
    tier: "elite",
    displayName: "Elite",
    monthly: {
      unitAmount: 999,
      lookupKey: "STRIPE_ELITE_MONTHLY_PRICE_ID",
    },
    annual: {
      unitAmount: 9999,
      lookupKey: "STRIPE_ELITE_ANNUAL_PRICE_ID",
    },
  },
};

const coinCatalog = Object.fromEntries(
  COIN_BUNDLES.map((bundle) => [
    bundle.packId,
    {
      packId: bundle.packId,
      coins: bundle.coins,
      unitAmount: Math.round(Number(bundle.price || 0) * 100),
      title: `${Number(bundle.coins).toLocaleString("en-US")} TALY Coins`,
      lookupKeys: [`STRIPE_COIN_PACK_${bundle.coins}_PRICE_ID`],
    },
  ]),
);

const stripeClientCache = new Map();
const canonicalTalyOrigin = "https://www.talyvote.com";
const DEFAULT_STRIPE_REQUEST_TIMEOUT_MS = 6000;
export const DEFAULT_JSON_BODY_MAX_BYTES = 1024 * 1024;

export class HttpRequestError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = "HttpRequestError";
    this.statusCode = statusCode;
  }
}

function isTruthyEnvFlag(value) {
  return ["1", "true", "yes", "on"].includes(String(value || "").trim().toLowerCase());
}

function parsePositiveInteger(value, fallback, { min = 1000, max = 25000 } = {}) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(parsed, min), max);
}

function getStripeRequestTimeoutMs() {
  return parsePositiveInteger(process.env.STRIPE_REQUEST_TIMEOUT_MS, DEFAULT_STRIPE_REQUEST_TIMEOUT_MS);
}

export function isStripeTestModeAllowedInProduction() {
  return isTruthyEnvFlag(process.env.STRIPE_CONNECT_ALLOW_TEST_MODE_IN_PRODUCTION);
}

export function getStripeClient(options = {}) {
  const allowTestModeInProduction = Boolean(options.allowTestModeInProduction);
  const cacheKey = allowTestModeInProduction ? "allow-test-mode-production" : "default";

  if (stripeClientCache.has(cacheKey)) {
    return stripeClientCache.get(cacheKey);
  }

  const secretKey = process.env.STRIPE_SECRET_KEY || "";
  if (!secretKey) {
    throw new Error("Stripe checkout is not configured on this deployment.");
  }

  const vercelEnv = String(process.env.VERCEL_ENV || "").trim().toLowerCase();
  const nodeEnv = String(process.env.NODE_ENV || "").trim().toLowerCase();
  const runtimeIsProduction = vercelEnv === "production" || nodeEnv === "production";
  const allowProductionTestKey = allowTestModeInProduction && isStripeTestModeAllowedInProduction();

  if (runtimeIsProduction && !secretKey.startsWith("sk_live_") && !allowProductionTestKey) {
    console.error("[TALY_STRIPE] Production deployment is missing a live STRIPE_SECRET_KEY.", {
      keyPrefix: secretKey.slice(0, 7),
      vercelEnv,
      nodeEnv,
    });
    throw new Error("Stripe is not configured for live payments on this deployment.");
  }

  const stripeClient = new Stripe(secretKey, {
    apiVersion: "2026-02-25.clover",
    maxNetworkRetries: 1,
    timeout: getStripeRequestTimeoutMs(),
  });
  stripeClientCache.set(cacheKey, stripeClient);
  return stripeClient;
}

export function readJsonBody(req) {
  const maxBytes = DEFAULT_JSON_BODY_MAX_BYTES;

  if (req.body && typeof req.body === "object") {
    return req.body;
  }

  if (typeof req.body === "string" || Buffer.isBuffer(req.body)) {
    const rawBodyValue = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ""), "utf8");
    if (rawBodyValue.length > maxBytes) {
      throw new HttpRequestError(413, "JSON request body is too large.");
    }

    const rawBody = rawBodyValue.toString("utf8").trim();

    if (!rawBody) {
      return {};
    }

    return JSON.parse(rawBody);
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    const settle = (callback, value) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeoutId);
      callback(value);
    };
    const timeoutId = setTimeout(() => {
      settle(reject, new Error("Request body timed out."));
    }, 5000);

    if (req.readableEnded || req.complete === true) {
      settle(resolve, {});
      return;
    }

    req.on("data", (chunk) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buffer.length;
      if (totalBytes > maxBytes) {
        settle(reject, new HttpRequestError(413, "JSON request body is too large."));
        if (typeof req.destroy === "function") {
          req.destroy();
        }
        return;
      }
      chunks.push(buffer);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        settle(resolve, {});
        return;
      }

      try {
        settle(resolve, JSON.parse(raw));
      } catch (error) {
        settle(reject, error);
      }
    });
    req.on("error", (error) => settle(reject, error));
  });
}

export function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export function getSafePublicStripeErrorMessage(error, fallback = "Unable to complete this payment action right now.") {
  const rawMessage = String(
    error instanceof Error
      ? error.message
      : error?.message || error?.error || error || "",
  ).trim();
  const normalizedMessage = rawMessage.toLowerCase();

  if (
    normalizedMessage.includes("authentication is required") ||
    normalizedMessage.includes("sign in") ||
    normalizedMessage.includes("does not match the authenticated taly account") ||
    normalizedMessage.includes("no stripe customer is linked") ||
    normalizedMessage.includes("unknown taly") ||
    normalizedMessage.includes("select a valid")
  ) {
    return rawMessage || fallback;
  }

  if (
    normalizedMessage.includes("not configured") ||
    normalizedMessage.includes("live payments") ||
    normalizedMessage.includes("price") ||
    normalizedMessage.includes("secret") ||
    normalizedMessage.includes("webhook") ||
    normalizedMessage.includes("environment") ||
    normalizedMessage.includes("api key")
  ) {
    return fallback;
  }

  if (
    normalizedMessage.includes("timeout") ||
    normalizedMessage.includes("timed out") ||
    normalizedMessage.includes("network") ||
    normalizedMessage.includes("connection")
  ) {
    return "Connection issue. Please try again.";
  }

  return fallback;
}

export function getRequestOrigin(req) {
  const forwardedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").trim();
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").trim() || "https";
  const vercelEnv = String(process.env.VERCEL_ENV || "").trim().toLowerCase();
  const nodeEnv = String(process.env.NODE_ENV || "").trim().toLowerCase();
  const runtimeIsProduction = vercelEnv === "production" || nodeEnv === "production";

  if (runtimeIsProduction || (forwardedHost && forwardedHost.includes("talyvote.com"))) {
    return canonicalTalyOrigin;
  }

  const configuredOrigin =
    process.env.TALY_PUBLIC_APP_ORIGIN ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_SITE_ORIGIN ||
    "";

  if (configuredOrigin) {
    try {
      const url = new URL(configuredOrigin);
      if (url.hostname.includes("talyvote.com")) {
        return canonicalTalyOrigin;
      }

      if (/\.vercel\.app$/i.test(url.hostname)) {
        return canonicalTalyOrigin;
      }

      return `${url.protocol}//${url.host}`;
    } catch {
      const normalizedConfiguredOrigin = configuredOrigin.replace(/\/$/, "");
      if (normalizedConfiguredOrigin) {
        return normalizedConfiguredOrigin;
      }
    }
  }

  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost.replace(/\/$/, "")}`;
  }

  return canonicalTalyOrigin;
}

export function getRequestSearchParams(req) {
  try {
    return new URL(req.url || "/", getRequestOrigin(req)).searchParams;
  } catch {
    return new URLSearchParams();
  }
}

export function normalizeInternalPath(value, fallbackPath) {
  const candidate = String(value || "").trim();
  if (!candidate.startsWith("/")) {
    return fallbackPath;
  }

  if (candidate.startsWith("//")) {
    return fallbackPath;
  }

  return candidate;
}

export function buildAbsoluteUrl(origin, path, params = {}) {
  const url = new URL(normalizeInternalPath(path, "/"), `${origin}/`);
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") {
      return;
    }
    url.searchParams.set(key, String(value));
  });
  return url.toString();
}

function normalizeIdempotencyPart(value = "") {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:._-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 80);
}

export function buildStripeIdempotencyKey(scope = "checkout", parts = [], clientKey = "") {
  const normalizedScope = normalizeIdempotencyPart(scope) || "checkout";
  const normalizedClientKey = normalizeIdempotencyPart(clientKey);
  const checkoutAttemptKey = normalizedClientKey || `window_${Math.floor(Date.now() / 30_000)}`;
  const normalizedParts = parts.map(normalizeIdempotencyPart).filter(Boolean);
  const fingerprint = createHash("sha256")
    .update([normalizedScope, checkoutAttemptKey, ...normalizedParts].join("|"))
    .digest("hex")
    .slice(0, 32);
  const keyParts = ["taly", normalizedScope, checkoutAttemptKey, fingerprint].filter(Boolean);

  return keyParts.join(":").slice(0, 250);
}

export function getPlanConfig(planTier, billingInterval) {
  const normalizedPlan = String(planTier || "").trim().toLowerCase();
  const normalizedInterval = billingInterval === "annual" ? "annual" : "monthly";
  const plan = planCatalog[normalizedPlan];

  if (!plan) {
    throw new Error("Unknown TALY plan.");
  }

  return {
    ...plan,
    billingInterval: normalizedInterval,
    recurringInterval: normalizedInterval === "annual" ? "year" : "month",
    ...plan[normalizedInterval],
  };
}

export function getCoinConfig(packId) {
  const normalizedPackId = String(packId || "").trim();
  const pack = coinCatalog[normalizedPackId];

  if (!pack) {
    throw new Error("Unknown TALY coin pack.");
  }

  return pack;
}

export function resolveConfiguredPriceId(lookupKeys = []) {
  for (const lookupKey of lookupKeys) {
    const value = String(process.env[lookupKey] || "").trim();
    if (value) {
      return value;
    }
  }
  return "";
}

export async function getCheckoutSessionWithDetails(stripe, sessionId) {
  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ["subscription", "customer"],
  });

  const lineItems = await stripe.checkout.sessions.listLineItems(sessionId, {
    limit: 10,
  });

  return {
    session,
    lineItems: lineItems.data || [],
  };
}

export function derivePlanFromStripeSubscription(session, subscription) {
  const metadataPlan = String(
    subscription?.metadata?.plan ||
      session?.metadata?.plan ||
      session?.client_reference_id ||
      "",
  )
    .trim()
    .toLowerCase();

  const derivedPlan =
    metadataPlan && planCatalog[metadataPlan]
      ? metadataPlan
      : String(subscription?.items?.data?.[0]?.price?.unit_amount || 0) >= 900
        ? "elite"
        : "pro";

  const interval =
    subscription?.items?.data?.[0]?.price?.recurring?.interval === "year" ? "annual" : "monthly";

  return {
    planTier: derivedPlan,
    billingInterval: interval,
    displayName: planCatalog[derivedPlan]?.displayName || "Pro",
  };
}
