import fs from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const apply = process.argv.includes("--apply");
const REPAIR_REASON = "manual_singing_aerial_battle_repair";

const singingSourceId = "0aef60b8-f10f-4ad5-a43c-2003df3bc8e7";
const singerOpponentSourceId = "23444cac-1fd0-43cb-af8a-20f53a67accf";
const singerOpponentReusableId = "2d8930ab-e251-4b1b-8114-3b93001223f4:A";
const aerialLiveBattleId = "0cf8a3a3-3dbb-45a0-8de0-e5d646896f50";
const aerialSourceIds = [
  "ed430db1-9f03-4a61-aa1a-de8064897d7a",
  "da59d5b3-5471-415f-a28d-505926a4a286",
];

const singingTarget = {
  label: "Singing",
  category: "Singing / Vocals",
  activityId: "singing",
};
const aerialTarget = {
  label: "Aerial",
  category: "Acrobats / Circus / Aerial",
  activityId: "aerial",
};

function parseEnvFile(filePath) {
  const content = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  const env = {};

  for (const rawLine of content.split(/\n/g)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");
    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();

    if (value.length >= 2 && ((value[0] === "\"" && value.at(-1) === "\"") || (value[0] === "'" && value.at(-1) === "'"))) {
      value = value.slice(1, -1);
    }

    env[key] = value;
  }

  return env;
}

function getDeterministicUuid(seed = "") {
  const hash = createHash("sha256").update(String(seed || "taly")).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function getMetadata(row = {}) {
  return row?.battle_metadata && typeof row.battle_metadata === "object" ? row.battle_metadata : {};
}

function getContender(row = {}, side = "A") {
  const metadata = getMetadata(row);
  const contender = side === "B" ? metadata.contenderB : metadata.contenderA;
  return contender && typeof contender === "object" ? contender : {};
}

function getContenderVideo(contender = {}) {
  return String(contender.video || contender.videoUrl || contender.src || "").trim();
}

function getSourceContender(row = {}) {
  const contenderA = getContender(row, "A");
  const contenderB = getContender(row, "B");

  if (getContenderVideo(contenderA)) {
    return { side: "A", contender: contenderA };
  }

  return { side: "B", contender: contenderB };
}

function getCreatorName(row = {}, fallback = "TALY Creator") {
  const metadata = getMetadata(row);
  const { contender } = getSourceContender(row);

  return (
    String(contender.creator || contender.creatorName || contender.displayName || "").trim() ||
    String(metadata.ownerDisplayName || metadata.ownerHandle || "").trim() ||
    fallback
  );
}

function getOwnerUserId(row = {}) {
  const { side, contender } = getSourceContender(row);
  return (
    String(side === "A" ? row.creator_a_id : row.creator_b_id || "").trim() ||
    String(contender.creatorUserId || "").trim() ||
    String(row.creator_id || "").trim() ||
    null
  );
}

function getClipTitle(row = {}) {
  const { contender } = getSourceContender(row);
  return String(contender.clipTitle || row.title || getCreatorName(row)).trim() || "Queued video";
}

function enrichContender(row, target, label) {
  const { contender } = getSourceContender(row);
  const contentScan = contender.contentScan && typeof contender.contentScan === "object" ? contender.contentScan : {};

  return {
    ...contender,
    label,
    creator: getCreatorName(row),
    clipTitle: getClipTitle(row),
    video: getContenderVideo(contender),
    creatorUserId: getOwnerUserId(row) || contender.creatorUserId || "",
    contentScan: {
      ...contentScan,
      categoryHint: target.category,
      activityHint: target.label,
      styleLane: target.label,
      matchActivityId: target.activityId,
      matchActivityCategory: target.category,
    },
  };
}

function buildEmptyOpponent() {
  return {
    creator: "Opponent pending",
    creatorUserId: "",
    clipTitle: "Opponent pending",
    video: "",
  };
}

function buildSingingLiveBattlePayload(sourceRow, opponentRow, repairedAt) {
  const liveBattleId = getDeterministicUuid(`queued-battle-match:${[singingSourceId, singerOpponentReusableId].sort().join(":")}`);
  const title = `${getCreatorName(sourceRow)} vs ${getCreatorName(opponentRow)}`;
  const clipLengthSeconds = Math.max(
    1,
    Number(sourceRow.clip_length_seconds || getMetadata(sourceRow).clipLengthSeconds || 0),
    Number(opponentRow.clip_length_seconds || getMetadata(opponentRow).clipLengthSeconds || 0),
    18,
  );
  const matchReason = "Matched inside Singing / Vocals because same Singing activity.";
  const matchReasonSignals = ["same Singing activity"];

  return {
    id: liveBattleId,
    creator_id: getOwnerUserId(sourceRow),
    creator_a_id: getOwnerUserId(sourceRow),
    creator_b_id: getOwnerUserId(opponentRow),
    video_a_id: null,
    video_b_id: null,
    title,
    votes: 0,
    views: 0,
    likes: 0,
    shares: 0,
    comments: 0,
    gifts: 0,
    coins_a: 0,
    coins_b: 0,
    winner_id: null,
    status: "live",
    visibility: "public",
    clip_length_seconds: clipLengthSeconds,
    battle_metadata: {
      localBattleId: `queue-match-${liveBattleId}`,
      battleRound: "Round of 16",
      source: "queue_auto_match",
      visibility: "public",
      matchedCategory: singingTarget.category,
      matchedActivity: singingTarget.label,
      matchedBattleSummary: `${getClipTitle(sourceRow)} was matched with ${getClipTitle(opponentRow)}.`,
      matchReason,
      matchReasonSignals,
      matchingState: "matched",
      queuedForMatch: false,
      ownerHandle: getMetadata(sourceRow).ownerHandle || getCreatorName(sourceRow),
      ownerDisplayName: getCreatorName(sourceRow),
      clipLengthSeconds,
      hashtags: ["singing", "vocals", "talybattle"],
      votesA: 0,
      votesB: 0,
      gifts: 0,
      contenderA: enrichContender(sourceRow, singingTarget, "A"),
      contenderB: enrichContender(opponentRow, singingTarget, "B"),
      queueAutoMatch: {
        matchedAt: repairedAt,
        score: 1400,
        reasons: matchReasonSignals,
        sourceBattleIds: [singingSourceId, singerOpponentReusableId],
        sourceLocalBattleIds: [getMetadata(sourceRow).localBattleId, getMetadata(opponentRow).localBattleId].filter(Boolean),
        reusedExistingVideo: true,
        repairReason: REPAIR_REASON,
      },
      currentMediaRepair: {
        repairedAt,
        reason: REPAIR_REASON,
        replacedAerialVideoFromSideB: true,
        removedAerialLiveBattleId: aerialLiveBattleId,
      },
    },
    watch_time: 0,
    skip_rate: 0,
    final_score: 1400,
    distribution_phase: "test",
    created_at: repairedAt,
  };
}

function buildMatchedSingingSourceMetadata(row, liveBattle, repairedAt) {
  const metadata = getMetadata(row);

  return {
    ...metadata,
    status: "matched",
    visibility: "public",
    matchingState: "matched",
    queuedForMatch: false,
    matchedCategory: singingTarget.category,
    matchedActivity: singingTarget.label,
    matchedAt: repairedAt,
    matchedBattleId: liveBattle.id,
    matchedBattleTitle: liveBattle.title,
    matchedAgainstName: getMetadata(liveBattle).contenderB?.creator || "",
    matchedBattleSummary: `${getClipTitle(row)} is now competing against ${getMetadata(liveBattle).contenderB?.clipTitle || "another singer"}.`,
    matchReason: getMetadata(liveBattle).matchReason,
    matchReasonSignals: getMetadata(liveBattle).matchReasonSignals || [],
    contenderA: enrichContender(row, singingTarget, "A"),
    contenderB: buildEmptyOpponent(),
    currentMediaRepair: {
      repairedAt,
      reason: REPAIR_REASON,
      liveBattleId: liveBattle.id,
      removedBadOpponentCategory: aerialTarget.category,
    },
  };
}

function buildAerialLiveMetadata(row, repairedAt) {
  const metadata = getMetadata(row);
  const contenderA = getContender(row, "A");
  const contenderB = getContender(row, "B");

  return {
    ...metadata,
    status: "live",
    visibility: "public",
    matchedCategory: aerialTarget.category,
    matchedActivity: aerialTarget.label,
    matchingState: "matched",
    queuedForMatch: false,
    contenderA: {
      ...contenderA,
      contentScan: {
        ...(contenderA.contentScan || {}),
        categoryHint: aerialTarget.category,
        activityHint: aerialTarget.label,
        styleLane: aerialTarget.label,
        matchActivityId: aerialTarget.activityId,
        matchActivityCategory: aerialTarget.category,
      },
    },
    contenderB: {
      ...contenderB,
      contentScan: {
        ...(contenderB.contentScan || {}),
        categoryHint: aerialTarget.category,
        activityHint: aerialTarget.label,
        styleLane: aerialTarget.label,
        matchActivityId: aerialTarget.activityId,
        matchActivityCategory: aerialTarget.category,
      },
    },
    currentMediaRepair: {
      ...(metadata.currentMediaRepair || {}),
      repairedAt,
      reason: `${REPAIR_REASON}_aerial_metadata`,
    },
  };
}

function buildAerialSourceMetadata(row, repairedAt) {
  const metadata = getMetadata(row);

  return {
    ...metadata,
    matchedCategory: aerialTarget.category,
    matchedActivity: aerialTarget.label,
    contenderA: enrichContender(row, aerialTarget, "A"),
    currentMediaRepair: {
      ...(metadata.currentMediaRepair || {}),
      repairedAt,
      reason: `${REPAIR_REASON}_aerial_metadata`,
    },
  };
}

async function loadRows(supabase, ids) {
  const { data, error } = await supabase
    .from("battles")
    .select("*")
    .in("id", ids);

  if (error) {
    throw error;
  }

  return new Map((data || []).map((row) => [row.id, row]));
}

async function upsertLiveBattle(supabase, payload) {
  if (!apply) {
    return payload;
  }

  const { data, error } = await supabase
    .from("battles")
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data || payload;
}

async function updateBattle(supabase, id, payload) {
  if (!apply) {
    return;
  }

  const { error } = await supabase
    .from("battles")
    .update(payload)
    .eq("id", id);

  if (error) {
    throw error;
  }
}

const env = {
  ...process.env,
  ...parseEnvFile(".env.local"),
};
const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const repairedAt = new Date().toISOString();
const rowsById = await loadRows(supabase, [
  singingSourceId,
  singerOpponentSourceId,
  aerialLiveBattleId,
  ...aerialSourceIds,
]);
const missingIds = [singingSourceId, singerOpponentSourceId, aerialLiveBattleId, ...aerialSourceIds].filter((id) => !rowsById.has(id));

if (missingIds.length > 0) {
  throw new Error(`Missing required rows: ${missingIds.join(", ")}`);
}

const singingLivePayload = buildSingingLiveBattlePayload(
  rowsById.get(singingSourceId),
  rowsById.get(singerOpponentSourceId),
  repairedAt,
);
const singingLiveBattle = await upsertLiveBattle(supabase, singingLivePayload);

await updateBattle(supabase, singingSourceId, {
  status: "matched",
  visibility: "public",
  creator_b_id: null,
  battle_metadata: buildMatchedSingingSourceMetadata(rowsById.get(singingSourceId), singingLiveBattle, repairedAt),
});

await updateBattle(supabase, aerialLiveBattleId, {
  status: "live",
  visibility: "public",
  battle_metadata: buildAerialLiveMetadata(rowsById.get(aerialLiveBattleId), repairedAt),
});

for (const sourceId of aerialSourceIds) {
  await updateBattle(supabase, sourceId, {
    battle_metadata: buildAerialSourceMetadata(rowsById.get(sourceId), repairedAt),
  });
}

console.log(JSON.stringify({
  applied: apply,
  repairedAt,
  singingLiveBattle: {
    id: singingLiveBattle.id,
    title: singingLiveBattle.title,
    category: getMetadata(singingLiveBattle).matchedCategory,
    activity: getMetadata(singingLiveBattle).matchedActivity,
    sourceBattleIds: getMetadata(singingLiveBattle).queueAutoMatch?.sourceBattleIds || [],
  },
  repairedSourceBattleId: singingSourceId,
  aerialLiveBattle: {
    id: aerialLiveBattleId,
    sourceBattleIds: aerialSourceIds,
  },
}, null, 2));
