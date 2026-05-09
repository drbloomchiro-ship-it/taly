import { getBase44Client, hasBase44ClientConfig } from "./base44Client";
import { resolveBillingAuthSession } from "./billingAuthSession";
import { recordLegalAcceptance } from "./legalAcceptanceClient";
import { redirectToStripeHostedUrl } from "./stripeRedirect";
import {
  STRIPE_CHECKOUT_MISSING_URL_MESSAGE,
  logStripeWorkflowEvent,
  requireStripeHostedUrl,
} from "./stripeWorkflowDebug";
import { getSupabaseClient } from "./supabaseClient";
import { COIN_BUNDLES } from "../coinPacks";

const STOREKIT_RESULT_EVENT = "taly:storekit-result";
const TALY_LAST_COIN_CHECKOUT_KEY = "taly-last-coin-checkout-v1";
const WEB_BILLING_REQUEST_TIMEOUT_MS = 18_000;
const coinPackCatalog = Object.fromEntries(
  COIN_BUNDLES.map((bundle) => [
    bundle.packId,
    {
      packId: bundle.packId,
      coins: bundle.coins,
      label: bundle.label,
      appleProductId: bundle.appleProductId,
    },
  ]),
);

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
  const userAgent = getNavigatorUserAgent();
  return /iPhone|iPad|iPod/i.test(userAgent) || (getNavigatorPlatform() === "MacIntel" && getNavigatorMaxTouchPoints() > 1);
}

export function hasNativeStoreKitBridge() {
  if (typeof window === "undefined") {
    return false;
  }

  return Boolean(
    window.TALYStoreKit?.purchaseConsumable ||
      window.webkit?.messageHandlers?.talyStoreKit
  );
}

export function getCoinPurchaseChannel() {
  if (isIosDevice() && hasNativeStoreKitBridge()) {
    return "apple_iap";
  }

  return "stripe_checkout";
}

function requireBase44Client() {
  const client = getBase44Client();
  if (!client || !hasBase44ClientConfig()) {
    throw new Error("Coins checkout is not configured for this environment.");
  }

  return client;
}

function resolveCoinBundle(packId) {
  return coinPackCatalog[String(packId || "").trim()] || null;
}

async function requestWebBillingJson(path, options = {}) {
  if (typeof fetch !== "function") {
    throw new Error("Web checkout is unavailable in this environment.");
  }

  const startedAt = Date.now();
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId =
    controller && typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), WEB_BILLING_REQUEST_TIMEOUT_MS)
      : 0;

  logStripeWorkflowEvent("endpoint_called", {
    buttonName: options.buttonName || "coins_checkout",
    endpoint: path,
    method: options.method || "GET",
    packId: options.packId || "",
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
      buttonName: options.buttonName || "coins_checkout",
      endpoint: path,
      packId: options.packId || "",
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
      window.clearTimeout(timeoutId);
    }
  }

  const payload = await response.json().catch(() => ({}));
  logStripeWorkflowEvent("endpoint_response", {
    buttonName: options.buttonName || "coins_checkout",
    endpoint: path,
    status: response.status,
    packId: options.packId || "",
    checkout_url: payload?.checkout_url || payload?.url || "",
    elapsedMs: Date.now() - startedAt,
  });

  if (!response.ok) {
    if (typeof console !== "undefined") {
      console.error("[TALY_STRIPE_CHECKOUT] Coins checkout request failed", {
        path,
        status: response.status,
        error: String(payload?.error || "Unable to start checkout right now."),
      });
    }
    throw new Error(String(payload?.error || "Unable to start checkout right now."));
  }

  return payload;
}

function readCoinWalletState() {
  return {
    balance: 0,
    purchased: 0,
    spent: 0,
    giftsSent: 0,
    giftingStreak: 0,
    lastGiftDay: "",
    lastPack: "",
    lastGift: "",
  };
}

function createCheckoutAttemptId(prefix = "coins") {
  const randomId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  return `${prefix}-${randomId}`;
}

async function requestStoreKitViaNativeBridge(bundle) {
  if (typeof window === "undefined") {
    throw new Error("Apple In-App Purchase is only available in the TALY iPhone or iPad app.");
  }

  const requestId = `coin-pack-${bundle.packId}-${Date.now()}`;
  const payload = {
    type: "purchase_consumable",
    requestId,
    productId: bundle.appleProductId,
    packId: bundle.packId,
    coins: bundle.coins,
  };

  if (window.TALYStoreKit?.purchaseConsumable) {
    return await window.TALYStoreKit.purchaseConsumable(payload);
  }

  if (!window.webkit?.messageHandlers?.talyStoreKit) {
    throw new Error("Apple In-App Purchase is only available in the TALY iPhone or iPad app.");
  }

  return await new Promise((resolve, reject) => {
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
        reject(new Error(event.detail.message || "Apple purchase failed."));
        return;
      }

      resolve(event.detail);
    };

    timeoutId = window.setTimeout(() => {
      cleanup();
      reject(new Error("Apple purchase timed out."));
    }, 20000);

    window.addEventListener(STOREKIT_RESULT_EVENT, handleResult);
    window.webkit.messageHandlers.talyStoreKit.postMessage(payload);
  });
}

/**
 * @param {{ sessionId?: string, bundle?: { packId?: string, coins?: number, label?: string } | null, accessToken?: string }} [options]
 */
export async function getCoinWalletFromServer({ sessionId, bundle, accessToken = "" } = {}) {
  if (accessToken) {
    const path = sessionId
      ? `/api/stripe/latest-coins-purchase?action=wallet&session_id=${encodeURIComponent(sessionId)}`
      : "/api/stripe/latest-coins-purchase";
    const result = await requestWebBillingJson(path, {
      method: "GET",
      buttonName: "coins_wallet_status",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const resolvedBundle = bundle || resolveCoinBundle(result?.packId);

    return {
      ...result,
      wallet: result?.coinWallet || result?.wallet || readCoinWalletState(),
      expectedCoins: resolvedBundle?.coins || Number(result?.coinsGranted || result?.creditedAmount || 0) || 0,
    };
  }

  if (sessionId) {
    throw new Error("Authentication is required to verify TALY coin wallet state.");
  }

  const client = requireBase44Client();
  return await client.functions.invoke("getCoinWallet", {
    session_id: "",
  });
}

export async function startCoinPurchase(
  bundle,
  { userId = "", accessToken = "", legalAcceptance = null, checkoutWindow = null } = {},
) {
  const channel = getCoinPurchaseChannel();
  const auth = await resolveBillingAuthSession({ accessToken, userId });

  if (channel === "apple_iap") {
    if (legalAcceptance) {
      await recordLegalAcceptance({
        accessToken: auth.accessToken,
        payload: legalAcceptance,
      });
    }

    const client = requireBase44Client();
    const nativeResult = await requestStoreKitViaNativeBridge(bundle);
    const verification = await client.functions.invoke("verifyAppleCoinPurchase", {
      pack_id: bundle.packId,
      product_id: nativeResult.productId || nativeResult.product_id || bundle.appleProductId,
      transaction_id: nativeResult.transactionId || nativeResult.transaction_id,
      receipt_data:
        nativeResult.receiptData ||
        nativeResult.receipt_data ||
        nativeResult.appReceipt ||
        "",
    });

    return {
      channel,
      wallet: verification.wallet,
      coinsGranted: verification.coins_granted || bundle.coins,
    };
  }

  const checkout = await requestWebBillingJson("/api/stripe/checkout-coins", {
    method: "POST",
    buttonName: `coins_buy_${bundle.packId}`,
    packId: bundle.packId,
    headers: auth.authorizationHeaders,
    body: JSON.stringify({
      userId: auth.userId || userId,
      packId: bundle.packId,
      clientCheckoutId: createCheckoutAttemptId(`coins-${bundle.packId}`),
      successPath: "/coins",
      cancelPath: "/coins",
      legalAcceptance,
    }),
  });

  if (!checkout?.checkout_url && !checkout?.url) {
    throw new Error(STRIPE_CHECKOUT_MISSING_URL_MESSAGE);
  }

  const checkoutUrl = requireStripeHostedUrl(checkout.checkout_url || checkout.url, "Coins checkout");
  const sessionId = String(checkout.session_id || "").trim();

  if (typeof window !== "undefined") {
    if (sessionId) {
      try {
        window.sessionStorage.setItem(
          TALY_LAST_COIN_CHECKOUT_KEY,
          JSON.stringify({
            sessionId,
            packId: bundle.packId,
            expectedCoins: bundle.coins,
            capturedAt: new Date().toISOString(),
          }),
        );
      } catch {}
    }
    redirectToStripeHostedUrl(checkoutUrl, { pendingWindow: checkoutWindow });
  }

  return {
    channel,
    redirected: true,
    sessionId,
    checkoutUrl,
  };
}

export async function spendCoinsOnGift(giftOption, battleId, clientEventId, creatorId = "") {
  const supabase = getSupabaseClient();
  const session = supabase ? (await supabase.auth.getSession()).data.session : null;

  if (!session?.access_token) {
    throw new Error("Sign in to send gifts.");
  }

  if (!creatorId) {
    throw new Error("A creator account is required before sending gifts.");
  }

  const response = await fetch("/api/economy/gift", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      receiverId: creatorId,
      battleId: battleId || "",
      clientEventId: clientEventId || "",
      coins: giftOption.coins,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(String(payload?.error || "Unable to send the gift right now."));
  }

  return payload;
}
