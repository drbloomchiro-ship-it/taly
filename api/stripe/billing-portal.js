import {
  getSafePublicStripeErrorMessage,
  getRequestOrigin,
  getStripeClient,
  normalizeInternalPath,
  readJsonBody,
  sendJson,
} from "../../server/_lib/stripe.js";
import {
  loadUserAppStateAdmin,
  resolveAuthenticatedUserIdFromRequest,
  sanitizeBillingState,
} from "../../server/_lib/supabase-admin.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const origin = getRequestOrigin(req);
    const returnPath = normalizeInternalPath(body?.returnPath, "/");
    let userId = "";

    try {
      userId = await resolveAuthenticatedUserIdFromRequest(req);
    } catch {
      sendJson(res, 401, { error: "Authentication is required to manage billing." });
      return;
    }

    const stripe = getStripeClient();
    const appState = await loadUserAppStateAdmin(userId);
    const billingState = sanitizeBillingState(appState?.billing_state);
    const customerId = String(billingState.stripeCustomerId || "").trim();

    if (!customerId) {
      sendJson(res, 400, { error: "No Stripe customer is linked to this TALY account yet." });
      return;
    }

    console.info("[TALY_STRIPE_WORKFLOW] Billing portal endpoint called", {
      endpoint: "/api/stripe/billing-portal",
      hasCustomerId: Boolean(customerId),
      hasAuthUser: Boolean(userId),
    });
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}${returnPath}`,
    });

    console.info("[TALY_STRIPE_WORKFLOW] Billing portal endpoint response", {
      endpoint: "/api/stripe/billing-portal",
      hasStripeUrl: Boolean(portalSession.url),
    });
    sendJson(res, 200, {
      url: portalSession.url,
    });
  } catch (error) {
    console.error("[TALY_STRIPE_BILLING] Failed to create billing portal session", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    sendJson(res, 500, {
      error: getSafePublicStripeErrorMessage(error, "Unable to open TALY billing management."),
    });
  }
}
