import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { autoMatchQueuedBattles } from "../api/_lib/economy.js";

const apply = process.argv.includes("--apply");
const rematch = process.argv.includes("--rematch");
const pageSize = 1000;

const activityProfiles = [
  { id: "salsa-dancing", label: "Salsa Dancing", category: "Dancing", specificity: "specific", terms: ["salsa", "bachata", "merengue", "latin dance"] },
  { id: "hip-hop-dancing", label: "Hip-Hop Dancing", category: "Dancing", specificity: "specific", terms: ["hip hop", "hip-hop", "hiphop", "street dance", "breakdance"] },
  { id: "ballet-dancing", label: "Ballet", category: "Dancing", specificity: "specific", terms: ["ballet", "pointe", "pirouette", "barre"] },
  { id: "dancing", label: "Dancing", category: "Dancing", specificity: "generic", terms: ["dance", "dancing", "choreography", "choreo", "freestyle", "routine"] },
  { id: "skating", label: "Skateboarding", category: "Fitness / Strength / Stunts", specificity: "specific", terms: ["skate", "skating", "skateboard", "skateboarding", "kickflip", "ollie", "boarding"] },
  { id: "surfing", label: "Surfing", category: "Fitness / Strength / Stunts", specificity: "specific", terms: ["surf", "surfin", "surfing", "surfboard", "wave", "waves", "barrel"] },
  { id: "yoga", label: "Yoga", category: "Fitness / Strength / Stunts", specificity: "specific", terms: ["yoga", "yogi", "asana", "vinyasa", "hatha", "downward dog"] },
  { id: "aerial", label: "Aerial", category: "Acrobats / Circus / Aerial", specificity: "specific", terms: ["aerial", "aerialist", "aerial silks", "aerial silk", "silks", "lyra", "aerial hoop", "trapeze"] },
  { id: "gymnastics", label: "Gymnastics", category: "Acrobats / Circus / Aerial", specificity: "specific", terms: ["acro", "acrobatic", "acrobatics", "backbend", "backflip", "cartwheel", "flip", "flips", "gymnastics", "handstand", "tumble", "tumbling"] },
  { id: "fitness", label: "Fitness", category: "Fitness / Strength / Stunts", specificity: "generic", terms: ["fitness", "workout", "gym", "training", "lift", "lifting", "exercise"] },
  { id: "cakes", label: "Cakes", category: "Cooking", specificity: "specific", terms: ["cake", "cakes", "cupcake", "frosting", "icing", "buttercream"] },
  { id: "pizza", label: "Pizza", category: "Cooking", specificity: "specific", terms: ["pizza", "pepperoni", "margherita"] },
  { id: "pasta", label: "Pasta", category: "Cooking", specificity: "specific", terms: ["pasta", "spaghetti", "fettuccine", "ravioli", "noodles"] },
  { id: "coffee", label: "Coffee", category: "Drinks", specificity: "specific", terms: ["coffee", "espresso", "latte", "barista", "brew", "brewing", "cafe", "cappuccino", "cold brew"] },
  { id: "drinks", label: "Drinks", category: "Drinks", specificity: "specific", terms: ["drink", "drinks", "cocktail", "cocktails", "mocktail", "smoothie"] },
  { id: "cooking", label: "Cooking", category: "Cooking", specificity: "generic", terms: ["cook", "cooking", "chef", "recipe", "food", "kitchen", "bake", "baking", "grill"] },
  { id: "rap", label: "Rap", category: "Singing / Vocals", specificity: "specific", terms: ["rap", "rapper", "rapping", "cypher", "bars"] },
  { id: "guitar", label: "Guitar", category: "Music (Instruments & Bands)", specificity: "specific", family: "instrument", terms: ["guitar", "guitarist", "acoustic", "electric guitar", "riff"] },
  { id: "piano", label: "Piano", category: "Music (Instruments & Bands)", specificity: "specific", family: "instrument", terms: ["piano", "pianist", "keyboard", "keys"] },
  { id: "violin", label: "Violin", category: "Music (Instruments & Bands)", specificity: "specific", family: "instrument", terms: ["violin", "violins", "violinist", "fiddle", "fiddler", "strings"] },
  { id: "saxophone", label: "Saxophone", category: "Music (Instruments & Bands)", specificity: "specific", family: "instrument", terms: ["sax", "saxophone", "saxophonist", "alto sax", "tenor sax", "jazz sax"] },
  { id: "drums", label: "Drums", category: "Music (Instruments & Bands)", specificity: "specific", family: "instrument", terms: ["drums", "drum", "drummer", "drumming", "percussion"] },
  { id: "instrumental", label: "Instrumental", category: "Music (Instruments & Bands)", specificity: "generic", family: "instrument", terms: ["instrumental", "instrument", "instruments", "musician", "soloist"] },
  { id: "singing", label: "Singing", category: "Singing / Vocals", specificity: "specific", terms: ["sing", "singing", "vocal", "vocals", "karaoke", "song", "microphone", "mic"] },
  { id: "style", label: "Style", category: "Fashion / Style", specificity: "generic", terms: ["style", "fashion", "fit check", "fitcheck", "outfit", "makeup", "beauty", "sneaker", "glam"] },
  { id: "jokes", label: "Jokes", category: "Comedy / Stand-Up", specificity: "specific", terms: ["joke", "jokes", "one liner", "one-liner", "punchline", "dad joke"] },
  { id: "comedy", label: "Comedy", category: "Comedy / Stand-Up", specificity: "generic", terms: ["comedy", "comedian", "funny", "laugh", "standup", "stand up", "stand-up", "skit", "prank", "reaction"] },
];

function parseEnvFile(filePath) {
  const content = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  const env = {};

  for (const rawLine of content.split(/\n/g)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const separatorIndex = line.indexOf("=");
    let value = line.slice(separatorIndex + 1).trim();
    if (value.length >= 2 && ((value[0] === "\"" && value.at(-1) === "\"") || (value[0] === "'" && value.at(-1) === "'"))) {
      value = value.slice(1, -1);
    }
    env[line.slice(0, separatorIndex).trim()] = value;
  }

  return env;
}

function normalizeToken(value = "") {
  return String(value || "").toLowerCase().replace(/^[@#]/, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function getMetadata(row = {}) {
  return row?.battle_metadata && typeof row.battle_metadata === "object" ? row.battle_metadata : {};
}

function getVideoFileName(video = "") {
  try {
    const url = new URL(String(video || ""));
    return decodeURIComponent(url.pathname.split("/").pop() || "");
  } catch {
    return String(video || "").split(/[/?#]/g).filter(Boolean).pop() || "";
  }
}

function inferActivity(...values) {
  const haystack = normalizeToken(values.flat(Infinity).filter(Boolean).join(" "));
  if (!haystack) return null;

  if (/\b(joke|jokes|comedy|comedian|standup|stand up|stand up comedy|skit)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "jokes");
  }

  if (/\b(sing|singing|vocal|vocals|karaoke)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "singing");
  }

  if (/\b(coffee|espresso|latte|barista|cold brew)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "coffee");
  }

  if (/\b(drink|drinks|cocktail|mocktail|smoothie|juice|tea|matcha)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "drinks");
  }

  if (/\b(cake|cakes|cupcake|frosting|icing|buttercream)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "cakes");
  }

  if (/\b(pizza)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "pizza");
  }

  if (/\b(pasta|spaghetti|fettuccine|ravioli|noodles)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "pasta");
  }

  if (/\b(cook|cooking|chef|recipe|baking|bbq|barbecue)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "cooking");
  }

  if (/\b(violin|violins|violinist|fiddle|fiddler)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "violin");
  }

  if (/\b(guitar|guitars|guitarist|electric guitar|acoustic guitar|guitar riff)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "guitar");
  }

  if (/\b(piano|pianist|keyboard)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "piano");
  }

  if (/\b(sax|saxophone|saxophonist)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "saxophone");
  }

  if (/\b(drums|drum|drummer|drumming|percussion)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "drums");
  }

  if (/\b(skate|skating|skateboard|skateboarding|kickflip|ollie|boarding)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "skating");
  }

  if (/\b(yoga|yogi|asana|vinyasa|hatha)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "yoga");
  }

  if (/\b(aerial|aerialist|silks|lyra|trapeze)\b/.test(haystack)) {
    return activityProfiles.find((profile) => profile.id === "aerial");
  }

  return activityProfiles
    .map((profile) => {
      const score = profile.terms.reduce((total, term) => {
        const normalizedTerm = normalizeToken(term);
        if (!normalizedTerm) return total;
        if (haystack === normalizedTerm) return total + 14;
        return haystack.includes(normalizedTerm)
          ? total + normalizedTerm.split(/\s+/g).length * 4 + (profile.specificity === "specific" ? 3 : 0)
          : total;
      }, 0);
      return { profile, score };
    })
    .sort((left, right) => right.score - left.score)[0]?.score > 0
    ? activityProfiles
        .map((profile) => ({
          profile,
          score: profile.terms.reduce((total, term) => {
            const normalizedTerm = normalizeToken(term);
            if (!normalizedTerm) return total;
            if (haystack === normalizedTerm) return total + 14;
            return haystack.includes(normalizedTerm)
              ? total + normalizedTerm.split(/\s+/g).length * 4 + (profile.specificity === "specific" ? 3 : 0)
              : total;
          }, 0),
        }))
        .sort((left, right) => right.score - left.score)[0].profile
    : null;
}

function getContender(row = {}, side = "A") {
  const metadata = getMetadata(row);
  const contender = side === "B" ? metadata.contenderB : metadata.contenderA;
  return contender && typeof contender === "object" ? contender : {};
}

function describeContender(row, contender = {}) {
  const metadata = getMetadata(row);
  const scan = contender.contentScan && typeof contender.contentScan === "object" ? contender.contentScan : {};
  const profile = inferActivity(
    metadata.hashtags,
    row.title,
    contender.clipTitle,
    contender.note,
    scan.labels,
    scan.signals,
    scan.transcriptExcerpt,
    scan.activityHint,
    scan.categoryHint,
    scan.styleLane,
    getVideoFileName(contender.video),
  );
  const category = profile?.category || String(scan.categoryHint || metadata.matchedCategory || row.category || "").trim();

  return {
    profile,
    category,
    video: String(contender.video || "").trim(),
  };
}

function areCompatible(left, right) {
  if (!left.video || !right.video || left.video === right.video) return false;
  if (left.profile && right.profile) {
    if (left.profile.id === right.profile.id) return true;
    if (left.profile.category !== right.profile.category) return false;
    if (
      left.profile.family &&
      left.profile.family === right.profile.family &&
      (left.profile.specificity !== "specific" || right.profile.specificity !== "specific")
    ) {
      return true;
    }
    return left.profile.specificity !== "specific" && right.profile.specificity !== "specific";
  }
  return normalizeToken(left.category) && normalizeToken(left.category) === normalizeToken(right.category);
}

function hasSingleVideo(row = {}) {
  const a = getContender(row, "A");
  const b = getContender(row, "B");
  return Boolean(String(a.video || "").trim()) !== Boolean(String(b.video || "").trim());
}

function indexSourceRowsByVideo(rows = []) {
  const map = new Map();
  rows.forEach((row) => {
    if (!hasSingleVideo(row)) return;
    for (const side of ["A", "B"]) {
      const contender = getContender(row, side);
      const video = String(contender.video || "").trim();
      if (video && !map.has(video)) map.set(video, row);
    }
  });
  return map;
}

async function loadAllRows(supabase) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("battles")
      .select("id,creator_id,creator_a_id,creator_b_id,title,status,visibility,clip_length_seconds,battle_metadata,created_at")
      .order("created_at", { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
  }
}

function buildArchivedMetadata(row, issue, checkedAt) {
  return {
    ...getMetadata(row),
    visibility: "private",
    matchingState: "archived",
    queuedForMatch: false,
    archivedAt: checkedAt,
    archivedReason: "battle_matchup_integrity_repair",
    matchupIntegrityAudit: issue,
  };
}

function buildRequeuedMetadata(row, checkedAt) {
  const metadata = getMetadata(row);
  const contenderA = getContender(row, "A");
  const contenderB = getContender(row, "B");
  const side = String(contenderA.video || "").trim() ? "A" : "B";
  const contender = side === "A" ? contenderA : contenderB;
  const descriptor = describeContender(row, contender);
  const nextContender = {
    ...contender,
    contentScan: {
      ...(contender.contentScan && typeof contender.contentScan === "object" ? contender.contentScan : {}),
      categoryHint: descriptor.profile?.category || descriptor.category || contender.contentScan?.categoryHint || "",
      activityHint: descriptor.profile?.label || contender.contentScan?.activityHint || "",
      styleLane: descriptor.profile?.label || contender.contentScan?.styleLane || "",
    },
  };

  return {
    ...metadata,
    visibility: "public",
    matchingState: "queued",
    queuedForMatch: true,
    matchedCategory: descriptor.profile?.category || descriptor.category || metadata.matchedCategory || "Open",
    matchedActivity: descriptor.profile?.label || "",
    matchedAt: "",
    matchedBattleId: "",
    matchedBattleTitle: "",
    matchedAgainstName: "",
    matchedBattleSummary: "Waiting for a compatible rematch after TALY matchup integrity repair.",
    contenderA: side === "A" ? nextContender : contenderA,
    contenderB: side === "B" ? nextContender : contenderB,
    matchupIntegrityAudit: {
      checkedAt,
      reason: "requeued_after_mismatched_live_battle",
    },
  };
}

const env = { ...process.env, ...parseEnvFile(".env.local") };
process.env.SUPABASE_URL ||= env.SUPABASE_URL || env.VITE_SUPABASE_URL;
process.env.SUPABASE_SERVICE_ROLE_KEY ||= env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const rows = await loadAllRows(supabase);
const sourceRowsByVideo = indexSourceRowsByVideo(rows);
const checkedAt = new Date().toISOString();
const liveRows = rows.filter((row) => {
  const status = String(row.status || "").toLowerCase();
  const metadata = getMetadata(row);
  return ["active", "live"].includes(status) && (metadata.visibility || row.visibility || "public") === "public";
});
const mismatches = liveRows
  .map((row) => {
    const left = describeContender(row, getContender(row, "A"));
    const right = describeContender(row, getContender(row, "B"));
    return {
      row,
      left,
      right,
      compatible: areCompatible(left, right),
      sourceRows: [sourceRowsByVideo.get(left.video), sourceRowsByVideo.get(right.video)].filter(Boolean),
    };
  })
  .filter((entry) => !entry.compatible);

if (apply) {
  for (const entry of mismatches) {
    const issue = {
      checkedAt,
      reason: "mismatched_live_battle_archived",
      left: { activity: entry.left.profile?.label || "", category: entry.left.profile?.category || entry.left.category || "" },
      right: { activity: entry.right.profile?.label || "", category: entry.right.profile?.category || entry.right.category || "" },
    };
    const { error } = await supabase
      .from("battles")
      .update({ status: "archived", visibility: "private", battle_metadata: buildArchivedMetadata(entry.row, issue, checkedAt) })
      .eq("id", entry.row.id);
    if (error) throw error;

    for (const sourceRow of entry.sourceRows) {
      const { error: sourceError } = await supabase
        .from("battles")
        .update({ status: "queued", visibility: "public", battle_metadata: buildRequeuedMetadata(sourceRow, checkedAt) })
        .eq("id", sourceRow.id);
      if (sourceError) throw sourceError;
    }
  }
}

const rematchResult = apply && rematch
  ? await autoMatchQueuedBattles({ dryRun: false, limit: 20, scanLimit: 300 })
  : null;

console.log(JSON.stringify({
  applied: apply,
  scannedRows: rows.length,
  liveRows: liveRows.length,
  mismatches: mismatches.length,
  archivedLiveBattleIds: mismatches.map((entry) => entry.row.id),
  requeuedSourceBattleIds: [...new Set(mismatches.flatMap((entry) => entry.sourceRows.map((row) => row.id)))],
  issues: mismatches.map((entry) => ({
    id: entry.row.id,
    title: entry.row.title,
    left: { activity: entry.left.profile?.label || "", category: entry.left.profile?.category || entry.left.category || "" },
    right: { activity: entry.right.profile?.label || "", category: entry.right.profile?.category || entry.right.category || "" },
  })),
  rematchResult,
}, null, 2));
