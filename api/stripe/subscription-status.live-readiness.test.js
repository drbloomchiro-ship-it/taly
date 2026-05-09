import assert from "node:assert/strict";
import test from "node:test";

import { resolveSubscriptionSnapshotUserId } from "./subscription-status.js";

test("subscription status ownership resolves checkout session linkage first", () => {
  const userId = resolveSubscriptionSnapshotUserId(
    {
      metadata: { user_id: "user_from_session" },
      client_reference_id: "user_from_reference",
    },
    {
      metadata: { user_id: "user_from_subscription" },
    },
  );

  assert.equal(userId, "user_from_session");
});

test("subscription status ownership can fall back to subscription metadata", () => {
  const userId = resolveSubscriptionSnapshotUserId(
    {
      metadata: {},
      client_reference_id: "",
    },
    {
      metadata: { taly_user_id: "user_from_subscription" },
    },
  );

  assert.equal(userId, "user_from_subscription");
});
