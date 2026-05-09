import assert from "node:assert/strict";
import test from "node:test";

import {
  assertStripeConnectEnvironment,
  buildCreatorStripeAccountPrefill,
  buildStoredStripeConnectStatus,
  buildCreatorStripeBusinessProfile,
  canDirectlyReuseStoredStripeConnectAccount,
  derivePayoutStatus,
  isProductionStripeRuntime,
  resolveOrCreateStripeConnectAccount,
  resolveStripeAccountLivemode,
} from "../../server/_lib/creator-connect.js";
import {
  getStripeClient,
  isStripeTestModeAllowedInProduction,
} from "../../server/_lib/stripe.js";

function withEnv(overrides, run) {
  const previous = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    previous.set(key, process.env[key]);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  try {
    return run();
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

test("creator connect keeps production live-key guard enabled by default", () => {
  withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_CONNECT_ALLOW_TEST_MODE_IN_PRODUCTION: undefined,
    },
    () => {
      assert.equal(isProductionStripeRuntime(), true);
      assert.equal(isStripeTestModeAllowedInProduction(), false);
      assert.throws(
        () => assertStripeConnectEnvironment(),
        /Creator payouts are not configured for live use right now\./,
      );
      assert.throws(
        () => getStripeClient({ allowTestModeInProduction: false }),
        /Stripe is not configured for live payments on this deployment\./,
      );
    },
  );
});

test("creator connect can explicitly allow production test-mode onboarding during rollout", () => {
  withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_CONNECT_ALLOW_TEST_MODE_IN_PRODUCTION: "true",
    },
    () => {
      const runtime = assertStripeConnectEnvironment();
      const stripe = getStripeClient({ allowTestModeInProduction: true });

      assert.equal(runtime.runtimeIsProduction, true);
      assert.equal(runtime.allowProductionTestKey, true);
      assert.equal(runtime.stripeMode, "test");
      assert.equal(typeof stripe.accountLinks.create, "function");
    },
  );
});

test("creator connect accepts a live runtime account when Stripe omits livemode on create", async () => {
  await withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_123",
      STRIPE_CONNECT_ALLOW_TEST_MODE_IN_PRODUCTION: undefined,
    },
    async () => {
      const stripe = {
        accounts: {
          create: async () => ({
            id: "acct_live_missing_flag",
            object: "account",
            details_submitted: false,
            charges_enabled: false,
            payouts_enabled: false,
            requirements: {},
          }),
        },
      };

      const result = await resolveOrCreateStripeConnectAccount(stripe, {}, { country: "US" });
      const livemode = resolveStripeAccountLivemode(result.account, true);
      const derived = derivePayoutStatus(result.account, livemode);

      assert.equal(result.account.id, "acct_live_missing_flag");
      assert.equal(livemode, true);
      assert.equal(derived.livemode, true);
      assert.equal(derived.payoutStatus, "onboarding_incomplete");
    },
  );
});

test("creator connect can directly reuse an existing pending-verification account", () => {
  withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_123",
      STRIPE_CONNECT_ALLOW_TEST_MODE_IN_PRODUCTION: undefined,
    },
    () => {
      const runtime = assertStripeConnectEnvironment();
      const existingState = {
        tax: {
          stripeAccountId: "acct_existing_live",
          stripeLivemode: true,
          verificationStatus: "pending_action",
        },
        payment: {
          stripeAccountId: "acct_existing_live",
          stripeLivemode: true,
          stripeOnboardingStarted: true,
          payoutStatus: "pending_verification",
          country: "US",
          businessType: "individual",
        },
      };

      assert.equal(canDirectlyReuseStoredStripeConnectAccount(existingState, runtime), true);

      const storedStatus = buildStoredStripeConnectStatus(existingState, true);
      assert.equal(storedStatus.stripeAccountId, "acct_existing_live");
      assert.equal(storedStatus.payoutStatus, "pending_verification");
      assert.equal(storedStatus.verificationStatus, "pending_action");
      assert.equal(storedStatus.stripeOnboardingStarted, true);
    },
  );
});

test("creator connect refuses direct reuse of a stored test account in production", () => {
  withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_123",
      STRIPE_CONNECT_ALLOW_TEST_MODE_IN_PRODUCTION: undefined,
    },
    () => {
      const runtime = assertStripeConnectEnvironment();
      const existingState = {
        tax: {
          stripeAccountId: "acct_existing_test",
          stripeLivemode: false,
        },
        payment: {
          stripeAccountId: "acct_existing_test",
          stripeLivemode: false,
          stripeOnboardingStarted: true,
        },
      };

      assert.equal(canDirectlyReuseStoredStripeConnectAccount(existingState, runtime), false);
    },
  );
});

test("creator connect reuses a compatible stored account instead of creating a duplicate", async () => {
  await withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_123",
      STRIPE_CONNECT_ALLOW_TEST_MODE_IN_PRODUCTION: undefined,
    },
    async () => {
      const accountPayload = {
        country: "US",
        business_type: "individual",
        controller: {
          fees: { payer: "account" },
          losses: { payments: "stripe" },
          requirement_collection: "stripe",
          stripe_dashboard: { type: "full" },
        },
        business_profile: {
          name: "Avery Lee",
          url: "https://www.talyvote.com/profile/avery.lee",
        },
      };
      let createCount = 0;
      let retrieveCount = 0;
      const stripe = {
        accounts: {
          retrieve: async () => {
            retrieveCount += 1;
            return {
              id: "acct_existing_live",
              livemode: true,
              details_submitted: false,
              controller: accountPayload.controller,
              business_profile: accountPayload.business_profile,
              charges_enabled: false,
              payouts_enabled: false,
              requirements: {},
            };
          },
          create: async () => {
            createCount += 1;
            return { id: "acct_duplicate" };
          },
        },
      };

      const result = await resolveOrCreateStripeConnectAccount(
        stripe,
        {
          tax: {
            stripeAccountId: "acct_existing_live",
            stripeLivemode: true,
          },
          payment: {
            stripeAccountId: "acct_existing_live",
            stripeLivemode: true,
          },
        },
        accountPayload,
      );

      assert.equal(result.account.id, "acct_existing_live");
      assert.equal(result.reusedExistingAccount, true);
      assert.equal(result.replacedLegacyAccount, false);
      assert.equal(retrieveCount, 1);
      assert.equal(createCount, 0);
    },
  );
});

test("creator connect creates new accounts with a deterministic idempotency key", async () => {
  await withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_123",
      STRIPE_CONNECT_ALLOW_TEST_MODE_IN_PRODUCTION: undefined,
    },
    async () => {
      let receivedOptions = null;
      const stripe = {
        accounts: {
          create: async (payload, options) => {
            receivedOptions = options;
            return {
              ...payload,
              id: "acct_new_idempotent",
              livemode: true,
              details_submitted: false,
              charges_enabled: false,
              payouts_enabled: false,
              requirements: {},
            };
          },
        },
      };

      const result = await resolveOrCreateStripeConnectAccount(stripe, {}, {
        country: "US",
        business_type: "individual",
        metadata: {
          taly_user_id: "user_123",
        },
      });

      assert.equal(result.account.id, "acct_new_idempotent");
      assert.equal(result.reusedExistingAccount, false);
      assert.equal(receivedOptions?.idempotencyKey, "taly-connect-account:live:user_123:us:individual");
    },
  );
});

test("creator connect flags payout details as required when Stripe still needs an external account", () => {
  const derived = derivePayoutStatus(
    {
      id: "acct_bank_needed",
      details_submitted: true,
      charges_enabled: true,
      payouts_enabled: false,
      requirements: {
        currently_due: ["external_account"],
        eventually_due: [],
        past_due: [],
        disabled_reason: "",
      },
    },
    true,
  );

  assert.equal(derived.payoutStatus, "payout_details_required");
  assert.equal(derived.payoutsEnabled, false);
});

test("creator connect business profile prefers a public TALY creator profile URL", () => {
  const businessProfile = buildCreatorStripeBusinessProfile({
    legalName: "Jane Creator",
    displayName: "Jane Edits",
    handle: "@jane.edits",
    website: "",
  });

  assert.equal(businessProfile.name, "Jane Edits");
  assert.equal(businessProfile.url, "https://www.talyvote.com/profile/jane.edits");
  assert.match(businessProfile.product_description, /Creators earn payouts on TALY/i);
  assert.match(businessProfile.product_description, /Fans discover creators on TALY/i);
});

test("creator connect business profile falls back to a public TALY profile URL without a website", () => {
  const businessProfile = buildCreatorStripeBusinessProfile({
    legalName: "Jordan Smith",
    displayName: "TALY Creator",
    handle: "",
    website: "",
  });

  assert.equal(businessProfile.name, "Jordan Smith");
  assert.equal(businessProfile.url, "https://www.talyvote.com/profile/jordan.smith");
  assert.match(businessProfile.product_description, /fan gifts/i);
});

test("creator connect business profile does not expose generic payout bucket names to Stripe", () => {
  const businessProfile = buildCreatorStripeBusinessProfile({
    legalName: "Avery Lee",
    displayName: "TALY Creator Payouts",
    handle: "",
    website: "",
  });

  assert.equal(businessProfile.name, "Avery Lee");
  assert.equal(businessProfile.url, "https://www.talyvote.com/profile/avery.lee");
});

test("creator connect account prefill includes the visible Stripe business name fields", () => {
  const businessProfile = buildCreatorStripeBusinessProfile({
    legalName: "Avery Lee",
    displayName: "TALY Creator Payouts",
    handle: "",
    website: "",
  });
  const individualPrefill = buildCreatorStripeAccountPrefill({
    businessProfile,
    businessType: "individual",
    legalName: "Avery Lee",
  });
  const companyPrefill = buildCreatorStripeAccountPrefill({
    businessProfile,
    businessType: "company",
    legalName: "Avery Lee LLC",
  });

  assert.equal(individualPrefill.business_profile.name, "Avery Lee");
  assert.deepEqual(individualPrefill.individual, {
    first_name: "Avery",
    last_name: "Lee",
  });
  assert.equal(companyPrefill.business_profile.name, "Avery Lee");
  assert.deepEqual(companyPrefill.company, {
    name: "Avery Lee",
  });
});

test("creator connect replaces a stale pending account with legacy generic Stripe profile fields", async () => {
  await withEnv(
    {
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_123",
      STRIPE_CONNECT_ALLOW_TEST_MODE_IN_PRODUCTION: undefined,
    },
    async () => {
      const accountPayload = {
        country: "US",
        business_type: "individual",
        controller: {
          fees: { payer: "account" },
          losses: { payments: "stripe" },
          requirement_collection: "stripe",
          stripe_dashboard: { type: "full" },
        },
        business_profile: {
          name: "Avery Lee",
          url: "https://www.talyvote.com/profile/avery.lee",
          product_description: "Creators earn payouts on TALY.",
        },
      };
      const stripe = {
        accounts: {
          retrieve: async () => ({
            id: "acct_stale",
            livemode: true,
            details_submitted: false,
            controller: accountPayload.controller,
            business_profile: {
              name: "TALY Creator Payouts",
              url: "",
            },
          }),
          create: async (payload) => ({
            ...payload,
            id: "acct_fresh",
            livemode: true,
            details_submitted: false,
            charges_enabled: false,
            payouts_enabled: false,
            requirements: {},
          }),
        },
      };

      const result = await resolveOrCreateStripeConnectAccount(
        stripe,
        {
          tax: {
            stripeAccountId: "acct_stale",
            stripeLivemode: true,
          },
          payment: {
            stripeAccountId: "acct_stale",
            stripeLivemode: true,
          },
        },
        accountPayload,
      );

      assert.equal(result.account.id, "acct_fresh");
      assert.equal(result.reusedExistingAccount, false);
      assert.equal(result.replacedLegacyAccount, true);
      assert.equal(result.account.business_profile.name, "Avery Lee");
      assert.equal(result.account.business_profile.url, "https://www.talyvote.com/profile/avery.lee");
    },
  );
});
