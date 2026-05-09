import {
  buildAbsoluteUrl,
  getRequestOrigin,
  isStripeTestModeAllowedInProduction,
} from "./stripe.js";

const CANONICAL_TALY_ORIGIN = "https://www.talyvote.com";
const CREATOR_STRIPE_PRODUCT_DESCRIPTION =
  "Creators earn payouts on TALY for digital content, creator competitions, fan gifts, subscriptions, and brand campaign work. Fans discover creators on TALY and pay through the platform.";

function appendAuditLog(existingLog = [], nextEntry) {
  const normalized = Array.isArray(existingLog) ? existingLog : [];
  return nextEntry ? [nextEntry, ...normalized].slice(0, 40) : normalized.slice(0, 40);
}

export function isProductionStripeRuntime() {
  const vercelEnv = String(process.env.VERCEL_ENV || "").trim().toLowerCase();
  const nodeEnv = String(process.env.NODE_ENV || "").trim().toLowerCase();
  return vercelEnv === "production" || nodeEnv === "production";
}

export function getStripeSecretKeyMode() {
  const secretKey = String(process.env.STRIPE_SECRET_KEY || "").trim();
  return {
    secretKey,
    isLiveKey: secretKey.startsWith("sk_live_"),
    isTestKey: secretKey.startsWith("sk_test_"),
  };
}

export function assertStripeConnectEnvironment() {
  const runtimeIsProduction = isProductionStripeRuntime();
  const { secretKey, isLiveKey, isTestKey } = getStripeSecretKeyMode();
  const allowProductionTestKey = runtimeIsProduction && isStripeTestModeAllowedInProduction();

  if (!secretKey) {
    throw new Error("Stripe Connect is not configured on this deployment.");
  }

  if (runtimeIsProduction && !isLiveKey && !allowProductionTestKey) {
    console.error("[TALY_CONNECT] Production deployment is missing a live STRIPE_SECRET_KEY.", {
      keyPrefix: secretKey.slice(0, 7),
      vercelEnv: String(process.env.VERCEL_ENV || "").trim(),
      nodeEnv: String(process.env.NODE_ENV || "").trim(),
    });
    throw new Error("Creator payouts are not configured for live use right now.");
  }

  return {
    runtimeIsProduction,
    allowProductionTestKey,
    stripeMode: isLiveKey ? "live" : isTestKey ? "test" : "unknown",
  };
}

export function resolveStripeAccountLivemode(account, fallbackLivemode = null) {
  if (typeof account?.livemode === "boolean") {
    return account.livemode;
  }

  if (typeof fallbackLivemode === "boolean") {
    return fallbackLivemode;
  }

  return null;
}

export function getConnectOriginForRequest(req) {
  const { runtimeIsProduction } = assertStripeConnectEnvironment();
  if (runtimeIsProduction) {
    return CANONICAL_TALY_ORIGIN;
  }
  return getRequestOrigin(req);
}

function compactWhitespace(value = "") {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function truncateStripeText(value = "", maxLength = 120) {
  const normalized = compactWhitespace(value);
  return normalized.length > maxLength ? normalized.slice(0, maxLength).trim() : normalized;
}

export function normalizeCreatorHandleForStripe(value = "") {
  return String(value || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/[._-]{2,}/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 60);
}

function prettifyHandleForBusinessName(handle = "") {
  return compactWhitespace(normalizeCreatorHandleForStripe(handle).replace(/[._-]+/g, " "));
}

function buildCreatorProfileHandleSeed(value = "") {
  const dottedSeed = compactWhitespace(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "");

  return normalizeCreatorHandleForStripe(dottedSeed);
}

function buildFallbackCreatorProfileHandle(...values) {
  for (const value of values) {
    const normalizedValue = compactWhitespace(value);
    if (!normalizedValue || isGenericCreatorBusinessName(normalizedValue)) {
      continue;
    }

    const handleSeed = buildCreatorProfileHandleSeed(normalizedValue);
    if (handleSeed) {
      return handleSeed;
    }
  }

  return "";
}

function isGenericCreatorBusinessName(value = "") {
  const normalized = compactWhitespace(value).toLowerCase();
  return [
    "",
    "creator",
    "taly",
    "taly creator",
    "taly user",
    "taly creator payout",
    "taly creator payouts",
    "creator payouts",
    "user",
  ].includes(normalized);
}

function normalizePublicUrl(value = "") {
  const trimmed = String(value || "").trim();
  if (!trimmed) {
    return "";
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    if (!/^https?:$/i.test(url.protocol)) {
      return "";
    }
    return url.toString();
  } catch {
    return "";
  }
}

function isTrustedTalyProfileUrl(value = "") {
  const normalized = normalizePublicUrl(value);
  if (!normalized) {
    return false;
  }

  try {
    const url = new URL(normalized);
    return /(^|\.)talyvote\.com$/i.test(url.hostname) && url.pathname.startsWith("/profile/");
  } catch {
    return false;
  }
}

export function buildTalyCreatorProfileUrl(handle = "") {
  const normalizedHandle = normalizeCreatorHandleForStripe(handle);
  return normalizedHandle ? buildAbsoluteUrl(CANONICAL_TALY_ORIGIN, `/profile/${normalizedHandle}`) : "";
}

export function buildCreatorStripeBusinessProfile({
  legalName = "",
  displayName = "",
  handle = "",
  website = "",
  profileUrl = "",
} = {}) {
  const businessNameCandidates = [
    displayName,
    prettifyHandleForBusinessName(handle),
    legalName,
  ]
    .map((candidate) => truncateStripeText(candidate, 120))
    .filter((candidate) => candidate && !isGenericCreatorBusinessName(candidate));
  const businessName = businessNameCandidates[0] || truncateStripeText(legalName, 120) || "TALY Creator";
  const explicitProfileHandle = normalizeCreatorHandleForStripe(handle);
  const fallbackProfileHandle = buildFallbackCreatorProfileHandle(displayName, businessName, legalName);
  const talyProfileUrl = buildTalyCreatorProfileUrl(explicitProfileHandle);
  const fallbackTalyProfileUrl = buildTalyCreatorProfileUrl(fallbackProfileHandle);
  const trustedProfileUrl = isTrustedTalyProfileUrl(profileUrl) ? normalizePublicUrl(profileUrl) : "";
  const normalizedWebsite = normalizePublicUrl(website);
  const businessProfile = {
    name: businessName,
    product_description: CREATOR_STRIPE_PRODUCT_DESCRIPTION,
  };
  const resolvedUrl = talyProfileUrl || trustedProfileUrl || normalizedWebsite || fallbackTalyProfileUrl;

  if (resolvedUrl) {
    businessProfile.url = resolvedUrl;
  }

  return businessProfile;
}

function splitLegalNameForStripe(value = "") {
  const normalized = compactWhitespace(value);
  if (!normalized) {
    return {};
  }

  const parts = normalized.split(" ").filter(Boolean);
  if (parts.length === 1) {
    return { first_name: parts[0] };
  }

  return {
    first_name: parts[0],
    last_name: parts.slice(1).join(" "),
  };
}

export function buildCreatorStripeAccountPrefill({
  businessProfile = {},
  businessType = "",
  legalName = "",
} = {}) {
  const prefill = {};
  const normalizedBusinessType = String(businessType || "").trim().toLowerCase();
  const businessName = truncateStripeText(businessProfile?.name || legalName, 120);

  if (businessProfile && typeof businessProfile === "object" && Object.keys(businessProfile).length > 0) {
    prefill.business_profile = businessProfile;
  }

  if (normalizedBusinessType === "company") {
    prefill.company = {
      name: businessName,
    };
  } else {
    const individual = splitLegalNameForStripe(legalName);
    if (Object.keys(individual).length > 0) {
      prefill.individual = individual;
    }
  }

  return prefill;
}

export async function updateStripeAccountBusinessProfile(stripe, accountId, businessProfile = {}, prefillContext = {}) {
  const normalizedAccountId = String(accountId || "").trim();
  if (!normalizedAccountId || !businessProfile || typeof businessProfile !== "object") {
    return null;
  }

  try {
    return await stripe.accounts.update(normalizedAccountId, {
      ...buildCreatorStripeAccountPrefill({
        businessProfile,
        ...prefillContext,
      }),
    });
  } catch (error) {
    console.warn("[TALY_CONNECT] Could not prefill existing Connect account business profile.", {
      stripeAccountId: normalizedAccountId,
      errorMessage: error instanceof Error ? error.message : String(error || ""),
    });
    return null;
  }
}

export function resolveStoredStripeAccountId(existingState = {}) {
  return String(
    existingState?.payment?.stripeAccountId || existingState?.tax?.stripeAccountId || "",
  ).trim();
}

export function resolveStoredStripeLivemode(existingState = {}) {
  if (typeof existingState?.payment?.stripeLivemode === "boolean") {
    return existingState.payment.stripeLivemode;
  }

  if (typeof existingState?.tax?.stripeLivemode === "boolean") {
    return existingState.tax.stripeLivemode;
  }

  return null;
}

export function canDirectlyReuseStoredStripeConnectAccount(existingState = {}, runtime = null) {
  const stripeRuntime = runtime || assertStripeConnectEnvironment();
  const storedAccountId = resolveStoredStripeAccountId(existingState);
  const storedLivemode = resolveStoredStripeLivemode(existingState);

  if (!storedAccountId) {
    return false;
  }

  if (stripeRuntime.runtimeIsProduction && storedLivemode === false && !stripeRuntime.allowProductionTestKey) {
    return false;
  }

  return true;
}

export function buildStoredStripeConnectStatus(existingState = {}, fallbackLivemode = null) {
  const paymentState =
    existingState?.payment && typeof existingState.payment === "object" ? existingState.payment : {};
  const taxState = existingState?.tax && typeof existingState.tax === "object" ? existingState.tax : {};
  const stripeAccountId = resolveStoredStripeAccountId(existingState);
  const requirementsCurrentlyDue = Array.isArray(paymentState.requirementsCurrentlyDue)
    ? paymentState.requirementsCurrentlyDue
    : [];
  const requirementsEventuallyDue = Array.isArray(paymentState.requirementsEventuallyDue)
    ? paymentState.requirementsEventuallyDue
    : [];
  const requirementsPastDue = Array.isArray(paymentState.requirementsPastDue)
    ? paymentState.requirementsPastDue
    : [];
  const onboardingCompleted = Boolean(paymentState.onboardingCompleted || taxState.onboardingCompleted);
  const chargesEnabled = Boolean(paymentState.stripeChargesEnabled);
  const payoutsEnabled = Boolean(paymentState.stripePayoutsEnabled);
  const restrictionReason = String(
    paymentState.restrictionReason || paymentState.requirementsDisabledReason || "",
  ).trim();
  const requiresExternalAccount = requirementsCurrentlyDue.some((item) =>
    /external_account|bank_account|bank account/i.test(String(item || "")),
  );
  const payoutStatus = String(
    paymentState.payoutStatus ||
      (payoutsEnabled
        ? "enabled"
        : requiresExternalAccount
          ? "payout_details_required"
        : onboardingCompleted
          ? "pending_verification"
          : stripeAccountId
            ? "onboarding_started"
            : "not_started"),
  ).trim();

  return {
    stripeAccountId,
    stripeLivemode: resolveStoredStripeLivemode(existingState) ?? fallbackLivemode,
    stripeOnboardingStarted: Boolean(paymentState.stripeOnboardingStarted || stripeAccountId),
    onboardingCompleted,
    chargesEnabled,
    payoutsEnabled,
    payoutStatus,
    checkedAt: String(paymentState.payoutStatusLastCheckedAt || new Date().toISOString()).trim(),
    country: String(paymentState.country || taxState.country || "US").trim(),
    businessType: String(paymentState.businessType || taxState.classification || "").trim(),
    restrictionReason,
    requirementsDueCount: Number(
      Number.isFinite(Number(paymentState.requirementsDueCount))
        ? paymentState.requirementsDueCount
        : requirementsCurrentlyDue.length,
    ),
    requirementsCurrentlyDue,
    requirementsEventuallyDue,
    requirementsPastDue,
    verificationStatus: String(
      taxState.verificationStatus || (onboardingCompleted ? "verified" : stripeAccountId ? "pending_action" : "not_started"),
    ).trim(),
  };
}

export function derivePayoutStatus(account, fallbackLivemode = null) {
  if (!account?.id) {
    return {
      payoutStatus: "not_started",
      onboardingCompleted: false,
      chargesEnabled: false,
      payoutsEnabled: false,
      requirementsCurrentlyDue: [],
      requirementsEventuallyDue: [],
      requirementsPastDue: [],
      requirementsDueCount: 0,
      restrictionReason: "",
      livemode: typeof fallbackLivemode === "boolean" ? fallbackLivemode : null,
    };
  }

  const requirements = account?.requirements && typeof account.requirements === "object" ? account.requirements : {};
  const currentlyDue = Array.isArray(requirements.currently_due) ? requirements.currently_due : [];
  const eventuallyDue = Array.isArray(requirements.eventually_due) ? requirements.eventually_due : [];
  const pastDue = Array.isArray(requirements.past_due) ? requirements.past_due : [];
  const disabledReason = String(requirements.disabled_reason || "").trim();
  const onboardingCompleted = Boolean(account.details_submitted);
  const chargesEnabled = Boolean(account.charges_enabled);
  const payoutsEnabled = Boolean(account.payouts_enabled);
  const requiresExternalAccount = [...currentlyDue, ...pastDue, ...eventuallyDue].some((item) =>
    /external_account|bank_account|bank account/i.test(String(item || "")),
  );

  let payoutStatus = "not_started";
  if (disabledReason.includes("rejected")) {
    payoutStatus = "rejected";
  } else if (payoutsEnabled) {
    payoutStatus = "enabled";
  } else if (requiresExternalAccount) {
    payoutStatus = "payout_details_required";
  } else if (disabledReason || (!payoutsEnabled && onboardingCompleted && currentlyDue.length > 0)) {
    payoutStatus = onboardingCompleted ? "restricted" : "onboarding_incomplete";
  } else if (onboardingCompleted && !payoutsEnabled) {
    payoutStatus = chargesEnabled ? "pending_verification" : "restricted";
  } else if (!onboardingCompleted && account?.id) {
    payoutStatus = "onboarding_incomplete";
  } else if (account?.id) {
    payoutStatus = "onboarding_started";
  }

  return {
    payoutStatus,
    onboardingCompleted,
    chargesEnabled,
    payoutsEnabled,
    requirementsCurrentlyDue: currentlyDue,
    requirementsEventuallyDue: eventuallyDue,
    requirementsPastDue: pastDue,
    requirementsDueCount: currentlyDue.length,
    restrictionReason: disabledReason,
    livemode: resolveStripeAccountLivemode(account, fallbackLivemode),
  };
}

export function buildSafeCreatorMonetizationState(existingState = {}, updates = {}) {
  const existingAgreement =
    existingState?.agreement && typeof existingState.agreement === "object"
      ? existingState.agreement
      : {};
  const existingTax = existingState?.tax && typeof existingState.tax === "object" ? existingState.tax : {};
  const existingPayment =
    existingState?.payment && typeof existingState.payment === "object"
      ? existingState.payment
      : {};
  const existingPayout =
    existingState?.payout && typeof existingState.payout === "object"
      ? existingState.payout
      : {};
  const nextAuditEntry = updates.auditEvent || null;
  const nextCheckedAt = String(updates.checkedAt || existingPayment?.payoutStatusLastCheckedAt || new Date().toISOString()).trim();
  const hasUpdate = (key) => Object.prototype.hasOwnProperty.call(updates, key);
  const nextStripeAccountId = String(
    hasUpdate("stripeAccountId") ? updates.stripeAccountId || "" : existingTax?.stripeAccountId || "",
  ).trim();
  const nextPaymentStripeAccountId = String(
    hasUpdate("stripeAccountId") ? updates.stripeAccountId || "" : existingPayment?.stripeAccountId || "",
  ).trim();
  const nextTaxOnboardingCompleted = hasUpdate("onboardingCompleted")
    ? Boolean(updates.onboardingCompleted)
    : Boolean(existingTax?.onboardingCompleted);
  const nextPaymentOnboardingCompleted = hasUpdate("onboardingCompleted")
    ? Boolean(updates.onboardingCompleted)
    : Boolean(existingPayment?.onboardingCompleted);
  const nextStripeOnboardingStarted = hasUpdate("stripeOnboardingStarted")
    ? Boolean(updates.stripeOnboardingStarted)
    : Boolean(existingPayment?.stripeOnboardingStarted);
  const nextVerificationStatus = String(
    updates.verificationStatus ||
      existingTax?.verificationStatus ||
      (nextStripeAccountId || nextStripeOnboardingStarted ? "pending_action" : "not_started"),
  ).trim();

  return {
    status:
      updates.payoutStatus === "enabled" && existingAgreement?.accepted
        ? "active"
        : existingAgreement?.accepted
          ? "pending_verification"
          : existingState?.status || "pending_verification",
    agreement: {
      ...existingAgreement,
    },
    tax: {
      submitted: hasUpdate("onboardingCompleted")
        ? Boolean(updates.onboardingCompleted)
        : Boolean(existingTax?.submitted),
      legalName: String(updates.legalName || existingTax?.legalName || "").trim(),
      country: String(updates.country || existingTax?.country || "US").trim(),
      classification: String(updates.classification || existingTax?.classification || "").trim(),
      verificationProvider: "stripe",
      verificationStatus: nextVerificationStatus,
      submittedAt: String(updates.submittedAt || existingTax?.submittedAt || "").trim(),
      stripeAccountId: nextStripeAccountId,
      stripeLivemode:
        typeof updates.stripeLivemode === "boolean"
          ? updates.stripeLivemode
          : typeof existingTax?.stripeLivemode === "boolean"
            ? existingTax.stripeLivemode
            : null,
      onboardingCompleted: nextTaxOnboardingCompleted,
    },
    payment: {
      providerId: String(existingPayment?.providerId || "stripe_connect").trim() || "stripe_connect",
      connected: updates.payoutStatus === "enabled",
      connectedAt:
        updates.payoutStatus === "enabled"
          ? String(updates.connectedAt || existingPayment?.connectedAt || new Date().toISOString()).trim()
          : String(existingPayment?.connectedAt || "").trim(),
      accountLabel: String(existingPayment?.accountLabel || "Stripe Connect").trim() || "Stripe Connect",
      stripeAccountId: nextPaymentStripeAccountId,
      stripeLivemode:
        typeof updates.stripeLivemode === "boolean"
          ? updates.stripeLivemode
          : typeof existingPayment?.stripeLivemode === "boolean"
            ? existingPayment.stripeLivemode
            : null,
      stripeOnboardingStarted:
        nextStripeOnboardingStarted,
      onboardingCompleted: nextPaymentOnboardingCompleted,
      stripeChargesEnabled: hasUpdate("chargesEnabled")
        ? Boolean(updates.chargesEnabled)
        : Boolean(existingPayment?.stripeChargesEnabled),
      stripePayoutsEnabled: hasUpdate("payoutsEnabled")
        ? Boolean(updates.payoutsEnabled)
        : Boolean(existingPayment?.stripePayoutsEnabled),
      country: String(updates.country || existingPayment?.country || "US").trim(),
      businessType: String(updates.businessType || existingPayment?.businessType || "").trim(),
      payoutMethodType: "stripe_connect",
      payoutStatus: String(updates.payoutStatus || existingPayment?.payoutStatus || "not_started").trim(),
      payoutStatusLastCheckedAt: nextCheckedAt,
      lastSyncAt: nextCheckedAt,
      restrictionReason: String(
        updates.requirementsDisabledReason || updates.restrictionReason || existingPayment?.restrictionReason || "",
      ).trim(),
      requirementsDueCount: Number(updates.requirementsDueCount || existingPayment?.requirementsDueCount || 0),
      requirementsCurrentlyDue: Array.isArray(updates.requirementsCurrentlyDue)
        ? updates.requirementsCurrentlyDue
        : Array.isArray(existingPayment?.requirementsCurrentlyDue)
          ? existingPayment.requirementsCurrentlyDue
          : [],
      requirementsEventuallyDue: Array.isArray(updates.requirementsEventuallyDue)
        ? updates.requirementsEventuallyDue
        : Array.isArray(existingPayment?.requirementsEventuallyDue)
          ? existingPayment.requirementsEventuallyDue
          : [],
      requirementsPastDue: Array.isArray(updates.requirementsPastDue)
        ? updates.requirementsPastDue
        : Array.isArray(existingPayment?.requirementsPastDue)
          ? existingPayment.requirementsPastDue
          : [],
      requirementsDisabledReason: String(
        updates.requirementsDisabledReason || existingPayment?.requirementsDisabledReason || "",
      ).trim(),
      auditLog: appendAuditLog(existingPayment?.auditLog, nextAuditEntry),
    },
    payout: {
      lastAmountUsd: Number(existingPayout?.lastAmountUsd || 0),
      lastDate: String(existingPayout?.lastDate || "").trim(),
      lastReference: String(existingPayout?.lastReference || "").trim(),
    },
  };
}

export function buildResetCreatorConnectState(existingState = {}, { checkedAt = "", reason = "" } = {}) {
  return buildSafeCreatorMonetizationState(existingState, {
    stripeAccountId: "",
    stripeLivemode: null,
    stripeOnboardingStarted: false,
    onboardingCompleted: false,
    chargesEnabled: false,
    payoutsEnabled: false,
    payoutStatus: "not_started",
    checkedAt: checkedAt || new Date().toISOString(),
    restrictionReason: reason,
    requirementsDueCount: 0,
    requirementsCurrentlyDue: [],
    requirementsEventuallyDue: [],
    requirementsPastDue: [],
    requirementsDisabledReason: "",
    connectedAt: "",
  });
}

export function buildCreatorConnectStatusResponse(statusPayload = {}) {
  return {
    stripeAccountId: String(statusPayload.stripeAccountId || "").trim(),
    stripeLivemode:
      typeof statusPayload.stripeLivemode === "boolean" ? statusPayload.stripeLivemode : null,
    stripeOnboardingStarted: Boolean(statusPayload.stripeOnboardingStarted),
    onboardingCompleted: Boolean(statusPayload.onboardingCompleted),
    stripeOnboardingCompleted: Boolean(statusPayload.onboardingCompleted),
    chargesEnabled: Boolean(statusPayload.chargesEnabled),
    stripeChargesEnabled: Boolean(statusPayload.chargesEnabled),
    payoutsEnabled: Boolean(statusPayload.payoutsEnabled),
    stripePayoutsEnabled: Boolean(statusPayload.payoutsEnabled),
    payoutMethodType: "stripe_connect",
    payoutStatus: String(statusPayload.payoutStatus || "not_started").trim(),
    payoutStatusLastCheckedAt: String(statusPayload.checkedAt || new Date().toISOString()).trim(),
    country: String(statusPayload.country || "US").trim(),
    businessType: String(statusPayload.businessType || "").trim(),
    restrictionReason: String(statusPayload.restrictionReason || "").trim(),
    requirementsDueCount: Number(statusPayload.requirementsDueCount || 0),
    requirementsCurrentlyDue: Array.isArray(statusPayload.requirementsCurrentlyDue)
      ? statusPayload.requirementsCurrentlyDue
      : [],
    requirementsEventuallyDue: Array.isArray(statusPayload.requirementsEventuallyDue)
      ? statusPayload.requirementsEventuallyDue
      : [],
    requirementsPastDue: Array.isArray(statusPayload.requirementsPastDue)
      ? statusPayload.requirementsPastDue
      : [],
    modeMismatchReset: Boolean(statusPayload.modeMismatchReset),
  };
}

function shouldReuseStripeConnectAccount(account, accountPayload = {}) {
  const expectedController = accountPayload?.controller;
  if (!expectedController || typeof expectedController !== "object") {
    return true;
  }

  const actualController = account?.controller && typeof account.controller === "object"
    ? account.controller
    : {};
  const actualFees = actualController.fees && typeof actualController.fees === "object"
    ? actualController.fees
    : {};
  const expectedFees = expectedController.fees && typeof expectedController.fees === "object"
    ? expectedController.fees
    : {};
  const actualLosses = actualController.losses && typeof actualController.losses === "object"
    ? actualController.losses
    : {};
  const expectedLosses = expectedController.losses && typeof expectedController.losses === "object"
    ? expectedController.losses
    : {};
  const actualDashboard = actualController.stripe_dashboard && typeof actualController.stripe_dashboard === "object"
    ? actualController.stripe_dashboard
    : {};
  const expectedDashboard = expectedController.stripe_dashboard && typeof expectedController.stripe_dashboard === "object"
    ? expectedController.stripe_dashboard
    : {};

  const expectedValues = {
    feesPayer: String(expectedFees.payer || "").trim(),
    lossPayer: String(expectedLosses.payments || "").trim(),
    requirementCollection: String(expectedController.requirement_collection || "").trim(),
    dashboardType: String(expectedDashboard.type || "").trim(),
  };
  const actualValues = {
    feesPayer: String(actualFees.payer || "").trim(),
    lossPayer: String(actualLosses.payments || "").trim(),
    requirementCollection: String(actualController.requirement_collection || "").trim(),
    dashboardType: String(actualDashboard.type || "").trim(),
  };

  const controllerMatches = Object.entries(expectedValues).every(([key, expectedValue]) => {
    return !expectedValue || actualValues[key] === expectedValue;
  });

  if (!controllerMatches) {
    return false;
  }

  const actualBusinessProfile =
    account?.business_profile && typeof account.business_profile === "object"
      ? account.business_profile
      : {};
  const expectedBusinessProfile =
    accountPayload?.business_profile && typeof accountPayload.business_profile === "object"
      ? accountPayload.business_profile
      : {};
  const actualBusinessName = compactWhitespace(actualBusinessProfile.name);
  const expectedBusinessUrl = compactWhitespace(expectedBusinessProfile.url);

  if (!account?.details_submitted && isGenericCreatorBusinessName(actualBusinessName)) {
    return false;
  }

  if (!account?.details_submitted && expectedBusinessUrl && !compactWhitespace(actualBusinessProfile.url)) {
    return false;
  }

  return true;
}

function getStripeAccountBusinessProfileReuseReason(account, accountPayload = {}) {
  const actualBusinessProfile =
    account?.business_profile && typeof account.business_profile === "object"
      ? account.business_profile
      : {};
  const expectedBusinessProfile =
    accountPayload?.business_profile && typeof accountPayload.business_profile === "object"
      ? accountPayload.business_profile
      : {};

  if (!account?.details_submitted && isGenericCreatorBusinessName(actualBusinessProfile.name)) {
    return "legacy_generic_business_name";
  }

  if (!account?.details_submitted && expectedBusinessProfile.url && !actualBusinessProfile.url) {
    return "missing_creator_profile_url";
  }

  return "";
}

function buildConnectAccountIdempotencyKey(accountPayload = {}, runtime = null) {
  const userId = String(accountPayload?.metadata?.taly_user_id || "").trim();
  if (!userId) {
    return "";
  }

  const stripeMode = String(runtime?.stripeMode || "unknown").trim().toLowerCase() || "unknown";
  const country = String(accountPayload?.country || "US").trim().toLowerCase() || "us";
  const businessType = String(accountPayload?.business_type || "individual").trim().toLowerCase() || "individual";
  return `taly-connect-account:${stripeMode}:${userId}:${country}:${businessType}`.slice(0, 250);
}

export async function resolveOrCreateStripeConnectAccount(stripe, existingState = {}, accountPayload = {}) {
  const runtime = assertStripeConnectEnvironment();
  const expectedLivemode =
    runtime.stripeMode === "live" ? true : runtime.stripeMode === "test" ? false : null;
  const storedAccountId = resolveStoredStripeAccountId(existingState);
  const storedLivemode = resolveStoredStripeLivemode(existingState);

  if (runtime.runtimeIsProduction && storedAccountId && storedLivemode === false && !runtime.allowProductionTestKey) {
    console.warn("[TALY_CONNECT] Ignoring stored test-mode Connect account in production.", {
      stripeAccountId: storedAccountId,
    });
  } else if (storedAccountId) {
    try {
      const existingAccount = await stripe.accounts.retrieve(storedAccountId);
      if (
        runtime.runtimeIsProduction &&
        resolveStripeAccountLivemode(existingAccount, expectedLivemode) !== true &&
        !runtime.allowProductionTestKey
      ) {
        throw new Error("Production payouts require a live Stripe Connect account.");
      }
      if (!shouldReuseStripeConnectAccount(existingAccount, accountPayload)) {
        const profileReuseReason = getStripeAccountBusinessProfileReuseReason(existingAccount, accountPayload);
        console.warn("[TALY_CONNECT] Stored Connect account has incompatible responsibility settings; creating a new account.", {
          stripeAccountId: storedAccountId,
          existingController: existingAccount?.controller || null,
          expectedController: accountPayload?.controller || null,
          existingBusinessProfile: existingAccount?.business_profile || null,
          expectedBusinessProfile: accountPayload?.business_profile || null,
          profileReuseReason,
        });
      } else {
        return {
          account: existingAccount,
          reusedExistingAccount: true,
          replacedLegacyAccount: false,
        };
      }
    } catch (error) {
      console.warn("[TALY_CONNECT] Stored Connect account could not be reused.", {
        stripeAccountId: storedAccountId,
        errorMessage: error instanceof Error ? error.message : String(error || ""),
      });
    }
  }

  const accountCreateOptions = {};
  const idempotencyKey = buildConnectAccountIdempotencyKey(accountPayload, runtime);
  if (idempotencyKey) {
    accountCreateOptions.idempotencyKey = idempotencyKey;
  }

  const account = await stripe.accounts.create(
    accountPayload,
    Object.keys(accountCreateOptions).length > 0 ? accountCreateOptions : undefined,
  );
  const accountLivemode = resolveStripeAccountLivemode(account, expectedLivemode);
  if (runtime.runtimeIsProduction && accountLivemode !== true && !runtime.allowProductionTestKey) {
    console.error("[TALY_CONNECT] Stripe returned a non-live connected account in production.", {
      stripeAccountId: String(account?.id || "").trim(),
      livemode: accountLivemode,
    });
    throw new Error("Creator payouts are not configured for live onboarding right now.");
  }

  return {
    account,
    reusedExistingAccount: false,
    replacedLegacyAccount: Boolean(storedAccountId),
  };
}

export function buildStripeConnectReturnUrl(req, path = "/creator-dashboard", params = {}) {
  return buildAbsoluteUrl(getConnectOriginForRequest(req), path, params);
}
