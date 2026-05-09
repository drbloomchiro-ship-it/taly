import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCampaignCheckoutDraft,
  buildCampaignSnapshot,
  getCampaignCheckoutAmountCents,
  normalizeCampaignUuid,
  validateCampaignCheckoutDraft,
} from "../../server/_lib/campaign-shared.js";

test("campaign checkout draft charges total budget from daily spend and duration", () => {
  const draft = buildCampaignCheckoutDraft({
    title: "TALY Campaign",
    brand: { business_name: "TALY" },
    budget_daily: 10,
    budget_mode: "daily",
    duration: "3 days",
    campaign_type: "challenge",
  });

  assert.equal(draft.budgetMode, "daily");
  assert.equal(draft.budgetDaily, 10);
  assert.equal(draft.durationDays, 3);
  assert.equal(draft.budgetTotal, 30);
  assert.equal(draft.campaignType, "challenge");
  assert.equal(getCampaignCheckoutAmountCents(draft), 3000);
});

test("campaign checkout draft keeps per-battle pricing as a one-time amount", () => {
  const draft = buildCampaignCheckoutDraft({
    title: "TALY Battle Sponsorship",
    brand: { business_name: "TALY" },
    budget_daily: 49,
    budget_mode: "battle",
    duration: "7 days",
    campaign_type: "battle",
  });

  assert.equal(draft.budgetMode, "battle");
  assert.equal(draft.budgetDaily, 49);
  assert.equal(draft.durationDays, 7);
  assert.equal(draft.budgetTotal, 49);
  assert.equal(getCampaignCheckoutAmountCents(draft), 4900);
  assert.equal(validateCampaignCheckoutDraft(draft), "");
});

test("campaign checkout validation rejects manipulated battle pricing", () => {
  const draft = buildCampaignCheckoutDraft({
    title: "Manipulated Campaign",
    brand: { business_name: "TALY" },
    budget_daily: 1,
    budget_total: 1,
    budget_mode: "battle",
    duration: "7 days",
  });

  assert.equal(validateCampaignCheckoutDraft(draft), "Select a valid TALY battle sponsorship package.");
});

test("campaign checkout validation enforces daily campaign minimums", () => {
  const draft = buildCampaignCheckoutDraft({
    title: "Low Daily Campaign",
    brand: { business_name: "TALY" },
    budget_daily: 5,
    budget_mode: "daily",
    duration: "3 days",
  });

  assert.equal(validateCampaignCheckoutDraft(draft), "Select a daily campaign budget of at least $10.");
});

test("campaign snapshot maps Stripe metadata back into the advertising UI shape", () => {
  const campaign = buildCampaignSnapshot({
    row: {
      id: "5fa13288-9960-463f-9e13-e40823396f65",
      name: "Launch Push",
      campaign_type: "battle",
      budget: 25,
      duration: 7,
      created_at: "2026-04-29T12:00:00.000Z",
    },
    metadata: {
      brand_name: "TALY",
      budget_total: "175",
      target_audience: "High-intent voters",
    },
    sessionId: "cs_test_123",
    paid: true,
  });

  assert.equal(campaign.id, "5fa13288-9960-463f-9e13-e40823396f65");
  assert.equal(campaign.product_service, "TALY");
  assert.equal(campaign.budget_total, 175);
  assert.equal(campaign.billing_state, "funded");
  assert.equal(campaign.payment_authorization_status, "authorized");
});

test("campaign uuid normalization rejects malformed ids before Supabase queries", () => {
  assert.equal(normalizeCampaignUuid("5fa13288-9960-463f-9e13-e40823396f65"), "5fa13288-9960-463f-9e13-e40823396f65");
  assert.equal(normalizeCampaignUuid("not-a-uuid"), "");
});
