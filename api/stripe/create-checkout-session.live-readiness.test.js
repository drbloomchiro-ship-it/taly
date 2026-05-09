import assert from "node:assert/strict";
import test from "node:test";

import { getCheckoutAuthOptions } from "./create-checkout-session.js";

test("plan checkout auth allows slow Supabase verification before Stripe checkout", () => {
  const options = getCheckoutAuthOptions();

  assert.equal(options.maxAttempts, 1);
  assert.ok(
    options.timeoutMs >= 18_000,
    "plan checkout should not fail before Supabase's normal production auth timeout window",
  );
});
