const planCatalog = {
  free: {
    key: "free",
    displayName: "Free",
    billingMode: "free",
    featured: false,
    publicEnvKeys: {
      monthly: [],
      annual: [],
    },
    serverEnvKeys: {
      monthly: [],
      annual: [],
    },
  },
  pro: {
    key: "pro",
    displayName: "Pro",
    billingMode: "subscription",
    featured: true,
    publicEnvKeys: {
      monthly: [
        "VITE_STRIPE_PRICE_PRO_MONTHLY",
        "VITE_STRIPE_PRICE_PRO_MONTHLY_ID",
        "NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY",
        "NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY_ID",
      ],
      annual: [
        "VITE_STRIPE_PRICE_PRO_ANNUAL",
        "VITE_STRIPE_PRICE_PRO_ANNUAL_ID",
        "NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL",
        "NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL_ID",
      ],
    },
    serverEnvKeys: {
      monthly: [
        "STRIPE_PRICE_PRO_MONTHLY",
        "VITE_STRIPE_PRICE_PRO_MONTHLY",
        "VITE_STRIPE_PRICE_PRO_MONTHLY_ID",
        "NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY",
        "NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY_ID",
        "STRIPE_PRO_MONTHLY_PRICE_ID",
      ],
      annual: [
        "STRIPE_PRICE_PRO_ANNUAL",
        "VITE_STRIPE_PRICE_PRO_ANNUAL",
        "VITE_STRIPE_PRICE_PRO_ANNUAL_ID",
        "NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL",
        "NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL_ID",
        "STRIPE_PRO_ANNUAL_PRICE_ID",
      ],
    },
  },
  elite: {
    key: "elite",
    displayName: "Elite",
    billingMode: "subscription",
    featured: false,
    publicEnvKeys: {
      monthly: [
        "VITE_STRIPE_PRICE_ELITE_MONTHLY",
        "VITE_STRIPE_PRICE_ELITE_MONTHLY_ID",
        "NEXT_PUBLIC_STRIPE_PRICE_ELITE_MONTHLY",
        "NEXT_PUBLIC_STRIPE_PRICE_ELITE_MONTHLY_ID",
      ],
      annual: [
        "VITE_STRIPE_PRICE_ELITE_ANNUAL",
        "VITE_STRIPE_PRICE_ELITE_ANNUAL_ID",
        "NEXT_PUBLIC_STRIPE_PRICE_ELITE_ANNUAL",
        "NEXT_PUBLIC_STRIPE_PRICE_ELITE_ANNUAL_ID",
      ],
    },
    serverEnvKeys: {
      monthly: [
        "STRIPE_PRICE_ELITE_MONTHLY",
        "VITE_STRIPE_PRICE_ELITE_MONTHLY",
        "VITE_STRIPE_PRICE_ELITE_MONTHLY_ID",
        "NEXT_PUBLIC_STRIPE_PRICE_ELITE_MONTHLY",
        "NEXT_PUBLIC_STRIPE_PRICE_ELITE_MONTHLY_ID",
        "STRIPE_ELITE_MONTHLY_PRICE_ID",
      ],
      annual: [
        "STRIPE_PRICE_ELITE_ANNUAL",
        "VITE_STRIPE_PRICE_ELITE_ANNUAL",
        "VITE_STRIPE_PRICE_ELITE_ANNUAL_ID",
        "NEXT_PUBLIC_STRIPE_PRICE_ELITE_ANNUAL",
        "NEXT_PUBLIC_STRIPE_PRICE_ELITE_ANNUAL_ID",
        "STRIPE_ELITE_ANNUAL_PRICE_ID",
      ],
    },
  },
};

function getBillingInterval(interval = "monthly") {
  return interval === "annual" ? "annual" : "monthly";
}

function readEnvValue(envSource, envKeys = []) {
  const source = envSource && typeof envSource === "object" ? envSource : {};

  for (const envKey of envKeys) {
    const value = String(source?.[envKey] || "").trim();
    if (value) {
      return value;
    }
  }

  return "";
}

function getClientEnvSource() {
  /** @type {Record<string, any>} */
  const viteEnv = import.meta.env || {};

  return {
    VITE_STRIPE_PRICE_PRO_MONTHLY: viteEnv.VITE_STRIPE_PRICE_PRO_MONTHLY,
    VITE_STRIPE_PRICE_PRO_MONTHLY_ID: viteEnv.VITE_STRIPE_PRICE_PRO_MONTHLY_ID,
    NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY: viteEnv.NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY,
    NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY_ID: viteEnv.NEXT_PUBLIC_STRIPE_PRICE_PRO_MONTHLY_ID,
    VITE_STRIPE_PRICE_PRO_ANNUAL: viteEnv.VITE_STRIPE_PRICE_PRO_ANNUAL,
    VITE_STRIPE_PRICE_PRO_ANNUAL_ID: viteEnv.VITE_STRIPE_PRICE_PRO_ANNUAL_ID,
    NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL: viteEnv.NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL,
    NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL_ID: viteEnv.NEXT_PUBLIC_STRIPE_PRICE_PRO_ANNUAL_ID,
    VITE_STRIPE_PRICE_ELITE_MONTHLY: viteEnv.VITE_STRIPE_PRICE_ELITE_MONTHLY,
    VITE_STRIPE_PRICE_ELITE_MONTHLY_ID: viteEnv.VITE_STRIPE_PRICE_ELITE_MONTHLY_ID,
    NEXT_PUBLIC_STRIPE_PRICE_ELITE_MONTHLY: viteEnv.NEXT_PUBLIC_STRIPE_PRICE_ELITE_MONTHLY,
    NEXT_PUBLIC_STRIPE_PRICE_ELITE_MONTHLY_ID: viteEnv.NEXT_PUBLIC_STRIPE_PRICE_ELITE_MONTHLY_ID,
    VITE_STRIPE_PRICE_ELITE_ANNUAL: viteEnv.VITE_STRIPE_PRICE_ELITE_ANNUAL,
    VITE_STRIPE_PRICE_ELITE_ANNUAL_ID: viteEnv.VITE_STRIPE_PRICE_ELITE_ANNUAL_ID,
    NEXT_PUBLIC_STRIPE_PRICE_ELITE_ANNUAL: viteEnv.NEXT_PUBLIC_STRIPE_PRICE_ELITE_ANNUAL,
    NEXT_PUBLIC_STRIPE_PRICE_ELITE_ANNUAL_ID: viteEnv.NEXT_PUBLIC_STRIPE_PRICE_ELITE_ANNUAL_ID,
  };
}

export function getPlanBillingDefinition(planKey = "free") {
  const normalizedPlanKey = String(planKey || "free").trim().toLowerCase();
  return planCatalog[normalizedPlanKey] || planCatalog.free;
}

export function getAllPlanBillingDefinitions() {
  return planCatalog;
}

export function resolvePublicPlanPriceId(planKey = "free", billingInterval = "monthly", envSource = getClientEnvSource()) {
  const plan = getPlanBillingDefinition(planKey);
  const interval = getBillingInterval(billingInterval);
  return readEnvValue(envSource, plan.publicEnvKeys?.[interval] || []);
}

export function resolveServerPlanPriceId(planKey = "free", billingInterval = "monthly", envSource) {
  const plan = getPlanBillingDefinition(planKey);
  const interval = getBillingInterval(billingInterval);
  const processEnv =
    typeof globalThis !== "undefined" &&
    globalThis &&
    typeof globalThis === "object" &&
    "process" in globalThis &&
    globalThis.process &&
    typeof globalThis.process === "object" &&
    globalThis.process.env &&
    typeof globalThis.process.env === "object"
      ? globalThis.process.env
      : {};
  const resolvedEnvSource =
    envSource && typeof envSource === "object"
      ? envSource
      : processEnv;

  return readEnvValue(resolvedEnvSource, plan.serverEnvKeys?.[interval] || []);
}

export function getPlanCheckoutConfig(planKey = "free", billingInterval = "monthly", envSource) {
  const plan = getPlanBillingDefinition(planKey);
  const interval = getBillingInterval(billingInterval);
  const publicPriceId = resolvePublicPlanPriceId(plan.key, interval, envSource);

  return {
    key: plan.key,
    displayName: plan.displayName,
    billingMode: plan.billingMode,
    billingInterval: interval,
    featured: Boolean(plan.featured),
    stripePriceIdMonthly: interval === "monthly" ? publicPriceId : resolvePublicPlanPriceId(plan.key, "monthly", envSource),
    stripePriceIdAnnual: interval === "annual" ? publicPriceId : resolvePublicPlanPriceId(plan.key, "annual", envSource),
    stripePriceId: publicPriceId,
  };
}
