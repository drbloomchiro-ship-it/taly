import {
  getRequestOrigin,
  getSafePublicStripeErrorMessage,
  getStripeClient,
  sendJson,
} from "../../server/_lib/stripe.js";
import {
  ensurePublicUserRowAdmin,
  getSupabaseAdminClient,
  resolveAuthenticatedUserIdFromRequest,
} from "../../server/_lib/supabase-admin.js";
import {
  buildCampaignSnapshot,
  normalizeCampaignType,
  normalizeCampaignUuid,
  parseCampaignDurationDays,
  parseCampaignMoneyAmount,
} from "../../server/_lib/campaign-shared.js";

function resolveSessionCampaignId(session) {
  return normalizeCampaignUuid(
    session?.metadata?.campaign_id ||
      session?.metadata?.supabase_campaign_id ||
      session?.payment_intent?.metadata?.campaign_id ||
      "",
  );
}

function resolveSessionUserId(session) {
  return String(
    session?.metadata?.user_id ||
      session?.metadata?.userId ||
      session?.client_reference_id ||
      session?.payment_intent?.metadata?.user_id ||
      "",
  ).trim();
}

function isCampaignCheckoutPaid(session) {
  return session?.payment_status === "paid" || (session?.status === "complete" && Number(session?.amount_total || 0) === 0);
}

async function loadCampaignRow(supabase, campaignId) {
  const { data, error } = await supabase
    .from("campaigns")
    .select("*")
    .eq("id", campaignId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data || null;
}

async function persistCampaignVerification({ userId, campaignId, metadata, paid }) {
  const supabase = getSupabaseAdminClient();
  await ensurePublicUserRowAdmin(userId);

  const currentRow = await loadCampaignRow(supabase, campaignId);
  if (currentRow?.user_id && currentRow.user_id !== userId) {
    const error = new Error("Campaign does not match the authenticated TALY account.");
    error.statusCode = 403;
    throw error;
  }

  const budgetDaily = Math.round(parseCampaignMoneyAmount(metadata.budget_daily || currentRow?.budget || 0));
  const durationDays = parseCampaignDurationDays(metadata.duration_days || currentRow?.duration || 1);
  const payload = {
    id: campaignId,
    user_id: userId,
    name: String(metadata.title || currentRow?.name || "TALY Campaign").trim(),
    campaign_type: normalizeCampaignType(metadata.campaign_type || currentRow?.campaign_type),
    budget: budgetDaily,
    duration: durationDays,
    status: paid ? "active" : "pending_payment",
    paid: Boolean(paid),
  };

  const { data, error } = await supabase
    .from("campaigns")
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const origin = getRequestOrigin(req);
    const url = new URL(req.url || "/", origin);
    const sessionId = String(url.searchParams.get("session_id") || "").trim();
    const requestedCampaignId = normalizeCampaignUuid(url.searchParams.get("campaign_id") || "");

    if (!sessionId) {
      sendJson(res, 400, { error: "Missing checkout session id." });
      return;
    }

    let authenticatedUserId = "";
    try {
      authenticatedUserId = await resolveAuthenticatedUserIdFromRequest(req);
    } catch {
      sendJson(res, 401, { error: "Authentication is required to verify campaign checkout." });
      return;
    }

    const stripe = getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["payment_intent"],
    });
    const metadata = session?.metadata || {};
    const metadataProductType = String(metadata?.product_type || "").trim();

    if (metadataProductType && metadataProductType !== "campaign") {
      sendJson(res, 400, { error: "Checkout session is not a TALY campaign checkout." });
      return;
    }

    const sessionCampaignId = resolveSessionCampaignId(session);
    const linkedUserId = resolveSessionUserId(session);

    if (!sessionCampaignId) {
      sendJson(res, 404, { error: "Campaign not found for this checkout session." });
      return;
    }

    if (requestedCampaignId && requestedCampaignId !== sessionCampaignId) {
      sendJson(res, 403, { error: "Checkout session does not match this campaign." });
      return;
    }

    if (!linkedUserId || linkedUserId !== authenticatedUserId) {
      sendJson(res, 403, { error: "Checkout session does not match the authenticated TALY account." });
      return;
    }

    const paid = isCampaignCheckoutPaid(session);
    const row = await persistCampaignVerification({
      userId: authenticatedUserId,
      campaignId: sessionCampaignId,
      metadata,
      paid,
    });
    const campaign = buildCampaignSnapshot({
      row,
      metadata,
      sessionId,
      paid,
    });

    sendJson(res, 200, {
      paid,
      session_id: sessionId,
      payment_status: session.payment_status || "",
      campaign_id: sessionCampaignId,
      supabase_campaign_id: sessionCampaignId,
      campaign,
      brand: {
        business_name: String(metadata.brand_name || campaign.product_service || "TALY").trim(),
        website_url: String(metadata.website_url || "").trim(),
      },
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode || 500);
    console.error("[TALY_STRIPE_CHECKOUT] Failed to verify campaign checkout session", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    sendJson(res, statusCode, {
      error: getSafePublicStripeErrorMessage(error, "Unable to verify ads checkout right now."),
    });
  }
}
