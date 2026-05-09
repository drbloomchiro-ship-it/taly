import {
  derivePlanFromStripeSubscription,
  getCheckoutSessionWithDetails,
  getRequestOrigin,
  getSafePublicStripeErrorMessage,
  getStripeClient,
  sendJson,
} from "../../server/_lib/stripe.js";
import { resolveAuthenticatedUserIdFromRequest } from "../../server/_lib/supabase-admin.js";

export function resolveSubscriptionSnapshotUserId(session, subscription) {
  return String(
    session?.metadata?.user_id ||
      session?.metadata?.userId ||
      session?.client_reference_id ||
      subscription?.metadata?.user_id ||
      subscription?.metadata?.userId ||
      subscription?.metadata?.taly_user_id ||
      "",
  ).trim();
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const origin = getRequestOrigin(req);
    const url = new URL(req.url, origin);
    let authenticatedUserId = "";
    try {
      authenticatedUserId = await resolveAuthenticatedUserIdFromRequest(req);
    } catch {
      sendJson(res, 401, { error: "Authentication is required to verify subscription status." });
      return;
    }

    const sessionId = String(url.searchParams.get("session_id") || "").trim();

    if (!sessionId) {
      sendJson(res, 400, { error: "Missing checkout session id." });
      return;
    }

    const stripe = getStripeClient();
    const { session } = await getCheckoutSessionWithDetails(stripe, sessionId);
    const subscription =
      typeof session.subscription === "string"
        ? await stripe.subscriptions.retrieve(session.subscription)
        : session.subscription;

    if (!subscription) {
      sendJson(res, 404, { error: "Subscription not found for this checkout session." });
      return;
    }

    const linkedUserId = resolveSubscriptionSnapshotUserId(session, subscription);
    if (!linkedUserId || linkedUserId !== authenticatedUserId) {
      sendJson(res, 403, { error: "Checkout session does not match the authenticated TALY account." });
      return;
    }

    const plan = derivePlanFromStripeSubscription(session, subscription);

    sendJson(res, 200, {
      subscription: {
        planName: plan.displayName,
        subscriptionTier: plan.displayName,
        billingStatus: subscription.status || "active",
        subscriptionStatus: subscription.status || "active",
        billingProvider: "stripe",
        currentPeriodEnd: subscription.current_period_end
          ? new Date(subscription.current_period_end * 1000).toISOString()
          : "",
        cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
        stripeCustomerId:
          typeof session.customer === "string" ? session.customer : String(session.customer?.id || ""),
        stripeSubscriptionId: subscription.id,
        subscriptionBillingInterval: plan.billingInterval,
        subscriptionVerifiedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    sendJson(res, 500, {
      error: getSafePublicStripeErrorMessage(error, "Unable to verify TALY subscription status."),
    });
  }
}
