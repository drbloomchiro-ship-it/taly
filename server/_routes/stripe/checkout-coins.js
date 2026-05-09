import {
  buildAbsoluteUrl,
  getCoinConfig,
  getRequestOrigin,
  getSafePublicStripeErrorMessage,
  getStripeClient,
  buildStripeIdempotencyKey,
  readJsonBody,
  resolveConfiguredPriceId,
  sendJson,
} from "../../_lib/stripe.js";
import { insertTermsAcceptance } from "../../_lib/legal.js";
import {
  isSupabaseRequestTimeoutError,
  resolveAuthenticatedUserIdFromRequest,
} from "../../_lib/supabase-admin.js";

const COIN_CHECKOUT_AUTH_TIMEOUT_MS = 6500;
const COIN_LEGAL_ACCEPTANCE_DEADLINE_MS = 300;

function getCoinCheckoutErrorStatus(error) {
  const message = String(error instanceof Error ? error.message : error || "");

  if (/unknown.*coin pack/i.test(message)) {
    return 400;
  }

  if (/not configured|live payments/i.test(message)) {
    return 503;
  }

  return 500;
}

function getCheckoutAuthOptions() {
  return {
    timeoutMs: COIN_CHECKOUT_AUTH_TIMEOUT_MS,
    maxAttempts: 1,
    retryDelayMs: 0,
  };
}

function getAuthFailureResponse(error) {
  if (isSupabaseRequestTimeoutError(error)) {
    return {
      status: 503,
      error: "Connection issue. Please try again.",
    };
  }

  return {
    status: 401,
    error: "Authentication is required to start coins checkout.",
  };
}

function withLegalAcceptanceDeadline(promise) {
  let timeoutId;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error("legal_acceptance_deferred_timeout"));
    }, COIN_LEGAL_ACCEPTANCE_DEADLINE_MS);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId);
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  const requestStartedAt = Date.now();
  const timing = {};

  try {
    const bodyStartedAt = Date.now();
    const body = await readJsonBody(req);
    timing.bodyMs = Date.now() - bodyStartedAt;
    const pack = getCoinConfig(body?.packId);
    const origin = getRequestOrigin(req);
    const legalAcceptancePayload = body?.legalAcceptance && typeof body.legalAcceptance === "object" ? body.legalAcceptance : null;
    let authenticatedUserId = "";

    try {
      const authStartedAt = Date.now();
      authenticatedUserId = await resolveAuthenticatedUserIdFromRequest(req, getCheckoutAuthOptions());
      timing.authMs = Date.now() - authStartedAt;
    } catch (error) {
      const authFailure = getAuthFailureResponse(error);
      sendJson(res, authFailure.status, { error: authFailure.error });
      return;
    }

    const clientUserId = String(body?.userId || body?.user_id || "").trim();
    const clientCheckoutId = String(body?.clientCheckoutId || body?.client_checkout_id || "").trim();
    if (clientUserId && clientUserId !== authenticatedUserId) {
      sendJson(res, 403, { error: "Coins checkout user does not match the authenticated TALY account." });
      return;
    }

    const userId = authenticatedUserId;
    const stripe = getStripeClient();
    let acceptanceMetadata = {
      acceptance_record_status: legalAcceptancePayload ? "pending" : "missing_client_payload",
    };

    if (!userId) {
      throw new Error("A TALY user id is required to start coins checkout.");
    }
    const priceId = resolveConfiguredPriceId(pack.lookupKeys);
    console.info("[TALY_STRIPE_WORKFLOW] Coins checkout endpoint called", {
      endpoint: "/api/stripe/checkout-coins",
      packId: pack.packId,
      coins: pack.coins,
      hasConfiguredPrice: Boolean(priceId),
      hasAuthUser: Boolean(userId),
      timing,
    });

    const legalAcceptancePromise = legalAcceptancePayload
      ? withLegalAcceptanceDeadline(
          insertTermsAcceptance(req, legalAcceptancePayload, {
            origin,
            actor: {
              user_id: userId,
              email: legalAcceptancePayload?.email || "",
            },
            skipAuthResolve: true,
          }),
        )
      : Promise.resolve(null);

    const buildCoinMetadata = (metadata = acceptanceMetadata) => ({
      product_type: "coins",
      userId,
      user_id: userId,
      taly_user_id: userId,
      pack_id: pack.packId,
      coins: String(pack.coins),
      ...metadata,
    });

    const createCheckoutSession = (coinMetadata) =>
      stripe.checkout.sessions.create(
        {
          mode: "payment",
          success_url: buildAbsoluteUrl(origin, "/coins", {
            success: true,
            session_id: "{CHECKOUT_SESSION_ID}",
          }),
          cancel_url: buildAbsoluteUrl(origin, "/coins", {
            canceled: true,
          }),
          line_items: priceId
            ? [{ price: priceId, quantity: 1 }]
            : [
                {
                  quantity: 1,
                  price_data: {
                    currency: "usd",
                    unit_amount: pack.unitAmount,
                    product_data: {
                      name: pack.title,
                      description: `${pack.coins.toLocaleString("en-US")} TALY coins`,
                    },
                  },
                },
              ],
          metadata: coinMetadata,
          payment_intent_data: {
            metadata: coinMetadata,
          },
          client_reference_id: userId,
        },
        {
          idempotencyKey: buildStripeIdempotencyKey("coins-checkout", [userId, pack.packId, priceId || pack.unitAmount], clientCheckoutId),
        },
      );

    let checkoutSession = null;
    try {
      const legalStartedAt = Date.now();
      const acceptanceResult = await legalAcceptancePromise;
      timing.legalAcceptanceMs = legalAcceptancePayload ? Date.now() - legalStartedAt : 0;
      if (acceptanceResult?.acceptance?.id) {
        acceptanceMetadata = {
          acceptance_record_status: "recorded",
          acceptance_id: String(acceptanceResult.acceptance.id || "").trim(),
          terms_version: String(acceptanceResult.acceptance.terms_version || "").trim(),
          privacy_version: String(acceptanceResult.acceptance.privacy_version || "").trim(),
        };
      }
    } catch (error) {
      timing.legalAcceptanceMs = timing.legalAcceptanceMs || COIN_LEGAL_ACCEPTANCE_DEADLINE_MS;
      acceptanceMetadata = {
        acceptance_record_status: legalAcceptancePayload ? "deferred" : "missing_client_payload",
        acceptance_error: String(error instanceof Error ? error.message : "unknown_error").slice(0, 180),
      };
      console.warn("[TALY_STRIPE_CHECKOUT] Deferred coins legal acceptance record", {
        userId,
        packId: pack.packId,
        error: acceptanceMetadata.acceptance_error,
      });
    }

    const stripeStartedAt = Date.now();
    checkoutSession = await createCheckoutSession(buildCoinMetadata(acceptanceMetadata));
    timing.stripeCheckoutSessionCreateMs = Date.now() - stripeStartedAt;
    timing.totalMs = Date.now() - requestStartedAt;
    console.info("[TALY_STRIPE_CHECKOUT] Created coins checkout session", {
      sessionId: checkoutSession.id,
      packId: pack.packId,
      coins: pack.coins,
      hasUserId: Boolean(userId),
      hasStripeUrl: Boolean(checkoutSession.url),
      timing,
    });

    sendJson(res, 200, {
      session_id: checkoutSession.id,
      checkout_url: checkoutSession.url,
    });
  } catch (error) {
    const status = getCoinCheckoutErrorStatus(error);
    const message = getSafePublicStripeErrorMessage(error, "Unable to start coins checkout right now.");

    console.error("[TALY_STRIPE_CHECKOUT] Coins checkout failed", {
      status,
      error: message,
      timing: {
        ...timing,
        totalMs: Date.now() - requestStartedAt,
      },
    });

    sendJson(res, status, {
      error: message,
    });
  }
}
