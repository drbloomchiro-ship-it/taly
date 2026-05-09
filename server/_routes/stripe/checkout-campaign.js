import {
  buildAbsoluteUrl,
  getRequestOrigin,
  getSafePublicStripeErrorMessage,
  getStripeClient,
  buildStripeIdempotencyKey,
  readJsonBody,
  sendJson,
} from "../../_lib/stripe.js";
import {
  ensurePublicUserRowAdmin,
  getSupabaseAdminClient,
  resolveAuthenticatedUserFromRequest,
} from "../../_lib/supabase-admin.js";
import {
  buildCampaignCheckoutDraft,
  buildCampaignSnapshot,
  getCampaignCheckoutAmountCents,
  normalizeCampaignUuid,
  validateCampaignCheckoutDraft,
} from "../../_lib/campaign-shared.js";

async function loadExistingCampaignRow(supabase, campaignId) {
  if (!campaignId) {
    return null;
  }

  const { data, error } = await supabase
    .from("campaigns")
    .select("id,user_id")
    .eq("id", campaignId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data || null;
}

async function upsertPendingCampaign({ authUser, draft, requestedCampaignId }) {
  const supabase = getSupabaseAdminClient();
  await ensurePublicUserRowAdmin(authUser.id);

  const existingCampaign = await loadExistingCampaignRow(supabase, requestedCampaignId);
  if (existingCampaign?.user_id && existingCampaign.user_id !== authUser.id) {
    const error = new Error("Campaign does not match the authenticated TALY account.");
    error.statusCode = 403;
    throw error;
  }

  const rowPayload = {
    ...(requestedCampaignId ? { id: requestedCampaignId } : {}),
    user_id: authUser.id,
    name: draft.title,
    campaign_type: draft.campaignType,
    budget: Math.round(draft.budgetDaily),
    duration: draft.durationDays,
    status: "pending_payment",
    paid: false,
  };

  const { data, error } = await supabase
    .from("campaigns")
    .upsert(rowPayload, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data;
}

function buildCampaignMetadata({ authUser, row, draft }) {
  const metadata = {
    product_type: "campaign",
    user_id: authUser.id,
    campaign_id: row.id,
    supabase_campaign_id: row.id,
    title: draft.title,
    brand_name: draft.brandName,
    website_url: draft.websiteUrl,
    product_service: draft.productService,
    campaign_type: draft.campaignType,
    objective: draft.objective,
    category: draft.category,
    target_audience: draft.targetAudience,
    budget_mode: draft.budgetMode,
    budget_daily: String(draft.budgetDaily),
    budget_total: String(draft.budgetTotal),
    duration_days: String(draft.durationDays),
    start_date: draft.startDate,
    end_date: draft.endDate,
    deliverable_preferences: draft.deliverablePreferences,
  };

  return Object.fromEntries(
    Object.entries(metadata).map(([key, value]) => [key, String(value || "").slice(0, 500)]),
  );
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const origin = getRequestOrigin(req);
    const draft = buildCampaignCheckoutDraft(body);
    const amountCents = getCampaignCheckoutAmountCents(draft);
    const draftValidationError = validateCampaignCheckoutDraft(draft);

    if (amountCents < 50) {
      sendJson(res, 400, { error: "Select a valid campaign budget before checkout." });
      return;
    }

    if (draftValidationError) {
      sendJson(res, 400, { error: draftValidationError });
      return;
    }

    let authUser = null;
    try {
      authUser = await resolveAuthenticatedUserFromRequest(req);
    } catch {
      sendJson(res, 401, { error: "Authentication is required to launch an ads campaign." });
      return;
    }

    const requestedCampaignId = normalizeCampaignUuid(body?.supabase_campaign_id || body?.campaign_id || body?.id);
    if ((body?.supabase_campaign_id || body?.campaign_id || body?.id) && !requestedCampaignId) {
      sendJson(res, 400, { error: "Campaign id is invalid." });
      return;
    }

    const row = await upsertPendingCampaign({ authUser, draft, requestedCampaignId });
    const stripe = getStripeClient();
    const metadata = buildCampaignMetadata({ authUser, row, draft });
    const clientCheckoutId = String(body?.clientCheckoutId || body?.client_checkout_id || "").trim();
    console.info("[TALY_STRIPE_WORKFLOW] Campaign checkout endpoint called", {
      endpoint: "/api/stripe/checkout-campaign",
      campaignId: row.id,
      campaignType: draft.campaignType,
      amountCents,
      hasAuthUser: Boolean(authUser.id),
    });
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        success_url: buildAbsoluteUrl(origin, "/advertising", {
          session_id: "{CHECKOUT_SESSION_ID}",
          campaign_id: row.id,
          funding: "success",
        }),
        cancel_url: buildAbsoluteUrl(origin, "/advertising", {
          campaign_id: row.id,
          funding: "cancel",
        }),
        billing_address_collection: "auto",
        customer_email: String(authUser?.email || "").trim().toLowerCase() || undefined,
        client_reference_id: authUser.id,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: amountCents,
              product_data: {
                name: `TALY Campaign: ${draft.title}`.slice(0, 120),
                description: `${draft.durationDays} day TALY campaign funding`.slice(0, 500),
                metadata: {
                  campaign_id: row.id,
                  product_type: "campaign",
                },
              },
            },
          },
        ],
        metadata,
        payment_intent_data: {
          metadata,
        },
      },
      {
        idempotencyKey: buildStripeIdempotencyKey(
          "campaign-checkout",
          [authUser.id, row.id, draft.campaignType, amountCents],
          clientCheckoutId,
        ),
      },
    );

    console.info("[TALY_STRIPE_CHECKOUT] Created campaign checkout session", {
      sessionId: session.id,
      campaignId: row.id,
      hasUserId: Boolean(authUser.id),
      amountCents,
      hasStripeUrl: Boolean(session.url),
    });

    sendJson(res, 200, {
      session_id: session.id,
      checkout_url: session.url,
      url: session.url,
      campaign_id: row.id,
      supabase_campaign_id: row.id,
      campaign: buildCampaignSnapshot({
        row,
        draft,
        metadata,
        sessionId: session.id,
        paid: false,
      }),
    });
  } catch (error) {
    const statusCode = Number(error?.statusCode || 500);
    console.error("[TALY_STRIPE_CHECKOUT] Failed to create campaign checkout session", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    sendJson(res, statusCode, {
      error: getSafePublicStripeErrorMessage(error, "Unable to start ads checkout right now."),
    });
  }
}
