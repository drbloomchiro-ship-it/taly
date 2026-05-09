export const STRIPE_CHECKOUT_MISSING_URL_MESSAGE = "Checkout could not start. Please try again.";

function getStripeUrlSummary(url = "") {
  const rawUrl = String(url || "").trim();
  if (!rawUrl) {
    return { hasStripeUrl: false, stripeUrlHost: "" };
  }

  try {
    const parsedUrl = new URL(rawUrl);
    const isStripeHost = /(^|\.)stripe\.com$/i.test(parsedUrl.hostname);
    return {
      hasStripeUrl: isStripeHost,
      stripeUrlHost: isStripeHost ? parsedUrl.hostname : "non-stripe-url",
    };
  } catch {
    return { hasStripeUrl: false, stripeUrlHost: "invalid-url" };
  }
}

/**
 * @param {string} eventName
 * @param {Record<string, any>} details
 */
export function logStripeWorkflowEvent(eventName, details = {}) {
  if (typeof console === "undefined") {
    return;
  }

  const stripeUrlSummary = getStripeUrlSummary(details.url || details.checkoutUrl || details.checkout_url);
  /** @type {Record<string, any>} */
  const safeDetails = {
    ...details,
    ...stripeUrlSummary,
  };

  delete safeDetails.url;
  delete safeDetails.checkoutUrl;
  delete safeDetails.checkout_url;
  delete safeDetails.accessToken;
  delete safeDetails.authorization;
  delete safeDetails.Authorization;

  console.info("[TALY_STRIPE_WORKFLOW]", {
    event: eventName,
    ...safeDetails,
  });
}

export function requireStripeHostedUrl(url, label = "Stripe checkout") {
  const rawUrl = String(url || "").trim();

  if (!rawUrl) {
    throw new Error(STRIPE_CHECKOUT_MISSING_URL_MESSAGE);
  }

  try {
    const parsedUrl = new URL(rawUrl);
    if (parsedUrl.protocol === "https:" && /(^|\.)stripe\.com$/i.test(parsedUrl.hostname)) {
      return rawUrl;
    }
  } catch {}

  throw new Error(`${label} returned an invalid Stripe URL.`);
}
