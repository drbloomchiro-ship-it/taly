import { resolvePublicPlanPriceId } from "../lib/billing/plan-config.js";

const billingStatuses = new Set([
  "active",
  "trialing",
  "grace_period",
  "past_due",
  "unpaid",
  "canceled",
  "canceled_active_until_period_end",
  "expired",
  "incomplete_expired",
]);

export const planTierOrder = ["free", "pro", "elite"];

export const planFeatureMatrix = {
  free: {
    aiCaptions: "limited",
    aiCoach: "very_limited",
    analytics: "basic",
    battleControl: "auto",
    visibility: "organic",
    monetization: "locked",
  },
  pro: {
    aiCaptions: "unlimited",
    aiCoach: "full",
    analytics: "advanced",
    battleControl: "partial",
    visibility: "soft_boost",
    monetization: "creator_prep",
  },
  elite: {
    aiCaptions: "advanced",
    aiCoach: "advanced",
    analytics: "elite",
    battleControl: "full",
    visibility: "higher_priority",
    monetization: "unlocked",
  },
};

const planCatalogByTier = {
  free: {
    tier: "free",
    name: "Basic",
    displayName: "Free",
    badge: "Free",
    eyebrow: "Free",
    tagline: "Learn the battle loop",
    summary: "Jump into battles, try ideas, and build momentum before you pay for acceleration.",
    priceMonthly: "Free",
    priceAnnual: "Free",
    monthlyEquivalent: "",
    buttonLabel: "Start free",
    dailyLimit: 12,
    aiToolsLive: 4,
    monthlyNote: "Best for your first battles and testing the TALY flow.",
    annualNote: "Best for your first battles and testing the TALY flow.",
    cardBenefits: [
      "Upload videos, enter battles, and vote",
      "Basic profile, stats, and XP",
      "First 3 video boost",
      "Basic analytics",
      "Limited AI captions",
    ],
    featuredBadge: "",
    focusTitle: "Best for getting started",
    focusDetail: "Post, vote, and learn what lands before you upgrade.",
    salesHighlights: [
      { label: "Battle basics", value: "Upload, vote, and use your first 3 boosts" },
      { label: "Starter AI", value: "Caption help and readiness checks" },
      { label: "Growth read", value: "Basic analytics and momentum tracking" },
      { label: "Daily pace", value: "12 AI runs/day" },
    ],
    aiTaskBenefits: ["Check content compliance", "Submission readiness verification"],
    psychology: "I can win",
    layerTitle: "Growth engine",
    visibilityLabel: "Organic visibility",
    aiRunLabel: "Limited captions and starter AI guidance",
    coachDepthLabel: "Very limited AI coach",
    analyticsLabel: "Basic analytics",
    battleControlLabel: "Auto battle control",
    battleControlHelp: "TALY keeps Free creators on the default battle lane with automated control.",
    monetizationLabel: "Locked",
    stripePriceMonthlyId: "",
    stripePriceAnnualId: "",
    appleProductMonthlyId: "",
    appleProductAnnualId: "",
  },
  pro: {
    tier: "pro",
    name: "Pro",
    displayName: "Pro",
    badge: "Pro",
    eyebrow: "Pro",
    tagline: "Publish stronger battles every week",
    summary: "Post better battles faster with the upgrade most creators will actually feel within a week.",
    priceMonthly: "$4.99/month",
    priceAnnual: "$49.99/year",
    monthlyEquivalent: "$4.17/mo billed annually",
    buttonLabel: "Upgrade to Pro",
    dailyLimit: 50,
    aiToolsLive: 8,
    monthlyNote: "Best for creators posting consistently and wanting faster growth feedback.",
    annualNote: "Best value if you post every month.",
    savings: "Save $9.89/year",
    cardBenefits: [
      "Unlimited AI captions",
      "Full AI creator coach",
      "Advanced analytics",
      "Partial battle control",
      "Soft visibility boosts",
    ],
    featuredBadge: "Most popular",
    focusTitle: "Best for growing creators",
    focusDetail: "The fastest path from testing TALY to publishing stronger battles consistently.",
    salesHighlights: [
      { label: "Post faster", value: "Unlimited AI captions and stronger finishing tools" },
      { label: "Know what to improve", value: "Advanced analytics and a full AI coach" },
      { label: "Get more chances", value: "Soft visibility support and partial battle control" },
      { label: "Daily pace", value: "50 AI runs/day" },
    ],
    aiTaskBenefits: ["Improve caption safely", "Suggest safer hashtags"],
    psychology: "I can grow faster",
    layerTitle: "Acceleration",
    visibilityLabel: "Soft visibility boost",
    aiRunLabel: "Expanded creator AI and deeper optimization tools",
    coachDepthLabel: "Full AI coach",
    analyticsLabel: "Advanced analytics",
    battleControlLabel: "Partial battle control",
    battleControlHelp: "Pro adds timing and rematch control with stronger creator guidance and a soft visibility boost where available.",
    monetizationLabel: "Creator prep",
    stripePriceMonthlyId: resolvePublicPlanPriceId("pro", "monthly"),
    stripePriceAnnualId: resolvePublicPlanPriceId("pro", "annual"),
    appleProductMonthlyId: "com.taly.plan.pro.monthly",
    appleProductAnnualId: "com.taly.plan.pro.annual",
  },
  elite: {
    tier: "elite",
    name: "Elite",
    displayName: "Elite",
    badge: "Elite",
    eyebrow: "Elite",
    tagline: "Turn momentum into a real creator system",
    summary: "For serious creators who want deeper control, stronger AI, and monetization-ready tools.",
    priceMonthly: "$9.99/month",
    priceAnnual: "$99.99/year",
    monthlyEquivalent: "$8.33/mo billed annually",
    buttonLabel: "Upgrade to Elite",
    dailyLimit: 200,
    aiToolsLive: 13,
    monthlyNote: "Best for daily creators and top performers.",
    annualNote: "Best for creators building TALY into a serious business.",
    savings: "Save $19.89/year",
    cardBenefits: [
      "Advanced AI suggestions",
      "Elite analytics",
      "Full battle control",
      "Priority systems",
      "Monetization unlocks",
    ],
    featuredBadge: "Highest impact",
    focusTitle: "Best for serious creators",
    focusDetail: "Built for creators who want priority systems and monetization access, not just more tools.",
    salesHighlights: [
      { label: "Move with strategy", value: "Advanced AI for timing, finishing tools, and battle framing" },
      { label: "Run your battle lane", value: "Full battle control, smarter launch timing, and deeper creator systems" },
      { label: "See what wins", value: "Elite analytics and stronger growth signals" },
      { label: "Monetize like a business", value: "Monetization unlocks, payout tools, gift insights, and priority systems" },
    ],
    aiTaskBenefits: ["Report triage", "Spam detection"],
    psychology: "I can dominate",
    layerTitle: "Priority layer",
    visibilityLabel: "Higher-priority visibility",
    aiRunLabel: "Advanced AI and priority optimization systems",
    coachDepthLabel: "Advanced AI coach",
    analyticsLabel: "Elite analytics",
    battleControlLabel: "Full battle control",
    battleControlHelp: "Elite adds TALY's most advanced battle controls and priority access systems where available.",
    monetizationLabel: "Unlocked",
    stripePriceMonthlyId: resolvePublicPlanPriceId("elite", "monthly"),
    stripePriceAnnualId: resolvePublicPlanPriceId("elite", "annual"),
    appleProductMonthlyId: "com.taly.plan.elite.monthly",
    appleProductAnnualId: "com.taly.plan.elite.annual",
  },
};

export const subscriptionPlans = planTierOrder.map((tier) => planCatalogByTier[tier]);

export const growthPlanConfigs = Object.fromEntries(
  subscriptionPlans.map((plan) => [
    plan.name,
    {
      layerTitle: plan.layerTitle,
      psychology: plan.psychology,
      visibilityLabel: plan.visibilityLabel,
      coachDepthLabel: plan.coachDepthLabel,
      analyticsLabel: plan.analyticsLabel,
      battleControlLabel: plan.battleControlLabel,
      battleControlHelp: plan.battleControlHelp,
      monetizationLabel: plan.monetizationLabel,
      aiRunLabel: plan.aiRunLabel,
    },
  ]),
);

export const planComparisonRows = [
  { label: "Battle entry + voting", Basic: "Included", Pro: "Included", Elite: "Included" },
  { label: "First 3 boosts", Basic: "Included", Pro: "Included", Elite: "Included" },
  { label: "AI tools live", Basic: "4 tools", Pro: "8 tools", Elite: "13 tools" },
  { label: "AI runs / day", Basic: "12", Pro: "50", Elite: "200" },
  { label: "AI caption refinement", Basic: "Limited", Pro: "Unlimited", Elite: "Advanced" },
  { label: "AI creator coach", Basic: "Very limited", Pro: "Full", Elite: "Advanced" },
  { label: "Battle control", Basic: "Auto", Pro: "Timing + rematches", Elite: "Full control" },
  { label: "Performance insights", Basic: "Basic", Pro: "Advanced", Elite: "Elite" },
  { label: "Visibility support", Basic: "Organic", Pro: "Soft boost", Elite: "Priority systems" },
  { label: "Monetization tools", Basic: "Locked", Pro: "Creator prep", Elite: "Unlocked" },
];

export const aiToolCatalog = [
  {
    id: "battle-review",
    title: "Submission readiness",
    requiredTier: "free",
    requiredPlan: "Basic",
    description: "Checks whether a battle submission looks ready for the next creator step.",
  },
  {
    id: "profile-polish",
    title: "Profile review",
    requiredTier: "free",
    requiredPlan: "Basic",
    description: "Checks a creator profile for clarity, trust, and readiness.",
  },
  {
    id: "caption-suggestions",
    title: "AI caption suggestions",
    requiredTier: "free",
    requiredPlan: "Basic",
    description: "Drafts short battle captions inside Free's daily allowance.",
  },
  {
    id: "performance-summary",
    title: "Basic performance summary",
    requiredTier: "free",
    requiredPlan: "Basic",
    description: "Shows a simple growth snapshot for creators on Free.",
  },
  {
    id: "battle-discovery",
    title: "AI battle discovery",
    requiredTier: "pro",
    requiredPlan: "Pro",
    description: "Matches battles to stronger discovery lanes and acceleration opportunities.",
  },
  {
    id: "finals-finder",
    title: "Find close & finals battles",
    requiredTier: "pro",
    requiredPlan: "Pro",
    description: "Surfaces tight battles and finals-ready rounds from the arena.",
  },
  {
    id: "title-generator",
    title: "AI title generator",
    requiredTier: "pro",
    requiredPlan: "Pro",
    description: "Generates sharper battle titles from the current submission state.",
  },
  {
    id: "content-ideas",
    title: "Content ideas",
    requiredTier: "pro",
    requiredPlan: "Pro",
    description: "Suggests formats, hooks, and creator angles based on TALY context.",
  },
  {
    id: "win-lose-analysis",
    title: "Why battles win or lose",
    requiredTier: "elite",
    requiredPlan: "Elite",
    description: "Explains likely reasons a side is leading or falling behind.",
  },
  {
    id: "advanced-insights",
    title: "Advanced AI insights",
    requiredTier: "elite",
    requiredPlan: "Elite",
    description: "Combines profile, studio, and battle signals into deeper creator guidance.",
  },
  {
    id: "trend-timing",
    title: "Trend + timing intelligence",
    requiredTier: "elite",
    requiredPlan: "Elite",
    description: "Suggests stronger release timing and featured format choices.",
  },
  {
    id: "audience-analysis",
    title: "Audience behavior analysis",
    requiredTier: "elite",
    requiredPlan: "Elite",
    description: "Reads vote, gift, and repeat-viewing behavior for deeper insight.",
  },
  {
    id: "performance-breakdown",
    title: "Performance breakdown",
    requiredTier: "elite",
    requiredPlan: "Elite",
    description: "Breaks performance into hook, pacing, identity, and conversion signals.",
  },
];

export function normalizePlanTier(input) {
  const normalized = String(input || "").trim().toLowerCase();

  if (normalized === "elite" || normalized === "premium") {
    return "elite";
  }

  if (normalized === "pro") {
    return "pro";
  }

  return "free";
}

export function normalizePlanName(input) {
  const tier = normalizePlanTier(input);
  return planCatalogByTier[tier].name;
}

export function getPlanByName(input) {
  return planCatalogByTier[normalizePlanTier(input)];
}

export function getPlanDisplayName(input) {
  return getPlanByName(input).displayName;
}

export function getGrowthPlanConfig(input) {
  return growthPlanConfigs[normalizePlanName(input)] || growthPlanConfigs.Basic;
}

export function getPlanRank(input) {
  return planTierOrder.indexOf(normalizePlanTier(input));
}

export function hasPlanAccess(activePlanInput, requiredPlanInput) {
  return getPlanRank(activePlanInput) >= getPlanRank(requiredPlanInput);
}

export function getPlanUnlockedToolCount(input) {
  return aiToolCatalog.filter((tool) => hasPlanAccess(input, tool.requiredTier)).length;
}

export function getNormalizedBillingStatus(input) {
  const normalized = String(input || "").trim().toLowerCase();

  if (billingStatuses.has(normalized)) {
    return normalized;
  }

  if (!normalized || normalized === "free") {
    return "active";
  }

  return "active";
}

export function getNormalizedSubscriptionState({
  planName = "Basic",
  billingStatus = "active",
  currentPeriodEnd = "",
  cancelAtPeriodEnd = false,
} = {}) {
  const tier = normalizePlanTier(planName);
  const normalizedBillingStatus = getNormalizedBillingStatus(billingStatus);
  const periodEnd = currentPeriodEnd ? new Date(currentPeriodEnd).getTime() : NaN;
  const periodStillActive = Number.isFinite(periodEnd) ? periodEnd > Date.now() : false;

  if (tier === "free") {
    return "free";
  }

  if (normalizedBillingStatus === "trialing") {
    return "trialing";
  }

  if (normalizedBillingStatus === "grace_period") {
    return "grace_period";
  }

  if (normalizedBillingStatus === "past_due") {
    return "past_due";
  }

  if (
    normalizedBillingStatus === "canceled_active_until_period_end" ||
    (normalizedBillingStatus === "canceled" && (cancelAtPeriodEnd || periodStillActive))
  ) {
    return "canceled_active_until_period_end";
  }

  if (
    normalizedBillingStatus === "expired" ||
    normalizedBillingStatus === "canceled" ||
    normalizedBillingStatus === "unpaid" ||
    normalizedBillingStatus === "incomplete_expired"
  ) {
    return "expired";
  }

  return tier === "elite" ? "active_elite" : "active_pro";
}

export function buildPlanEntitlement({
  planName = "Basic",
  billingStatus = "active",
  aiRunsUsedToday = 0,
  aiRunsResetAt = "",
  billingProvider = "none",
  currentPeriodEnd = "",
  cancelAtPeriodEnd = false,
  entitlements = null,
} = {}) {
  const requestedPlan = getPlanByName(planName);
  const normalizedBillingStatus = getNormalizedBillingStatus(billingStatus);
  const normalizedSubscriptionState = getNormalizedSubscriptionState({
    planName: requestedPlan.name,
    billingStatus: normalizedBillingStatus,
    currentPeriodEnd,
    cancelAtPeriodEnd,
  });
  const effectivePlan =
    normalizedSubscriptionState === "expired" && requestedPlan.tier !== "free"
      ? getPlanByName("Basic")
      : requestedPlan;
  const effectiveEntitlements = normalizedSubscriptionState === "expired" ? null : entitlements;

  const aiRunsPerDay =
    typeof effectiveEntitlements?.aiRunsPerDay === "number"
      ? effectiveEntitlements.aiRunsPerDay
      : effectivePlan.dailyLimit;
  const nextUsedToday = Math.max(0, Math.min(Number(aiRunsUsedToday || 0), aiRunsPerDay));

  const features = {
    ...planFeatureMatrix[effectivePlan.tier],
    ...(effectiveEntitlements?.features && typeof effectiveEntitlements.features === "object"
      ? effectiveEntitlements.features
      : {}),
  };

  return {
    tier: effectivePlan.tier,
    legacyName: effectivePlan.name,
    displayName: effectivePlan.displayName,
    badge: effectivePlan.badge,
    sourceTier: requestedPlan.tier,
    sourcePlanName: requestedPlan.name,
    sourceDisplayName: requestedPlan.displayName,
    billingProvider,
    billingStatus: normalizedBillingStatus,
    subscriptionState: normalizedSubscriptionState,
    currentPeriodEnd,
    cancelAtPeriodEnd: Boolean(cancelAtPeriodEnd),
    aiToolsLive:
      typeof effectiveEntitlements?.aiToolsLive === "number"
        ? effectiveEntitlements.aiToolsLive
        : effectivePlan.aiToolsLive,
    aiRunsPerDay,
    aiRunsUsedToday: nextUsedToday,
    aiRunsRemainingToday: Math.max(aiRunsPerDay - nextUsedToday, 0),
    aiRunsResetAt,
    features,
    hasBillingIssue: ["grace_period", "past_due"].includes(normalizedSubscriptionState),
    accessEndsAt:
      normalizedSubscriptionState === "canceled_active_until_period_end" ? currentPeriodEnd || "" : "",
  };
}

export function getBillingBannerCopy(entitlement) {
  if (!entitlement) {
    return "";
  }

  if (entitlement.subscriptionState === "grace_period") {
    return `Payment issue. Update billing to keep ${entitlement.displayName} access.`;
  }

  if (entitlement.subscriptionState === "past_due") {
    return `Billing issue. Premium tools may soft-restrict until payment is resolved.`;
  }

  if (entitlement.subscriptionState === "canceled_active_until_period_end" && entitlement.accessEndsAt) {
    return `Subscription ends on ${new Date(entitlement.accessEndsAt).toLocaleDateString()}.`;
  }

  return "";
}

function formatEntitlementDateLabel(value) {
  if (!value) {
    return "";
  }

  try {
    return new Date(value).toLocaleDateString([], {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

export function getEntitlementStatusMeta(entitlement) {
  if (!entitlement) {
    return {
      label: "Free plan",
      shortLabel: "Free",
      tone: "neutral",
      detail: "Free tools are active now.",
    };
  }

  const planDisplayName = entitlement.displayName || "Free";
  const sourceDisplayName = entitlement.sourceDisplayName || planDisplayName;
  const accessEndsLabel = formatEntitlementDateLabel(entitlement.accessEndsAt || entitlement.currentPeriodEnd);

  if (entitlement.subscriptionState === "trialing") {
    return {
      label: `${sourceDisplayName} trial`,
      shortLabel: "Trial",
      tone: "active",
      detail: accessEndsLabel
        ? `${sourceDisplayName} trial is active until ${accessEndsLabel}.`
        : `${sourceDisplayName} trial is active now.`,
    };
  }

  if (entitlement.subscriptionState === "grace_period") {
    return {
      label: "Billing fix needed",
      shortLabel: "Fix billing",
      tone: "warning",
      detail: getBillingBannerCopy(entitlement) || `Update billing to keep ${sourceDisplayName} access.`,
    };
  }

  if (entitlement.subscriptionState === "past_due") {
    return {
      label: "Billing issue",
      shortLabel: "Past due",
      tone: "warning",
      detail: getBillingBannerCopy(entitlement) || `Premium access may soft-restrict until billing is resolved.`,
    };
  }

  if (entitlement.subscriptionState === "canceled_active_until_period_end") {
    return {
      label: "Access ending",
      shortLabel: accessEndsLabel ? `Ends ${accessEndsLabel}` : "Ends soon",
      tone: "ending",
      detail:
        getBillingBannerCopy(entitlement) ||
        `${sourceDisplayName} access stays active until the current period ends.`,
    };
  }

  if (entitlement.subscriptionState === "expired") {
    return {
      label: "Expired",
      shortLabel: "Expired",
      tone: "neutral",
      detail:
        sourceDisplayName && sourceDisplayName !== "Free"
          ? `${sourceDisplayName} access ended. Free tools are active now.`
          : "Free tools are active now.",
    };
  }

  if (entitlement.tier === "free") {
    return {
      label: "Free plan",
      shortLabel: "Free",
      tone: "neutral",
      detail: "Free tools are active now.",
    };
  }

  return {
    label: `${planDisplayName} active`,
    shortLabel: "Active",
    tone: "active",
    detail: `${planDisplayName} access is active.`,
  };
}

export function getPlanCtaLabel({ viewerPlanName = "Basic", targetPlanName = "Basic" } = {}) {
  return getPlanActionMeta({ viewerPlanName, targetPlanName }).label;
}

export function getPlanActionMeta({
  viewerPlanName = "Basic",
  targetPlanName = "Basic",
  subscriptionState = "",
} = {}) {
  const viewerTier = normalizePlanTier(viewerPlanName);
  const targetPlan = getPlanByName(targetPlanName);
  const viewerPlan = getPlanByName(viewerPlanName);

  if (viewerTier === targetPlan.tier) {
    return {
      label:
        subscriptionState === "grace_period" || subscriptionState === "past_due"
          ? "Current plan"
          : "Current plan",
      disabled: true,
      tone: "current",
      isDowngrade: false,
      isUpgrade: false,
      targetPlanName: targetPlan.name,
      viewerPlanName: viewerPlan.name,
    };
  }

  if (getPlanRank(targetPlan.tier) < getPlanRank(viewerTier)) {
    return {
      label: `Switch to ${targetPlan.displayName}`,
      disabled: false,
      tone: "downgrade",
      isDowngrade: true,
      isUpgrade: false,
      targetPlanName: targetPlan.name,
      viewerPlanName: viewerPlan.name,
    };
  }

  return {
    label: targetPlan.tier === "elite" ? "Unlock Elite" : "Unlock Pro",
    disabled: false,
    tone: "upgrade",
    isDowngrade: false,
    isUpgrade: true,
    targetPlanName: targetPlan.name,
    viewerPlanName: viewerPlan.name,
  };
}

export function getAiUpgradePlanName(entitlement) {
  const currentTier = normalizePlanTier(entitlement?.tier || entitlement?.legacyName || "Basic");

  if (currentTier === "free") {
    return "Pro";
  }

  if (currentTier === "pro") {
    return "Elite";
  }

  return "";
}

export function getAiAccessState({
  entitlement = null,
  requiredPlanName = "Basic",
  toolName = "This AI tool",
} = {}) {
  const viewerPlanName = entitlement?.legacyName || "Basic";
  const viewerPlan = getPlanByName(viewerPlanName);
  const requiredPlan = getPlanByName(requiredPlanName);
  const lockedByPlan = getPlanRank(viewerPlan.name) < getPlanRank(requiredPlan.name);
  const blockedByBilling = !lockedByPlan && Boolean(entitlement?.hasBillingIssue) && requiredPlan.tier !== "free";
  const remainingRuns = Math.max(Number(entitlement?.aiRunsRemainingToday || 0), 0);
  const blockedByQuota = !lockedByPlan && !blockedByBilling && remainingRuns <= 0;
  const upgradePlanName = lockedByPlan ? requiredPlan.name : blockedByQuota ? getAiUpgradePlanName(entitlement) : "";
  const upgradePlan = upgradePlanName ? getPlanByName(upgradePlanName) : null;
  const billingMessage = blockedByBilling
    ? getBillingBannerCopy(entitlement) || `Update billing to keep ${viewerPlan.displayName} AI access.`
    : "";
  const quotaMessage = blockedByQuota
    ? upgradePlan
      ? `${viewerPlan.displayName} hit today's AI limit. ${upgradePlan.displayName} includes ${upgradePlan.dailyLimit} runs per day.`
      : `${viewerPlan.displayName} hit today's AI limit.`
    : "";
  const lockedMessage = lockedByPlan
    ? `${toolName} is available on ${requiredPlan.displayName}.`
    : "";
  const availableMessage = `${viewerPlan.displayName} has ${remainingRuns} AI run${remainingRuns === 1 ? "" : "s"} left today.`;

  let ctaLabel = "Run tool";

  if (blockedByBilling) {
    ctaLabel = "Update billing";
  } else if (lockedByPlan && upgradePlan) {
    ctaLabel = getPlanCtaLabel({
      viewerPlanName: viewerPlan.name,
      targetPlanName: upgradePlan.name,
    });
  } else if (blockedByQuota && upgradePlan) {
    ctaLabel = getPlanCtaLabel({
      viewerPlanName: viewerPlan.name,
      targetPlanName: upgradePlan.name,
    });
  } else if (blockedByQuota) {
    ctaLabel = "No runs left today";
  }

  return {
    canRun: !lockedByPlan && !blockedByBilling && !blockedByQuota,
    lockedByPlan,
    blockedByBilling,
    blockedByQuota,
    upgradePlanName,
    ctaLabel,
    message: billingMessage || quotaMessage || lockedMessage || availableMessage,
    remainingRuns,
  };
}

export function loadPlanSnapshot() {
  const defaultPlan = {
    planName: "Basic",
    billingStatus: "active",
    billingProvider: "none",
    currentPeriodEnd: "",
    cancelAtPeriodEnd: false,
    entitlementsJson: null,
    aiRunsUsedToday: 0,
    aiRunsResetAt: "",
    stripeCustomerId: "",
    stripeSubscriptionId: "",
    appleProductId: "",
    appleTransactionId: "",
    appleOriginalTransactionId: "",
    subscriptionBillingInterval: "",
    subscriptionVerifiedAt: "",
  };

  if (typeof window === "undefined") {
    return defaultPlan;
  }

  if (import.meta.env.PROD) {
    return defaultPlan;
  }

  try {
    const savedSnapshot = window.localStorage.getItem("taly-plan-state-v2");

    if (savedSnapshot) {
      const parsed = JSON.parse(savedSnapshot);
      return {
        planName: normalizePlanName(parsed?.planName || parsed?.tier || "Basic"),
        billingStatus: getNormalizedBillingStatus(parsed?.billingStatus || parsed?.subscriptionStatus || "active"),
        billingProvider: String(parsed?.billingProvider || "none"),
        currentPeriodEnd: typeof parsed?.currentPeriodEnd === "string" ? parsed.currentPeriodEnd : "",
        cancelAtPeriodEnd: Boolean(parsed?.cancelAtPeriodEnd),
        entitlementsJson:
          typeof parsed?.entitlementsJson === "string" || (parsed?.entitlementsJson && typeof parsed.entitlementsJson === "object")
            ? parsed.entitlementsJson
            : null,
        aiRunsUsedToday: Number.isFinite(Number(parsed?.aiRunsUsedToday)) ? Number(parsed.aiRunsUsedToday) : 0,
        aiRunsResetAt: typeof parsed?.aiRunsResetAt === "string" ? parsed.aiRunsResetAt : "",
        stripeCustomerId: typeof parsed?.stripeCustomerId === "string" ? parsed.stripeCustomerId : "",
        stripeSubscriptionId: typeof parsed?.stripeSubscriptionId === "string" ? parsed.stripeSubscriptionId : "",
        appleProductId: typeof parsed?.appleProductId === "string" ? parsed.appleProductId : "",
        appleTransactionId: typeof parsed?.appleTransactionId === "string" ? parsed.appleTransactionId : "",
        appleOriginalTransactionId:
          typeof parsed?.appleOriginalTransactionId === "string" ? parsed.appleOriginalTransactionId : "",
        subscriptionBillingInterval:
          typeof parsed?.subscriptionBillingInterval === "string" ? parsed.subscriptionBillingInterval : "",
        subscriptionVerifiedAt:
          typeof parsed?.subscriptionVerifiedAt === "string" ? parsed.subscriptionVerifiedAt : "",
      };
    }

    const savedLegacyPlan = window.localStorage.getItem("taly-selected-plan-v1");

    return {
      ...defaultPlan,
      planName: normalizePlanName(savedLegacyPlan || "Basic"),
    };
  } catch {
    return defaultPlan;
  }
}
