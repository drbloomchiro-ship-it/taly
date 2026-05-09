import { buildTalySiteUrl } from "./siteConfig.js";

const TALY_DEEP_LINK_BASE_URL = "taly://";

function normalizePathname(pathname = "/") {
  if (!pathname) {
    return "/";
  }

  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }

  return pathname;
}

function buildSearch(query = {}) {
  const params = new URLSearchParams();

  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") {
      return;
    }

    params.set(key, String(value));
  });

  const search = params.toString();
  return search ? `?${search}` : "";
}

function safeDecodeURIComponent(value = "") {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function normalizeShareVariant(variant = "share") {
  return variant === "challenge" ? "challenge" : "share";
}

function buildDefaultBattleMediaId(battleId = "", side = "A") {
  return battleId ? `${battleId}-${side === "B" ? "B" : "A"}-media` : "";
}

function shouldIncludeBattleMediaQuery(route) {
  return Boolean(route.mediaId && route.mediaId !== buildDefaultBattleMediaId(route.battleId, route.side));
}

function readRouteSegment(pathname = "", prefix = "") {
  if (!pathname.startsWith(prefix)) {
    return "";
  }

  return safeDecodeURIComponent(pathname.slice(prefix.length).split("/")[0] || "").trim();
}

export function buildTalyPublicUrl(pathname = "/", query = {}) {
  return buildTalySiteUrl(pathname, query);
}

export function buildTalyDeepLink(pathname = "/", query = {}) {
  const normalizedPath = pathname.startsWith("/") ? pathname.slice(1) : pathname;
  return `${TALY_DEEP_LINK_BASE_URL}${normalizedPath}${buildSearch(query)}`;
}

export function deriveBattleVideoRoute(mediaId = "", battleId = "", side = "") {
  const mediaMatch = String(mediaId || "").match(/^(.*)-([AB])-media$/);
  const resolvedBattleId = battleId || mediaMatch?.[1] || "";
  const resolvedSide = side === "B" || mediaMatch?.[2] === "B" ? "B" : "A";

  return {
    mediaId: mediaId || (resolvedBattleId ? `${resolvedBattleId}-${resolvedSide}-media` : ""),
    battleId: resolvedBattleId,
    side: resolvedSide,
  };
}

export function buildCanonicalVideoUrl({ mediaId = "", battleId = "", side = "" }) {
  const route = deriveBattleVideoRoute(mediaId, battleId, side);

  return buildTalyPublicUrl(`/videos/${encodeURIComponent(route.mediaId)}`, {
    battle: route.battleId,
    side: route.side,
  });
}

export function buildCanonicalBattleUrl({
  mediaId = "",
  battleId = "",
  side = "",
  variant = "share",
  challenger = "",
}) {
  const route = deriveBattleVideoRoute(mediaId, battleId, side);
  const normalizedVariant = normalizeShareVariant(variant);

  if (!route.battleId) {
    return buildCanonicalVideoUrl(route);
  }

  const query = {
    side: route.side,
  };

  if (shouldIncludeBattleMediaQuery(route)) {
    query.video = route.mediaId;
  }

  if (normalizedVariant === "challenge") {
    query.variant = normalizedVariant;

    if (challenger) {
      query.challenger = challenger;
    }
  }

  return buildTalyPublicUrl(`/battles/${encodeURIComponent(route.battleId)}`, query);
}

export function buildCompactShareUrlLabel(url = "") {
  try {
    const parsedUrl = new URL(url);
    return parsedUrl.hostname.replace(/^www\./i, "");
  } catch {
    return "talyvote.com";
  }
}

function appendUrlToShareText(text = "", url = "") {
  const normalizedText = String(text || "").trim();
  const normalizedUrl = String(url || "").trim();

  return [normalizedText, normalizedUrl].filter(Boolean).join(" ");
}

function trimTerminalPunctuation(value = "") {
  return String(value || "").trim().replace(/[.!?]+$/g, "");
}

function stripShareUrlFromText(text = "", url = "") {
  const normalizedText = String(text || "").trim();
  const normalizedUrl = String(url || "").trim();

  if (!normalizedText || !normalizedUrl) {
    return normalizedText;
  }

  return normalizedText
    .split(normalizedUrl)
    .join("")
    .replace(/\s+([.,!?;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function buildNativeShareData(sharePayload) {
  const text = stripShareUrlFromText(sharePayload.text, sharePayload.url);
  const shareData = {
    title: sharePayload.title,
    url: sharePayload.url,
  };

  if (text) {
    shareData.text = text;
  }

  return shareData;
}

export function parseVideoShareLocation(pathname = "/", search = "") {
  const normalizedPath = normalizePathname(pathname);
  const params = new URLSearchParams(search || "");

  if (normalizedPath.startsWith("/videos/")) {
    const rawMediaId = readRouteSegment(normalizedPath, "/videos/");
    const derivedRoute = deriveBattleVideoRoute(rawMediaId, params.get("battle") || "", params.get("side") || "");

    if (!derivedRoute.mediaId || !derivedRoute.battleId) {
      return null;
    }

    return {
      routeKey: "video",
      mediaId: derivedRoute.mediaId,
      battleId: derivedRoute.battleId,
      side: derivedRoute.side,
      variant: normalizeShareVariant(params.get("variant") || ""),
      challenger: params.get("challenger") || "",
    };
  }

  if (!normalizedPath.startsWith("/battles/")) {
    return null;
  }

  const rawBattleId = readRouteSegment(normalizedPath, "/battles/");
  const rawMediaId = params.get("video") || params.get("media") || "";
  const derivedRoute = deriveBattleVideoRoute(rawMediaId, rawBattleId, params.get("side") || "");

  if (!derivedRoute.mediaId || !derivedRoute.battleId) {
    return null;
  }

  return {
    routeKey: "battle",
    mediaId: derivedRoute.mediaId,
    battleId: derivedRoute.battleId,
    side: derivedRoute.side,
    variant: normalizeShareVariant(params.get("variant") || ""),
    challenger: params.get("challenger") || "",
  };
}

export function buildVideoSharePayload({
  mediaId = "",
  battleId = "",
  side = "",
  battleTitle = "",
  videoTitle = "",
  caption = "",
  creatorHandle = "",
  creatorId = "",
  creatorName = "",
  pageSurface = "",
  userId = "",
  variant = "share",
  previewImageUrl = "",
  previewImageAlt = "",
}) {
  const route = deriveBattleVideoRoute(mediaId, battleId, side);
  const normalizedVariant = normalizeShareVariant(variant);
  const normalizedChallenger = String(creatorName || creatorHandle || "").trim();
  const canonicalUrl = buildCanonicalBattleUrl({
    ...route,
    variant: normalizedVariant,
    challenger: normalizedChallenger,
  });
  const legacyVideoUrl = buildCanonicalVideoUrl(route);
  const creatorTag = creatorHandle
    ? creatorHandle.startsWith("@")
      ? creatorHandle
      : `@${creatorHandle}`
    : "";
  const shareLabel = videoTitle || caption || battleTitle || "this battle";
  const shareLabelWithAttribution = creatorTag ? trimTerminalPunctuation(shareLabel) : shareLabel;
  const challengeLabelWithAttribution = creatorTag
    ? trimTerminalPunctuation(battleTitle || shareLabel)
    : battleTitle || shareLabel;
  const shareText =
    normalizedVariant === "challenge"
      ? `I challenged you to this TALY battle: ${challengeLabelWithAttribution}${creatorTag ? ` featuring ${creatorTag}` : ""}. Vote and see who wins.`
      : `Watch this battle on TALY: ${shareLabelWithAttribution}${creatorTag ? ` by ${creatorTag}` : ""}.`;
  const deepLinkUrl = buildTalyDeepLink(`/battles/${route.battleId}`, {
    side: route.side,
    video: route.mediaId,
    variant: normalizedVariant,
    challenger: normalizedChallenger,
  });
  const shareUrl = canonicalUrl;

  return {
    mediaId: route.mediaId,
    battleId: route.battleId,
    side: route.side,
    url: shareUrl,
    deepLinkUrl,
    title: normalizedVariant === "challenge" ? `Challenge a friend on ${battleTitle || "TALY"}` : battleTitle || shareLabel,
    text: shareText,
    previewTitle: normalizedVariant === "challenge" ? `Challenge a friend: ${shareLabel}` : shareLabel,
    previewCreator: creatorName || creatorTag,
    displayUrl: buildCompactShareUrlLabel(shareUrl),
    creatorId,
    creatorHandle: creatorTag,
    creatorName,
    pageSurface,
    userId,
    variant: normalizedVariant,
    challenger: normalizedChallenger,
    canonicalUrl,
    legacyVideoUrl,
    previewImageUrl,
    previewImageAlt,
  };
}

export function buildFallbackShareLinks(sharePayload) {
  const shareText = `${sharePayload.text}`;
  const shareTextWithUrl = appendUrlToShareText(sharePayload.text, sharePayload.url);
  const encodedUrl = encodeURIComponent(sharePayload.url);
  const encodedText = encodeURIComponent(shareText);
  const encodedTextWithUrl = encodeURIComponent(shareTextWithUrl);

  return {
    x: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    whatsapp: `https://wa.me/?text=${encodedTextWithUrl}`,
  };
}

export function canUseNativeShare(sharePayload) {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return false;
  }

  const shareData = buildNativeShareData(sharePayload);

  if (typeof navigator.canShare !== "function") {
    return true;
  }

  try {
    return navigator.canShare(shareData);
  } catch {
    return false;
  }
}

export async function attemptNativeShare(sharePayload) {
  if (!canUseNativeShare(sharePayload)) {
    return { status: "unavailable" };
  }

  try {
    await navigator.share(buildNativeShareData(sharePayload));

    return { status: "success" };
  } catch (error) {
    if (error?.name === "AbortError") {
      return { status: "cancelled", error };
    }

    return { status: "failed", error };
  }
}

export async function copyShareLinkToClipboard(url) {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {}
  }

  if (typeof document === "undefined") {
    return false;
  }

  try {
    const textArea = document.createElement("textarea");
    textArea.value = url;
    textArea.setAttribute("readonly", "");
    textArea.style.position = "fixed";
    textArea.style.opacity = "0";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(textArea);
    return copied;
  } catch {
    return false;
  }
}
