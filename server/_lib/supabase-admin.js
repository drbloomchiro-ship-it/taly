import { createClient } from "@supabase/supabase-js";

let cachedSupabaseAdminClient;
let cachedSupabasePublicReadClient;
const cachedSupabaseAdminClientsByTimeout = new Map();
const cachedSupabasePublicReadClientsByTimeout = new Map();
const ensuredPublicUserIds = new Set();
const DEFAULT_SUPABASE_FETCH_TIMEOUT_MS = 18000;
const SUPABASE_AUTH_VERIFY_RETRY_DELAY_MS = 450;

function parsePositiveInteger(value, fallback, { min = 1000, max = 25000 } = {}) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(parsed, min), max);
}

function getSupabaseFetchTimeoutMs(timeoutOverride) {
  return parsePositiveInteger(
    timeoutOverride ?? process.env.SUPABASE_FETCH_TIMEOUT_MS,
    DEFAULT_SUPABASE_FETCH_TIMEOUT_MS,
  );
}

function createTimeoutAbortReason(timeoutMs) {
  return new Error(`Supabase request timed out after ${timeoutMs}ms.`);
}

function createSupabaseFetchWithTimeout(timeoutOverride) {
  const fetchImpl = globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new Error("Fetch is not available for Supabase requests in this runtime.");
  }

  return async (input, init = {}) => {
    const timeoutMs = getSupabaseFetchTimeoutMs(timeoutOverride);
    const controller = new AbortController();
    const upstreamSignal = init?.signal;
    let settled = false;

    const abortFromUpstream = () => {
      if (!settled) {
        controller.abort(upstreamSignal?.reason);
      }
    };

    if (upstreamSignal?.aborted) {
      abortFromUpstream();
    } else if (upstreamSignal) {
      upstreamSignal.addEventListener("abort", abortFromUpstream, { once: true });
    }

    const timeoutId = setTimeout(() => {
      controller.abort(createTimeoutAbortReason(timeoutMs));
    }, timeoutMs);

    try {
      return await fetchImpl(input, {
        ...init,
        signal: controller.signal,
      });
    } finally {
      settled = true;
      clearTimeout(timeoutId);
      if (upstreamSignal) {
        upstreamSignal.removeEventListener("abort", abortFromUpstream);
      }
    }
  };
}

function getSupabaseClientTimeoutOverride(options = {}) {
  if (typeof options === "number" || typeof options === "string") {
    return options;
  }

  return options?.timeoutMs;
}

export function isSupabaseRequestTimeoutError(error) {
  const message = String(error?.message || error?.name || error || "").toLowerCase();
  return (
    message.includes("supabase request timed out") ||
    message.includes("aborterror") ||
    message.includes("aborted")
  );
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getSupabaseUrl() {
  return (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).trim();
}

function getSupabaseServiceRoleKey() {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    ""
  ).trim();
}

function getSupabaseAnonKey() {
  return (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ""
  ).trim();
}

function readBearerAccessToken(req) {
  const authorizationHeader = String(
    req?.headers?.authorization || req?.headers?.Authorization || "",
  ).trim();

  return authorizationHeader.startsWith("Bearer ")
    ? authorizationHeader.slice("Bearer ".length).trim()
    : "";
}

export function getSupabaseAdminClient(options = {}) {
  const timeoutOverride = getSupabaseClientTimeoutOverride(options);
  const hasTimeoutOverride = timeoutOverride !== undefined && timeoutOverride !== null && timeoutOverride !== "";

  if (cachedSupabaseAdminClient) {
    if (!hasTimeoutOverride) {
      return cachedSupabaseAdminClient;
    }
  }

  if (hasTimeoutOverride) {
    const timeoutMs = getSupabaseFetchTimeoutMs(timeoutOverride);
    const cachedClient = cachedSupabaseAdminClientsByTimeout.get(timeoutMs);

    if (cachedClient) {
      return cachedClient;
    }
  } else if (cachedSupabaseAdminClient) {
    return cachedSupabaseAdminClient;
  }

  const supabaseUrl = getSupabaseUrl();
  const supabaseServiceRoleKey = getSupabaseServiceRoleKey();

  if (!supabaseUrl || !supabaseServiceRoleKey) {
    throw new Error("Supabase admin is not configured on this deployment.");
  }

  const client = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: createSupabaseFetchWithTimeout(timeoutOverride),
    },
  });

  if (hasTimeoutOverride) {
    cachedSupabaseAdminClientsByTimeout.set(getSupabaseFetchTimeoutMs(timeoutOverride), client);
  } else {
    cachedSupabaseAdminClient = client;
  }

  return client;
}

export function getSupabasePublicReadClient(options = {}) {
  const timeoutOverride = getSupabaseClientTimeoutOverride(options);
  const hasTimeoutOverride = timeoutOverride !== undefined && timeoutOverride !== null && timeoutOverride !== "";

  if (!hasTimeoutOverride && cachedSupabasePublicReadClient !== undefined) {
    return cachedSupabasePublicReadClient;
  }

  const supabaseUrl = getSupabaseUrl();
  const supabaseAnonKey = getSupabaseAnonKey();

  if (!supabaseUrl || !supabaseAnonKey) {
    if (!hasTimeoutOverride) {
      cachedSupabasePublicReadClient = null;
      return cachedSupabasePublicReadClient;
    }

    return null;
  }

  if (hasTimeoutOverride) {
    const timeoutMs = getSupabaseFetchTimeoutMs(timeoutOverride);
    const cachedClient = cachedSupabasePublicReadClientsByTimeout.get(timeoutMs);

    if (cachedClient) {
      return cachedClient;
    }
  }

  const client = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: createSupabaseFetchWithTimeout(timeoutOverride),
    },
  });

  if (hasTimeoutOverride) {
    cachedSupabasePublicReadClientsByTimeout.set(getSupabaseFetchTimeoutMs(timeoutOverride), client);
  } else {
    cachedSupabasePublicReadClient = client;
  }

  return client;
}

function getAuthVerifyMaxAttempts(value) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(parsed)) {
    return 2;
  }

  return Math.min(Math.max(parsed, 1), 2);
}

function getAuthVerifyRetryDelayMs(value) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(parsed)) {
    return SUPABASE_AUTH_VERIFY_RETRY_DELAY_MS;
  }

  return Math.min(Math.max(parsed, 0), 3000);
}

export async function resolveAuthenticatedUserIdFromRequest(req, options = {}) {
  const user = await resolveAuthenticatedUserFromRequest(req, options);
  return user.id;
}

export function buildUserFromVerifiedSupabaseClaims(claims = {}) {
  const userId = String(claims?.sub || "").trim();
  if (!userId) {
    throw new Error("Unable to resolve the authenticated TALY user.");
  }

  return {
    id: userId,
    aud: String(claims?.aud || "authenticated"),
    role: String(claims?.role || "authenticated"),
    email: String(claims?.email || "").trim().toLowerCase(),
    phone: String(claims?.phone || ""),
    app_metadata:
      claims?.app_metadata && typeof claims.app_metadata === "object" ? claims.app_metadata : {},
    user_metadata:
      claims?.user_metadata && typeof claims.user_metadata === "object" ? claims.user_metadata : {},
    is_anonymous: Boolean(claims?.is_anonymous),
  };
}

async function resolveAuthenticatedUserFromLocalClaims(accessToken, options = {}) {
  const supabaseUrl = getSupabaseUrl();
  const supabaseAnonKey = getSupabaseAnonKey();

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Supabase auth verification is not configured on this deployment.");
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: createSupabaseFetchWithTimeout(options.timeoutMs),
    },
  });

  const { data, error } = await authClient.auth.getClaims(accessToken);
  if (error) {
    throw error;
  }

  return buildUserFromVerifiedSupabaseClaims(data?.claims);
}

export async function resolveAuthenticatedUserFromAccessToken(accessToken, options = {}) {
  if (!accessToken) {
    throw new Error("Missing Supabase access token.");
  }

  if (options.allowLocalClaimsAuth !== false) {
    try {
      return await resolveAuthenticatedUserFromLocalClaims(accessToken, options);
    } catch (error) {
      if (isSupabaseRequestTimeoutError(error)) {
        throw error;
      }

      console.warn("[TALY_SUPABASE_AUTH] Local JWT claim verification unavailable; falling back to Supabase user lookup.", {
        message: String(error instanceof Error ? error.message : error || "unknown_error").slice(0, 180),
      });
    }
  }

  const supabaseUrl = getSupabaseUrl();
  const supabaseAnonKey = getSupabaseAnonKey();

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Supabase auth verification is not configured on this deployment.");
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: createSupabaseFetchWithTimeout(options.timeoutMs),
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });

  let data;
  let error;
  const maxAttempts = getAuthVerifyMaxAttempts(options.maxAttempts);
  const retryDelayMs = getAuthVerifyRetryDelayMs(options.retryDelayMs);

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const result = await authClient.auth.getUser(accessToken).catch((authError) => ({
      data: null,
      error: authError,
    }));
    data = result?.data;
    error = result?.error;

    if (!error || !isSupabaseRequestTimeoutError(error) || attempt === maxAttempts - 1) {
      break;
    }

    console.warn("[TALY_SUPABASE_AUTH] Retrying user verification after timeout.", {
      attempt: attempt + 1,
    });
    await wait(retryDelayMs);
  }

  if (error) {
    throw error;
  }

  const resolvedUserId = String(data?.user?.id || "").trim();
  if (!resolvedUserId) {
    throw new Error("Unable to resolve the authenticated TALY user.");
  }

  return data.user;
}

export async function resolveAuthenticatedUserFromRequest(req, options = {}) {
  return resolveAuthenticatedUserFromAccessToken(readBearerAccessToken(req), options);
}

export function getSupabaseUserScopedClient(accessToken) {
  const normalizedAccessToken = String(accessToken || "").trim();
  if (!normalizedAccessToken) {
    throw new Error("Missing Supabase access token.");
  }

  const supabaseUrl = getSupabaseUrl();
  const supabaseAnonKey = getSupabaseAnonKey();

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Supabase user-scoped access is not configured on this deployment.");
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: createSupabaseFetchWithTimeout(),
      headers: {
        Authorization: `Bearer ${normalizedAccessToken}`,
      },
    },
  });
}

export function getSupabaseUserScopedClientFromRequest(req) {
  return getSupabaseUserScopedClient(readBearerAccessToken(req));
}

export async function ensurePublicUserRowForScopedClient(supabase, userId) {
  const resolvedUserId = String(userId || "").trim();
  if (!resolvedUserId) {
    throw new Error("A TALY user id is required to ensure a public users row.");
  }

  const { data: existingUser, error: existingUserError } = await supabase
    .from("users")
    .select("*")
    .eq("id", resolvedUserId)
    .maybeSingle();

  if (existingUserError && !isMissingSupabaseResource(existingUserError)) {
    throw existingUserError;
  }

  if (existingUser) {
    return existingUser;
  }

  const placeholderUsername = buildPlaceholderUsername(resolvedUserId);
  const { data: insertedUser, error: insertUserError } = await supabase
    .from("users")
    .upsert(
      {
        id: resolvedUserId,
        username: placeholderUsername,
        display_name: "TALY User",
        created_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    )
    .select("*")
    .single();

  if (insertUserError) {
    throw insertUserError;
  }

  return insertedUser || null;
}

export function isMissingSupabaseResource(error) {
  const message = String(error?.message || error?.details || error?.hint || "").toLowerCase();

  return (
    message.includes("relation") ||
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("column") ||
    message.includes("not found")
  );
}

export function sanitizeCoinWalletState(value) {
  const payload = value && typeof value === "object" ? value : {};
  const purchased = Number.isFinite(Number(payload.purchased)) ? Math.max(0, Number(payload.purchased)) : 0;
  const spent = Number.isFinite(Number(payload.spent)) ? Math.max(0, Number(payload.spent)) : 0;
  const rawBalance = Number.isFinite(Number(payload.balance)) ? Math.max(0, Number(payload.balance)) : 0;
  const purchasedBalance = Math.max(0, purchased - spent);

  return {
    balance: Math.min(rawBalance, purchasedBalance),
    purchased,
    spent,
    giftsSent: Number.isFinite(Number(payload.giftsSent)) ? Number(payload.giftsSent) : 0,
    giftingStreak: Number.isFinite(Number(payload.giftingStreak)) ? Number(payload.giftingStreak) : 0,
    lastGiftDay: typeof payload.lastGiftDay === "string" ? payload.lastGiftDay : "",
    lastPack: typeof payload.lastPack === "string" ? payload.lastPack : "",
    lastGift: typeof payload.lastGift === "string" ? payload.lastGift : "",
  };
}

export function sanitizeBillingState(value) {
  const payload = value && typeof value === "object" ? value : {};

  return {
    planName: typeof payload.planName === "string" ? payload.planName : "Basic",
    billingStatus: typeof payload.billingStatus === "string" ? payload.billingStatus : "active",
    billingProvider: typeof payload.billingProvider === "string" ? payload.billingProvider : "none",
    currentPeriodEnd: typeof payload.currentPeriodEnd === "string" ? payload.currentPeriodEnd : "",
    cancelAtPeriodEnd: Boolean(payload.cancelAtPeriodEnd),
    entitlementsJson:
      typeof payload.entitlementsJson === "string" ||
      (payload.entitlementsJson && typeof payload.entitlementsJson === "object")
        ? payload.entitlementsJson
        : null,
    aiRunsUsedToday: Number.isFinite(Number(payload.aiRunsUsedToday)) ? Number(payload.aiRunsUsedToday) : 0,
    aiRunsResetAt: typeof payload.aiRunsResetAt === "string" ? payload.aiRunsResetAt : "",
    stripeCustomerId: typeof payload.stripeCustomerId === "string" ? payload.stripeCustomerId : "",
    stripeSubscriptionId: typeof payload.stripeSubscriptionId === "string" ? payload.stripeSubscriptionId : "",
    appleProductId: typeof payload.appleProductId === "string" ? payload.appleProductId : "",
    appleTransactionId: typeof payload.appleTransactionId === "string" ? payload.appleTransactionId : "",
    appleOriginalTransactionId:
      typeof payload.appleOriginalTransactionId === "string" ? payload.appleOriginalTransactionId : "",
    subscriptionBillingInterval:
      typeof payload.subscriptionBillingInterval === "string" ? payload.subscriptionBillingInterval : "",
    subscriptionVerifiedAt:
      typeof payload.subscriptionVerifiedAt === "string" ? payload.subscriptionVerifiedAt : "",
    subscriptionLifecycleFreshness:
      payload.subscriptionLifecycleFreshness && typeof payload.subscriptionLifecycleFreshness === "object"
        ? payload.subscriptionLifecycleFreshness
        : null,
  };
}

export async function loadUserAppStateAdmin(userId, options = {}) {
  const supabase = getSupabaseAdminClient();
  let query = supabase
    .from("user_app_state")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (options.signal && typeof query.abortSignal === "function") {
    query = query.abortSignal(options.signal);
  }

  const { data, error } = await query;

  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return data || null;
}

export async function loadPublicUserProfileAdmin(userId) {
  const resolvedUserId = String(userId || "").trim();
  if (!resolvedUserId) {
    return null;
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("public_profiles")
    .select("id, username, display_name, avatar_url, created_at")
    .eq("id", resolvedUserId)
    .maybeSingle();

  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return data || null;
}

function buildPlaceholderUsername(userId) {
  const normalized = String(userId || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  return normalized ? `user_${normalized.slice(0, 12)}` : null;
}

async function ensurePublicUserRowAdminExists(userId) {
  const resolvedUserId = String(userId || "").trim();
  if (!resolvedUserId) {
    throw new Error("A TALY user id is required to ensure a public users row.");
  }

  if (ensuredPublicUserIds.has(resolvedUserId)) {
    return;
  }

  const userRow = await ensurePublicUserRowAdmin(resolvedUserId);
  if (userRow?.id) {
    ensuredPublicUserIds.add(resolvedUserId);
  }
}

export async function ensurePublicUserRowAdmin(userId) {
  const resolvedUserId = String(userId || "").trim();
  if (!resolvedUserId) {
    throw new Error("A TALY user id is required to ensure a public users row.");
  }

  const supabase = getSupabaseAdminClient();
  const { data: existingUser, error: existingUserError } = await supabase
    .from("users")
    .select("*")
    .eq("id", resolvedUserId)
    .maybeSingle();

  if (existingUserError && !isMissingSupabaseResource(existingUserError)) {
    throw existingUserError;
  }

  if (existingUser) {
    ensuredPublicUserIds.add(resolvedUserId);
    return existingUser;
  }

  const placeholderUsername = buildPlaceholderUsername(resolvedUserId);
  const { data: insertedUser, error: insertUserError } = await supabase
    .from("users")
    .upsert(
      {
        id: resolvedUserId,
        username: placeholderUsername,
        display_name: "TALY User",
        created_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    )
    .select("*")
    .single();

  if (insertUserError) {
    throw insertUserError;
  }

  ensuredPublicUserIds.add(resolvedUserId);
  return insertedUser || null;
}

export async function upsertUserAppStateAdmin(userId, payload = {}) {
  await ensurePublicUserRowAdminExists(userId);
  const supabase = getSupabaseAdminClient();
  const nextPayload = {
    user_id: userId,
    updated_at: new Date().toISOString(),
  };

  if (payload.coinWallet) {
    nextPayload.coin_wallet = payload.coinWallet;
  }

  if (payload.billingState) {
    nextPayload.billing_state = payload.billingState;
  }

  if (payload.creatorEarnings) {
    nextPayload.creator_earnings = payload.creatorEarnings;
  }

  if (payload.creatorMonetization) {
    nextPayload.creator_monetization = payload.creatorMonetization;
  }

  const { error } = await supabase.from("user_app_state").upsert(nextPayload, {
    onConflict: "user_id",
  });

  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return true;
}

export async function persistCoinWalletAdmin(userId, coinWallet) {
  await ensurePublicUserRowAdminExists(userId);
  const supabase = getSupabaseAdminClient();
  const nextCoinWallet = sanitizeCoinWalletState(coinWallet);

  const { data: existingRow, error: existingRowError } = await supabase
    .from("user_app_state")
    .select("coin_wallet")
    .eq("user_id", userId)
    .maybeSingle();

  if (existingRowError && !isMissingSupabaseResource(existingRowError)) {
    throw existingRowError;
  }

  const beforeValue = existingRow ? sanitizeCoinWalletState(existingRow.coin_wallet) : null;
  if (beforeValue && JSON.stringify(beforeValue) === JSON.stringify(nextCoinWallet)) {
    return {
      operation: "noop",
      rowsAffected: 1,
      beforeValue,
      updateResult: null,
      finalRow: existingRow || null,
      finalCoinWallet: beforeValue,
    };
  }

  const { data: finalRow, error: upsertError } = await supabase
    .from("user_app_state")
    .upsert(
      {
        user_id: userId,
        coin_wallet: nextCoinWallet,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    )
    .select("coin_wallet")
    .single();

  if (upsertError) {
    throw upsertError;
  }

  if (!finalRow) {
    throw new Error(`Coin wallet upsert returned no final row for user ${userId}.`);
  }

  const finalCoinWallet = sanitizeCoinWalletState(finalRow.coin_wallet);
  const beforeBalance = Number(beforeValue?.balance || 0);
  const nextBalance = Number(nextCoinWallet.balance || 0);
  const finalBalance = Number(finalCoinWallet.balance || 0);

  if (finalBalance !== nextBalance || (!beforeValue && finalBalance <= 0) || (beforeValue && finalBalance === beforeBalance)) {
    throw new Error(
      `Coin wallet upsert did not persist the expected balance for user ${userId}. before=${beforeBalance} expected=${nextBalance} final=${finalBalance}`,
    );
  }

  return {
    operation: beforeValue ? "upsert-update" : "upsert-insert",
    rowsAffected: finalRow ? 1 : 0,
    beforeValue,
    updateResult: finalRow,
    finalRow: finalRow || null,
    finalCoinWallet,
  };
}

export function assertPaymentRecordBelongsToUser(payment, expectedUserId) {
  const paymentUserId = String(payment?.user_id || "").trim();
  const normalizedExpectedUserId = String(expectedUserId || "").trim();

  if (paymentUserId && normalizedExpectedUserId && paymentUserId !== normalizedExpectedUserId) {
    throw new Error("Stripe payment record belongs to a different TALY user.");
  }
}

export async function insertPaymentRecordAdmin(payload = {}) {
  await ensurePublicUserRowAdminExists(payload.userId);
  const supabase = getSupabaseAdminClient();
  const stripeSessionId = String(payload.stripeSessionId || "").trim();
  const paymentIntentId = String(
    payload.paymentIntentId ||
      (payload.metadata && typeof payload.metadata === "object" ? payload.metadata.paymentIntentId : "") ||
      "",
  ).trim();

  if (!stripeSessionId || !payload.userId) {
    throw new Error("A payment record requires a user id and Stripe session id.");
  }

  const { data: existingPayment, error: selectError } = await supabase
    .from("payments")
    .select("*")
    .eq("stripe_session_id", stripeSessionId)
    .maybeSingle();

  if (selectError && !isMissingSupabaseResource(selectError)) {
    throw selectError;
  }

  if (existingPayment) {
    assertPaymentRecordBelongsToUser(existingPayment, payload.userId);
    return {
      alreadyProcessed: true,
      payment: existingPayment,
    };
  }

  if (paymentIntentId) {
    const { data: existingPaymentByIntent, error: selectByIntentError } = await supabase
      .from("payments")
      .select("*")
      .eq("type", payload.type === "plan" ? "plan" : "coins")
      .eq("metadata->>paymentIntentId", paymentIntentId)
      .maybeSingle();

    if (selectByIntentError && !isMissingSupabaseResource(selectByIntentError)) {
      throw selectByIntentError;
    }

    if (existingPaymentByIntent) {
      assertPaymentRecordBelongsToUser(existingPaymentByIntent, payload.userId);
      return {
        alreadyProcessed: true,
        payment: existingPaymentByIntent,
      };
    }
  }

  const insertPayload = {
    user_id: payload.userId,
    stripe_session_id: stripeSessionId,
    amount: Number.isFinite(Number(payload.amount)) ? Number(payload.amount) : 0,
    type: payload.type === "plan" ? "plan" : "coins",
    metadata: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : {},
  };

  const { data, error } = await supabase.from("payments").insert(insertPayload).select("*").single();

  if (error) {
    if (String(error?.code || "").trim() === "23505") {
      const { data: duplicatePayment, error: duplicateSelectError } = await supabase
        .from("payments")
        .select("*")
        .eq("stripe_session_id", stripeSessionId)
        .maybeSingle();

      if (duplicateSelectError && !isMissingSupabaseResource(duplicateSelectError)) {
        throw duplicateSelectError;
      }

      if (duplicatePayment) {
        assertPaymentRecordBelongsToUser(duplicatePayment, payload.userId);
        return {
          alreadyProcessed: true,
          payment: duplicatePayment,
        };
      }
    }

    throw error;
  }

  return {
    alreadyProcessed: false,
    payment: data || null,
  };
}

export async function insertCreatorPayoutAuditLogAdmin(payload = {}) {
  await ensurePublicUserRowAdminExists(payload.userId);
  const supabase = getSupabaseAdminClient();
  const eventName = String(payload.eventName || "").trim();
  const payoutStatus = String(payload.payoutStatus || "").trim();

  if (!eventName || !payoutStatus || !payload.userId) {
    throw new Error("A creator payout audit log requires a user id, event name, and payout status.");
  }

  const insertPayload = {
    user_id: payload.userId,
    stripe_account_id: String(payload.stripeAccountId || "").trim() || null,
    event_name: eventName,
    payout_status: payoutStatus,
    metadata_json: payload.metadata && typeof payload.metadata === "object" ? payload.metadata : {},
    created_at: payload.createdAt ? new Date(payload.createdAt).toISOString() : new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("creator_payout_audit_logs")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    if (isMissingSupabaseResource(error)) {
      return null;
    }

    throw error;
  }

  return data || null;
}
