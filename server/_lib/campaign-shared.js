const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const CAMPAIGN_BATTLE_PACKAGE_AMOUNTS = [49, 149, 399];
export const MIN_DAILY_CAMPAIGN_BUDGET = 10;
export const MIN_ENTERPRISE_CAMPAIGN_BUDGET = 1000;

export function normalizeCampaignType(value = "battle") {
  const normalized = String(value || "").trim().toLowerCase();
  return ["battle", "creator", "challenge", "featured"].includes(normalized) ? normalized : "battle";
}

export function parseCampaignMoneyAmount(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, value);
  }

  const match = String(value || "").match(/(\d+(?:\.\d+)?)/);
  return match ? Math.max(0, Number(match[1])) : 0;
}

export function parseCampaignDurationDays(value) {
  const match = String(value || "").match(/(\d+)/);
  const parsed = match ? Number.parseInt(match[1], 10) : Number(value || 0);
  return Number.isFinite(parsed) && parsed > 0 ? Math.max(1, Math.round(parsed)) : 1;
}

export function normalizeCampaignBudgetMode(value = "battle") {
  const normalized = String(value || "").trim().toLowerCase();
  return ["battle", "daily", "enterprise"].includes(normalized) ? normalized : "battle";
}

export function normalizeCampaignUuid(value) {
  const normalized = String(value || "").trim();
  return UUID_PATTERN.test(normalized) ? normalized : "";
}

export function buildCampaignCheckoutDraft(body = {}) {
  const budgetDaily = parseCampaignMoneyAmount(body?.budget_daily || body?.budgetDaily || body?.daily_budget || body?.budget);
  const durationDays = parseCampaignDurationDays(body?.duration_days || body?.durationDays || body?.duration);
  const budgetMode = normalizeCampaignBudgetMode(body?.budget_mode || body?.budgetMode);
  const explicitBudgetTotal = parseCampaignMoneyAmount(body?.budget_total || body?.budgetTotal);
  const budgetTotal = explicitBudgetTotal || (budgetMode === "daily" || budgetMode === "enterprise" ? budgetDaily * durationDays : budgetDaily);
  const brandPayload = body?.brand && typeof body.brand === "object" ? body.brand : {};
  const brandName = String(
    brandPayload.business_name ||
      body?.brand_name ||
      body?.brandName ||
      body?.product_service ||
      body?.productService ||
      body?.title ||
      "TALY Campaign",
  ).trim();
  const title = String(body?.title || `${brandName} Campaign`).trim() || "TALY Campaign";

  return {
    title,
    brandName: brandName || title,
    websiteUrl: String(brandPayload.website_url || body?.website_url || body?.website || "").trim(),
    productService: String(body?.product_service || body?.productService || brandName || title).trim(),
    objective: String(body?.objective || "battle_participation").trim() || "battle_participation",
    category: String(body?.category || "Dance").trim() || "Dance",
    targetAudience:
      String(body?.target_audience || body?.targetAudience || body?.audience_type || body?.audienceType || "").trim() ||
      "Public voting",
    campaignType: normalizeCampaignType(body?.campaign_type || body?.campaignType),
    budgetMode,
    budgetDaily,
    durationDays,
    budgetTotal,
    deliverablePreferences:
      String(body?.deliverable_preferences || body?.deliverablePreferences || "").trim() ||
      "One TALY ad creative with campaign-linked metadata and disclosure where applicable.",
    startDate: String(body?.start_date || body?.startDate || "").trim(),
    endDate: String(body?.end_date || body?.endDate || "").trim(),
  };
}

export function getCampaignCheckoutAmountCents(draft) {
  const amount = Number(draft?.budgetTotal || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }

  return Math.round(amount * 100);
}

export function validateCampaignCheckoutDraft(draft) {
  const budgetMode = normalizeCampaignBudgetMode(draft?.budgetMode);
  const budgetDaily = Number(draft?.budgetDaily || 0);
  const budgetTotal = Number(draft?.budgetTotal || 0);

  if (!Number.isFinite(budgetDaily) || !Number.isFinite(budgetTotal) || budgetDaily <= 0 || budgetTotal <= 0) {
    return "Select a valid campaign budget before checkout.";
  }

  if (budgetMode === "battle") {
    const roundedTotal = Math.round(budgetTotal);
    if (!CAMPAIGN_BATTLE_PACKAGE_AMOUNTS.includes(roundedTotal) || roundedTotal !== Math.round(budgetDaily)) {
      return "Select a valid TALY battle sponsorship package.";
    }
  }

  if (budgetMode === "daily" && budgetDaily < MIN_DAILY_CAMPAIGN_BUDGET) {
    return `Select a daily campaign budget of at least $${MIN_DAILY_CAMPAIGN_BUDGET}.`;
  }

  if (budgetMode === "enterprise" && budgetDaily < MIN_ENTERPRISE_CAMPAIGN_BUDGET) {
    return `Select an enterprise campaign budget of at least $${MIN_ENTERPRISE_CAMPAIGN_BUDGET}.`;
  }

  return "";
}

export function buildCampaignSnapshot({ row, draft = {}, metadata = {}, sessionId = "", paid = false } = {}) {
  const createdAt = row?.created_at || new Date().toISOString();
  const durationDays = parseCampaignDurationDays(row?.duration || metadata.duration_days || draft.durationDays || 1);
  const budgetDaily = parseCampaignMoneyAmount(row?.budget || metadata.budget_daily || draft.budgetDaily || 0);
  const budgetTotal =
    parseCampaignMoneyAmount(metadata.budget_total || draft.budgetTotal || 0) || budgetDaily * durationDays;
  const campaignType = normalizeCampaignType(row?.campaign_type || metadata.campaign_type || draft.campaignType);
  const title = String(row?.name || metadata.title || draft.title || "TALY Campaign").trim();
  const brandName = String(metadata.brand_name || draft.brandName || draft.productService || "TALY").trim();

  return {
    id: row?.id || metadata.campaign_id || "",
    supabase_campaign_id: row?.id || metadata.supabase_campaign_id || metadata.campaign_id || "",
    brand_id: `brand-${String(brandName || "taly").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "taly"}`,
    title,
    product_service: brandName,
    objective: String(metadata.objective || draft.objective || "battle_participation").trim(),
    category: String(metadata.category || draft.category || "Dance").trim(),
    target_audience: String(metadata.target_audience || draft.targetAudience || "Public voting").trim(),
    budget_total: budgetTotal,
    budget_mode: normalizeCampaignBudgetMode(metadata.budget_mode || draft.budgetMode),
    budget_per_creator: 0,
    start_date: String(metadata.start_date || draft.startDate || createdAt.slice(0, 10)).trim(),
    end_date: String(metadata.end_date || draft.endDate || createdAt.slice(0, 10)).trim(),
    auto_invite_enabled: true,
    auto_approve_content: false,
    campaign_status: paid ? "funded" : "pending_payment",
    ai_generated_summary:
      String(metadata.ai_generated_summary || "").trim() ||
      `${brandName} campaign built for TALY creator activation.`,
    created_at: createdAt,
    billing_state: paid ? "funded" : "pending_payment",
    deliverable_preferences:
      String(metadata.deliverable_preferences || draft.deliverablePreferences || "").trim() ||
      "One TALY ad creative with campaign-linked metadata and disclosure where applicable.",
    campaign_type: campaignType,
    creator_count_desired: 0,
    payment_authorization_status: paid ? "authorized" : "pending",
    payment_authorized_at: paid ? new Date().toISOString() : "",
    stripe_checkout_session_id: sessionId,
  };
}
