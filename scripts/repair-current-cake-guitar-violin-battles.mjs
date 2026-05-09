import fs from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const apply = process.argv.includes("--apply");

const REPAIR_REASON = "manual_cake_guitar_violin_battle_repair";

const battleTargets = {
  cake: {
    id: "69e5ddfb-9970-4d5d-8271-d5544aa8ccdb",
    label: "Cakes",
    category: "Cooking",
    sourceIds: [
      "c01ab9ec-cc3a-466c-8bb1-a432452f2d52",
      "05983ed1-a071-4f61-9af1-467ed65f96db",
    ],
  },
  guitar: {
    id: "7491498a-12e6-457c-8f9a-6a7f7b5bbac5",
    label: "Guitar",
    category: "Music (Instruments & Bands)",
    sourceIds: [
      "a47814bf-ba4e-415b-81ce-aa1184d315e1",
      "afed9f08-4950-4116-aff8-d6b4c740317a",
    ],
  },
  violin: {
    id: "39e6a096-fcff-431f-8f6f-d6c76d77ab46",
    label: "Violin",
    category: "Music (Instruments & Bands)",
    sourceIds: [
      "a179c706-c401-45c2-923b-bb96427971ae",
      "09d7cf24-1368-4666-902f-ee827fb718c2",
    ],
  },
};

const obsoleteLiveBattleIds = [
  "16552312-0145-4798-8379-7dba6a298484",
  "a0026f90-c542-4773-8782-1a067cfa20df",
  "09733196-c910-4d04-82b7-05553d22eb47",
];

const requeueTargets = [
  {
    id: "d530b24a-31e2-4dc6-80ac-9bf9cfe3e901",
    label: "Drums",
    category: "Music (Instruments & Bands)",
  },
];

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

function getCreatorName(row = {}) {
  const metadata = getMetadata(row);
  const { contender } = getSourceContender(row);

  return (
    String(contender.creator || contender.creatorName || contender.displayName || "").trim() ||
    String(metadata.ownerDisplayName || metadata.ownerHandle || "").trim() ||
    "TALY Creator"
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

function buildHashtags(target, rows) {
  return [...new Set(
    rows
      .flatMap((row) => getMetadata(row).hashtags || [])
      .concat(target.label, target.category, "talybattle")
      .map((tag) => String(tag || "").replace(/^#/, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, ""))
      .filter(Boolean),
  )].slice(0, 6);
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
      matchActivityId: target.label.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      matchActivityCategory: target.category,
    },
  };
}

function getExistingNumber(row, field, fallback = 0) {
  const value = Number(row?.[field] ?? fallback);
  return Number.isFinite(value) ? value : fallback;
}

function buildLiveBattlePayload(target, rows, existingBattle, repairedAt) {
  const [left, right] = rows;
  const title = `${getCreatorName(left)} vs ${getCreatorName(right)}`;
  const clipLengthSeconds = Math.max(
    1,
    Number(left.clip_length_seconds || getMetadata(left).clipLengthSeconds || 0),
    Number(right.clip_length_seconds || getMetadata(right).clipLengthSeconds || 0),
    Number(existingBattle?.clip_length_seconds || 0),
    18,
  );
  const matchReason = `Matched inside ${target.category} because same ${target.label} activity.`;
  const matchReasonSignals = [`same ${target.label} activity`];

  return {
    id: target.id,
    creator_id: getOwnerUserId(left),
    creator_a_id: getOwnerUserId(left),
    creator_b_id: getOwnerUserId(right),
    video_a_id: existingBattle?.video_a_id || null,
    video_b_id: existingBattle?.video_b_id || null,
    title,
    votes: getExistingNumber(existingBattle, "votes"),
    views: getExistingNumber(existingBattle, "views"),
    likes: getExistingNumber(existingBattle, "likes"),
    shares: getExistingNumber(existingBattle, "shares"),
    comments: getExistingNumber(existingBattle, "comments"),
    gifts: getExistingNumber(existingBattle, "gifts"),
    coins_a: getExistingNumber(existingBattle, "coins_a"),
    coins_b: getExistingNumber(existingBattle, "coins_b"),
    winner_id: existingBattle?.winner_id || null,
    status: "live",
    visibility: "public",
    clip_length_seconds: clipLengthSeconds,
    battle_metadata: {
      ...getMetadata(existingBattle),
      localBattleId: `queue-match-${target.id}`,
      battleRound: getMetadata(existingBattle).battleRound || "Round of 16",
      source: "queue_auto_match",
      visibility: "public",
      matchedCategory: target.category,
      matchedActivity: target.label,
      matchedBattleSummary: `${getClipTitle(left)} was matched with ${getClipTitle(right)}.`,
      matchReason,
      matchReasonSignals,
      matchingState: "matched",
      queuedForMatch: false,
      ownerHandle: getMetadata(left).ownerHandle || getCreatorName(left),
      ownerDisplayName: getCreatorName(left),
      clipLengthSeconds,
      hashtags: buildHashtags(target, rows),
      votesA: getMetadata(existingBattle).votesA || 0,
      votesB: getMetadata(existingBattle).votesB || 0,
      gifts: getExistingNumber(existingBattle, "gifts"),
      contenderA: enrichContender(left, target, "A"),
      contenderB: enrichContender(right, target, "B"),
      queueAutoMatch: {
        ...(getMetadata(existingBattle).queueAutoMatch || {}),
        matchedAt: repairedAt,
        score: getExistingNumber(existingBattle, "final_score", 1200),
        reasons: matchReasonSignals,
        sourceBattleIds: target.sourceIds,
        sourceLocalBattleIds: rows.map((row) => getMetadata(row).localBattleId).filter(Boolean),
        repairReason: REPAIR_REASON,
      },
      currentMediaRepair: {
        repairedAt,
        reason: REPAIR_REASON,
        sourceBattleIds: target.sourceIds,
        obsoleteLiveBattleIds,
      },
    },
    watch_time: getExistingNumber(existingBattle, "watch_time"),
    skip_rate: getExistingNumber(existingBattle, "skip_rate"),
    final_score: getExistingNumber(existingBattle, "final_score", 1200),
    distribution_phase: existingBattle?.distribution_phase || "test",
    created_at: existingBattle?.created_at || repairedAt,
  };
}

function buildMatchedSourceMetadata(row, opponent, target, liveBattle, repairedAt) {
  const metadata = getMetadata(row);
  const { side } = getSourceContender(row);
  const contender = enrichContender(row, target, side);

  return {
    ...metadata,
    status: "matched",
    visibility: "public",
    matchingState: "matched",
    queuedForMatch: false,
    matchedCategory: target.category,
    matchedActivity: target.label,
    matchedAt: repairedAt,
    matchedBattleId: liveBattle.id,
    matchedBattleTitle: liveBattle.title,
    matchedAgainstName: getCreatorName(opponent),
    matchedBattleSummary: `${getClipTitle(row)} is now competing against ${getClipTitle(opponent)}.`,
    matchReason: getMetadata(liveBattle).matchReason,
    matchReasonSignals: getMetadata(liveBattle).matchReasonSignals || [],
    contenderA: side === "A" ? contender : metadata.contenderA,
    contenderB: side === "B" ? contender : metadata.contenderB,
    currentMediaRepair: {
      repairedAt,
      reason: REPAIR_REASON,
      liveBattleId: liveBattle.id,
    },
  };
}

function buildRequeuedMetadata(row, target, repairedAt) {
  const metadata = getMetadata(row);
  const { side } = getSourceContender(row);
  const contender = enrichContender(row, target, side);

  return {
    ...metadata,
    status: "queued",
    visibility: "public",
    matchingState: "queued",
    queuedForMatch: true,
    matchedCategory: target.category,
    matchedActivity: target.label,
    matchedAt: "",
    matchedBattleId: "",
    matchedBattleTitle: "",
    matchedAgainstName: "",
    matchedBattleSummary: "Waiting for a compatible rematch after TALY media repair.",
    contenderA: side === "A" ? contender : metadata.contenderA,
    contenderB: side === "B" ? contender : metadata.contenderB,
    currentMediaRepair: {
      repairedAt,
      reason: `${REPAIR_REASON}_requeued`,
    },
  };
}

function buildArchivedMetadata(row, repairedAt) {
  return {
    ...getMetadata(row),
    status: "archived",
    visibility: "private",
    matchingState: "archived",
    queuedForMatch: false,
    archivedAt: repairedAt,
    archivedReason: REPAIR_REASON,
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

async function upsertBattle(supabase, payload) {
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

async function updateSourceRow(supabase, row, status, visibility, battleMetadata) {
  if (!apply) {
    return;
  }

  const { error } = await supabase
    .from("battles")
    .update({
      status,
      visibility,
      battle_metadata: battleMetadata,
    })
    .eq("id", row.id);

  if (error) {
    throw error;
  }
}

async function removeObsoleteLiveBattles(supabase, rowsById, repairedAt) {
  if (!apply) {
    return { deleted: obsoleteLiveBattleIds, archived: [] };
  }

  const { error } = await supabase
    .from("battles")
    .delete()
    .in("id", obsoleteLiveBattleIds);

  if (!error) {
    return { deleted: obsoleteLiveBattleIds, archived: [] };
  }

  const archived = [];
  for (const id of obsoleteLiveBattleIds) {
    const row = rowsById.get(id);
    if (!row) {
      continue;
    }

    const { error: archiveError } = await supabase
      .from("battles")
      .update({
        status: "archived",
        visibility: "private",
        battle_metadata: buildArchivedMetadata(row, repairedAt),
      })
      .eq("id", id);

    if (archiveError) {
      throw error;
    }

    archived.push(id);
  }

  return { deleted: [], archived };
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

for (const target of Object.values(battleTargets).filter((target) => target.id !== battleTargets.cake.id)) {
  const expectedId = getDeterministicUuid(`queued-battle-match:${[...target.sourceIds].sort().join(":")}`);
  if (target.id !== expectedId) {
    throw new Error(`Unexpected deterministic id for ${target.label}: ${expectedId}`);
  }
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const repairedAt = new Date().toISOString();
const allIds = [
  ...Object.values(battleTargets).flatMap((target) => [target.id, ...target.sourceIds]),
  ...obsoleteLiveBattleIds,
  ...requeueTargets.map((target) => target.id),
];
const rowsById = await loadRows(supabase, [...new Set(allIds)]);
const missingRequiredIds = [
  ...Object.values(battleTargets).flatMap((target) => target.sourceIds),
  ...requeueTargets.map((target) => target.id),
].filter((id) => !rowsById.has(id));

if (missingRequiredIds.length > 0) {
  throw new Error(`Missing required source rows: ${missingRequiredIds.join(", ")}`);
}

const plannedBattles = {};

for (const [key, target] of Object.entries(battleTargets)) {
  const sourceRows = target.sourceIds.map((id) => rowsById.get(id));
  const payload = buildLiveBattlePayload(target, sourceRows, rowsById.get(target.id), repairedAt);
  const liveBattle = await upsertBattle(supabase, payload);
  plannedBattles[key] = liveBattle;

  await updateSourceRow(
    supabase,
    sourceRows[0],
    "matched",
    "public",
    buildMatchedSourceMetadata(sourceRows[0], sourceRows[1], target, liveBattle, repairedAt),
  );
  await updateSourceRow(
    supabase,
    sourceRows[1],
    "matched",
    "public",
    buildMatchedSourceMetadata(sourceRows[1], sourceRows[0], target, liveBattle, repairedAt),
  );
}

for (const target of requeueTargets) {
  const row = rowsById.get(target.id);
  await updateSourceRow(
    supabase,
    row,
    "queued",
    "public",
    buildRequeuedMetadata(row, target, repairedAt),
  );
}

const obsoleteResult = await removeObsoleteLiveBattles(supabase, rowsById, repairedAt);

console.log(JSON.stringify({
  applied: apply,
  repairedAt,
  liveBattles: Object.fromEntries(
    Object.entries(plannedBattles).map(([key, battle]) => [
      key,
      {
        id: battle.id,
        title: battle.title,
        category: getMetadata(battle).matchedCategory,
        activity: getMetadata(battle).matchedActivity,
        sourceBattleIds: getMetadata(battle).queueAutoMatch?.sourceBattleIds || [],
      },
    ]),
  ),
  matchedSourceBattleIds: Object.fromEntries(
    Object.entries(battleTargets).map(([key, target]) => [key, target.sourceIds]),
  ),
  requeuedSourceBattleIds: requeueTargets.map((target) => target.id),
  obsoleteLiveBattleIds,
  obsoleteResult,
}, null, 2));
