import { getFreshBillingSession } from "./billingAuthSession.js";
import { redirectToStripeHostedUrl } from "./stripeRedirect.js";
import {
  STRIPE_CHECKOUT_MISSING_URL_MESSAGE,
  logStripeWorkflowEvent,
  requireStripeHostedUrl,
} from "./stripeWorkflowDebug.js";

const TALY_CAMPAIGN_DRAFT_KEY = "taly_campaign_draft";
const TALY_LEGACY_CAMPAIGN_DRAFT_KEY = "taly_campaign";
const TALY_CAMPAIGN_CHECKOUT_KEY = "taly_campaign_checkout";
const CAMPAIGN_BILLING_REQUEST_TIMEOUT_MS = 30_000;

function createCheckoutAttemptId(prefix) {
  const randomId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  return `${prefix}-${randomId}`;
}

function extractBudgetAmount(value) {
  const match = String(value || "").match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 0;
}

function extractDurationDays(value) {
  const match = String(value || "").match(/(\d+)/);
  return match ? Number(match[1]) : 0;
}

function normalizeCampaignBudgetMode(form) {
  const explicitMode = String(form?.budgetMode || form?.budget_mode || "").trim().toLowerCase();
  if (["battle", "daily", "enterprise"].includes(explicitMode)) {
    return explicitMode;
  }

  const budgetLabel = String(form?.budgetValue || form?.budget || "").trim().toLowerCase();
  if (/\/\s*day|per\s+day|daily/.test(budgetLabel)) {
    return "daily";
  }

  if (/enterprise/.test(budgetLabel)) {
    return "enterprise";
  }

  return "battle";
}

function isRecurringCampaignBudget(mode) {
  return mode === "daily" || mode === "enterprise";
}

function getCampaignTitle(form) {
  const explicitTitle = String(form?.title || "").trim();
  if (explicitTitle) {
    return explicitTitle;
  }

  const brand = String(form?.promotedItem || "").trim();
  return brand ? `${brand} Campaign` : "TALY Campaign";
}

export function buildCampaignPayload(form) {
  const budgetAmount = extractBudgetAmount(form?.budgetValue || form?.budget || "");
  const durationDays = Math.max(1, extractDurationDays(form?.duration || ""));
  const budgetMode = normalizeCampaignBudgetMode(form);
  const totalBudget = isRecurringCampaignBudget(budgetMode) ? budgetAmount * durationDays : budgetAmount;
  const fallbackTitle = String(form?.title || form?.campaignName || "New TALY Campaign").trim() || "New TALY Campaign";
  const brandName = String(form?.promotedItem || form?.brandProduct || fallbackTitle).trim();
  const website = String(form?.website || "").trim();
  const objective = String(form?.goal || form?.objective || "").trim();
  const category = String(form?.category || "Dance").trim();
  const audience = String(form?.audienceType || form?.audience || "").trim();
  const campaignType = String(form?.campaignType || "battle").trim();
  const startDate = new Date();
  const endDate = new Date(startDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

  if (!budgetAmount || budgetAmount <= 0) {
    throw new Error("Select a valid budget before checkout.");
  }

  return {
    brand: {
      business_name: brandName,
      legal_business_name: brandName,
      website_url: website,
    },
    product_service: brandName,
    objective: objective || "battle_participation",
    category: category || "Dance",
    target_audience: audience || "Public voting",
    audience_type: audience || "Public voting",
    budget: totalBudget,
    budget_daily: budgetAmount,
    budget_total: totalBudget,
    budget_mode: budgetMode,
    title: getCampaignTitle(form),
    campaign_type: campaignType || "battle",
    duration: `${durationDays} days`,
    start_date: startDate.toISOString().slice(0, 10),
    end_date: endDate.toISOString().slice(0, 10),
    deliverable_preferences:
      form?.deliverablePreferences ||
      "One TALY ad creative with campaign-linked metadata and disclosure where applicable.",
    launch_now: true,
  };
}

async function getAuthenticatedAdsCheckoutSession({ accessToken = "" } = {}) {
  const providedToken = String(accessToken || "").trim();
  if (providedToken) {
    return { access_token: providedToken };
  }

  const session = await getFreshBillingSession();

  if (!session?.access_token) {
    throw new Error("Sign in to launch your campaign.");
  }

  return session;
}

async function requestCampaignBillingJson(path, options = {}) {
  if (typeof fetch !== "function") {
    throw new Error("Ads checkout is unavailable in this environment.");
  }

  const startedAt = Date.now();
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller
    ? globalThis.setTimeout(() => controller.abort(), CAMPAIGN_BILLING_REQUEST_TIMEOUT_MS)
    : 0;

  logStripeWorkflowEvent("endpoint_called", {
    buttonName: options.buttonName || "advertising_checkout",
    endpoint: path,
    method: options.method || "GET",
    campaignId: options.campaignId || "",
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
      buttonName: options.buttonName || "advertising_checkout",
      endpoint: path,
      campaignId: options.campaignId || "",
      elapsedMs: Date.now() - startedAt,
      timeoutMs: CAMPAIGN_BILLING_REQUEST_TIMEOUT_MS,
      errorName: error?.name || "",
    });
    if (error?.name === "AbortError") {
      throw new Error("Campaign checkout took too long to respond. Please try again.");
    }
    throw error;
  } finally {
    if (timeoutId) {
      globalThis.clearTimeout(timeoutId);
    }
  }

  const payload = await response.json().catch(() => ({}));
  logStripeWorkflowEvent("endpoint_response", {
    buttonName: options.buttonName || "advertising_checkout",
    endpoint: path,
    status: response.status,
    campaignId: options.campaignId || "",
    checkout_url: payload?.checkout_url || payload?.url || "",
    elapsedMs: Date.now() - startedAt,
  });

  if (!response.ok) {
    throw new Error(String(payload?.error || "Unable to start ads checkout right now."));
  }

  return payload;
}

export function loadAdvertisingCampaignDraft() {
  if (typeof window === "undefined") {
    return null;
  }

  const saved =
    window.localStorage.getItem(TALY_CAMPAIGN_DRAFT_KEY) ||
    window.localStorage.getItem(TALY_LEGACY_CAMPAIGN_DRAFT_KEY);
  if (!saved) {
    return null;
  }

  try {
    return JSON.parse(saved);
  } catch {
    return null;
  }
}

export function loadPendingAdvertisingCheckout() {
  if (typeof window === "undefined") {
    return null;
  }

  const saved = window.localStorage.getItem(TALY_CAMPAIGN_CHECKOUT_KEY);
  if (!saved) {
    return null;
  }

  try {
    return JSON.parse(saved);
  } catch {
    return null;
  }
}

export function clearPendingAdvertisingCheckout() {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.removeItem(TALY_CAMPAIGN_CHECKOUT_KEY);
}

export async function startAdvertisingCampaignCheckout(form, { checkoutWindow = null, accessToken = "" } = {}) {
  const session = await getAuthenticatedAdsCheckoutSession({ accessToken });
  const payload = buildCampaignPayload(form);
  const supabaseCampaignId = String(form?.persistentCampaignId || "").trim();
  const checkout = await requestCampaignBillingJson("/api/stripe/checkout-campaign", {
    method: "POST",
    buttonName: "advertising_launch_campaign",
    campaignId: supabaseCampaignId,
    headers: {
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({
      ...payload,
      supabase_campaign_id: supabaseCampaignId,
      clientCheckoutId: createCheckoutAttemptId(`campaign-${payload.campaign_type || "battle"}`),
      success_path: "/advertising",
      cancel_path: "/advertising",
    }),
  });
  const campaignId = String(checkout?.campaign_id || checkout?.campaign?.id || supabaseCampaignId || "");

  if (!campaignId) {
    throw new Error("Unable to prepare the campaign before checkout.");
  }

  if (typeof window !== "undefined") {
    window.localStorage.setItem(
      TALY_CAMPAIGN_CHECKOUT_KEY,
      JSON.stringify({
        campaignId,
        supabaseCampaignId: String(checkout?.supabase_campaign_id || supabaseCampaignId || campaignId),
        budget: payload.budget,
        budgetDaily: payload.budget_daily,
        durationDays: extractDurationDays(form?.duration || ""),
        title: payload.title,
        brandName: payload.brand.business_name,
        sessionId: String(checkout?.session_id || ""),
        createdAt: new Date().toISOString(),
      }),
    );
  }

  const checkoutUrl = String(checkout?.url || checkout?.checkout_url || "");
  if (!checkoutUrl) {
    throw new Error(STRIPE_CHECKOUT_MISSING_URL_MESSAGE);
  }

  const stripeCheckoutUrl = requireStripeHostedUrl(checkoutUrl, "Advertising checkout");

  if (typeof window !== "undefined") {
    redirectToStripeHostedUrl(stripeCheckoutUrl, { pendingWindow: checkoutWindow });
  }

  return {
    campaignId,
    supabaseCampaignId: String(checkout?.supabase_campaign_id || supabaseCampaignId || campaignId),
    sessionId: String(checkout?.session_id || ""),
    checkoutUrl: stripeCheckoutUrl,
  };
}

export async function verifyAdvertisingCampaignCheckout({ campaignId, sessionId }) {
  const session = await getAuthenticatedAdsCheckoutSession();
  const params = new URLSearchParams({
    campaign_id: String(campaignId || "").trim(),
    session_id: String(sessionId || "").trim(),
  });

  return await requestCampaignBillingJson(`/api/stripe/campaign-status?${params.toString()}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
    },
  });
}
