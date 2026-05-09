import { sendJson } from "../server/_lib/stripe.js";
import { sendMonitoringAlert } from "../server/_lib/monitoring-alerts.js";

import pixabayImportHandler from "../server/_routes/pixabay/import.js";
import pixabaySearchHandler from "../server/_routes/pixabay/search.js";
import stripeBillingPortalHandler from "../server/_routes/stripe/billing-portal.js";
import stripeCampaignStatusHandler from "../server/_routes/stripe/campaign-status.js";
import stripeCheckoutCampaignHandler from "../server/_routes/stripe/checkout-campaign.js";
import stripeCheckoutCoinsHandler from "../server/_routes/stripe/checkout-coins.js";
import stripeCheckoutPlansHandler from "../server/_routes/stripe/checkout-plans.js";
import stripeCreateCheckoutSessionHandler from "../server/_routes/stripe/create-checkout-session.js";
import stripeFinalizeCoinsHandler from "../server/_routes/stripe/finalize-coins.js";
import stripeLatestCoinsPurchaseHandler from "../server/_routes/stripe/latest-coins-purchase.js";
import stripeOnboardingLinkHandler from "../server/_routes/stripe/onboarding-link.js";
import stripePayoutStatusHandler from "../server/_routes/stripe/payout-status.js";
import stripeSubscriptionStatusHandler from "../server/_routes/stripe/subscription-status.js";
import stripeWebhookHandler from "../server/_routes/stripe/webhook.js";
import studioCompressUploadHandler from "../server/_routes/studio/compress-upload.js";
import studioFaststartBattleVideoHandler from "../server/_routes/studio/faststart-battle-video.js";
import studioModerateBattleVideoHandler from "../server/_routes/studio/moderate-battle-video.js";
import studioRenderMp4Handler from "../server/_routes/studio/render-mp4.js";
import studioSignedBattleUploadHandler from "../server/_routes/studio/signed-battle-upload.js";
import studioUploadBattleVideoHandler from "../server/_routes/studio/upload-battle-video.js";
import studioVideoEditHandler from "../server/_routes/studio/video-edit.js";
import telemetryEventsHandler from "../server/_routes/telemetry/events.js";
import videoMuxBackfillHandler from "../server/_routes/video/mux-backfill.js";
import videoMuxDirectUploadHandler from "../server/_routes/video/mux-direct-upload.js";
import videoMuxIngestHandler from "../server/_routes/video/mux-ingest.js";
import muxWebhookHandler from "../server/_routes/webhooks/mux.js";

export const ROUTES = {
  pixabay: {
    import: pixabayImportHandler,
    search: pixabaySearchHandler,
  },
  stripe: {
    "billing-portal": stripeBillingPortalHandler,
    "campaign-status": stripeCampaignStatusHandler,
    "checkout-campaign": stripeCheckoutCampaignHandler,
    "checkout-coins": stripeCheckoutCoinsHandler,
    "checkout-plans": stripeCheckoutPlansHandler,
    "coin-wallet": stripeLatestCoinsPurchaseHandler,
    "create-checkout-session": stripeCreateCheckoutSessionHandler,
    "finalize-coins": stripeFinalizeCoinsHandler,
    "latest-coins-purchase": stripeLatestCoinsPurchaseHandler,
    "onboarding-link": stripeOnboardingLinkHandler,
    "payout-status": stripePayoutStatusHandler,
    "subscription-status": stripeSubscriptionStatusHandler,
    webhook: stripeWebhookHandler,
  },
  studio: {
    "compress-upload": studioCompressUploadHandler,
    "faststart-battle-video": studioFaststartBattleVideoHandler,
    "moderate-battle-video": studioModerateBattleVideoHandler,
    "render-mp4": studioRenderMp4Handler,
    "signed-battle-upload": studioSignedBattleUploadHandler,
    "upload-battle-video": studioUploadBattleVideoHandler,
    "video-edit": studioVideoEditHandler,
  },
  telemetry: {
    events: telemetryEventsHandler,
  },
  video: {
    "mux-backfill": videoMuxBackfillHandler,
    "mux-direct-upload": videoMuxDirectUploadHandler,
    "mux-ingest": videoMuxIngestHandler,
  },
  webhooks: {
    mux: muxWebhookHandler,
  },
};

function getRequestUrl(req) {
  const protocol = String(req?.headers?.["x-forwarded-proto"] || "https").split(",")[0].trim() || "https";
  const host = String(req?.headers?.host || "www.talyvote.com").trim() || "www.talyvote.com";
  return new URL(req?.url || "/api/api-router", `${protocol}://${host}`);
}

function normalizeSegment(value = "") {
  return decodeURIComponent(String(value || ""))
    .replace(/^\/+|\/+$/g, "")
    .trim()
    .toLowerCase();
}

function applyRouterQuery(req, url, namespace, route) {
  url.searchParams.delete("namespace");
  url.searchParams.delete("route");

  if (namespace === "stripe" && route === "coin-wallet") {
    url.searchParams.set("action", "wallet");
  }

  req.url = `${url.pathname}${url.search}`;
}

export default async function handler(req, res) {
  const url = getRequestUrl(req);
  const namespace = normalizeSegment(url.searchParams.get("namespace") || req?.query?.namespace || "");
  const route = normalizeSegment(url.searchParams.get("route") || req?.query?.route || "");
  const routeHandler = ROUTES[namespace]?.[route];

  if (!routeHandler) {
    sendJson(res, 404, {
      error: "API route not found.",
      namespace,
      route,
    });
    return;
  }

  applyRouterQuery(req, url, namespace, route);
  try {
    await routeHandler(req, res);
  } catch (error) {
    console.error("[TALY_API_ROUTER] Route handler failed.", {
      namespace,
      route,
      message: error instanceof Error ? error.message : "unknown_error",
    });
    await sendMonitoringAlert({
      source: "api",
      severity: "error",
      title: "Unhandled API route error",
      summary: `${namespace}/${route} failed before it could send a response.`,
      details: {
        namespace,
        route,
        message: error instanceof Error ? error.message : "unknown_error",
      },
      dedupeKey: `api-router:${namespace}:${route}`,
    });

    if (!res.headersSent && !res.writableEnded) {
      sendJson(res, 500, {
        error: "Request could not be completed right now.",
      });
    }
  }
}
