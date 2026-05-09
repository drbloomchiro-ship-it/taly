import assert from "node:assert/strict";
import test from "node:test";

import onboardingLinkHandler from "./onboarding-link.js";
import payoutStatusHandler from "./payout-status.js";

function createResponseCapture() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(value) {
      this.body = String(value || "");
    },
    json() {
      return JSON.parse(this.body || "{}");
    },
  };
}

test("creator Stripe onboarding rejects missing Supabase token with 401", async () => {
  const res = createResponseCapture();

  await onboardingLinkHandler(
    {
      method: "POST",
      headers: {},
      body: {
        fullLegalName: "Audit User",
        country: "US",
        classification: "Individual / Sole Proprietor",
      },
    },
    res,
  );

  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "Sign in is required before secure verification can begin.");
  assert.doesNotMatch(res.json().error, /supabase|access token|pkce/i);
});

test("creator payout status rejects missing Supabase token with 401", async () => {
  const res = createResponseCapture();

  await payoutStatusHandler(
    {
      method: "GET",
      headers: {},
      query: {},
    },
    res,
  );

  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "Sign in is required to load creator payout status.");
  assert.doesNotMatch(res.json().error, /supabase|access token|pkce/i);
});
