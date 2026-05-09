import {
  getCheckoutSessionWithDetails,
  getRequestOrigin,
  getSafePublicStripeErrorMessage,
  getStripeClient,
  sendJson,
} from "../../server/_lib/stripe.js";
import {
  getSupabaseAdminClient,
  getSupabaseUserScopedClientFromRequest,
  resolveAuthenticatedUserIdFromRequest,
  sanitizeCoinWalletState,
} from "../../server/_lib/supabase-admin.js";

function isAuthError(error) {
  return /supabase access token|authenticated taly user|auth verification/i.test(
    error instanceof Error ? error.message : String(error || ""),
  );
}

export function resolveCoinWalletSessionUserId(session) {
  return String(
    session?.metadata?.userId ||
      session?.metadata?.user_id ||
      session?.client_reference_id ||
      session?.payment_intent?.metadata?.userId ||
      session?.payment_intent?.metadata?.user_id ||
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
    const action = String(url.searchParams.get("action") || "").trim().toLowerCase();

    if (action === "wallet") {
      const sessionId = String(url.searchParams.get("session_id") || "").trim();

      if (!sessionId) {
        sendJson(res, 400, { error: "Missing checkout session id." });
        return;
      }

      let authenticatedUserId = "";
      try {
        authenticatedUserId = await resolveAuthenticatedUserIdFromRequest(req);
      } catch {
        sendJson(res, 401, { error: "Authentication is required to verify coin wallet state." });
        return;
      }

      const stripe = getStripeClient();
      const { session, lineItems } = await getCheckoutSessionWithDetails(stripe, sessionId);
      const linkedUserId = resolveCoinWalletSessionUserId(session);

      if (session.mode !== "payment") {
        sendJson(res, 400, { error: "Session is not a coin purchase." });
        return;
      }

      if (!linkedUserId || linkedUserId !== authenticatedUserId) {
        sendJson(res, 403, { error: "Coin checkout session does not match the authenticated TALY account." });
        return;
      }

      const coinsGranted = Number(
        session.metadata?.coins ||
          session.metadata?.coin_count ||
          lineItems?.[0]?.description?.replace(/[^\d]/g, "") ||
          0,
      );

      sendJson(res, 200, {
        session_id: session.id,
        payment_status: session.payment_status || session.status || "",
        packId: String(session.metadata?.pack_id || ""),
        coinsGranted,
      });
      return;
    }

    const resolvedUserId = await resolveAuthenticatedUserIdFromRequest(req);
    let supabase;
    try {
      supabase = getSupabaseAdminClient();
    } catch {
      supabase = getSupabaseUserScopedClientFromRequest(req);
    }

    const [{ data: appStateRow, error: appStateError }, { data: paymentRows, error: paymentsError }] =
      await Promise.all([
        supabase
          .from("user_app_state")
          .select("coin_wallet")
          .eq("user_id", resolvedUserId)
          .maybeSingle(),
        supabase
          .from("payments")
          .select("id,user_id,stripe_session_id,amount,type,metadata,created_at")
          .eq("user_id", resolvedUserId)
          .eq("type", "coins")
          .order("created_at", { ascending: false })
          .limit(1),
      ]);

    if (appStateError) {
      throw appStateError;
    }

    if (paymentsError) {
      throw paymentsError;
    }

    const latestCoinsPayment = Array.isArray(paymentRows) && paymentRows.length > 0 ? paymentRows[0] : null;
    const paymentMetadata =
      latestCoinsPayment?.metadata && typeof latestCoinsPayment.metadata === "object"
        ? latestCoinsPayment.metadata
        : {};
    const coinWallet = sanitizeCoinWalletState(appStateRow?.coin_wallet);

    sendJson(res, 200, {
      resolvedUserId,
      coinWallet,
      latestCoinsPayment,
      latestPaymentId: latestCoinsPayment?.id || "",
      latestStripeSessionId: latestCoinsPayment?.stripe_session_id || "",
      latestProcessedStatus: latestCoinsPayment ? "processed" : "not_processed",
      paymentBelongsToCurrentUser: Boolean(
        latestCoinsPayment && String(latestCoinsPayment.user_id || "") === resolvedUserId,
      ),
      creditedAmount: Number(paymentMetadata?.coins || paymentMetadata?.creditedAmount || 0) || 0,
    });
  } catch (error) {
    sendJson(res, isAuthError(error) ? 401 : 500, {
      error: isAuthError(error)
        ? "Sign in is required to load the latest TALY coins purchase."
        : getSafePublicStripeErrorMessage(error, "Unable to load the latest TALY coins purchase."),
    });
  }
}
