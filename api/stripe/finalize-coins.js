import {
  getCoinConfig,
  getRequestSearchParams,
  getSafePublicStripeErrorMessage,
  getStripeClient,
  sendJson,
} from "../../server/_lib/stripe.js";
import {
  ensurePublicUserRowForScopedClient,
  getSupabaseUserScopedClientFromRequest,
  resolveAuthenticatedUserIdFromRequest,
  sanitizeCoinWalletState,
} from "../../server/_lib/supabase-admin.js";

function normalizeCoinsFromSession(session) {
  const metadataCoins = Number(session?.metadata?.coins || 0);

  if (Number.isFinite(metadataCoins) && metadataCoins > 0) {
    return metadataCoins;
  }

  try {
    return getCoinConfig(session?.metadata?.pack_id).coins;
  } catch {
    return 0;
  }
}

function resolveCoinsUserId(session, paymentIntent = null) {
  return String(
    session?.metadata?.userId ||
      session?.client_reference_id ||
      paymentIntent?.metadata?.userId ||
      paymentIntent?.metadata?.user_id ||
      "",
  ).trim();
}

export function buildFinalizedCoinWallet({
  currentWallet,
  creditedCoins,
  shouldCreditWallet,
  packTitle = "",
}) {
  const wallet = sanitizeCoinWalletState(currentWallet);
  const coinsToCredit = Number.isFinite(Number(creditedCoins)) ? Number(creditedCoins) : 0;

  if (!shouldCreditWallet || coinsToCredit <= 0) {
    return wallet;
  }

  return {
    ...wallet,
    balance: wallet.balance + coinsToCredit,
    purchased: wallet.purchased + coinsToCredit,
    lastPack: packTitle || `${coinsToCredit.toLocaleString("en-US")} TALY coins`,
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const resolvedUserId = await resolveAuthenticatedUserIdFromRequest(req);
    const supabase = getSupabaseUserScopedClientFromRequest(req);
    const stripe = getStripeClient();
    const searchParams = getRequestSearchParams(req);
    const sessionId = String(req.body?.sessionId || searchParams.get("session_id") || "").trim();

    if (!sessionId) {
      throw new Error("A Stripe checkout session id is required to finalize coins.");
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["payment_intent"],
    });

    const paymentIntent =
      session?.payment_intent && typeof session.payment_intent === "object"
        ? session.payment_intent
        : null;
    const linkedUserId = resolveCoinsUserId(session, paymentIntent);

    if (!linkedUserId) {
      throw new Error("Stripe checkout session is missing the TALY user linkage.");
    }

    if (linkedUserId !== resolvedUserId) {
      throw new Error("Stripe checkout session belongs to a different TALY user.");
    }

    if (String(session?.payment_status || "").trim().toLowerCase() !== "paid") {
      throw new Error("Stripe checkout session has not completed payment.");
    }

    await ensurePublicUserRowForScopedClient(supabase, resolvedUserId);

    const paymentIntentId = String(
      paymentIntent?.id || (typeof session?.payment_intent === "string" ? session.payment_intent : ""),
    ).trim();
    const existingPaymentQuery = supabase
      .from("payments")
      .select("id,user_id,stripe_session_id,amount,type,metadata,created_at")
      .eq("type", "coins")
      .eq("user_id", resolvedUserId)
      .eq("stripe_session_id", session.id)
      .maybeSingle();

    const existingPaymentByIntentQuery = paymentIntentId
      ? supabase
          .from("payments")
          .select("id,user_id,stripe_session_id,amount,type,metadata,created_at")
          .eq("type", "coins")
          .eq("user_id", resolvedUserId)
          .eq("metadata->>paymentIntentId", paymentIntentId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null });

    const [{ data: existingPayment, error: existingPaymentError }, { data: existingPaymentByIntent, error: existingByIntentError }] =
      await Promise.all([existingPaymentQuery, existingPaymentByIntentQuery]);

    if (existingPaymentError) {
      throw existingPaymentError;
    }

    if (existingByIntentError) {
      throw existingByIntentError;
    }

    const persistedPayment = existingPayment || existingPaymentByIntent || null;
    const creditedCoins = normalizeCoinsFromSession(session);

    let paymentRow = persistedPayment;
    let paymentInsertedForThisRequest = false;
    if (!paymentRow) {
      const { data: insertedPayment, error: insertPaymentError } = await supabase
        .from("payments")
        .insert({
          user_id: resolvedUserId,
          stripe_session_id: session.id,
          amount: Number.isFinite(Number(session?.amount_total)) ? Number(session.amount_total) : 0,
          type: "coins",
          metadata: {
            productType: "coins",
            packId: String(session?.metadata?.pack_id || "").trim(),
            coins: String(session?.metadata?.coins || creditedCoins || "").trim(),
            paymentIntentId,
            currency: String(session?.currency || "usd").trim().toLowerCase(),
          },
        })
        .select("id,user_id,stripe_session_id,amount,type,metadata,created_at")
        .single();

      if (insertPaymentError) {
        if (String(insertPaymentError?.code || "").trim() === "23505") {
          const { data: duplicatePayment, error: duplicateSelectError } = await supabase
            .from("payments")
            .select("id,user_id,stripe_session_id,amount,type,metadata,created_at")
            .eq("type", "coins")
            .eq("user_id", resolvedUserId)
            .eq("stripe_session_id", session.id)
            .maybeSingle();

          if (duplicateSelectError) {
            throw duplicateSelectError;
          }

          paymentRow = duplicatePayment || null;
        } else {
          throw insertPaymentError;
        }
      } else {
        paymentRow = insertedPayment || null;
        paymentInsertedForThisRequest = Boolean(paymentRow);
      }
    }

    const { data: existingAppState, error: existingAppStateError } = await supabase
      .from("user_app_state")
      .select("coin_wallet")
      .eq("user_id", resolvedUserId)
      .maybeSingle();

    if (existingAppStateError) {
      throw existingAppStateError;
    }

    const currentWallet = sanitizeCoinWalletState(existingAppState?.coin_wallet);
    const expectedPurchased = Number(paymentRow?.metadata?.coins || creditedCoins || 0);
    const shouldCreditWallet = paymentInsertedForThisRequest;

    let finalWallet = currentWallet;
    if (shouldCreditWallet) {
      const nextWallet = buildFinalizedCoinWallet({
        currentWallet,
        creditedCoins,
        shouldCreditWallet,
        packTitle: (() => {
          try {
            return getCoinConfig(session?.metadata?.pack_id).title;
          } catch {
            return "";
          }
        })(),
      });

      const { error: upsertAppStateError } = await supabase.from("user_app_state").upsert(
        {
          user_id: resolvedUserId,
          coin_wallet: nextWallet,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

      if (upsertAppStateError) {
        throw upsertAppStateError;
      }

      const { data: finalAppState, error: finalAppStateError } = await supabase
        .from("user_app_state")
        .select("coin_wallet")
        .eq("user_id", resolvedUserId)
        .single();

      if (finalAppStateError) {
        throw finalAppStateError;
      }

      finalWallet = sanitizeCoinWalletState(finalAppState?.coin_wallet);

      if (Number(finalWallet.balance || 0) < Number(nextWallet.balance || 0)) {
        throw new Error("Persisted TALY coin wallet did not update to the expected balance.");
      }
    }

    sendJson(res, 200, {
      resolvedUserId,
      latestCoinsPayment: paymentRow,
      latestPaymentId: paymentRow?.id || "",
      latestStripeSessionId: paymentRow?.stripe_session_id || session.id,
      latestProcessedStatus: paymentRow ? "processed" : "not_processed",
      paymentBelongsToCurrentUser: Boolean(paymentRow && String(paymentRow.user_id || "") === resolvedUserId),
      creditedAmount: Number(paymentRow?.metadata?.coins || creditedCoins || 0),
      coinWallet: finalWallet,
    });
  } catch (error) {
    sendJson(res, 500, {
      error: getSafePublicStripeErrorMessage(error, "Unable to finalize TALY coins."),
    });
  }
}
