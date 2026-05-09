import assert from "node:assert/strict";
import test from "node:test";

import {
  buildBillingLifecycleFreshnessMarker,
  getForcedBillingStatusForWebhookEvent,
  shouldIgnoreStaleBillingLifecycleEvent,
} from "./webhook.js";

function subscription(status = "active") {
  return {
    id: "sub_test_123",
    customer: "cus_test_123",
    status,
  };
}

function applyLifecycleEvent(currentBillingState, { eventCreated, eventId, eventType, status }) {
  const incomingMarker = buildBillingLifecycleFreshnessMarker({
    eventCreated,
    eventId,
    eventType,
    subscription: subscription(status),
  });

  if (shouldIgnoreStaleBillingLifecycleEvent(currentBillingState, incomingMarker)) {
    return currentBillingState;
  }

  return {
    ...currentBillingState,
    billingStatus: getForcedBillingStatusForWebhookEvent(eventType) || status,
    stripeCustomerId: "cus_test_123",
    stripeSubscriptionId: "sub_test_123",
    subscriptionLifecycleFreshness: incomingMarker,
  };
}

test("delete after active applies the newer expired lifecycle state", () => {
  const activeState = applyLifecycleEvent({}, {
    eventCreated: 100,
    eventId: "evt_active",
    eventType: "customer.subscription.updated",
    status: "active",
  });

  const deletedState = applyLifecycleEvent(activeState, {
    eventCreated: 200,
    eventId: "evt_deleted",
    eventType: "customer.subscription.deleted",
    status: "canceled",
  });

  assert.equal(deletedState.billingStatus, "expired");
  assert.equal(deletedState.subscriptionLifecycleFreshness.eventId, "evt_deleted");
  assert.equal(deletedState.subscriptionLifecycleFreshness.eventCreated, 200);
});

test("older active after delete is ignored", () => {
  const deletedState = applyLifecycleEvent({}, {
    eventCreated: 200,
    eventId: "evt_deleted",
    eventType: "customer.subscription.deleted",
    status: "canceled",
  });

  const afterOlderActive = applyLifecycleEvent(deletedState, {
    eventCreated: 100,
    eventId: "evt_active_old",
    eventType: "customer.subscription.updated",
    status: "active",
  });

  assert.equal(afterOlderActive.billingStatus, "expired");
  assert.equal(afterOlderActive.subscriptionLifecycleFreshness.eventId, "evt_deleted");
});

test("invoice.payment_failed syncs billing state to expired", () => {
  const failedPaymentState = applyLifecycleEvent({}, {
    eventCreated: 300,
    eventId: "evt_payment_failed",
    eventType: "invoice.payment_failed",
    status: "active",
  });

  assert.equal(failedPaymentState.billingStatus, "expired");
  assert.equal(failedPaymentState.subscriptionLifecycleFreshness.eventType, "invoice.payment_failed");
});

test("duplicate relevant webhook delivery remains idempotent", () => {
  const firstState = applyLifecycleEvent({}, {
    eventCreated: 400,
    eventId: "evt_duplicate",
    eventType: "customer.subscription.updated",
    status: "active",
  });

  const duplicateState = applyLifecycleEvent(firstState, {
    eventCreated: 400,
    eventId: "evt_duplicate",
    eventType: "customer.subscription.updated",
    status: "active",
  });

  assert.deepEqual(duplicateState, firstState);
});
