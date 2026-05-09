import {
  getSafePublicStripeErrorMessage,
  getStripeClient,
  getRequestOrigin,
  buildStripeIdempotencyKey,
  readJsonBody,
  sendJson,
} from "../../_lib/stripe.js";
import { insertTermsAcceptance } from "../../_lib/legal.js";
import {
  isSupabaseRequestTimeoutError,
  loadUserAppStateAdmin,
  resolveAuthenticatedUserFromRequest,
  sanitizeBillingState,
} from "../../_lib/supabase-admin.js";
import { getPlanBillingDefinition, resolveServerPlanPriceId } from "../../../lib/billing/plan-config.js";

const PLAN_CHECKOUT_AUTH_TIMEOUT_MS = 20_000;
const PLAN_CUSTOMER_STATE_DEADLINE_MS = 250;
const PLAN_LEGAL_ACCEPTANCE_DEADLINE_MS = 300;

function normalizeBillingInterval(value = "monthly") {
  return value === "annual" ? "annual" : "monthly";
}

function buildCheckoutUrl(origin, path, params = {}) {
  const url = new URL(path, `${origin}/`);

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") {
      return;
    }

    url.searchParams.set(key, String(value));
  });

  return url.toString();
}

function getAllowedPlanPriceIds() {
  return new Set(
    ["pro", "elite"].flatMap((planKey) => [
      resolveServerPlanPriceId(planKey, "monthly"),
      resolveServerPlanPriceId(planKey, "annual"),
    ]).filter(Boolean),
  );
}

function getCustomerEmail(body = {}) {
  return String(
    body?.customerEmail ||
      body?.email ||
      body?.userEmail ||
      body?.legalAcceptance?.email ||
      "",
  )
    .trim()
    .toLowerCase();
}

export function getCheckoutAuthOptions() {
  return {
    timeoutMs: PLAN_CHECKOUT_AUTH_TIMEOUT_MS,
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
    error: "Authentication is required to start plan checkout.",
  };
}

function getErrorSummary(error) {
  return String(error instanceof Error ? error.message : error || "unknown_error").slice(0, 180);
}

function createDeadlineError(label, timeoutMs) {
  return new Error(`${label} timed out after ${timeoutMs}ms.`);
}

async function loadCheckoutBillingState(userId) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller
    ? setTimeout(() => {
        controller.abort(createDeadlineError("plan checkout billing state lookup", PLAN_CUSTOMER_STATE_DEADLINE_MS));
      }, PLAN_CUSTOMER_STATE_DEADLINE_MS)
    : null;

  try {
    const appState = await loadUserAppStateAdmin(userId, {
      signal: controller?.signal,
    });
    return {
      billingState: sanitizeBillingState(appState?.billing_state),
      source: appState ? "user_app_state" : "empty",
    };
  } catch (error) {
    console.warn("[TALY_STRIPE_CHECKOUT] Continuing without stored Stripe customer", {
      userId,
      error: getErrorSummary(error),
    });
    return {
      billingState: sanitizeBillingState(null),
      source: "unavailable",
    };
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

function withLegalAcceptanceDeadline(promise) {
  let timeoutId;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error("legal_acceptance_deferred_timeout"));
    }, PLAN_LEGAL_ACCEPTANCE_DEADLINE_MS);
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
    const planKey = String(body?.planKey || body?.plan || "").trim().toLowerCase();
    const billingInterval = normalizeBillingInterval(body?.billingInterval);
    const plan = getPlanBillingDefinition(planKey);
    const origin = getRequestOrigin(req);
    let authUser = null;

    try {
      const authStartedAt = Date.now();
      authUser = await resolveAuthenticatedUserFromRequest(req, getCheckoutAuthOptions());
      timing.authMs = Date.now() - authStartedAt;
    } catch (error) {
      const authFailure = getAuthFailureResponse(error);
      sendJson(res, authFailure.status, { error: authFailure.error });
      return;
    }

    if (!["pro", "elite"].includes(plan.key)) {
      sendJson(res, 400, { error: "Unknown TALY subscription plan." });
      return;
    }

    const clientUserId = String(body?.userId || body?.user_id || "").trim();
    const clientEmail = getCustomerEmail(body);
    const clientCheckoutId = String(body?.clientCheckoutId || body?.client_checkout_id || "").trim();
    const authenticatedEmail = String(authUser?.email || "").trim().toLowerCase();

    if (clientUserId && clientUserId !== authUser.id) {
      sendJson(res, 403, { error: "Checkout user does not match the authenticated TALY account." });
      return;
    }

    if (clientEmail && authenticatedEmail && clientEmail !== authenticatedEmail) {
      sendJson(res, 403, { error: "Checkout email does not match the authenticated TALY account." });
      return;
    }

    const clientPriceId = String(body?.priceId || "").trim();
    const resolvedPriceId = resolveServerPlanPriceId(plan.key, billingInterval);
    const allowedPriceIds = getAllowedPlanPriceIds();
    const finalPriceId = resolvedPriceId || clientPriceId;

    if (!finalPriceId || !allowedPriceIds.has(finalPriceId)) {
      console.error("[TALY_STRIPE_CHECKOUT] Missing or invalid price configuration", {
        planKey: plan.key,
        billingInterval,
        hasClientPriceId: Boolean(clientPriceId),
        hasResolvedPriceId: Boolean(resolvedPriceId),
      });
      sendJson(res, 500, { error: "Plan billing is unavailable right now." });
      return;
    }

    const stripe = getStripeClient();
    const stateStartedAt = Date.now();
    const checkoutCustomerState = await loadCheckoutBillingState(authUser.id);
    timing.customerStateMs = Date.now() - stateStartedAt;
    const checkoutCustomerId = String(checkoutCustomerState.billingState.stripeCustomerId || "").trim();
    const legalAcceptancePayload =
      body?.legalAcceptance && typeof body.legalAcceptance === "object" ? body.legalAcceptance : null;
    let acceptanceMetadata = {
      acceptance_record_status: legalAcceptancePayload ? "pending" : "not_required",
    };

    if (legalAcceptancePayload) {
      try {
        const legalStartedAt = Date.now();
        const acceptanceResult = await withLegalAcceptanceDeadline(
          insertTermsAcceptance(req, legalAcceptancePayload, {
            origin,
            actor: {
              user_id: authUser.id,
              email: authenticatedEmail,
            },
            skipAuthResolve: true,
          }),
        );
        timing.legalAcceptanceMs = Date.now() - legalStartedAt;
        acceptanceMetadata = {
          acceptance_record_status: "recorded",
          acceptance_id: String(acceptanceResult?.acceptance?.id || "").trim(),
          terms_version: String(acceptanceResult?.acceptance?.terms_version || "").trim(),
          privacy_version: String(acceptanceResult?.acceptance?.privacy_version || "").trim(),
        };
      } catch (error) {
        timing.legalAcceptanceMs = timing.legalAcceptanceMs || PLAN_LEGAL_ACCEPTANCE_DEADLINE_MS;
        acceptanceMetadata = {
          acceptance_record_status: "deferred",
          acceptance_error: String(error instanceof Error ? error.message : "unknown_error").slice(0, 180),
        };
        console.warn("[TALY_STRIPE_CHECKOUT] Deferred subscription legal acceptance record", {
          userId: authUser.id,
          planKey: plan.key,
          billingInterval,
          error: acceptanceMetadata.acceptance_error,
        });
      }
    }

    const userId = authUser.id;
    const customerEmail = authenticatedEmail;

    const metadata = {
      product_type: "plan",
      plan: plan.key,
      plan_key: plan.key,
      billing_interval: billingInterval,
      user_id: userId,
      taly_user_id: userId,
      ...acceptanceMetadata,
    };

    console.info("[TALY_STRIPE_WORKFLOW] Plan checkout endpoint called", {
      endpoint: "/api/stripe/create-checkout-session",
      planKey: plan.key,
      billingInterval,
      hasPriceId: Boolean(finalPriceId),
      hasCustomerId: Boolean(checkoutCustomerId),
      customerStateSource: checkoutCustomerState.source,
      hasAuthUser: Boolean(userId),
      timing,
    });
    const sessionCreateParams = {
      mode: "subscription",
      line_items: [{ price: finalPriceId, quantity: 1 }],
      success_url: buildCheckoutUrl(origin, "/billing/success", {
        session_id: "{CHECKOUT_SESSION_ID}",
        plan_checkout: "success",
      }),
      cancel_url: buildCheckoutUrl(origin, "/plans", {
        plan_checkout: "cancel",
      }),
      billing_address_collection: "auto",
      client_reference_id: userId || undefined,
      metadata,
      subscription_data: {
        metadata,
      },
    };

    if (checkoutCustomerId) {
      sessionCreateParams.customer = checkoutCustomerId;
    } else if (customerEmail) {
      sessionCreateParams.customer_email = customerEmail;
    }

    const stripeStartedAt = Date.now();
    const session = await stripe.checkout.sessions.create(sessionCreateParams, {
      idempotencyKey: buildStripeIdempotencyKey(
        "plan-checkout",
        [userId, plan.key, billingInterval, finalPriceId],
        clientCheckoutId,
      ),
    });
    timing.stripeCheckoutSessionCreateMs = Date.now() - stripeStartedAt;
    timing.totalMs = Date.now() - requestStartedAt;

    console.info("[TALY_STRIPE_CHECKOUT] Created subscription checkout session", {
      sessionId: session.id,
      planKey: plan.key,
      billingInterval,
      hasCustomerId: Boolean(checkoutCustomerId || session.customer),
      hasCustomerEmail: Boolean(customerEmail),
      customerStateSource: checkoutCustomerState.source,
      hasUserId: Boolean(userId),
      hasStripeUrl: Boolean(session.url),
      timing,
    });

    sendJson(res, 200, {
      url: session.url,
      session_id: session.id,
    });
  } catch (error) {
    console.error("[TALY_STRIPE_CHECKOUT] Failed to create subscription checkout session", {
      error: error instanceof Error ? error.message : "unknown_error",
      timing: {
        ...timing,
        totalMs: Date.now() - requestStartedAt,
      },
    });
    sendJson(res, 500, {
      error: getSafePublicStripeErrorMessage(error, "Unable to start secure checkout right now."),
    });
  }
}
