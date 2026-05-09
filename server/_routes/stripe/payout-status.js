import {
  getRequestSearchParams,
  getSafePublicStripeErrorMessage,
  getStripeClient,
  sendJson,
} from "../../_lib/stripe.js";
import onboardingLinkHandler from "../../_lib/stripe-onboarding-link-handler.js";
import {
  assertStripeConnectEnvironment,
  buildCreatorConnectStatusResponse,
  buildResetCreatorConnectState,
  buildSafeCreatorMonetizationState,
  derivePayoutStatus,
  isProductionStripeRuntime,
  resolveStoredStripeLivemode,
} from "../../_lib/creator-connect.js";
import {
  insertCreatorPayoutAuditLogAdmin,
  loadUserAppStateAdmin,
  resolveAuthenticatedUserIdFromRequest,
  upsertUserAppStateAdmin,
} from "../../_lib/supabase-admin.js";
import { saveStripeAccountForUser } from "../../_lib/economy.js";

const CONNECT_STATUS_AUTH_TIMEOUT_MS = 6500;

function isAuthError(error) {
  return /supabase access token|authenticated taly user|auth verification/i.test(
    error instanceof Error ? error.message : String(error || ""),
  );
}

export default async function handler(req, res) {
  const requestStartedAt = Date.now();
  const timing = {};
  const searchParams = getRequestSearchParams(req);
  if (req.method === "POST" && searchParams.get("action") === "onboarding_link") {
    return onboardingLinkHandler(req, res);
  }

  if (req.method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const authStartedAt = Date.now();
    const resolvedUserId = await resolveAuthenticatedUserIdFromRequest(req, {
      timeoutMs: CONNECT_STATUS_AUTH_TIMEOUT_MS,
      maxAttempts: 1,
      retryDelayMs: 0,
    });
    timing.authMs = Date.now() - authStartedAt;
    const refresh = String(searchParams.get("refresh") || "").trim() === "1";
    const eventNameOverride = String(searchParams.get("event") || "").trim().toLowerCase();
    const stateStartedAt = Date.now();
    const currentAppState = await loadUserAppStateAdmin(resolvedUserId);
    timing.stateLoadMs = Date.now() - stateStartedAt;
    const creatorMonetization =
      currentAppState?.creator_monetization && typeof currentAppState.creator_monetization === "object"
        ? currentAppState.creator_monetization
        : {};
    const stripeAccountId = String(
      creatorMonetization?.payment?.stripeAccountId || creatorMonetization?.tax?.stripeAccountId || "",
    ).trim();

    if (!stripeAccountId) {
      sendJson(
        res,
        200,
        buildCreatorConnectStatusResponse({
          stripeAccountId: "",
          stripeOnboardingStarted: false,
          onboardingCompleted: false,
          chargesEnabled: false,
          payoutsEnabled: false,
          payoutStatus: "not_started",
          checkedAt: new Date().toISOString(),
          country: String(creatorMonetization?.payment?.country || creatorMonetization?.tax?.country || "US").trim(),
          businessType: String(
            creatorMonetization?.payment?.businessType || creatorMonetization?.tax?.classification || "",
          ).trim(),
          restrictionReason: "",
          requirementsDueCount: 0,
        }),
      );
      return;
    }

    if (isProductionStripeRuntime() && resolveStoredStripeLivemode(creatorMonetization) === false) {
      const checkedAt = new Date().toISOString();
      const resetState = buildResetCreatorConnectState(creatorMonetization, {
        checkedAt,
        reason: "legacy_test_mode_account",
      });

      await upsertUserAppStateAdmin(resolvedUserId, {
        creatorMonetization: resetState,
      });
      await saveStripeAccountForUser(resolvedUserId, "");
      await insertCreatorPayoutAuditLogAdmin({
        userId: resolvedUserId,
        stripeAccountId,
        eventName: "payout_status_refreshed",
        payoutStatus: "not_started",
        createdAt: checkedAt,
        metadata: {
          reason: "legacy_test_mode_account",
          reset_event: "payout_test_account_reset",
        },
      });

      sendJson(
        res,
        200,
        buildCreatorConnectStatusResponse({
          stripeAccountId: "",
          stripeOnboardingStarted: false,
          onboardingCompleted: false,
          chargesEnabled: false,
          payoutsEnabled: false,
          payoutStatus: "not_started",
          checkedAt,
          country: String(creatorMonetization?.payment?.country || creatorMonetization?.tax?.country || "US").trim(),
          businessType: String(
            creatorMonetization?.payment?.businessType || creatorMonetization?.tax?.classification || "",
          ).trim(),
          restrictionReason: "legacy_test_mode_account",
          requirementsDueCount: 0,
          modeMismatchReset: true,
        }),
      );
      return;
    }

    const stripe = getStripeClient();
    const stripeRuntime = assertStripeConnectEnvironment();
    const fallbackStripeLivemode =
      stripeRuntime.stripeMode === "live" ? true : stripeRuntime.stripeMode === "test" ? false : null;
    let account;
    try {
      const accountStartedAt = Date.now();
      account = await stripe.accounts.retrieve(stripeAccountId);
      timing.accountRetrieveMs = Date.now() - accountStartedAt;
    } catch (error) {
      const checkedAt = new Date().toISOString();
      const resetState = buildResetCreatorConnectState(creatorMonetization, {
        checkedAt,
        reason: "stale_or_invalid_stripe_account",
      });

      await upsertUserAppStateAdmin(resolvedUserId, {
        creatorMonetization: resetState,
      });
      await saveStripeAccountForUser(resolvedUserId, "");
      await insertCreatorPayoutAuditLogAdmin({
        userId: resolvedUserId,
        stripeAccountId,
        eventName: "payout_status_refreshed",
        payoutStatus: "not_started",
        createdAt: checkedAt,
        metadata: {
          reason: "stale_or_invalid_stripe_account",
          reset_event: "payout_account_reset",
          error_message: error instanceof Error ? error.message : String(error || ""),
        },
      });

      sendJson(
        res,
        200,
        buildCreatorConnectStatusResponse({
          stripeAccountId: "",
          stripeOnboardingStarted: false,
          onboardingCompleted: false,
          chargesEnabled: false,
          payoutsEnabled: false,
          payoutStatus: "not_started",
          checkedAt,
          country: String(creatorMonetization?.payment?.country || creatorMonetization?.tax?.country || "US").trim(),
          businessType: String(
            creatorMonetization?.payment?.businessType || creatorMonetization?.tax?.classification || "",
          ).trim(),
          restrictionReason: "stale_or_invalid_stripe_account",
          requirementsDueCount: 0,
          modeMismatchReset: true,
        }),
      );
      return;
    }
    const checkedAt = new Date().toISOString();
    const derived = derivePayoutStatus(account, fallbackStripeLivemode);

    if (refresh) {
      const persistenceStartedAt = Date.now();
      const nextCreatorMonetization = buildSafeCreatorMonetizationState(creatorMonetization, {
        stripeAccountId,
        stripeLivemode: derived.livemode,
        stripeOnboardingStarted: true,
        onboardingCompleted: derived.onboardingCompleted,
        chargesEnabled: derived.chargesEnabled,
        payoutsEnabled: derived.payoutsEnabled,
        payoutStatus: derived.payoutStatus,
        checkedAt,
        country: String(account?.country || creatorMonetization?.payment?.country || "US").trim(),
        businessType: String(account?.business_type || creatorMonetization?.payment?.businessType || "").trim(),
        restrictionReason: derived.restrictionReason,
        requirementsDueCount: derived.requirementsDueCount,
        requirementsCurrentlyDue: derived.requirementsCurrentlyDue,
        requirementsEventuallyDue: derived.requirementsEventuallyDue,
        requirementsPastDue: derived.requirementsPastDue,
        requirementsDisabledReason: derived.restrictionReason,
        submittedAt:
          derived.onboardingCompleted && !creatorMonetization?.tax?.submittedAt
            ? checkedAt
            : creatorMonetization?.tax?.submittedAt || "",
        connectedAt:
          derived.payoutStatus === "enabled"
            ? creatorMonetization?.payment?.connectedAt || checkedAt
            : creatorMonetization?.payment?.connectedAt || "",
        auditEvent: {
          event: "payout_status_refreshed",
          user_id: resolvedUserId,
          stripe_account_id: stripeAccountId,
          timestamp: checkedAt,
          payout_status: derived.payoutStatus,
        },
      });

      await upsertUserAppStateAdmin(resolvedUserId, {
        creatorMonetization: nextCreatorMonetization,
      });
      await saveStripeAccountForUser(resolvedUserId, stripeAccountId);
      await insertCreatorPayoutAuditLogAdmin({
        userId: resolvedUserId,
        stripeAccountId,
        eventName:
          eventNameOverride === "returned"
            ? "payout_onboarding_returned"
            : derived.payoutStatus === "enabled"
              ? "payout_enabled"
              : "payout_status_refreshed",
        payoutStatus: derived.payoutStatus,
        createdAt: checkedAt,
        metadata: {
          country: String(account?.country || "").trim(),
          business_type: String(account?.business_type || "").trim(),
          stripe_livemode: derived.livemode,
          requirements_due_count: derived.requirementsDueCount,
          restriction_reason: derived.restrictionReason,
        },
      });
      timing.persistenceMs = Date.now() - persistenceStartedAt;
    }

    timing.totalMs = Date.now() - requestStartedAt;
    console.info("[TALY_CONNECT_STATUS] Loaded Stripe payout status", {
      userId: resolvedUserId,
      stripeAccountId,
      refresh,
      payoutStatus: derived.payoutStatus,
      timing,
    });

    sendJson(
      res,
      200,
      buildCreatorConnectStatusResponse({
        stripeAccountId,
        stripeLivemode: derived.livemode,
        stripeOnboardingStarted: true,
        onboardingCompleted: derived.onboardingCompleted,
        chargesEnabled: derived.chargesEnabled,
        payoutsEnabled: derived.payoutsEnabled,
        payoutStatus: derived.payoutStatus,
        checkedAt,
        country: String(account?.country || creatorMonetization?.payment?.country || "US").trim(),
        businessType: String(account?.business_type || creatorMonetization?.payment?.businessType || "").trim(),
        restrictionReason: derived.restrictionReason,
        requirementsDueCount: derived.requirementsDueCount,
        requirementsCurrentlyDue: derived.requirementsCurrentlyDue,
        requirementsEventuallyDue: derived.requirementsEventuallyDue,
        requirementsPastDue: derived.requirementsPastDue,
      }),
    );
  } catch (error) {
    console.error("[TALY_CONNECT_STATUS] Failed to load Stripe payout status", {
      error: error instanceof Error ? error.message : String(error || ""),
      timing: {
        ...timing,
        totalMs: Date.now() - requestStartedAt,
      },
    });
    sendJson(res, isAuthError(error) ? 401 : 500, {
      error: isAuthError(error)
        ? "Sign in is required to load creator payout status."
        : getSafePublicStripeErrorMessage(error, "Unable to load the current payout status."),
    });
  }
}
