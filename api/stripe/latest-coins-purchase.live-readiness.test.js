import assert from "node:assert/strict";
import test from "node:test";

import { resolveCoinWalletSessionUserId } from "./latest-coins-purchase.js";

test("coin wallet status resolves owned checkout linkage from session metadata", () => {
  const userId = resolveCoinWalletSessionUserId({
    metadata: { user_id: "user_from_session" },
    client_reference_id: "user_from_reference",
    payment_intent: { metadata: { user_id: "user_from_intent" } },
  });

  assert.equal(userId, "user_from_session");
});

test("coin wallet status can fall back to payment intent metadata", () => {
  const userId = resolveCoinWalletSessionUserId({
    metadata: {},
    client_reference_id: "",
    payment_intent: { metadata: { userId: "user_from_intent" } },
  });

  assert.equal(userId, "user_from_intent");
});
