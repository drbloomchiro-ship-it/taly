import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const apply = process.argv.includes("--apply");
const pageSize = 1000;
const PUBLIC_BATTLE_STATUSES = new Set(["active", "live", "ended"]);
const REPAIR_REASON = "public_duplicate_battle_pair_repair";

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

function normalizeVideoKey(video = "") {
  const rawVideo = String(video || "").trim();
  if (!rawVideo) {
    return "";
  }

  try {
    const url = new URL(rawVideo);
    return decodeURIComponent(url.pathname).replace(/\/+/g, "/").toLowerCase();
  } catch {
    return rawVideo.split(/[?#]/g)[0].trim().toLowerCase();
  }
}

function getBattleVideoPairKey(row = {}) {
  const leftVideo = normalizeVideoKey(getContenderVideo(getContender(row, "A")));
  const rightVideo = normalizeVideoKey(getContenderVideo(getContender(row, "B")));

  if (!leftVideo || !rightVideo || leftVideo === rightVideo) {
    return "";
  }

  return [leftVideo, rightVideo].sort().join("::");
}

function getSourcePairKey(row = {}) {
  const sourceIds = getMetadata(row).queueAutoMatch?.sourceBattleIds;

  if (!Array.isArray(sourceIds) || sourceIds.length < 2) {
    return "";
  }

  const normalizedIds = sourceIds
    .map((id) => String(id || "").trim())
    .filter(Boolean)
    .sort();

  return normalizedIds.length >= 2 ? normalizedIds.join("::") : "";
}

function isPublicBattle(row = {}) {
  const metadata = getMetadata(row);
  const status = String(row.status || metadata.status || "").trim().toLowerCase();
  const visibility = String(row.visibility || metadata.visibility || "public").trim().toLowerCase();

  return PUBLIC_BATTLE_STATUSES.has(status) && visibility === "public" && Boolean(getBattleVideoPairKey(row));
}

function getEngagementScore(row = {}) {
  return [
    row.votes,
    row.views,
    row.likes,
    row.shares,
    row.comments,
    row.gifts,
    row.coins_a,
    row.coins_b,
  ].reduce((total, value) => {
    const numeric = Number(value || 0);
    return total + (Number.isFinite(numeric) ? numeric : 0);
  }, 0);
}

function getStatusPriority(row = {}) {
  const status = String(row.status || "").trim().toLowerCase();
  if (status === "live" || status === "active") {
    return 3;
  }
  if (status === "ended") {
    return 2;
  }
  return 1;
}

function getSourcePriority(row = {}) {
  const metadata = getMetadata(row);
  const source = String(metadata.source || "").trim().toLowerCase();
  const hasSourceIds = Array.isArray(metadata.queueAutoMatch?.sourceBattleIds) && metadata.queueAutoMatch.sourceBattleIds.length >= 2;
  const hasActivity = Boolean(String(metadata.matchedActivity || "").trim());

  return (source === "queue_auto_match" ? 4 : source === "creator_upload" ? 2 : 1) + (hasSourceIds ? 2 : 0) + (hasActivity ? 1 : 0);
}

function chooseBattleToKeep(rows = []) {
  return [...rows].sort((left, right) => {
    const sourceDiff = getSourcePriority(right) - getSourcePriority(left);
    if (sourceDiff) {
      return sourceDiff;
    }

    const statusDiff = getStatusPriority(right) - getStatusPriority(left);
    if (statusDiff) {
      return statusDiff;
    }

    const engagementDiff = getEngagementScore(right) - getEngagementScore(left);
    if (engagementDiff) {
      return engagementDiff;
    }

    const createdDiff = Date.parse(String(right.created_at || "")) - Date.parse(String(left.created_at || ""));
    if (Number.isFinite(createdDiff) && createdDiff) {
      return createdDiff;
    }

    return String(left.id || "").localeCompare(String(right.id || ""));
  })[0];
}

function summarizeBattle(row = {}) {
  const metadata = getMetadata(row);
  const contenderA = getContender(row, "A");
  const contenderB = getContender(row, "B");

  return {
    id: row.id,
    title: row.title,
    status: row.status,
    visibility: row.visibility,
    createdAt: row.created_at,
    source: metadata.source || "",
    category: metadata.matchedCategory || "",
    activity: metadata.matchedActivity || "",
    sourceBattleIds: metadata.queueAutoMatch?.sourceBattleIds || [],
    videos: [
      normalizeVideoKey(getContenderVideo(contenderA)),
      normalizeVideoKey(getContenderVideo(contenderB)),
    ],
  };
}

async function loadAllBattleRows(supabase) {
  const rows = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("battles")
      .select("*")
      .order("created_at", { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) {
      throw error;
    }

    rows.push(...(data || []));

    if (!data || data.length < pageSize) {
      return rows;
    }
  }
}

function collectDuplicateGroups(rows = [], getKey) {
  const groupsByKey = new Map();

  rows.forEach((row) => {
    const key = getKey(row);
    if (!key) {
      return;
    }

    const group = groupsByKey.get(key) || [];
    group.push(row);
    groupsByKey.set(key, group);
  });

  return [...groupsByKey.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([key, group]) => {
      const keep = chooseBattleToKeep(group);
      const archive = group.filter((row) => row.id !== keep.id);

      return {
        key,
        keep,
        archive,
      };
    });
}

function buildArchivedDuplicateMetadata(row, duplicateGroup, checkedAt) {
  const metadata = getMetadata(row);

  return {
    ...metadata,
    status: "archived",
    visibility: "private",
    matchingState: "archived",
    queuedForMatch: false,
    archivedAt: checkedAt,
    archivedReason: REPAIR_REASON,
    duplicateBattleRepair: {
      checkedAt,
      reason: REPAIR_REASON,
      duplicateKey: duplicateGroup.key,
      keptBattleId: duplicateGroup.keep.id,
    },
  };
}

async function archiveDuplicateBattle(supabase, row, duplicateGroup, checkedAt) {
  const { error } = await supabase
    .from("battles")
    .update({
      status: "archived",
      visibility: "private",
      battle_metadata: buildArchivedDuplicateMetadata(row, duplicateGroup, checkedAt),
    })
    .eq("id", row.id);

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
const checkedAt = new Date().toISOString();
const allRows = await loadAllBattleRows(supabase);
const publicBattleRows = allRows.filter(isPublicBattle);
const videoPairDuplicates = collectDuplicateGroups(publicBattleRows, getBattleVideoPairKey);
const sourcePairDuplicates = collectDuplicateGroups(publicBattleRows, getSourcePairKey);
const archiveById = new Map();

for (const group of [...videoPairDuplicates, ...sourcePairDuplicates]) {
  for (const row of group.archive) {
    if (!archiveById.has(row.id)) {
      archiveById.set(row.id, { row, group });
    }
  }
}

if (apply) {
  for (const { row, group } of archiveById.values()) {
    await archiveDuplicateBattle(supabase, row, group, checkedAt);
  }
}

console.log(JSON.stringify({
  applied: apply,
  checkedAt,
  scannedRows: allRows.length,
  publicBattleRows: publicBattleRows.length,
  duplicateVideoPairGroups: videoPairDuplicates.length,
  duplicateSourcePairGroups: sourcePairDuplicates.length,
  archivedDuplicateBattleIds: [...archiveById.keys()],
  videoPairGroups: videoPairDuplicates.map((group) => ({
    key: group.key,
    keep: summarizeBattle(group.keep),
    archive: group.archive.map(summarizeBattle),
  })),
  sourcePairGroups: sourcePairDuplicates.map((group) => ({
    key: group.key,
    keep: summarizeBattle(group.keep),
    archive: group.archive.map(summarizeBattle),
  })),
}, null, 2));
