import { getBase44Client, hasBase44ClientConfig } from "./base44Client";
import { resolveBillingAuthSession } from "./billingAuthSession";
import { recordLegalAcceptance } from "./legalAcceptanceClient";
import { getPlanByName, normalizePlanName } from "./planEntitlements";
import { redirectToStripeHostedUrl } from "./stripeRedirect";
import {
  STRIPE_CHECKOUT_MISSING_URL_MESSAGE,
  logStripeWorkflowEvent,
  requireStripeHostedUrl,
} from "./stripeWorkflowDebug";
import { getPlanCheckoutConfig } from "../lib/billing/plan-config";

const STOREKIT_RESULT_EVENT = "taly:storekit-result";
const TALY_PLAN_STATE_KEY = "taly-plan-state-v2";
const WEB_BILLING_REQUEST_TIMEOUT_MS = 30_000;

function createCheckoutAttemptId(prefix) {
  const randomId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  return `${prefix}-${randomId}`;
}

function getNavigatorUserAgent() {
  if (typeof navigator === "undefined") {
    return "";
  }

  return navigator.userAgent || "";
}

function getNavigatorPlatform() {
  if (typeof navigator === "undefined") {
    return "";
  }

  return navigator.platform || "";
}

function getNavigatorMaxTouchPoints() {
  if (typeof navigator === "undefined") {
    return 0;
  }

  return Number(navigator.maxTouchPoints || 0);
}

export function isIosDevice() {
  return /iPhone|iPad|iPod/i.test(getNavigatorUserAgent()) || (getNavigatorPlatform() === "MacIntel" && getNavigatorMaxTouchPoints() > 1);
}

export function hasNativeSubscriptionBridge() {
  if (typeof window === "undefined") {
    return false;
  }

  return Boolean(
    window.TALYStoreKit?.purchaseSubscription ||
      window.TALYStoreKit?.restoreSubscriptions ||
      window.webkit?.messageHandlers?.talyStoreKit
  );
}

function requireBase44Client() {
  const client = getBase44Client();
  if (!client || !hasBase44ClientConfig()) {
    throw new Error("Plan billing is not configured for this environment.");
  }

  return client;
}

async function requestWebBillingJson(path, options = {}) {
  if (typeof fetch !== "function") {
    throw new Error("Web plan checkout is unavailable in this environment.");
  }

  const startedAt = Date.now();
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller
    ? globalThis.setTimeout(() => controller.abort(), WEB_BILLING_REQUEST_TIMEOUT_MS)
    : 0;

  logStripeWorkflowEvent("endpoint_called", {
    buttonName: options.buttonName || "plan_checkout",
    endpoint: path,
    method: options.method || "GET",
    planKey: options.planKey || "",
    billingInterval: options.billingInterval || "",
  });

  let response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
      signal: controller?.signal || options.signal,
    });
  } catch (error) {
    logStripeWorkflowEvent("endpoint_error", {
      buttonName: options.buttonName || "plan_checkout",
      endpoint: path,
      planKey: options.planKey || "",
      billingInterval: options.billingInterval || "",
      elapsedMs: Date.now() - startedAt,
      timeoutMs: WEB_BILLING_REQUEST_TIMEOUT_MS,
      errorName: error?.name || "",
    });
    if (error?.name === "AbortError") {
      throw new Error("Checkout took too long to respond. Please try again.");
    }
    throw error;
  } finally {
    if (timeoutId) {
      globalThis.clearTimeout(timeoutId);
    }
  }

  const payload = await response.json().catch(() => ({}));
  logStripeWorkflowEvent("endpoint_response", {
    buttonName: options.buttonName || "plan_checkout",
    endpoint: path,
    status: response.status,
    planKey: options.planKey || "",
    billingInterval: options.billingInterval || "",
    url: payload?.url || payload?.checkout_url || "",
    elapsedMs: Date.now() - startedAt,
  });

  if (!response.ok) {
    if (typeof console !== "undefined") {
      console.error("[TALY_STRIPE_CHECKOUT] Plan checkout request failed", {
        path,
        status: response.status,
        error: String(payload?.error || "Unable to start plan checkout right now."),
      });
    }
    throw new Error(String(payload?.error || "Unable to start plan checkout right now."));
  }

  return payload;
}

function readStoredStripeCustomerId() {
  if (typeof window === "undefined") {
    return "";
  }

  try {
    const saved = window.localStorage.getItem(TALY_PLAN_STATE_KEY);
    if (!saved) {
      return "";
    }

    const parsed = JSON.parse(saved);
    return typeof parsed?.stripeCustomerId === "string" ? parsed.stripeCustomerId : "";
  } catch {
    return "";
  }
}

function getPlanBillingConfig(planName, annual = false) {
  const plan = getPlanByName(normalizePlanName(planName));
  const billingInterval = annual ? "annual" : "monthly";
  const checkoutConfig = getPlanCheckoutConfig(plan.tier, billingInterval);

  return {
    plan,
    tier: plan.tier,
    billingInterval,
    stripePriceId: checkoutConfig.stripePriceId || (annual ? plan.stripePriceAnnualId : plan.stripePriceMonthlyId),
    appleProductId: annual ? plan.appleProductAnnualId : plan.appleProductMonthlyId,
  };
}

export function getPlanPurchaseChannel(planName) {
  const plan = getPlanByName(normalizePlanName(planName));

  if (plan.tier === "free") {
    return "free";
  }

  if (isIosDevice() && hasNativeSubscriptionBridge()) {
    return "apple_iap";
  }

  return "stripe_subscription";
}

function waitForStoreKitResult(requestId, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") {
      reject(new Error("Apple subscription actions require the TALY iPhone or iPad app."));
      return;
    }

    let timeoutId = 0;

    const cleanup = () => {
      window.removeEventListener(STOREKIT_RESULT_EVENT, handleResult);
      window.clearTimeout(timeoutId);
    };

    const handleResult = (event) => {
      if (event?.detail?.requestId !== requestId) {
        return;
      }

      cleanup();

      if (event.detail.status === "cancelled") {
        reject(new Error("USER_CANCELED"));
        return;
      }

      if (event.detail.status === "failed") {
        reject(new Error(event.detail.message || "Apple subscription failed."));
        return;
      }

      resolve(event.detail);
    };

    timeoutId = window.setTimeout(() => {
      cleanup();
      reject(new Error("Apple subscription request timed out."));
    }, timeoutMs);

    window.addEventListener(STOREKIT_RESULT_EVENT, handleResult);
  });
}

async function requestStoreKitSubscription(config) {
  if (typeof window === "undefined") {
    throw new Error("Apple subscriptions are only available in the TALY iPhone or iPad app.");
  }

  const requestId = `plan-${config.plan.tier}-${config.billingInterval}-${Date.now()}`;
  const payload = {
    type: "purchase_subscription",
    requestId,
    productId: config.appleProductId,
    planTier: config.plan.tier,
    billingInterval: config.billingInterval,
  };

  if (window.TALYStoreKit?.purchaseSubscription) {
    return await window.TALYStoreKit.purchaseSubscription(payload);
  }

  if (!window.webkit?.messageHandlers?.talyStoreKit) {
    throw new Error("Apple subscriptions are only available in the TALY iPhone or iPad app.");
  }

  const resultPromise = waitForStoreKitResult(requestId);
  window.webkit.messageHandlers.talyStoreKit.postMessage(payload);
  return await resultPromise;
}

async function requestStoreKitRestore() {
  if (typeof window === "undefined") {
    throw new Error("Apple restore is only available in the TALY iPhone or iPad app.");
  }

  const requestId = `plan-restore-${Date.now()}`;
  const payload = {
    type: "restore_subscriptions",
    requestId,
  };

  if (window.TALYStoreKit?.restoreSubscriptions) {
    return await window.TALYStoreKit.restoreSubscriptions(payload);
  }

  if (!window.webkit?.messageHandlers?.talyStoreKit) {
    throw new Error("Apple restore is only available in the TALY iPhone or iPad app.");
  }

  const resultPromise = waitForStoreKitResult(requestId, 30000);
  window.webkit.messageHandlers.talyStoreKit.postMessage(payload);
  return await resultPromise;
}

/**
 * @param {{ sessionId?: string, accessToken?: string }} [options]
 */
export async function getSubscriptionSnapshotFromServer({ sessionId, accessToken = "" } = {}) {
  if (sessionId) {
    const auth = await resolveBillingAuthSession({ accessToken });
    return await requestWebBillingJson(
      `/api/stripe/subscription-status?session_id=${encodeURIComponent(sessionId)}`,
      { method: "GET", headers: auth.authorizationHeaders },
    );
  }

  const client = requireBase44Client();
  return await client.functions.invoke("getMySubscriptionStatus", {});
}

export async function openStripeBillingPortal(accessToken = "", { checkoutWindow = null } = {}) {
  const auth = await resolveBillingAuthSession({ accessToken });
  const response = await requestWebBillingJson("/api/stripe/billing-portal", {
    method: "POST",
    buttonName: "billing_portal_manage_subscription",
    headers: auth.authorizationHeaders,
    body: JSON.stringify({
      returnPath: "/plans",
    }),
  });
  const url = response?.url || "";

  if (!url) {
    throw new Error(STRIPE_CHECKOUT_MISSING_URL_MESSAGE);
  }

  const portalUrl = requireStripeHostedUrl(url, "Billing portal");

  if (typeof window !== "undefined") {
    redirectToStripeHostedUrl(portalUrl, { pendingWindow: checkoutWindow });
  }

  return response;
}

export async function startPlanPurchase({
  planName,
  annual = false,
  userId = "",
  userEmail = "",
  accessToken = "",
  legalAcceptance = null,
  checkoutWindow = null,
}) {
  const config = getPlanBillingConfig(planName, annual);
  const channel = getPlanPurchaseChannel(config.plan.name);
  const auth = await resolveBillingAuthSession({ accessToken, userId, userEmail });

  if (config.plan.tier === "free") {
    return {
      channel,
      free: true,
    };
  }

  if (channel === "apple_iap") {
    if (legalAcceptance) {
      await recordLegalAcceptance({
        accessToken: auth.accessToken,
        payload: legalAcceptance,
      });
    }

    const client = requireBase44Client();
    const nativeResult = await requestStoreKitSubscription(config);
    const verification = await client.functions.invoke("verifyApplePlanSubscription", {
      plan_tier: config.plan.tier,
      billing_interval: config.billingInterval,
      product_id: nativeResult.productId || nativeResult.product_id || config.appleProductId,
      transaction_id: nativeResult.transactionId || nativeResult.transaction_id || "",
      original_transaction_id:
        nativeResult.originalTransactionId || nativeResult.original_transaction_id || "",
      expires_at: nativeResult.expiresAt || nativeResult.expires_at || "",
      receipt_data:
        nativeResult.receiptData ||
        nativeResult.receipt_data ||
        nativeResult.appReceipt ||
        "",
    });

    return {
      channel,
      subscription: verification.subscription,
      entitlement: verification.entitlement,
      environment: verification.environment || "",
    };
  }

  const checkout = await requestWebBillingJson("/api/stripe/create-checkout-session", {
    method: "POST",
    buttonName: `plan_${config.plan.tier}_${config.billingInterval}`,
    planKey: config.plan.tier,
    billingInterval: config.billingInterval,
    headers: auth.authorizationHeaders,
    body: JSON.stringify({
      userId: auth.userId || userId,
      customerEmail: auth.userEmail || String(userEmail || "").trim().toLowerCase(),
      customerId: readStoredStripeCustomerId(),
      priceId: config.stripePriceId,
      planKey: config.plan.tier,
      billingInterval: config.billingInterval,
      clientCheckoutId: createCheckoutAttemptId(`plan-${config.plan.tier}-${config.billingInterval}`),
      legalAcceptance,
    }),
  });

  if (checkout?.subscription) {
    return {
      channel,
      subscription: checkout.subscription,
      entitlement: checkout.entitlement,
      subscriptionUpdated: Boolean(checkout.subscription_updated),
    };
  }

  const checkoutUrl = checkout?.checkout_url || checkout?.url || "";
  if (!checkoutUrl) {
    throw new Error(STRIPE_CHECKOUT_MISSING_URL_MESSAGE);
  }

  const stripeCheckoutUrl = requireStripeHostedUrl(checkoutUrl, "Plan checkout");

  if (typeof window !== "undefined") {
    redirectToStripeHostedUrl(stripeCheckoutUrl, { pendingWindow: checkoutWindow });
  }

  return {
    channel,
    redirected: true,
    checkoutUrl: stripeCheckoutUrl,
  };
}

export async function cancelPlanAtPeriodEnd() {
  const client = requireBase44Client();
  return await client.functions.invoke("cancelSubscription", {});
}

export async function restorePlanPurchases() {
  if (!isIosDevice() || !hasNativeSubscriptionBridge()) {
    throw new Error("Restore is available in the TALY iPhone or iPad app.");
  }

  const client = requireBase44Client();
  const nativeResult = await requestStoreKitRestore();
  const verification = await client.functions.invoke("restoreApplePlanSubscription", {
    subscriptions: nativeResult.subscriptions || nativeResult.entitlements || [],
  });

  return {
    restored: true,
    subscription: verification.subscription,
    entitlement: verification.entitlement,
    restoredCount: Number(verification.restored_count || 0),
  };
}
