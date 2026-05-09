import {
  derivePlanFromStripeSubscription,
  getCoinConfig,
  getStripeClient,
  sendJson,
} from "../../_lib/stripe.js";
import {
  insertCreatorPayoutAuditLogAdmin,
  insertPaymentRecordAdmin,
  getSupabaseAdminClient,
  isMissingSupabaseResource,
  loadUserAppStateAdmin,
  persistCoinWalletAdmin,
  sanitizeBillingState,
  sanitizeCoinWalletState,
  upsertUserAppStateAdmin,
} from "../../_lib/supabase-admin.js";
import {
  buildSafeCreatorMonetizationState,
  derivePayoutStatus,
} from "../../_lib/creator-connect.js";
import { applyCoinPurchase, saveStripeAccountForUser } from "../../_lib/economy.js";
import { sendMonitoringAlert } from "../../_lib/monitoring-alerts.js";

export const config = {
  api: {
    bodyParser: false,
  },
};

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on("end", () => {
      resolve(Buffer.concat(chunks));
    });
    req.on("error", reject);
  });
}

function getWebhookSecrets() {
  return [
    process.env.STRIPE_WEBHOOK_SECRET,
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
  ]
    .map((secret) => String(secret || "").trim())
    .filter(Boolean);
}

function constructWebhookEvent(stripe, rawBody, signature) {
  const webhookSecrets = getWebhookSecrets();
  if (webhookSecrets.length === 0) {
    throw new Error("Stripe webhook signing is not configured on this deployment.");
  }

  let lastError;
  for (const webhookSecret of webhookSecrets) {
    try {
      return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("Stripe webhook signature could not be verified.");
}

function logWebhook(level, message, payload = {}) {
  const logger = level === "error" ? console.error : console.info;
  logger(`[TALY_STRIPE_WEBHOOK] ${message}`, payload);
}

function getRedactedId(value = "") {
  const normalized = String(value || "").trim();
  if (!normalized) {
    return "";
  }

  return `${normalized.slice(0, 8)}...${normalized.slice(-4)}`;
}

function describeWebhookError(error) {
  if (error instanceof Error) {
    return error.message || "Webhook handling failed.";
  }

  if (error && typeof error === "object") {
    const message = String(error.message || error.details || error.hint || "").trim();
    if (message) {
      return message;
    }

    try {
      return JSON.stringify(error);
    } catch {
      return "Webhook handling failed.";
    }
  }

  return String(error || "Webhook handling failed.");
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

function inferCoinMetadataFromPaymentIntent(paymentIntent) {
  const metadata = paymentIntent?.metadata && typeof paymentIntent.metadata === "object"
    ? paymentIntent.metadata
    : {};
  const paymentAmount = Number(
    Number.isFinite(Number(paymentIntent?.amount_received)) && Number(paymentIntent.amount_received) > 0
      ? Number(paymentIntent.amount_received)
      : Number(paymentIntent?.amount || 0),
  );

  const directCoins = Number(metadata?.coins || 0);
  if (Number.isFinite(directCoins) && directCoins > 0) {
    return {
      packId: String(metadata?.pack_id || "").trim(),
      coins: directCoins,
    };
  }

  const fallbackPack = [
    "coins_100",
    "coins_500",
    "coins_1000",
    "coins_2200",
    "coins_5000",
    "coins_10000",
  ]
    .map((packId) => {
      try {
        return getCoinConfig(packId);
      } catch {
        return null;
      }
    })
    .find((pack) => pack && Number(pack.unitAmount) === paymentAmount);

  return {
    packId: fallbackPack?.packId || String(metadata?.pack_id || "").trim(),
    coins: Number(fallbackPack?.coins || 0),
  };
}

function normalizeCoinsFromSession(session) {
  const metadataCoins = Number(session?.metadata?.coins || 0);

  if (Number.isFinite(metadataCoins) && metadataCoins > 0) {
    return metadataCoins;
  }

  try {
    const configuredPack = getCoinConfig(session?.metadata?.pack_id);
    return configuredPack.coins;
  } catch {
    return 0;
  }
}

function getStripeObjectId(value) {
  return typeof value === "string" ? value : String(value?.id || "").trim();
}

function normalizeStripeEventCreated(value) {
  const eventCreated = Number(value);
  return Number.isFinite(eventCreated) && eventCreated > 0 ? Math.floor(eventCreated) : 0;
}

function hasMatchingBillingObjectIdentifier(existingMarker, incomingMarker) {
  const existingSubscriptionId = String(existingMarker?.stripeSubscriptionId || "").trim();
  const incomingSubscriptionId = String(incomingMarker?.stripeSubscriptionId || "").trim();
  const existingCustomerId = String(existingMarker?.stripeCustomerId || "").trim();
  const incomingCustomerId = String(incomingMarker?.stripeCustomerId || "").trim();
  const existingBillingObjectId = String(existingMarker?.billingObjectId || "").trim();
  const incomingBillingObjectId = String(incomingMarker?.billingObjectId || "").trim();

  return Boolean(
    (existingSubscriptionId && existingSubscriptionId === incomingSubscriptionId) ||
      (existingCustomerId && existingCustomerId === incomingCustomerId) ||
      (existingBillingObjectId && existingBillingObjectId === incomingBillingObjectId),
  );
}

export function buildBillingLifecycleFreshnessMarker({
  eventCreated = 0,
  eventId = "",
  eventType = "",
  subscription = null,
  stripeCustomerId = "",
  stripeSubscriptionId = "",
} = {}) {
  const resolvedSubscriptionId = getStripeObjectId(stripeSubscriptionId) || getStripeObjectId(subscription);
  const resolvedCustomerId = getStripeObjectId(stripeCustomerId) || getStripeObjectId(subscription?.customer);
  const resolvedEventCreated = normalizeStripeEventCreated(eventCreated);

  if (!resolvedEventCreated) {
    return null;
  }

  return {
    eventCreated: resolvedEventCreated,
    eventId: String(eventId || "").trim(),
    eventType: String(eventType || "").trim(),
    stripeCustomerId: resolvedCustomerId,
    stripeSubscriptionId: resolvedSubscriptionId,
    billingObjectId: resolvedSubscriptionId || resolvedCustomerId,
  };
}

export function shouldIgnoreStaleBillingLifecycleEvent(currentBillingState, incomingMarker) {
  const existingMarker =
    currentBillingState?.subscriptionLifecycleFreshness &&
    typeof currentBillingState.subscriptionLifecycleFreshness === "object"
      ? currentBillingState.subscriptionLifecycleFreshness
      : null;

  if (!existingMarker || !incomingMarker) {
    return false;
  }

  const existingEventCreated = normalizeStripeEventCreated(existingMarker.eventCreated);
  const incomingEventCreated = normalizeStripeEventCreated(incomingMarker.eventCreated);
  if (!existingEventCreated || !incomingEventCreated) {
    return false;
  }

  if (!hasMatchingBillingObjectIdentifier(existingMarker, incomingMarker)) {
    return false;
  }

  return incomingEventCreated < existingEventCreated;
}

export function getForcedBillingStatusForWebhookEvent(eventType) {
  const normalizedEventType = String(eventType || "").trim();
  if (normalizedEventType === "customer.subscription.deleted" || normalizedEventType === "invoice.payment_failed") {
    return "expired";
  }

  return "";
}

function mapSubscriptionBillingStatus(subscription) {
  const status = String(subscription?.status || "").trim().toLowerCase();

  if (status === "active" || status === "trialing") {
    return status;
  }

  if (
    status === "canceled" ||
    status === "incomplete_expired" ||
    status === "past_due" ||
    status === "unpaid" ||
    status === "incomplete"
  ) {
    return "expired";
  }

  return status || "active";
}

async function resolveUserIdForStripeCustomer(customerId) {
  const normalizedCustomerId = String(customerId || "").trim();
  if (!normalizedCustomerId) {
    return "";
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("user_app_state")
    .select("user_id")
    .eq("billing_state->>stripeCustomerId", normalizedCustomerId)
    .limit(1)
    .maybeSingle();

  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return String(data?.user_id || "").trim();
}

async function resolveUserIdForStripeSubscription(subscription) {
  const metadataUserId = String(
    subscription?.metadata?.user_id ||
      subscription?.metadata?.userId ||
      subscription?.metadata?.taly_user_id ||
      "",
  ).trim();

  if (metadataUserId) {
    return metadataUserId;
  }

  return await resolveUserIdForStripeCustomer(getStripeObjectId(subscription?.customer));
}

async function retrieveSubscriptionForWebhook(stripe, subscriptionLike) {
  const subscriptionId = getStripeObjectId(subscriptionLike);
  if (!subscriptionId) {
    return null;
  }

  const startedAt = Date.now();
  try {
    return await stripe.subscriptions.retrieve(subscriptionId, {
      expand: ["items.data.price", "customer"],
    });
  } finally {
    logWebhook("info", "Stripe subscription retrieve finished", {
      subscriptionId,
      durationMs: Date.now() - startedAt,
    });
  }
}

async function syncBillingStateFromSubscription(
  stripe,
  subscriptionLike,
  {
    sourceEvent = "customer.subscription.updated",
    forcedBillingStatus = "",
    sourceEventCreated = 0,
    sourceEventId = "",
  } = {},
) {
  const subscription = await retrieveSubscriptionForWebhook(stripe, subscriptionLike);
  if (!subscription) {
    logWebhook("info", "Subscription sync skipped without subscription id", { sourceEvent });
    return null;
  }

  const userId = await resolveUserIdForStripeSubscription(subscription);
  if (!userId) {
    logWebhook("info", "Subscription sync skipped without TALY user mapping", {
      sourceEvent,
      subscriptionId: subscription.id,
      customerId: getStripeObjectId(subscription.customer),
    });
    return null;
  }

  const currentAppState = await loadUserAppStateAdmin(userId);
  const currentBillingState = sanitizeBillingState(currentAppState?.billing_state);
  const incomingFreshnessMarker = buildBillingLifecycleFreshnessMarker({
    eventCreated: sourceEventCreated,
    eventId: sourceEventId,
    eventType: sourceEvent,
    subscription,
  });

  if (shouldIgnoreStaleBillingLifecycleEvent(currentBillingState, incomingFreshnessMarker)) {
    logWebhook("info", "Stale subscription lifecycle event ignored", {
      sourceEvent,
      sourceEventId,
      sourceEventCreated: normalizeStripeEventCreated(sourceEventCreated),
      latestEventCreated: normalizeStripeEventCreated(
        currentBillingState.subscriptionLifecycleFreshness?.eventCreated,
      ),
      subscriptionId: subscription.id,
      customerId: getStripeObjectId(subscription.customer),
    });
    return {
      userId,
      billingState: currentBillingState,
      stale: true,
    };
  }

  const derivedPlan = derivePlanFromStripeSubscription(null, subscription);
  const billingStatus = forcedBillingStatus || mapSubscriptionBillingStatus(subscription);
  const nextBillingState = {
    ...currentBillingState,
    planName: derivedPlan.displayName,
    billingStatus,
    billingProvider: "stripe",
    currentPeriodEnd: subscription?.current_period_end
      ? new Date(Number(subscription.current_period_end) * 1000).toISOString()
      : currentBillingState.currentPeriodEnd,
    cancelAtPeriodEnd: Boolean(subscription?.cancel_at_period_end),
    stripeCustomerId: getStripeObjectId(subscription.customer) || currentBillingState.stripeCustomerId,
    stripeSubscriptionId: subscription.id || currentBillingState.stripeSubscriptionId,
    subscriptionBillingInterval: derivedPlan.billingInterval,
    subscriptionVerifiedAt: new Date().toISOString(),
    subscriptionLifecycleFreshness:
      incomingFreshnessMarker || currentBillingState.subscriptionLifecycleFreshness,
  };

  if (billingStatus === "expired") {
    nextBillingState.cancelAtPeriodEnd = false;
  }

  await upsertUserAppStateAdmin(userId, {
    billingState: nextBillingState,
  });

  logWebhook("info", "Subscription billing state synced", {
    sourceEvent,
    userId,
    subscriptionId: subscription.id,
    customerId: nextBillingState.stripeCustomerId,
    billingStatus,
    planName: nextBillingState.planName,
  });

  return {
    userId,
    billingState: nextBillingState,
  };
}

async function syncBillingStateFromInvoice(stripe, invoice, { sourceEvent, sourceEventCreated = 0, sourceEventId = "" }) {
  const subscriptionId = getStripeObjectId(invoice?.subscription);
  if (!subscriptionId) {
    logWebhook("info", "Invoice billing sync skipped without subscription id", {
      sourceEvent,
      invoiceId: invoice?.id || "",
    });
    return null;
  }

  const forcedBillingStatus = getForcedBillingStatusForWebhookEvent(sourceEvent);
  return await syncBillingStateFromSubscription(stripe, subscriptionId, {
    sourceEvent,
    forcedBillingStatus,
    sourceEventCreated,
    sourceEventId,
  });
}

async function resolveCheckoutSessionFromPaymentIntent(stripe, paymentIntentId) {
  const normalizedPaymentIntentId = String(paymentIntentId || "").trim();
  if (!normalizedPaymentIntentId) {
    return null;
  }

  try {
    const startedAt = Date.now();
    const sessionList = await stripe.checkout.sessions.list({
      payment_intent: normalizedPaymentIntentId,
      limit: 1,
    });
    logWebhook("info", "Stripe checkout session lookup finished", {
      paymentIntentId: getRedactedId(normalizedPaymentIntentId),
      durationMs: Date.now() - startedAt,
    });

    return Array.isArray(sessionList?.data) && sessionList.data.length > 0 ? sessionList.data[0] : null;
  } catch (error) {
    logWebhook("error", "Unable to resolve checkout session from payment intent", {
      paymentIntentId: normalizedPaymentIntentId,
      errorMessage: describeWebhookError(error),
      rawError: error,
    });
    return null;
  }
}

async function creditCoinsFromCheckoutSession(
  session,
  { sourceEvent = "checkout.session.completed", paymentIntent = null } = {},
) {
  const metadataUserId = String(
    session?.metadata?.userId || paymentIntent?.metadata?.userId || paymentIntent?.metadata?.user_id || "",
  ).trim();
  const clientReferenceId = String(session?.client_reference_id || "").trim();
  const userId = resolveCoinsUserId(session, paymentIntent);
  logWebhook("info", "Processing coins checkout session", {
    eventType: sourceEvent,
    sessionId: getRedactedId(session?.id),
    paymentIntentId: getRedactedId(typeof session?.payment_intent === "string" ? session.payment_intent : ""),
    hasMetadataUserId: Boolean(metadataUserId),
    hasClientReferenceId: Boolean(clientReferenceId),
    resolvedUserId: getRedactedId(userId),
  });

  if (!metadataUserId && !clientReferenceId) {
    const error = new Error(
      "Coins checkout completed without metadata.userId or client_reference_id.",
    );
    console.error("[TALY_STRIPE_WEBHOOK] Missing TALY user linkage", {
      eventType: sourceEvent,
      sessionId: getRedactedId(session?.id),
      hasMetadata: Boolean(session?.metadata && Object.keys(session.metadata).length > 0),
      hasClientReferenceId: Boolean(clientReferenceId),
    });
    throw error;
  }

  if (!userId) {
    const error = new Error("Coins checkout completed without a resolvable TALY user id.");
    console.error("[TALY_STRIPE_WEBHOOK] TALY user resolution failed", {
      eventType: sourceEvent,
      sessionId: getRedactedId(session?.id),
      hasMetadataUserId: Boolean(metadataUserId),
      hasClientReferenceId: Boolean(session?.client_reference_id),
    });
    throw error;
  }

  const paymentInsert = await insertPaymentRecordAdmin({
    userId,
    stripeSessionId: session.id,
    amount: Number.isFinite(Number(session?.amount_total)) ? Number(session.amount_total) : 0,
    type: "coins",
    metadata: {
      productType: "coins",
      packId: String(session?.metadata?.pack_id || "").trim(),
      coins: String(session?.metadata?.coins || "").trim(),
      currency: String(session?.currency || "usd").trim().toLowerCase(),
      paymentIntentId:
        String(
          paymentIntent?.id ||
            (typeof session?.payment_intent === "string" ? session.payment_intent : ""),
        ).trim(),
    },
  });
  logWebhook("info", "Coins payment insert completed", {
    sessionId: getRedactedId(session?.id),
    resolvedUserId: getRedactedId(userId),
    paymentAlreadyProcessed: paymentInsert.alreadyProcessed,
    paymentId: getRedactedId(paymentInsert.payment?.id),
  });

  if (paymentInsert.alreadyProcessed) {
    return {
      userId,
      alreadyProcessed: true,
    };
  }

  const currentAppState = await loadUserAppStateAdmin(userId);
  const currentWallet = sanitizeCoinWalletState(currentAppState?.coin_wallet);
  const creditedCoins = normalizeCoinsFromSession(session);
  await applyCoinPurchase({
    userId,
    coins: creditedCoins,
    amountUsd:
      Number.isFinite(Number(session?.amount_total)) && Number(session.amount_total) > 0
        ? Number(session.amount_total) / 100
        : 0,
  });
  const nextWallet = {
    ...currentWallet,
    balance: currentWallet.balance + creditedCoins,
    purchased: currentWallet.purchased + creditedCoins,
    lastPack: (() => {
      try {
        return (
          getCoinConfig(session?.metadata?.pack_id)?.title ||
          `${creditedCoins.toLocaleString("en-US")} TALY coins`
        );
      } catch {
        return `${creditedCoins.toLocaleString("en-US")} TALY coins`;
      }
    })(),
  };

  const walletPersistResult = await persistCoinWalletAdmin(userId, nextWallet);
  if (walletPersistResult.rowsAffected === 0) {
    throw new Error(`Coin wallet update affected 0 rows for user ${userId}.`);
  }
  logWebhook("info", "Coins wallet update completed", {
    sessionId: getRedactedId(session?.id),
    resolvedUserId: getRedactedId(userId),
    coinsCredited: creditedCoins,
    nextBalance: walletPersistResult.finalCoinWallet.balance,
    nextPurchased: walletPersistResult.finalCoinWallet.purchased,
  });

  return {
    userId,
    alreadyProcessed: false,
    coinsCredited: creditedCoins,
    wallet: walletPersistResult.finalCoinWallet,
  };
}

async function creditCoinsFromPaymentIntent(stripe, paymentIntent) {
  const paymentIntentId = String(paymentIntent?.id || "").trim();
  const metadataUserId = String(paymentIntent?.metadata?.userId || paymentIntent?.metadata?.user_id || "").trim();
  const inferredCoinMetadata = inferCoinMetadataFromPaymentIntent(paymentIntent);

  logWebhook("info", "Processing coins payment intent", {
    eventType: "payment_intent.succeeded",
    paymentIntentId: getRedactedId(paymentIntentId),
    hasMetadataUserId: Boolean(metadataUserId),
    inferredCoinMetadata,
  });

  const checkoutSession = metadataUserId ? null : await resolveCheckoutSessionFromPaymentIntent(stripe, paymentIntentId);

  if (checkoutSession) {
    logWebhook("info", "Resolved checkout session from payment intent", {
      paymentIntentId: getRedactedId(paymentIntentId),
      sessionId: getRedactedId(checkoutSession.id),
      hasMetadataUserId: Boolean(
        String(checkoutSession?.metadata?.userId || checkoutSession?.metadata?.user_id || "").trim() ||
          metadataUserId,
      ),
    });

    return await creditCoinsFromCheckoutSession(
      {
        ...checkoutSession,
        metadata: {
          ...(paymentIntent?.metadata && typeof paymentIntent.metadata === "object" ? paymentIntent.metadata : {}),
          ...(checkoutSession?.metadata && typeof checkoutSession.metadata === "object"
            ? checkoutSession.metadata
            : {}),
        },
        payment_intent: checkoutSession?.payment_intent || paymentIntentId,
      },
      { sourceEvent: "payment_intent.succeeded", paymentIntent },
    );
  }

  if (!metadataUserId) {
    throw new Error(
      `payment_intent.succeeded arrived without metadata.userId and no checkout session could be resolved for ${paymentIntentId}.`,
    );
  }

  return await creditCoinsFromCheckoutSession(
    {
      id: `pi:${paymentIntentId}`,
      amount_total:
        Number.isFinite(Number(paymentIntent?.amount_received)) && Number(paymentIntent.amount_received) > 0
          ? Number(paymentIntent.amount_received)
          : Number(paymentIntent?.amount || 0),
      currency: String(paymentIntent?.currency || "usd").trim().toLowerCase(),
      metadata: {
        ...(paymentIntent?.metadata && typeof paymentIntent.metadata === "object" ? paymentIntent.metadata : {}),
        pack_id: inferredCoinMetadata.packId,
        coins: String(inferredCoinMetadata.coins || paymentIntent?.metadata?.coins || "").trim(),
      },
      client_reference_id: metadataUserId,
      payment_intent: paymentIntentId,
    },
    { sourceEvent: "payment_intent.succeeded", paymentIntent },
  );
}

async function activatePlanFromCheckoutSession(
  stripe,
  session,
  { sourceEventCreated = 0, sourceEventId = "", sourceEvent = "checkout.session.completed" } = {},
) {
  const userId = String(session?.metadata?.user_id || session?.client_reference_id || "").trim();
  logWebhook("info", "Processing plan checkout session", {
    eventType: "checkout.session.completed",
    sessionId: getRedactedId(session?.id),
    subscriptionId: getRedactedId(typeof session?.subscription === "string" ? session.subscription : ""),
    resolvedUserId: getRedactedId(userId),
    plan: String(session?.metadata?.plan || "").trim().toLowerCase(),
  });

  if (!userId) {
    throw new Error("Plan checkout completed without a TALY user id.");
  }

  const paymentInsert = await insertPaymentRecordAdmin({
    userId,
    stripeSessionId: session.id,
    amount: Number.isFinite(Number(session?.amount_total)) ? Number(session.amount_total) : 0,
    type: "plan",
    metadata: {
      productType: "plan",
      plan: String(session?.metadata?.plan || "").trim().toLowerCase(),
      billingInterval: String(session?.metadata?.billing_interval || "").trim().toLowerCase(),
      currency: String(session?.currency || "usd").trim().toLowerCase(),
      subscriptionId: String(session?.subscription || "").trim(),
    },
  });
  logWebhook("info", "Plan payment insert completed", {
    sessionId: session?.id || "",
    resolvedUserId: userId,
    paymentAlreadyProcessed: paymentInsert.alreadyProcessed,
    paymentId: paymentInsert.payment?.id || "",
  });

  if (paymentInsert.alreadyProcessed) {
    return {
      userId,
      alreadyProcessed: true,
    };
  }

  let subscription = null;
  if (session?.subscription) {
    const startedAt = Date.now();
    subscription = await stripe.subscriptions.retrieve(String(session.subscription), {
      expand: ["items.data.price"],
    });
    logWebhook("info", "Stripe subscription retrieve finished", {
      subscriptionId: String(session.subscription),
      durationMs: Date.now() - startedAt,
    });
  }

  const currentAppState = await loadUserAppStateAdmin(userId);
  const currentBillingState = sanitizeBillingState(currentAppState?.billing_state);
  const derivedPlan = derivePlanFromStripeSubscription(session, subscription);
  const incomingFreshnessMarker = buildBillingLifecycleFreshnessMarker({
    eventCreated: sourceEventCreated,
    eventId: sourceEventId,
    eventType: sourceEvent,
    subscription,
    stripeCustomerId: session?.customer,
    stripeSubscriptionId: session?.subscription,
  });

  if (shouldIgnoreStaleBillingLifecycleEvent(currentBillingState, incomingFreshnessMarker)) {
    logWebhook("info", "Stale plan checkout lifecycle event ignored", {
      sourceEvent,
      sourceEventId,
      sourceEventCreated: normalizeStripeEventCreated(sourceEventCreated),
      latestEventCreated: normalizeStripeEventCreated(
        currentBillingState.subscriptionLifecycleFreshness?.eventCreated,
      ),
      sessionId: session?.id || "",
      subscriptionId: typeof session?.subscription === "string" ? session.subscription : "",
      customerId: typeof session?.customer === "string" ? session.customer : "",
    });
    return {
      userId,
      alreadyProcessed: false,
      billingState: currentBillingState,
      stale: true,
    };
  }

  const nextBillingState = {
    ...currentBillingState,
    planName: derivedPlan.displayName,
    billingStatus: String(subscription?.status || session?.payment_status || "active"),
    billingProvider: "stripe",
    currentPeriodEnd: subscription?.current_period_end
      ? new Date(Number(subscription.current_period_end) * 1000).toISOString()
      : currentBillingState.currentPeriodEnd,
    cancelAtPeriodEnd: Boolean(subscription?.cancel_at_period_end),
    stripeCustomerId:
      typeof session?.customer === "string"
        ? session.customer
        : currentBillingState.stripeCustomerId,
    stripeSubscriptionId:
      typeof session?.subscription === "string"
        ? session.subscription
        : currentBillingState.stripeSubscriptionId,
    subscriptionBillingInterval: derivedPlan.billingInterval,
    subscriptionVerifiedAt: new Date().toISOString(),
    subscriptionLifecycleFreshness:
      incomingFreshnessMarker || currentBillingState.subscriptionLifecycleFreshness,
  };

  await upsertUserAppStateAdmin(userId, {
    billingState: nextBillingState,
  });
  logWebhook("info", "Plan billing update completed", {
    sessionId: session?.id || "",
    resolvedUserId: userId,
    planName: nextBillingState.planName,
    billingStatus: nextBillingState.billingStatus,
    billingProvider: nextBillingState.billingProvider,
    stripeSubscriptionId: nextBillingState.stripeSubscriptionId,
  });

  return {
    userId,
    alreadyProcessed: false,
    billingState: nextBillingState,
  };
}

async function syncCreatorConnectStatusFromAccount(event) {
  const account = event?.data?.object;
  const userId = String(account?.metadata?.taly_user_id || "").trim();

  if (!userId) {
    return;
  }

  const currentAppState = await loadUserAppStateAdmin(userId);
  const existingCreatorMonetization =
    currentAppState?.creator_monetization && typeof currentAppState.creator_monetization === "object"
      ? currentAppState.creator_monetization
      : {};
  const derived = derivePayoutStatus(account);
  const checkedAt = new Date(Number(event?.created || Date.now() / 1000) * 1000).toISOString();
  const nextSubmittedAt =
    derived.onboardingCompleted && !existingCreatorMonetization?.tax?.submittedAt
      ? checkedAt
      : existingCreatorMonetization?.tax?.submittedAt || "";

  const nextCreatorMonetization = buildSafeCreatorMonetizationState(existingCreatorMonetization, {
    legalName: String(existingCreatorMonetization?.tax?.legalName || "").trim(),
    country: String(account?.country || existingCreatorMonetization?.tax?.country || "US").trim(),
    classification: String(existingCreatorMonetization?.tax?.classification || "").trim(),
    stripeAccountId: String(account?.id || "").trim(),
    stripeLivemode: derived.livemode,
    businessType: String(account?.business_type || existingCreatorMonetization?.payment?.businessType || "").trim(),
    verificationStatus: derived.onboardingCompleted ? "verified" : "pending_action",
    stripeOnboardingStarted: true,
    onboardingCompleted: derived.onboardingCompleted,
    chargesEnabled: derived.chargesEnabled,
    payoutsEnabled: derived.payoutsEnabled,
    payoutStatus: derived.payoutStatus,
    checkedAt,
    restrictionReason: derived.restrictionReason,
    requirementsDueCount: derived.requirementsDueCount,
    requirementsCurrentlyDue: derived.requirementsCurrentlyDue,
    requirementsEventuallyDue: derived.requirementsEventuallyDue,
    requirementsPastDue: derived.requirementsPastDue,
    requirementsDisabledReason: derived.restrictionReason,
    submittedAt: nextSubmittedAt,
    connectedAt:
      derived.payoutStatus === "enabled"
        ? existingCreatorMonetization?.payment?.connectedAt || checkedAt
        : existingCreatorMonetization?.payment?.connectedAt || "",
    auditEvent: {
      event: derived.payoutStatus === "enabled" ? "payout_enabled" : "payout_status_refreshed",
      user_id: userId,
      stripe_account_id: String(account?.id || "").trim(),
      timestamp: checkedAt,
      payout_status: derived.payoutStatus,
    },
  });

  await upsertUserAppStateAdmin(userId, {
    creatorMonetization: nextCreatorMonetization,
  });
  await saveStripeAccountForUser(userId, String(account?.id || "").trim());
  await insertCreatorPayoutAuditLogAdmin({
    userId,
    stripeAccountId: String(account?.id || "").trim(),
    eventName: derived.payoutStatus === "enabled" ? "payout_enabled" : "payout_status_refreshed",
    payoutStatus: derived.payoutStatus,
    createdAt: checkedAt,
    metadata: {
      event_type: event?.type || "",
      country: String(account?.country || "").trim(),
      business_type: String(account?.business_type || "").trim(),
      stripe_livemode: derived.livemode,
      requirements_due_count: derived.requirementsDueCount,
      restriction_reason: derived.restrictionReason,
    },
  });

  logWebhook("info", "Stripe Connect creator onboarding status updated", {
    eventType: event?.type || "",
    stripeAccountId: String(account?.id || "").trim(),
    resolvedUserId: userId,
    onboardingCompleted: derived.onboardingCompleted,
    payoutsEnabled: derived.payoutsEnabled,
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  const requestStartedAt = Date.now();
  const timing = {};
  let event = null;

  try {
    const stripe = getStripeClient();
    const rawBodyStartedAt = Date.now();
    const rawBody = await readRawBody(req);
    timing.rawBodyMs = Date.now() - rawBodyStartedAt;
    const signature = String(req.headers["stripe-signature"] || "");

    const signatureStartedAt = Date.now();
    event = constructWebhookEvent(stripe, rawBody, signature);
    timing.signatureVerificationMs = Date.now() - signatureStartedAt;
    logWebhook("info", "Webhook signature verified", {
      eventType: event.type,
      eventId: event.id,
    });

    const processingStartedAt = Date.now();
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const productType = String(session?.metadata?.product_type || "").trim().toLowerCase();

      if (productType === "coins") {
        await creditCoinsFromCheckoutSession(session);
      } else if (productType === "plan") {
        await activatePlanFromCheckoutSession(stripe, session, {
          sourceEvent: event.type,
          sourceEventCreated: event.created,
          sourceEventId: event.id,
        });
      }
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const forcedBillingStatus = getForcedBillingStatusForWebhookEvent(event.type);
      await syncBillingStateFromSubscription(stripe, event.data.object, {
        sourceEvent: event.type,
        forcedBillingStatus,
        sourceEventCreated: event.created,
        sourceEventId: event.id,
      });
    } else if (event.type === "invoice.payment_failed" || event.type === "invoice.paid") {
      await syncBillingStateFromInvoice(stripe, event.data.object, {
        sourceEvent: event.type,
        sourceEventCreated: event.created,
        sourceEventId: event.id,
      });
    } else if (event.type === "payment_intent.succeeded") {
      const paymentIntent = event.data.object;
      const productType = String(paymentIntent?.metadata?.product_type || "").trim().toLowerCase();
      logWebhook("info", "Observed payment_intent.succeeded", {
        eventType: event.type,
        paymentIntentId: getRedactedId(paymentIntent?.id),
        productType,
      });

      if (productType === "coins") {
        await creditCoinsFromPaymentIntent(stripe, paymentIntent);
      }
    } else if (event.type === "account.updated") {
      await syncCreatorConnectStatusFromAccount(event);
    }
    timing.processingMs = Date.now() - processingStartedAt;
    timing.totalMs = Date.now() - requestStartedAt;

    logWebhook("info", "Webhook processed", {
      eventType: event.type,
      eventId: event.id,
      timing,
    });

    sendJson(res, 200, { received: true });
  } catch (error) {
    const errorMessage = describeWebhookError(error);
    logWebhook("error", "Webhook processing failed", {
      errorMessage,
      stack: error instanceof Error ? error.stack || "" : "",
      rawError: error,
      eventType: event?.type || "",
      eventId: event?.id || "",
      timing: {
        ...timing,
        totalMs: Date.now() - requestStartedAt,
      },
    });
    if (!/signature/i.test(errorMessage)) {
      await sendMonitoringAlert({
        source: "stripe-webhook",
        severity: "critical",
        title: "Stripe webhook failure",
        summary: errorMessage,
        details: {
          message: errorMessage,
          name: error?.name || "",
          type: error?.type || "",
        },
        dedupeKey: `stripe-webhook:${error?.type || error?.name || errorMessage}`,
      });
    }
    sendJson(res, 400, {
      error: "Webhook could not be processed.",
    });
  }
}
