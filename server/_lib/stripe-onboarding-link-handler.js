import {
  getStripeClient,
  readJsonBody,
  sendJson,
} from "./stripe.js";
import {
  assertStripeConnectEnvironment,
  buildCreatorStripeAccountPrefill,
  buildCreatorStripeBusinessProfile,
  buildCreatorConnectStatusResponse,
  buildSafeCreatorMonetizationState,
  buildStoredStripeConnectStatus,
  canDirectlyReuseStoredStripeConnectAccount,
  buildStripeConnectReturnUrl,
  derivePayoutStatus,
  resolveOrCreateStripeConnectAccount,
  updateStripeAccountBusinessProfile,
} from "./creator-connect.js";
import {
  insertCreatorPayoutAuditLogAdmin,
  loadPublicUserProfileAdmin,
  loadUserAppStateAdmin,
  resolveAuthenticatedUserFromRequest,
  upsertUserAppStateAdmin,
} from "./supabase-admin.js";
import { saveStripeAccountForUser } from "./economy.js";

const CONNECT_AUTH_TIMEOUT_MS = 6500;
const CONNECT_REUSED_ACCOUNT_PERSISTENCE_TIMEOUT_MS = 650;
const CONNECT_NEW_ACCOUNT_PERSISTENCE_TIMEOUT_MS = 2500;

function nowMs() {
  return Date.now();
}

function elapsedMs(startedAt) {
  return Math.max(0, nowMs() - startedAt);
}

function withTimeout(promise, timeoutMs, label) {
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms.`));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId);
  });
}

function normalizeCountry(value) {
  const normalized = String(value || "").trim();
  if (!normalized) {
    return "US";
  }

  const upper = normalized.toUpperCase();
  if (/^[A-Z]{2}$/.test(upper)) {
    return upper;
  }

  const knownCountries = {
    "UNITED STATES": "US",
    USA: "US",
    AMERICA: "US",
    CANADA: "CA",
    "UNITED KINGDOM": "GB",
    UK: "GB",
    BRITAIN: "GB",
    AUSTRALIA: "AU",
    NEWZEALAND: "NZ",
    "NEW ZEALAND": "NZ",
  };

  return knownCountries[upper] || "US";
}

function mapClassificationToBusinessType(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return /(llc|partnership|corporation|company)/.test(normalized) ? "company" : "individual";
}

function firstNonEmptyString(...values) {
  for (const value of values) {
    const normalized = String(value || "").trim();
    if (normalized) {
      return normalized;
    }
  }

  return "";
}

function resolveCreatorBusinessIdentity({ body = {}, publicUserProfile = null, authenticatedUser = null, legalName = "" } = {}) {
  const metadata = authenticatedUser?.user_metadata && typeof authenticatedUser.user_metadata === "object"
    ? authenticatedUser.user_metadata
    : {};

  return {
    legalName,
    displayName: firstNonEmptyString(
      body.creatorDisplayName,
      body.displayName,
      publicUserProfile?.display_name,
      metadata.display_name,
      metadata.full_name,
      metadata.name,
      legalName,
    ),
    handle: firstNonEmptyString(
      body.creatorHandle,
      body.handle,
      publicUserProfile?.username,
      metadata.user_name,
      metadata.username,
      metadata.preferred_username,
      metadata.nickname,
    ),
    website: firstNonEmptyString(
      body.creatorWebsite,
      body.website,
      metadata.website,
    ),
    profileUrl: firstNonEmptyString(
      body.creatorProfileUrl,
      body.profileUrl,
    ),
  };
}

function isAuthError(error) {
  return /supabase access token|authenticated taly user|auth verification/i.test(
    error instanceof Error ? error.message : String(error || ""),
  );
}

function getSafeStripeConnectErrorMessage(error) {
  const rawMessage = error instanceof Error ? error.message : String(error || "");
  if (/responsibilities|managing losses|platform-profile|negative balances/i.test(rawMessage)) {
    return "Creator verification is temporarily unavailable while TALY finishes Stripe Connect payout responsibility setup.";
  }

  if (/cannot request the [`']?transfers[`']? capability without the [`']?card_payments[`']? capability/i.test(rawMessage)) {
    return "Creator verification is temporarily unavailable while TALY finishes Stripe Connect capability setup.";
  }

  if (/connect is not configured|live stripe connect|not configured for live|production payouts/i.test(rawMessage)) {
    return "Creator payouts are not configured for live onboarding right now.";
  }

  if (isAuthError(error)) {
    return "Sign in is required before secure verification can begin.";
  }

  return "Unable to start secure Stripe verification right now.";
}

async function createStripeAccountLink(stripe, req, accountId) {
  return await stripe.accountLinks.create({
    account: accountId,
    refresh_url: buildStripeConnectReturnUrl(req, "/creator-dashboard", {
      creatorStripeRefresh: "1",
    }),
    return_url: buildStripeConnectReturnUrl(req, "/creator-dashboard", {
      creatorStripeReturn: "1",
    }),
    type: "account_onboarding",
  });
}

function derivePayoutStatusFromStoredStatus(storedStatus = {}, fallbackLivemode = null) {
  return {
    payoutStatus: String(storedStatus.payoutStatus || "onboarding_started").trim(),
    onboardingCompleted: Boolean(storedStatus.onboardingCompleted),
    chargesEnabled: Boolean(storedStatus.chargesEnabled),
    payoutsEnabled: Boolean(storedStatus.payoutsEnabled),
    requirementsCurrentlyDue: Array.isArray(storedStatus.requirementsCurrentlyDue)
      ? storedStatus.requirementsCurrentlyDue
      : [],
    requirementsEventuallyDue: Array.isArray(storedStatus.requirementsEventuallyDue)
      ? storedStatus.requirementsEventuallyDue
      : [],
    requirementsPastDue: Array.isArray(storedStatus.requirementsPastDue)
      ? storedStatus.requirementsPastDue
      : [],
    requirementsDueCount: Number(storedStatus.requirementsDueCount || 0),
    restrictionReason: String(storedStatus.restrictionReason || "").trim(),
    livemode:
      typeof storedStatus.stripeLivemode === "boolean"
        ? storedStatus.stripeLivemode
        : typeof fallbackLivemode === "boolean"
          ? fallbackLivemode
          : null,
  };
}

function getPersistenceTimeoutMs(accountResult = {}) {
  return accountResult.reusedExistingAccount
    ? CONNECT_REUSED_ACCOUNT_PERSISTENCE_TIMEOUT_MS
    : CONNECT_NEW_ACCOUNT_PERSISTENCE_TIMEOUT_MS;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  const requestStartedAt = nowMs();
  const timing = {};

  try {
    const authStartedAt = nowMs();
    const authenticatedUser = await resolveAuthenticatedUserFromRequest(req, {
      timeoutMs: CONNECT_AUTH_TIMEOUT_MS,
      maxAttempts: 1,
      retryDelayMs: 0,
    });
    const resolvedUserId = authenticatedUser.id;
    timing.authMs = elapsedMs(authStartedAt);

    const initStartedAt = nowMs();
    const stripe = getStripeClient();
    const stripeRuntime = assertStripeConnectEnvironment();
    const fallbackStripeLivemode =
      stripeRuntime.stripeMode === "live" ? true : stripeRuntime.stripeMode === "test" ? false : null;
    const body = await readJsonBody(req);
    timing.initMs = elapsedMs(initStartedAt);

    const legalName = String(body?.fullLegalName || "").trim();
    const classification = String(body?.classification || "Individual / Sole Proprietor").trim();
    const country = normalizeCountry(body?.country);
    const businessType = mapClassificationToBusinessType(classification);
    const sourceRoute = String(body?.sourceRoute || "/creator-dashboard").trim() || "/creator-dashboard";

    if (!legalName) {
      throw new Error("A full legal name is required before secure verification can begin.");
    }

    const stateLoadStartedAt = nowMs();
    const [currentAppState, publicUserProfile] = await Promise.all([
      loadUserAppStateAdmin(resolvedUserId),
      loadPublicUserProfileAdmin(resolvedUserId),
    ]);
    timing.stateLoadMs = elapsedMs(stateLoadStartedAt);
    const existingCreatorMonetization =
      currentAppState?.creator_monetization && typeof currentAppState.creator_monetization === "object"
        ? currentAppState.creator_monetization
        : {};
    const creatorBusinessIdentity = resolveCreatorBusinessIdentity({
      body,
      publicUserProfile,
      authenticatedUser,
      legalName,
    });
    const creatorBusinessProfile = buildCreatorStripeBusinessProfile(creatorBusinessIdentity);
    const creatorStripeAccountPrefill = buildCreatorStripeAccountPrefill({
      businessProfile: creatorBusinessProfile,
      businessType,
      legalName,
    });
    const accountPayload = {
      country,
      business_type: businessType,
      controller: {
        fees: {
          payer: "account",
        },
        losses: {
          payments: "stripe",
        },
        requirement_collection: "stripe",
        stripe_dashboard: {
          type: "full",
        },
      },
      metadata: {
        taly_user_id: resolvedUserId,
        taly_source_route: sourceRoute,
        taly_flow: "creator_tax_setup",
        taly_creator_handle: creatorBusinessIdentity.handle,
        taly_creator_profile_url: creatorBusinessProfile.url || "",
      },
      capabilities: {
        card_payments: {
          requested: true,
        },
        transfers: {
          requested: true,
        },
      },
      ...creatorStripeAccountPrefill,
    };
    const checkedAt = new Date().toISOString();
    let accountResult;
    let accountLink;
    let derived;
    let verificationStatus = "pending_action";

    console.info("[TALY_STRIPE_WORKFLOW] Creator onboarding endpoint called", {
      endpoint: "/api/stripe/onboarding-link",
      hasAuthUser: Boolean(resolvedUserId),
      stripeMode: stripeRuntime.stripeMode,
      country,
      businessType,
    });

    if (canDirectlyReuseStoredStripeConnectAccount(existingCreatorMonetization, stripeRuntime)) {
      const directReuseStartedAt = nowMs();
      const storedStatus = buildStoredStripeConnectStatus(existingCreatorMonetization, fallbackStripeLivemode);
      const storedAccountId = String(storedStatus.stripeAccountId || "").trim();

      if (storedAccountId) {
        try {
          const accountLinkStartedAt = nowMs();
          accountLink = await createStripeAccountLink(stripe, req, storedAccountId);
          timing.accountLinkMs = elapsedMs(accountLinkStartedAt);
          timing.accountMs = elapsedMs(directReuseStartedAt);
          timing.accountPath = "stored_connect_account";
          accountResult = {
            account: {
              id: storedAccountId,
            },
            reusedExistingAccount: true,
            replacedLegacyAccount: false,
            directReusedStoredAccount: true,
          };
          derived = derivePayoutStatusFromStoredStatus(storedStatus, fallbackStripeLivemode);
          verificationStatus =
            storedStatus.verificationStatus || (derived.onboardingCompleted ? "verified" : "pending_action");
        } catch (error) {
          timing.storedAccountLinkFailedMs = elapsedMs(directReuseStartedAt);
          console.warn("[TALY_CONNECT_ONBOARDING] Stored Connect account fast path failed; falling back to account verification.", {
            userId: resolvedUserId,
            stripeAccountId: storedAccountId,
            error: error instanceof Error ? error.message : String(error || ""),
          });
          accountResult = null;
          accountLink = null;
          derived = null;
        }
      }
    }

    if (!accountResult || !accountLink || !derived) {
      const accountStartedAt = nowMs();
      accountResult = await resolveOrCreateStripeConnectAccount(stripe, existingCreatorMonetization, accountPayload);
      timing.accountMs = elapsedMs(accountStartedAt);
      let account = accountResult.account;
      if (accountResult.reusedExistingAccount) {
        const businessProfileUpdateStartedAt = nowMs();
        void updateStripeAccountBusinessProfile(stripe, account.id, creatorBusinessProfile, {
          businessType,
          legalName,
        }).then(() => {
          console.info("[TALY_CONNECT_ONBOARDING] Existing Connect account profile refresh finished", {
            userId: resolvedUserId,
            stripeAccountId: account.id,
            durationMs: elapsedMs(businessProfileUpdateStartedAt),
          });
        });
      }
      derived = derivePayoutStatus(account, fallbackStripeLivemode);
      verificationStatus = derived.onboardingCompleted ? "verified" : "pending_action";

      const accountLinkStartedAt = nowMs();
      accountLink = await createStripeAccountLink(stripe, req, account.id);
      timing.accountLinkMs = elapsedMs(accountLinkStartedAt);
    }

    const account = accountResult.account;

    const nextCreatorMonetization = buildSafeCreatorMonetizationState(existingCreatorMonetization, {
      legalName,
      country,
      classification,
      stripeAccountId: account.id,
      businessType,
      verificationStatus,
      onboardingCompleted: derived.onboardingCompleted,
      stripeLivemode: derived.livemode,
      stripeOnboardingStarted: true,
      chargesEnabled: derived.chargesEnabled,
      payoutsEnabled: derived.payoutsEnabled,
      payoutStatus: derived.payoutStatus,
      checkedAt,
      restrictionReason: derived.restrictionReason,
      requirementsDueCount: derived.requirementsDueCount,
      requirementsCurrentlyDue: derived.requirementsCurrentlyDue,
      requirementsEventuallyDue: derived.requirementsEventuallyDue,
      requirementsPastDue: derived.requirementsPastDue,
      requirementsDisabledReason: derived.restrictionReason,
      submittedAt:
        derived.onboardingCompleted && !existingCreatorMonetization?.tax?.submittedAt
          ? checkedAt
          : existingCreatorMonetization?.tax?.submittedAt || "",
      auditEvent: {
        event: accountResult.reusedExistingAccount ? "payout_onboarding_redirected" : "payout_setup_started",
        user_id: resolvedUserId,
        stripe_account_id: account.id,
        timestamp: checkedAt,
        payout_status: derived.payoutStatus,
      },
    });

    const persistenceStartedAt = nowMs();
    const persistencePromise = Promise.all([
      upsertUserAppStateAdmin(resolvedUserId, {
        creatorMonetization: nextCreatorMonetization,
      }),
      saveStripeAccountForUser(resolvedUserId, account.id),
      insertCreatorPayoutAuditLogAdmin({
        userId: resolvedUserId,
        stripeAccountId: account.id,
        eventName: accountResult.reusedExistingAccount ? "payout_onboarding_redirected" : "payout_setup_started",
        payoutStatus: derived.payoutStatus,
        createdAt: checkedAt,
        metadata: {
          source_route: sourceRoute,
          country,
          business_type: businessType,
          stripe_livemode: derived.livemode,
          replaced_legacy_account: accountResult.replacedLegacyAccount,
          requirements_due_count: derived.requirementsDueCount,
        },
      }),
    ]);
    try {
      const persistenceTimeoutMs = getPersistenceTimeoutMs(accountResult);
      await withTimeout(persistencePromise, persistenceTimeoutMs, "creator onboarding persistence");
      timing.persistenceMs = elapsedMs(persistenceStartedAt);
      timing.persistenceDeadlineMs = persistenceTimeoutMs;
    } catch (persistenceError) {
      timing.persistenceDeferredMs = elapsedMs(persistenceStartedAt);
      timing.persistenceDeadlineMs = getPersistenceTimeoutMs(accountResult);
      console.warn("[TALY_CONNECT_ONBOARDING] Deferred creator onboarding persistence", {
        userId: resolvedUserId,
        stripeAccountId: account.id,
        error: persistenceError instanceof Error ? persistenceError.message : String(persistenceError || ""),
        timing,
      });
      persistencePromise.catch((deferredError) => {
        console.warn("[TALY_CONNECT_ONBOARDING] Deferred creator onboarding persistence failed", {
          userId: resolvedUserId,
          stripeAccountId: account.id,
          error: deferredError instanceof Error ? deferredError.message : String(deferredError || ""),
        });
      });
    }
    timing.totalMs = elapsedMs(requestStartedAt);

    console.info("[TALY_CONNECT_ONBOARDING] Created Stripe onboarding link", {
      userId: resolvedUserId,
      stripeAccountId: account.id,
      reusedExistingAccount: accountResult.reusedExistingAccount,
      replacedLegacyAccount: accountResult.replacedLegacyAccount,
      payoutStatus: derived.payoutStatus,
      requirementsDueCount: derived.requirementsDueCount,
      stripeMode: stripeRuntime.stripeMode,
      hasStripeUrl: Boolean(accountLink?.url),
      timing,
    });

    sendJson(
      res,
      200,
      {
        url: accountLink.url,
        verificationStatus: nextCreatorMonetization.tax.verificationStatus,
        ...buildCreatorConnectStatusResponse({
          stripeAccountId: account.id,
          stripeLivemode: derived.livemode,
          stripeOnboardingStarted: true,
          onboardingCompleted: derived.onboardingCompleted,
          chargesEnabled: derived.chargesEnabled,
          payoutsEnabled: derived.payoutsEnabled,
          payoutStatus: derived.payoutStatus,
          checkedAt,
          country,
          businessType,
          restrictionReason: derived.restrictionReason,
          requirementsDueCount: derived.requirementsDueCount,
          requirementsCurrentlyDue: derived.requirementsCurrentlyDue,
          requirementsEventuallyDue: derived.requirementsEventuallyDue,
          requirementsPastDue: derived.requirementsPastDue,
        }),
      },
    );
  } catch (error) {
    console.error("[TALY_CONNECT_ONBOARDING] Failed to create Stripe onboarding link", {
      errorMessage: error instanceof Error ? error.message : String(error || ""),
      timing: {
        ...timing,
        totalMs: elapsedMs(requestStartedAt),
      },
    });
    sendJson(res, isAuthError(error) ? 401 : 500, {
      error: getSafeStripeConnectErrorMessage(error),
    });
  }
}
