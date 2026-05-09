import { supabase } from "./supabaseClient";

const STRIPE_CONNECT_CLIENT_TIMEOUT_MS = 18_000;
const ACCESS_TOKEN_MIN_TTL_SECONDS = 90;

function createClientUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const randomValue = Math.floor(Math.random() * 16);
    const resolvedValue = character === "x" ? randomValue : (randomValue & 0x3) | 0x8;
    return resolvedValue.toString(16);
  });
}

function isMissingSupabaseResource(error) {
  const message = String(error?.message || error?.details || error?.hint || "").toLowerCase();

  return (
    message.includes("relation") ||
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("column") ||
    message.includes("not found")
  );
}

function normalizeHandleValue(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^@/, "");
}

function normalizeJsonPayload(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function isSessionAccessTokenFresh(session, minTtlSeconds = ACCESS_TOKEN_MIN_TTL_SECONDS) {
  if (!session?.access_token) {
    return false;
  }

  const expiresAtSeconds = Number(session.expires_at || 0);
  if (!Number.isFinite(expiresAtSeconds) || expiresAtSeconds <= 0) {
    return true;
  }

  return expiresAtSeconds * 1000 - Date.now() > minTtlSeconds * 1000;
}

async function fetchWithTimeout(url, options = {}, { timeoutMs = STRIPE_CONNECT_CLIENT_TIMEOUT_MS, timeoutMessage = "" } = {}) {
  if (typeof fetch !== "function") {
    throw new Error("Network requests are unavailable in this environment.");
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller
    ? globalThis.setTimeout(() => {
        controller.abort();
      }, timeoutMs)
    : 0;

  try {
    return await fetch(url, {
      ...options,
      signal: controller?.signal || options.signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(timeoutMessage || "Request took too long to respond. Please try again.");
    }
    throw error;
  } finally {
    if (timeoutId) {
      globalThis.clearTimeout(timeoutId);
    }
  }
}

async function resolveFreshAccessToken(accessToken = "") {
  const fallbackToken = String(accessToken || "").trim();
  if (fallbackToken) {
    return fallbackToken;
  }

  if (!supabase?.auth) {
    return fallbackToken;
  }

  const currentSession = (await supabase.auth.getSession().catch(() => null))?.data?.session || null;
  if (isSessionAccessTokenFresh(currentSession)) {
    return String(currentSession.access_token || "").trim();
  }

  const refreshToken = currentSession?.refresh_token || "";
  if (refreshToken) {
    const refreshStartedAt = Date.now();
    const refreshedSession =
      (await supabase.auth.refreshSession({ refresh_token: refreshToken }).catch(() => null))?.data?.session || null;
    console.info("[TALY_AUTH_TIMING]", {
      event: "access_token_refresh_finished",
      source: "supabase_app_data",
      durationMs: Date.now() - refreshStartedAt,
      ok: Boolean(refreshedSession?.access_token),
    });
    if (refreshedSession?.access_token) {
      return refreshedSession.access_token;
    }
  }

  return String(currentSession?.access_token || fallbackToken).trim();
}

async function safeSelectRows(queryPromise) {
  const { data, error } = await queryPromise;

  if (error) {
    return isMissingSupabaseResource(error) ? null : [];
  }

  return Array.isArray(data) ? data : [];
}

async function safeSelectSingle(queryPromise) {
  const { data, error } = await queryPromise;

  if (error) {
    return isMissingSupabaseResource(error) ? null : null;
  }

  return data || null;
}

export async function loadSupabaseUserAppData(userId) {
  if (!supabase || !userId) {
    return {
      appState: null,
      follows: null,
      collections: null,
      comments: null,
      aiLogs: null,
    };
  }

  const [appState, follows, collections, comments, aiLogs] = await Promise.all([
    safeSelectSingle(
      supabase.from("user_app_state").select("*").eq("user_id", userId).maybeSingle(),
    ),
    safeSelectRows(
      supabase
        .from("user_follows")
        .select("handle, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
    ),
    safeSelectRows(
      supabase
        .from("user_battle_collections")
        .select("battle_id, collection_type, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
    ),
    safeSelectRows(
      supabase
        .from("battle_comments")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(250),
    ),
    safeSelectRows(
      supabase
        .from("taly_ai_logs")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(120),
    ),
  ]);

  return {
    appState,
    follows,
    collections,
    comments,
    aiLogs,
  };
}

export async function loadSupabaseLatestPayment(userId, type = "coins") {
  if (!supabase || !userId) {
    return null;
  }

  const rows = await safeSelectRows(
    supabase
      .from("payments")
      .select("*")
      .eq("user_id", userId)
      .eq("type", type === "plan" ? "plan" : "coins")
      .order("created_at", { ascending: false })
      .limit(1),
  );

  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

export async function loadSupabaseLatestCoinsPurchaseContext(userId) {
  if (!supabase || !userId) {
    return {
      resolvedUserId: userId || "",
      appState: null,
      coinWallet: null,
      latestCoinsPayment: null,
      latestPaymentId: "",
      latestStripeSessionId: "",
      latestProcessedStatus: "not_processed",
      paymentBelongsToCurrentUser: false,
      creditedAmount: 0,
    };
  }

  const [appState, latestCoinsPayment] = await Promise.all([
    safeSelectSingle(
      supabase.from("user_app_state").select("*").eq("user_id", userId).maybeSingle(),
    ),
    loadSupabaseLatestPayment(userId, "coins"),
  ]);

  const paymentMetadata = normalizeJsonPayload(latestCoinsPayment?.metadata) || {};
  const coinWallet = normalizeJsonPayload(appState?.coin_wallet) || null;
  const creditedAmount = Number(
    paymentMetadata?.coins || paymentMetadata?.creditedAmount || 0,
  );
  const paymentBelongsToCurrentUser = Boolean(
    latestCoinsPayment && String(latestCoinsPayment.user_id || "") === String(userId || ""),
  );

  return {
    resolvedUserId: userId,
    appState,
    coinWallet,
    latestCoinsPayment,
    latestPaymentId: latestCoinsPayment?.id || "",
    latestStripeSessionId: latestCoinsPayment?.stripe_session_id || "",
    latestProcessedStatus: latestCoinsPayment ? "processed" : "not_processed",
    paymentBelongsToCurrentUser,
    creditedAmount: Number.isFinite(creditedAmount) ? creditedAmount : 0,
  };
}

export async function loadServerLatestCoinsPurchaseContext(accessToken) {
  const token = await resolveFreshAccessToken(accessToken);
  if (typeof fetch !== "function" || !token) {
    return null;
  }

  const response = await fetch("/api/stripe/latest-coins-purchase", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(String(payload?.error || "Unable to load the latest TALY coins purchase."));
  }

  return payload || null;
}

export async function finalizeServerCoinsPurchase(accessToken, sessionId) {
  const token = await resolveFreshAccessToken(accessToken);
  if (typeof fetch !== "function" || !token || !sessionId) {
    return null;
  }

  const response = await fetch("/api/stripe/finalize-coins", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sessionId,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(String(payload?.error || "Unable to finalize the TALY coins purchase."));
  }

  return payload || null;
}

export async function createStripeOnboardingLink(accessToken, payload = {}) {
  const token = await resolveFreshAccessToken(accessToken);
  if (typeof fetch !== "function" || !token) {
    return null;
  }

  const startedAt = Date.now();
  console.info("[TALY_STRIPE_WORKFLOW]", {
    event: "endpoint_called",
    buttonName: "creator_stripe_connect_onboarding",
    endpoint: "/api/stripe/onboarding-link",
    method: "POST",
  });
  const response = await fetchWithTimeout("/api/stripe/onboarding-link", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  }, {
    timeoutMessage: "Stripe Connect took too long to respond. Please try again.",
  });

  const responsePayload = await response.json().catch(() => ({}));
  console.info("[TALY_STRIPE_WORKFLOW]", {
    event: "endpoint_response",
    buttonName: "creator_stripe_connect_onboarding",
    endpoint: "/api/stripe/onboarding-link",
    status: response.status,
    hasStripeUrl: Boolean(responsePayload?.url),
    elapsedMs: Date.now() - startedAt,
  });

  if (!response.ok) {
    throw new Error(
      String(responsePayload?.error || "Unable to start secure Stripe verification."),
    );
  }

  return responsePayload || null;
}

export async function loadStripePayoutStatus(accessToken, { refresh = false, event = "" } = {}) {
  const token = await resolveFreshAccessToken(accessToken);
  if (typeof fetch !== "function" || !token) {
    return null;
  }

  const startedAt = Date.now();
  const params = new URLSearchParams();
  if (refresh) {
    params.set("refresh", "1");
  }
  if (event) {
    params.set("event", event);
  }
  const url = params.size ? `/api/stripe/payout-status?${params.toString()}` : "/api/stripe/payout-status";
  console.info("[TALY_STRIPE_WORKFLOW]", {
    event: "endpoint_called",
    buttonName: "creator_payout_status",
    endpoint: "/api/stripe/payout-status",
    method: "GET",
    refresh,
    statusEvent: event,
  });
  const response = await fetchWithTimeout(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  }, {
    timeoutMessage: "Payout status took too long to respond. Please try again.",
  });

  const payload = await response.json().catch(() => ({}));
  console.info("[TALY_STRIPE_WORKFLOW]", {
    event: "endpoint_response",
    buttonName: "creator_payout_status",
    endpoint: "/api/stripe/payout-status",
    status: response.status,
    payoutStatus: payload?.payoutStatus || "",
    elapsedMs: Date.now() - startedAt,
  });

  if (!response.ok) {
    throw new Error(String(payload?.error || "Unable to load the current payout status."));
  }

  return payload || null;
}

export async function replaceSupabaseUserFollows(userId, handles = []) {
  if (!supabase || !userId) {
    return false;
  }

  const normalizedHandles = [...new Set(handles.map(normalizeHandleValue).filter(Boolean))];
  const { error: deleteError } = await supabase.from("user_follows").delete().eq("user_id", userId);

  if (deleteError && !isMissingSupabaseResource(deleteError)) {
    return false;
  }

  if (!normalizedHandles.length) {
    return true;
  }

  const { error } = await supabase.from("user_follows").insert(
    normalizedHandles.map((handle) => ({
      user_id: userId,
      handle,
    })),
  );

  return !error || isMissingSupabaseResource(error);
}

export async function replaceSupabaseUserCollections(userId, collections = {}) {
  if (!supabase || !userId) {
    return false;
  }

  const likedBattleIds = Array.isArray(collections?.likedBattleIds)
    ? [...new Set(collections.likedBattleIds.filter(Boolean))]
    : [];
  const savedBattleIds = Array.isArray(collections?.savedBattleIds)
    ? [...new Set(collections.savedBattleIds.filter(Boolean))]
    : [];

  const { error: deleteError } = await supabase
    .from("user_battle_collections")
    .delete()
    .eq("user_id", userId);

  if (deleteError && !isMissingSupabaseResource(deleteError)) {
    return false;
  }

  const rows = [
    ...likedBattleIds.map((battleId) => ({
      user_id: userId,
      battle_id: battleId,
      collection_type: "liked",
    })),
    ...savedBattleIds.map((battleId) => ({
      user_id: userId,
      battle_id: battleId,
      collection_type: "saved",
    })),
  ];

  if (!rows.length) {
    return true;
  }

  const { error } = await supabase.from("user_battle_collections").insert(rows);
  return !error || isMissingSupabaseResource(error);
}

export async function insertSupabaseBattleComment(commentPayload = {}) {
  if (!supabase || !commentPayload?.userId || !commentPayload?.battleId || !commentPayload?.text) {
    return null;
  }

  const payload = {
    id: createClientUuid(),
    battle_id: String(commentPayload.battleId),
    side: commentPayload.side === "B" ? "B" : "A",
    user_id: commentPayload.userId,
    display_name: String(commentPayload.displayName || "").trim() || "TALY Viewer",
    handle: String(commentPayload.handle || "").trim(),
    avatar_url: String(commentPayload.avatarUrl || "").trim() || null,
    avatar_seed: String(commentPayload.avatarSeed || "").trim() || null,
    verified: Boolean(commentPayload.verified),
    text: String(commentPayload.text || "").trim(),
  };

  const { data, error } = await supabase
    .from("battle_comments")
    .insert(payload)
    .select("*")
    .single();

  if (error || !data) {
    return null;
  }

  return data;
}

export async function upsertSupabaseUserAppState(userId, payload = {}) {
  if (!supabase || !userId) {
    return false;
  }

  const nextPayload = {
    user_id: userId,
    updated_at: new Date().toISOString(),
  };

  if (payload.creatorProfile) {
    nextPayload.creator_profile = normalizeJsonPayload(payload.creatorProfile);
  }

  if (payload.coinWallet) {
    nextPayload.coin_wallet = normalizeJsonPayload(payload.coinWallet);
  }

  if (payload.creatorEarnings) {
    nextPayload.creator_earnings = normalizeJsonPayload(payload.creatorEarnings);
  }

  if (payload.creatorMonetization) {
    nextPayload.creator_monetization = normalizeJsonPayload(payload.creatorMonetization);
  }

  if (payload.billingState) {
    nextPayload.billing_state = normalizeJsonPayload(payload.billingState);
  }

  const { error } = await supabase
    .from("user_app_state")
    .upsert(nextPayload, { onConflict: "user_id" });

  return !error || isMissingSupabaseResource(error);
}

export async function insertSupabaseAiLog(userId, question, logRecord = {}) {
  if (!supabase || !userId || !logRecord?.timestamp) {
    return null;
  }

  const payload = {
    id: createClientUuid(),
    user_id: userId,
    question: String(question || "").trim() || null,
    route_selected: String(logRecord.routeSelected || "").trim() || "general",
    prompt_version: String(logRecord.promptVersion || "").trim() || null,
    assistant_used: String(logRecord.assistantUsed || "").trim() || "TALY AI",
    outcome_category: String(logRecord.outcomeCategory || "").trim() || "success",
    created_at: logRecord.timestamp,
    metadata_json: {
      userId: logRecord.userId || userId,
    },
  };

  const { data, error } = await supabase
    .from("taly_ai_logs")
    .insert(payload)
    .select("*")
    .single();

  if (error || !data) {
    return null;
  }

  return data;
}
