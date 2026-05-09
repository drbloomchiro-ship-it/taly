import assert from "node:assert/strict";
import test from "node:test";

import { buildUserFromVerifiedSupabaseClaims } from "./supabase-admin.js";

test("verified Supabase claims map to the authenticated TALY user shape", () => {
  const user = buildUserFromVerifiedSupabaseClaims({
    sub: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    role: "authenticated",
    email: "CREATOR@TALY.TEST",
    app_metadata: { provider: "email" },
    user_metadata: { name: "Creator" },
  });

  assert.equal(user.id, "00000000-0000-4000-8000-000000000001");
  assert.equal(user.email, "creator@taly.test");
  assert.equal(user.role, "authenticated");
  assert.deepEqual(user.app_metadata, { provider: "email" });
  assert.deepEqual(user.user_metadata, { name: "Creator" });
});

test("verified Supabase claims still require a subject", () => {
  assert.throws(
    () => buildUserFromVerifiedSupabaseClaims({ email: "creator@taly.test" }),
    /Unable to resolve the authenticated TALY user/,
  );
});
