import assert from "node:assert/strict";
import test from "node:test";

import { buildCampaignPayload } from "./adsCheckoutClient.js";

test("advertising checkout payload keeps battle pricing one-time", () => {
  const payload = buildCampaignPayload({
    title: "Creator Launch",
    promotedItem: "TALY",
    budgetMode: "battle",
    budgetValue: "$49 / battle",
    duration: "7 days",
  });

  assert.equal(payload.budget_mode, "battle");
  assert.equal(payload.budget_daily, 49);
  assert.equal(payload.budget_total, 49);
  assert.equal(payload.budget, 49);
  assert.equal(payload.duration, "7 days");
});

test("advertising checkout payload multiplies daily budgets by duration", () => {
  const payload = buildCampaignPayload({
    title: "Creator Launch",
    promotedItem: "TALY",
    budgetMode: "daily",
    budgetValue: "$25/day",
    duration: "7 days",
  });

  assert.equal(payload.budget_mode, "daily");
  assert.equal(payload.budget_daily, 25);
  assert.equal(payload.budget_total, 175);
  assert.equal(payload.budget, 175);
});

test("advertising checkout payload infers daily budget labels without explicit mode", () => {
  const payload = buildCampaignPayload({
    title: "Creator Launch",
    promotedItem: "TALY",
    budgetValue: "$50 per day",
    duration: "3 days",
  });

  assert.equal(payload.budget_mode, "daily");
  assert.equal(payload.budget_daily, 50);
  assert.equal(payload.budget_total, 150);
});
