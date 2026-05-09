import {
  applyGiftTransfer,
  autoMatchQueuedBattles,
  buildCreatorEarningsStateFromUser,
  CASH_OUT_MINIMUM_USD,
  completeReferralActivity,
  deleteQueuedBattle,
  finalizeBattleOutcome,
  loadPublicBattleFeedPage,
  loadPublicProfilesPage,
  markQueuedBattleMatched,
  processGrowthBoot,
  requestCashOut,
  castBattleVote,
  unlockMaturedEarnings,
} from "../server/_lib/economy.js";
import { resolveAuthenticatedUserIdFromRequest } from "../server/_lib/supabase-admin.js";
import { getRequestSearchParams, readJsonBody, sendJson } from "../server/_lib/stripe.js";

function isProductionRuntime() {
  return (
    String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "production" ||
    String(process.env.NODE_ENV || "").trim().toLowerCase() === "production"
  );
}

export function isAuthorizedCronRequest(req) {
  const cronSecret = String(process.env.CRON_SECRET || "").trim();
  const bearer = String(req?.headers?.authorization || req?.headers?.Authorization || "").trim();
  const vercelCron = String(req?.headers?.["x-vercel-cron"] || "").trim();

  if (cronSecret && bearer === `Bearer ${cronSecret}`) {
    return true;
  }

  if (cronSecret) {
    return false;
  }

  return !isProductionRuntime() && Boolean(vercelCron);
}

export default async function handler(req, res) {
  const searchParams = getRequestSearchParams(req);
  const action = String(searchParams.get("action") || "").trim().toLowerCase();

  try {
    if (action === "gift") {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const senderUserId = await resolveAuthenticatedUserIdFromRequest(req);
      const body = await readJsonBody(req);
      const creatorUserId = String(body?.receiverId || body?.receiver_id || body?.creatorId || body?.creator_id || "").trim();
      const coins = Number(body?.coins || 0);
      const battleId = String(body?.battleId || body?.battle_id || "").trim();

      const result = await applyGiftTransfer({
        senderUserId,
        creatorUserId,
        coins,
        battleId,
      });

      sendJson(res, 200, {
        wallet: result.senderWallet || {
          balance: 0,
          purchased: 0,
          spent: 0,
        },
        creator: {
          earnings: buildCreatorEarningsStateFromUser(result.creator),
          estimatedEarnings: Number(result.creator?.earnings_balance || 0) + Number(result.creator?.earnings_locked || 0),
          earningsInProgress: Number(result.creator?.earnings_locked || 0),
        },
        gift: result.gift,
        battle: result.battle,
        transaction: result.transaction,
      });
      return;
    }

    if (action === "public_feed") {
      if (req.method !== "GET") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const result = await loadPublicBattleFeedPage({
        cursor: String(searchParams.get("cursor") || "").trim(),
        limit: Number(searchParams.get("limit") || 0),
      });

      res.setHeader("Cache-Control", "public, max-age=10, stale-while-revalidate=120");
      res.setHeader("CDN-Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
      res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
      sendJson(res, 200, {
        ok: true,
        ...result,
      });
      return;
    }

    if (action === "public_profiles") {
      if (req.method !== "GET") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const result = await loadPublicProfilesPage({
        ids: String(searchParams.get("ids") || "").split(","),
        handles: String(searchParams.get("handles") || "").split(","),
      });

      res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=120");
      res.setHeader("CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
      res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
      sendJson(res, 200, {
        ok: true,
        ...result,
      });
      return;
    }

    if (action === "growth_boot") {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const userId = await resolveAuthenticatedUserIdFromRequest(req);
      const body = await readJsonBody(req);
      const result = await processGrowthBoot(userId, {
        email: String(body?.email || "").trim(),
        referralCode: String(body?.referralCode || body?.referral_code || "").trim(),
        pendingReferralCode: String(body?.pendingReferralCode || body?.pending_referral_code || "").trim(),
        deviceFingerprint: String(body?.deviceFingerprint || body?.device_fingerprint || "").trim(),
      });

      sendJson(res, 200, {
        ok: true,
        ...result,
      });
      return;
    }

    if (action === "vote") {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const userId = await resolveAuthenticatedUserIdFromRequest(req);
      const body = await readJsonBody(req);
      const battleId = String(body?.battleId || body?.battle_id || "").trim();
      const side = String(body?.side || "").trim().toUpperCase();
      const result = await castBattleVote({
        userId,
        battleId,
        side,
      });

      sendJson(res, 200, {
        ok: true,
        battle: result.battle,
        vote: result.vote,
      });
      return;
    }

    if (action === "referral_activity") {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const userId = await resolveAuthenticatedUserIdFromRequest(req);
      const body = await readJsonBody(req);
      const result = await completeReferralActivity(userId, {
        activityType: String(body?.activityType || body?.activity_type || "").trim(),
        deviceFingerprint: String(body?.deviceFingerprint || body?.device_fingerprint || "").trim(),
      });

      sendJson(res, 200, {
        ok: true,
        ...result,
      });
      return;
    }

    if (action === "cash_out") {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const userId = await resolveAuthenticatedUserIdFromRequest(req);
      const result = await requestCashOut(userId);

      if (!result.eligible) {
        sendJson(res, 200, {
          eligible: false,
          minimum: CASH_OUT_MINIMUM_USD,
          reason: result.reason,
          amount: result.amount,
        });
        return;
      }

      sendJson(res, 200, {
        eligible: true,
        minimum: CASH_OUT_MINIMUM_USD,
        payoutId: result.payoutId,
        amount: result.amount,
        transferId: result.transferId,
      });
      return;
    }

    if (action === "unlock") {
      if (req.method !== "GET" && req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      if (!isAuthorizedCronRequest(req)) {
        sendJson(res, 401, { error: "Unauthorized." });
        return;
      }

      const result = await unlockMaturedEarnings();
      sendJson(res, 200, {
        ok: true,
        ...result,
      });
      return;
    }

    if (action === "auto_match_queued_battles") {
      if (req.method !== "GET" && req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      if (!isAuthorizedCronRequest(req)) {
        sendJson(res, 401, { error: "Unauthorized." });
        return;
      }

      const dryRun = String(searchParams.get("dryRun") || searchParams.get("dry_run") || "").trim().toLowerCase() === "true";
      const limit = Number(searchParams.get("limit") || 0);
      const scanLimit = Number(searchParams.get("scanLimit") || searchParams.get("scan_limit") || 0);
      const result = await autoMatchQueuedBattles({
        dryRun,
        limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
        scanLimit: Number.isFinite(scanLimit) && scanLimit > 0 ? scanLimit : undefined,
      });

      sendJson(res, 200, result);
      return;
    }

    if (action === "match_queued_battle") {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const userId = await resolveAuthenticatedUserIdFromRequest(req);
      const body = await readJsonBody(req);
      const result = await markQueuedBattleMatched({
        actorUserId: userId,
        sourceBattleId: String(body?.sourceBattleId || body?.source_battle_id || "").trim(),
        liveBattleId: String(body?.liveBattleId || body?.live_battle_id || "").trim(),
        liveBattleTitle: String(body?.liveBattleTitle || body?.live_battle_title || "").trim(),
        matchedAgainstName: String(body?.matchedAgainstName || body?.matched_against_name || "").trim(),
        matchReason: String(body?.matchReason || body?.match_reason || "").trim(),
        matchReasonSignals: Array.isArray(body?.matchReasonSignals)
          ? body.matchReasonSignals
          : Array.isArray(body?.match_reason_signals)
            ? body.match_reason_signals
            : [],
      });

      sendJson(res, 200, {
        ok: true,
        ...result,
      });
      return;
    }

    if (action === "delete_queued_battle") {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const userId = await resolveAuthenticatedUserIdFromRequest(req);
      const body = await readJsonBody(req);
      const result = await deleteQueuedBattle({
        actorUserId: userId,
        battleId: String(body?.battleId || body?.battle_id || "").trim(),
        localBattleId: String(body?.localBattleId || body?.local_battle_id || "").trim(),
      });

      sendJson(res, 200, {
        ok: true,
        ...result,
      });
      return;
    }

    if (action === "end_battle") {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }

      const userId = await resolveAuthenticatedUserIdFromRequest(req);
      const body = await readJsonBody(req);
      const battleId = String(body?.battleId || body?.battle_id || "").trim();
      const battle = await finalizeBattleOutcome(battleId, userId);

      sendJson(res, 200, {
        ok: true,
        battle,
      });
      return;
    }

    sendJson(res, 404, { error: "Unknown economy action." });
  } catch (error) {
    if (action === "public_feed") {
      res.setHeader("Cache-Control", "no-store");
      console.warn("[TALY_ECONOMY] Public feed failed.", {
        message: error instanceof Error ? error.message : "unknown_error",
      });
      sendJson(res, 200, {
        ok: false,
        battles: [],
        nextCursor: "",
        hasMore: false,
        limit: 0,
        error: "Unable to load public battles right now.",
      });
      return;
    }

    const statusCode = Number(error?.statusCode) || (action === "unlock" ? 500 : 400);
    sendJson(res, statusCode, {
      error:
        error instanceof Error
          ? error.message
          : action === "cash_out"
          ? "Unable to cash out right now."
          : action === "gift"
            ? "Unable to apply the gift right now."
            : action === "public_feed"
              ? "Unable to load public battles right now."
            : action === "match_queued_battle" ||
                action === "delete_queued_battle" ||
                action === "auto_match_queued_battles"
              ? "Unable to update the video queue right now."
              : "Unable to unlock earnings right now.",
    });
  }
}
