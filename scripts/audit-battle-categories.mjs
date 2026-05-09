import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { inferBattleCategoryFromText, knownBattleCategories } from "../src/battleCategory.js";

const apply = process.argv.includes("--apply");
const pageSize = 1000;
const defaultCategory = "Variety Acts";
const openCategories = new Set(["", "open", "unknown", "uncategorized", "general"]);
const categoryAliases = {
  dance: "Dancing",
  "salsa dancing": "Dancing",
  "hip-hop dancing": "Dancing",
  "hip hop dancing": "Dancing",
  ballet: "Dancing",
  "tap dancing": "Dancing",
  dancing: "Dancing",
  food: "Cooking",
  cakes: "Cooking",
  cake: "Cooking",
  pizza: "Cooking",
  pasta: "Cooking",
  barbecue: "Cooking",
  cooking: "Cooking",
  coffee: "Drinks",
  drink: "Drinks",
  drinks: "Drinks",
  fitness: "Fitness / Strength / Stunts",
  skateboarding: "Fitness / Strength / Stunts",
  skating: "Fitness / Strength / Stunts",
  surfing: "Fitness / Strength / Stunts",
  yoga: "Fitness / Strength / Stunts",
  aerial: "Acrobats / Circus / Aerial",
  gymnastics: "Acrobats / Circus / Aerial",
  basketball: "Fitness / Strength / Stunts",
  soccer: "Fitness / Strength / Stunts",
  boxing: "Fitness / Strength / Stunts",
  running: "Fitness / Strength / Stunts",
  rap: "Singing / Vocals",
  singing: "Singing / Vocals",
  vocals: "Singing / Vocals",
  guitar: "Music (Instruments & Bands)",
  piano: "Music (Instruments & Bands)",
  violin: "Music (Instruments & Bands)",
  sax: "Music (Instruments & Bands)",
  saxophone: "Music (Instruments & Bands)",
  drums: "Music (Instruments & Bands)",
  instrumental: "Music (Instruments & Bands)",
  jokes: "Comedy / Stand-Up",
  comedy: "Comedy / Stand-Up",
  style: "Fashion / Style",
  fashion: "Fashion / Style",
};

const activityProfiles = [
  { category: "Dancing", specificity: "specific", terms: ["salsa", "bachata", "merengue", "latin dance", "hip hop", "hip-hop", "hiphop", "street dance", "breakdance", "ballet", "pointe", "tap dance"] },
  { category: "Dancing", specificity: "generic", terms: ["dance", "dancing", "choreography", "choreo", "groove", "shuffle", "freestyle", "routine"] },
  { category: "Cooking", specificity: "specific", terms: ["cake", "cupcake", "frosting", "icing", "buttercream", "pizza", "pasta", "spaghetti", "ravioli", "noodles", "bbq", "barbecue", "brisket", "ribs"] },
  { category: "Cooking", specificity: "generic", terms: ["food", "cook", "cooking", "chef", "recipe", "kitchen", "bake", "baking", "grill", "dish"] },
  { category: "Drinks", specificity: "specific", terms: ["coffee", "espresso", "latte", "barista", "cold brew", "drink", "drinks", "cocktail", "mocktail", "smoothie", "juice", "tea", "matcha"] },
  { category: "Acrobats / Circus / Aerial", specificity: "specific", terms: ["aerial", "silks", "lyra", "trapeze", "gymnastics", "handstand", "backflip", "cartwheel"] },
  { category: "Fitness / Strength / Stunts", specificity: "specific", terms: ["skate", "skating", "skateboard", "skateboarding", "kickflip", "ollie", "surf", "surfing", "surfboard", "wave", "waves", "yoga", "vinyasa", "basketball", "hoops", "soccer", "football", "boxing", "running", "sprint"] },
  { category: "Fitness / Strength / Stunts", specificity: "generic", terms: ["fitness", "workout", "gym", "training", "lift", "lifting", "exercise", "stunt"] },
  { category: "Fashion / Style", specificity: "generic", terms: ["style", "fashion", "fit check", "fitcheck", "outfit", "makeup", "beauty", "sneaker", "glam"] },
  { category: "Comedy / Stand-Up", specificity: "specific", terms: ["joke", "jokes", "one liner", "one-liner", "punchline", "standup"] },
  { category: "Acting / Skits", specificity: "specific", terms: ["skit", "sketch", "acting", "monologue", "scene", "improv"] },
  { category: "Comedy / Stand-Up", specificity: "generic", terms: ["comedy", "funny", "laugh", "reaction"] },
  { category: "Singing / Vocals", specificity: "specific", terms: ["rap", "rapper", "rapping", "cover song", "song cover", "sing", "singing", "vocal", "vocals", "karaoke", "song"] },
  { category: "Music (Instruments & Bands)", specificity: "specific", terms: ["guitar", "piano", "keyboard", "violin", "violins", "violinist", "sax", "saxophone", "saxophonist", "drums", "drumming", "music", "instrument", "instrumental", "band"] },
  { category: "Variety Acts", specificity: "generic", terms: ["performance", "talent", "variety", "unique", "unusual"] },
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
    const first = value.charCodeAt(0);
    const last = value.charCodeAt(value.length - 1);

    if (value.length >= 2 && ((first === 34 && last === 34) || (first === 39 && last === 39))) {
      value = value.slice(1, -1);
    }

    env[key] = value;
  }

  return env;
}

function normalizeTokenText(value = "") {
  return String(value || "")
    .toLowerCase()
    .replace(/^[@#]/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeCategory(value = "") {
  const normalized = String(value || "").trim();

  if (!normalized || openCategories.has(normalized.toLowerCase())) {
    return "";
  }

  return (
    knownBattleCategories.find((category) => category.toLowerCase() === normalized.toLowerCase()) ||
    categoryAliases[normalized.toLowerCase()] ||
    normalized
  );
}

function flattenValues(values = []) {
  return values.flatMap((value) => {
    if (Array.isArray(value)) {
      return flattenValues(value);
    }

    if (value && typeof value === "object") {
      return flattenValues([
        value.title,
        value.name,
        value.label,
        value.category,
        value.activityHint,
        value.categoryHint,
        value.styleLane,
        value.transcriptExcerpt,
        value.labels,
        value.signals,
      ]);
    }

    return [value];
  });
}

function getMetadata(row = {}) {
  return row?.battle_metadata && typeof row.battle_metadata === "object" ? row.battle_metadata : {};
}

function getContender(metadata = {}, side = "A") {
  const contender = side === "B" ? metadata.contenderB : metadata.contenderA;
  return contender && typeof contender === "object" ? contender : {};
}

function getVideoFileName(video = "") {
  const rawVideo = String(video || "").trim();
  if (!rawVideo) {
    return "";
  }

  try {
    const url = new URL(rawVideo);
    return decodeURIComponent(url.pathname.split("/").pop() || "");
  } catch {
    return rawVideo.split(/[/?#]/g).filter(Boolean).pop() || "";
  }
}

function hasAnyBattleVideo(metadata = {}) {
  const contenderA = getContender(metadata, "A");
  const contenderB = getContender(metadata, "B");
  return Boolean(String(contenderA.video || "").trim() || String(contenderB.video || "").trim());
}

function firstCategory(values = []) {
  for (const value of values) {
    const category = normalizeCategory(value);

    if (category) {
      return category;
    }
  }

  return "";
}

function inferActivityCategory(values = []) {
  const haystack = normalizeTokenText(flattenValues(values).filter(Boolean).join(" "));

  if (!haystack) {
    return "";
  }

  const ranked = activityProfiles
    .map((profile) => {
      const score = profile.terms.reduce((total, term) => {
        const normalizedTerm = normalizeTokenText(term);
        if (!normalizedTerm) {
          return total;
        }

        if (haystack === normalizedTerm) {
          return total + 12;
        }

        return haystack.includes(normalizedTerm)
          ? total + normalizedTerm.split(/\s+/g).length * 4 + (profile.specificity === "specific" ? 3 : 0)
          : total;
      }, 0);

      return { ...profile, score };
    })
    .sort((left, right) => right.score - left.score);

  return ranked[0]?.score > 0 ? ranked[0].category : "";
}

function resolveProperCategory(row = {}) {
  const metadata = getMetadata(row);
  const contenderA = getContender(metadata, "A");
  const contenderB = getContender(metadata, "B");
  const currentCategory = firstCategory([metadata.matchedCategory]);
  const scanCategory = firstCategory([
    metadata.videoScan?.categoryHint,
    contenderA.contentScan?.categoryHint,
    contenderB.contentScan?.categoryHint,
  ]);
  const activityCategory = inferActivityCategory([
    metadata.videoScan,
    contenderA.contentScan,
    contenderB.contentScan,
    metadata.hashtags,
    row.title,
    contenderA.clipTitle,
    contenderA.note,
    contenderB.clipTitle,
    contenderB.note,
    getVideoFileName(contenderA.video),
    getVideoFileName(contenderB.video),
  ]);
  const directTitleCategory = inferBattleCategoryFromText({
    title: row.title,
    hashtags: [],
  });
  const titleCategory = inferBattleCategoryFromText({
    title: row.title,
    hashtags: Array.isArray(metadata.hashtags) ? metadata.hashtags : [],
  });
  const contextCategory = inferBattleCategoryFromText({
    title: row.title,
    hashtags: [
      ...(Array.isArray(metadata.hashtags) ? metadata.hashtags : []),
      contenderA.clipTitle,
      contenderA.note,
      contenderB.clipTitle,
      contenderB.note,
      getVideoFileName(contenderA.video),
      getVideoFileName(contenderB.video),
    ].filter(Boolean),
  });
  const strongActivityCategory = activityCategory !== defaultCategory ? activityCategory : "";
  const strongDirectTitleCategory = directTitleCategory !== defaultCategory ? directTitleCategory : "";
  const strongTitleCategory = titleCategory !== defaultCategory ? titleCategory : "";
  const strongContextCategory = contextCategory !== defaultCategory ? contextCategory : "";
  const currentHasStrongSupport =
    currentCategory &&
    currentCategory !== defaultCategory &&
    (currentCategory === strongDirectTitleCategory ||
      currentCategory === strongActivityCategory);
  const properCategory = currentHasStrongSupport
    ? currentCategory
    : strongDirectTitleCategory ||
      strongTitleCategory ||
      strongActivityCategory ||
      strongContextCategory ||
      (scanCategory && (!currentCategory || currentCategory === defaultCategory || scanCategory === currentCategory) ? scanCategory : "") ||
      currentCategory ||
      defaultCategory;

  return {
    currentCategory: currentCategory || "",
    properCategory,
    evidence: {
      activityCategory,
      scanCategory,
      directTitleCategory,
      titleCategory,
      contextCategory,
    },
  };
}

async function loadBattleRows(supabase) {
  const rows = [];

  for (let from = 0; ; from += pageSize) {
    const to = from + pageSize - 1;
    const { data, error } = await supabase
      .from("battles")
      .select("id,title,status,visibility,clip_length_seconds,battle_metadata,created_at")
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) {
      throw error;
    }

    const pageRows = Array.isArray(data) ? data : [];
    rows.push(...pageRows);

    if (pageRows.length < pageSize) {
      return rows;
    }
  }
}

async function updateBattleCategory(supabase, row, properCategory) {
  const metadata = getMetadata(row);
  const nextMetadata = {
    ...metadata,
    matchedCategory: properCategory,
    categoryAudit: {
      checkedAt: new Date().toISOString(),
      reason: "battle_category_repair",
      previousMatchedCategory: String(metadata.matchedCategory || "").trim(),
    },
  };

  const { error } = await supabase
    .from("battles")
    .update({
      battle_metadata: nextMetadata,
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
const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});
const rows = await loadBattleRows(supabase);
const videoRows = rows.filter((row) => hasAnyBattleVideo(getMetadata(row)));
const auditedRows = videoRows.map((row) => {
  const result = resolveProperCategory(row);

  return {
    row,
    ...result,
    needsUpdate: result.currentCategory !== result.properCategory,
  };
});
const updates = auditedRows.filter((entry) => entry.needsUpdate);

if (apply) {
  for (const entry of updates) {
    await updateBattleCategory(supabase, entry.row, entry.properCategory);
  }
}

const byCategory = auditedRows.reduce((counts, entry) => {
  counts[entry.properCategory] = (counts[entry.properCategory] || 0) + 1;
  return counts;
}, {});

console.log(JSON.stringify({
  applied: apply,
  scannedRows: rows.length,
  videoBattles: videoRows.length,
  mismatches: updates.length,
  byCategory,
  updates: updates.map((entry) => ({
    id: entry.row.id,
    title: entry.row.title || "",
    status: entry.row.status || "",
    from: entry.currentCategory || "(empty)",
    to: entry.properCategory,
    evidence: entry.evidence,
  })),
}, null, 2));
