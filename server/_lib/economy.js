import {
  getSupabaseAdminClient,
  getSupabasePublicReadClient,
  ensurePublicUserRowAdmin,
  isMissingSupabaseResource,
  isSupabaseRequestTimeoutError,
  loadUserAppStateAdmin,
  persistCoinWalletAdmin,
  sanitizeCoinWalletState,
  upsertUserAppStateAdmin,
} from "./supabase-admin.js";
import { getStripeClient } from "./stripe.js";
import { extractBattleVideoOwnerIdFromUrl } from "../../src/battlePersistence.js";
import { PUBLIC_BATTLE_FALLBACK_ROWS } from "../../src/publicBattleFallbackRows.js";
import { createHash } from "node:crypto";

export const INTERNAL_COIN_TO_USD = 0.0025;
export const CASH_OUT_MINIMUM_USD = 10;
export const EARNINGS_HOLD_DAYS = 7;
const QUEUED_BATTLE_AUTO_MATCH_SCAN_LIMIT = 250;
const QUEUED_BATTLE_AUTO_MATCH_LIMIT = 12;
const PUBLIC_BATTLE_FEED_DEFAULT_LIMIT = 24;
const PUBLIC_BATTLE_FEED_MAX_LIMIT = 50;
const PUBLIC_BATTLE_FEED_SUPABASE_TIMEOUT_MS = 2500;
const PUBLIC_PROFILE_LOOKUP_MAX_LIMIT = 100;
const PUBLIC_BATTLE_FEED_STATUSES = ["active", "live", "matched", "ended"];
const BLOCKED_PUBLIC_BATTLE_TEXT_TOKENS = [
  ["public", "_launch", "_fallback"].join(""),
  ["public", "-launch", "-fallback"].join(""),
].map((value) => value.toLowerCase());
const BLOCKED_PUBLIC_BATTLE_USER_IDS = new Set([]);
const BATTLE_VIDEO_CDN_BASE_URL = String(
  process.env.TALY_VIDEO_CDN_BASE_URL ||
    process.env.NEXT_PUBLIC_TALY_VIDEO_CDN_BASE_URL ||
    process.env.VITE_TALY_VIDEO_CDN_BASE_URL ||
    process.env.VIDEO_CDN_BASE_URL ||
    process.env.NEXT_PUBLIC_VIDEO_CDN_BASE_URL ||
    process.env.VITE_VIDEO_CDN_BASE_URL ||
    "",
).trim();
const TALY_PROFILE_AVATAR_SRC = "/brand/taly-icon-192.png";
const TALY_LEGACY_PROFILE_AVATAR_PATHS = new Set([
  TALY_PROFILE_AVATAR_SRC,
  "/profile-avatars/taly-profile.jpeg",
  "/profile-avatars/taly-profile-video.jpeg",
]);
const TALY_DEMO_PROFILE_AVATAR_PATHS = new Set([
  "/profile-avatars/cora-profile.jpeg",
  "/profile-avatars/cora-profile-v2.jpeg",
  "/profile-avatars/sagem-profile.jpeg",
  "/profile-avatars/sagem-profile-v2.jpeg",
]);
const PUBLIC_BATTLE_FEED_SELECT_COLUMNS = [
  "id",
  "creator_id",
  "creator_a_id",
  "creator_b_id",
  "title",
  "votes",
  "views",
  "likes",
  "shares",
  "comments",
  "gifts",
  "coins_a",
  "coins_b",
  "winner_id",
  "status",
  "visibility",
  "clip_length_seconds",
  "battle_metadata",
  "watch_time",
  "skip_rate",
  "final_score",
  "distribution_phase",
  "created_at",
].join(",");
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createUuid() {
  return typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `taly-economy-${Date.now()}`;
}

function getBattleVideoCdnBaseUrl() {
  return BATTLE_VIDEO_CDN_BASE_URL.replace(/\/+$/, "");
}

function encodeBattleVideoStoragePath(storagePath = "") {
  return String(storagePath || "")
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function getBattleVideoStoragePathFromUrl(value = "") {
  const rawUrl = String(value || "").trim();

  if (!rawUrl || rawUrl.startsWith("/") || rawUrl.startsWith("blob:") || rawUrl.startsWith("data:")) {
    return "";
  }

  try {
    const url = new URL(rawUrl);
    const marker = "/storage/v1/object/public/battle-videos/";
    const markerIndex = url.pathname.indexOf(marker);

    if (markerIndex < 0) {
      return "";
    }

    return decodeURIComponent(url.pathname.slice(markerIndex + marker.length)).replace(/^\/+/, "");
  } catch {
    return "";
  }
}

function resolveBattleVideoDeliveryUrl(value = "") {
  const rawUrl = String(value || "").trim();
  const cdnBaseUrl = getBattleVideoCdnBaseUrl();
  const storagePath = getBattleVideoStoragePathFromUrl(rawUrl);

  if (!cdnBaseUrl || !storagePath) {
    return rawUrl;
  }

  return `${cdnBaseUrl}/${encodeBattleVideoStoragePath(storagePath)}`;
}

function getDeterministicUuid(seed = "") {
  const normalizedSeed = String(seed || "taly").trim() || "taly";
  const hash = createHash("sha256").update(normalizedSeed).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function roundUsd(value) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) {
    return 0;
  }

  return Number(numeric.toFixed(4));
}

function sanitizeInt(value) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) {
    return 0;
  }

  return Math.max(0, Math.trunc(numeric));
}

function normalizePublicBattleFeedLimit(limit) {
  const numericLimit = Number(limit || PUBLIC_BATTLE_FEED_DEFAULT_LIMIT);
  if (!Number.isFinite(numericLimit)) {
    return PUBLIC_BATTLE_FEED_DEFAULT_LIMIT;
  }

  return Math.max(1, Math.min(PUBLIC_BATTLE_FEED_MAX_LIMIT, Math.trunc(numericLimit)));
}

function getPublicFeedSupabaseRestConfig() {
  const supabaseUrl = String(
    process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      "",
  ).trim();
  const supabaseAnonKey = String(
    process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      "",
  ).trim();

  if (!supabaseUrl || !supabaseAnonKey || typeof fetch !== "function" || typeof AbortController !== "function") {
    return null;
  }

  return {
    restBaseUrl: `${supabaseUrl.replace(/\/+$/, "")}/rest/v1`,
    anonKey: supabaseAnonKey,
  };
}

async function fetchPublicFeedRestJson(url, { anonKey, timeoutMs = PUBLIC_BATTLE_FEED_SUPABASE_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error(`Public feed REST request timed out after ${timeoutMs}ms.`));
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Public feed REST request failed with ${response.status}.`);
    }

    return await response.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

function getBattleRowMetadata(row = {}) {
  return row?.battle_metadata && typeof row.battle_metadata === "object" ? row.battle_metadata : {};
}

function collectPublicBattleFixtureText(row = {}) {
  return JSON.stringify({
    id: row?.id,
    creator_id: row?.creator_id,
    creator_a_id: row?.creator_a_id,
    creator_b_id: row?.creator_b_id,
    title: row?.title,
    public_profiles: row?.public_profiles,
    battle_metadata: getBattleRowMetadata(row),
  }).toLowerCase();
}

export function isBlockedPublicBattleFixtureRow(row = {}) {
  const metadata = getBattleRowMetadata(row);
  const contenderA = metadata?.contenderA && typeof metadata.contenderA === "object" ? metadata.contenderA : {};
  const contenderB = metadata?.contenderB && typeof metadata.contenderB === "object" ? metadata.contenderB : {};
  const rowUserIds = [
    row?.creator_id,
    row?.creator_a_id,
    row?.creator_b_id,
    metadata?.ownerUserId,
    contenderA?.creatorUserId,
    contenderB?.creatorUserId,
    extractBattleVideoOwnerIdFromUrl(contenderA?.video),
    extractBattleVideoOwnerIdFromUrl(contenderB?.video),
  ]
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean);

  if (rowUserIds.some((id) => BLOCKED_PUBLIC_BATTLE_USER_IDS.has(id))) {
    return true;
  }

  const rowText = collectPublicBattleFixtureText(row);
  return BLOCKED_PUBLIC_BATTLE_TEXT_TOKENS.some((token) => rowText.includes(token));
}

function hasCompletePublicBattleVideos(row = {}) {
  const metadata = getBattleRowMetadata(row);
  const contenderA = metadata?.contenderA && typeof metadata.contenderA === "object" ? metadata.contenderA : {};
  const contenderB = metadata?.contenderB && typeof metadata.contenderB === "object" ? metadata.contenderB : {};

  return Boolean(String(contenderA.video || "").trim() && String(contenderB.video || "").trim());
}

function getPublicBattleContenderActivity(row = {}, contender = {}) {
  const metadata = getBattleRowMetadata(row);
  const contentScan = contender?.contentScan && typeof contender.contentScan === "object" ? contender.contentScan : {};
  const activityProfile = inferQueuedBattleActivity(
    row.title,
    metadata.hashtags,
    contender.clipTitle,
    contender.note,
    contentScan.labels,
    contentScan.signals,
    contentScan.transcriptExcerpt,
    metadata.videoScan?.labels,
    metadata.videoScan?.signals,
    metadata.videoScan?.transcriptExcerpt,
    metadata.videoScan?.activityHint,
    contentScan.activityHint,
    contentScan.categoryHint,
    contentScan.styleLane,
    getQueuedVideoFileName(contender.video),
  );

  return {
    profile: activityProfile,
    category:
      activityProfile?.category ||
      String(contentScan.categoryHint || metadata.videoScan?.categoryHint || metadata.matchedCategory || row.category || "").trim(),
  };
}

function hasCompatiblePublicBattleVideos(row = {}) {
  if (!hasCompletePublicBattleVideos(row)) {
    return false;
  }

  const metadata = getBattleRowMetadata(row);
  const contenderA = metadata?.contenderA && typeof metadata.contenderA === "object" ? metadata.contenderA : {};
  const contenderB = metadata?.contenderB && typeof metadata.contenderB === "object" ? metadata.contenderB : {};
  const left = getPublicBattleContenderActivity(row, contenderA);
  const right = getPublicBattleContenderActivity(row, contenderB);
  const leftCategory = normalizeQueuedMatchToken(left.category);
  const rightCategory = normalizeQueuedMatchToken(right.category);

  if (left.profile && right.profile) {
    return areQueuedActivitiesCompatible(left.profile, right.profile);
  }

  if (leftCategory && rightCategory) {
    return leftCategory === rightCategory || isOpenQueuedCategory(leftCategory) || isOpenQueuedCategory(rightCategory);
  }

  return true;
}

function stripPublicFeedInlineImageData(value, key = "") {
  if (typeof value === "string") {
    const trimmed = value.trim();
    const isInlineImage = trimmed.toLowerCase().startsWith("data:image/");

    return isInlineImage ? "" : value;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => stripPublicFeedInlineImageData(entry, key));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entryValue]) => [
        entryKey,
        stripPublicFeedInlineImageData(entryValue, entryKey),
      ]),
    );
  }

  return value;
}

function normalizePublicProfileHandle(value = "") {
  return String(value || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
}

function normalizePublicProfileLookupList(values = [], { handles = false } = {}) {
  const source = Array.isArray(values) ? values : String(values || "").split(",");

  return [
    ...new Set(
      source
        .flatMap((value) => String(value || "").split(","))
        .map((value) => (handles ? normalizePublicProfileHandle(value) : String(value || "").trim()))
        .filter(Boolean),
    ),
  ].slice(0, PUBLIC_PROFILE_LOOKUP_MAX_LIMIT);
}

function getAvatarPathname(value = "") {
  const rawValue = String(value || "").trim();

  if (!rawValue) {
    return "";
  }

  if (rawValue.startsWith("/")) {
    return rawValue.split("?")[0].split("#")[0];
  }

  try {
    return new URL(rawValue, "https://www.talyvote.com").pathname;
  } catch {
    return rawValue.split("?")[0].split("#")[0];
  }
}

function isSharedTalyProfileAvatar(value = "") {
  const pathname = getAvatarPathname(value);
  return TALY_LEGACY_PROFILE_AVATAR_PATHS.has(pathname);
}

function isDemoProfileAvatar(value = "") {
  return TALY_DEMO_PROFILE_AVATAR_PATHS.has(getAvatarPathname(value));
}

function normalizePublicProfileAvatarUrl(value = "") {
  const avatarUrl = String(stripPublicFeedInlineImageData(value, "avatar_url") || "").trim();

  if (!avatarUrl) {
    return "";
  }

  if (isDemoProfileAvatar(avatarUrl)) {
    return "";
  }

  return isSharedTalyProfileAvatar(avatarUrl) ? TALY_PROFILE_AVATAR_SRC : avatarUrl;
}

function isTalyIconFallbackAvatar(value = "") {
  return getAvatarPathname(value) === TALY_PROFILE_AVATAR_SRC;
}

function buildPublicBattleFeedProfile(row = {}) {
  const id = String(row?.id || "").trim();

  if (!id) {
    return null;
  }

  const avatarUrl = String(row?.avatar_url || row?.avatarUrl || row?.avatar || "").trim();
  const username = normalizePublicProfileHandle(row?.username || row?.handle || "");
  const normalizedAvatarUrl = normalizePublicProfileAvatarUrl(avatarUrl);

  return {
    id,
    username,
    display_name: String(row?.display_name || row?.displayName || row?.username || "TALY Creator").trim(),
    avatar_url: normalizedAvatarUrl || TALY_PROFILE_AVATAR_SRC,
  };
}

function getPublicBattleFeedProfileIds(rows = []) {
  return [
    ...new Set(
      rows
        .flatMap((row) => {
          const metadata = getBattleRowMetadata(row);
          const contenderA = metadata?.contenderA && typeof metadata.contenderA === "object" ? metadata.contenderA : {};
          const contenderB = metadata?.contenderB && typeof metadata.contenderB === "object" ? metadata.contenderB : {};

          return [
            row?.creator_id,
            row?.creator_a_id,
            row?.creator_b_id,
            metadata?.ownerUserId,
            contenderA?.creatorUserId,
            contenderB?.creatorUserId,
            extractBattleVideoOwnerIdFromUrl(contenderA?.video),
            extractBattleVideoOwnerIdFromUrl(contenderB?.video),
          ];
        })
        .map((value) => String(value || "").trim())
        .filter(Boolean),
    ),
  ];
}

async function loadPublicBattleFeedProfiles(supabase, rows = [], { timeoutMs } = {}) {
  const profileIds = getPublicBattleFeedProfileIds(rows);

  if (!supabase || profileIds.length === 0) {
    return [];
  }

  let profileClient = supabase;

  try {
    profileClient = getSupabaseAdminClient(timeoutMs ? { timeoutMs } : undefined);
  } catch {
    profileClient = supabase;
  }

  try {
    const { data, error } = await profileClient
      .from("public_profiles")
      .select("id, username, display_name, avatar_url")
      .in("id", profileIds);

    if (error || !Array.isArray(data)) {
      return [];
    }

    return data.map((row) => buildPublicBattleFeedProfile(row)).filter(Boolean);
  } catch {
    return [];
  }
}

async function loadPublicBattleFeedProfilesRest(rows = []) {
  const profileIds = getPublicBattleFeedProfileIds(rows);
  const restConfig = getPublicFeedSupabaseRestConfig();

  if (!restConfig || profileIds.length === 0) {
    return null;
  }

  const url = new URL(`${restConfig.restBaseUrl}/users`);
  url.searchParams.set("select", "id,username,display_name,avatar_url");
  url.searchParams.set("id", `in.(${profileIds.join(",")})`);

  try {
    const data = await fetchPublicFeedRestJson(url, restConfig);
    return Array.isArray(data) ? data.map((row) => buildPublicBattleFeedProfile(row)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function loadPublicProfilesFromTable(profileClient, tableName, { ids = [], handles = [] } = {}) {
  if (!profileClient || (!ids.length && !handles.length)) {
    return [];
  }

  const rowsById = new Map();
  const mergeRows = (rows = []) => {
    if (!Array.isArray(rows)) {
      return;
    }

    rows.forEach((row) => {
      const profile = buildPublicBattleFeedProfile(row);
      if (profile?.id) {
        rowsById.set(profile.id, profile);
      }
    });
  };

  try {
    if (ids.length > 0) {
      const { data, error } = await profileClient
        .from(tableName)
        .select("id, username, display_name, avatar_url")
        .in("id", ids);

      if (!error) {
        mergeRows(data);
      }
    }

    if (handles.length > 0) {
      const { data, error } = await profileClient
        .from(tableName)
        .select("id, username, display_name, avatar_url")
        .in("username", handles);

      if (!error) {
        mergeRows(data);
      }
    }
  } catch {
    return [];
  }

  return [...rowsById.values()];
}

export async function loadPublicProfilesPage({ ids = [], handles = [] } = {}) {
  const profileIds = normalizePublicProfileLookupList(ids);
  const profileHandles = normalizePublicProfileLookupList(handles, { handles: true });

  if (profileIds.length === 0 && profileHandles.length === 0) {
    return {
      profiles: [],
    };
  }

  let profileClient = null;

  try {
    profileClient = getSupabaseAdminClient({ timeoutMs: PUBLIC_BATTLE_FEED_SUPABASE_TIMEOUT_MS });
  } catch {
    try {
      profileClient = getSupabasePublicReadClient({ timeoutMs: PUBLIC_BATTLE_FEED_SUPABASE_TIMEOUT_MS });
    } catch {
      profileClient = null;
    }
  }

  const userProfiles = await loadPublicProfilesFromTable(profileClient, "users", {
    ids: profileIds,
    handles: profileHandles,
  });

  if (userProfiles.length > 0) {
    return {
      profiles: userProfiles,
    };
  }

  const publicProfiles = await loadPublicProfilesFromTable(profileClient, "public_profiles", {
    ids: profileIds,
    handles: profileHandles,
  });

  return {
    profiles: publicProfiles,
  };
}

export function attachPublicProfilesToPublicBattleFeedRows(rows = [], profiles = []) {
  const profileById = new Map(
    profiles
      .map((profile) => buildPublicBattleFeedProfile(profile))
      .filter(Boolean)
      .map((profile) => [profile.id, profile]),
  );

  return rows.map((row) => {
    const existingProfiles = Array.isArray(row?.public_profiles)
      ? row.public_profiles.map((profile) => buildPublicBattleFeedProfile(profile)).filter(Boolean)
      : [];
    const existingProfileById = new Map(existingProfiles.map((profile) => [profile.id, profile]));
    const rowProfileIds = getPublicBattleFeedProfileIds([row]);
    const publicProfiles = rowProfileIds
      .map((id) => {
        const existingProfile = existingProfileById.get(id);
        const loadedProfile = profileById.get(id);

        if (!existingProfile && !loadedProfile) {
          return null;
        }

        return {
          id,
          username: loadedProfile?.username || existingProfile?.username || "",
          display_name: loadedProfile?.display_name || existingProfile?.display_name || "TALY Creator",
          avatar_url:
            (loadedProfile?.avatar_url && !isTalyIconFallbackAvatar(loadedProfile.avatar_url) ? loadedProfile.avatar_url : "") ||
            (existingProfile?.avatar_url && !isTalyIconFallbackAvatar(existingProfile.avatar_url) ? existingProfile.avatar_url : "") ||
            TALY_PROFILE_AVATAR_SRC,
        };
      })
      .filter(Boolean);

    if (publicProfiles.length === 0) {
      return row;
    }

    return {
      ...row,
      public_profiles: publicProfiles,
    };
  });
}

function sanitizePublicBattleFeedRow(row = {}) {
  const metadata = stripPublicFeedInlineImageData(getBattleRowMetadata(row));
  const contenderA = metadata?.contenderA && typeof metadata.contenderA === "object" ? metadata.contenderA : null;
  const contenderB = metadata?.contenderB && typeof metadata.contenderB === "object" ? metadata.contenderB : null;

  return {
    ...row,
    battle_metadata: {
      ...metadata,
      ...(contenderA
        ? {
            contenderA: {
              ...contenderA,
              video: resolveBattleVideoDeliveryUrl(contenderA.video),
            },
          }
        : {}),
      ...(contenderB
        ? {
            contenderB: {
              ...contenderB,
              video: resolveBattleVideoDeliveryUrl(contenderB.video),
            },
          }
        : {}),
    },
  };
}

export function decodePublicBattleFeedCursor(cursor = "") {
  const normalizedCursor = String(cursor || "").trim();
  if (!normalizedCursor) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(normalizedCursor, "base64url").toString("utf8"));
    const score = Number(parsed?.score ?? 0);
    const createdAt = String(parsed?.createdAt || "").trim();
    const id = String(parsed?.id || "").trim();

    if (!Number.isFinite(score) || !createdAt || Number.isNaN(Date.parse(createdAt)) || !UUID_PATTERN.test(id)) {
      return null;
    }

    return {
      score,
      createdAt,
      id,
    };
  } catch {
    return null;
  }
}

export function encodePublicBattleFeedCursor(row = null) {
  if (!row?.id || !row?.created_at) {
    return "";
  }

  const score = Number(row.final_score || 0);
  const payload = {
    score: Number.isFinite(score) ? score : 0,
    createdAt: String(row.created_at || ""),
    id: String(row.id || ""),
  };

  return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

function buildPublicBattleFeedCursorFilter(cursor) {
  if (!cursor?.createdAt || !cursor?.id || !Number.isFinite(Number(cursor.score))) {
    return "";
  }

  return [
    `final_score.lt.${cursor.score}`,
    `and(final_score.eq.${cursor.score},created_at.lt.${cursor.createdAt})`,
    `and(final_score.eq.${cursor.score},created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
  ].join(",");
}

function coinsToUsd(coins) {
  return roundUsd(sanitizeInt(coins) * INTERNAL_COIN_TO_USD);
}

function coinsAmount(value) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) {
    return 0;
  }

  return Math.max(0, Number(numeric.toFixed(4)));
}

function usdToCoins(usd) {
  const numeric = Number(usd || 0);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return 0;
  }

  return Math.max(0, Math.round(numeric / INTERNAL_COIN_TO_USD));
}

function getReferralBase(value = "") {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 18) || "talyfan";
}

function buildReferralCode(userId = "", seed = "") {
  const base = getReferralBase(seed || userId);
  const hashSeed = `${base}:${userId || seed || "taly"}`;
  let hash = 0;

  for (let index = 0; index < hashSeed.length; index += 1) {
    hash = (hash << 5) - hash + hashSeed.charCodeAt(index);
    hash |= 0;
  }

  const suffix = Math.abs(hash).toString(36).slice(0, 4).padEnd(4, "0");
  return `${base}-${suffix}`;
}

function getTodayDateLabel() {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayDateLabel() {
  return new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function syncCoinWalletBalance(userId, userRow = null, { spentCoins = 0 } = {}) {
  const resolvedUser = userRow || (await ensureEconomyUserRow(userId));
  const appStateRow = await loadUserAppStateAdmin(userId);
  const currentWallet = sanitizeCoinWalletState(appStateRow?.coin_wallet);
  const nextSpent = currentWallet.spent + sanitizeInt(spentCoins);
  const purchasedBalance = Math.max(0, currentWallet.purchased - nextSpent);
  const userBalance = sanitizeInt(resolvedUser?.coins_balance);

  const nextWallet = {
    ...currentWallet,
    balance: Math.min(userBalance, purchasedBalance),
    spent: nextSpent,
  };

  await persistCoinWalletAdmin(userId, nextWallet);
  return nextWallet;
}

export function buildCreatorEarningsStateFromUser(user = {}, giftCount = 0) {
  const earningsBalance = roundUsd(user.earnings_balance || 0);
  const earningsLocked = roundUsd(user.earnings_locked || 0);
  const totalCoinsReceived = sanitizeInt(user.total_coins_received || 0);

  return {
    profileCoins: totalCoinsReceived,
    pendingCoins: usdToCoins(earningsLocked),
    coinsReceived: totalCoinsReceived,
    diamondsEarned: totalCoinsReceived,
    pendingDiamonds: usdToCoins(earningsLocked),
    estimatedUsd: roundUsd(earningsBalance + earningsLocked),
    giftsReceived: sanitizeInt(giftCount),
    lastSupport: "",
  };
}

export async function ensureEconomyUserRow(userId, overrides = {}) {
  const supabase = getSupabaseAdminClient();
  const baseUser = await ensurePublicUserRowAdmin(userId);
  const baseCoinsBalance = sanitizeInt(baseUser?.coins_balance);
  const nextCoinsBalance = sanitizeInt(
    overrides.coins_balance !== undefined ? overrides.coins_balance : baseUser?.coins_balance,
  );

  if (
    nextCoinsBalance > baseCoinsBalance &&
    String(overrides.coin_balance_increase_reason || "").trim() !== "purchase"
  ) {
    throw new Error("TALY coins can only increase after a verified coin purchase.");
  }

  const nextPayload = {
    id: userId,
    email: typeof overrides.email === "string" ? overrides.email.trim().toLowerCase() || null : baseUser?.email || null,
    coins_balance: nextCoinsBalance,
    earnings_balance: roundUsd(
      overrides.earnings_balance !== undefined ? overrides.earnings_balance : baseUser?.earnings_balance,
    ),
    earnings_locked: roundUsd(
      overrides.earnings_locked !== undefined ? overrides.earnings_locked : baseUser?.earnings_locked,
    ),
    stripe_account_id:
      typeof overrides.stripe_account_id === "string"
        ? overrides.stripe_account_id.trim() || null
        : baseUser?.stripe_account_id || null,
    total_coins_received: sanitizeInt(
      overrides.total_coins_received !== undefined ? overrides.total_coins_received : baseUser?.total_coins_received,
    ),
    created_at: baseUser?.created_at || new Date().toISOString(),
  };

  const hasChanges =
    (baseUser?.email || null) !== nextPayload.email ||
    sanitizeInt(baseUser?.coins_balance) !== nextPayload.coins_balance ||
    roundUsd(baseUser?.earnings_balance) !== nextPayload.earnings_balance ||
    roundUsd(baseUser?.earnings_locked) !== nextPayload.earnings_locked ||
    (baseUser?.stripe_account_id || null) !== nextPayload.stripe_account_id ||
    sanitizeInt(baseUser?.total_coins_received) !== nextPayload.total_coins_received ||
    String(baseUser?.created_at || "") !== String(nextPayload.created_at || "");

  if (!hasChanges) {
    return baseUser || nextPayload;
  }

  const { data, error } = await supabase
    .from("users")
    .upsert(nextPayload, { onConflict: "id" })
    .select("*")
    .single();

  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return data || { ...baseUser, ...nextPayload };
}

async function loadPublicBattleFeedRowsWithRpc(supabase, { cursor, limit }) {
  const { data, error } = await supabase.rpc("taly_get_public_battle_feed", {
    p_limit: limit,
    p_cursor_score: cursor?.score ?? null,
    p_cursor_created_at: cursor?.createdAt ?? null,
    p_cursor_id: cursor?.id ?? null,
  });

  if (error) {
    return null;
  }

  return Array.isArray(data) ? data : [];
}

async function loadPublicBattleFeedRowsDirect(supabase, { cursor, limit }) {
  let query = supabase
    .from("battles")
    .select(PUBLIC_BATTLE_FEED_SELECT_COLUMNS)
    .eq("visibility", "public")
    .in("status", PUBLIC_BATTLE_FEED_STATUSES)
    .order("final_score", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  const cursorFilter = buildPublicBattleFeedCursorFilter(cursor);

  if (cursorFilter) {
    query = query.or(cursorFilter);
  }

  const { data, error } = await query;

  if (error) {
    if (isMissingSupabaseResource(error)) {
      return [];
    }

    throw error;
  }

  return Array.isArray(data) ? data : [];
}

async function loadPublicBattleFeedRowsDirectRest({ cursor, limit }) {
  const restConfig = getPublicFeedSupabaseRestConfig();

  if (!restConfig) {
    return null;
  }

  const url = new URL(`${restConfig.restBaseUrl}/battles`);
  const cursorFilter = buildPublicBattleFeedCursorFilter(cursor);

  url.searchParams.set("select", PUBLIC_BATTLE_FEED_SELECT_COLUMNS);
  url.searchParams.set("visibility", "eq.public");
  url.searchParams.set("status", `in.(${PUBLIC_BATTLE_FEED_STATUSES.join(",")})`);
  url.searchParams.set("order", "final_score.desc.nullslast,created_at.desc,id.desc");
  url.searchParams.set("limit", String(limit));

  if (cursorFilter) {
    url.searchParams.set("or", `(${cursorFilter})`);
  }

  const data = await fetchPublicFeedRestJson(url, restConfig);
  return Array.isArray(data) ? data : [];
}

function buildPublicBattleFeedFallbackPage(normalizedLimit) {
  const rows = PUBLIC_BATTLE_FALLBACK_ROWS
    .filter((row) => !isBlockedPublicBattleFixtureRow(row))
    .filter(hasCompatiblePublicBattleVideos)
    .slice(0, normalizedLimit);

  return {
    battles: rows.map(sanitizePublicBattleFeedRow),
    nextCursor: "",
    hasMore: false,
    limit: normalizedLimit,
  };
}

export async function loadPublicBattleFeedPage({ cursor = "", limit = PUBLIC_BATTLE_FEED_DEFAULT_LIMIT } = {}) {
  const normalizedLimit = normalizePublicBattleFeedLimit(limit);
  const fetchLimit = Math.min(PUBLIC_BATTLE_FEED_MAX_LIMIT, normalizedLimit * 4 + 1);
  const decodedCursor = decodePublicBattleFeedCursor(cursor);
  const fallbackPage = buildPublicBattleFeedFallbackPage(normalizedLimit);
  let supabase = null;
  let fetchedRows = [];

  try {
    const restRows = await loadPublicBattleFeedRowsDirectRest({
      cursor: decodedCursor,
      limit: fetchLimit,
    });

    if (Array.isArray(restRows)) {
      fetchedRows = restRows;
    } else {
      supabase =
        getSupabasePublicReadClient({ timeoutMs: PUBLIC_BATTLE_FEED_SUPABASE_TIMEOUT_MS }) ||
        getSupabaseAdminClient({ timeoutMs: PUBLIC_BATTLE_FEED_SUPABASE_TIMEOUT_MS });
      fetchedRows = await loadPublicBattleFeedRowsDirect(supabase, {
        cursor: decodedCursor,
        limit: fetchLimit,
      });

      if (fetchedRows.length === 0) {
        const rpcRows = await loadPublicBattleFeedRowsWithRpc(supabase, {
          cursor: decodedCursor,
          limit: fetchLimit,
        });
        fetchedRows = Array.isArray(rpcRows) ? rpcRows : [];
      }
    }
  } catch (error) {
    if (fallbackPage.battles.length > 0 || isSupabaseRequestTimeoutError(error)) {
      return fallbackPage;
    }

    throw error;
  }

  const feedRows = fetchedRows.filter(hasCompatiblePublicBattleVideos);
  const rows = feedRows.slice(0, normalizedLimit);

  if (rows.length === 0 && fallbackPage.battles.length > 0) {
    return fallbackPage;
  }

  const restProfiles = await loadPublicBattleFeedProfilesRest(rows);
  const publicProfiles =
    restProfiles ??
    (supabase
      ? await loadPublicBattleFeedProfiles(supabase, rows, {
          timeoutMs: PUBLIC_BATTLE_FEED_SUPABASE_TIMEOUT_MS,
        })
      : []);
  const profileHydratedRows = attachPublicProfilesToPublicBattleFeedRows(rows, publicProfiles);
  const cursorSourceRow = rows[rows.length - 1] || fetchedRows[fetchedRows.length - 1] || null;
  const hasMore = fetchedRows.length > normalizedLimit || feedRows.length > normalizedLimit;

  return {
    battles: profileHydratedRows.map(sanitizePublicBattleFeedRow),
    nextCursor: hasMore ? encodePublicBattleFeedCursor(cursorSourceRow) : "",
    hasMore,
    limit: normalizedLimit,
  };
}

export async function insertEconomyTransaction({
  userId,
  type,
  coins = 0,
  amountUsd = 0,
  status = "completed",
  createdAt = "",
} = {}) {
  const supabase = getSupabaseAdminClient();
  const normalizedType = String(type || "").trim();
  const normalizedCoins = Number.isFinite(Number(coins)) ? Math.trunc(Number(coins)) : 0;
  const coinCarryingTransactionTypes = new Set(["purchase", "gift"]);

  if (normalizedCoins > 0 && !coinCarryingTransactionTypes.has(normalizedType)) {
    throw new Error(`Transaction type "${normalizedType}" cannot carry TALY coins.`);
  }

  const insertPayload = {
    id: createUuid(),
    user_id: String(userId || "").trim() || null,
    type: normalizedType,
    coins: normalizedCoins,
    amount_usd: roundUsd(amountUsd),
    status: String(status || "").trim() || "completed",
    created_at: createdAt ? new Date(createdAt).toISOString() : new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("transactions")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data || insertPayload;
}

export async function createGiftRow({
  senderId,
  receiverId,
  coins = 0,
  battleId = null,
  createdAt = "",
} = {}) {
  const supabase = getSupabaseAdminClient();
  const insertPayload = {
    id: createUuid(),
    sender_id: String(senderId || "").trim() || null,
    receiver_id: String(receiverId || "").trim() || null,
    coins: sanitizeInt(coins),
    battle_id: String(battleId || "").trim() || null,
    created_at: createdAt ? new Date(createdAt).toISOString() : new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("gifts")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data || insertPayload;
}

function normalizeVoteSide(side = "") {
  const normalizedSide = String(side || "").trim().toUpperCase();
  if (normalizedSide !== "A" && normalizedSide !== "B") {
    throw new Error("Vote side must be A or B.");
  }

  return normalizedSide;
}

function mergeBattleVoteMetadata(battle = {}, votesA = 0, votesB = 0) {
  const metadata = battle?.battle_metadata && typeof battle.battle_metadata === "object" ? battle.battle_metadata : {};

  return {
    ...metadata,
    votesA: sanitizeInt(votesA),
    votesB: sanitizeInt(votesB),
  };
}

export async function castBattleVote({ userId, battleId, side } = {}) {
  const resolvedUserId = String(userId || "").trim();
  const resolvedBattleId = String(battleId || "").trim();
  const resolvedSide = normalizeVoteSide(side);

  if (!resolvedUserId || !resolvedBattleId) {
    throw new Error("A signed-in user and battle id are required to vote.");
  }

  const supabase = getSupabaseAdminClient();
  const { data: rpcBattle, error: rpcError } = await supabase.rpc("taly_cast_battle_vote", {
    p_battle_id: resolvedBattleId,
    p_user_id: resolvedUserId,
    p_side: resolvedSide,
  });

  if (!rpcError && rpcBattle) {
    return {
      battle: Array.isArray(rpcBattle) ? rpcBattle[0] : rpcBattle,
      vote: {
        battle_id: resolvedBattleId,
        user_id: resolvedUserId,
        side: resolvedSide,
      },
    };
  }

  if (rpcError && !isMissingSupabaseResource(rpcError)) {
    throw rpcError;
  }

  const deterministicVoteId = getDeterministicUuid(`vote:${resolvedBattleId}:${resolvedUserId}`);
  let { data: voteRow, error: voteError } = await supabase
    .from("votes")
    .upsert(
      {
        id: deterministicVoteId,
        battle_id: resolvedBattleId,
        user_id: resolvedUserId,
        side: resolvedSide,
        created_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    )
    .select("*")
    .single();

  if (voteError) {
    if (!isMissingSupabaseResource(voteError)) {
      throw voteError;
    }

    const { data: existingLegacyVote, error: existingLegacyVoteError } = await supabase
      .from("votes")
      .select("*")
      .eq("id", deterministicVoteId)
      .maybeSingle();

    if (existingLegacyVoteError && !isMissingSupabaseResource(existingLegacyVoteError)) {
      throw existingLegacyVoteError;
    }

    if (existingLegacyVote?.id) {
      const { data: legacyBattle, error: legacyBattleError } = await supabase
        .from("battles")
        .select("*")
        .eq("id", resolvedBattleId)
        .maybeSingle();

      if (legacyBattleError) {
        throw legacyBattleError;
      }

      return {
        battle: legacyBattle,
        vote: existingLegacyVote,
      };
    }

    const { data: insertedLegacyVote, error: legacyVoteError } = await supabase
      .from("votes")
      .insert({
        id: deterministicVoteId,
        battle_id: resolvedBattleId,
        user_id: resolvedUserId,
        created_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (legacyVoteError) {
      throw legacyVoteError;
    }

    const { data: existingBattle, error: existingBattleError } = await supabase
      .from("battles")
      .select("*")
      .eq("id", resolvedBattleId)
      .maybeSingle();

    if (existingBattleError) {
      throw existingBattleError;
    }

    if (!existingBattle) {
      throw new Error("Battle not found.");
    }

    const metadata =
      existingBattle?.battle_metadata && typeof existingBattle.battle_metadata === "object"
        ? existingBattle.battle_metadata
        : {};
    const votesA = sanitizeInt(metadata.votesA) + (resolvedSide === "A" ? 1 : 0);
    const votesB = sanitizeInt(metadata.votesB) + (resolvedSide === "B" ? 1 : 0);
    const { data: updatedLegacyBattle, error: updatedLegacyBattleError } = await supabase
      .from("battles")
      .update({
        votes: votesA + votesB,
        battle_metadata: mergeBattleVoteMetadata(existingBattle, votesA, votesB),
      })
      .eq("id", resolvedBattleId)
      .select("*")
      .single();

    if (updatedLegacyBattleError) {
      throw updatedLegacyBattleError;
    }

    return {
      battle: updatedLegacyBattle,
      vote: insertedLegacyVote,
    };
  }

  const [{ count: votesACount, error: votesAError }, { count: votesBCount, error: votesBError }] = await Promise.all([
    supabase
      .from("votes")
      .select("id", { count: "exact", head: true })
      .eq("battle_id", resolvedBattleId)
      .eq("side", "A"),
    supabase
      .from("votes")
      .select("id", { count: "exact", head: true })
      .eq("battle_id", resolvedBattleId)
      .eq("side", "B"),
  ]);

  if (votesAError || votesBError) {
    throw votesAError || votesBError;
  }

  const votesA = sanitizeInt(votesACount);
  const votesB = sanitizeInt(votesBCount);
  const { data: existingBattle, error: existingBattleError } = await supabase
    .from("battles")
    .select("*")
    .eq("id", resolvedBattleId)
    .maybeSingle();

  if (existingBattleError) {
    throw existingBattleError;
  }

  if (!existingBattle) {
    throw new Error("Battle not found.");
  }

  const { data: battle, error: battleError } = await supabase
    .from("battles")
    .update({
      votes: votesA + votesB,
      battle_metadata: mergeBattleVoteMetadata(existingBattle, votesA, votesB),
    })
    .eq("id", resolvedBattleId)
    .select("*")
    .single();

  if (battleError) {
    throw battleError;
  }

  return {
    battle,
    vote: voteRow,
  };
}

function resolveBattleWinnerId(battleRow = {}) {
  const coinsA = sanitizeInt(battleRow.coins_a);
  const coinsB = sanitizeInt(battleRow.coins_b);
  const creatorAId = String(battleRow.creator_a_id || "").trim();
  const creatorBId = String(battleRow.creator_b_id || "").trim();

  if (coinsA > coinsB) {
    return creatorAId || null;
  }

  if (coinsB > coinsA) {
    return creatorBId || null;
  }

  return null;
}

function getBattleMetadataPayload(battleRow = {}) {
  return battleRow?.battle_metadata && typeof battleRow.battle_metadata === "object" ? battleRow.battle_metadata : {};
}

function getContenderVideoUrl(contender = {}) {
  return String(contender?.video || contender?.videoUrl || contender?.src || "").trim();
}

function getContenderDisplayName(contender = {}, fallback = "TALY Creator") {
  return String(contender?.creator || contender?.creatorName || contender?.displayName || fallback).trim() || fallback;
}

function getQueuedBattleClipTitle(battleRow = {}, contender = {}) {
  return (
    String(contender?.clipTitle || "").trim() ||
    String(battleRow?.title || "").trim() ||
    getContenderDisplayName(contender, "Queued video")
  );
}

function getQueuedBattleCategory(battleRow = {}, metadata = {}, contender = {}) {
  return (
    String(metadata?.matchedCategory || "").trim() ||
    String(metadata?.videoScan?.categoryHint || "").trim() ||
    String(contender?.contentScan?.categoryHint || "").trim() ||
    String(battleRow?.category || "").trim() ||
    "Open"
  );
}

function normalizeQueuedMatchToken(value = "") {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function buildQueuedMatchTokenSet(values = []) {
  const tokens = new Set();

  values
    .flatMap((value) => {
      if (Array.isArray(value)) {
        return value;
      }

      return [value];
    })
    .map(normalizeQueuedMatchToken)
    .filter(Boolean)
    .forEach((value) => {
      value
        .split(/\s+/g)
        .map((token) => token.trim())
        .filter((token) => token.length >= 3 && !queuedMatchStopTokens.has(token))
        .forEach((token) => tokens.add(token));
    });

  return tokens;
}

const queuedMatchStopTokens = new Set([
  "and",
  "for",
  "from",
  "into",
  "local",
  "match",
  "matched",
  "opponent",
  "pending",
  "queue",
  "queued",
  "taly",
  "talybattle",
  "the",
  "this",
  "upload",
  "uploaded",
  "video",
  "with",
]);

const queuedBattleActivityProfiles = [
  {
    id: "salsa-dancing",
    label: "Salsa Dancing",
    category: "Dancing",
    specificity: "specific",
    terms: ["salsa", "salsa dance", "salsa dancing", "bachata", "merengue", "latin dance", "latin dancing"],
  },
  {
    id: "hip-hop-dancing",
    label: "Hip-Hop Dancing",
    category: "Dancing",
    specificity: "specific",
    terms: ["hip hop", "hip-hop", "hiphop", "street dance", "krump", "popping", "locking", "breakdance", "breakdancing", "b-boy", "bboy"],
  },
  {
    id: "ballet-dancing",
    label: "Ballet",
    category: "Dancing",
    specificity: "specific",
    terms: ["ballet", "pointe", "pirouette", "barre", "ballerina"],
  },
  {
    id: "tap-dancing",
    label: "Tap Dancing",
    category: "Dancing",
    specificity: "specific",
    terms: ["tap dance", "tap dancing", "tap shoes"],
  },
  {
    id: "dancing",
    label: "Dancing",
    category: "Dancing",
    specificity: "generic",
    terms: ["dance", "dancing", "choreography", "choreo", "freestyle", "routine"],
  },
  {
    id: "skating",
    label: "Skateboarding",
    category: "Fitness / Strength / Stunts",
    specificity: "specific",
    terms: ["skate", "skating", "skateboard", "skateboarding", "kickflip", "ollie", "boarding"],
  },
  {
    id: "surfing",
    label: "Surfing",
    category: "Fitness / Strength / Stunts",
    specificity: "specific",
    terms: ["surf", "surfin", "surfing", "surfboard", "wave", "waves", "barrel", "ocean"],
  },
  {
    id: "yoga",
    label: "Yoga",
    category: "Fitness / Strength / Stunts",
    specificity: "specific",
    terms: ["yoga", "yogi", "asana", "vinyasa", "hatha", "namaste", "sun salutation", "downward dog"],
  },
  {
    id: "aerial",
    label: "Aerial",
    category: "Acrobats / Circus / Aerial",
    specificity: "specific",
    terms: ["aerial", "aerialist", "aerial silks", "aerial silk", "silks", "lyra", "aerial hoop", "trapeze", "pole aerial"],
  },
  {
    id: "gymnastics",
    label: "Gymnastics",
    category: "Acrobats / Circus / Aerial",
    specificity: "specific",
    terms: [
      "acro",
      "acrobatic",
      "acrobatics",
      "aerial",
      "backbend",
      "backflip",
      "cartwheel",
      "flip",
      "flips",
      "flipping",
      "frontflip",
      "gymnast",
      "gymnastic",
      "gymnastics",
      "handstand",
      "tumble",
      "tumbling",
    ],
  },
  {
    id: "boxing",
    label: "Boxing",
    category: "Fitness / Strength / Stunts",
    specificity: "specific",
    terms: ["box", "boxing", "boxer", "punch", "punching", "glove", "gloves"],
  },
  {
    id: "basketball",
    label: "Basketball",
    category: "Fitness / Strength / Stunts",
    specificity: "specific",
    terms: ["basketball", "hoops", "dunk", "dunking", "layup", "jump shot", "free throw"],
  },
  {
    id: "soccer",
    label: "Soccer",
    category: "Fitness / Strength / Stunts",
    specificity: "specific",
    terms: ["soccer", "football", "futbol", "penalty kick", "freekick", "free kick", "goalkeeper"],
  },
  {
    id: "running",
    label: "Running",
    category: "Fitness / Strength / Stunts",
    specificity: "specific",
    terms: ["run", "running", "runner", "sprint", "sprinting", "marathon", "track race"],
  },
  {
    id: "cakes",
    label: "Cakes",
    category: "Cooking",
    specificity: "specific",
    terms: ["cake", "cakes", "cupcake", "cupcakes", "frosting", "icing", "buttercream", "fondant", "layer cake", "birthday cake"],
  },
  {
    id: "pizza",
    label: "Pizza",
    category: "Cooking",
    specificity: "specific",
    terms: ["pizza", "pizzas", "pepperoni", "margherita", "dough toss", "pizza dough"],
  },
  {
    id: "pasta",
    label: "Pasta",
    category: "Cooking",
    specificity: "specific",
    terms: ["pasta", "spaghetti", "fettuccine", "linguine", "macaroni", "ravioli", "noodles"],
  },
  {
    id: "barbecue",
    label: "Barbecue",
    category: "Cooking",
    specificity: "specific",
    terms: ["bbq", "barbecue", "barbeque", "smokehouse", "brisket", "ribs", "grill", "grilling"],
  },
  {
    id: "coffee",
    label: "Coffee",
    category: "Drinks",
    specificity: "specific",
    terms: ["coffee", "espresso", "latte", "barista", "brew", "brewing", "cafe", "cappuccino", "cold brew"],
  },
  {
    id: "cooking",
    label: "Cooking",
    category: "Cooking",
    specificity: "generic",
    terms: [
      "cook",
      "cooking",
      "chef",
      "recipe",
      "food",
      "kitchen",
      "bake",
      "baking",
      "grill",
    ],
  },
  {
    id: "drinks",
    label: "Drinks",
    category: "Drinks",
    specificity: "specific",
    terms: ["drink", "drinks", "cocktail", "cocktails", "mocktail", "smoothie", "juice", "tea", "matcha"],
  },
  {
    id: "rap",
    label: "Rap",
    category: "Singing / Vocals",
    specificity: "specific",
    terms: ["rap", "rapper", "rapping", "freestyle rap", "cypher", "bars", "verse"],
  },
  {
    id: "guitar",
    label: "Guitar",
    category: "Music (Instruments & Bands)",
    specificity: "specific",
    family: "instrument",
    terms: ["guitar", "guitarist", "acoustic", "electric guitar", "riff", "solo"],
  },
  {
    id: "piano",
    label: "Piano",
    category: "Music (Instruments & Bands)",
    specificity: "specific",
    family: "instrument",
    terms: ["piano", "pianist", "keyboard", "keys", "classical piano"],
  },
  {
    id: "violin",
    label: "Violin",
    category: "Music (Instruments & Bands)",
    specificity: "specific",
    family: "instrument",
    terms: ["violin", "violins", "violinist", "fiddle", "fiddler", "strings"],
  },
  {
    id: "saxophone",
    label: "Saxophone",
    category: "Music (Instruments & Bands)",
    specificity: "specific",
    family: "instrument",
    terms: ["sax", "saxophone", "saxophonist", "alto sax", "tenor sax", "jazz sax"],
  },
  {
    id: "drums",
    label: "Drums",
    category: "Music (Instruments & Bands)",
    specificity: "specific",
    family: "instrument",
    terms: ["drums", "drum", "drummer", "drumming", "percussion"],
  },
  {
    id: "cover-song",
    label: "Cover Song",
    category: "Singing / Vocals",
    specificity: "specific",
    terms: ["cover song", "song cover", "cover version", "cover"],
  },
  {
    id: "singing",
    label: "Singing",
    category: "Singing / Vocals",
    specificity: "generic",
    terms: ["sing", "singing", "vocal", "vocals", "karaoke", "song", "microphone", "mic"],
  },
  {
    id: "instrumental",
    label: "Instrumental",
    category: "Music (Instruments & Bands)",
    specificity: "generic",
    family: "instrument",
    terms: ["instrument", "instruments", "instrumental", "musician", "soloist"],
  },
  {
    id: "fitness",
    label: "Fitness",
    category: "Fitness / Strength / Stunts",
    specificity: "generic",
    terms: ["fitness", "workout", "gym", "training", "lift", "lifting", "exercise"],
  },
  {
    id: "style",
    label: "Style",
    category: "Fashion / Style",
    specificity: "generic",
    terms: ["style", "fashion", "fit check", "fitcheck", "outfit", "makeup", "beauty", "sneaker", "glam"],
  },
  {
    id: "jokes",
    label: "Jokes",
    category: "Comedy / Stand-Up",
    specificity: "specific",
    terms: ["joke", "jokes", "one liner", "one-liner", "punchline", "dad joke"],
  },
  {
    id: "comedy",
    label: "Comedy",
    category: "Comedy / Stand-Up",
    specificity: "generic",
    terms: ["comedy", "comedian", "funny", "joke", "standup", "stand up", "stand-up", "skit", "prank", "reaction"],
  },
  {
    id: "magic",
    label: "Magic",
    category: "Magic / Illusion",
    specificity: "specific",
    terms: ["magic", "magician", "illusion", "illusionist", "card trick", "sleight", "levitation", "mind reading"],
  },
  {
    id: "acting",
    label: "Acting",
    category: "Acting / Skits",
    specificity: "generic",
    terms: ["acting", "actor", "actress", "monologue", "scene", "skit", "sketch", "improv", "roleplay", "dramatic"],
  },
  {
    id: "visual-arts",
    label: "Visual Arts",
    category: "Visual Arts",
    specificity: "generic",
    terms: ["paint", "painting", "painter", "draw", "drawing", "sketch", "illustration", "speed art", "speedart", "canvas", "mural", "sculpture"],
  },
  {
    id: "animal-acts",
    label: "Animal Acts",
    category: "Animal Acts",
    specificity: "generic",
    terms: ["animal", "animals", "pet", "pets", "dog", "dogs", "cat", "cats", "horse", "bird", "trained animal"],
  },
];

function getQueuedVideoFileName(video = "") {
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

function getQueuedVideoDuplicateKey(video = "") {
  const fileName = getQueuedVideoFileName(video)
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/^\d{8,}[-_]/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!fileName) {
    return "";
  }

  return /^copy-[a-z0-9-]{12,}$/.test(fileName) ? fileName : "";
}

function inferQueuedBattleActivity(...values) {
  const haystack = normalizeQueuedMatchToken(values.flat().filter(Boolean).join(" "));

  if (!haystack) {
    return null;
  }

  const priorityActivityId =
    /\b(joke|jokes|comedy|comedian|standup|stand up|skit)\b/.test(haystack) ? "jokes" :
      /\b(sing|singing|vocal|vocals|karaoke)\b/.test(haystack) ? "singing" :
        /\b(coffee|espresso|latte|barista|cold brew)\b/.test(haystack) ? "coffee" :
          /\b(drink|drinks|cocktail|mocktail|smoothie|juice|tea|matcha)\b/.test(haystack) ? "drinks" :
            /\b(cake|cakes|cupcake|frosting|icing|buttercream)\b/.test(haystack) ? "cakes" :
              /\b(pizza)\b/.test(haystack) ? "pizza" :
                /\b(pasta|spaghetti|fettuccine|ravioli|noodles)\b/.test(haystack) ? "pasta" :
                  /\b(bbq|barbecue|brisket|ribs)\b/.test(haystack) ? "barbecue" :
                    /\b(cook|cooking|chef|recipe|baking)\b/.test(haystack) ? "cooking" :
                      /\b(magic|magician|illusion|illusionist|card trick|sleight)\b/.test(haystack) ? "magic" :
                        /\b(guitar|guitars|guitarist|electric guitar|acoustic guitar|guitar riff)\b/.test(haystack) ? "guitar" :
                          /\b(piano|pianist|keyboard|classical piano)\b/.test(haystack) ? "piano" :
                            /\b(violin|violins|violinist|fiddle|fiddler)\b/.test(haystack) ? "violin" :
                              /\b(sax|saxophone|saxophonist)\b/.test(haystack) ? "saxophone" :
                                /\b(drums|drum|drummer|drumming|percussion)\b/.test(haystack) ? "drums" :
                                  /\b(skate|skating|skateboard|skateboarding|kickflip|ollie|boarding)\b/.test(haystack) ? "skating" :
                                    /\b(yoga|yogi|asana|vinyasa|hatha)\b/.test(haystack) ? "yoga" :
                                      /\b(aerial|aerialist|silks|lyra|trapeze)\b/.test(haystack) ? "aerial" :
                                        "";

  if (priorityActivityId) {
    return queuedBattleActivityProfiles.find((profile) => profile.id === priorityActivityId) || null;
  }

  const rankedProfiles = queuedBattleActivityProfiles
    .map((profile) => {
      const score = profile.terms.reduce((total, term) => {
        const normalizedTerm = normalizeQueuedMatchToken(term);
        if (!normalizedTerm) {
          return total;
        }

        if (haystack === normalizedTerm) {
          return total + 12;
        }

        if (haystack.includes(normalizedTerm)) {
          return total + normalizedTerm.split(/\s+/g).length * 4 + (profile.specificity === "specific" ? 2 : 0);
        }

        return total;
      }, 0);

      return { profile, score };
    })
    .sort((left, right) => right.score - left.score);

  return rankedProfiles[0]?.score > 0 ? rankedProfiles[0].profile : null;
}

function isSpecificQueuedActivity(profile) {
  return Boolean(profile && profile.specificity === "specific");
}

function areQueuedActivitiesCompatible(leftProfile, rightProfile) {
  if (!leftProfile || !rightProfile) {
    return true;
  }

  if (leftProfile.id === rightProfile.id) {
    return true;
  }

  if (leftProfile.category !== rightProfile.category) {
    return false;
  }

  if (
    leftProfile.family &&
    leftProfile.family === rightProfile.family
  ) {
    return !isSpecificQueuedActivity(leftProfile) || !isSpecificQueuedActivity(rightProfile);
  }

  return !isSpecificQueuedActivity(leftProfile) && !isSpecificQueuedActivity(rightProfile);
}

function getQueuedActivityMatchLevel(leftProfile, rightProfile) {
  if (!leftProfile || !rightProfile) {
    return "unknown";
  }

  if (leftProfile.id === rightProfile.id) {
    return "exact";
  }

  if (areQueuedActivitiesCompatible(leftProfile, rightProfile)) {
    return "family";
  }

  return "conflict";
}

function isOpenQueuedCategory(category = "") {
  const normalizedCategory = normalizeQueuedMatchToken(category);
  return !normalizedCategory || normalizedCategory === "open";
}

function normalizeQueuedBattleCategoryAlias(category = "") {
  const normalizedCategory = normalizeQueuedMatchToken(category);
  const aliases = {
    dance: "Dancing",
    food: "Cooking",
    fitness: "Fitness / Strength / Stunts",
    style: "Fashion / Style",
    comedy: "Comedy / Stand-Up",
    performance: "Variety Acts",
  };

  return aliases[normalizedCategory] || String(category || "").trim();
}

function resolveQueuedBattleCategory(rawCategory = "", activityProfile = null) {
  const category = normalizeQueuedBattleCategoryAlias(rawCategory) || "Open";
  const activityCategory = String(activityProfile?.category || "").trim();

  if (!activityCategory) {
    return category;
  }

  if (isOpenQueuedCategory(category) || normalizeQueuedMatchToken(category) === "performance" || normalizeQueuedMatchToken(category) === "variety acts") {
    return activityCategory;
  }

  if (
    activityProfile?.specificity === "specific" &&
    normalizeQueuedMatchToken(category) !== normalizeQueuedMatchToken(activityCategory)
  ) {
    return activityCategory;
  }

  return category;
}

const queuedAudioMatchStopTokens = new Set([
  "and",
  "audio",
  "battle",
  "beat",
  "clip",
  "for",
  "from",
  "into",
  "match",
  "matched",
  "music",
  "official",
  "original",
  "pending",
  "sound",
  "song",
  "taly",
  "talybattle",
  "the",
  "this",
  "track",
  "upload",
  "uploaded",
  "video",
  "with",
]);

const queuedAudioMatchProfiles = [
  {
    id: "same-song",
    label: "Same Song",
    terms: ["same song", "cover song", "song cover", "karaoke", "duet", "remix", "acapella", "a cappella"],
  },
  {
    id: "hip-hop-audio",
    label: "Hip-Hop Audio",
    terms: ["hip hop", "hip-hop", "rap", "trap", "bars", "cypher", "beat drop", "808"],
  },
  {
    id: "pop-audio",
    label: "Pop Audio",
    terms: ["pop", "hook", "chorus", "verse", "melody", "dance pop"],
  },
  {
    id: "rock-audio",
    label: "Rock Audio",
    terms: ["rock", "guitar", "riff", "solo", "drums", "band"],
  },
  {
    id: "acoustic-audio",
    label: "Acoustic Audio",
    terms: ["acoustic", "unplugged", "guitar", "piano", "keys"],
  },
  {
    id: "edm-audio",
    label: "EDM Audio",
    terms: ["edm", "electronic", "house", "techno", "dubstep", "synth", "drop"],
  },
  {
    id: "latin-audio",
    label: "Latin Audio",
    terms: ["latin", "salsa", "bachata", "merengue", "reggaeton"],
  },
  {
    id: "comedy-audio",
    label: "Comedy Audio",
    terms: ["joke", "jokes", "punchline", "standup", "skit", "funny"],
  },
];

function flattenQueuedAudioValues(values = []) {
  return values.flatMap((value) => {
    if (Array.isArray(value)) {
      return flattenQueuedAudioValues(value);
    }

    if (value && typeof value === "object") {
      return [
        value.title,
        value.name,
        value.label,
        value.artist,
        value.genre,
        value.type,
        value.src,
      ].filter(Boolean);
    }

    return [value];
  });
}

function buildQueuedAudioTokenSet(values = []) {
  const tokens = new Set();

  flattenQueuedAudioValues(values)
    .map(normalizeQueuedMatchToken)
    .filter(Boolean)
    .forEach((value) => {
      value
        .split(/\s+/g)
        .map((token) => token.trim())
        .filter((token) => token.length >= 3 && !queuedAudioMatchStopTokens.has(token))
        .forEach((token) => tokens.add(token));
    });

  return tokens;
}

function inferQueuedAudioMatchProfile(...values) {
  const haystack = normalizeQueuedMatchToken(flattenQueuedAudioValues(values).join(" "));

  if (!haystack) {
    return null;
  }

  const rankedProfiles = queuedAudioMatchProfiles
    .map((profile) => {
      const score = profile.terms.reduce((total, term) => {
        const normalizedTerm = normalizeQueuedMatchToken(term);
        if (!normalizedTerm) {
          return total;
        }

        return haystack.includes(normalizedTerm)
          ? total + normalizedTerm.split(/\s+/g).length * 4
          : total;
      }, 0);

      return { profile, score };
    })
    .sort((left, right) => right.score - left.score);

  return rankedProfiles[0]?.score > 0 ? rankedProfiles[0].profile : null;
}

function countQueuedMatchTokenOverlap(leftTokens, rightTokens) {
  let overlap = 0;

  for (const token of leftTokens) {
    if (rightTokens.has(token)) {
      overlap += 1;
    }
  }

  return overlap;
}

function buildQueuedHashtagSet(hashtags = []) {
  return buildQueuedMatchTokenSet(Array.isArray(hashtags) ? hashtags : [hashtags]);
}

function resolveQueuedCandidateOwnerHandle(metadata = {}, contender = {}, battleRow = {}) {
  return String(
    metadata.ownerHandle ||
      contender.creatorHandle ||
      contender.handle ||
      contender.creator ||
      battleRow.creator_id ||
      "",
  ).trim();
}

function buildQueuedBattleAutoMatchCandidate(battleRow = {}, { reusable = false, side: reusableSide = "" } = {}) {
  if (!reusable && !isQueuedBattleRow(battleRow)) {
    return null;
  }

  const metadata = getBattleMetadataPayload(battleRow);
  const contenderA = metadata?.contenderA && typeof metadata.contenderA === "object" ? metadata.contenderA : {};
  const contenderB = metadata?.contenderB && typeof metadata.contenderB === "object" ? metadata.contenderB : {};
  const hasContenderAVideo = Boolean(getContenderVideoUrl(contenderA));
  const hasContenderBVideo = Boolean(getContenderVideoUrl(contenderB));

  if (!hasContenderAVideo && !hasContenderBVideo) {
    return null;
  }

  if (!reusable && hasContenderAVideo && hasContenderBVideo) {
    return null;
  }

  const side = reusable ? (reusableSide === "B" ? "B" : "A") : hasContenderAVideo ? "A" : "B";
  const contender = side === "A" ? contenderA : contenderB;
  const video = getContenderVideoUrl(contender);

  if (!video) {
    return null;
  }

  const ownerUserId = reusable
    ? String(
        (side === "A" ? battleRow.creator_a_id || contender.creatorUserId : battleRow.creator_b_id || contender.creatorUserId) ||
          battleRow.creator_id ||
          "",
      ).trim()
    : resolveQueuedBattleOwnerUserId(battleRow);
  const ownerHandle = resolveQueuedCandidateOwnerHandle(metadata, contender, battleRow);
  const creatorName =
    getContenderDisplayName(contender, metadata.ownerDisplayName || metadata.ownerHandle || "TALY Creator");
  const contentScan = contender.contentScan || metadata.videoScan || {};
  const createdAt = String(battleRow.created_at || metadata.createdAt || metadata.queueCreatedAt || "").trim();
  const createdAtMs = createdAt ? Date.parse(createdAt) : 0;
  const videoFileName = getQueuedVideoFileName(video);
  const hashtagTokens = buildQueuedHashtagSet(metadata.hashtags);
  const activityProfile = inferQueuedBattleActivity(
    battleRow.title,
    metadata.hashtags,
    contender.clipTitle,
    contender.note,
    contentScan.labels,
    contentScan.signals,
    contentScan.transcriptExcerpt,
    metadata.videoScan?.labels,
    metadata.videoScan?.signals,
    metadata.videoScan?.transcriptExcerpt,
    metadata.videoScan?.activityHint,
    contentScan.activityHint,
    contentScan.categoryHint,
    contentScan.styleLane,
    videoFileName,
  );
  const rawCategory = getQueuedBattleCategory(battleRow, metadata, contender);
  const category = resolveQueuedBattleCategory(rawCategory, activityProfile);
  const activity =
    activityProfile?.label ||
    String(contentScan.activityHint || metadata.videoScan?.activityHint || "").trim();
  const activityCategory = activityProfile?.category || category;
  const audioValues = [
    battleRow.title,
    metadata.hashtags,
    metadata.videoScan?.transcriptExcerpt,
    metadata.videoScan?.labels,
    metadata.videoScan?.signals,
    metadata.studioEdit?.audio?.tracks,
    contender.clipTitle,
    contender.note,
    contentScan.transcriptExcerpt,
    contentScan.labels,
    contentScan.signals,
    contender.studioEdit?.audio?.tracks,
    videoFileName,
  ];
  const audioTokens = buildQueuedAudioTokenSet(audioValues);
  const audioProfile = inferQueuedAudioMatchProfile(audioValues);
  const tokens = buildQueuedMatchTokenSet([
    battleRow.title,
    metadata.localBattleId,
    metadata.matchedCategory,
    metadata.matchedBattleSummary,
    metadata.battleRound,
    metadata.videoScan?.activityHint,
    metadata.videoScan?.styleLane,
    metadata.videoScan?.transcriptExcerpt,
    metadata.videoScan?.labels,
    metadata.videoScan?.signals,
    metadata.hashtags,
    contender.creator,
    contender.clipTitle,
    contender.note,
    contentScan.activityHint,
    contentScan.styleLane,
    contentScan.transcriptExcerpt,
    contentScan.labels,
    contentScan.signals,
    category,
    activity,
    activityProfile?.id,
    activityCategory,
    videoFileName,
  ]);

  return {
    row: battleRow,
    rowId: reusable ? `${String(battleRow.id || "").trim()}:${side}` : String(battleRow.id || "").trim(),
    sourceBattleId: String(battleRow.id || "").trim(),
    sourceKind: reusable ? "reuse" : "queued",
    localBattleId: String(metadata.localBattleId || "").trim(),
    side,
    metadata,
    contender,
    video,
    ownerUserId,
    ownerHandle,
    normalizedOwnerHandle: normalizeQueuedMatchToken(ownerHandle),
    creatorName,
    clipTitle: getQueuedBattleClipTitle(battleRow, contender),
    category,
    normalizedCategory: normalizeQueuedMatchToken(category),
    activity,
    activityProfile,
    activityId: activityProfile?.id || "",
    activityCategory,
    normalizedActivity: normalizeQueuedMatchToken(activityProfile?.id || activity),
    audioProfile,
    audioProfileId: audioProfile?.id || "",
    audioProfileLabel: audioProfile?.label || "",
    audioTokens,
    hashtagTokens,
    tokens,
    videoDuplicateKey: getQueuedVideoDuplicateKey(video),
    createdAt,
    createdAtMs: Number.isFinite(createdAtMs) ? createdAtMs : 0,
    clipLengthSeconds: Number(battleRow.clip_length_seconds || metadata.clipLengthSeconds || 0),
  };
}

function buildReusableBattleAutoMatchCandidates(battleRow = {}) {
  if (isQueuedBattleRow(battleRow)) {
    return [];
  }

  const metadata = getBattleMetadataPayload(battleRow);
  const visibility = String(battleRow.visibility || metadata.visibility || "public").trim().toLowerCase();
  const status = String(battleRow.status || metadata.status || "").trim().toLowerCase();

  if (visibility === "private" || status === "archived" || status === "deleted") {
    return [];
  }

  return ["A", "B"]
    .map((side) => buildQueuedBattleAutoMatchCandidate(battleRow, { reusable: true, side }))
    .filter(Boolean);
}

function canPairQueuedBattleCandidates(left, right) {
  if (!left || !right || !left.rowId || !right.rowId || left.rowId === right.rowId) {
    return false;
  }

  if (left.ownerUserId && right.ownerUserId && left.ownerUserId === right.ownerUserId) {
    return false;
  }

  if (
    left.normalizedOwnerHandle &&
    right.normalizedOwnerHandle &&
    left.normalizedOwnerHandle === right.normalizedOwnerHandle
  ) {
    return false;
  }

  if (!left.video || !right.video || left.video === right.video) {
    return false;
  }

  if (left.videoDuplicateKey && right.videoDuplicateKey && left.videoDuplicateKey === right.videoDuplicateKey) {
    return false;
  }

  return areQueuedBattleCandidatesContextCompatible(left, right);
}

function areQueuedBattleCandidatesContextCompatible(left, right) {
  const leftCategoryOpen = isOpenQueuedCategory(left.category);
  const rightCategoryOpen = isOpenQueuedCategory(right.category);
  const categoryMatch =
    left.normalizedCategory &&
    right.normalizedCategory &&
    left.normalizedCategory === right.normalizedCategory;
  const categoryConflict = !leftCategoryOpen && !rightCategoryOpen && !categoryMatch;
  const activityMatchLevel = getQueuedActivityMatchLevel(left.activityProfile, right.activityProfile);
  const hashtagOverlap = countQueuedMatchTokenOverlap(left.hashtagTokens, right.hashtagTokens);

  if (activityMatchLevel === "exact") {
    return true;
  }

  if (categoryConflict || activityMatchLevel === "conflict") {
    return false;
  }

  if (activityMatchLevel === "family") {
    return true;
  }

  if (categoryMatch) {
    return true;
  }

  return Boolean(hashtagOverlap > 0 && (categoryMatch || leftCategoryOpen || rightCategoryOpen));
}

function scoreQueuedBattlePair(left, right) {
  const activityMatchLevel = getQueuedActivityMatchLevel(left.activityProfile, right.activityProfile);
  const activityMatch = activityMatchLevel === "exact";
  const activityFamilyMatch = activityMatchLevel === "family";
  const categoryMatch =
    left.normalizedCategory &&
    right.normalizedCategory &&
    left.normalizedCategory === right.normalizedCategory;
  const tokenOverlap = countQueuedMatchTokenOverlap(left.tokens, right.tokens);
  const hashtagOverlap = countQueuedMatchTokenOverlap(left.hashtagTokens, right.hashtagTokens);
  const audioTokenOverlap = categoryMatch ? countQueuedMatchTokenOverlap(left.audioTokens, right.audioTokens) : 0;
  const audioProfileMatch =
    categoryMatch && left.audioProfileId && right.audioProfileId && left.audioProfileId === right.audioProfileId;
  const oldestCreatedAtMs = Math.min(left.createdAtMs || Date.now(), right.createdAtMs || Date.now());
  const waitingHours = Math.max(0, (Date.now() - oldestCreatedAtMs) / (60 * 60 * 1000));
  const waitScore = Math.min(36, Math.round(waitingHours / 6));
  const score =
    (activityMatch ? 680 : activityFamilyMatch ? 260 : categoryMatch ? 180 : 0) +
    hashtagOverlap * 220 +
    (audioProfileMatch ? 170 : 0) +
    audioTokenOverlap * 58 +
    tokenOverlap * 32 +
    waitScore;
  const reasons = [
    activityMatch ? `same ${left.activity} activity` : "",
    activityFamilyMatch ? `compatible ${left.category} lane` : "",
    !activityMatch && !activityFamilyMatch && categoryMatch ? `same ${left.category} category` : "",
    hashtagOverlap > 0 ? `${hashtagOverlap} shared hashtag${hashtagOverlap === 1 ? "" : "s"}` : "",
    audioProfileMatch ? `same ${left.audioProfileLabel} audio` : "",
    audioTokenOverlap > 0 ? `${audioTokenOverlap} shared audio signal${audioTokenOverlap === 1 ? "" : "s"}` : "",
    tokenOverlap > 0 ? `${tokenOverlap} shared content signal${tokenOverlap === 1 ? "" : "s"}` : "",
    waitScore > 0 ? "oldest waiting videos first" : "",
  ].filter(Boolean);

  return {
    score,
    activityMatch,
    activityFamilyMatch,
    activityMismatch: false,
    categoryMatch,
    tokenOverlap,
    hashtagOverlap,
    audioProfileMatch,
    audioTokenOverlap,
    reasons,
  };
}

export function buildQueuedBattleAutoMatches(
  battleRows = [],
  { limit = QUEUED_BATTLE_AUTO_MATCH_LIMIT, reusableBattleRows = [] } = {},
) {
  const candidates = battleRows
    .map((battleRow) => buildQueuedBattleAutoMatchCandidate(battleRow))
    .filter(Boolean)
    .sort((left, right) => (left.createdAtMs || 0) - (right.createdAtMs || 0));
  const reusableCandidates = reusableBattleRows
    .flatMap((battleRow) => buildReusableBattleAutoMatchCandidates(battleRow))
    .filter(Boolean)
    .sort((left, right) => (right.createdAtMs || 0) - (left.createdAtMs || 0));
  const pairCandidates = [];

  function collectPairs(leftCandidates, rightCandidates, { allowReusable = false } = {}) {
    for (let leftIndex = 0; leftIndex < leftCandidates.length; leftIndex += 1) {
      for (let rightIndex = 0; rightIndex < rightCandidates.length; rightIndex += 1) {
        const left = leftCandidates[leftIndex];
        const right = rightCandidates[rightIndex];

        if (!allowReusable && rightIndex <= leftIndex) {
          continue;
        }

        if (left.sourceKind === "reuse" && right.sourceKind === "reuse") {
          continue;
        }

        if (!canPairQueuedBattleCandidates(left, right)) {
          continue;
        }

        pairCandidates.push({
          left,
          right,
          reusedExistingVideo: left.sourceKind === "reuse" || right.sourceKind === "reuse",
          ...scoreQueuedBattlePair(left, right),
        });
      }
    }
  }

  collectPairs(candidates, candidates);
  collectPairs(candidates, reusableCandidates, { allowReusable: true });

  pairCandidates.sort(
    (first, second) =>
      Number(first.reusedExistingVideo) - Number(second.reusedExistingVideo) ||
      second.score - first.score ||
      Math.min(first.left.createdAtMs || 0, first.right.createdAtMs || 0) -
        Math.min(second.left.createdAtMs || 0, second.right.createdAtMs || 0) ||
      (first.left.createdAtMs || 0) - (second.left.createdAtMs || 0) ||
      (first.right.createdAtMs || 0) - (second.right.createdAtMs || 0),
  );

  const usedRowIds = new Set();
  const matches = [];

  for (const pair of pairCandidates) {
    if (matches.length >= limit) {
      break;
    }

    if (usedRowIds.has(pair.left.rowId) || usedRowIds.has(pair.right.rowId)) {
      continue;
    }

    usedRowIds.add(pair.left.rowId);
    usedRowIds.add(pair.right.rowId);
    matches.push(pair);
  }

  return {
    candidates,
    reusableCandidates,
    matches,
  };
}

function chooseQueuedMatchCategory(left, right) {
  if (left.normalizedCategory && left.normalizedCategory === right.normalizedCategory) {
    return left.category;
  }

  if (left.category && left.category !== "Open") {
    return left.category;
  }

  if (right.category && right.category !== "Open") {
    return right.category;
  }

  return "Open";
}

function chooseQueuedMatchActivity(left, right) {
  if (left.activityProfile && right.activityProfile && left.activityProfile.id === right.activityProfile.id) {
    return left.activityProfile.label || left.activity || right.activity || "";
  }

  return String(left.activity || right.activity || "").trim();
}

function buildQueuedMatchHashtags(left, right, category) {
  return [...new Set([
    ...((Array.isArray(left.metadata.hashtags) ? left.metadata.hashtags : [])),
    ...((Array.isArray(right.metadata.hashtags) ? right.metadata.hashtags : [])),
    normalizeQueuedMatchToken(category).replace(/\s+/g, ""),
    "talybattle",
  ].map((tag) => String(tag || "").replace(/^#/, "").trim()).filter(Boolean))].slice(0, 6);
}

function normalizeQueuedMatchReasonSignals(reasons = [], limit = 5) {
  const seenSignals = new Set();

  return (Array.isArray(reasons) ? reasons : [reasons])
    .map((reason) => String(reason || "").trim())
    .filter(Boolean)
    .filter((reason) => {
      const normalized = normalizeQueuedMatchToken(reason);
      if (!normalized || seenSignals.has(normalized)) {
        return false;
      }
      seenSignals.add(normalized);
      return true;
    })
    .slice(0, limit);
}

function buildQueuedMatchReason(match, category = "Open") {
  const matchReasonSignals = normalizeQueuedMatchReasonSignals(match?.reasons || []);
  const categoryLabel = String(category || "Open").trim();
  const base = categoryLabel && categoryLabel !== "Open"
    ? `Matched inside ${categoryLabel}`
    : "Matched inside the closest available category";
  const reasonTail = matchReasonSignals.length > 0
    ? ` because ${matchReasonSignals.join(", ")}.`
    : ".";

  return {
    matchReason: `${base}${reasonTail}`,
    matchReasonSignals,
  };
}

function buildLiveQueuedMatchContender(candidate, label) {
  const contentScan = candidate.contender?.contentScan && typeof candidate.contender.contentScan === "object"
    ? candidate.contender.contentScan
    : {};
  const categoryHint =
    String(candidate.activityProfile?.category || candidate.activityCategory || candidate.category || "").trim() ||
    String(contentScan.categoryHint || "").trim();
  const activityHint =
    String(candidate.activityProfile?.label || candidate.activity || "").trim() ||
    String(contentScan.activityHint || "").trim();

  return {
    ...candidate.contender,
    label,
    creator: candidate.creatorName,
    clipTitle: candidate.clipTitle,
    video: candidate.video,
    creatorUserId: candidate.ownerUserId || candidate.contender.creatorUserId || "",
    contentScan: {
      ...contentScan,
      categoryHint,
      activityHint,
      styleLane: activityHint || contentScan.styleLane || categoryHint,
      matchActivityId: candidate.activityId || contentScan.matchActivityId || "",
      matchActivityCategory: candidate.activityCategory || categoryHint || contentScan.matchActivityCategory || "",
    },
  };
}

function getQueuedMatchBattleId(left, right) {
  return getDeterministicUuid(`queued-battle-match:${[left.rowId, right.rowId].sort().join(":")}`);
}

function buildQueuedMatchBattlePayload(match, matchedAt = new Date().toISOString()) {
  const { left, right } = match;
  const battleId = getQueuedMatchBattleId(left, right);
  const category = chooseQueuedMatchCategory(left, right);
  const activity = chooseQueuedMatchActivity(left, right);
  const title = `${left.creatorName || left.clipTitle} vs ${right.creatorName || right.clipTitle}`;
  const hashtags = buildQueuedMatchHashtags(left, right, category);
  const clipLengthSeconds = Math.max(1, Number(left.clipLengthSeconds || right.clipLengthSeconds || 18));
  const { matchReason, matchReasonSignals } = buildQueuedMatchReason(match, category);
  const battleMetadata = {
    localBattleId: `queue-match-${battleId}`,
    battleRound: left.metadata.battleRound || right.metadata.battleRound || "Round of 16",
    source: "queue_auto_match",
    visibility: "public",
    matchedCategory: category,
    matchedActivity: activity,
    matchedBattleSummary: `${left.clipTitle} was auto-matched with ${right.clipTitle}.`,
    matchReason,
    matchReasonSignals,
    matchingState: "matched",
    queuedForMatch: false,
    ownerHandle: left.ownerHandle || left.creatorName,
    ownerDisplayName: left.creatorName,
    clipLengthSeconds,
    hashtags,
    votesA: 0,
    votesB: 0,
    gifts: 0,
    contenderA: buildLiveQueuedMatchContender(left, "A"),
    contenderB: buildLiveQueuedMatchContender(right, "B"),
    queueAutoMatch: {
      matchedAt,
      score: match.score,
      reasons: matchReasonSignals,
      sourceBattleIds: [left.rowId, right.rowId],
      sourceLocalBattleIds: [left.localBattleId, right.localBattleId].filter(Boolean),
    },
  };

  return {
    id: battleId,
    creator_id: left.ownerUserId || null,
    creator_a_id: left.ownerUserId || null,
    creator_b_id: right.ownerUserId || null,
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
    battle_metadata: battleMetadata,
    watch_time: 0,
    skip_rate: 0,
    final_score: match.score,
    distribution_phase: "test",
    created_at: matchedAt,
  };
}

function isUuid(value = "") {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || "").trim(),
  );
}

function isQueuedBattleRow(battleRow = {}) {
  const metadata = getBattleMetadataPayload(battleRow);
  const status = String(battleRow?.status || metadata.status || "").trim().toLowerCase();
  const matchingState = String(metadata.matchingState || "").trim().toLowerCase();
  const source = String(metadata.source || "").trim().toLowerCase();
  const hasContenderAVideo = Boolean(getContenderVideoUrl(metadata.contenderA));
  const hasContenderBVideo = Boolean(getContenderVideoUrl(metadata.contenderB));
  const isOneSidedUpload =
    (hasContenderAVideo || hasContenderBVideo) &&
    !(hasContenderAVideo && hasContenderBVideo) &&
    ["creator_upload", "storage-backfill"].includes(source);

  if (
    ["matched", "live", "ended", "closed", "archived", "resolved"].includes(status) ||
    ["matched", "live", "ended", "closed", "archived", "resolved"].includes(matchingState) ||
    Boolean(String(metadata.matchedBattleId || metadata.matchedAt || "").trim())
  ) {
    return false;
  }

  return Boolean(metadata.queuedForMatch) || status === "queued" || matchingState === "queued" || isOneSidedUpload;
}

function collectBattleParticipantUserIds(battleRow = {}) {
  const metadata = getBattleMetadataPayload(battleRow);
  const participants = [
    battleRow.creator_id,
    battleRow.creator_a_id,
    battleRow.creator_b_id,
    metadata.ownerUserId,
    metadata.contenderA?.creatorUserId,
    metadata.contenderB?.creatorUserId,
  ];

  return new Set(participants.map((value) => String(value || "").trim()).filter(Boolean));
}

function resolveQueuedBattleOwnerUserId(battleRow = {}) {
  const metadata = getBattleMetadataPayload(battleRow);
  const hasContenderAVideo = Boolean(getContenderVideoUrl(metadata.contenderA));
  const hasContenderBVideo = Boolean(getContenderVideoUrl(metadata.contenderB));

  if (hasContenderAVideo) {
    return (
      String(battleRow.creator_a_id || "").trim() ||
      String(metadata.contenderA?.creatorUserId || "").trim() ||
      String(battleRow.creator_id || "").trim()
    );
  }

  if (hasContenderBVideo) {
    return (
      String(battleRow.creator_b_id || "").trim() ||
      String(metadata.contenderB?.creatorUserId || "").trim() ||
      String(battleRow.creator_id || "").trim()
    );
  }

  return String(battleRow.creator_id || battleRow.creator_a_id || battleRow.creator_b_id || "").trim();
}

async function findBattleRowByIdOrLocalId(supabase, { battleId = "", localBattleId = "" } = {}) {
  const resolvedBattleId = String(battleId || "").trim();
  const resolvedLocalBattleId = String(localBattleId || "").trim();

  if (isUuid(resolvedBattleId)) {
    const { data, error } = await supabase
      .from("battles")
      .select("*")
      .eq("id", resolvedBattleId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (data) {
      return data;
    }
  }

  const metadataId = resolvedLocalBattleId || resolvedBattleId;
  if (!metadataId) {
    return null;
  }

  const { data, error } = await supabase
    .from("battles")
    .select("*")
    .eq("battle_metadata->>localBattleId", metadataId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (data) {
    return data;
  }

  const { data: legacyData, error: legacyError } = await supabase
    .from("battles")
    .select("*")
    .eq("battle_metadata->>id", metadataId)
    .maybeSingle();

  if (legacyError) {
    throw legacyError;
  }

  return legacyData || null;
}

async function insertBattleMatchNotification({
  userId,
  actorUserId = "",
  sourceBattleId = "",
  liveBattleId = "",
  title = "",
  detail = "",
} = {}) {
  const resolvedUserId = String(userId || "").trim();
  if (!resolvedUserId) {
    return null;
  }

  const supabase = getSupabaseAdminClient();
  const insertPayload = {
    id: createUuid(),
    user_id: resolvedUserId,
    actor_user_id: String(actorUserId || "").trim() || null,
    type: "battle_match",
    reference_id: String(liveBattleId || sourceBattleId || "").trim() || null,
    title: String(title || "").trim() || "Your video got a match",
    detail: String(detail || "").trim() || "Your queued TALY video is now in a battle.",
    href: "/notifications",
    tone: "winner",
    read: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("notifications")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    if (isMissingSupabaseResource(error)) {
      return null;
    }

    throw error;
  }

  return data || insertPayload;
}

export async function finalizeBattleOutcome(battleId, actorUserId = "") {
  const resolvedBattleId = String(battleId || "").trim();
  if (!resolvedBattleId) {
    throw new Error("A battle id is required.");
  }

  const resolvedActorUserId = String(actorUserId || "").trim();
  if (!resolvedActorUserId) {
    throw new Error("An authenticated user is required to end this battle.");
  }

  const supabase = getSupabaseAdminClient();
  const { data: existingBattle, error: existingBattleError } = await supabase
    .from("battles")
    .select("*")
    .eq("id", resolvedBattleId)
    .maybeSingle();

  if (existingBattleError) {
    throw existingBattleError;
  }

  if (!existingBattle) {
    throw new Error("Battle not found.");
  }

  const authorizedUserIds = new Set(
    [
      existingBattle.creator_id,
      existingBattle.creator_a_id,
      existingBattle.creator_b_id,
    ]
      .map((value) => String(value || "").trim())
      .filter(Boolean),
  );

  if (!authorizedUserIds.has(resolvedActorUserId)) {
    throw new Error("Only a battle participant can end this battle.");
  }

  const winnerId = resolveBattleWinnerId(existingBattle);
  const { data: updatedBattle, error: updateBattleError } = await supabase
    .from("battles")
    .update({
      winner_id: winnerId,
      status: "ended",
    })
    .eq("id", resolvedBattleId)
    .select("*")
    .single();

  if (updateBattleError) {
    throw updateBattleError;
  }

  const totalBattleCoins = sanitizeInt(existingBattle.coins_a) + sanitizeInt(existingBattle.coins_b);
  const bonusCoins = winnerId ? coinsAmount(totalBattleCoins * 0.05) : 0;
  const bonusUsd = winnerId ? roundUsd(Number(bonusCoins) * INTERNAL_COIN_TO_USD) : 0;

  if (winnerId && bonusUsd > 0) {
    const winnerUser = await ensureEconomyUserRow(winnerId);
    const nextWinner = await ensureEconomyUserRow(winnerId, {
      email: winnerUser?.email || "",
      coins_balance: sanitizeInt(winnerUser?.coins_balance),
      earnings_balance: roundUsd(winnerUser?.earnings_balance),
      earnings_locked: roundUsd(winnerUser?.earnings_locked) + bonusUsd,
      total_coins_received: sanitizeInt(winnerUser?.total_coins_received),
      stripe_account_id: winnerUser?.stripe_account_id || "",
    });

    await insertEconomyTransaction({
      userId: winnerId,
      type: "battle_bonus",
      coins: 0,
      amountUsd: bonusUsd,
      status: "locked",
    });

    await syncCreatorEarningsAppState(winnerId, nextWinner);
  }

  return updatedBattle || {
    ...existingBattle,
    winner_id: winnerId,
    status: "ended",
  };
}

export async function markQueuedBattleMatched({
  actorUserId = "",
  sourceBattleId = "",
  liveBattleId = "",
  liveBattleTitle = "",
  matchedAgainstName = "",
  matchReason = "",
  matchReasonSignals = [],
} = {}) {
  const resolvedActorUserId = String(actorUserId || "").trim();
  const resolvedSourceBattleId = String(sourceBattleId || "").trim();
  const resolvedLiveBattleId = String(liveBattleId || "").trim();

  if (!resolvedActorUserId) {
    throw new Error("An authenticated user is required to match queued videos.");
  }

  if (!resolvedSourceBattleId) {
    throw new Error("A queued battle id is required.");
  }

  const supabase = getSupabaseAdminClient();
  const sourceBattle = await findBattleRowByIdOrLocalId(supabase, {
    battleId: resolvedSourceBattleId,
  });

  if (!sourceBattle) {
    throw new Error("Queued video not found.");
  }

  if (!isQueuedBattleRow(sourceBattle)) {
    throw new Error("This video is not waiting in the queue.");
  }

  let liveBattle = null;
  if (isUuid(resolvedLiveBattleId)) {
    const { data: liveBattleRow, error: liveBattleError } = await supabase
      .from("battles")
      .select("*")
      .eq("id", resolvedLiveBattleId)
      .maybeSingle();

    if (liveBattleError) {
      throw liveBattleError;
    }

    liveBattle = liveBattleRow || null;
  }

  if (liveBattle) {
    const liveParticipantIds = collectBattleParticipantUserIds(liveBattle);
    if (!liveParticipantIds.has(resolvedActorUserId)) {
      throw new Error("Only a live battle participant can match this queued video.");
    }
  }

  const metadata = getBattleMetadataPayload(sourceBattle);
  const sourceClipTitle =
    String(metadata.contenderA?.clipTitle || metadata.contenderB?.clipTitle || sourceBattle.title || "").trim() ||
    "Your video";
  const matchedTitle = String(liveBattleTitle || liveBattle?.title || "").trim() || "a TALY battle";
  const matchedSummary = `${sourceClipTitle} was matched into ${matchedTitle}.`;
  const liveMetadata = getBattleMetadataPayload(liveBattle);
  const normalizedMatchReasonSignals = normalizeQueuedMatchReasonSignals(
    matchReasonSignals.length > 0 ? matchReasonSignals : liveMetadata.matchReasonSignals || liveMetadata.queueAutoMatch?.reasons || [],
  );
  const resolvedMatchReason =
    String(matchReason || liveMetadata.matchReason || "").trim() ||
    (normalizedMatchReasonSignals.length > 0
      ? `Matched into ${matchedTitle} because ${normalizedMatchReasonSignals.join(", ")}.`
      : `Matched into ${matchedTitle}.`);
  const nextMetadata = {
    ...metadata,
    status: "matched",
    matchingState: "matched",
    queuedForMatch: false,
    matchedAt: new Date().toISOString(),
    matchedBattleId: resolvedLiveBattleId || null,
    matchedBattleTitle: matchedTitle,
    matchedAgainstName: String(matchedAgainstName || "").trim(),
    matchedBattleSummary: matchedSummary,
    matchReason: resolvedMatchReason,
    matchReasonSignals: normalizedMatchReasonSignals,
  };

  const { data: updatedBattle, error: updateError } = await supabase
    .from("battles")
    .update({
      status: "matched",
      battle_metadata: nextMetadata,
    })
    .eq("id", sourceBattle.id)
    .select("*")
    .single();

  if (updateError) {
    throw updateError;
  }

  const ownerUserId = resolveQueuedBattleOwnerUserId(updatedBattle || sourceBattle);
  const notification = await insertBattleMatchNotification({
    userId: ownerUserId,
    actorUserId: resolvedActorUserId,
    sourceBattleId: sourceBattle.id,
    liveBattleId: resolvedLiveBattleId,
    title: "Your video got a match",
    detail: `${sourceClipTitle} is now competing in ${matchedTitle}.`,
  });

  return {
    sourceBattle: updatedBattle || {
      ...sourceBattle,
      status: "matched",
      battle_metadata: nextMetadata,
    },
    notification,
  };
}

export async function deleteQueuedBattle({
  actorUserId = "",
  battleId = "",
  localBattleId = "",
} = {}) {
  const resolvedActorUserId = String(actorUserId || "").trim();

  if (!resolvedActorUserId) {
    throw new Error("An authenticated user is required to delete queued videos.");
  }

  if (!String(battleId || localBattleId || "").trim()) {
    throw new Error("A queued battle id is required.");
  }

  const supabase = getSupabaseAdminClient();
  const queuedBattle = await findBattleRowByIdOrLocalId(supabase, {
    battleId,
    localBattleId,
  });

  if (!queuedBattle) {
    return {
      deleted: false,
      battleId: String(battleId || localBattleId || "").trim(),
    };
  }

  if (!isQueuedBattleRow(queuedBattle)) {
    throw new Error("Only queued videos can be deleted from the profile queue.");
  }

  const participantIds = collectBattleParticipantUserIds(queuedBattle);
  if (!participantIds.has(resolvedActorUserId)) {
    throw new Error("Only the video owner can delete it from the queue.");
  }

  const { error: deleteError } = await supabase
    .from("battles")
    .delete()
    .eq("id", queuedBattle.id);

  if (deleteError) {
    const metadata = getBattleMetadataPayload(queuedBattle);
    const { error: archiveError } = await supabase
      .from("battles")
      .update({
        status: "archived",
        battle_metadata: {
          ...metadata,
          status: "archived",
          matchingState: "archived",
          queuedForMatch: false,
          deletedFromQueueAt: new Date().toISOString(),
          deletedFromQueueBy: resolvedActorUserId,
        },
      })
      .eq("id", queuedBattle.id);

    if (archiveError) {
      throw deleteError;
    }

    return {
      deleted: true,
      archived: true,
      battleId: queuedBattle.id,
    };
  }

  return {
    deleted: true,
    archived: false,
    battleId: queuedBattle.id,
  };
}

async function loadQueuedBattleRowsForAutoMatch(supabase, scanLimit = QUEUED_BATTLE_AUTO_MATCH_SCAN_LIMIT) {
  const limit = Math.max(2, Math.min(Number(scanLimit || QUEUED_BATTLE_AUTO_MATCH_SCAN_LIMIT), 1000));
  const rowsById = new Map();
  const mergeRows = (rows = []) => {
    rows.forEach((row) => {
      if (row?.id) {
        rowsById.set(row.id, row);
      }
    });
  };
  const readQuery = async (query) => {
    const { data, error } = await query;

    if (error) {
      if (isMissingSupabaseResource(error)) {
        return;
      }

      throw error;
    }

    mergeRows(Array.isArray(data) ? data : []);
  };

  await readQuery(
    supabase
      .from("battles")
      .select("*")
      .eq("status", "queued")
      .order("created_at", { ascending: true })
      .limit(limit),
  );

  await readQuery(
    supabase
      .from("battles")
      .select("*")
      .eq("battle_metadata->>matchingState", "queued")
      .order("created_at", { ascending: true })
      .limit(limit),
  );

  await readQuery(
    supabase
      .from("battles")
      .select("*")
      .eq("battle_metadata->>queuedForMatch", "true")
      .order("created_at", { ascending: true })
      .limit(limit),
  );

  return [...rowsById.values()].filter((row) => isQueuedBattleRow(row) && !isBlockedPublicBattleFixtureRow(row));
}

async function loadReusableBattleRowsForAutoMatch(supabase, scanLimit = QUEUED_BATTLE_AUTO_MATCH_SCAN_LIMIT) {
  const limit = Math.max(2, Math.min(Number(scanLimit || QUEUED_BATTLE_AUTO_MATCH_SCAN_LIMIT), 1000));
  const { data, error } = await supabase
    .from("battles")
    .select("*")
    .in("status", PUBLIC_BATTLE_FEED_STATUSES)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingSupabaseResource(error)) {
      return [];
    }

    throw error;
  }

  return Array.isArray(data) ? data.filter((row) => !isBlockedPublicBattleFixtureRow(row)) : [];
}

async function persistQueuedMatchLiveBattle(supabase, payload) {
  let { data, error } = await supabase
    .from("battles")
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error && /column/i.test(String(error.message || ""))) {
    ({ data, error } = await supabase
      .from("battles")
      .upsert(
        {
          id: payload.id,
          creator_id: payload.creator_id,
          title: payload.title,
          votes: payload.votes,
          status: payload.status,
          battle_metadata: payload.battle_metadata,
        },
        { onConflict: "id" },
      )
      .select("*")
      .single());
  }

  if (error) {
    throw error;
  }

  return data || payload;
}

async function markQueuedSourceBattleAutoMatched({
  supabase,
  source,
  opponent,
  liveBattle,
  matchedAt,
} = {}) {
  if (source.sourceKind === "reuse") {
    return {
      battle: source.row,
      notification: null,
      reusedExistingVideo: true,
    };
  }

  const metadata = getBattleMetadataPayload(source.row);
  const liveMetadata = getBattleMetadataPayload(liveBattle);
  const matchReasonSignals = normalizeQueuedMatchReasonSignals(
    liveMetadata.matchReasonSignals || liveMetadata.queueAutoMatch?.reasons || [],
  );
  const matchReason =
    String(liveMetadata.matchReason || "").trim() ||
    (matchReasonSignals.length > 0
      ? `Matched into ${liveBattle.title} because ${matchReasonSignals.join(", ")}.`
      : `Matched into ${liveBattle.title}.`);
  const sourceContentScan = source.contender?.contentScan && typeof source.contender.contentScan === "object"
    ? source.contender.contentScan
    : {};
  const sourceCategoryHint =
    String(source.activityProfile?.category || source.activityCategory || source.category || "").trim() ||
    String(sourceContentScan.categoryHint || "").trim();
  const sourceActivityHint =
    String(source.activityProfile?.label || source.activity || "").trim() ||
    String(sourceContentScan.activityHint || "").trim();
  const nextSourceContender = {
    ...source.contender,
    contentScan: {
      ...sourceContentScan,
      categoryHint: sourceCategoryHint,
      activityHint: sourceActivityHint,
      styleLane: sourceActivityHint || sourceContentScan.styleLane || sourceCategoryHint,
      matchActivityId: source.activityId || sourceContentScan.matchActivityId || "",
      matchActivityCategory: source.activityCategory || sourceCategoryHint || sourceContentScan.matchActivityCategory || "",
    },
  };
  const nextMetadata = {
    ...metadata,
    status: "matched",
    matchingState: "matched",
    queuedForMatch: false,
    matchedAt,
    matchedBattleId: liveBattle.id,
    matchedBattleTitle: liveBattle.title,
    matchedAgainstName: opponent.creatorName,
    matchedBattleSummary: `${source.clipTitle} is now competing against ${opponent.clipTitle}.`,
    matchedCategory: liveMetadata.matchedCategory || source.category || metadata.matchedCategory || "",
    matchedActivity: liveMetadata.matchedActivity || source.activity || metadata.matchedActivity || "",
    matchReason,
    matchReasonSignals,
    contenderA: source.side === "A" ? nextSourceContender : metadata.contenderA,
    contenderB: source.side === "B" ? nextSourceContender : metadata.contenderB,
  };

  const { data: updatedBattle, error } = await supabase
    .from("battles")
    .update({
      status: "matched",
      battle_metadata: nextMetadata,
    })
    .eq("id", source.rowId)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  const notification = await insertBattleMatchNotification({
    userId: source.ownerUserId,
    actorUserId: opponent.ownerUserId,
    sourceBattleId: source.rowId,
    liveBattleId: liveBattle.id,
    title: "Your queued video got a match",
    detail: `${source.clipTitle} is now competing against ${opponent.creatorName}.`,
  });

  return {
    battle: updatedBattle || {
      ...source.row,
      status: "matched",
      battle_metadata: nextMetadata,
    },
    notification,
  };
}

function summarizeQueuedAutoMatch(match, liveBattle = null) {
  return {
    liveBattleId: liveBattle?.id || getQueuedMatchBattleId(match.left, match.right),
    liveBattleTitle: liveBattle?.title || `${match.left.creatorName} vs ${match.right.creatorName}`,
    score: match.score,
    reasons: match.reasons,
    category: chooseQueuedMatchCategory(match.left, match.right),
    sources: [
      {
        battleId: match.left.rowId,
        localBattleId: match.left.localBattleId,
        creator: match.left.creatorName,
        ownerUserId: match.left.ownerUserId,
        category: match.left.category,
        hasVideo: Boolean(match.left.video),
      },
      {
        battleId: match.right.rowId,
        localBattleId: match.right.localBattleId,
        creator: match.right.creatorName,
        ownerUserId: match.right.ownerUserId,
        category: match.right.category,
        hasVideo: Boolean(match.right.video),
      },
    ],
  };
}

export async function autoMatchQueuedBattles({
  dryRun = false,
  limit = QUEUED_BATTLE_AUTO_MATCH_LIMIT,
  scanLimit = QUEUED_BATTLE_AUTO_MATCH_SCAN_LIMIT,
} = {}) {
  const supabase = getSupabaseAdminClient();
  const queuedRows = await loadQueuedBattleRowsForAutoMatch(supabase, scanLimit);
  const reusableRows = await loadReusableBattleRowsForAutoMatch(supabase, scanLimit);
  const { candidates, reusableCandidates, matches } = buildQueuedBattleAutoMatches(queuedRows, {
    limit,
    reusableBattleRows: reusableRows,
  });

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      queuedRowCount: queuedRows.length,
      reusableRowCount: reusableRows.length,
      queuedCandidateCount: candidates.length,
      reusableCandidateCount: reusableCandidates.length,
      matchCount: matches.length,
      matches: matches.map((match) => summarizeQueuedAutoMatch(match)),
    };
  }

  const matchedAt = new Date().toISOString();
  const created = [];

  for (const match of matches) {
    const liveBattlePayload = buildQueuedMatchBattlePayload(match, matchedAt);
    const liveBattle = await persistQueuedMatchLiveBattle(supabase, liveBattlePayload);
    const [leftSource, rightSource] = await Promise.all([
      markQueuedSourceBattleAutoMatched({
        supabase,
        source: match.left,
        opponent: match.right,
        liveBattle,
        matchedAt,
      }),
      markQueuedSourceBattleAutoMatched({
        supabase,
        source: match.right,
        opponent: match.left,
        liveBattle,
        matchedAt,
      }),
    ]);

    created.push({
      ...summarizeQueuedAutoMatch(match, liveBattle),
      sourceBattles: [leftSource.battle, rightSource.battle],
      notifications: [leftSource.notification, rightSource.notification].filter(Boolean),
    });
  }

  return {
    ok: true,
    dryRun: false,
    queuedRowCount: queuedRows.length,
    reusableRowCount: reusableRows.length,
    queuedCandidateCount: candidates.length,
    reusableCandidateCount: reusableCandidates.length,
    matchCount: created.length,
    matches: created,
  };
}

export async function createPayoutRow({
  userId,
  amount = 0,
  status = "pending",
} = {}) {
  const supabase = getSupabaseAdminClient();
  const insertPayload = {
    id: createUuid(),
    user_id: String(userId || "").trim() || null,
    amount: roundUsd(amount),
    status: String(status || "").trim() || "pending",
    created_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("payouts")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data || insertPayload;
}

export async function updatePayoutStatus(payoutId, status) {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("payouts")
    .update({ status: String(status || "").trim() || "pending" })
    .eq("id", payoutId)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data || null;
}

export async function countGiftTransactionsForUser(userId) {
  const supabase = getSupabaseAdminClient();
  const { count, error } = await supabase
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("type", "gift");

  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  return Number(count || 0);
}

export async function syncCreatorEarningsAppState(userId, userRow = null) {
  const resolvedUser = userRow || (await ensureEconomyUserRow(userId));
  const giftCount = await countGiftTransactionsForUser(userId);

  await upsertUserAppStateAdmin(userId, {
    creatorEarnings: buildCreatorEarningsStateFromUser(resolvedUser, giftCount),
  });
}

export async function applyCoinPurchase({
  userId,
  email = "",
  coins,
  amountUsd,
} = {}) {
  const currentUser = await ensureEconomyUserRow(userId, {
    email,
  });
  const creditedCoins = sanitizeInt(coins);
  const nextUser = await ensureEconomyUserRow(userId, {
    email: email || currentUser?.email || "",
    coins_balance: sanitizeInt(currentUser?.coins_balance) + creditedCoins,
    coin_balance_increase_reason: "purchase",
    earnings_balance: roundUsd(currentUser?.earnings_balance),
    earnings_locked: roundUsd(currentUser?.earnings_locked),
    total_coins_received: sanitizeInt(currentUser?.total_coins_received),
    stripe_account_id: currentUser?.stripe_account_id || "",
  });

  const transaction = await insertEconomyTransaction({
    userId,
    type: "purchase",
    coins: creditedCoins,
    amountUsd,
    status: "completed",
  });

  return {
    user: nextUser,
    transaction,
  };
}

export async function applyGiftTransfer({
  senderUserId,
  creatorUserId,
  coins,
  battleId = "",
} = {}) {
  const spendCoins = sanitizeInt(coins);
  if (!senderUserId || !creatorUserId || spendCoins <= 0) {
    throw new Error("A sender, creator, and positive coin amount are required.");
  }

  const supabase = getSupabaseAdminClient();
  const resolvedBattleId = String(battleId || "").trim();
  const senderAppState = await loadUserAppStateAdmin(senderUserId);
  const senderWalletBeforeGift = sanitizeCoinWalletState(senderAppState?.coin_wallet);
  if (senderWalletBeforeGift.balance < spendCoins) {
    throw new Error("Insufficient coin balance.");
  }

  const { data: rpcResult, error: rpcError } = await supabase.rpc("taly_apply_gift_transfer", {
    p_sender_user_id: String(senderUserId || "").trim(),
    p_creator_user_id: String(creatorUserId || "").trim(),
    p_battle_id: resolvedBattleId || null,
    p_coins: spendCoins,
  });

  if (!rpcError && rpcResult && typeof rpcResult === "object") {
    const sender = rpcResult.sender || null;
    const creator = rpcResult.creator || null;
    let senderWallet = senderWalletBeforeGift;
    if (sender?.id) {
      senderWallet = await syncCoinWalletBalance(senderUserId, sender, { spentCoins: spendCoins });
    }
    if (creator?.id) {
      await syncCreatorEarningsAppState(creatorUserId, creator);
    }

    return {
      sender,
      senderWallet,
      creator,
      gift: rpcResult.gift || null,
      battle: rpcResult.battle || null,
      transaction: rpcResult.transaction || null,
      earningsUsd: coinsToUsd(spendCoins),
    };
  }

  if (rpcError && !isMissingSupabaseResource(rpcError)) {
    throw rpcError;
  }

  const sender = await ensureEconomyUserRow(senderUserId);
  if (sanitizeInt(sender?.coins_balance) < spendCoins) {
    throw new Error("Insufficient coin balance.");
  }

  const creator = await ensureEconomyUserRow(creatorUserId);
  const earningsUsd = coinsToUsd(spendCoins);
  const nextSender = await ensureEconomyUserRow(senderUserId, {
    email: sender?.email || "",
    coins_balance: sanitizeInt(sender?.coins_balance) - spendCoins,
    earnings_balance: roundUsd(sender?.earnings_balance),
    earnings_locked: roundUsd(sender?.earnings_locked),
    total_coins_received: sanitizeInt(sender?.total_coins_received),
    stripe_account_id: sender?.stripe_account_id || "",
  });
  const nextCreator = await ensureEconomyUserRow(creatorUserId, {
    email: creator?.email || "",
    coins_balance: sanitizeInt(creator?.coins_balance),
    earnings_balance: roundUsd(creator?.earnings_balance),
    earnings_locked: roundUsd(creator?.earnings_locked) + earningsUsd,
    total_coins_received: sanitizeInt(creator?.total_coins_received) + spendCoins,
    stripe_account_id: creator?.stripe_account_id || "",
  });

  const gift = await createGiftRow({
    senderId: senderUserId,
    receiverId: creatorUserId,
    coins: spendCoins,
    battleId,
  });

  let updatedBattle = null;
  if (resolvedBattleId) {
    const { data: existingBattle, error: existingBattleError } = await supabase
      .from("battles")
      .select("*")
      .eq("id", resolvedBattleId)
      .maybeSingle();

    if (existingBattleError) {
      throw existingBattleError;
    }

    if (existingBattle) {
      const receiverId = String(creatorUserId || "").trim();
      const creatorAId = String(existingBattle.creator_a_id || "").trim();
      const creatorBId = String(existingBattle.creator_b_id || "").trim();
      const nextCoinsA = receiverId && receiverId === creatorAId
        ? sanitizeInt(existingBattle.coins_a) + spendCoins
        : sanitizeInt(existingBattle.coins_a);
      const nextCoinsB = receiverId && receiverId === creatorBId
        ? sanitizeInt(existingBattle.coins_b) + spendCoins
        : sanitizeInt(existingBattle.coins_b);

      const { data: battleUpdate, error: battleUpdateError } = await supabase
        .from("battles")
        .update({
          coins_a: nextCoinsA,
          coins_b: nextCoinsB,
          gifts: nextCoinsA + nextCoinsB,
        })
        .eq("id", resolvedBattleId)
        .select("*")
        .single();

      if (battleUpdateError) {
        throw battleUpdateError;
      }

      updatedBattle = battleUpdate || null;
    }
  }

  const transaction = await insertEconomyTransaction({
    userId: creatorUserId,
    type: "gift",
    coins: spendCoins,
    amountUsd: earningsUsd,
    status: "locked",
  });

  await syncCreatorEarningsAppState(creatorUserId, nextCreator);
  const senderWallet = await syncCoinWalletBalance(senderUserId, nextSender, { spentCoins: spendCoins });

  return {
    sender: nextSender,
    senderWallet,
    creator: nextCreator,
    gift,
    battle: updatedBattle,
    transaction,
    earningsUsd,
  };
}

export async function unlockMaturedEarnings() {
  const supabase = getSupabaseAdminClient();
  const thresholdDate = new Date(Date.now() - EARNINGS_HOLD_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .in("type", ["gift", "battle_bonus"])
    .eq("status", "locked")
    .lte("created_at", thresholdDate);

  if (error && !isMissingSupabaseResource(error)) {
    throw error;
  }

  const rows = Array.isArray(data) ? data : [];
  const grouped = new Map();

  rows.forEach((row) => {
    const userId = String(row.user_id || "").trim();
    if (!userId) {
      return;
    }

    const existing = grouped.get(userId) || {
      amount: 0,
      ids: [],
    };
    existing.amount = roundUsd(existing.amount + Number(row.amount_usd || 0));
    existing.ids.push(row.id);
    grouped.set(userId, existing);
  });

  for (const [userId, bucket] of grouped.entries()) {
    const user = await ensureEconomyUserRow(userId);
    const nextLocked = Math.max(0, roundUsd(Number(user.earnings_locked || 0) - bucket.amount));
    const nextAvailable = roundUsd(Number(user.earnings_balance || 0) + bucket.amount);
    const nextUser = await ensureEconomyUserRow(userId, {
      email: user?.email || "",
      coins_balance: sanitizeInt(user?.coins_balance),
      earnings_balance: nextAvailable,
      earnings_locked: nextLocked,
      total_coins_received: sanitizeInt(user?.total_coins_received),
      stripe_account_id: user?.stripe_account_id || "",
    });

    const { error: updateError } = await supabase
      .from("transactions")
      .update({ status: "available" })
      .in("id", bucket.ids);

    if (updateError) {
      throw updateError;
    }

    await syncCreatorEarningsAppState(userId, nextUser);
  }

  return {
    processedUsers: grouped.size,
    processedTransactions: rows.length,
  };
}

export async function saveStripeAccountForUser(userId, stripeAccountId) {
  const user = await ensureEconomyUserRow(userId);
  return await ensureEconomyUserRow(userId, {
    email: user?.email || "",
    coins_balance: sanitizeInt(user?.coins_balance),
    earnings_balance: roundUsd(user?.earnings_balance),
    earnings_locked: roundUsd(user?.earnings_locked),
    total_coins_received: sanitizeInt(user?.total_coins_received),
    stripe_account_id: String(stripeAccountId || "").trim(),
  });
}

export async function requestCashOut(userId) {
  const stripe = getStripeClient();
  const user = await ensureEconomyUserRow(userId);
  const availableAmount = roundUsd(user?.earnings_balance);
  const stripeAccountId = String(user?.stripe_account_id || "").trim();

  if (availableAmount < CASH_OUT_MINIMUM_USD) {
    return {
      eligible: false,
      reason: "minimum_not_reached",
      amount: availableAmount,
    };
  }

  if (!stripeAccountId) {
    throw new Error("Stripe payout setup is required before cash out.");
  }

  const payout = await createPayoutRow({
    userId,
    amount: availableAmount,
    status: "pending",
  });

  try {
    const transfer = await stripe.transfers.create({
      amount: Math.round(availableAmount * 100),
      currency: "usd",
      destination: stripeAccountId,
      metadata: {
        taly_user_id: userId,
        taly_payout_id: payout.id,
      },
    });

    const nextUser = await ensureEconomyUserRow(userId, {
      email: user?.email || "",
      coins_balance: sanitizeInt(user?.coins_balance),
      earnings_balance: 0,
      earnings_locked: roundUsd(user?.earnings_locked),
      total_coins_received: sanitizeInt(user?.total_coins_received),
      stripe_account_id: stripeAccountId,
    });

    await updatePayoutStatus(payout.id, "paid");
    const transaction = await insertEconomyTransaction({
      userId,
      type: "payout",
      coins: 0,
      amountUsd: availableAmount,
      status: "paid",
    });

    await syncCreatorEarningsAppState(userId, nextUser);

    return {
      eligible: true,
      payoutId: payout.id,
      transferId: transfer.id,
      amount: availableAmount,
      transaction,
    };
  } catch (error) {
    await updatePayoutStatus(payout.id, "failed");
    await insertEconomyTransaction({
      userId,
      type: "payout",
      coins: 0,
      amountUsd: availableAmount,
      status: "failed",
    });
    throw error;
  }
}

export async function getGrowthSummary(userId) {
  const supabase = getSupabaseAdminClient();
  const user = await ensureEconomyUserRow(userId);
  const appStateRow = await loadUserAppStateAdmin(userId);
  const coinWallet = sanitizeCoinWalletState(appStateRow?.coin_wallet);
  const referralCode =
    String(user?.referral_code || "").trim() ||
    buildReferralCode(userId, user?.email || user?.username || user?.display_name || "");
  const { data: completedReferrals, error: completedReferralError } = await supabase
    .from("referrals")
    .select("id", { count: "exact" })
    .eq("inviter_id", userId)
    .eq("status", "completed");

  if (completedReferralError && !isMissingSupabaseResource(completedReferralError)) {
    throw completedReferralError;
  }

  const { data: streakRow, error: streakError } = await supabase
    .from("streaks")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (streakError && !isMissingSupabaseResource(streakError)) {
    throw streakError;
  }

  return {
    referralCode,
    currentStreak: sanitizeInt(streakRow?.current_streak),
    lastActiveDate: typeof streakRow?.last_active_date === "string" ? streakRow.last_active_date : "",
    totalReferralCount: Number(completedReferrals?.length || 0),
    totalCoinsEarned: 0,
    boosted: Boolean(user?.boosted),
    coinBalance: coinWallet.balance,
  };
}

export async function processGrowthBoot(userId, {
  email = "",
  referralCode = "",
  pendingReferralCode = "",
  deviceFingerprint = "",
} = {}) {
  const supabase = getSupabaseAdminClient();
  const resolvedReferralCode = String(referralCode || "").trim() || buildReferralCode(userId, email || userId);
  const resolvedDeviceFingerprint = String(deviceFingerprint || "").trim() || null;
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

  const currentUser = await ensureEconomyUserRow(userId, {
    email: normalizedEmail,
  });

  const nextUserPayload = {
    ...currentUser,
    email: normalizedEmail || currentUser?.email || null,
    referral_code: resolvedReferralCode,
    device_fingerprint: resolvedDeviceFingerprint || currentUser?.device_fingerprint || null,
    boosted: Boolean(currentUser?.boosted),
  };

  const { data: syncedUser, error: syncedUserError } = await supabase
    .from("users")
    .upsert(nextUserPayload, { onConflict: "id" })
    .select("*")
    .single();

  if (syncedUserError && !isMissingSupabaseResource(syncedUserError)) {
    throw syncedUserError;
  }

  const activeUser = syncedUser || { ...currentUser, ...nextUserPayload };
  const normalizedPendingReferralCode = String(pendingReferralCode || "").trim().toLowerCase();

  if (normalizedPendingReferralCode && normalizedPendingReferralCode !== String(activeUser?.referral_code || "").trim().toLowerCase()) {
    const { data: inviterUser, error: inviterUserError } = await supabase
      .from("users")
      .select("*")
      .eq("referral_code", normalizedPendingReferralCode)
      .maybeSingle();

    if (inviterUserError && !isMissingSupabaseResource(inviterUserError)) {
      throw inviterUserError;
    }

    if (inviterUser?.id && inviterUser.id !== userId) {
      const { data: existingReferral, error: existingReferralError } = await supabase
        .from("referrals")
        .select("*")
        .eq("invited_id", userId)
        .maybeSingle();

      if (existingReferralError && !isMissingSupabaseResource(existingReferralError)) {
        throw existingReferralError;
      }

      if (!existingReferral?.id) {
        const { error: referralInsertError } = await supabase
          .from("referrals")
          .insert({
            id: createUuid(),
            inviter_id: inviterUser.id,
            invited_id: userId,
            status: "pending",
            created_at: new Date().toISOString(),
          });

        if (referralInsertError) {
          throw referralInsertError;
        }
      }
    }
  }

  const today = getTodayDateLabel();
  const yesterday = getYesterdayDateLabel();
  const { data: streakRow, error: streakError } = await supabase
    .from("streaks")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (streakError && !isMissingSupabaseResource(streakError)) {
    throw streakError;
  }

  let nextStreak = sanitizeInt(streakRow?.current_streak);
  const lastActiveDate = typeof streakRow?.last_active_date === "string" ? streakRow.last_active_date : "";

  if (lastActiveDate !== today) {
    nextStreak = lastActiveDate === yesterday ? nextStreak + 1 : 1;

    const { error: streakUpsertError } = await supabase
      .from("streaks")
      .upsert({
        user_id: userId,
        current_streak: nextStreak,
        last_active_date: today,
      }, { onConflict: "user_id" });

    if (streakUpsertError) {
      throw streakUpsertError;
    }
  }

  const summary = await getGrowthSummary(userId);

  return {
    summary,
  };
}

export async function completeReferralActivity(userId, {
  activityType = "",
} = {}) {
  const supabase = getSupabaseAdminClient();
  const { data: referralRow, error: referralError } = await supabase
    .from("referrals")
    .select("*")
    .eq("invited_id", userId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (referralError && !isMissingSupabaseResource(referralError)) {
    throw referralError;
  }

  if (!referralRow?.id) {
    return {
      completed: false,
      summary: await getGrowthSummary(userId),
    };
  }

  const { error: referralUpdateError } = await supabase
    .from("referrals")
    .update({
      status: "completed",
      completed_at: new Date().toISOString(),
      completed_activity_type: String(activityType || "").trim() || "activity",
    })
    .eq("id", referralRow.id);

  if (referralUpdateError) {
    throw referralUpdateError;
  }

  const { count: inviterCompletedCount, error: inviterCompletedCountError } = await supabase
    .from("referrals")
    .select("id", { count: "exact", head: true })
    .eq("inviter_id", referralRow.inviter_id)
    .eq("status", "completed");

  if (inviterCompletedCountError && !isMissingSupabaseResource(inviterCompletedCountError)) {
    throw inviterCompletedCountError;
  }

  if (Number(inviterCompletedCount || 0) >= 5) {
    const inviterUser = await ensureEconomyUserRow(referralRow.inviter_id);
    await supabase
      .from("users")
      .update({
        boosted: true,
      })
      .eq("id", referralRow.inviter_id);
    await syncCoinWalletBalance(referralRow.inviter_id, inviterUser);
  }

  return {
    completed: true,
    summary: await getGrowthSummary(userId),
  };
}
