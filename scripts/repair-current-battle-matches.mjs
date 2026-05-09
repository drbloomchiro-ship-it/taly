import fs from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const BAD_LIVE_BATTLE_IDS = [
  "abf81cb9-4b85-4677-8308-b0e7df326de3",
  "1ab73d87-7832-4ab0-875e-573e429b87a3",
  "d2e5424c-84c2-4ad4-88a1-5afaa6be5206",
];

const SOURCE_IDS = {
  duplicateDanceA: "0c16235e-c052-4809-9f7a-1e5de10cc251",
  duplicateDanceB: "4b4a6370-77bd-40e2-a549-d3996ff6efd2",
  unmatchedDance: "a09b1861-875d-46e2-a3c8-84664683f862",
  skateA: "1e9aec51-bf20-44cc-8c04-0a06b7fbdcfd",
  skateB: "af3c3bdc-af45-4798-ba72-679efb77346f",
  surfA: "32506a3c-3ee7-4723-a8ba-ec2bb6f9aa71",
  surfB: "54c6eb6c-c5e2-4ba4-82d4-9711014a2761",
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
    const first = value.charCodeAt(0);
    const last = value.charCodeAt(value.length - 1);

    if (value.length >= 2 && ((first === 34 && last === 34) || (first === 39 && last === 39))) {
      value = value.slice(1, -1);
    }

    env[key] = value;
  }

  return env;
}

function getDeterministicUuid(seed = "") {
  const normalizedSeed = String(seed || "taly").trim() || "taly";
  const hash = createHash("sha256").update(normalizedSeed).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function getMetadata(row = {}) {
  return row?.battle_metadata && typeof row.battle_metadata === "object" ? row.battle_metadata : {};
}

function getQueuedContender(row = {}) {
  const metadata = getMetadata(row);
  const contenderA = metadata.contenderA && typeof metadata.contenderA === "object" ? metadata.contenderA : {};
  const contenderB = metadata.contenderB && typeof metadata.contenderB === "object" ? metadata.contenderB : {};

  return contenderA.video ? contenderA : contenderB;
}

function getCreatorName(row = {}) {
  const metadata = getMetadata(row);
  const contender = getQueuedContender(row);

  return (
    String(contender.creator || "").trim() ||
    String(metadata.ownerDisplayName || metadata.ownerHandle || "").trim() ||
    "TALY Creator"
  );
}

function getClipTitle(row = {}) {
  const contender = getQueuedContender(row);

  return String(row.title || contender.clipTitle || getCreatorName(row)).trim() || "Queued video";
}

function buildHashtags(...values) {
  return [...new Set(
    values
      .flat()
      .filter(Boolean)
      .flatMap((value) =>
        String(value || "")
          .toLowerCase()
          .replace(/^#/, "")
          .split(/[^a-z0-9]+/g)
          .filter((token) => token.length >= 3),
      ),
  )].slice(0, 6);
}

function buildLiveContender(row, label, activityHint = "") {
  const contender = getQueuedContender(row);

  return {
    ...contender,
    label,
    creator: getCreatorName(row),
    clipTitle: getClipTitle(row),
    video: String(contender.video || "").trim(),
    creatorUserId:
      String(contender.creatorUserId || "").trim() ||
      String(label === "A" ? row.creator_a_id : row.creator_b_id || row.creator_id || "").trim(),
    contentScan: {
      ...(contender.contentScan && typeof contender.contentScan === "object" ? contender.contentScan : {}),
      activityHint:
        String(contender.contentScan?.activityHint || "").trim() ||
        activityHint,
    },
  };
}

function getBattleId(leftId, rightId) {
  return getDeterministicUuid(`queued-battle-match:${[leftId, rightId].sort().join(":")}`);
}

function buildLiveBattlePayload(left, right, { category, activity, matchedAt }) {
  const battleId = getBattleId(left.id, right.id);
  const title = `${getCreatorName(left)} vs ${getCreatorName(right)}`;
  const clipLengthSeconds = Math.max(
    1,
    Number(left.clip_length_seconds || getMetadata(left).clipLengthSeconds || 0),
    Number(right.clip_length_seconds || getMetadata(right).clipLengthSeconds || 0),
    18,
  );
  const hashtags = buildHashtags(
    category,
    activity,
    getClipTitle(left),
    getClipTitle(right),
    getMetadata(left).hashtags,
    getMetadata(right).hashtags,
    "talybattle",
  );
  const contenderA = buildLiveContender(left, "A", activity);
  const contenderB = buildLiveContender(right, "B", activity);

  return {
    id: battleId,
    creator_id: left.creator_id || left.creator_a_id || null,
    creator_a_id: left.creator_a_id || left.creator_id || contenderA.creatorUserId || null,
    creator_b_id: right.creator_a_id || right.creator_id || contenderB.creatorUserId || null,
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
      localBattleId: `queue-match-${battleId}`,
      battleRound: "Round of 16",
      source: "queue_auto_match",
      visibility: "public",
      matchedCategory: category,
      matchedActivity: activity,
      matchedBattleSummary: `${getClipTitle(left)} was rematched with ${getClipTitle(right)}.`,
      matchingState: "matched",
      queuedForMatch: false,
      ownerHandle: getMetadata(left).ownerHandle || contenderA.creator,
      ownerDisplayName: getMetadata(left).ownerDisplayName || contenderA.creator,
      clipLengthSeconds,
      hashtags,
      votesA: 0,
      votesB: 0,
      gifts: 0,
      contenderA,
      contenderB,
      currentMatchRepair: {
        repairedAt: matchedAt,
        reason: "manual_current_battle_match_repair",
        sourceBattleIds: [left.id, right.id],
      },
    },
    watch_time: 0,
    skip_rate: 0,
    final_score: 0,
    distribution_phase: "test",
    created_at: matchedAt,
  };
}

function markSourceMatched(row, opponent, liveBattle, matchedAt) {
  const metadata = getMetadata(row);
  const liveBattleMetadata = getMetadata(liveBattle);

  return {
    ...metadata,
    status: "matched",
    matchingState: "matched",
    queuedForMatch: false,
    matchedCategory: liveBattleMetadata.matchedCategory || metadata.matchedCategory || "",
    matchedActivity: liveBattleMetadata.matchedActivity || metadata.matchedActivity || "",
    matchedAt,
    matchedBattleId: liveBattle.id,
    matchedBattleTitle: liveBattle.title,
    matchedAgainstName: getCreatorName(opponent),
    matchedBattleSummary: `${getClipTitle(row)} is now competing against ${getClipTitle(opponent)}.`,
    currentMatchRepair: {
      repairedAt: matchedAt,
      reason: "manual_current_battle_match_repair",
      liveBattleId: liveBattle.id,
    },
  };
}

function markSourceQueued(row, matchedAt) {
  const metadata = getMetadata(row);

  return {
    ...metadata,
    status: "queued",
    visibility: "public",
    matchingState: "queued",
    queuedForMatch: true,
    matchedAt: "",
    matchedBattleId: "",
    matchedBattleTitle: "",
    matchedAgainstName: "",
    matchedBattleSummary: "Waiting for a compatible rematch after current battle repair.",
    currentMatchRepair: {
      repairedAt: matchedAt,
      reason: "manual_current_battle_match_repair_requeued",
    },
  };
}

function markSourceDuplicateReview(row, matchedAt) {
  const metadata = getMetadata(row);

  return {
    ...metadata,
    source: "duplicate_review",
    status: "duplicate_review",
    visibility: "private",
    matchingState: "duplicate_review",
    queuedForMatch: false,
    matchedAt: "",
    matchedBattleId: "",
    matchedBattleTitle: "",
    matchedAgainstName: "",
    matchedBattleSummary: "Removed from matching because the uploaded file duplicates another queued video.",
    currentMatchRepair: {
      repairedAt: matchedAt,
      reason: "manual_current_battle_duplicate_video_repair",
    },
  };
}

function markLiveBattleArchived(row, matchedAt, replacements) {
  const metadata = getMetadata(row);

  return {
    ...metadata,
    status: "archived",
    visibility: "private",
    matchingState: "archived",
    queuedForMatch: false,
    archivedAt: matchedAt,
    archivedReason: "manual_current_battle_match_repair",
    replacementBattleIds: replacements.filter(Boolean),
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

async function upsertLiveBattle(supabase, payload, apply) {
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

async function updateBattleMetadata(supabase, rowId, status, battleMetadata, apply) {
  if (!apply) {
    return;
  }

  const { error } = await supabase
    .from("battles")
    .update({
      status,
      battle_metadata: battleMetadata,
    })
    .eq("id", rowId);

  if (error) {
    throw error;
  }
}

const apply = process.argv.includes("--apply");
const verify = process.argv.includes("--verify");
const env = {
  ...process.env,
  ...parseEnvFile(".env.local"),
};
const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

const allIds = [...BAD_LIVE_BATTLE_IDS, ...Object.values(SOURCE_IDS)];
const rows = await loadRows(supabase, allIds);
const missingIds = allIds.filter((id) => !rows.has(id));

if (missingIds.length > 0) {
  throw new Error(`Missing battle rows: ${missingIds.join(", ")}`);
}

const matchedAt = new Date().toISOString();
const skateBattlePayload = buildLiveBattlePayload(rows.get(SOURCE_IDS.skateA), rows.get(SOURCE_IDS.skateB), {
  category: "Fitness",
  activity: "Skating",
  matchedAt,
});
const surfBattlePayload = buildLiveBattlePayload(rows.get(SOURCE_IDS.surfA), rows.get(SOURCE_IDS.surfB), {
  category: "Fitness",
  activity: "Surfing",
  matchedAt,
});

if (verify) {
  const verificationIds = [...allIds, skateBattlePayload.id, surfBattlePayload.id];
  const verifiedRows = await loadRows(supabase, verificationIds);
  const summarizeRow = (id) => {
    const row = verifiedRows.get(id);
    const metadata = getMetadata(row);
    const contenderA = metadata.contenderA || {};
    const contenderB = metadata.contenderB || {};

    return {
      id,
      title: row?.title || "",
      status: row?.status || "",
      visibility: metadata.visibility || "",
      matchingState: metadata.matchingState || "",
      queuedForMatch: Boolean(metadata.queuedForMatch),
      matchedCategory: metadata.matchedCategory || "",
      matchedBattleId: metadata.matchedBattleId || "",
      source: metadata.source || "",
      contenderA: {
        creator: contenderA.creator || "",
        clipTitle: contenderA.clipTitle || "",
      },
      contenderB: {
        creator: contenderB.creator || "",
        clipTitle: contenderB.clipTitle || "",
      },
    };
  };

  console.log(JSON.stringify({
    verified: true,
    archivedLiveBattles: BAD_LIVE_BATTLE_IDS.map(summarizeRow),
    repairedLiveBattles: [skateBattlePayload.id, surfBattlePayload.id].map(summarizeRow),
    sourceRows: Object.fromEntries(
      Object.entries(SOURCE_IDS).map(([label, id]) => [label, summarizeRow(id)]),
    ),
  }, null, 2));
  process.exit(0);
}

const skateBattle = await upsertLiveBattle(supabase, skateBattlePayload, apply);
const surfBattle = await upsertLiveBattle(supabase, surfBattlePayload, apply);

for (const badLiveId of BAD_LIVE_BATTLE_IDS) {
  await updateBattleMetadata(
    supabase,
    badLiveId,
    "archived",
    markLiveBattleArchived(rows.get(badLiveId), matchedAt, [skateBattle.id, surfBattle.id]),
    apply,
  );
}

await updateBattleMetadata(
  supabase,
  SOURCE_IDS.skateA,
  "matched",
  markSourceMatched(rows.get(SOURCE_IDS.skateA), rows.get(SOURCE_IDS.skateB), skateBattle, matchedAt),
  apply,
);
await updateBattleMetadata(
  supabase,
  SOURCE_IDS.skateB,
  "matched",
  markSourceMatched(rows.get(SOURCE_IDS.skateB), rows.get(SOURCE_IDS.skateA), skateBattle, matchedAt),
  apply,
);
await updateBattleMetadata(
  supabase,
  SOURCE_IDS.surfA,
  "matched",
  markSourceMatched(rows.get(SOURCE_IDS.surfA), rows.get(SOURCE_IDS.surfB), surfBattle, matchedAt),
  apply,
);
await updateBattleMetadata(
  supabase,
  SOURCE_IDS.surfB,
  "matched",
  markSourceMatched(rows.get(SOURCE_IDS.surfB), rows.get(SOURCE_IDS.surfA), surfBattle, matchedAt),
  apply,
);
await updateBattleMetadata(
  supabase,
  SOURCE_IDS.unmatchedDance,
  "queued",
  markSourceQueued(rows.get(SOURCE_IDS.unmatchedDance), matchedAt),
  apply,
);
await updateBattleMetadata(
  supabase,
  SOURCE_IDS.duplicateDanceA,
  "duplicate_review",
  markSourceDuplicateReview(rows.get(SOURCE_IDS.duplicateDanceA), matchedAt),
  apply,
);
await updateBattleMetadata(
  supabase,
  SOURCE_IDS.duplicateDanceB,
  "duplicate_review",
  markSourceDuplicateReview(rows.get(SOURCE_IDS.duplicateDanceB), matchedAt),
  apply,
);

console.log(JSON.stringify({
  applied: apply,
  archivedLiveBattleIds: BAD_LIVE_BATTLE_IDS,
  createdOrUpdatedLiveBattles: [
    {
      id: skateBattle.id,
      title: skateBattle.title,
      category: skateBattle.battle_metadata?.matchedCategory,
      activity: "Skating",
      sourceBattleIds: [SOURCE_IDS.skateA, SOURCE_IDS.skateB],
    },
    {
      id: surfBattle.id,
      title: surfBattle.title,
      category: surfBattle.battle_metadata?.matchedCategory,
      activity: "Surfing",
      sourceBattleIds: [SOURCE_IDS.surfA, SOURCE_IDS.surfB],
    },
  ],
  requeuedBattleIds: [SOURCE_IDS.unmatchedDance],
  duplicateReviewBattleIds: [SOURCE_IDS.duplicateDanceA, SOURCE_IDS.duplicateDanceB],
}, null, 2));
