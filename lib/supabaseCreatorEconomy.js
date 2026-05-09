import { supabase } from "./supabaseClient";

function isMissingSupabaseResource(error) {
  const message = String(error?.message || error?.details || error?.hint || "").toLowerCase();

  return (
    message.includes("relation") ||
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("column") ||
    message.includes("not found")
  );
}

function createClientUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const randomValue = Math.floor(Math.random() * 16);
    const resolvedValue = character === "x" ? randomValue : (randomValue & 0x3) | 0x8;
    return resolvedValue.toString(16);
  });
}

export async function insertSupabaseGiftTransaction(payload = {}) {
  if (!supabase || !payload?.creatorId || !payload?.battleId || !payload?.giftKey || !payload?.coins) {
    return null;
  }

  const creatorShareUsd = Number(payload.creatorShareUsd || 0);
  const grossUsd = Number(payload.grossUsd || 0);
  const platformShareUsd = Number(payload.platformShareUsd || Math.max(0, grossUsd - creatorShareUsd));
  const eventId = String(payload.eventId || "").trim();

  const { data, error } = await supabase
    .from("gift_transactions")
    .upsert(
      {
        id: createClientUuid(),
        battle_id: payload.battleId,
        creator_id: payload.creatorId,
        sender_user_id: payload.senderUserId || null,
        gift_key: String(payload.giftKey || "").trim(),
        gift_label: String(payload.giftLabel || "").trim(),
        coins: Number(payload.coins || 0),
        gross_usd: grossUsd,
        creator_share_usd: creatorShareUsd,
        platform_share_usd: platformShareUsd,
        event_id: eventId || null,
      },
      eventId ? { onConflict: "event_id" } : undefined,
    )
    .select("*")
    .single();

  if (error) {
    return isMissingSupabaseResource(error) ? null : null;
  }

  return data || null;
}

export async function insertSupabasePayoutRequest(payload = {}) {
  if (!supabase || !payload?.creatorId || !Number.isFinite(Number(payload?.amountUsd || 0))) {
    return null;
  }

  const { data, error } = await supabase
    .from("payout_requests")
    .insert({
      id: createClientUuid(),
      creator_id: payload.creatorId,
      amount_usd: Number(payload.amountUsd || 0),
      status: String(payload.status || "pending"),
      provider: String(payload.provider || "").trim() || null,
      reference_id: String(payload.referenceId || "").trim() || null,
      notes: String(payload.notes || "").trim() || null,
    })
    .select("*")
    .single();

  if (error) {
    return isMissingSupabaseResource(error) ? null : null;
  }

  return data || null;
}
