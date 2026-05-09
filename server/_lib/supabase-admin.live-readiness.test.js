import assert from "node:assert/strict";
import test from "node:test";

import { assertPaymentRecordBelongsToUser } from "./supabase-admin.js";

test("payment idempotency accepts duplicate rows for the same TALY user", () => {
  assert.doesNotThrow(() => {
    assertPaymentRecordBelongsToUser({ user_id: "user_123" }, "user_123");
  });
});

test("payment idempotency rejects duplicate rows for another TALY user", () => {
  assert.throws(
    () => assertPaymentRecordBelongsToUser({ user_id: "user_123" }, "user_456"),
    /different TALY user/,
  );
});
