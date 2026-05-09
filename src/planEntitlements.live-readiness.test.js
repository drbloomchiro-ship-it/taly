import assert from "node:assert/strict";
import test from "node:test";

import {
  buildPlanEntitlement,
  getEntitlementStatusMeta,
  getNormalizedSubscriptionState,
  hasPlanAccess,
} from "./planEntitlements.js";

const futurePeriodEnd = "2099-01-01T00:00:00.000Z";
const pastPeriodEnd = "2024-01-01T00:00:00.000Z";

test("active Stripe Pro subscription keeps Pro gating active", () => {
  const entitlement = buildPlanEntitlement({
    planName: "Pro",
    billingProvider: "stripe",
    billingStatus: "active",
    currentPeriodEnd: futurePeriodEnd,
  });

  assert.equal(entitlement.tier, "pro");
  assert.equal(entitlement.sourceTier, "pro");
  assert.equal(entitlement.subscriptionState, "active_pro");
  assert.equal(entitlement.hasBillingIssue, false);
  assert.equal(hasPlanAccess(entitlement.legacyName, "Pro"), true);
  assert.equal(getEntitlementStatusMeta(entitlement).tone, "active");
});

test("canceled subscription remains active only until current period end", () => {
  const entitlement = buildPlanEntitlement({
    planName: "Elite",
    billingProvider: "stripe",
    billingStatus: "canceled",
    cancelAtPeriodEnd: true,
    currentPeriodEnd: futurePeriodEnd,
  });

  assert.equal(entitlement.tier, "elite");
  assert.equal(entitlement.sourceTier, "elite");
  assert.equal(entitlement.subscriptionState, "canceled_active_until_period_end");
  assert.equal(entitlement.accessEndsAt, futurePeriodEnd);
  assert.equal(getEntitlementStatusMeta(entitlement).tone, "ending");
});

test("expired or fully canceled subscriptions fall back to Free gating", () => {
  const expired = buildPlanEntitlement({
    planName: "Elite",
    billingProvider: "stripe",
    billingStatus: "expired",
    currentPeriodEnd: pastPeriodEnd,
  });
  const canceledAfterPeriod = buildPlanEntitlement({
    planName: "Pro",
    billingProvider: "stripe",
    billingStatus: "canceled",
    currentPeriodEnd: pastPeriodEnd,
  });

  assert.equal(expired.tier, "free");
  assert.equal(expired.sourceTier, "elite");
  assert.equal(expired.subscriptionState, "expired");
  assert.equal(hasPlanAccess(expired.legacyName, "Pro"), false);
  assert.equal(getEntitlementStatusMeta(expired).detail, "Elite access ended. Free tools are active now.");

  assert.equal(canceledAfterPeriod.tier, "free");
  assert.equal(canceledAfterPeriod.sourceTier, "pro");
  assert.equal(canceledAfterPeriod.subscriptionState, "expired");
});

test("failed payment states surface billing risk instead of widening access", () => {
  const pastDue = buildPlanEntitlement({
    planName: "Pro",
    billingProvider: "stripe",
    billingStatus: "past_due",
    currentPeriodEnd: futurePeriodEnd,
  });
  const unpaid = buildPlanEntitlement({
    planName: "Elite",
    billingProvider: "stripe",
    billingStatus: "unpaid",
    currentPeriodEnd: futurePeriodEnd,
  });

  assert.equal(pastDue.tier, "pro");
  assert.equal(pastDue.subscriptionState, "past_due");
  assert.equal(pastDue.hasBillingIssue, true);
  assert.equal(getEntitlementStatusMeta(pastDue).tone, "warning");

  assert.equal(unpaid.tier, "free");
  assert.equal(unpaid.sourceTier, "elite");
  assert.equal(unpaid.subscriptionState, "expired");
  assert.equal(hasPlanAccess(unpaid.legacyName, "Elite"), false);
});

test("recovered subscription restores the paid tier after an expired state", () => {
  assert.equal(
    getNormalizedSubscriptionState({
      planName: "Pro",
      billingStatus: "expired",
      currentPeriodEnd: pastPeriodEnd,
    }),
    "expired",
  );

  const recovered = buildPlanEntitlement({
    planName: "Pro",
    billingProvider: "stripe",
    billingStatus: "active",
    currentPeriodEnd: futurePeriodEnd,
  });

  assert.equal(recovered.tier, "pro");
  assert.equal(recovered.sourceTier, "pro");
  assert.equal(recovered.subscriptionState, "active_pro");
  assert.equal(getEntitlementStatusMeta(recovered).shortLabel, "Active");
});
