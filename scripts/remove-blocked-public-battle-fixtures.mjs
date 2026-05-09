import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { isBlockedPublicBattleFixtureRow } from "../api/_lib/economy.js";

const pageSize = 1000;
const archiveReason = ["blocked", "_public", "_battle", "_fixture", "_cleanup"].join("");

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

async function loadAllBattleRows(supabase) {
  const rows = [];
  let from = 0;

  while (true) {
    const to = from + pageSize - 1;
    const { data, error } = await supabase
      .from("battles")
      .select("id,creator_id,creator_a_id,creator_b_id,title,status,visibility,created_at,battle_metadata")
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) {
      throw error;
    }

    if (!Array.isArray(data) || data.length === 0) {
      break;
    }

    rows.push(...data);

    if (data.length < pageSize) {
      break;
    }

    from += pageSize;
  }

  return rows;
}

function buildArchivedMetadata(row = {}, checkedAt = "") {
  return {
    ...getMetadata(row),
    status: "archived",
    visibility: "private",
    matchingState: "archived",
    queuedForMatch: false,
    archivedAt: checkedAt,
    archivedReason: archiveReason,
    blockedFixtureCleanup: {
      checkedAt,
      reason: archiveReason,
    },
  };
}

async function archiveRows(supabase, rows = [], checkedAt = "") {
  const archivedIds = [];

  for (const row of rows) {
    const { error } = await supabase
      .from("battles")
      .update({
        status: "archived",
        visibility: "private",
        battle_metadata: buildArchivedMetadata(row, checkedAt),
      })
      .eq("id", row.id);

    if (error) {
      throw error;
    }

    archivedIds.push(row.id);
  }

  return archivedIds;
}

const env = {
  ...process.env,
  ...parseEnvFile(".env.local"),
};
const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Supabase admin cleanup is not configured.");
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const checkedAt = new Date().toISOString();
const allRows = await loadAllBattleRows(supabase);
const blockedRows = allRows.filter(isBlockedPublicBattleFixtureRow);
const blockedIds = blockedRows.map((row) => row.id);

if (blockedIds.length === 0) {
  console.log("No blocked public battle fixture rows found.");
  process.exit(0);
}

const { error: deleteError } = await supabase.from("battles").delete().in("id", blockedIds);

if (!deleteError) {
  console.log(`Deleted ${blockedIds.length} blocked public battle fixture row(s):`);
  blockedIds.forEach((id) => console.log(`- ${id}`));
  process.exit(0);
}

console.warn(`Delete failed; archiving ${blockedIds.length} row(s) instead.`);
const archivedIds = await archiveRows(supabase, blockedRows, checkedAt);

console.log(`Archived ${archivedIds.length} blocked public battle fixture row(s):`);
archivedIds.forEach((id) => console.log(`- ${id}`));
