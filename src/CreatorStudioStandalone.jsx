import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeDollarSign,
  Ban,
  BarChart3,
  Bell,
  Bot,
  Bookmark,
  Bug,
  Check,
  ChevronUp,
  CircleHelp,
  Columns2,
  Crown,
  Crop,
  Download,
  Grid2X2,
  FileText,
  Gavel,
  Gem,
  ImagePlus,
  Languages,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Minus,
  Monitor,
  MoveUp,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCcw,
  Redo2,
  Scissors,
  Search,
  Send,
  Home,
  MessageCircle,
  SlidersHorizontal,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trash2,
  Trophy,
  Type,
  Undo2,
  User,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  Waves,
  X,
  Zap,
  ZoomIn,
} from "lucide-react";
import "./index.css";
import "./creatorStudioStandalone.css";
import SharedTalyHeader from "./SharedTalyHeader";
import { openBugReportFlow } from "./internalDiagnostics";
import { getSupabaseClient, signOutSupabaseSession } from "./supabaseClient";
import { loadPublicProfiles } from "../lib/publicProfilesClient";
import {
  MAX_TALY_VIDEO_DURATION_SECONDS,
  readVideoFileDuration,
} from "./videoDurationPolicy";
import {
  saveStudioBattleDraftFile,
  TALY_BATTLE_DRAFT_STORAGE_KEY,
} from "./studioBattleDraftMedia";

const TALY_ICON_SRC = "/brand/taly-icon.svg";
const TALY_HEADER_AVATAR_SRC = "/brand/taly-icon.svg";
const TALY_PREVIEW_AUTH_KEY = "taly-auth-v1";
const TALY_PREVIEW_ACCOUNT_KEY = "taly-preview-account-v1";
const TALY_CREATOR_PROFILE_KEY = "taly-creator-profile-v1";
const VIDEO_FILE_EXTENSION_RE = /\.(mp4|mov|qt|m4v|webm|avi|mkv|mpeg|mpg|m2v|3gp|3g2|wmv|mxf)$/i;
const VIDEO_INPUT_ACCEPT = "video/*,video/mp4,video/quicktime,video/x-quicktime,video/x-m4v,video/webm,video/3gpp,video/3gpp2,.mp4,.mov,.qt,.m4v,.webm,.3gp,.3g2";
const MAX_TIMELINE_ROWS = 10;
const VIDEO_TIMELINE_CLIP_AREA_PERCENT = 92;
const BETWEEN_VIDEO_TRANSITION_WIDTH_PERCENT = 4;
const STUDIO_BATTLE_SUBMISSIONS_STORAGE_KEY = "taly-creator-studio-battle-submissions-v1";
const TALY_BATTLE_DRAFT_KEY = TALY_BATTLE_DRAFT_STORAGE_KEY;
const TALY_ENTER_BATTLE_ROUTE = "/enter-battle";
const BATTLE_BLOCKED_ZONES = [
  { left: 78, top: 0, right: 100, bottom: 72 },
  { left: 0, top: 76, right: 100, bottom: 100 },
];

const asCssProperties = (style) => /** @type {React.CSSProperties} */ (style);

const studioFooterProgramItems = [
  { icon: TrendingUp, label: "Advertising", href: "/advertising" },
];

const studioFooterPolicyItems = [
  { icon: CircleHelp, label: "Help", href: "/help" },
  { icon: ShieldCheck, label: "Trust & Safety", href: "/safety" },
  { icon: FileText, label: "Terms", href: "/terms" },
  { icon: Lock, label: "Privacy Policy", href: "/privacy" },
  { icon: Monitor, label: "Accessibility", href: "/accessibility" },
  { icon: ShieldCheck, label: "Privacy Center", href: "/privacy-center" },
  { icon: User, label: "Community Guidelines", href: "/community-guidelines" },
  { icon: Gavel, label: "Copyright", href: "/copyright" },
  { icon: BadgeDollarSign, label: "Law Enforcement Guidelines", href: "/law-enforcement" },
];

const studioFooterCopyrightLine = "© 2026 TALY. All rights reserved.";
const studioFooterOperatorLine = "TALY is operated by Talix Labs LLC.";

const filterPreviewImageSource = "/effects/filter-preview-color-burst.jpeg";

const effectPreviewImageSources = [
  "/effects/filter-preview-color-burst.jpeg",
];

const effectOverlayVideos = {
  "Chromatic Rush": "/effects/effect-chromatic-rush.mp4",
  "Prism Surge": "/effects/effect-prism-surge.mp4",
  "Velocity Streak": "/effects/effect-velocity-streak.mp4",
  "Glass Pop": "/effects/effect-glass-pop.mp4",
  "Aura Snap": "/effects/effect-aura-snap.mp4",
  "Neon Sweep": "/effects/effect-neon-sweep.mp4",
  "Beat Flash": "/effects/effect-beat-flash.mp4",
  "Luma Bloom": "/effects/effect-luma-bloom.mp4",
  "Split Glitch": "/effects/effect-split-glitch.mp4",
  "Orbit Flare": "/effects/effect-orbit-flare.mp4",
  "Soft Pulse": "/effects/effect-soft-pulse.mp4",
  "Lens Kick": "/effects/effect-lens-kick.mp4",
  "Hype Shimmer": "/effects/effect-hype-shimmer.mp4",
  "Micro Burst": "/effects/effect-micro-burst.mp4",
  "Dream Shift": "/effects/effect-dream-shift.mp4",
  "Flash Frame": "/effects/effect-flash-frame.mp4",
  "Portal Glow": "/effects/effect-portal-glow.mp4",
  "Chrome Flicker": "/effects/effect-chrome-flicker.mp4",
  "Light Leak": "/effects/effect-light-leak.mp4",
  "Cinematic Spark": "/effects/effect-cinematic-spark.mp4",
};

const filterPresets = [
  { id: "original", label: "Original", filter: "none", vibe: "Raw" },
  { id: "clean", label: "Clean", filter: "brightness(1.07) contrast(1.12) saturate(1.08)", vibe: "Natural" },
  { id: "balanced", label: "Balanced", filter: "brightness(1.06) contrast(1.14) saturate(1.14)", vibe: "Creator" },
  { id: "crisp", label: "Crisp", filter: "brightness(1.06) contrast(1.26) saturate(1.16)", vibe: "HD" },
  { id: "studio-pro", label: "Studio Pro", filter: "brightness(1.08) contrast(1.18) saturate(1.12)", vibe: "Premium" },
  { id: "skin-soft", label: "Skin Soft", filter: "brightness(1.12) contrast(1.04) saturate(1.1) sepia(0.06) hue-rotate(-6deg)", vibe: "Beauty" },
  { id: "clear-face", label: "Clear Face", filter: "brightness(1.1) contrast(1.16) saturate(1.1)", vibe: "Portrait" },
  { id: "creator-glow", label: "Creator Glow", filter: "brightness(1.15) contrast(1.08) saturate(1.22) hue-rotate(4deg)", vibe: "Glow" },
  { id: "soft-luxe", label: "Soft Luxe", filter: "brightness(1.14) contrast(1.02) saturate(1.12) sepia(0.08)", vibe: "Luxe" },
  { id: "orange-blue", label: "Orange Blue", filter: "brightness(1.05) contrast(1.28) saturate(1.3) sepia(0.06) hue-rotate(-10deg)", vibe: "Cinematic" },
  { id: "golden-hour", label: "Golden Hour", filter: "brightness(1.12) contrast(1.18) saturate(1.24) sepia(0.2) hue-rotate(-10deg)", vibe: "Sunset" },
  { id: "teal-cinema", label: "Teal Cinema", filter: "brightness(1.04) contrast(1.24) saturate(1.22) hue-rotate(14deg)", vibe: "Cinematic" },
  { id: "moody-depth", label: "Moody Depth", filter: "brightness(0.96) contrast(1.34) saturate(1.14) hue-rotate(10deg)", vibe: "Depth" },
  { id: "night-shift", label: "Night Shift", filter: "brightness(0.92) contrast(1.36) saturate(1.26) hue-rotate(16deg)", vibe: "Night" },
  { id: "chrome", label: "Chrome", filter: "brightness(1.06) contrast(1.34) saturate(0.92) hue-rotate(8deg)", vibe: "Sharp" },
  { id: "frost", label: "Frost", filter: "brightness(1.12) contrast(1.16) saturate(0.98) hue-rotate(20deg)", vibe: "Icy" },
  { id: "ocean-air", label: "Ocean Air", filter: "brightness(1.13) contrast(1.1) saturate(1.18) hue-rotate(18deg)", vibe: "Ocean" },
  { id: "hype", label: "Hype", filter: "brightness(1.08) contrast(1.3) saturate(1.5) hue-rotate(-6deg)", vibe: "Viral" },
  { id: "signal", label: "Signal", filter: "brightness(1.05) contrast(1.34) saturate(1.44) hue-rotate(-3deg)", vibe: "Trending" },
  { id: "rush", label: "Rush", filter: "brightness(1.03) contrast(1.3) saturate(1.34) hue-rotate(-14deg)", vibe: "Fast" },
  { id: "blue-pop", label: "Blue Pop", filter: "brightness(1.04) contrast(1.24) saturate(1.32) hue-rotate(14deg)", vibe: "Viral" },
  { id: "spring-splash", label: "Spring Splash", filter: "brightness(1.12) contrast(1.12) saturate(1.4) hue-rotate(8deg)", vibe: "Color pop" },
  { id: "vivid-spring", label: "Vivid Spring", filter: "brightness(1.1) contrast(1.18) saturate(1.46) hue-rotate(6deg)", vibe: "Vivid" },
  { id: "fresh", label: "Fresh", filter: "brightness(1.11) contrast(1.1) saturate(1.26) hue-rotate(12deg)", vibe: "Clean" },
  { id: "daily-pop", label: "Daily Pop", filter: "brightness(1.08) contrast(1.22) saturate(1.32)", vibe: "Social" },
  { id: "pet-studio", label: "Pet Studio", filter: "brightness(1.12) contrast(1.12) saturate(1.16) sepia(0.04)", vibe: "Studio" },
  { id: "furry-clarity", label: "Furry Clarity", filter: "brightness(1.08) contrast(1.2) saturate(1.16)", vibe: "Detail" },
  { id: "playful-pup", label: "Playful Pup", filter: "brightness(1.12) contrast(1.16) saturate(1.32) hue-rotate(-4deg)", vibe: "Happy" },
  { id: "golden-tail", label: "Golden Tail", filter: "brightness(1.12) contrast(1.14) saturate(1.2) sepia(0.16) hue-rotate(-8deg)", vibe: "Golden" },
  { id: "santa-monica", label: "Santa Monica", filter: "brightness(1.12) contrast(1.14) saturate(1.22) sepia(0.08) hue-rotate(-8deg)", vibe: "Coast" },
  { id: "forest-wash", label: "Forest Wash", filter: "brightness(1.03) contrast(1.18) saturate(1.12) hue-rotate(12deg)", vibe: "Forest" },
];

const speedPresets = [
  { id: "0.8", label: "0.8x", value: 0.8 },
  { id: "1.0", label: "1x", value: 1 },
  { id: "1.25", label: "1.25x", value: 1.25 },
  { id: "1.5", label: "1.5x", value: 1.5 },
];

const framePresets = [
  { id: "center", label: "Center", mediaX: 50, mediaY: 50 },
  { id: "face", label: "Face", mediaX: 50, mediaY: 28 },
  { id: "motion", label: "Motion", mediaX: 50, mediaY: 62 },
];

const defaultCropTransform = {
  scale: 1,
  offsetX: 50,
  offsetY: 50,
  translateX: 0,
  translateY: 0,
  fitMode: "cover",
};

const exportModes = [
  { id: "battle", label: "Battle", detail: "Battle-ready export." },
  { id: "social", label: "Social", detail: "Cleaner framing for off-platform sharing." },
  { id: "hq", label: "HQ", detail: "Highest quality master export." },
];

const desktopTools = [
  { id: "media", label: "Media", icon: ImagePlus },
  { id: "elements", label: "Stickers", icon: Sparkles },
  { id: "audio", label: "Audio", icon: Music2 },
  { id: "text", label: "Text", icon: Type },
  { id: "captions", label: "Captions", icon: Waves },
  { id: "effects", label: "Effects", icon: Zap },
  { id: "transitions", label: "Transitions", icon: Waves },
  { id: "filters", label: "Filters", icon: SlidersHorizontal },
  { id: "smart", label: "Smart Tools", icon: Bot },
  { id: "ai", label: "AI", icon: Wand2 },
];

const mobileTools = [
  desktopTools.find((tool) => tool.id === "smart"),
  desktopTools.find((tool) => tool.id === "ai"),
  ...desktopTools.filter((tool) => tool.id !== "smart" && tool.id !== "ai"),
].filter(Boolean);

const studioMobilePrimaryNavItems = [
  { id: "home", label: "Home", icon: Home, href: "/" },
  { id: "coins", label: "Coins", icon: Gem, href: "/coins" },
  { id: "upload", label: "Upload", icon: Plus, href: "/upload-media" },
  { id: "inbox", label: "Inbox", icon: MessageCircle, href: "/inbox" },
  { id: "profile", label: "Profile", icon: User, href: "/profile" },
];

const studioHeaderMenuItems = [
  { href: "/", label: "Home", icon: Zap },
  { href: "/battles", label: "Battles", icon: Sparkles },
  { href: "/creator-studio", label: "Creator Studio", icon: Wand2 },
  { href: "/leaderboard", label: "Leaderboard", icon: SlidersHorizontal },
  { href: "/coins", label: "Coins", icon: Plus },
  { href: "/profile", label: "Profile", icon: Type },
];

const studioProfileMenuItems = [
  {
    title: "Viewer",
    items: [
      { icon: User, label: "Profile", href: "/profile" },
      { icon: MessageCircle, label: "Inbox", href: "/inbox" },
      { icon: Bell, label: "Notifications", href: "/notifications" },
      { icon: Bookmark, label: "Saved", href: "/saved" },
    ],
  },
  {
    title: "Creator & Wallet",
    items: [
      { icon: BarChart3, label: "Creator Dashboard", href: "/creator-dashboard" },
      { icon: Gem, label: "Coins", href: "/coins" },
      { icon: Crown, label: "Plans", href: "/plans" },
    ],
  },
  {
    title: "Create",
    items: [
      { icon: Sparkles, label: "Creator Studio", href: "/creator-studio" },
      { icon: Send, label: "Upload video", href: "/enter-battle" },
      { icon: Wand2, label: "Edit Videos", href: "/edit-videos" },
    ],
  },
  {
    title: "Support & Policies",
    items: [
      { icon: Bug, label: "Report a Bug", action: "bug-report" },
      { icon: ShieldCheck, label: "Trust & Safety", href: "/safety" },
      { icon: FileText, label: "Terms", href: "/terms" },
      { icon: Monitor, label: "Accessibility", href: "/accessibility" },
    ],
  },
];

const studioGuestProfileMenuItems = [
  {
    title: "Account",
    items: [
      { icon: LogIn, label: "Sign In", href: "/auth/signin?next=%2Fprofile" },
      { icon: User, label: "Create Account", href: "/auth/signup?next=%2Fprofile" },
    ],
  },
  {
    title: "Wallet",
    items: [{ icon: Gem, label: "Coins", href: "/auth/signin?next=%2Fcoins" }],
  },
];

const defaultStudioProfile = {
  displayName: "TALY Creator",
  handle: "@talycreator",
  avatar: TALY_HEADER_AVATAR_SRC,
  authenticated: false,
};

function isTalyProductionHostname() {
  if (typeof window === "undefined") {
    return false;
  }

  const hostname = String(window.location.hostname || "").toLowerCase();
  return hostname === "talyvote.com" || hostname === "www.talyvote.com";
}

function normalizeStudioProfileAvatar(avatar = "") {
  if (typeof avatar !== "string") {
    return "";
  }

  const candidate = avatar.trim();
  return /^(undefined|null|none|n\/a)$/i.test(candidate) ? "" : candidate;
}

function normalizeStudioProfileHandle(handle = "") {
  const trimmed = String(handle || "").trim();
  if (!trimmed) {
    return defaultStudioProfile.handle;
  }
  return trimmed.startsWith("@") ? trimmed : `@${trimmed.replace(/^@+/, "")}`;
}

function normalizeStudioProfileSnapshot(profile = {}) {
  return {
    displayName:
      String(profile.displayName || "").trim() ||
      defaultStudioProfile.displayName,
    handle: normalizeStudioProfileHandle(profile.handle || defaultStudioProfile.handle),
    avatar: normalizeStudioProfileAvatar(profile.avatar) || TALY_HEADER_AVATAR_SRC,
    authenticated: Boolean(profile.authenticated),
  };
}

function readStudioStoredJson(key) {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    return JSON.parse(window.localStorage.getItem(key) || "null") || {};
  } catch {
    return {};
  }
}

function readStudioStoredAuthFlag() {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    return window.localStorage.getItem(TALY_PREVIEW_AUTH_KEY) === "signed-in";
  } catch {
    return false;
  }
}

function readStudioProfileSnapshot({ allowStoredAccountOnProduction = false } = {}) {
  if (typeof window === "undefined") {
    return defaultStudioProfile;
  }

  const authenticated = readStudioStoredAuthFlag();
  if (isTalyProductionHostname() && !allowStoredAccountOnProduction && !authenticated) {
    return defaultStudioProfile;
  }

  const creatorProfile = readStudioStoredJson(TALY_CREATOR_PROFILE_KEY);
  const previewAccount = readStudioStoredJson(TALY_PREVIEW_ACCOUNT_KEY);

  return normalizeStudioProfileSnapshot({
    displayName:
      creatorProfile.displayName ||
      previewAccount.displayName ||
      defaultStudioProfile.displayName,
    handle: creatorProfile.handle || previewAccount.handle || defaultStudioProfile.handle,
    avatar:
      creatorProfile.avatar ||
      previewAccount.avatar ||
      TALY_HEADER_AVATAR_SRC,
    authenticated,
  });
}

function buildStudioProfileFromSession(session, row = null) {
  if (!session?.user) {
    return null;
  }

  const metadata = session.user.user_metadata || {};
  const displayName =
    row?.display_name ||
    metadata.display_name ||
    metadata.full_name ||
    metadata.name ||
    session.user.email?.split("@")[0] ||
    defaultStudioProfile.displayName;
  const handleSeed =
    row?.username ||
    metadata.user_name ||
    metadata.username ||
    metadata.preferred_username ||
    metadata.nickname ||
    displayName;
  const avatar =
    row?.avatar_url ||
    metadata.avatar_url ||
    metadata.picture ||
    metadata.image ||
    "";

  return normalizeStudioProfileSnapshot({
    displayName,
    handle: handleSeed,
    avatar,
    authenticated: true,
  });
}

const templateCards = [
  { id: "hook-opener", title: "Hook Opener", duration: 18, detail: "Fast punch-in headline with bright clean pacing." },
  { id: "battle-promo", title: "Battle Promo", duration: 22, detail: "Creator-first battle cut with stronger payoff timing." },
  { id: "clean-drop", title: "Clean Drop", duration: 19, detail: "Minimal Apple-grade motion for product-like reveals." },
  { id: "rapid-proof", title: "Rapid Proof", duration: 16, detail: "Quick social proof build with bold end card." },
  { id: "creator-diary", title: "Creator Diary", duration: 26, detail: "Editorial pacing with warm captions and soft movement." },
  { id: "sunrise-motion", title: "Sunrise Motion", duration: 24, detail: "Calm cinematic opener that still feels premium." },
  { id: "spotlight-cut", title: "Spotlight Cut", duration: 20, detail: "Center-weighted stage framing built for a hero subject." },
  { id: "momentum-stack", title: "Momentum Stack", duration: 28, detail: "High-energy beats, layered overlays, and faster transitions." },
  { id: "clean-sell", title: "Clean Sell", duration: 30, detail: "Sharper product pitch with polished lower-third copy." },
  { id: "night-finish", title: "Night Finish", duration: 21, detail: "Moody close with dramatic end frame and glow finish." },
];

const templateRecipes = {
  "hook-opener": {
    filterId: "crisp",
    speedId: "1.25",
    keyframePreset: "push-in",
    rows: [
      { type: "text", label: "Stop scrolling", detail: "Hook title", start: 0, end: 18, size: 42, x: 50, y: 18, textEffect: "Neon Burst" },
      { type: "caption", label: "The payoff is worth it", detail: "Hook caption", start: 20, end: 52, size: 48, x: 50, y: 64 },
      { type: "transition", label: "Trend Flash", detail: "Beat switch", start: 48, end: 58 },
    ],
  },
  "battle-promo": {
    filterId: "signal",
    speedId: "1.25",
    keyframePreset: "pan-right",
    rows: [
      { type: "text", label: "Who wins?", detail: "Battle title", start: 0, end: 24, size: 40, x: 44, y: 17, textEffect: "Battle Glow" },
      { type: "sticker", label: "Vote", detail: "Vote sticker", start: 12, end: 86, size: 22, x: 22, y: 28 },
      { type: "caption", label: "Vote for the stronger edit", detail: "Battle CTA", start: 60, end: 94, size: 50, x: 50, y: 64 },
      { type: "transition", label: "Impact Zoom", detail: "Battle hit", start: 34, end: 44 },
    ],
  },
  "clean-drop": {
    filterId: "clean",
    speedId: "1.0",
    keyframePreset: "reveal-rise",
    rows: [
      { type: "text", label: "The clean drop", detail: "Minimal title", start: 4, end: 34, size: 34, x: 50, y: 16, textEffect: "Clean Outline" },
      { type: "caption", label: "Simple frame. Strong finish.", detail: "Minimal caption", start: 54, end: 92, size: 44, x: 50, y: 64 },
    ],
  },
  "momentum-stack": {
    filterId: "hype",
    speedId: "1.5",
    keyframePreset: "push-in",
    rows: [
      { type: "text", label: "Big energy", detail: "Momentum title", start: 0, end: 26, size: 42, x: 48, y: 18, textEffect: "RGB Hit" },
      { type: "sticker", label: "Hype", detail: "Momentum sticker", start: 20, end: 72, size: 24, x: 26, y: 26 },
      { type: "transition", label: "Velocity Drop", detail: "Speed ramp", start: 30, end: 42 },
      { type: "transition", label: "Trend Flash", detail: "Flash beat", start: 58, end: 68 },
    ],
  },
};

const stickerCategories = [
  {
    id: "trending",
    label: "Trending",
    items: ["Subscribe", "Tap In", "Winner", "Going Viral", "Big Energy", "Must Watch", "Play Again", "Locked In", "Hype", "Day One"],
  },
  {
    id: "classic",
    label: "Classic",
    items: ["Coffee Cup", "Trophy", "Star", "Polaroid", "Film Strip", "Arrow", "Spark Burst", "Timer", "Spotlight", "Clapboard"],
  },
  {
    id: "animal",
    label: "Animal",
    items: ["Panda", "Side Eye Cat", "Happy Dog", "Chill Frog", "Suprised Monkey", "Dolphin", "Owl", "Butterfly", "Lion Roar", "Bunny Hop"],
  },
  {
    id: "hits",
    label: "Hits",
    items: ["Prayer", "Cool Cat", "DJ Duck", "Mic Drop", "Boom", "Power Up", "Match Point", "Mic Check", "Snap", "Champion"],
  },
  {
    id: "emoji",
    label: "Emoji",
    items: ["Fire", "Heart Eyes", "Crying", "Mind Blown", "Laughing", "Star Eyes", "100", "Party", "Sparkles", "Blue Heart"],
  },
  {
    id: "love",
    label: "Love",
    items: ["Heart Frame", "Pink Bow", "Cupid Arrow", "Kiss Mark", "Love Note", "Soft Cloud", "Sweet Glow", "Blush", "Forever", "Locket"],
  },
];

const musicTracks = [
  { id: "sunrise", title: "Sunrise", duration: "3:40", durationSeconds: 219.559, artist: "TALY Audio", src: "/audio/studio/audio-1.mp3" },
  { id: "happy", title: "Happy", duration: "1:33", durationSeconds: 93.456, artist: "TALY Audio", src: "/audio/studio/audio-2.mp3" },
  { id: "drip", title: "Drip", duration: "2:12", durationSeconds: 132.467, artist: "TALY Audio", src: "/audio/studio/audio-3.mp3" },
  { id: "lazy-sunday", title: "Lazy Sunday", duration: "2:37", durationSeconds: 156.891, artist: "TALY Audio", src: "/audio/studio/audio-4.mp3" },
  { id: "tempo", title: "High Tempo", duration: "2:12", durationSeconds: 132, artist: "TALY Audio", src: "/audio/studio/audio-5.mp3" },
  { id: "glow-drive", title: "Glow Drive", duration: "3:20", durationSeconds: 199.68, artist: "TALY Audio", src: "/audio/studio/audio-6.mp3" },
  { id: "night-loop", title: "Night Loop", duration: "2:40", durationSeconds: 159.984, artist: "TALY Audio", src: "/audio/studio/audio-7.mp3" },
  { id: "clean-arc", title: "Clean Arc", duration: "3:01", durationSeconds: 181.296, artist: "TALY Audio", src: "/audio/studio/audio-8.mp3" },
  { id: "rush", title: "Rush", duration: "0:33", durationSeconds: 32.856, artist: "TALY Audio", src: "/audio/studio/audio-9.mp3" },
  { id: "lift", title: "Lift", duration: "3:24", durationSeconds: 203.832, artist: "TALY Audio", src: "/audio/studio/audio-10.mp3" },
];

const soundEffects = [
  { id: "vote-click", title: "Vote Click", duration: "0:01", durationSeconds: 0.648, artist: "TALY FX", src: "/audio/studio/sfx-user/vote-click.mp3" },
  { id: "battle-start", title: "Battle Start", duration: "0:03", durationSeconds: 2.88, artist: "TALY FX", src: "/audio/studio/sfx-user/battle-start.mp3" },
  { id: "winning", title: "Winning", duration: "0:04", durationSeconds: 4.488, artist: "TALY FX", src: "/audio/studio/sfx-user/winning.mp3" },
  { id: "level-up", title: "Level Up", duration: "0:02", durationSeconds: 2.038, artist: "TALY FX", src: "/audio/studio/sfx-user/level-up.mp3" },
  { id: "heart-like", title: "Heart Like", duration: "0:01", durationSeconds: 1.128, artist: "TALY FX", src: "/audio/studio/sfx-user/heart-like.mp3" },
  { id: "error", title: "Error", duration: "0:02", durationSeconds: 1.62, artist: "TALY FX", src: "/audio/studio/sfx-user/error.mp3" },
  { id: "new-comment", title: "New Comment", duration: "0:03", durationSeconds: 3.396, artist: "TALY FX", src: "/audio/studio/sfx-user/new-comment.mp3" },
  { id: "coins", title: "Coins", duration: "0:05", durationSeconds: 5.112, artist: "TALY FX", src: "/audio/studio/sfx-user/coins.mp3" },
  { id: "battle-end", title: "Battle End", duration: "0:10", durationSeconds: 10.475, artist: "TALY FX", src: "/audio/studio/sfx-user/battle-end.mp3" },
  { id: "purchase-success", title: "Purchase Success", duration: "0:01", durationSeconds: 1.411, artist: "TALY FX", src: "/audio/studio/sfx-user/purchase-success.mp3" },
];

const textTemplateSections = [
  {
    id: "trending",
    label: "Trending",
    items: ["Boom", "Share", "KO", "Vote", "Danger", "Follow", "Going Off"],
  },
  {
    id: "classic",
    label: "Classic",
    items: [
      "New",
      "Trending",
      "Live",
      "Exclusive",
      "Drop",
      "Viral Content",
      "Limited Edition",
      "Top Pick",
      "Featured",
      "Just Posted",
    ],
  },
  {
    id: "hits",
    label: "Hits",
    items: ["Boom", "Danger", "Hit", "Insane", "Wild", "Level Up", "KO", "Slay", "Fire", "Going Off"],
  },
  {
    id: "icons",
    label: "Icons",
    items: ["Share", "Like", "Follow", "Save", "Subscribe", "Click Gift", "Vote", "My Profile", "Hashtag", "Comment"],
  },
];

const textEffectSections = [
  {
    id: "trending",
    label: "Trending",
    items: ["Neon Burst", "Chromatic Glow", "Holo Echo", "Glow Sweep", "Pulse Core", "RGB Hit", "Flux Shift", "Acid Light", "Nova Pop", "Waveform"],
  },
  {
    id: "classic",
    label: "Classic",
    items: ["Clean Outline", "Luxe Bar", "Shadowbox", "Press Set", "Embossed", "Magazine Cut", "Ink Stamp", "Soft Lift", "Glass Stroke", "Soft Shadow"],
  },
  {
    id: "hits",
    label: "Hits",
    items: ["Comic Pop", "Battle Glow", "Win Marker", "Cheer Burst", "Pixel Hit", "Gloss Drop", "Clean Edge", "Ultra Bold", "Arena Flash", "Crush Cut"],
  },
  {
    id: "manuscript",
    label: "Manuscript",
    items: ["Pastel Brush", "Green Felt", "Marker Art", "Ink Wash", "Letter Paint", "Handmade Script", "Sketch Line", "Foam Pen", "Canvas Ink", "Color Pencil"],
  },
];

const textEffectDescriptions = {
  "Neon Burst": "Bright glow",
  "Chromatic Glow": "RGB split",
  "Holo Echo": "Prism echo",
  "Glow Sweep": "Clean sweep",
  "Pulse Core": "Beat pulse",
  "RGB Hit": "Glitch hit",
  "Flux Shift": "Color drift",
  "Acid Light": "Liquid glow",
  "Nova Pop": "Impact pop",
  Waveform: "Audio wave",
  "Clean Outline": "Sharp stroke",
  "Vintage Bar": "Label strip",
  Shadowbox: "Deep shadow",
  "Press Set": "Pressed ink",
  Embossed: "Raised type",
  "Magazine Cut": "Editorial cut",
  "Ink Stamp": "Stamped ink",
  "Soft Lift": "Soft lift",
  "Glass Stroke": "Icy edge",
  "Soft Shadow": "Soft lift",
  "Comic Pop": "Comic punch",
  "Battle Glow": "Winner glow",
  "Win Marker": "Score mark",
  "Cheer Burst": "Crowd pop",
  "Pixel Hit": "Arcade hit",
  "Gloss Drop": "Gloss label",
  "Clean Edge": "Sharp edge",
  "Ultra Bold": "Heavy type",
  "Arena Flash": "Stage flash",
  "Crush Cut": "Hard impact",
  "Pastel Brush": "Soft brush",
  "Green Felt": "Felt marker",
  "Marker Art": "Marker fill",
  "Ink Wash": "Wet ink",
  "Letter Paint": "Painted type",
  "Handmade Script": "Hand drawn",
  "Sketch Line": "Pencil line",
  "Foam Pen": "Bubble pen",
  "Canvas Ink": "Canvas print",
  "Color Pencil": "Pencil shade",
};

const effectSections = [
  { id: "overlay-drops", label: "Overlay Drops", items: ["Chromatic Rush", "Prism Surge", "Velocity Streak", "Glass Pop", "Aura Snap", "Neon Sweep", "Beat Flash", "Luma Bloom", "Split Glitch", "Orbit Flare"] },
  { id: "overlay-fx", label: "Overlay FX", items: ["Soft Pulse", "Lens Kick", "Hype Shimmer", "Micro Burst", "Dream Shift", "Flash Frame", "Portal Glow", "Chrome Flicker", "Light Leak", "Cinematic Spark"] },
  { id: "trending", label: "Trending", items: ["Beat Throb", "Whiplash Pro", "Split Swipe", "Slick Blur", "Nova Split", "Blue Beam", "Velocity Snap", "Glow Halo", "Pulse Fade", "Reel Boost"] },
  { id: "premium", label: "Premium", items: ["Aura Lift", "Chrome Bloom", "Glass Focus", "Hero Fade", "Soft Focus", "Luxe Glow", "Dream Bloom", "Lens Bloom", "Stage Light", "Silk Light"] },
  { id: "hits", label: "Hits", items: ["Whiplash II", "Clean Impact", "Focus Pull", "Rush Cut", "Arena Snap", "Smooth Pulse", "Winner Flash", "Hype Lens", "Rush Build", "Boost Pop"] },
  { id: "intro-outro", label: "Intro & Outro", items: ["Flip Zoom", "Shiny Cube", "Insta Reel", "Page Spin", "Elevator Flip", "Portal Ring", "Curtain Pull", "Fade Card", "Open Frame", "Grand Close"] },
  { id: "party", label: "Party", items: ["Luma Vibe", "Pulse Drop", "Light Burst", "Club Beam", "Aura Hit", "Disco Pop", "Night Glow", "Prism Streak", "Beat Pop", "Laser Rush"] },
  { id: "motion", label: "Motion", items: ["Orbit Drift", "Luma Sweep", "Parallax Push", "Tilt Rush", "Push Forward", "Slide Rail", "Runway Glide", "Glide Shift", "Wave Move", "Anchor Zoom"] },
];

const effectPreviewCopy = {
  blur: "Glass blur",
  light: "Light sweep",
  motion: "Speed ramp",
  split: "Split frame",
  vintage: "Soft bloom",
  color: "Color grade",
  transform: "3D move",
  portal: "Scene reveal",
  pop: "Beat burst",
  pulse: "Pulse hit",
};

const effectQuickStyles = [
  { id: "beat", label: "Beat", effectId: "Beat Throb", filterId: "hype", speedId: "1.25", strength: 92 },
  { id: "glow", label: "Glow", effectId: "Chrome Bloom", filterId: "golden-hour", speedId: "1.0", strength: 74 },
  { id: "motion", label: "Motion", effectId: "Whiplash Pro", filterId: "signal", speedId: "1.5", strength: 88 },
  { id: "clean", label: "Clean", effectId: "Hero Fade", filterId: "clean", speedId: "1.0", strength: 58 },
];

const transitionSections = [
  { id: "trending", label: "Trending", items: ["Cinematic Healing", "Epic Transition", "6 Clips Slowmo", "Cinematic Kece", "Bang Bang", "No Lie Adventure", "Trend Flash", "Mini Vlog Transition", "Stylist Cut", "Peligrosa"] },
  { id: "cinematic", label: "Cinematic", items: ["Cinematic Car", "G-Class", "Porsche Flash", "Trolley Aske", "Cinematic Drift", "Golden Road", "Wide Lens Sweep", "Film Roll Blur", "Chrome Pass", "Street Reveal"] },
  { id: "slowmo", label: "Slow Motion", items: ["Slow Motion Template", "Smooth Slowmo", "Velocity Drop", "Dream Frame", "Soft Freeze", "Beat Hold", "Float Cut", "Airy Ramp", "Memory Fade", "Slow Glow"] },
  { id: "epic", label: "Epic", items: ["Epic Transition II", "Impact Zoom", "Shock Flash", "Hero Spin", "Power Wipe", "Rush Line", "Strobe Hit", "Glass Shift", "Winner Wipe", "Arena Push"] },
  { id: "overlay", label: "Overlay", items: ["Fairy Trail", "Anticlock", "Shrink & Flash", "Aura Float", "Neon Wash", "Bokeh Beam", "Paper Sweep", "Smoke", "Silk Bloom", "Aura"] },
];

const TRANSITION_PREVIEW_IMAGE_SRC = "/transitions/color-burst-transition.png";
const transitionPreviewModes = ["wipe", "zoom", "spin", "flash", "slide", "glass", "iris", "smoke"];
const transitionPreviewCopy = {
  wipe: "Color wipe",
  zoom: "Zoom burst",
  spin: "Spin flip",
  flash: "Flash pop",
  slide: "Slide rush",
  glass: "Glass shift",
  iris: "Iris reveal",
  smoke: "Soft smoke",
};

const transitionPreviewDetails = {
  wipe: { pace: "Beat cut", accent: "Luma sweep" },
  zoom: { pace: "0.6s ramp", accent: "Depth punch" },
  spin: { pace: "Flip snap", accent: "Rotating mask" },
  flash: { pace: "Impact hit", accent: "Bloom pop" },
  slide: { pace: "Rush pass", accent: "Motion streak" },
  glass: { pace: "Smooth pass", accent: "Prism blur" },
  iris: { pace: "Reveal", accent: "Center mask" },
  smoke: { pace: "Soft drift", accent: "Atmosphere" },
};

const filterSections = [
  { id: "featured", label: "Featured", items: ["Original", "Studio Pro", "Creator Glow", "Orange Blue", "Golden Hour", "Teal Cinema", "Moody Depth", "Spring Splash", "Blue Pop", "Hype"] },
  { id: "portrait", label: "Portrait", items: ["Original", "Clean", "Balanced", "Skin Soft", "Clear Face", "Soft Luxe", "Crisp", "Creator Glow", "Studio Pro", "Daily Pop"] },
  { id: "cinematic", label: "Cinematic", items: ["Orange Blue", "Teal Cinema", "Golden Hour", "Moody Depth", "Night Shift", "Chrome", "Frost", "Ocean Air", "Forest Wash", "Santa Monica"] },
  { id: "viral", label: "Viral", items: ["Hype", "Signal", "Rush", "Blue Pop", "Spring Splash", "Vivid Spring", "Daily Pop", "Creator Glow", "Crisp", "Studio Pro"] },
  { id: "pet", label: "Pet", items: ["Pet Studio", "Furry Clarity", "Playful Pup", "Golden Tail", "Clear Face", "Fresh", "Daily Pop", "Golden Hour", "Studio Pro", "Crisp"] },
  { id: "landscape", label: "Landscape", items: ["Santa Monica", "Ocean Air", "Forest Wash", "Golden Hour", "Moody Depth", "Teal Cinema", "Spring Splash", "Frost", "Fresh", "Crisp"] },
];

const filterCategoryTabs = [{ id: "all", label: "All" }, ...filterSections.map(({ id, label }) => ({ id, label }))];

const shortcuts = [
  { group: "Globe", rows: [["Select all", "Cmd A"], ["Select multiple clips", "Cmd Left-Click"], ["Copy", "Cmd C"], ["Cut", "Cmd X"], ["Paste", "Cmd V"], ["Delete", "Delete"], ["Undo", "Cmd Z"], ["Redo", "Shift Cmd Z"], ["Play or pause", "Space"]] },
  { group: "Timeline", rows: [["Split", "Cmd B"], ["Zoom in", "Cmd +"], ["Zoom out", "Cmd -"], ["Scroll up or down", "Scroll"], ["Scroll left or right", "Shift Scroll"], ["Last frame", "Cmd Left"], ["Next frame", "Cmd Right"], ["Turn preview axis on or off", "S"], ["Attach", "N"]] },
  { group: "Canvas", rows: [["Full screen", "Shift Cmd F"], ["Move", "V"], ["Hand tool", "H"], ["Zoom in", "Shift +"], ["Zoom out", "Shift -"], ["Zoom to fit", "Shift F"], ["Zoom to 50%", "Shift 0"], ["Zoom to 100%", "Shift 1"], ["Zoom to 200%", "Shift 2"]] },
];

const aiActions = [
  { id: "hook", label: "Write hook, caption, and voiceover" },
  { id: "battle", label: "Make this feel more battle-ready and viral" },
  { id: "clean", label: "Give me cleaner creator text with stronger pacing" },
  { id: "brief", label: "Turn this into a full one-minute edit brief" },
  { id: "alt", label: "Generate three alternate hooks" },
  { id: "cta", label: "Write a stronger call to action" },
];

const smartToolCards = [
  { id: "captions", title: "Auto captions", detail: "Build timed caption rows from transcript, draft, or project context." },
  { id: "transcript", title: "Transcript edit", detail: "Turn transcript lines into synced captions and remove filler words." },
  { id: "scene", title: "Scene detect", detail: "Create beat markers, splits, and transition points across the clip." },
  { id: "cutout", title: "Background cutout", detail: "Apply creator-focused framing with a soft separated background." },
  { id: "stabilize", title: "Stabilize", detail: "Smooth preview motion and export with a steadier crop." },
  { id: "keyframes", title: "Keyframes", detail: "Add pan, push, and reveal movement without manual graph editing." },
];

const keyframePresets = [
  { id: "none", label: "None", detail: "Static crop.", icon: Ban },
  { id: "push-in", label: "Push in", detail: "Slow premium zoom.", icon: ZoomIn },
  { id: "pan-left", label: "Pan left", detail: "Moves across the frame.", icon: ArrowLeft },
  { id: "pan-right", label: "Pan right", detail: "Moves back across the frame.", icon: ArrowRight },
  { id: "reveal-rise", label: "Reveal rise", detail: "Subtle vertical lift.", icon: MoveUp },
];

const defaultState = {
  title: "Untitled project",
  filterId: "original",
  speedId: "1.0",
  frameId: "center",
  zoom: 1,
  mediaX: 50,
  mediaY: 50,
  cropTransform: defaultCropTransform,
  filterStrength: 0,
  effectStrength: 0,
  trimStart: 0,
  trimEnd: 100,
  sourceStart: 0,
  sourceEnd: 100,
  timelineStart: 0,
  duration: 100,
  exportMode: "battle",
  textOverlay: "",
  videoAudioOn: false,
  volume: 68,
  backgroundMode: "original",
  stabilizationOn: false,
  keyframePreset: "none",
  sceneAssistOn: false,
  desktopToolId: "media",
  mobileToolId: "smart",
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizeCropTransform(crop = {}) {
  return {
    scale: clamp(Number(crop.scale ?? crop.zoom ?? defaultCropTransform.scale) || defaultCropTransform.scale, 1, 2.5),
    offsetX: clamp(Number(crop.offsetX ?? crop.mediaX ?? defaultCropTransform.offsetX) || defaultCropTransform.offsetX, 0, 100),
    offsetY: clamp(Number(crop.offsetY ?? crop.mediaY ?? defaultCropTransform.offsetY) || defaultCropTransform.offsetY, 0, 100),
    translateX: Number(crop.translateX ?? defaultCropTransform.translateX) || defaultCropTransform.translateX,
    translateY: Number(crop.translateY ?? defaultCropTransform.translateY) || defaultCropTransform.translateY,
    fitMode: crop.fitMode || defaultCropTransform.fitMode,
  };
}

function isDefaultCropTransform(crop = {}) {
  const normalizedCrop = normalizeCropTransform(crop);
  return normalizedCrop.scale === 1 && normalizedCrop.offsetX === 50 && normalizedCrop.offsetY === 50 && normalizedCrop.translateX === 0 && normalizedCrop.translateY === 0;
}

function applyCropTransformToProject(project, crop) {
  const nextCrop = normalizeCropTransform(crop);
  return {
    ...project,
    frameId: isDefaultCropTransform(nextCrop) ? "center" : "custom",
    zoom: nextCrop.scale,
    mediaX: nextCrop.offsetX,
    mediaY: nextCrop.offsetY,
    cropTransform: nextCrop,
  };
}

function formatTime(seconds) {
  const safe = Math.max(0, Math.round(Number(seconds) || 0));
  const minutes = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

function getVideoClipTiming(project) {
  const sourceStart = clamp(Number(project.sourceStart ?? project.trimStart) || 0, 0, 99);
  const sourceEnd = clamp(Number(project.sourceEnd ?? project.trimEnd) || 100, sourceStart + 1, 100);
  const duration = Math.max(1, sourceEnd - sourceStart);
  const timelineStart = clamp(Number(project.timelineStart) || 0, 0, 100 - duration);

  return {
    sourceStart,
    sourceEnd,
    timelineStart,
    timelineEnd: timelineStart + duration,
    duration,
  };
}

function StudioFooterMenuButton({ icon: Icon, label, active, onClick }) {
  return (
    <button
      type="button"
      className={active ? "footer-menu-button active" : "footer-menu-button"}
      aria-label={label}
      aria-expanded={active}
      aria-haspopup="menu"
      onClick={onClick}
    >
      <span className="button-icon-badge button-icon-badge-sm">
        <Icon className="h-4 w-4" />
      </span>
      <span className="footer-menu-button-label">{label}</span>
    </button>
  );
}

function StudioFooterFlyoutItem({ icon: Icon, label, href, onClick }) {
  return (
    <a className="flyout-menu-item" href={href} role="menuitem" onClick={onClick}>
      <span className="button-icon-badge button-icon-badge-sm">
        <Icon className="h-5 w-5" />
      </span>
      <span>{label}</span>
    </a>
  );
}

function StudioProfileAvatar({ profile, size = "sm" }) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const avatarSrc = normalizeStudioProfileAvatar(profile.avatar);

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarSrc]);

  return avatarSrc && !avatarFailed ? (
    <img
      src={avatarSrc}
      alt=""
      className={`profile-avatar profile-avatar-${size}`}
      onError={() => setAvatarFailed(true)}
    />
  ) : (
    <img src={TALY_HEADER_AVATAR_SRC} alt="" className={`profile-avatar profile-avatar-${size}`} />
  );
}

function StudioAccountMenuItem({ icon: Icon, label, href = "", onClick, tone = "default" }) {
  const className = tone === "danger" ? "taly-v2-account-menu-item is-danger" : "taly-v2-account-menu-item";
  const content = (
    <>
      <span className="taly-v2-account-menu-icon">
        <Icon size={18} aria-hidden="true" />
      </span>
      <span>{label}</span>
    </>
  );

  if (href) {
    return (
      <a className={className} href={href} role="menuitem" onClick={onClick}>
        {content}
      </a>
    );
  }

  return (
    <button type="button" className={className} role="menuitem" onClick={onClick}>
      {content}
    </button>
  );
}

function StudioProfileMenu({ id, profile, onClose, mobile = false }) {
  const menuGroups = profile.authenticated ? studioProfileMenuItems : studioGuestProfileMenuItems;

  const handleLogOut = async () => {
    onClose?.();

    await signOutSupabaseSession();

    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("taly-auth-v1", "signed-out");
        window.localStorage.removeItem("taly-preview-account-v1");
        window.localStorage.removeItem("taly-creator-profile-v1");
      } catch {}
      window.location.assign("/auth/signin");
    }
  };

  return (
    <div className="taly-v2-account-menu-backdrop studio-account-menu-backdrop" role="presentation" onClick={onClose}>
      <section
        id={id}
        className={`taly-v2-account-menu studio-account-menu ${mobile ? "studio-mobile-profile-flyout" : ""}`}
        role="menu"
        aria-label={profile.authenticated ? "Profile menu" : "Guest profile menu"}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={`taly-v2-account-menu-top ${profile.authenticated ? "" : "is-guest"}`}>
          <StudioProfileAvatar profile={profile} size="md" />
          <div>
            <h2>{profile.authenticated ? profile.displayName : "TALY"}</h2>
            <p>{profile.authenticated ? profile.handle : "Sign in to personalize your experience"}</p>
          </div>
          <button type="button" className="taly-v2-account-menu-close" onClick={onClose} aria-label="Close profile menu">
            <ChevronUp size={18} aria-hidden="true" />
          </button>
        </div>

        {menuGroups.map((group) => (
          <div key={group.title} className="taly-v2-account-menu-group">
            <p>{group.title}</p>
            <div>
              {group.items.map((item) => (
                <StudioAccountMenuItem
                  key={item.label}
                  icon={item.icon}
                  label={item.label}
                  href={item.href}
                  onClick={(event) => {
                    if (item.action === "bug-report") {
                      event.preventDefault();
                      openBugReportFlow({ source: "creator-studio-profile-menu", context: "Creator Studio" });
                    }
                    onClose?.();
                  }}
                />
              ))}
            </div>
          </div>
        ))}

        {profile.authenticated ? (
          <div className="taly-v2-account-menu-group">
            <StudioAccountMenuItem icon={LogOut} label="Log out" tone="danger" onClick={handleLogOut} />
          </div>
        ) : null}
      </section>
    </div>
  );
}

function StudioFooter() {
  const programRef = useRef(null);
  const policiesRef = useRef(null);
  const [programOpen, setProgramOpen] = useState(false);
  const [policiesOpen, setPoliciesOpen] = useState(false);

  useEffect(() => {
    const handlePointerDown = (event) => {
      const target = event.target;

      if (programOpen && programRef.current && target instanceof Node && !programRef.current.contains(target)) {
        setProgramOpen(false);
      }

      if (policiesOpen && policiesRef.current && target instanceof Node && !policiesRef.current.contains(target)) {
        setPoliciesOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [programOpen, policiesOpen]);

  return (
    <footer className="app-footer studio-standalone-footer" aria-label="TALY footer">
      <div className="app-footer-left">
        <span>{studioFooterCopyrightLine}</span>
        <span>{studioFooterOperatorLine}</span>
      </div>

      <div className="app-footer-right">
        <div className="footer-menu-wrap" ref={programRef}>
          <StudioFooterMenuButton
            icon={Zap}
            label="Program"
            active={programOpen}
            onClick={() => {
              setProgramOpen((current) => !current);
              setPoliciesOpen(false);
            }}
          />
          {programOpen ? (
            <div className="footer-flyout">
              <p className="flyout-label">Program</p>
              <div className="flyout-menu-list">
                {studioFooterProgramItems.map((item) => (
                  <StudioFooterFlyoutItem key={item.label} {...item} onClick={() => setProgramOpen(false)} />
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="footer-menu-wrap" ref={policiesRef}>
          <StudioFooterMenuButton
            icon={FileText}
            label="Policies"
            active={policiesOpen}
            onClick={() => {
              setPoliciesOpen((current) => !current);
              setProgramOpen(false);
            }}
          />
          {policiesOpen ? (
            <div className="footer-flyout footer-flyout-policies">
              <p className="flyout-label">Policies</p>
              <div className="flyout-menu-list">
                {studioFooterPolicyItems.map((item) => (
                  <StudioFooterFlyoutItem key={item.label} {...item} onClick={() => setPoliciesOpen(false)} />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </footer>
  );
}

function StudioMobileHeader({
  searchOpen,
  menuOpen,
  profileOpen,
  profile,
  searchQuery,
  onSearch,
  onSearchQueryChange,
  onSearchSubmit,
  onQuickTool,
  onMenu,
  onAi,
  onProfile,
  onMedia,
  onCloseMenu,
  onCloseProfile,
}) {
  const menuFlyout = menuOpen ? (
    <div id="studio-mobile-menu" className="header-flyout studio-mobile-header-flyout studio-mobile-menu-flyout" role="menu" aria-label="Page menu">
      <p className="flyout-label">Pages</p>
      <div className="flyout-menu-list">
        {studioHeaderMenuItems.map((item) => {
          const Icon = item.icon;
          return (
            <a key={item.label} className="flyout-menu-item" href={item.href} role="menuitem" onClick={onCloseMenu}>
              <span className="home-menu-icon">
                <Icon size={18} />
              </span>
              <span>{item.label}</span>
            </a>
          );
        })}
      </div>
    </div>
  ) : null;

  const searchFlyout = searchOpen ? (
    <div id="studio-mobile-search" className="header-flyout studio-mobile-header-flyout studio-mobile-search-flyout" role="dialog" aria-label="Studio search">
      <form className="studio-header-search-form" onSubmit={onSearchSubmit}>
        <Search size={16} />
        <input
          value={searchQuery}
          onChange={(event) => onSearchQueryChange(event.target.value)}
          placeholder="Search tools or assets"
          autoFocus
        />
      </form>
      <div className="studio-header-quick-grid">
        {mobileTools.slice(0, 6).map((tool) => {
          const Icon = tool.icon;
          return (
            <button key={tool.id} type="button" onClick={() => onQuickTool(tool)}>
              <Icon size={16} />
              <span>{tool.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  ) : null;

  return (
    <SharedTalyHeader
      shellClassName="taly-v2-shared-header-shell taly-live-shared-header-shell"
      menuOpen={menuOpen}
      menuControls="studio-mobile-menu"
      onMenuClick={onMenu}
      menuFlyout={menuFlyout}
      searchOpen={searchOpen}
      searchControls="studio-mobile-search"
      onSearchClick={onSearch}
      searchFlyout={searchFlyout}
      onAiClick={onAi}
      profileOpen={profileOpen}
      profileControls="studio-mobile-profile-menu"
      profileLabel={profile.authenticated ? "Profile" : "Guest menu"}
      onProfileClick={onProfile}
      profileAvatar={<StudioProfileAvatar profile={profile} size="sm" />}
      profileFlyout={profileOpen ? <StudioProfileMenu id="studio-mobile-profile-menu" profile={profile} onClose={onCloseProfile} mobile /> : null}
    />
  );
}

function StudioMobilePrimaryNav() {
  return (
    <nav className="studio-standalone-mobile-primary-nav" aria-label="Primary">
      <div className="studio-standalone-mobile-primary-nav-inner">
        {studioMobilePrimaryNavItems.map((item) => {
          const Icon = item.icon;
          const active = item.id === "upload";

          return (
            <a
              key={item.id}
              href={item.href}
              className={
                active
                  ? "studio-standalone-mobile-primary-nav-button is-active"
                  : "studio-standalone-mobile-primary-nav-button"
              }
              aria-current={active ? "page" : undefined}
            >
              <span className="studio-standalone-mobile-primary-nav-icon">
                <Icon className="h-5 w-5" />
              </span>
              <span>{item.label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}

function buildAiDraft(title, filterLabel) {
  const trimmedTitle = title.trim();
  const looksLikeGeneratedId = /^[a-f0-9]{24,}$/i.test(trimmedTitle.replace(/\s+/g, ""));
  const subject = trimmedTitle && trimmedTitle.length <= 60 && !looksLikeGeneratedId ? trimmedTitle : "this TALY edit";
  return {
    hook: `Watch ${subject} hit harder with ${filterLabel.toLowerCase()} stage energy.`,
    caption: `${subject} in ${filterLabel.toLowerCase()} mode.`,
    voiceover: `This is ${subject}. Clean frame, stronger pacing, and a finish built to win.`,
  };
}

function getTransitionVariant(label = "") {
  const normalized = label.toLowerCase();
  if (normalized.includes("cinematic") || normalized.includes("film") || normalized.includes("chrome")) return "glass";
  if (normalized.includes("slowmo") || normalized.includes("slow motion") || normalized.includes("velocity") || normalized.includes("ramp")) return "zoom";
  if (normalized.includes("epic") || normalized.includes("bang bang") || normalized.includes("peligrosa") || normalized.includes("impact") || normalized.includes("shock") || normalized.includes("trend")) return "flash";
  if (normalized.includes("car") || normalized.includes("porsche") || normalized.includes("g-class") || normalized.includes("trolley") || normalized.includes("drift") || normalized.includes("road")) return "slide";
  if (normalized.includes("iris")) return "iris";
  if (normalized.includes("flip") || normalized.includes("anticlock")) return "spin";
  if (normalized.includes("flash") || normalized.includes("strobe") || normalized.includes("shine") || normalized.includes("bright")) return "flash";
  if (normalized.includes("slide") || normalized.includes("rush") || normalized.includes("line") || normalized.includes("push")) return "slide";
  if (normalized.includes("glass") || normalized.includes("luma") || normalized.includes("film")) return "glass";
  if (normalized.includes("smoke") || normalized.includes("dust") || normalized.includes("aura") || normalized.includes("bokeh")) return "smoke";
  if (normalized.includes("zoom") || normalized.includes("shrink") || normalized.includes("ramp")) return "zoom";

  const hash = Array.from(label).reduce((total, character) => total + character.charCodeAt(0), 0);
  return transitionPreviewModes[hash % transitionPreviewModes.length];
}

function getTransitionPreview(label) {
  const variant = getTransitionVariant(label);
  return {
    variant,
    description: transitionPreviewCopy[variant] || "Video transition",
    ...(transitionPreviewDetails[variant] || transitionPreviewDetails.wipe),
  };
}

const stickerGlyphs = {
  Subscribe: "▶",
  "Tap In": "👆",
  Winner: "🏆",
  "Going Viral": "🚀",
  "Big Energy": "⚡",
  "Must Watch": "👀",
  "Play Again": "🔁",
  "Locked In": "🔒",
  Hype: "🔥",
  "Day One": "💎",
  "Coffee Cup": "☕",
  Trophy: "🏆",
  Star: "⭐",
  Polaroid: "📸",
  "Film Strip": "🎞️",
  Arrow: "➜",
  "Spark Burst": "✨",
  Timer: "⏱️",
  Spotlight: "🔦",
  Clapboard: "🎬",
  Panda: "🐼",
  "Side Eye Cat": "🐱",
  "Happy Dog": "🐶",
  "Chill Frog": "🐸",
  "Suprised Monkey": "🐵",
  Dolphin: "🐬",
  Owl: "🦉",
  Butterfly: "🦋",
  "Lion Roar": "🦁",
  "Bunny Hop": "🐰",
  Prayer: "🙏",
  "Cool Cat": "😎",
  "DJ Duck": "🦆",
  "Mic Drop": "🎤",
  Boom: "💥",
  "Power Up": "⚡",
  "Match Point": "🏁",
  "Mic Check": "🎙️",
  Snap: "🫰",
  Champion: "🥇",
  Fire: "🔥",
  "Heart Eyes": "😍",
  Crying: "😭",
  "Mind Blown": "🤯",
  Laughing: "😂",
  "Star Eyes": "🤩",
  "100": "💯",
  Party: "🎉",
  Sparkles: "✨",
  "Blue Heart": "💙",
  "Heart Frame": "💖",
  "Pink Bow": "🎀",
  "Cupid Arrow": "💘",
  "Kiss Mark": "💋",
  "Love Note": "💌",
  "Soft Cloud": "☁️",
  "Sweet Glow": "🌟",
  Blush: "😊",
  Forever: "∞",
  Locket: "🔐",
};

const stickerImages = {
  Subscribe: "/stickers/transparent/subscribe-premium-transparent.png",
  "Tap In": "/stickers/transparent/tap-in-premium-transparent.png",
  "Going Viral": "/stickers/transparent/going-viral-premium-transparent.png",
  "Big Energy": "/stickers/transparent/big-energy-premium-transparent.png",
  "Must Watch": "/stickers/transparent/must-watch-premium-transparent.png",
  "Play Again": "/stickers/transparent/play-again-premium-transparent.png",
  "Locked In": "/stickers/transparent/locked-in-premium-transparent.png",
  Hype: "/stickers/transparent/hype-premium-transparent.png",
  "Day One": "/stickers/transparent/day-one-premium-transparent.png",
  "Coffee Cup": "/stickers/transparent/coffee-cup-transparent.png",
  Trophy: "/stickers/transparent/trophy-transparent.png",
  Star: "/stickers/transparent/star-premium-transparent.png",
  Polaroid: "/stickers/transparent/polaroid-transparent.png",
  "Film Strip": "/stickers/transparent/film-strip-transparent.png",
  Arrow: "/stickers/transparent/arrow-premium-transparent.png",
  "Power Up": "/stickers/transparent/power-up-premium-transparent.png",
  Timer: "/stickers/transparent/timer-transparent.png",
  Clapboard: "/stickers/transparent/clapboard-transparent.png",
  Panda: "/stickers/transparent/panda-premium-transparent.png",
  Winner: "/stickers/transparent/trophy-transparent.png",
  "Side Eye Cat": "/stickers/transparent/side-eye-cat-transparent.png",
  "Happy Dog": "/stickers/transparent/happy-dog-transparent.png",
  "Chill Frog": "/stickers/transparent/chill-frog-transparent.png",
  "Suprised Monkey": "/stickers/transparent/suprised-monkey-transparent.png",
  "Lion Roar": "/stickers/transparent/lion-roar-transparent.png",
  "Bunny Hop": "/stickers/transparent/bunny-hop-transparent.png",
  "DJ Duck": "/stickers/transparent/dj-duck-transparent.png",
  Prayer: "/stickers/transparent/prayer-transparent.png",
  "Mic Drop": "/stickers/transparent/mic-drop-transparent.png",
  "Match Point": "/stickers/transparent/match-point-transparent.png",
  "Mic Check": "/stickers/transparent/mic-check-transparent.png",
  Fire: "/stickers/transparent/fire-transparent.png",
  "Heart Frame": "/stickers/transparent/heart-frame-transparent.png",
  "Pink Bow": "/stickers/transparent/pink-bow-transparent.png",
  "Cupid Arrow": "/stickers/transparent/cupid-arrow-transparent.png",
  "Kiss Mark": "/stickers/transparent/kiss-mark-transparent.png",
  "Love Note": "/stickers/transparent/love-note-transparent.png",
  "Soft Cloud": "/stickers/transparent/soft-cloud-transparent.png",
  "Sweet Glow": "/stickers/transparent/sweet-glow-transparent.png",
  Blush: "/stickers/transparent/blush-transparent.png",
  Forever: "/stickers/transparent/forever-transparent.png",
  Locket: "/stickers/transparent/locket-transparent.png",
  Snap: "/stickers/transparent/snap-transparent.png",
  "Cool Cat": "/stickers/transparent/cool-cat-transparent.png",
  Butterfly: "/stickers/transparent/butterfly-transparent.png",
  Owl: "/stickers/transparent/owl-transparent.png",
  Dolphin: "/stickers/transparent/dolphin-transparent.png",
  Spotlight: "/stickers/transparent/spotlight-transparent.png",
  "Spark Burst": "/stickers/transparent/spark-burst-transparent.png",
};

const textTemplateImages = {
  New: "/text-templates/transparent/new-3d-transparent.png",
  Trending: "/text-templates/transparent/trending-3d-transparent.png",
  Live: "/text-templates/transparent/live-3d-transparent.png",
  Exclusive: "/text-templates/transparent/exclusive-3d-transparent.png",
  Drop: "/text-templates/transparent/drop-3d-transparent.png",
  "Viral Content": "/text-templates/transparent/viral-content-3d-transparent.png",
  "Limited Edition": "/text-templates/transparent/limited-edition-3d-transparent.png",
  "Top Pick": "/text-templates/transparent/top-pick-3d-transparent.png",
  Featured: "/text-templates/transparent/featured-3d-transparent.png",
  "Just Posted": "/text-templates/transparent/just-posted-3d-transparent.png",
  Boom: "/text-templates/transparent/hit-boom-transparent.png",
  Danger: "/text-templates/transparent/hit-danger-transparent.png",
  Hit: "/text-templates/transparent/hit-hit-transparent.png",
  Insane: "/text-templates/transparent/hit-insane-transparent.png",
  Wild: "/text-templates/transparent/hit-wild-transparent.png",
  "Level Up": "/text-templates/transparent/hit-level-up-transparent.png",
  KO: "/text-templates/transparent/hit-ko-transparent.png",
  Slay: "/text-templates/transparent/hit-slay-transparent.png",
  Fire: "/text-templates/fire-word-template.jpeg",
  "Going Off": "/text-templates/transparent/hit-going-off-transparent.png",
  Share: "/text-templates/transparent/icon-share-transparent.png",
  Like: "/text-templates/transparent/icon-like-transparent.png",
  Follow: "/text-templates/transparent/icon-follow-transparent.png",
  Save: "/text-templates/transparent/icon-save-transparent.png",
  Subscribe: "/text-templates/transparent/icon-subscribe-transparent.png",
  "Click Gift": "/text-templates/transparent/icon-click-gift-transparent.png",
  Vote: "/text-templates/transparent/icon-vote-transparent.png",
  "My Profile": "/text-templates/transparent/icon-my-profile-transparent.png",
  Hashtag: "/text-templates/transparent/icon-hashtag-transparent.png",
  Comment: "/text-templates/transparent/icon-comment-transparent.png",
};

function createRowItems(items, sectionId) {
  return items.map((item, index) => ({
    id: `${sectionId}-${index + 1}`,
    title: item,
    accent: index % 3 === 0 ? "teal" : index % 3 === 1 ? "pink" : "gold",
    glyph: stickerGlyphs[item] || "✨",
    imageSrc: sectionId === "emoji" ? "" : stickerImages[item] || textTemplateImages[item] || "",
    isTextTemplate: Boolean(textTemplateImages[item]),
    motion: index % 4 === 0 ? "float" : index % 4 === 1 ? "bounce" : index % 4 === 2 ? "wiggle" : "pulse",
  }));
}

function getFilterPreview(item, sectionIndex, itemIndex) {
  const matched = filterPresets.find((preset) => preset.label.toLowerCase() === item.toLowerCase());
  const fallback = filterPresets[(itemIndex + sectionIndex) % filterPresets.length];
  const preset = matched || fallback;
  return {
    ...preset,
    previewImage: filterPreviewImageSource,
  };
}

function getFilterLook(preset) {
  const key = `${preset?.id || ""} ${preset?.label || ""} ${preset?.vibe || ""}`.toLowerCase();
  const base = {
    accent: "rgba(56, 189, 248, 0.2)",
    accentTwo: "rgba(244, 114, 182, 0.18)",
    wash: "rgba(255, 255, 255, 0.03)",
    shadow: "rgba(15, 23, 42, 0.16)",
    highlight: "rgba(255, 255, 255, 0.16)",
    grain: 0.12,
    vignette: 0.2,
    fade: 0.04,
  };

  if (key.includes("newspaper") || key.includes("newsprint") || key.includes("chrome") || key.includes("mirror")) {
    return { ...base, accent: "rgba(226, 232, 240, 0.16)", accentTwo: "rgba(30, 41, 59, 0.18)", wash: "rgba(255, 255, 255, 0.02)", grain: 0.22, vignette: 0.26 };
  }
  if (key.includes("warm") || key.includes("gold") || key.includes("beach") || key.includes("baguette") || key.includes("desert") || key.includes("flame")) {
    return { ...base, accent: "rgba(251, 146, 60, 0.2)", accentTwo: "rgba(244, 114, 182, 0.14)", wash: "rgba(255, 214, 170, 0.08)", shadow: "rgba(64, 30, 12, 0.14)", grain: 0.16, vignette: 0.24 };
  }
  if (key.includes("blue") || key.includes("cool") || key.includes("frost") || key.includes("ocean") || key.includes("mint")) {
    return { ...base, accent: "rgba(56, 189, 248, 0.22)", accentTwo: "rgba(45, 212, 191, 0.16)", wash: "rgba(198, 241, 255, 0.06)", shadow: "rgba(8, 30, 54, 0.18)", grain: 0.12, vignette: 0.22 };
  }
  if (key.includes("spring") || key.includes("fresh") || key.includes("garden") || key.includes("toy") || key.includes("pop") || key.includes("party")) {
    return { ...base, accent: "rgba(52, 211, 153, 0.2)", accentTwo: "rgba(236, 72, 153, 0.2)", wash: "rgba(220, 252, 231, 0.06)", grain: 0.1, vignette: 0.18 };
  }
  if (key.includes("film") || key.includes("tape") || key.includes("polaroid") || key.includes("booth") || key.includes("vhs")) {
    return { ...base, accent: "rgba(250, 204, 21, 0.15)", accentTwo: "rgba(239, 68, 68, 0.12)", wash: "rgba(255, 244, 214, 0.08)", shadow: "rgba(38, 20, 12, 0.18)", grain: 0.24, vignette: 0.28, fade: 0.1 };
  }
  if (key.includes("night") || key.includes("rush") || key.includes("hype") || key.includes("signal") || key.includes("glow")) {
    return { ...base, accent: "rgba(34, 211, 238, 0.24)", accentTwo: "rgba(217, 70, 239, 0.2)", wash: "rgba(20, 184, 166, 0.04)", shadow: "rgba(2, 6, 23, 0.26)", grain: 0.14, vignette: 0.32 };
  }
  return base;
}

function getFilterLookStyle(preset, strength = 84) {
  if (!preset || preset.id === "original" || preset.filter === "none") {
    return asCssProperties({
      "--filter-accent": "rgba(255, 255, 255, 0)",
      "--filter-accent-two": "rgba(255, 255, 255, 0)",
      "--filter-wash": "rgba(255, 255, 255, 0)",
      "--filter-shadow": "rgba(255, 255, 255, 0)",
      "--filter-highlight": "rgba(255, 255, 255, 0)",
      "--filter-grain-opacity": "0",
      "--filter-vignette-opacity": "0",
      "--filter-fade-opacity": "0",
    });
  }

  const look = getFilterLook(preset);
  const intensity = clamp((Number(strength) || 84) / 100, 0.25, 1);
  return asCssProperties({
    "--filter-accent": look.accent,
    "--filter-accent-two": look.accentTwo,
    "--filter-wash": look.wash,
    "--filter-shadow": look.shadow,
    "--filter-highlight": look.highlight,
    "--filter-grain-opacity": String(look.grain * intensity),
    "--filter-vignette-opacity": String(look.vignette * intensity),
    "--filter-fade-opacity": String(look.fade * intensity),
  });
}

function getFilterPreviewStyle(preset, strength, previewImage) {
  return asCssProperties({
    filter: preset.filter,
    "--filter-preview-image": `url(${previewImage || filterPreviewImageSource})`,
    ...getFilterLookStyle(preset, strength),
  });
}

function getFilterMeta(preset) {
  if (!preset || preset.id === "original" || preset.filter === "none") {
    return {
      tone: "Raw",
      score: 0,
    };
  }

  const key = `${preset?.id || ""} ${preset?.label || ""} ${preset?.vibe || ""}`.toLowerCase();
  const tone = key.includes("night") || key.includes("chrome") || key.includes("rush") ? "High contrast"
    : key.includes("warm") || key.includes("gold") || key.includes("desert") ? "Warm"
    : key.includes("blue") || key.includes("frost") || key.includes("ocean") || key.includes("mint") ? "Cool"
    : key.includes("film") || key.includes("tape") || key.includes("polaroid") || key.includes("booth") ? "Film"
    : key.includes("spring") || key.includes("fresh") || key.includes("garden") || key.includes("pop") ? "Vivid"
    : "Balanced";
  const contrast = /contrast\(([\d.]+)\)/.exec(preset?.filter || "")?.[1];
  const saturation = /saturate\(([\d.]+)\)/.exec(preset?.filter || "")?.[1];
  const score = Math.round((((Number(contrast) || 1.1) + (Number(saturation) || 1.12)) / 2) * 52);

  return {
    tone,
    score: clamp(score, 42, 96),
  };
}

function drawFilterLookOverlay(context, width, height, preset, strength = 84) {
  if (!preset || preset.id === "original" || preset.filter === "none") {
    return;
  }

  const look = getFilterLook(preset);
  const intensity = clamp((Number(strength) || 84) / 100, 0.25, 1);

  context.save();
  context.globalCompositeOperation = "screen";
  const highlight = context.createRadialGradient(width * 0.18, height * 0.12, 0, width * 0.18, height * 0.12, width * 0.72);
  highlight.addColorStop(0, `rgba(255, 255, 255, ${0.28 * intensity})`);
  highlight.addColorStop(1, "rgba(255, 255, 255, 0)");
  context.fillStyle = highlight;
  context.fillRect(0, 0, width, height);

  const wash = context.createLinearGradient(0, 0, width, height);
  wash.addColorStop(0, look.accent);
  wash.addColorStop(0.58, look.wash);
  wash.addColorStop(1, look.accentTwo);
  context.globalAlpha = 0.72 * intensity;
  context.fillStyle = wash;
  context.fillRect(0, 0, width, height);

  context.globalCompositeOperation = "multiply";
  context.globalAlpha = 0.9 * intensity;
  const vignette = context.createRadialGradient(width * 0.52, height * 0.42, width * 0.18, width * 0.52, height * 0.42, width * 0.78);
  vignette.addColorStop(0, "rgba(255, 255, 255, 0)");
  vignette.addColorStop(1, look.shadow);
  context.fillStyle = vignette;
  context.fillRect(0, 0, width, height);

  context.restore();
}

function getStickerVisual(label) {
  return {
    glyph: stickerGlyphs[label] || "✨",
    imageSrc: stickerImages[label] || "",
  };
}

function getEffectOverlayVideo(item) {
  return effectOverlayVideos[item] || "";
}

function getEffectPreviewType(item) {
  const key = String(item || "").toLowerCase();
  if (key.includes("blur") || key.includes("focus")) return "blur";
  if (key.includes("colorize") || key.includes("mono")) return "color";
  if (key.includes("beam") || key.includes("light") || key.includes("bloom") || key.includes("halo") || key.includes("laser") || key.includes("lens") || key.includes("stage")) return "light";
  if (key.includes("whiplash") || key.includes("velocity") || key.includes("rush") || key.includes("orbit") || key.includes("glide") || key.includes("tilt") || key.includes("push") || key.includes("slide") || key.includes("runway") || key.includes("wave move")) return "motion";
  if (key.includes("split") || key.includes("horizontal") || key.includes("fault") || key.includes("luma") || key.includes("prism")) return "split";
  if (key.includes("chromatic") || key.includes("chrome") || key.includes("glass")) return "color";
  if (key.includes("fade") || key.includes("old") || key.includes("film") || key.includes("retro") || key.includes("dream")) return "vintage";
  if (key.includes("flip") || key.includes("cube") || key.includes("spin") || key.includes("page") || key.includes("elevator")) return "transform";
  if (key.includes("portal") || key.includes("curtain") || key.includes("open") || key.includes("grand")) return "portal";
  if (key.includes("confetti") || key.includes("party") || key.includes("winner") || key.includes("flash") || key.includes("disco") || key.includes("beat") || key.includes("snap") || key.includes("hype")) return "pop";
  return "pulse";
}

function getEffectPreviewCopy(item) {
  return effectPreviewCopy[getEffectPreviewType(item)] || effectPreviewCopy.pulse;
}

function getEffectPreviewMeta(item) {
  const previewType = getEffectPreviewType(item);
  const meta = {
    blur: { timing: "Soft", layer: "Depth", intensity: 64 },
    light: { timing: "Sweep", layer: "Glow", intensity: 78 },
    motion: { timing: "Fast", layer: "Velocity", intensity: 86 },
    split: { timing: "Snap", layer: "Split", intensity: 82 },
    vintage: { timing: "Soft", layer: "Bloom", intensity: 58 },
    color: { timing: "Rich", layer: "Grade", intensity: 70 },
    transform: { timing: "Move", layer: "3D", intensity: 76 },
    portal: { timing: "Open", layer: "Reveal", intensity: 80 },
    pop: { timing: "Beat", layer: "Impact", intensity: 90 },
    pulse: { timing: "Pulse", layer: "Hit", intensity: 72 },
  };

  return meta[previewType] || meta.pulse;
}

function getEffectPreviewBadge(item) {
  if (getEffectOverlayVideo(item)) {
    return "OVERLAY";
  }

  const previewType = getEffectPreviewType(item);
  const labels = {
    blur: "GLASS",
    light: "GLOW",
    motion: "RAMP",
    split: "SPLIT",
    vintage: "BLOOM",
    color: "GRADE",
    transform: "3D",
    portal: "REVEAL",
    pop: "BEAT",
    pulse: "HIT",
  };
  return labels[previewType] || labels.pulse;
}

function getEffectPreviewImage(item, index = 0) {
  const seed = String(item || "")
    .split("")
    .reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return effectPreviewImageSources[(seed + index * 3) % effectPreviewImageSources.length];
}

function drawEffectVideoOverlay(context, video, width, height, alpha = 0.84) {
  if (!video || video.readyState < 2) {
    return;
  }

  const sourceWidth = video.videoWidth || width;
  const sourceHeight = video.videoHeight || height;
  const scale = Math.max(width / Math.max(1, sourceWidth), height / Math.max(1, sourceHeight));
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const drawX = (width - drawWidth) / 2;
  const drawY = (height - drawHeight) / 2;

  context.save();
  context.globalAlpha = clamp(alpha, 0, 1);
  context.globalCompositeOperation = "screen";
  context.drawImage(video, drawX, drawY, drawWidth, drawHeight);
  context.restore();
}

function getEffectPreviewAccent(item, index = 0) {
  const seed = String(item || "")
    .split("")
    .reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const hue = (seed * 17 + index * 31) % 360;
  const secondHue = (hue + 74 + (index % 4) * 18) % 360;
  const thirdHue = (hue + 154 + (index % 3) * 24) % 360;

  return asCssProperties({
    "--effect-hue": hue,
    "--effect-accent": `hsl(${hue} 88% 62%)`,
    "--effect-accent-2": `hsl(${secondHue} 88% 66%)`,
    "--effect-accent-3": `hsl(${thirdHue} 92% 72%)`,
    "--effect-tilt": `${(index % 5) * 3 - 6}deg`,
    "--effect-delay": `${(index % 5) * -120}ms`,
    "--effect-intensity": 0.84,
  });
}

function getTextEffectPreviewType(item) {
  const key = String(item || "").toLowerCase();
  const exactTypes = {
    "rgb hit": "rgb-hit",
    "cheer burst": "cheer",
    "tape drop": "tape",
    "soft shadow": "soft-shadow",
    "win marker": "win-marker",
    "arena flash": "arena-flash",
    "crush cut": "crush",
    "letter paint": "paint",
    "marker art": "marker-art",
    "canvas ink": "canvas",
    "sketch line": "sketch",
    "color pencil": "pencil",
  };

  if (exactTypes[key]) return exactTypes[key];
  if (key.includes("neon")) return "neon";
  if (key.includes("chromatic") || key.includes("rgb")) return "chromatic";
  if (key.includes("holo")) return "holo";
  if (key.includes("scan")) return "scanline";
  if (key.includes("pulse")) return "pulse";
  if (key.includes("flux")) return "flux";
  if (key.includes("acid")) return "acid";
  if (key.includes("waveform")) return "waveform";
  if (key.includes("nova") || key.includes("burst") || key.includes("cheer")) return "burst";
  if (key.includes("outline")) return "outline";
  if (key.includes("glass") || key.includes("stroke")) return "glass";
  if (key.includes("bar") || key.includes("tape")) return "label";
  if (key.includes("magazine")) return "magazine";
  if (key.includes("stamp")) return "stamp";
  if (key.includes("shadow")) return "shadow";
  if (key.includes("press")) return "press";
  if (key.includes("emboss")) return "emboss";
  if (key.includes("halftone")) return "halftone";
  if (key.includes("comic")) return "comic";
  if (key.includes("battle") || key.includes("arena") || key.includes("win")) return "arena";
  if (key.includes("pixel")) return "pixel";
  if (key.includes("static")) return "static";
  if (key.includes("ultra") || key.includes("crush")) return "impact";
  if (key.includes("brush") || key.includes("paint")) return "brush";
  if (key.includes("felt") || key.includes("marker")) return "marker";
  if (key.includes("ink")) return "ink";
  if (key.includes("script") || key.includes("sketch") || key.includes("pencil")) return "handmade";
  if (key.includes("foam")) return "foam";
  return "glow";
}

function getDefaultOverlayPosition(type, index = 0) {
  const baseByType = {
    text: { x: 50, y: 18 },
    caption: { x: 50, y: 64 },
    sticker: { x: 32, y: 26 },
  };
  const base = baseByType[type] || { x: 50, y: 24 };
  return {
    x: clamp(base.x + (index % 3) * 6, 14, 74),
    y: clamp(base.y + Math.floor(index / 3) * 10, 10, 68),
  };
}

function getDefaultOverlaySize(type) {
  if (type === "sticker") return 26;
  if (type === "caption") return 48;
  if (type === "text") return 36;
  return 32;
}

function getOverlaySizeBounds(type) {
  if (type === "sticker") return { min: 14, max: 46 };
  if (type === "caption") return { min: 30, max: 82 };
  if (type === "text") return { min: 18, max: 72 };
  return { min: 16, max: 64 };
}

function keepOverlayInSafeArea(x, y, widthPercent = 28, heightPercent = 12) {
  let nextX = clamp(x, widthPercent / 2, 100 - widthPercent / 2);
  let nextY = clamp(y, heightPercent / 2, 100 - heightPercent / 2);

  const overlapsZone = (zone) =>
    nextX + widthPercent / 2 > zone.left &&
    nextX - widthPercent / 2 < zone.right &&
    nextY + heightPercent / 2 > zone.top &&
    nextY - heightPercent / 2 < zone.bottom;

  BATTLE_BLOCKED_ZONES.forEach((zone) => {
    if (!overlapsZone(zone)) {
      return;
    }

    const shiftAbove = zone.top - heightPercent / 2 - 2;
    const shiftLeft = zone.left - widthPercent / 2 - 2;

    if (zone.top >= 65) {
      nextY = clamp(shiftAbove, heightPercent / 2, 100 - heightPercent / 2);
    } else {
      nextX = clamp(shiftLeft, widthPercent / 2, 100 - widthPercent / 2);
    }
  });

  return { x: nextX, y: nextY };
}

function getAudioFrequency(label, type = "music") {
  const seed = String(label || "")
    .split("")
    .reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const base = type === "sfx" ? 360 : 180;
  const spread = type === "sfx" ? 220 : 120;
  return base + (seed % spread);
}

function getEditedExportMimeType() {
  if (typeof MediaRecorder === "undefined") {
    return "";
  }

  return [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1.4d401f,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ].find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

function getExportCanvasSize(quality) {
  if (quality === "4K") {
    return { width: 2160, height: 3840, bitrate: 45000000, frameRate: 60, audioBitrate: 256000 };
  }
  if (quality === "Platform") {
    return { width: 1080, height: 1920, bitrate: 12000000, frameRate: 30, audioBitrate: 192000 };
  }
  return { width: 1080, height: 1920, bitrate: 24000000, frameRate: 60, audioBitrate: 256000 };
}

function isMp4ExportMimeType(mimeType = "") {
  return String(mimeType || "").toLowerCase().startsWith("video/mp4");
}

function getKeyframedFrameOptions(project, currentSeconds, durationSeconds, fallbackFrame) {
  const progress = durationSeconds > 0 ? clamp(currentSeconds / durationSeconds, 0, 1) : 0;
  const eased = 0.5 - Math.cos(progress * Math.PI) / 2;
  const cropTransform = normalizeCropTransform(project.cropTransform || {
    scale: project.zoom,
    offsetX: project.mediaX,
    offsetY: project.mediaY,
  });
  const hasManualCrop = project.frameId === "custom" || !isDefaultCropTransform(cropTransform);
  const baseZoom = Math.max(1, hasManualCrop ? cropTransform.scale : project.zoom || 1);
  const baseX = hasManualCrop ? cropTransform.offsetX : project.mediaX ?? fallbackFrame.mediaX ?? 50;
  const baseY = hasManualCrop ? cropTransform.offsetY : project.mediaY ?? fallbackFrame.mediaY ?? 50;
  const baseTranslateX = hasManualCrop ? cropTransform.translateX : 0;
  const baseTranslateY = hasManualCrop ? cropTransform.translateY : 0;
  const stabilizedZoom = project.stabilizationOn ? 0.08 : 0;
  const baseFrame = { translateX: baseTranslateX, translateY: baseTranslateY };

  if (project.keyframePreset === "push-in") {
    return { ...baseFrame, zoom: baseZoom + stabilizedZoom + eased * 0.24, mediaX: baseX, mediaY: baseY };
  }
  if (project.keyframePreset === "pan-left") {
    return { ...baseFrame, zoom: baseZoom + stabilizedZoom + 0.12, mediaX: clamp(baseX + 12 - eased * 24, 0, 100), mediaY: baseY };
  }
  if (project.keyframePreset === "pan-right") {
    return { ...baseFrame, zoom: baseZoom + stabilizedZoom + 0.12, mediaX: clamp(baseX - 12 + eased * 24, 0, 100), mediaY: baseY };
  }
  if (project.keyframePreset === "reveal-rise") {
    return { ...baseFrame, zoom: baseZoom + stabilizedZoom + eased * 0.1, mediaX: baseX, mediaY: clamp(baseY + 10 - eased * 18, 0, 100) };
  }

  return { ...baseFrame, zoom: baseZoom + stabilizedZoom, mediaX: baseX, mediaY: baseY };
}

function downloadExportBlob(blob, filename) {
  const exportUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = exportUrl;
  link.download = filename;
  link.rel = "noopener";
  document.body?.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(exportUrl), 15000);
}

async function downloadVideoSourceFast(src, filename = "taly-source-video") {
  const sourceUrl = String(src || "").trim();

  if (!sourceUrl) {
    throw new Error("No source video is available to download.");
  }

  const safeFilename = `${String(filename || "taly-source-video").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-") || "taly-source-video"}.mp4`;

  if (sourceUrl.startsWith("blob:") || sourceUrl.startsWith("data:")) {
    const link = document.createElement("a");
    link.href = sourceUrl;
    link.download = safeFilename;
    link.rel = "noopener";
    document.body?.appendChild(link);
    link.click();
    link.remove();
    return;
  }

  try {
    const response = await fetch(sourceUrl, { mode: "cors" });
    if (!response.ok) {
      throw new Error("Source fetch failed.");
    }
    const blob = await response.blob();
    downloadExportBlob(blob, safeFilename);
  } catch {
    const link = document.createElement("a");
    link.href = sourceUrl;
    link.download = safeFilename;
    link.rel = "noopener noreferrer";
    link.target = "_blank";
    document.body?.appendChild(link);
    link.click();
    link.remove();
  }
}

function revokeObjectUrlsAfterDetach(urls) {
  const uniqueUrls = Array.from(new Set((urls || []).filter(Boolean)));
  if (uniqueUrls.length === 0 || typeof window === "undefined") {
    return;
  }

  window.setTimeout(() => {
    uniqueUrls.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    });
  }, 750);
}

function waitForMediaEvent(node, eventName) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      node.removeEventListener(eventName, handleEvent);
      node.removeEventListener("error", handleError);
    };
    const handleEvent = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(new Error("Media could not load."));
    };
    node.addEventListener(eventName, handleEvent, { once: true });
    node.addEventListener("error", handleError, { once: true });
  });
}

async function loadExportImage(src, cache) {
  if (!src) {
    return null;
  }
  if (cache.has(src)) {
    return cache.get(src);
  }

  const image = new Image();
  image.crossOrigin = "anonymous";
  const promise = new Promise((resolve) => {
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
  });
  image.src = src;
  cache.set(src, promise);
  return promise;
}

function drawCoverVideoFrame(context, video, width, height, zoom = 1, mediaX = 50, mediaY = 50, translateX = 0, translateY = 0) {
  const videoWidth = video.videoWidth || width;
  const videoHeight = video.videoHeight || height;
  const baseScale = Math.max(width / videoWidth, height / videoHeight) * Math.max(1, zoom || 1);
  const drawWidth = videoWidth * baseScale;
  const drawHeight = videoHeight * baseScale;
  const overflowX = Math.max(0, drawWidth - width);
  const overflowY = Math.max(0, drawHeight - height);
  const drawX = -overflowX * clamp(mediaX, 0, 100) / 100 + translateX;
  const drawY = -overflowY * clamp(mediaY, 0, 100) / 100 + translateY;

  context.drawImage(video, drawX, drawY, drawWidth, drawHeight);
}

function drawStudioVideoFrame(context, video, width, height, project, frameOptions) {
  if (project.backgroundMode !== "cutout") {
    drawCoverVideoFrame(context, video, width, height, frameOptions.zoom, frameOptions.mediaX, frameOptions.mediaY, frameOptions.translateX, frameOptions.translateY);
    return;
  }

  context.save();
  context.filter = "blur(18px) brightness(0.62) saturate(1.18)";
  drawCoverVideoFrame(context, video, width, height, frameOptions.zoom + 0.18, frameOptions.mediaX, frameOptions.mediaY, frameOptions.translateX, frameOptions.translateY);
  context.filter = "none";
  context.fillStyle = "rgba(0, 0, 0, 0.28)";
  context.fillRect(0, 0, width, height);
  context.restore();

  context.save();
  context.beginPath();
  context.roundRect(width * 0.08, height * 0.055, width * 0.84, height * 0.84, width * 0.075);
  context.clip();
  drawCoverVideoFrame(context, video, width, height, frameOptions.zoom + 0.04, frameOptions.mediaX, frameOptions.mediaY, frameOptions.translateX, frameOptions.translateY);
  context.restore();
}

function drawExportTransition(context, video, width, height, transitionRow, progress, frameOptions) {
  const variant = getTransitionVariant(transitionRow.label);
  const eased = 0.5 - Math.cos(clamp(progress, 0, 1) * Math.PI) / 2;
  const pulse = Math.sin(clamp(progress, 0, 1) * Math.PI);
  const drawFrame = (zoom = 1, mediaX = frameOptions.mediaX, mediaY = frameOptions.mediaY) => {
    drawCoverVideoFrame(context, video, width, height, (frameOptions.zoom || 1) * zoom, mediaX, mediaY, frameOptions.translateX, frameOptions.translateY);
  };

  context.save();
  context.globalCompositeOperation = "screen";

  if (variant === "zoom") {
    context.globalAlpha = 0.38 * pulse;
    context.filter = `blur(${7 * pulse}px) brightness(${1.08 + 0.28 * pulse}) saturate(1.28)`;
    drawFrame(1 + 0.2 * pulse);
    context.globalAlpha = 0.26 * pulse;
    context.translate((0.5 - eased) * width * 0.035, 0);
    drawFrame(1 + 0.12 * pulse);
  } else if (variant === "slide") {
    context.globalAlpha = 0.42 * pulse;
    context.filter = `blur(${4 * pulse}px) brightness(1.16)`;
    context.translate((1 - eased) * width * 0.18, 0);
    drawFrame(1.04);
    context.globalAlpha = 0.34 * pulse;
    context.translate(-width * 0.34, 0);
    drawFrame(1.08);
  } else if (variant === "glass") {
    context.globalAlpha = 0.34 + 0.28 * pulse;
    context.filter = `blur(${2 + 8 * pulse}px) contrast(1.22) brightness(1.14)`;
    context.beginPath();
    context.rect(width * (eased - 0.22), 0, width * 0.44, height);
    context.clip();
    context.translate((0.5 - eased) * width * 0.08, 0);
    drawFrame(1.08);
  } else if (variant === "iris") {
    context.globalAlpha = 0.4 * pulse;
    context.filter = "brightness(1.22) saturate(1.18)";
    context.beginPath();
    context.arc(width / 2, height / 2, Math.max(width, height) * (0.18 + 0.78 * eased), 0, Math.PI * 2);
    context.clip();
    drawFrame(1.04 + 0.1 * pulse);
  } else if (variant === "smoke") {
    context.globalAlpha = 0.28 + 0.3 * pulse;
    context.filter = `blur(${12 * pulse}px) brightness(1.08) saturate(0.92)`;
    drawFrame(1.04);
  } else if (variant === "spin") {
    context.globalAlpha = 0.34 * pulse;
    context.filter = `blur(${5 * pulse}px) contrast(1.2)`;
    context.translate(width / 2, height / 2);
    context.rotate((eased - 0.5) * 0.12);
    context.translate(-width / 2, -height / 2);
    drawFrame(1.08 + 0.08 * pulse);
  } else if (variant === "wipe") {
    context.globalAlpha = 0.38 * pulse;
    context.filter = "brightness(1.18) saturate(1.22)";
    context.beginPath();
    context.rect(0, 0, width * eased, height);
    context.clip();
    drawFrame(1.04);
  } else {
    context.globalAlpha = 0.42 * pulse;
    context.filter = `brightness(${1.2 + 0.55 * pulse}) saturate(1.32)`;
    drawFrame(1.02 + 0.06 * pulse);
  }

  context.restore();
  context.save();
  context.globalCompositeOperation = "screen";

  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, `rgba(20, 184, 166, ${0.18 * pulse})`);
  gradient.addColorStop(0.46, `rgba(255, 255, 255, ${variant === "flash" ? 0.46 * pulse : 0.2 * pulse})`);
  gradient.addColorStop(1, `rgba(244, 114, 182, ${0.2 * pulse})`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.globalAlpha = 0.34 * pulse;
  context.translate(width * (-0.85 + eased * 1.75), 0);
  context.rotate(-0.18);
  context.fillStyle = "rgba(255, 255, 255, 0.72)";
  context.fillRect(0, -height * 0.2, width * 0.14, height * 1.4);
  context.restore();
}

function drawExportText(context, row, width, height) {
  const safePosition = keepOverlayInSafeArea(
    typeof row.x === "number" ? row.x : getDefaultOverlayPosition(row.type).x,
    typeof row.y === "number" ? row.y : getDefaultOverlayPosition(row.type).y,
    typeof row.size === "number" ? row.size : getDefaultOverlaySize(row.type),
    row.type === "caption" ? 12 : 14,
  );
  const text = String(row.label || "").slice(0, 90);
  const boxWidth = (clamp(row.size || getDefaultOverlaySize(row.type), 18, 82) / 100) * width;
  const fontSize = Math.max(34, Math.round(width * (row.type === "caption" ? 0.042 : 0.052)));
  const x = (safePosition.x / 100) * width;
  const y = (safePosition.y / 100) * height;
  const lines = [];
  const words = text.split(/\s+/).filter(Boolean);
  let currentLine = "";

  context.save();
  context.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";

  words.forEach((word) => {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (context.measureText(candidate).width > boxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = candidate;
    }
  });
  if (currentLine) {
    lines.push(currentLine);
  }

  const lineHeight = fontSize * 1.08;
  const totalHeight = Math.max(lineHeight, lines.length * lineHeight);
  const backgroundWidth = Math.min(width * 0.88, boxWidth + width * 0.08);
  const backgroundHeight = totalHeight + height * 0.022;
  const radius = Math.min(28, backgroundHeight * 0.24);

  context.fillStyle = row.type === "caption" ? "rgba(0, 0, 0, 0.58)" : "rgba(0, 0, 0, 0.28)";
  context.beginPath();
  context.roundRect(x - backgroundWidth / 2, y - backgroundHeight / 2, backgroundWidth, backgroundHeight, radius);
  context.fill();
  context.lineWidth = Math.max(3, width * 0.004);
  context.strokeStyle = "rgba(0, 0, 0, 0.72)";
  context.fillStyle = "#ffffff";
  lines.slice(0, 3).forEach((line, index) => {
    const lineY = y - ((Math.min(lines.length, 3) - 1) * lineHeight) / 2 + index * lineHeight;
    context.strokeText(line, x, lineY);
    context.fillText(line, x, lineY);
  });
  context.restore();
}

function buildCaptionSegments(text, durationSeconds) {
  const cleaned = String(text || "")
    .replace(/\b(um+|uh+|like|you know|sort of|kind of)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const source = sentences.length > 0 ? sentences : ["Watch this moment", "Vote for the stronger edit", "Built in TALY Studio"];
  const rowCount = Math.min(6, source.length);
  const segmentWidth = 100 / Math.max(rowCount, 1);

  return source.slice(0, rowCount).map((line, index) => ({
    label: line.replace(/[.!?]+$/, "").slice(0, 72),
    start: clamp(index * segmentWidth, 0, 94),
    end: clamp((index + 1) * segmentWidth - 2, index * segmentWidth + 5, 100),
    durationSeconds: durationSeconds / Math.max(rowCount, 1),
  }));
}

function parseCaptionTimestamp(rawTimestamp) {
  const normalized = String(rawTimestamp || "").trim().replace(",", ".");
  const parts = normalized.split(":").map((part) => Number(part));
  if (parts.some((part) => Number.isNaN(part))) {
    return null;
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

function parseCaptionFileText(fileText, durationSeconds) {
  const normalized = String(fileText || "").replace(/\r/g, "").trim();
  if (!normalized) {
    return [];
  }

  const duration = Math.max(1, durationSeconds || MAX_TALY_VIDEO_DURATION_SECONDS);
  const timedBlocks = [];
  const blockPattern = /(?:^|\n)(?:\d+\s*\n)?(\d{1,2}:\d{2}(?::\d{2})?[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[,.]\d{1,3})(?:[^\n]*)\n([\s\S]*?)(?=\n{2,}|$)/g;
  let match = blockPattern.exec(normalized);

  while (match) {
    const startSeconds = parseCaptionTimestamp(match[1]);
    const endSeconds = parseCaptionTimestamp(match[2]);
    const label = match[3]
      .split("\n")
      .map((line) => line.replace(/<[^>]+>/g, "").trim())
      .filter(Boolean)
      .join(" ");

    if (label && startSeconds !== null && endSeconds !== null && endSeconds > startSeconds) {
      timedBlocks.push({
        label: label.slice(0, 72),
        start: clamp((startSeconds / duration) * 100, 0, 96),
        end: clamp((endSeconds / duration) * 100, 4, 100),
      });
    }
    match = blockPattern.exec(normalized);
  }

  if (timedBlocks.length > 0) {
    return timedBlocks.slice(0, 8);
  }

  const lrcRows = normalized
    .split("\n")
    .map((line) => {
      const lrcMatch = line.match(/^\[(\d{1,2}:\d{2}(?:[,.]\d{1,3})?)\]\s*(.+)$/);
      if (!lrcMatch) {
        return null;
      }
      return {
        seconds: parseCaptionTimestamp(lrcMatch[1]),
        label: lrcMatch[2].trim().slice(0, 72),
      };
    })
    .filter((row) => row && row.label && row.seconds !== null);

  if (lrcRows.length > 0) {
    return lrcRows.slice(0, 8).map((row, index, rows) => {
      const nextSeconds = rows[index + 1]?.seconds ?? row.seconds + Math.max(2.5, duration / Math.max(rows.length, 1));
      return {
        label: row.label,
        start: clamp((row.seconds / duration) * 100, 0, 96),
        end: clamp((nextSeconds / duration) * 100 - 1, 4, 100),
      };
    });
  }

  return buildCaptionSegments(normalized, duration);
}

function buildSceneMarkers(durationSeconds) {
  const beats = durationSeconds >= 45 ? 6 : durationSeconds >= 28 ? 5 : 4;
  return Array.from({ length: beats }, (_, index) => ({
    start: clamp((index / beats) * 100, 0, 92),
    end: clamp(((index + 1) / beats) * 100, 8, 100),
    label: index === 0 ? "Hook" : index === beats - 1 ? "Payoff" : `Beat ${index + 1}`,
  }));
}

async function drawExportSticker(context, row, width, height, imageCache) {
  const visual = getStickerVisual(row.label);
  const safePosition = keepOverlayInSafeArea(
    typeof row.x === "number" ? row.x : getDefaultOverlayPosition(row.type).x,
    typeof row.y === "number" ? row.y : getDefaultOverlayPosition(row.type).y,
    typeof row.size === "number" ? row.size : getDefaultOverlaySize(row.type),
    row.size || getDefaultOverlaySize(row.type),
  );
  const size = (clamp(row.size || getDefaultOverlaySize(row.type), 14, 46) / 100) * width;
  const x = (safePosition.x / 100) * width;
  const y = (safePosition.y / 100) * height;
  const image = await loadExportImage(visual.imageSrc || row.imageSrc, imageCache);

  context.save();
  if (image) {
    context.drawImage(image, x - size / 2, y - size / 2, size, size);
  } else {
    context.font = `800 ${Math.round(size * 0.62)}px system-ui, "Apple Color Emoji", sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#ffffff";
    context.strokeStyle = "rgba(0, 0, 0, 0.68)";
    context.lineWidth = Math.max(4, size * 0.05);
    context.strokeText(visual.glyph || row.label, x, y);
    context.fillText(visual.glyph || row.label, x, y);
  }
  context.restore();
}

export default function CreatorStudioStandalone() {
  const stageCanvasRef = useRef(null);
  const videoRef = useRef(null);
  const compareVideoRef = useRef(null);
  const mobileVideoRef = useRef(null);
  const mobileCompareVideoRef = useRef(null);
  const effectOverlayVideoRef = useRef(null);
  const fileInputRef = useRef(null);
  const audioInputRef = useRef(null);
  const captionInputRef = useRef(null);
  const stageDragDepthRef = useRef(0);
  const audioContextRef = useRef(null);
  const previewAudioRef = useRef(null);
  const previewAudioTimeoutRef = useRef(null);
  const playbackAudioRef = useRef(new Map());
  const videoClipsRef = useRef([]);
  const timelineDragMovedRef = useRef(false);
  const assetDragSuppressClickRef = useRef(false);
  const undoStackRef = useRef([]);
  const redoStackRef = useRef([]);
  const isApplyingHistoryRef = useRef(false);
  const historyReadyRef = useRef(false);
  const lastHistorySnapshotRef = useRef(null);
  const [project, setProject] = useState(defaultState);
  const [videoUrl, setVideoUrl] = useState("");
  const [videoName, setVideoName] = useState("No video selected");
  const [videoDuration, setVideoDuration] = useState(14);
  const [videoClips, setVideoClips] = useState([]);
  const [videoTimelineFrame, setVideoTimelineFrame] = useState("");
  const [status, setStatus] = useState("Studio ready.");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportQuality, setExportQuality] = useState("1080p");
  const [exportRendering, setExportRendering] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [compareOn, setCompareOn] = useState(false);
  const [guidesOn, setGuidesOn] = useState(true);
  const [comparePosition, setComparePosition] = useState(52);
  const [captionDraft, setCaptionDraft] = useState("");
  const [transcriptDraft, setTranscriptDraft] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState(templateCards[0].id);
  const [selectedStickerCategory, setSelectedStickerCategory] = useState(stickerCategories[0].id);
  const [selectedTextTab, setSelectedTextTab] = useState("templates");
  const [selectedTextItem, setSelectedTextItem] = useState("Default");
  const [selectedAudioTab, setSelectedAudioTab] = useState("music");
  const [selectedTransitionId, setSelectedTransitionId] = useState("Cinematic Healing");
  const [pendingTransitionBoundary, setPendingTransitionBoundary] = useState(null);
  const [selectedEffectId, setSelectedEffectId] = useState("");
  const [selectedLibraryFilter, setSelectedLibraryFilter] = useState("");
  const [selectedFilterSection, setSelectedFilterSection] = useState("all");
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [studioSearchOpen, setStudioSearchOpen] = useState(false);
  const [studioSearchQuery, setStudioSearchQuery] = useState("");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [studioProfile, setStudioProfile] = useState(readStudioProfileSnapshot);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [aiDraft, setAiDraft] = useState(() => buildAiDraft(defaultState.title, "Balanced"));
  const [storageLoaded, setStorageLoaded] = useState(false);
  const [mobileDrawerMode, setMobileDrawerMode] = useState("media");
  const [stageDragActive, setStageDragActive] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [timelineRows, setTimelineRows] = useState([]);
  const [selectedTimelineRowId, setSelectedTimelineRowId] = useState("video");
  const [dragTrimState, setDragTrimState] = useState(null);
  const [dragTimelineClipState, setDragTimelineClipState] = useState(null);
  const [dragOverlayState, setDragOverlayState] = useState(null);
  const [assetDragState, setAssetDragState] = useState(null);
  const [resizeOverlayState, setResizeOverlayState] = useState(null);
  const [dragMediaState, setDragMediaState] = useState(null);
  const [cropEditorOpen, setCropEditorOpen] = useState(false);
  const [draftCrop, setDraftCrop] = useState(() => normalizeCropTransform(defaultCropTransform));
  const [historyVersion, setHistoryVersion] = useState(0);
  const [previewAudioId, setPreviewAudioId] = useState("");
  const [battleSubmission, setBattleSubmission] = useState(null);
  const [isMobileViewport, setIsMobileViewport] = useState(() => {
    if (typeof window === "undefined") {
      return false;
    }

    return window.matchMedia("(max-width: 780px)").matches;
  });

  useEffect(() => {
    const refreshStudioProfile = () => setStudioProfile(readStudioProfileSnapshot());
    refreshStudioProfile();
    window.addEventListener("storage", refreshStudioProfile);
    window.addEventListener("focus", refreshStudioProfile);
    return () => {
      window.removeEventListener("storage", refreshStudioProfile);
      window.removeEventListener("focus", refreshStudioProfile);
    };
  }, []);

  const activeFilter = useMemo(
    () => filterPresets.find((preset) => preset.id === project.filterId) || filterPresets[0],
    [project.filterId],
  );
  const filterIsActive = activeFilter.id !== "original" && activeFilter.filter !== "none";
  const activeFilterCss = filterIsActive ? activeFilter.filter : "none";
  const activeFilterLookStyle = useMemo(
    () => getFilterLookStyle(activeFilter, project.filterStrength),
    [activeFilter, project.filterStrength],
  );
  const activeSpeed = useMemo(
    () => speedPresets.find((preset) => preset.id === project.speedId) || speedPresets[1],
    [project.speedId],
  );
  const activeFrame = useMemo(
    () => framePresets.find((preset) => preset.id === project.frameId) || framePresets[0],
    [project.frameId],
  );
  const activeExportMode = useMemo(
    () => exportModes.find((mode) => mode.id === project.exportMode) || exportModes[0],
    [project.exportMode],
  );
  const effectIsActive = Boolean(selectedEffectId);
  const selectedEffectType = useMemo(() => (selectedEffectId ? getEffectPreviewType(selectedEffectId) : "none"), [selectedEffectId]);
  const selectedEffectMeta = useMemo(() => (selectedEffectId ? getEffectPreviewMeta(selectedEffectId) : { timing: "None", layer: "Raw", intensity: 0 }), [selectedEffectId]);
  const selectedEffectOverlayVideo = useMemo(() => (selectedEffectId ? getEffectOverlayVideo(selectedEffectId) : ""), [selectedEffectId]);
  const effectStrength = effectIsActive ? clamp(Number(project.effectStrength ?? 84) || 84, 20, 100) : 0;
  const effectIntensityStyle = useMemo(
    () => asCssProperties({
      "--effect-strength": effectStrength,
      "--effect-intensity": effectStrength / 100,
    }),
    [effectStrength],
  );
  const filteredEffectSections = useMemo(() => {
    const query = selectedLibraryFilter.trim().toLowerCase();
    return effectSections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => {
          if (!query) return true;
          const type = getEffectPreviewType(item);
          const meta = getEffectPreviewMeta(item);
          return [item, section.label, type, meta.timing, meta.layer, getEffectPreviewCopy(item)]
            .join(" ")
            .toLowerCase()
            .includes(query);
        }),
      }))
      .filter((section) => section.items.length > 0);
  }, [selectedLibraryFilter]);
  const filteredFilterSections = useMemo(() => {
    const query = selectedLibraryFilter.trim().toLowerCase();
    return filterSections
      .filter((section) => selectedFilterSection === "all" || section.id === selectedFilterSection)
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => {
          if (!query) return true;
          const preview = getFilterPreview(item, 0, 0);
          const meta = getFilterMeta(preview);
          return [item, section.label, preview.vibe, meta.tone].join(" ").toLowerCase().includes(query);
        }),
      }))
      .filter((section) => section.items.length > 0);
  }, [selectedFilterSection, selectedLibraryFilter]);
  const activeDesktopTool = desktopTools.find((tool) => tool.id === project.desktopToolId) || desktopTools[0];
  const activeMobileTool = mobileTools.find((tool) => tool.id === project.mobileToolId) || mobileTools[0];
  const committedCrop = useMemo(
    () => {
      const savedCrop = normalizeCropTransform(project.cropTransform || defaultCropTransform);
      if (project.frameId === "custom" || !isDefaultCropTransform(savedCrop)) {
        return savedCrop;
      }

      return normalizeCropTransform({
        scale: project.zoom || 1,
        offsetX: activeFrame.mediaX,
        offsetY: activeFrame.mediaY,
      });
    },
    [activeFrame.mediaX, activeFrame.mediaY, project.cropTransform, project.frameId, project.zoom],
  );
  const previewProject = useMemo(
    () => (cropEditorOpen ? applyCropTransformToProject(project, draftCrop) : project),
    [cropEditorOpen, draftCrop, project],
  );
  const clipTiming = useMemo(() => getVideoClipTiming(project), [project]);
  const trimStartSeconds = useMemo(() => (videoDuration * clipTiming.sourceStart) / 100, [clipTiming.sourceStart, videoDuration]);
  const trimEndSeconds = useMemo(() => (videoDuration * clipTiming.sourceEnd) / 100, [clipTiming.sourceEnd, videoDuration]);
  const trimDuration = Math.max(0, trimEndSeconds - trimStartSeconds);
  const clipTimelineStartSeconds = useMemo(() => (videoDuration * clipTiming.timelineStart) / 100, [clipTiming.timelineStart, videoDuration]);
  const clipTimelineEndSeconds = useMemo(() => clipTimelineStartSeconds + trimDuration, [clipTimelineStartSeconds, trimDuration]);
  const selectedStickerSet = stickerCategories.find((category) => category.id === selectedStickerCategory) || stickerCategories[0];
  const displayedElapsedTime = videoUrl ? formatTime(trimStartSeconds) : "0:00";
  const displayedDurationTime = videoUrl ? formatTime(videoDuration) : "0:00";
  const effectiveDuration = videoUrl ? videoDuration : 0;
  const uploadedClipCount = videoClips.length || (videoUrl ? 1 : 0);
  const sequencedVideoDuration = useMemo(() => {
    if (videoClips.length > 0) {
      return videoClips.reduce((total, clip) => total + Math.max(Number(clip.duration) || 0, 0), 0);
    }

    return effectiveDuration;
  }, [effectiveDuration, videoClips]);
  const activeClipSequenceStartSeconds = useMemo(() => {
    if (videoClips.length === 0 || !videoUrl) {
      return 0;
    }

    let cursor = 0;
    for (const clip of videoClips) {
      if (clip.url === videoUrl) {
        return cursor;
      }
      cursor += Math.max(Number(clip.duration) || 0, 0);
    }

    return 0;
  }, [videoClips, videoUrl]);
  const timelineDuration = sequencedVideoDuration || effectiveDuration;
  const timelineCurrentTime = videoClips.length > 0 ? activeClipSequenceStartSeconds + currentTime : currentTime;
  const playheadPercent = timelineDuration > 0 ? clamp((timelineCurrentTime / timelineDuration) * 100, 0, 100) : 0;
  const clipStartPercent = clamp(clipTiming.timelineStart, 0, 100);
  const clipWidthPercent = clamp(clipTiming.duration, 4, 100);
  const videoTimelineClips = useMemo(() => {
    if (videoClips.length > 0) {
      const totalDuration = videoClips.reduce((total, clip) => total + Math.max(Number(clip.duration) || 0, 1), 0) || videoClips.length;
      let cursor = 0;
      let secondsCursor = 0;

      return videoClips.map((clip, index) => {
        const clipDuration = Math.max(Number(clip.duration) || 0, 1);
        const sequenceStartSeconds = secondsCursor;
        const rawWidth = (clipDuration / totalDuration) * VIDEO_TIMELINE_CLIP_AREA_PERCENT;
        const width = index === videoClips.length - 1 ? Math.max(4, VIDEO_TIMELINE_CLIP_AREA_PERCENT - cursor) : clamp(rawWidth, 4, VIDEO_TIMELINE_CLIP_AREA_PERCENT);
        const timelineClip = {
          ...clip,
          sequenceStartSeconds,
          sequenceEndSeconds: sequenceStartSeconds + clipDuration,
          left: clamp(cursor, 0, 96),
          width: clamp(width, 4, VIDEO_TIMELINE_CLIP_AREA_PERCENT - clamp(cursor, 0, VIDEO_TIMELINE_CLIP_AREA_PERCENT - 4)),
        };
        cursor = Math.min(VIDEO_TIMELINE_CLIP_AREA_PERCENT, cursor + width);
        secondsCursor += clipDuration;
        return timelineClip;
      });
    }

    if (!videoUrl) {
      return [];
    }

    return [
      {
        id: "active-video",
        name: videoName,
        url: videoUrl,
        frame: videoTimelineFrame,
        left: clipStartPercent,
        width: clamp(Math.min(clipWidthPercent, VIDEO_TIMELINE_CLIP_AREA_PERCENT - clipStartPercent), 4, VIDEO_TIMELINE_CLIP_AREA_PERCENT),
      },
    ];
  }, [clipStartPercent, clipWidthPercent, videoClips, videoName, videoTimelineFrame, videoUrl]);
  const appendUploadLeftPercent = useMemo(() => {
    const lastTimelineClip = videoTimelineClips[videoTimelineClips.length - 1];
    if (!lastTimelineClip) {
      return 50;
    }

    return clamp(lastTimelineClip.left + lastTimelineClip.width + 1.25, 2, 96);
  }, [videoTimelineClips]);
  const keyframedFrame = useMemo(
    () => getKeyframedFrameOptions(previewProject, currentTime, effectiveDuration, activeFrame),
    [activeFrame, currentTime, effectiveDuration, previewProject],
  );
  const previewMediaObjectPosition = `${clamp(keyframedFrame.mediaX, 0, 100)}% ${clamp(keyframedFrame.mediaY, 0, 100)}%`;
  const previewMediaTransform = `translate(${keyframedFrame.translateX || 0}px, ${keyframedFrame.translateY || 0}px) scale(${keyframedFrame.zoom})`;
  const overlayRows = useMemo(() => timelineRows.filter((row) => !["audio", "template", "transition"].includes(row.type)), [timelineRows]);
  const transitionRows = useMemo(() => timelineRows.filter((row) => row.type === "transition"), [timelineRows]);
  const betweenVideoTransitionRows = useMemo(() => transitionRows.filter((row) => row.placement === "between-videos"), [transitionRows]);
  const timelineTransitionRows = useMemo(() => transitionRows.filter((row) => row.placement !== "between-videos"), [transitionRows]);
  const videoTransitionBoundaries = useMemo(() => {
    if (videoTimelineClips.length <= 1 || timelineDuration <= 0) {
      return [];
    }

    return videoTimelineClips.slice(0, -1).map((clip, index) => {
      const nextClip = videoTimelineClips[index + 1];
      const seconds = clamp(Number(clip.sequenceEndSeconds) || 0, 0, timelineDuration);
      const centerPercent = clamp((seconds / timelineDuration) * 100, 0, 100);
      const existingTransition = betweenVideoTransitionRows.find((row) => {
        const matchesClips = row.fromClipId === clip.id && row.toClipId === nextClip?.id;
        const rowCenter = ((Number(row.start) || 0) + (Number(row.end) || 0)) / 2;
        return matchesClips || Math.abs(rowCenter - centerPercent) < 0.75;
      });

      return {
        id: `boundary-${clip.id}-${nextClip?.id || index}`,
        index,
        seconds,
        centerPercent,
        displayLeft: clamp(clip.left + clip.width, 2, 98),
        fromClipId: clip.id,
        toClipId: nextClip?.id || "",
        fromLabel: clip.name || `Clip ${index + 1}`,
        toLabel: nextClip?.name || `Clip ${index + 2}`,
        hasTransition: Boolean(existingTransition),
      };
    });
  }, [betweenVideoTransitionRows, timelineDuration, videoTimelineClips]);
  const templateRows = useMemo(() => timelineRows.filter((row) => row.type === "template"), [timelineRows]);
  const audioRows = useMemo(() => timelineRows.filter((row) => row.type === "audio"), [timelineRows]);
  const videoAudioOn = project.videoAudioOn ?? project.audioOn ?? false;
  const selectedTimelineRow = selectedTimelineRowId === "video" ? null : timelineRows.find((row) => row.id === selectedTimelineRowId) || null;
  const selectedEditableTextRow = selectedTimelineRow && ["text", "caption"].includes(selectedTimelineRow.type) ? selectedTimelineRow : null;
  const activeTimelineAudioRows = useMemo(
    () => audioRows.filter((row) => playheadPercent >= row.start && playheadPercent <= row.end),
    [audioRows, playheadPercent],
  );
  const battleReadiness = useMemo(() => runBattleEligibilityCheck(), [effectiveDuration, sequencedVideoDuration, timelineRows, trimDuration, uploadedClipCount, videoClips, videoUrl]);
  const readinessSummary = useMemo(() => {
    const approvedCount = battleReadiness.checks.filter((check) => check.approved).length;
    return {
      approvedCount,
      totalCount: battleReadiness.checks.length,
      ready: battleReadiness.approved,
      layerCount: timelineRows.length,
      audioCount: audioRows.length,
      overlayCount: overlayRows.length,
    };
  }, [audioRows.length, battleReadiness, overlayRows.length, timelineRows.length]);
  const activeTimelineTransitionRow = useMemo(
    () => transitionRows.find((row) => playheadPercent >= row.start && playheadPercent <= row.end) || null,
    [playheadPercent, transitionRows],
  );
  const activeTransitionVariant = activeTimelineTransitionRow ? getTransitionVariant(activeTimelineTransitionRow.label) : "";
  const activeStageRows = useMemo(
    () => overlayRows.filter((row) => playheadPercent >= row.start && playheadPercent <= row.end),
    [overlayRows, playheadPercent],
  );
  const renderActiveStageOverlays = () =>
    videoUrl ? (
      <div className="studio-standalone-text-overlay">
        {activeStageRows.map((row) => renderStageOverlay(row))}
      </div>
    ) : null;
  const timelineMarkers = useMemo(() => {
    const markerCount = timelineDuration > 0 ? Math.min(5, Math.max(3, Math.floor(timelineDuration / 8) + 1)) : 5;

    return Array.from({ length: markerCount }, (_, index) => {
      const ratio = markerCount === 1 ? 0 : index / (markerCount - 1);
      return {
        label: formatTime(timelineDuration * ratio),
        position: ratio * 100,
      };
    });
  }, [timelineDuration]);
  const hasDraggedFiles = (dataTransfer) => {
    if (!dataTransfer) {
      return false;
    }

    if ((dataTransfer.files?.length || 0) > 0) {
      return true;
    }

    return Array.from(dataTransfer.items || []).some((item) => item.kind === "file");
  };

  const getDroppedMediaFiles = async (dataTransfer) => {
    if (!dataTransfer) {
      return [];
    }

    const directFiles = Array.from(dataTransfer.files || []);
    const itemFiles = Array.from(dataTransfer.items || [])
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile?.())
      .filter(Boolean);

    const allFiles = [...directFiles, ...itemFiles];
    return allFiles.filter((file) => isLikelyVideoFile(file));
  };

  const isLikelyVideoFile = (file) => {
    if (!(file instanceof File)) {
      return false;
    }

    return file.type.startsWith("video/") || VIDEO_FILE_EXTENSION_RE.test(file.name || "");
  };

  const ensureAudioContext = async () => {
    if (typeof window === "undefined") {
      return null;
    }

    const AudioContextClass = window.AudioContext || window["webkitAudioContext"];
    if (!AudioContextClass) {
      return null;
    }

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContextClass();
    }

    if (audioContextRef.current.state === "suspended") {
      try {
        await audioContextRef.current.resume();
      } catch {}
    }

    return audioContextRef.current;
  };

  const stopPreviewAudio = () => {
    if (previewAudioTimeoutRef.current) {
      window.clearTimeout(previewAudioTimeoutRef.current);
      previewAudioTimeoutRef.current = null;
    }
    if (previewAudioRef.current) {
      if (previewAudioRef.current.kind === "element") {
        previewAudioRef.current.audio.pause();
        previewAudioRef.current.audio.currentTime = 0;
      } else {
        try {
          previewAudioRef.current.oscillator.stop();
        } catch {}
        try {
          previewAudioRef.current.oscillator.disconnect();
          previewAudioRef.current.gain.disconnect();
        } catch {}
      }
      previewAudioRef.current = null;
    }
    setPreviewAudioId("");
  };

  const stopPlaybackAudio = () => {
    playbackAudioRef.current.forEach((entry) => {
      if (entry.kind === "element") {
        entry.audio.pause();
        entry.audio.currentTime = 0;
      } else {
        try {
          entry.oscillator.stop();
        } catch {}
        try {
          entry.oscillator.disconnect();
          entry.gain.disconnect();
        } catch {}
      }
    });
    playbackAudioRef.current.clear();
  };

  const stopPlaybackAudioRow = (rowId) => {
    const entry = playbackAudioRef.current.get(rowId);
    if (!entry) {
      return;
    }

    if (entry.kind === "element") {
      entry.audio.pause();
      entry.audio.currentTime = 0;
    } else {
      try {
        entry.oscillator.stop();
      } catch {}
      try {
        entry.oscillator.disconnect();
        entry.gain.disconnect();
      } catch {}
    }
    playbackAudioRef.current.delete(rowId);
  };

  const getTimelineAudioSourceTime = (row) => {
    if (!row || effectiveDuration <= 0) {
      return 0;
    }

    const rowStartSeconds = (effectiveDuration * row.start) / 100;
    const elapsedInRow = Math.max(0, currentTime - rowStartSeconds);
    return row.durationSeconds > 0 ? clamp(elapsedInRow, 0, row.durationSeconds) : elapsedInRow;
  };

  const getTimelineAudioVolume = () => clamp((project.volume || 70) / 100, 0, 1);

  const handlePreviewAudio = async (track, type = "music") => {
    if (previewAudioId === track.id) {
      stopPreviewAudio();
      setStatus(`${track.title} preview paused.`);
      return;
    }

    stopPreviewAudio();
    if (track.src) {
      const audio = new Audio(track.src);
      audio.preload = "auto";
      audio.muted = false;
      audio.volume = type === "sfx" ? 0.78 : 0.62;
      audio.currentTime = 0;
      previewAudioRef.current = { kind: "element", audio };
      audio.addEventListener("ended", stopPreviewAudio, { once: true });
      setPreviewAudioId(track.id);
      setStatus(`Previewing ${track.title}.`);
      const playAttempt = audio.play();
      if (playAttempt?.catch) {
        playAttempt.catch(() => {
          stopPreviewAudio();
          setStatus(`${track.title} could not be played. Try the play button again.`);
        });
      }
      return;
    }

    const context = await ensureAudioContext();
    if (!context) {
      setStatus("Audio preview is not available in this browser.");
      return;
    }

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type === "sfx" ? "square" : "triangle";
    oscillator.frequency.value = getAudioFrequency(track.title, type);
    gain.gain.value = type === "sfx" ? 0.038 : 0.03;
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    previewAudioRef.current = { kind: "oscillator", oscillator, gain };
    setPreviewAudioId(track.id);
    setStatus(`Previewing ${track.title}.`);
    previewAudioTimeoutRef.current = window.setTimeout(() => {
      stopPreviewAudio();
    }, type === "sfx" ? 900 : 1400);
  };

  const handleAddAudioTrack = (track, type = "music") => {
    const nextRow = addTimelineRow({
      type: "audio",
      label: track.title,
      detail: track.artist || "TALY Audio",
      src: track.src || "",
      durationSeconds: track.durationSeconds || 0,
      audioType: type,
    });
    if (nextRow) {
      setSelectedTimelineRowId(nextRow.id);
      setStatus(`${track.title} added to the timeline.`);
    } else {
      setStatus(`${track.title} is ready.`);
    }
  };

  const historySnapshot = useMemo(
    () => ({
      project,
      videoName,
      videoDuration,
      compareOn,
      guidesOn,
      comparePosition,
      captionDraft,
      transcriptDraft,
      selectedTemplateId,
      selectedStickerCategory,
      selectedTextTab,
      selectedTextItem,
      selectedAudioTab,
      selectedTransitionId,
      selectedEffectId,
      selectedLibraryFilter,
      selectedFilterSection,
      aiDraft,
      mobileDrawerMode,
      timelineRows,
      selectedTimelineRowId,
      exportQuality,
      backgroundMode: project.backgroundMode,
      stabilizationOn: project.stabilizationOn,
      keyframePreset: project.keyframePreset,
      sceneAssistOn: project.sceneAssistOn,
    }),
    [
      aiDraft,
      captionDraft,
      compareOn,
      comparePosition,
      exportQuality,
      guidesOn,
      mobileDrawerMode,
      project,
      selectedAudioTab,
      selectedEffectId,
      selectedLibraryFilter,
      selectedStickerCategory,
      selectedTemplateId,
      selectedTextItem,
      selectedTextTab,
      selectedFilterSection,
      selectedTimelineRowId,
      selectedTransitionId,
      timelineRows,
      transcriptDraft,
      videoDuration,
      videoName,
    ],
  );

  const applyHistorySnapshot = (snapshot) => {
    isApplyingHistoryRef.current = true;
    setProject(snapshot.project);
    setVideoName(snapshot.videoName);
    setVideoDuration(snapshot.videoDuration);
    setCompareOn(snapshot.compareOn);
    setGuidesOn(snapshot.guidesOn);
    setComparePosition(snapshot.comparePosition);
    setCaptionDraft(snapshot.captionDraft);
    setTranscriptDraft(snapshot.transcriptDraft);
    setSelectedTemplateId(snapshot.selectedTemplateId);
    setSelectedStickerCategory(snapshot.selectedStickerCategory);
    setSelectedTextTab(snapshot.selectedTextTab);
    setSelectedTextItem(snapshot.selectedTextItem);
    setSelectedAudioTab(snapshot.selectedAudioTab);
    setSelectedTransitionId(snapshot.selectedTransitionId);
    setSelectedEffectId(snapshot.selectedEffectId || "");
    setSelectedLibraryFilter(snapshot.selectedLibraryFilter || "");
    setSelectedFilterSection(snapshot.selectedFilterSection || "all");
    setAiDraft(snapshot.aiDraft);
    setMobileDrawerMode(snapshot.mobileDrawerMode);
    setTimelineRows(snapshot.timelineRows);
    setSelectedTimelineRowId(snapshot.selectedTimelineRowId);
    setExportQuality(snapshot.exportQuality);
  };

  const handleUndo = () => {
    const previousSnapshot = undoStackRef.current.pop();
    if (!previousSnapshot) {
      setStatus("Nothing to undo yet.");
      return;
    }

    redoStackRef.current.push(JSON.parse(JSON.stringify(historySnapshot)));
    applyHistorySnapshot(previousSnapshot);
    setHistoryVersion((current) => current + 1);
    setStatus("Undo applied.");
  };

  const handleRedo = () => {
    const nextSnapshot = redoStackRef.current.pop();
    if (!nextSnapshot) {
      setStatus("Nothing to redo yet.");
      return;
    }

    undoStackRef.current.push(JSON.parse(JSON.stringify(historySnapshot)));
    applyHistorySnapshot(nextSnapshot);
    setHistoryVersion((current) => current + 1);
    setStatus("Redo applied.");
  };

  useEffect(() => {
    document.documentElement.classList.add("taly-creator-studio-route");
    document.body.classList.add("taly-creator-studio-route");

    return () => {
      document.documentElement.classList.remove("taly-creator-studio-route");
      document.body.classList.remove("taly-creator-studio-route");
    };
  }, []);

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseClient();

    if (!supabase) {
      setStudioProfile(readStudioProfileSnapshot());
      return undefined;
    }

    const syncStudioProfile = async (session) => {
      if (!active || !session?.user) {
        if (active) {
          setStudioProfile(readStudioProfileSnapshot());
        }
        return;
      }

      let profileRow = null;

      try {
        const [profile] = await loadPublicProfiles({ ids: [session.user.id] });
        profileRow = profile || null;
      } catch {
        profileRow = null;
      }

      if (!active) {
        return;
      }

      const nextProfile = buildStudioProfileFromSession(session, profileRow);
      if (nextProfile) {
        setStudioProfile(nextProfile);
      }
    };

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        void syncStudioProfile(data?.session || null);
      })
      .catch(() => {
        void syncStudioProfile(null);
      });

    const {
      data: { subscription } = {},
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncStudioProfile(session);
    });

    const handleStorage = (event) => {
      if ([TALY_PREVIEW_AUTH_KEY, TALY_PREVIEW_ACCOUNT_KEY, TALY_CREATOR_PROFILE_KEY].includes(event.key)) {
        void syncStudioProfile(null);
      }
    };

    window.addEventListener("storage", handleStorage);

    return () => {
      active = false;
      window.removeEventListener("storage", handleStorage);
      subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const preventWindowFileDrop = (event) => {
      if (!hasDraggedFiles(event.dataTransfer)) {
        return;
      }

      event.preventDefault();
    };

    window.addEventListener("dragover", preventWindowFileDrop);
    window.addEventListener("drop", preventWindowFileDrop);

    return () => {
      window.removeEventListener("dragover", preventWindowFileDrop);
      window.removeEventListener("drop", preventWindowFileDrop);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const mediaQuery = window.matchMedia("(max-width: 900px)");
    const handleViewportChange = () => setIsMobileViewport(mediaQuery.matches);
    handleViewportChange();
    mediaQuery.addEventListener?.("change", handleViewportChange);
    return () => {
      mediaQuery.removeEventListener?.("change", handleViewportChange);
    };
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("taly-creator-studio-standalone");
      if (!saved) {
        return;
      }
      const parsed = JSON.parse(saved);
      if (parsed?.project) {
        const parsedSourceStart = typeof parsed.project.sourceStart === "number" ? parsed.project.sourceStart : parsed.project.trimStart;
        const parsedSourceEnd = typeof parsed.project.sourceEnd === "number" ? parsed.project.sourceEnd : parsed.project.trimEnd;
        const sourceStart = clamp(Number(parsedSourceStart) || 0, 0, 99);
        const sourceEnd = clamp(Number(parsedSourceEnd) || 100, sourceStart + 1, 100);
        const duration = Math.max(1, sourceEnd - sourceStart);
        setProject((current) => ({
          ...current,
          ...parsed.project,
          trimStart: sourceStart,
          trimEnd: sourceEnd,
          sourceStart,
          sourceEnd,
          timelineStart: clamp(Number(parsed.project.timelineStart) || 0, 0, 100 - duration),
          duration,
          videoAudioOn: typeof parsed.project.videoAudioOn === "boolean" ? parsed.project.videoAudioOn : current.videoAudioOn,
          desktopToolId: parsed.project.desktopToolId === "templates" ? "media" : parsed.project.desktopToolId || current.desktopToolId,
          mobileToolId:
            parsed.project.mobileToolId === "overlay" || parsed.project.mobileToolId === "templates"
              ? "elements"
              : parsed.project.mobileToolId || current.mobileToolId,
        }));
      }
      if (typeof parsed?.videoName === "string") {
        setVideoName(parsed.videoName);
      }
      if (Array.isArray(parsed?.timelineRows)) {
        setTimelineRows(
          parsed.timelineRows
            .filter((row) => row.type !== "template")
            .map((row, index) => ({
              ...row,
              x: typeof row.x === "number" ? row.x : getDefaultOverlayPosition(row.type, index).x,
              y: typeof row.y === "number" ? row.y : getDefaultOverlayPosition(row.type, index).y,
              size: typeof row.size === "number" ? row.size : getDefaultOverlaySize(row.type),
            })),
        );
      }
      if (typeof parsed?.selectedTimelineRowId === "string") {
        setSelectedTimelineRowId(parsed.selectedTimelineRowId);
      }
      setCaptionDraft("");
      setTranscriptDraft("");
    } catch {}
    setStorageLoaded(true);
  }, []);

  useEffect(() => {
    if (!storageLoaded) {
      return;
    }

    try {
      window.localStorage.setItem(
        "taly-creator-studio-standalone",
        JSON.stringify({ project, videoName, timelineRows, selectedTimelineRowId, captionDraft, transcriptDraft, aiDraft }),
      );
    } catch {}
  }, [aiDraft, captionDraft, project, selectedTimelineRowId, storageLoaded, timelineRows, transcriptDraft, videoName]);

  useEffect(() => {
    if (!historyReadyRef.current) {
      historyReadyRef.current = true;
      lastHistorySnapshotRef.current = JSON.parse(JSON.stringify(historySnapshot));
      return;
    }

    if (isApplyingHistoryRef.current) {
      isApplyingHistoryRef.current = false;
      lastHistorySnapshotRef.current = JSON.parse(JSON.stringify(historySnapshot));
      return;
    }

    if (lastHistorySnapshotRef.current) {
      undoStackRef.current.push(lastHistorySnapshotRef.current);
    }
    if (undoStackRef.current.length > 80) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    lastHistorySnapshotRef.current = JSON.parse(JSON.stringify(historySnapshot));
    setHistoryVersion((current) => current + 1);
  }, [historySnapshot]);

  useEffect(() => {
    const syncVideoNode = (node, { active = true, muted = false } = {}) => {
      if (!(node instanceof HTMLVideoElement)) {
        return;
      }

      node.muted = muted;
      node.playbackRate = activeSpeed.value;
      node.volume = !muted && videoAudioOn ? clamp(project.volume / 100, 0, 1) : 0;
      node.style.filter = compareOn ? "none" : activeFilterCss;

      if (videoUrl && active) {
        const localTimelineTime = clamp(currentTime - clipTimelineStartSeconds, 0, trimDuration || 0);
        const sourceTime = clamp(trimStartSeconds + localTimelineTime, trimStartSeconds, trimEndSeconds || effectiveDuration || 0);
        if (Math.abs((node.currentTime || 0) - sourceTime) > 0.12) {
          node.currentTime = sourceTime;
        }

        if (isPlaying && currentTime >= clipTimelineStartSeconds && currentTime < clipTimelineEndSeconds) {
          const playback = node.play();
          if (playback?.catch) {
            playback.catch(() => {});
          }
        } else {
          node.pause();
        }
      } else {
        node.pause();
      }
    };

    syncVideoNode(videoRef.current, { active: !isMobileViewport, muted: isMobileViewport || !videoAudioOn });
    syncVideoNode(compareVideoRef.current, { active: !isMobileViewport && compareOn, muted: true });
    syncVideoNode(mobileVideoRef.current, { active: isMobileViewport, muted: !isMobileViewport || !videoAudioOn });
    syncVideoNode(mobileCompareVideoRef.current, { active: isMobileViewport && compareOn, muted: true });
  }, [
    activeFilterCss,
    activeSpeed.value,
    clipTimelineEndSeconds,
    clipTimelineStartSeconds,
    compareOn,
    currentTime,
    effectiveDuration,
    isPlaying,
    isMobileViewport,
    project.volume,
    trimDuration,
    trimEndSeconds,
    trimStartSeconds,
    videoAudioOn,
    videoUrl,
  ]);

  useEffect(() => {
    const node = effectOverlayVideoRef.current;
    if (!(node instanceof HTMLVideoElement)) {
      return;
    }

    node.playbackRate = activeSpeed.value;
    const overlayDuration = Number(node.duration) || 0;
    if (overlayDuration > 0) {
      const overlayTime = currentTime % overlayDuration;
      if (Math.abs((node.currentTime || 0) - overlayTime) > 0.28) {
        node.currentTime = overlayTime;
      }
    }

    if (selectedEffectOverlayVideo && videoUrl && isPlaying) {
      const playback = node.play();
      if (playback?.catch) {
        playback.catch(() => {});
      }
    } else {
      node.pause();
    }
  }, [activeSpeed.value, currentTime, isPlaying, selectedEffectOverlayVideo, videoUrl]);

  useEffect(() => {
    videoClipsRef.current = videoClips;
  }, [videoClips]);

  useEffect(() => {
    return () => {
      videoClipsRef.current.forEach((clip) => {
        if (!clip.url) {
          return;
        }
        try {
          URL.revokeObjectURL(clip.url);
        } catch {}
      });
      stopPreviewAudio();
      stopPlaybackAudio();
      if (audioContextRef.current?.state && audioContextRef.current.state !== "closed") {
        try {
          audioContextRef.current.close();
        } catch {}
      }
    };
  }, []);

  const handleTogglePlayback = useCallback(() => {
    if (!videoUrl) {
      setStatus("Upload a video before playing.");
      return;
    }

    if (effectiveDuration > 0 && (currentTime < clipTimelineStartSeconds || currentTime >= clipTimelineEndSeconds)) {
      setCurrentTime(clipTimelineStartSeconds);
    }

    if (!isPlaying && audioRows.length > 0) {
      ensureAudioContext();
    }

    setIsPlaying((current) => !current);
  }, [audioRows.length, clipTimelineEndSeconds, clipTimelineStartSeconds, currentTime, effectiveDuration, isPlaying, videoUrl]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      const isMeta = event.metaKey || event.ctrlKey;

      if (event.key === " " && !event.target.closest("input, textarea")) {
        event.preventDefault();
        handleTogglePlayback();
      }

      if (isMeta && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setStatus("Split queued on the timeline.");
      }

      if (isMeta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      }

      if (isMeta && event.key === "+") {
        event.preventDefault();
        setStatus("Timeline zoomed in.");
      }

      if (isMeta && event.key === "-") {
        event.preventDefault();
        setStatus("Timeline zoomed out.");
      }

      if (event.key.toLowerCase() === "s" && !isMeta && !event.target.closest("input, textarea")) {
        event.preventDefault();
        setGuidesOn((current) => !current);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleRedo, handleTogglePlayback, handleUndo]);

  useEffect(() => {
    if (!dragTrimState) {
      return undefined;
    }

    const handlePointerMove = (event) => {
      const percent = clamp(((event.clientX - dragTrimState.left) / dragTrimState.width) * 100, 0, 100);

      if (dragTrimState.rowId === "video") {
        if (dragTrimState.edge === "start") {
          const sourceDelta = percent - clipTiming.timelineStart;
          const nextSourceStart = clamp(clipTiming.sourceStart + sourceDelta, 0, clipTiming.sourceEnd - 1);
          const nextDuration = Math.max(1, clipTiming.sourceEnd - nextSourceStart);
          const nextTimelineStart = clamp(percent, 0, 100 - nextDuration);
          handlePatchProject({
            trimStart: nextSourceStart,
            sourceStart: nextSourceStart,
            timelineStart: nextTimelineStart,
            duration: nextDuration,
          });
        } else {
          const nextSourceEnd = clamp(clipTiming.sourceStart + (percent - clipTiming.timelineStart), clipTiming.sourceStart + 1, 100);
          handlePatchProject({
            trimEnd: nextSourceEnd,
            sourceEnd: nextSourceEnd,
            duration: Math.max(1, nextSourceEnd - clipTiming.sourceStart),
          });
        }
        return;
      }

      setTimelineRows((current) =>
        current.map((row) => {
          if (row.id !== dragTrimState.rowId) {
            return row;
          }

          if (dragTrimState.edge === "start") {
            return { ...row, start: Math.min(percent, row.end - 1) };
          }

          return { ...row, end: Math.max(percent, row.start + 1) };
        }),
      );
    };

    const handlePointerUp = () => {
      setDragTrimState(null);
    };

    window.addEventListener("mousemove", handlePointerMove);
    window.addEventListener("mouseup", handlePointerUp);

    return () => {
      window.removeEventListener("mousemove", handlePointerMove);
      window.removeEventListener("mouseup", handlePointerUp);
    };
  }, [clipTiming, dragTrimState]);

  useEffect(() => {
    if (!dragTimelineClipState) {
      return undefined;
    }

    const handlePointerMove = (event) => {
      const deltaPercent = ((event.clientX - dragTimelineClipState.startClientX) / dragTimelineClipState.width) * 100;
      if (Math.abs(event.clientX - dragTimelineClipState.startClientX) > 3) {
        timelineDragMovedRef.current = true;
      }

      const clipWidth = Math.max(1, dragTimelineClipState.startEnd - dragTimelineClipState.startStart);
      const nextStart = clamp(dragTimelineClipState.startStart + deltaPercent, 0, 100 - clipWidth);
      const nextEnd = nextStart + clipWidth;

      if (dragTimelineClipState.rowId === "video") {
        handlePatchProject({
          timelineStart: nextStart,
          duration: clipTiming.duration,
        });
        return;
      }

      setTimelineRows((current) =>
        current.map((row) =>
          row.id === dragTimelineClipState.rowId
            ? {
                ...row,
                start: nextStart,
                end: nextEnd,
              }
            : row,
        ),
      );
    };

    const handlePointerUp = () => {
      setDragTimelineClipState(null);
      if (timelineDragMovedRef.current) {
        setStatus(dragTimelineClipState.rowId === "video" ? "Video clip moved on the timeline." : "Timeline clip moved.");
      }
    };

    window.addEventListener("mousemove", handlePointerMove);
    window.addEventListener("mouseup", handlePointerUp);

    return () => {
      window.removeEventListener("mousemove", handlePointerMove);
      window.removeEventListener("mouseup", handlePointerUp);
    };
  }, [dragTimelineClipState]);

  useEffect(() => {
    if (!dragOverlayState) {
      return undefined;
    }

    const handlePointerMove = (event) => {
      const relativeX = ((event.clientX - dragOverlayState.stageLeft) / dragOverlayState.stageWidth) * 100;
      const relativeY = ((event.clientY - dragOverlayState.stageTop) / dragOverlayState.stageHeight) * 100;
      const safePosition = keepOverlayInSafeArea(relativeX, relativeY, dragOverlayState.widthPercent, dragOverlayState.heightPercent);

      setTimelineRows((current) =>
        current.map((row) => (row.id === dragOverlayState.rowId ? { ...row, x: safePosition.x, y: safePosition.y } : row)),
      );
    };

    const handlePointerUp = () => {
      setDragOverlayState(null);
    };

    window.addEventListener("mousemove", handlePointerMove);
    window.addEventListener("mouseup", handlePointerUp);

    return () => {
      window.removeEventListener("mousemove", handlePointerMove);
      window.removeEventListener("mouseup", handlePointerUp);
    };
  }, [dragOverlayState]);

  useEffect(() => {
    if (!assetDragState) {
      return undefined;
    }

    const getDropTarget = (clientX, clientY) => {
      const pointElement = document.elementFromPoint(clientX, clientY);
      const canvas =
        pointElement?.closest?.(".studio-standalone-stage-canvas, .studio-standalone-mobile-canvas") ||
        Array.from(document.querySelectorAll(".studio-standalone-stage-canvas, .studio-standalone-mobile-canvas")).find((node) => {
          const rect = node.getBoundingClientRect();
          return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
        });
      const rect = canvas?.getBoundingClientRect?.();

      if (!rect || rect.width <= 0 || rect.height <= 0 || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
        return null;
      }

      const size = getDefaultOverlaySize(assetDragState.type);
      const widthPercent = assetDragState.type === "sticker" ? size : Math.max(22, size);
      const heightPercent = assetDragState.type === "caption" ? 12 : 14;
      const rawX = ((clientX - rect.left) / rect.width) * 100;
      const rawY = ((clientY - rect.top) / rect.height) * 100;
      const safePosition = keepOverlayInSafeArea(rawX, rawY, widthPercent, heightPercent);

      return safePosition;
    };

    const handlePointerMove = (event) => {
      if (event.pointerId !== assetDragState.pointerId) {
        return;
      }

      const deltaX = event.clientX - assetDragState.startClientX;
      const deltaY = event.clientY - assetDragState.startClientY;
      const hasMoved = assetDragState.hasMoved || Math.hypot(deltaX, deltaY) > 6;

      if (hasMoved && event.cancelable) {
        event.preventDefault();
      }

      setAssetDragState((current) =>
        current && current.pointerId === event.pointerId
          ? {
              ...current,
              currentClientX: event.clientX,
              currentClientY: event.clientY,
              hasMoved,
              isOverStage: Boolean(getDropTarget(event.clientX, event.clientY)),
            }
          : current,
      );
    };

    const handlePointerUp = (event) => {
      if (event.pointerId !== assetDragState.pointerId) {
        return;
      }

      const dropPosition = assetDragState.hasMoved ? getDropTarget(event.clientX, event.clientY) : null;
      if (dropPosition) {
        const nextRow = addTimelineRow({
          type: assetDragState.type,
          label: assetDragState.label,
          textEffect: assetDragState.textEffect,
          imageSrc: assetDragState.imageSrc,
          x: dropPosition.x,
          y: dropPosition.y,
        });

        if (nextRow) {
          handlePatchProject({ textOverlay: assetDragState.label });
          setStatus(`${assetDragState.label} placed on the video.`);
        }
        assetDragSuppressClickRef.current = true;
        window.setTimeout(() => {
          assetDragSuppressClickRef.current = false;
        }, 0);
      }

      setStageDragActive(false);
      setAssetDragState(null);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [assetDragState, effectiveDuration, timelineCurrentTime, timelineDuration, videoUrl]);

  useEffect(() => {
    if (!resizeOverlayState) {
      return undefined;
    }

    const handlePointerMove = (event) => {
      const delta = ((event.clientX - resizeOverlayState.startClientX + event.clientY - resizeOverlayState.startClientY) / resizeOverlayState.stageWidth) * 100;
      const bounds = getOverlaySizeBounds(resizeOverlayState.type);
      const nextSize = clamp(resizeOverlayState.startSize + delta, bounds.min, bounds.max);
      const safePosition = keepOverlayInSafeArea(resizeOverlayState.x, resizeOverlayState.y, nextSize, resizeOverlayState.heightPercent);

      setTimelineRows((current) =>
        current.map((row) =>
          row.id === resizeOverlayState.rowId
            ? {
                ...row,
                size: nextSize,
                x: safePosition.x,
                y: safePosition.y,
              }
            : row,
        ),
      );
    };

    const handlePointerUp = () => {
      setResizeOverlayState(null);
      setStatus("Overlay resized.");
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [resizeOverlayState]);

  useEffect(() => {
    if (!dragMediaState) {
      return undefined;
    }

    const handlePointerMove = (event) => {
      const deltaX = event.clientX - dragMediaState.startX;
      const deltaY = event.clientY - dragMediaState.startY;
      const nextCrop = {
        offsetX: dragMediaState.startOffsetX,
        offsetY: dragMediaState.startOffsetY,
        translateX: dragMediaState.translateX + deltaX,
        translateY: dragMediaState.translateY + deltaY,
      };

      if (!cropEditorOpen) {
        return;
      }

      updateDraftCrop(nextCrop);
    };

    const handlePointerUp = () => {
      setDragMediaState(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [cropEditorOpen, dragMediaState]);

  useEffect(() => {
    const syncPlaybackAudio = async () => {
      if (!isPlaying || activeTimelineAudioRows.length === 0) {
        stopPlaybackAudio();
        return;
      }

      const activeRowIds = new Set(activeTimelineAudioRows.map((row) => row.id));
      playbackAudioRef.current.forEach((_, rowId) => {
        if (!activeRowIds.has(rowId)) {
          stopPlaybackAudioRow(rowId);
        }
      });

      await Promise.all(
        activeTimelineAudioRows.map(async (row) => {
          if (row.src) {
            const sourceDuration = row.durationSeconds || 0;
            const sourceTime = getTimelineAudioSourceTime(row);
            const shouldSyncSourceTime = sourceDuration > 0;
            const nextVolume = getTimelineAudioVolume() * (row.audioType === "sfx" ? 1 : 0.92);
            const currentEntry = playbackAudioRef.current.get(row.id);

            if (currentEntry?.kind === "element") {
              currentEntry.audio.volume = nextVolume;
              currentEntry.audio.muted = false;
              if (shouldSyncSourceTime && Math.abs(currentEntry.audio.currentTime - sourceTime) > 0.35) {
                currentEntry.audio.currentTime = sourceTime;
              }
              if (currentEntry.audio.paused) {
                currentEntry.audio.play().catch(() => {});
              }
              return;
            }

            stopPlaybackAudioRow(row.id);
            stopPreviewAudio();
            const audio = new Audio(row.src);
            audio.preload = "auto";
            audio.muted = false;
            audio.volume = nextVolume;
            if (shouldSyncSourceTime) {
              audio.currentTime = sourceTime;
            }
            audio.addEventListener("ended", () => stopPlaybackAudioRow(row.id), { once: true });
            playbackAudioRef.current.set(row.id, { kind: "element", audio });
            audio.play().catch(() => {});
            return;
          }

          const context = await ensureAudioContext();
          if (!context) {
            return;
          }

          const nextFrequency = getAudioFrequency(row.label, row.detail === "TALY FX" ? "sfx" : "music");
          const currentEntry = playbackAudioRef.current.get(row.id);
          if (currentEntry?.kind === "oscillator") {
            currentEntry.oscillator.frequency.setValueAtTime(nextFrequency, context.currentTime);
            currentEntry.gain.gain.setValueAtTime((row.detail === "TALY FX" ? 0.036 : 0.028) * getTimelineAudioVolume(), context.currentTime);
            return;
          }

          stopPlaybackAudioRow(row.id);
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.type = row.detail === "TALY FX" ? "square" : "triangle";
          oscillator.frequency.value = nextFrequency;
          gain.gain.value = (row.detail === "TALY FX" ? 0.036 : 0.028) * getTimelineAudioVolume();
          oscillator.connect(gain);
          gain.connect(context.destination);
          oscillator.start();
          playbackAudioRef.current.set(row.id, { kind: "oscillator", oscillator, gain });
        }),
      );
    };

    syncPlaybackAudio();

    return () => {
      if (!isPlaying || activeTimelineAudioRows.length === 0) {
        stopPlaybackAudio();
      }
    };
  }, [activeTimelineAudioRows, currentTime, effectiveDuration, isPlaying, project.volume]);

  const handlePatchProject = (patch) => {
    setProject((current) => {
      const nextProject = { ...current, ...patch };
      if ("cropTransform" in patch) {
        const nextCrop = normalizeCropTransform(patch.cropTransform);
        return {
          ...nextProject,
          cropTransform: nextCrop,
          zoom: nextCrop.scale,
          mediaX: nextCrop.offsetX,
          mediaY: nextCrop.offsetY,
          frameId: isDefaultCropTransform(nextCrop) ? "center" : "custom",
        };
      }
      if ("zoom" in patch || "mediaX" in patch || "mediaY" in patch) {
        const nextCrop = normalizeCropTransform({
          ...(current.cropTransform || {}),
          scale: "zoom" in patch ? patch.zoom : current.zoom,
          offsetX: "mediaX" in patch ? patch.mediaX : current.mediaX,
          offsetY: "mediaY" in patch ? patch.mediaY : current.mediaY,
        });
        return {
          ...nextProject,
          cropTransform: nextCrop,
          frameId: "frameId" in patch ? patch.frameId : isDefaultCropTransform(nextCrop) ? nextProject.frameId : "custom",
        };
      }
      return nextProject;
    });
  };

  const openCropEditor = (clipId = "video") => {
    if (!videoUrl) {
      setSelectedTimelineRowId("video");
      setStatus("Upload a video before cropping.");
      return;
    }

    setSelectedTimelineRowId(clipId);
    setDraftCrop(committedCrop);
    setCropEditorOpen(true);
    handlePatchProject({ desktopToolId: "media", mobileToolId: "media" });
    setStatus("Crop editor open. Reposition the video and adjust zoom, then apply or cancel.");
  };

  const updateDraftCrop = (partial) => {
    setDraftCrop((current) => normalizeCropTransform({ ...current, ...partial }));
  };

  const applyCropEdits = (clipId = "video") => {
    const nextCrop = normalizeCropTransform(draftCrop);

    setProject((current) => applyCropTransformToProject(current, nextCrop));
    setVideoClips((current) =>
      current.map((clip) =>
        clip.url === videoUrl || clip.id === clipId
          ? {
              ...clip,
              cropTransform: nextCrop,
            }
          : clip,
      ),
    );
    setCropEditorOpen(false);
    setDragMediaState(null);
    setStatus("Crop applied. Source video remains unchanged.");
  };

  const cancelCropEdits = () => {
    setDraftCrop(committedCrop);
    setCropEditorOpen(false);
    setDragMediaState(null);
    setStatus("Crop edits canceled.");
  };

  const resetDraftCrop = () => {
    setDraftCrop(normalizeCropTransform(defaultCropTransform));
    setStatus("Crop draft reset. Apply to keep the default framing.");
  };

  const handleSelectMobileTool = (toolId) => {
    handlePatchProject({ mobileToolId: toolId, desktopToolId: toolId });
    setMobileDrawerMode(toolId);
  };

  const openVideoPicker = () => {
    const input = fileInputRef.current;
    if (!input) {
      setStatus("Video picker is not available yet. Try again.");
      return;
    }

    input.value = "";
    input.click();
  };

  const clearVideo = (nextStatus = "Video removed from the studio.") => {
    const urlsToRevoke = new Set([videoUrl, ...videoClips.map((clip) => clip.url)].filter(Boolean));

    setVideoUrl("");
    setVideoName("No video selected");
    setVideoDuration(0);
    setVideoClips([]);
    setCompareOn(false);
    setStageDragActive(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setTimelineRows([]);
    setSelectedTimelineRowId("video");
    stageDragDepthRef.current = 0;
    setCropEditorOpen(false);
    setDraftCrop(normalizeCropTransform(defaultCropTransform));
    setSelectedEffectId("");
    handlePatchProject({ ...defaultState, title: defaultState.title, trimStart: 0, trimEnd: 100, sourceStart: 0, sourceEnd: 100, timelineStart: 0, duration: 100, cropTransform: defaultCropTransform });
    revokeObjectUrlsAfterDetach(Array.from(urlsToRevoke));

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    setStatus(nextStatus);
  };

  const activateVideoClip = (clip) => {
    if (!clip) {
      return;
    }

    setVideoUrl(clip.url);
    setVideoName(clip.name);
    setVideoDuration(clip.duration || 14);
    setVideoTimelineFrame(clip.frame || "");
    setCurrentTime(((clip.duration || 14) * (clip.timelineStart || 0)) / 100);
    setIsPlaying(false);
    setSelectedTimelineRowId("video");
    handlePatchProject({
      title: clip.name.replace(/\.[^/.]+$/, "") || "Untitled project",
      trimStart: clip.sourceStart ?? 0,
      trimEnd: clip.sourceEnd ?? 100,
      sourceStart: clip.sourceStart ?? 0,
      sourceEnd: clip.sourceEnd ?? 100,
      timelineStart: clip.timelineStart ?? 0,
      duration: clip.durationPercent ?? Math.max(1, (clip.sourceEnd ?? 100) - (clip.sourceStart ?? 0)),
      cropTransform: clip.cropTransform || defaultCropTransform,
    });
    setCropEditorOpen(false);
    setDraftCrop(normalizeCropTransform(clip.cropTransform || defaultCropTransform));
    setStatus(`${clip.name} selected.`);
  };

  const removeVideoClip = (clipId) => {
    const clipToRemove = videoClips.find((clip) => clip.id === clipId);
    if (!clipToRemove) {
      return;
    }

    const nextClips = videoClips.filter((clip) => clip.id !== clipId);
    const clipUrlStillUsed = nextClips.some((clip) => clip.url === clipToRemove.url);

    setVideoClips(nextClips);

    if (clipToRemove.url === videoUrl) {
      const nextActiveClip = nextClips[0];
      if (nextActiveClip) {
        activateVideoClip(nextActiveClip);
      } else {
        setVideoUrl("");
        setVideoName("No video selected");
        setVideoDuration(0);
        setVideoTimelineFrame("");
        setCurrentTime(0);
        setIsPlaying(false);
        setSelectedTimelineRowId("video");
        setCropEditorOpen(false);
        setDraftCrop(normalizeCropTransform(defaultCropTransform));
        setSelectedEffectId("");
        handlePatchProject({ ...defaultState, title: defaultState.title, trimStart: 0, trimEnd: 100, sourceStart: 0, sourceEnd: 100, timelineStart: 0, duration: 100, cropTransform: defaultCropTransform });
      }
    }

    if (!clipUrlStillUsed) {
      revokeObjectUrlsAfterDetach([clipToRemove.url]);
    }

    setStatus(`${clipToRemove.name} removed.`);
  };

  const processVideoFiles = async (files) => {
    const incomingFiles = Array.from(files || []);
    if (incomingFiles.length === 0) {
      return false;
    }

    const videoFiles = incomingFiles.filter((file) => isLikelyVideoFile(file));
    if (videoFiles.length === 0) {
      setStatus("Upload a real video file.");
      return false;
    }

    const acceptedClips = [];
    let rejectedCount = incomingFiles.length - videoFiles.length;

    for (const file of videoFiles) {
      try {
        const duration = await readVideoFileDuration(file);

        acceptedClips.push({
          id: `clip-${Date.now()}-${acceptedClips.length}-${Math.round(Math.random() * 1000)}`,
          name: file.name,
          file,
          url: URL.createObjectURL(file),
          duration: duration || 14,
          sourceStart: 0,
          sourceEnd: 100,
          timelineStart: 0,
          durationPercent: 100,
          cropTransform: defaultCropTransform,
          frame: "",
        });
      } catch {
        rejectedCount += 1;
      }
    }

    if (acceptedClips.length === 0) {
      setStatus(rejectedCount > 0 ? "Video metadata could not be read." : "Upload a real video file.");
      return false;
    }

    try {
      const nextActiveClip = acceptedClips[acceptedClips.length - 1];
      const hadExistingVideo = Boolean(videoUrl || videoClips.length > 0);

      setVideoClips((current) => [...current, ...acceptedClips]);
      setVideoUrl(nextActiveClip.url);
      setVideoName(nextActiveClip.name);
      setVideoDuration(nextActiveClip.duration || 14);
      setVideoTimelineFrame(nextActiveClip.frame || "");
      setCurrentTime(0);
      setIsPlaying(false);
      if (!hadExistingVideo) {
        setTimelineRows([]);
      }
      setSelectedTimelineRowId("video");
      setCropEditorOpen(false);
      setDraftCrop(normalizeCropTransform(nextActiveClip.cropTransform || defaultCropTransform));
      setSelectedEffectId("");
      handlePatchProject({
        ...(hadExistingVideo ? {} : defaultState),
        title: nextActiveClip.name.replace(/\.[^/.]+$/, "") || "Untitled project",
        trimStart: 0,
        trimEnd: 100,
        sourceStart: 0,
        sourceEnd: 100,
        timelineStart: 0,
        duration: 100,
        cropTransform: nextActiveClip.cropTransform || defaultCropTransform,
        textOverlay: "",
      });
      const uploadCopy = acceptedClips.length === 1 ? "1 video uploaded" : `${acceptedClips.length} videos uploaded`;
      const rejectedCopy = rejectedCount > 0 ? ` ${rejectedCount} file${rejectedCount === 1 ? "" : "s"} skipped.` : "";
      setStatus(`${uploadCopy}. Edit any length here; Enter Battle allows ${formatTime(MAX_TALY_VIDEO_DURATION_SECONDS)} total.${rejectedCopy}`);
      setStageDragActive(false);
      return true;
    } catch {
      acceptedClips.forEach((clip) => {
        try {
          URL.revokeObjectURL(clip.url);
        } catch {}
      });
      setStatus("Videos could not be added.");
      return false;
    }
  };

  const handleUpload = async (event) => {
    await processVideoFiles(event.target.files);
    event.target.value = "";
  };

  const handleStageUploadKeyDown = (event) => {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }

    event.preventDefault();
    openVideoPicker();
  };

  const handleStageDragEnter = (event) => {
    if (!hasDraggedFiles(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    stageDragDepthRef.current += 1;
    setStageDragActive(true);
  };

  const handleStageDragOver = (event) => {
    if (!hasDraggedFiles(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    setStageDragActive(true);
  };

  const handleStageDragLeave = (event) => {
    if (!hasDraggedFiles(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    stageDragDepthRef.current = Math.max(0, stageDragDepthRef.current - 1);

    if (stageDragDepthRef.current === 0) {
      setStageDragActive(false);
    }
  };

  const handleStageDrop = async (event) => {
    if (!hasDraggedFiles(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    stageDragDepthRef.current = 0;
    setStageDragActive(false);

    const droppedFiles = await getDroppedMediaFiles(event.dataTransfer);
    await processVideoFiles(droppedFiles);
  };

  const handleAudioUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    handleAddAudioTrack({
      id: `upload-${Date.now()}`,
      title: file.name.replace(/\.[^/.]+$/, "") || file.name,
      artist: "Uploaded audio",
      src: objectUrl,
      durationSeconds: 0,
    });
    event.target.value = "";
  };

  const handleCaptionUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    try {
      const fileText = await file.text();
      const parsedRows = parseCaptionFileText(fileText, trimDuration || effectiveDuration);
      if (parsedRows.length === 0) {
        setStatus(`${file.name} did not include readable captions.`);
        event.target.value = "";
        return;
      }

      const captionRows = parsedRows.map((row, index) => ({
        id: `caption-file-${Date.now()}-${index}`,
        type: "caption",
        detail: file.name,
        size: getDefaultOverlaySize("caption"),
        ...getDefaultOverlayPosition("caption", index),
        ...row,
      }));
      const firstCaptionStart = captionRows[0]?.start ?? 0;
      setTimelineRows((current) => [...current.filter((row) => row.type !== "caption"), ...captionRows].slice(-MAX_TIMELINE_ROWS));
      setCaptionDraft(captionRows.map((row) => row.label).join(". "));
      setSelectedTimelineRowId(captionRows[0]?.id || "video");
      setCurrentTime((effectiveDuration * firstCaptionStart) / 100);
      handlePatchProject({ desktopToolId: "captions", mobileToolId: "captions", textOverlay: captionRows[0]?.label || project.textOverlay });
      setStatus(`${captionRows.length} timed captions imported from ${file.name}.`);
    } catch {
      setStatus(`${file.name} could not be read as a caption file.`);
    } finally {
      event.target.value = "";
    }
  };

  const handleAutoEdit = () => {
    const nextDuration = Number(videoDuration) || 14;
    if (nextDuration < 20) {
      handlePatchProject({ filterId: "crisp", speedId: "1.25", frameId: "motion", filterStrength: 76 });
      setSelectedEffectId("Whiplash");
      setStatus("Auto Edit applied: fast social pacing.");
    } else if (nextDuration < 40) {
      handlePatchProject({ filterId: "balanced", speedId: "1.0", frameId: "center", filterStrength: 84 });
      setSelectedEffectId("Throb");
      setStatus("Auto Edit applied: balanced creator cut.");
    } else {
      handlePatchProject({ filterId: "clean", speedId: "0.8", frameId: "face", filterStrength: 68 });
      setSelectedEffectId("Soft Focus");
      setStatus("Auto Edit applied: one-minute premium pacing.");
    }
  };

  const handleAiWrite = (promptLabel = aiActions[0].label) => {
    const nextDraft = buildAiDraft(project.title, activeFilter.label);
    setAiDraft({
      ...nextDraft,
      hook: promptLabel.includes("alternate")
        ? `${nextDraft.hook} Alt 1: stop the scroll. Alt 2: watch the payoff. Alt 3: clean win energy.`
        : nextDraft.hook,
    });
    setCaptionDraft(nextDraft.caption);
    setTranscriptDraft(`${nextDraft.voiceover}\n\n${nextDraft.caption}`);
    setStatus("TALY AI writing ready.");
    handlePatchProject({ desktopToolId: "ai", mobileToolId: "ai" });
    setMobileDrawerMode("ai");
    setStudioSearchOpen(false);
    setProfileMenuOpen(false);
    setProjectMenuOpen(false);
  };

  const handleOpenAiTools = () => {
    handlePatchProject({ desktopToolId: "ai", mobileToolId: "ai" });
    setMobileDrawerMode("ai");
    setStudioSearchOpen(false);
    setProfileMenuOpen(false);
    setProjectMenuOpen(false);
    setStatus("AI tools opened.");
  };

  const handleOpenStudioSearch = () => {
    setStudioSearchOpen((current) => !current);
    setProfileMenuOpen(false);
    setProjectMenuOpen(false);
    setStatus("Studio search opened.");
  };

  const handleStudioSearchSubmit = (event) => {
    event.preventDefault();
    const query = studioSearchQuery.trim();
    if (!query) {
      setStatus("Type a search term to find studio tools.");
      return;
    }

    const matchingTool = desktopTools.find((tool) => `${tool.label} ${tool.id}`.toLowerCase().includes(query.toLowerCase()));
    if (matchingTool) {
      handlePatchProject({ desktopToolId: matchingTool.id, mobileToolId: matchingTool.id });
      setStudioSearchOpen(false);
      setStatus(`${matchingTool.label} opened from search.`);
      return;
    }

    setSelectedLibraryFilter(query);
    setStudioSearchOpen(false);
    setStatus(`Searching studio assets for "${query}".`);
  };

  const handleProjectMenuToggle = () => {
    setProjectMenuOpen((current) => !current);
    setStudioSearchOpen(false);
    setProfileMenuOpen(false);
  };

  const handleProfileMenuToggle = () => {
    setProfileMenuOpen((current) => !current);
    setStudioSearchOpen(false);
    setProjectMenuOpen(false);
  };

  const handleApplyAiDraft = () => {
    if (!videoUrl || effectiveDuration <= 0) {
      handlePatchProject({ textOverlay: aiDraft.hook });
      setCaptionDraft(aiDraft.caption);
      setStatus("AI draft staged. Upload a video to place timed layers.");
      return;
    }

    const timestamp = Date.now();
    const aiRows = [
      {
        id: `ai-hook-${timestamp}`,
        type: "text",
        label: aiDraft.hook.slice(0, 80),
        detail: "AI hook",
        start: 0,
        end: 28,
        size: 42,
        x: 50,
        y: 18,
        textEffect: "Chromatic Glow",
      },
      {
        id: `ai-caption-${timestamp}`,
        type: "caption",
        label: aiDraft.caption.slice(0, 80),
        detail: "AI caption",
        start: 54,
        end: 94,
        size: getDefaultOverlaySize("caption"),
        x: 50,
        y: 64,
      },
    ];
    setTimelineRows((current) => [...current.filter((row) => !row.id.startsWith("ai-")), ...aiRows].slice(-MAX_TIMELINE_ROWS));
    handlePatchProject({ textOverlay: aiDraft.hook, desktopToolId: "ai", mobileToolId: "ai" });
    setCaptionDraft(aiDraft.caption);
    setSelectedTimelineRowId(aiRows[0].id);
    setCurrentTime((effectiveDuration * aiRows[0].start) / 100);
    setStatus("AI hook and caption added as editable timeline layers.");
  };

  const handleGenerateSmartCaptions = (sourceText = "") => {
    if (!videoUrl || effectiveDuration <= 0) {
      setStatus("Upload a video before generating timed captions.");
      return;
    }

    const textSource = sourceText || transcriptDraft || captionDraft || `${project.title}. ${aiDraft.caption}. Vote for the stronger edit.`;
    const segments = buildCaptionSegments(textSource, trimDuration || effectiveDuration);
    const captionRows = segments.map((segment, index) => ({
      id: `caption-${Date.now()}-${index}`,
      type: "caption",
      label: segment.label,
      detail: "Smart caption",
      start: segment.start,
      end: segment.end,
      size: getDefaultOverlaySize("caption"),
      ...getDefaultOverlayPosition("caption", index),
    }));

    setTimelineRows((current) => [...current.filter((row) => row.type !== "caption"), ...captionRows].slice(-MAX_TIMELINE_ROWS));
    setCaptionDraft(segments.map((segment) => segment.label).join(". "));
    setSelectedTimelineRowId(captionRows[0]?.id || "video");
    setCurrentTime((effectiveDuration * (captionRows[0]?.start ?? 0)) / 100);
    handlePatchProject({ desktopToolId: "captions", mobileToolId: "captions", textOverlay: captionRows[0]?.label || project.textOverlay });
    setStatus(`${captionRows.length} timed captions generated.`);
  };

  const handleTranscriptEdit = () => {
    const cleanedTranscript = String(transcriptDraft || aiDraft.voiceover || "")
      .replace(/\b(um+|uh+|like|you know|sort of|kind of)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleanedTranscript) {
      setTranscriptDraft(aiDraft.voiceover);
      setStatus("Transcript draft created.");
      return;
    }

    setTranscriptDraft(cleanedTranscript);
    handleGenerateSmartCaptions(cleanedTranscript);
    setStatus("Transcript cleaned and synced as captions.");
  };

  const handleDetectScenes = () => {
    if (!videoUrl || effectiveDuration <= 0) {
      setStatus("Upload a video before detecting scenes.");
      return;
    }

    const sceneRows = buildSceneMarkers(trimDuration || effectiveDuration).map((scene, index) => ({
      id: `transition-${Date.now()}-${index}`,
      type: "transition",
      label: index % 2 === 0 ? "Trend Flash" : "Velocity Drop",
      detail: scene.label,
      start: scene.end > 96 ? Math.max(0, scene.start - 2) : Math.max(0, scene.end - 3),
      end: scene.end,
      size: getDefaultOverlaySize("transition"),
      ...getDefaultOverlayPosition("transition", index),
    }));

    setTimelineRows((current) => [...current.filter((row) => row.type !== "transition"), ...sceneRows].slice(-MAX_TIMELINE_ROWS));
    handlePatchProject({ sceneAssistOn: true, speedId: effectiveDuration > 35 ? "1.25" : project.speedId });
    setStatus(`${sceneRows.length} scene beats detected and transition markers added.`);
  };

  const handleApplySmartTool = (toolId) => {
    if (toolId === "captions") {
      handleGenerateSmartCaptions();
      return;
    }
    if (toolId === "transcript") {
      handleTranscriptEdit();
      return;
    }
    if (toolId === "scene") {
      handleDetectScenes();
      return;
    }
    if (toolId === "cutout") {
      handlePatchProject({ backgroundMode: project.backgroundMode === "cutout" ? "original" : "cutout" });
      setStatus(project.backgroundMode === "cutout" ? "Original background restored." : "Background cutout framing applied.");
      return;
    }
    if (toolId === "stabilize") {
      handlePatchProject({ stabilizationOn: !project.stabilizationOn, zoom: Math.max(project.zoom || 1, 1.06) });
      setStatus(project.stabilizationOn ? "Stabilization off." : "Stabilization smoothing applied.");
      return;
    }
    if (toolId === "keyframes") {
      const nextPreset = project.keyframePreset === "push-in" ? "pan-right" : "push-in";
      handlePatchProject({ keyframePreset: nextPreset });
      setStatus(`${keyframePresets.find((preset) => preset.id === nextPreset)?.label || "Keyframe"} movement applied.`);
    }
  };

  const handleReset = () => {
    setProject(defaultState);
    setCaptionDraft("");
    setTranscriptDraft("");
    setAiDraft(buildAiDraft(defaultState.title, "Balanced"));
    setCompareOn(false);
    setGuidesOn(true);
    setIsPlaying(false);
    setCurrentTime(0);
    setTimelineRows([]);
    setSelectedTimelineRowId("video");
    setCropEditorOpen(false);
    setDraftCrop(normalizeCropTransform(defaultCropTransform));
    setExportOpen(false);
    setSelectedAudioTab("music");
    setSelectedTextTab("templates");
    setSelectedEffectId("");
    setPendingTransitionBoundary(null);
    setSelectedLibraryFilter("");
    setStatus("Studio reset to clean baseline.");
  };

  const handleTimelineSeek = (nextSeconds) => {
    const safeTime = clamp(nextSeconds, 0, timelineDuration || effectiveDuration || 0);

    if (videoClips.length > 0) {
      let cursor = 0;
      const targetClip =
        videoClips.find((clip) => {
          const clipDuration = Math.max(Number(clip.duration) || 0, 0);
          const startsBefore = safeTime >= cursor;
          const endsAfter = safeTime <= cursor + clipDuration;
          cursor += clipDuration;
          return startsBefore && endsAfter;
        }) || videoClips[videoClips.length - 1];
      const targetStart = videoClips.slice(0, Math.max(0, videoClips.indexOf(targetClip))).reduce((total, clip) => total + Math.max(Number(clip.duration) || 0, 0), 0);

      if (targetClip?.url && targetClip.url !== videoUrl) {
        activateVideoClip(targetClip);
      }
      setCurrentTime(clamp(safeTime - targetStart, 0, Math.max(Number(targetClip?.duration) || 0, 0)));
      return;
    }

    setCurrentTime(clamp(safeTime, 0, effectiveDuration || 0));
  };

  const handleZoomChange = (nextZoom) => {
    const nextScale = clamp(Number(nextZoom) || 1, 1, 2.5);
    if (cropEditorOpen) {
      updateDraftCrop({ scale: nextScale });
      return;
    }

    handlePatchProject({ zoom: nextScale });
  };

  const handleCropVideo = () => {
    openCropEditor("video");
  };

  const handleToggleCompare = () => {
    if (!videoUrl) {
      setSelectedTimelineRowId("video");
      setStatus("Upload a video before comparing.");
      return;
    }

    setCompareOn((current) => !current);
    setStatus(compareOn ? "Compare view off." : "Compare view on.");
  };

  const handleStartMediaDrag = (event) => {
    if (!videoUrl || !cropEditorOpen || (typeof event.button === "number" && event.button !== 0)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    const stageRect =
      event.currentTarget.closest?.(".studio-standalone-stage-canvas, .studio-standalone-mobile-canvas")?.getBoundingClientRect?.() ||
      stageCanvasRef.current?.getBoundingClientRect?.();
    if (!stageRect || stageRect.width <= 0 || stageRect.height <= 0) {
      return;
    }

    setSelectedTimelineRowId("video");
    const activeCrop = normalizeCropTransform(draftCrop);
    setDragMediaState({
      startX: event.clientX,
      startY: event.clientY,
      translateX: activeCrop.translateX ?? 0,
      translateY: activeCrop.translateY ?? 0,
      startOffsetX: activeCrop.offsetX ?? keyframedFrame.mediaX ?? activeFrame.mediaX ?? 50,
      startOffsetY: activeCrop.offsetY ?? keyframedFrame.mediaY ?? activeFrame.mediaY ?? 50,
      scale: activeCrop.scale ?? keyframedFrame.zoom ?? project.zoom ?? 1,
      width: stageRect.width,
      height: stageRect.height,
    });
  };

  const handleStartOverlayDrag = (event, rowId) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    const stageRect =
      event.currentTarget
        .closest?.(".studio-standalone-stage-canvas, .studio-standalone-mobile-canvas")
        ?.getBoundingClientRect?.() ||
      stageCanvasRef.current?.getBoundingClientRect?.();
    const overlayRect = event.currentTarget.getBoundingClientRect();
    if (!stageRect || stageRect.width <= 0 || stageRect.height <= 0) {
      return;
    }

    setSelectedTimelineRowId(rowId);
    setDragOverlayState({
      rowId,
      stageLeft: stageRect.left,
      stageTop: stageRect.top,
      stageWidth: stageRect.width,
      stageHeight: stageRect.height,
      widthPercent: (overlayRect.width / stageRect.width) * 100,
      heightPercent: (overlayRect.height / stageRect.height) * 100,
    });
  };

  const handleStartOverlayResize = (event, row) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    const stageRect =
      event.currentTarget
        .closest?.(".studio-standalone-stage-canvas, .studio-standalone-mobile-canvas")
        ?.getBoundingClientRect?.() ||
      stageCanvasRef.current?.getBoundingClientRect?.();
    if (!stageRect || stageRect.width <= 0 || stageRect.height <= 0) {
      return;
    }

    const currentSize = typeof row.size === "number" ? row.size : getDefaultOverlaySize(row.type);
    const currentX = typeof row.x === "number" ? row.x : getDefaultOverlayPosition(row.type).x;
    const currentY = typeof row.y === "number" ? row.y : getDefaultOverlayPosition(row.type).y;

    setSelectedTimelineRowId(row.id);
    setResizeOverlayState({
      rowId: row.id,
      type: row.type,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startSize: currentSize,
      stageWidth: stageRect.width,
      x: currentX,
      y: currentY,
      heightPercent: row.type === "caption" ? 12 : 14,
    });
  };

  const handleStartTrimDrag = (event, rowId, edge) => {
    event.preventDefault();
    event.stopPropagation();
    const lane = event.currentTarget.parentElement?.parentElement;
    const rect = lane?.getBoundingClientRect?.();
    if (!rect || rect.width <= 0) {
      return;
    }

    setSelectedTimelineRowId(rowId);
    setDragTrimState({ rowId, edge, left: rect.left, width: rect.width });
  };

  const handleStartTimelineClipDrag = (event, rowId, row = null) => {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const lane = event.currentTarget.parentElement;
    const rect = lane?.getBoundingClientRect?.();
    if (!rect || rect.width <= 0) {
      return;
    }

    if (rowId === "video" && !videoUrl) {
      setStatus("Upload a video before moving it on the timeline.");
      return;
    }

    const startStart = rowId === "video" ? clipTiming.timelineStart : row?.start;
    const startEnd = rowId === "video" ? clipTiming.timelineEnd : row?.end;
    if (typeof startStart !== "number" || typeof startEnd !== "number" || startEnd <= startStart) {
      return;
    }

    timelineDragMovedRef.current = false;
    setSelectedTimelineRowId(rowId);
    setDragTimelineClipState({
      rowId,
      startClientX: event.clientX,
      startStart,
      startEnd,
      width: rect.width,
    });
  };

  const shouldIgnoreTimelineClickAfterDrag = () => {
    if (!timelineDragMovedRef.current) {
      return false;
    }

    window.setTimeout(() => {
      timelineDragMovedRef.current = false;
    }, 0);
    return true;
  };

  const addTimelineRow = ({ type, label, detail = "", ...extraRowFields }) => {
    const referenceDuration = timelineDuration > 0 ? timelineDuration : MAX_TALY_VIDEO_DURATION_SECONDS;

    if ((!videoUrl || effectiveDuration <= 0) && type !== "audio") {
      setStatus("Upload a video before adding timeline rows.");
      return null;
    }

    let nextRow = /** @type {any} */ (null);
    setTimelineRows((current) => {
      if (current.length >= MAX_TIMELINE_ROWS) {
        return current;
      }

      const startPercent = clamp((timelineCurrentTime / referenceDuration) * 100, 0, 88);
      const widthByType = { text: 22, sticker: 18, audio: 34, template: 28, transition: 12 };
      const durationPercent = widthByType[type] || 20;

      nextRow = {
        id: `${type}-${Date.now()}-${Math.round(Math.random() * 1000)}`,
        type,
        label,
        detail,
        start: startPercent,
        end: clamp(startPercent + durationPercent, startPercent + 6, 100),
        size: getDefaultOverlaySize(type),
        ...getDefaultOverlayPosition(type, current.length),
        ...extraRowFields,
      };

      return [...current, nextRow];
    });

    if (!nextRow) {
      setStatus(`You can add up to ${MAX_TIMELINE_ROWS} timeline rows.`);
      return null;
    }

    setSelectedTimelineRowId(nextRow.id);
    return nextRow;
  };

  const handleStartAssetDrag = (event, asset) => {
    if ((typeof event.button === "number" && event.button !== 0) || !asset?.type || !asset?.label) {
      return;
    }

    setAssetDragState({
      ...asset,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      currentClientX: event.clientX,
      currentClientY: event.clientY,
      hasMoved: false,
      isOverStage: false,
    });
  };

  const shouldIgnoreAssetClickAfterDrag = () => {
    if (!assetDragSuppressClickRef.current) {
      return false;
    }

    assetDragSuppressClickRef.current = false;
    return true;
  };

  const handleToggleClipMute = () => {
    if (!videoUrl) {
      setStatus("Upload a video before changing clip audio.");
      return;
    }

    handlePatchProject({ videoAudioOn: !videoAudioOn });
    setStatus(videoAudioOn ? "Video row audio off." : "Video row audio on.");
  };

  const handleOpenTransitionBoundary = (boundary) => {
    if (!boundary || timelineDuration <= 0) {
      return;
    }

    setPendingTransitionBoundary(boundary);
    setSelectedTransitionId("Cinematic Healing");
    handlePatchProject({ desktopToolId: "transitions", mobileToolId: "transitions" });
    setMobileDrawerMode("transitions");
    handleTimelineSeek(boundary.seconds);
    setStatus(`Choose a transition for ${boundary.fromLabel} to ${boundary.toLabel}.`);
  };

  const handleAddTransition = (label, boundaryOverride = null) => {
    setSelectedTransitionId(label);
    if (!videoUrl || effectiveDuration <= 0) {
      setStatus("Upload a video before adding a transition.");
      return;
    }

    if (videoTimelineClips.length > 1 && timelineDuration > 0) {
      const boundaries = videoTransitionBoundaries.map((boundary) => ({
        index: boundary.index,
        seconds: boundary.seconds,
        centerPercent: boundary.centerPercent,
        fromClipId: boundary.fromClipId,
        toClipId: boundary.toClipId,
      }));
      const targetedBoundary = boundaryOverride || pendingTransitionBoundary;
      const nearestBoundary =
        targetedBoundary ||
        boundaries.reduce((nearest, boundary) =>
          !nearest || Math.abs(boundary.seconds - timelineCurrentTime) < Math.abs(nearest.seconds - timelineCurrentTime) ? boundary : nearest,
        null) || boundaries[0];
      const centerPercent = clamp(nearestBoundary.centerPercent ?? (nearestBoundary.seconds / timelineDuration) * 100, 0, 100);
      const halfWidth = BETWEEN_VIDEO_TRANSITION_WIDTH_PERCENT / 2;
      const nextRow = addTimelineRow({
        type: "transition",
        label,
        detail: "Between videos",
        placement: "between-videos",
        fromClipId: nearestBoundary.fromClipId,
        toClipId: nearestBoundary.toClipId,
        start: clamp(centerPercent - halfWidth, 0, 96),
        end: clamp(centerPercent + halfWidth, 4, 100),
      });
      if (nextRow) {
        setSelectedTimelineRowId(nextRow.id);
        setPendingTransitionBoundary(null);
        setStatus(`${label} transition added between videos.`);
      }
      return;
    }

    const nextRow = addTimelineRow({
      type: "transition",
      label,
      detail: getTransitionPreview(label).description,
      placement: "timeline",
    });
    if (nextRow) {
      setSelectedTimelineRowId(nextRow.id);
      setPendingTransitionBoundary(null);
      setStatus(`${label} transition added to the video timeline.`);
    }
  };

  const handleTrimSelectedClip = () => {
    if (!videoUrl || effectiveDuration <= 0) {
      setStatus("Upload a video before trimming.");
      return;
    }

    const safeTime = clamp(currentTime, 0, effectiveDuration);
    const currentTrimStart = selectedTimelineRow ? (effectiveDuration * selectedTimelineRow.start) / 100 : clipTimelineStartSeconds;
    const currentTrimEnd = selectedTimelineRow ? (effectiveDuration * selectedTimelineRow.end) / 100 : clipTimelineEndSeconds;

    if (safeTime <= currentTrimStart + 0.05 || safeTime >= currentTrimEnd - 0.05) {
      setStatus("Move the playhead inside the selected clip to trim it.");
      return;
    }

    const nextTrimPoint = clamp((safeTime / effectiveDuration) * 100, 0, 100);
    const nextSourceTrimPoint = clamp(clipTiming.sourceStart + ((safeTime - clipTimelineStartSeconds) / effectiveDuration) * 100, 0, 100);
    const distanceToStart = Math.abs(safeTime - currentTrimStart);
    const distanceToEnd = Math.abs(currentTrimEnd - safeTime);

    if (selectedTimelineRow) {
      if (selectedTimelineRow.type === "audio") {
        const firstRowId = `${selectedTimelineRow.type}-${Date.now()}-a`;
        const secondRowId = `${selectedTimelineRow.type}-${Date.now()}-b`;

        setTimelineRows((current) =>
          current.flatMap((row) => {
            if (row.id !== selectedTimelineRow.id) {
              return [row];
            }

            return [
              { ...row, id: firstRowId, end: Math.max(nextTrimPoint, row.start + 1) },
              { ...row, id: secondRowId, start: Math.min(nextTrimPoint, row.end - 1) },
            ];
          }),
        );
        setSelectedTimelineRowId(secondRowId);
        setStatus(`${selectedTimelineRow.label} split at ${formatTime(safeTime)}.`);
        return;
      }

      if (distanceToStart <= distanceToEnd) {
        setTimelineRows((current) =>
          current.map((row) => (row.id === selectedTimelineRow.id ? { ...row, start: Math.min(nextTrimPoint, row.end - 1) } : row)),
        );
        setStatus(`${selectedTimelineRow.label} trimmed from the start to ${formatTime(safeTime)}.`);
        return;
      }

      setTimelineRows((current) =>
        current.map((row) => (row.id === selectedTimelineRow.id ? { ...row, end: Math.max(nextTrimPoint, row.start + 1) } : row)),
      );
      setStatus(`${selectedTimelineRow.label} trimmed to end at ${formatTime(safeTime)}.`);
      return;
    }

    if (distanceToStart <= distanceToEnd) {
      const nextSourceStart = Math.min(nextSourceTrimPoint, clipTiming.sourceEnd - 1);
      handlePatchProject({
        trimStart: nextSourceStart,
        sourceStart: nextSourceStart,
        duration: Math.max(1, clipTiming.sourceEnd - nextSourceStart),
      });
      setStatus(`Clip trimmed from the start to ${formatTime(safeTime)}.`);
      return;
    }

    const nextSourceEnd = Math.max(nextSourceTrimPoint, clipTiming.sourceStart + 1);
    handlePatchProject({
      trimEnd: nextSourceEnd,
      sourceEnd: nextSourceEnd,
      duration: Math.max(1, nextSourceEnd - clipTiming.sourceStart),
    });
    setStatus(`Clip trimmed to end at ${formatTime(safeTime)}.`);
  };

  const handleDeleteSelectedTimelineRow = () => {
    if (selectedTimelineRowId === "video") {
      if (!videoUrl) {
        setStatus("No video selected to delete.");
        return;
      }

      const activeClip = videoClips.find((clip) => clip.url === videoUrl);
      if (activeClip) {
        removeVideoClip(activeClip.id);
        return;
      }

      clearVideo();
      return;
    }

    if (!selectedTimelineRow) {
      setStatus("Select a timeline item to delete.");
      return;
    }

    setTimelineRows((current) => current.filter((row) => row.id !== selectedTimelineRow.id));
    setSelectedTimelineRowId("video");
    setStatus(`${selectedTimelineRow.label} deleted from the timeline.`);
  };

  const handleDuplicateSelectedTimelineRow = () => {
    if (selectedTimelineRowId === "video") {
      if (!videoUrl) {
        setStatus("Upload a video before duplicating it.");
        return;
      }

      const activeClip = videoClips.find((clip) => clip.url === videoUrl) || {
        id: `clip-${Date.now()}-source`,
        name: videoName || "Video clip",
        url: videoUrl,
        duration: videoDuration || effectiveDuration || 0,
        sourceStart: clipTiming.sourceStart,
        sourceEnd: clipTiming.sourceEnd,
        timelineStart: clipTiming.timelineStart,
        durationPercent: clipTiming.duration,
        playbackRate: activeSpeed.value,
        cropTransform: normalizeCropTransform(project.cropTransform || defaultCropTransform),
        frame: videoTimelineFrame || "",
      };
      const duplicateClip = {
        ...activeClip,
        id: `clip-${Date.now()}-copy`,
        name: `${activeClip.name.replace(/\s+copy(?:\s+\d+)?$/i, "")} copy`,
        sourceStart: clipTiming.sourceStart,
        sourceEnd: clipTiming.sourceEnd,
        timelineStart: clipTiming.timelineStart,
        durationPercent: clipTiming.duration,
        playbackRate: activeSpeed.value,
      };

      setVideoClips((current) => {
        const hasActiveClip = current.some((clip) => clip.id === activeClip.id || clip.url === activeClip.url);
        return [...(hasActiveClip ? current : [activeClip, ...current]), duplicateClip];
      });
      setSelectedTimelineRowId("video");
      setStatus(`${activeClip.name} duplicated in the media list.`);
      return;
    }

    if (!selectedTimelineRow) {
      setStatus("Select a timeline item to duplicate.");
      return;
    }

    setTimelineRows((current) => {
      if (current.length >= MAX_TIMELINE_ROWS) {
        return current;
      }
      const duplicate = {
        ...selectedTimelineRow,
        id: `${selectedTimelineRow.type}-${Date.now()}-copy`,
        start: clamp(selectedTimelineRow.start + 4, 0, 94),
        end: clamp(selectedTimelineRow.end + 4, selectedTimelineRow.start + 10, 100),
        x: clamp((selectedTimelineRow.x ?? 50) + 6, 12, 88),
        y: clamp((selectedTimelineRow.y ?? 30) + 6, 8, 72),
      };
      setSelectedTimelineRowId(duplicate.id);
      return [...current, duplicate];
    });
    setStatus(`${selectedTimelineRow.label} duplicated.`);
  };

  const handleAutoBeatCut = () => {
    if (!videoUrl || effectiveDuration <= 0) {
      setStatus("Upload a video before creating beat cuts.");
      return;
    }

    const beats = buildSceneMarkers(trimDuration || effectiveDuration);
    handlePatchProject({
      speedId: effectiveDuration > 32 ? "1.25" : "1.0",
      filterId: "signal",
      filterStrength: 88,
      sceneAssistOn: true,
    });
    setTimelineRows((current) => [
      ...current.filter((row) => row.type !== "transition"),
      ...beats.slice(1).map((beat, index) => ({
        id: `transition-${Date.now()}-${index}`,
        type: "transition",
        label: index % 2 === 0 ? "Impact Zoom" : "Trend Flash",
        detail: beat.label,
        start: Math.max(0, beat.start - 1.5),
        end: Math.min(100, beat.start + 2.5),
        size: getDefaultOverlaySize("transition"),
        ...getDefaultOverlayPosition("transition", index),
      })),
    ].slice(-MAX_TIMELINE_ROWS));
    setStatus("Auto beat cut applied with scene transitions.");
  };

  const handleUpdateTextRowLabel = (rowId, nextLabel) => {
    const safeLabel = nextLabel.slice(0, 80);
    setTimelineRows((current) => current.map((row) => (row.id === rowId ? { ...row, label: safeLabel } : row)));
    handlePatchProject({ textOverlay: safeLabel || " " });
  };

  const handleExport = () => {
    if (!videoUrl) {
      setSelectedTimelineRowId("video");
      setStatus("Upload a video before exporting.");
      return;
    }

    setExportOpen(true);
    setStatus(`${activeExportMode.label} source download ready. Studio effects stay attached to the battle draft.`);
  };

  const handleQuickSourceDownload = async () => {
    if (!videoUrl) {
      setStatus("Upload a video before downloading.");
      return;
    }

    const safeTitle = (project.title || videoName || "taly-source-video").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-");
    setStatus("Preparing source download...");

    try {
      await downloadVideoSourceFast(videoUrl, safeTitle || "taly-source-video");
      setStatus("Source video downloaded.");
    } catch (error) {
      setStatus(error?.message || "Source download failed.");
    }
  };

  function runBattleEligibilityCheck() {
    const durationToCheck = trimDuration || effectiveDuration;
    const clipsToCheck = videoClips.length > 0 ? videoClips : videoUrl ? [{ duration: durationToCheck }] : [];
    const totalPostDuration =
      videoClips.length > 0
        ? videoClips.reduce((total, clip) => total + (clip.url === videoUrl ? durationToCheck : Math.max(Number(clip.duration) || 0, 0)), 0)
        : durationToCheck;
    const checks = [
      {
        id: "video",
        label: uploadedClipCount === 1 ? "Video uploaded" : "Videos uploaded",
        approved: clipsToCheck.length > 0,
        fix: "Upload at least one video before entering battle.",
      },
      {
        id: "duration",
        label: "One minute max to post",
        approved: clipsToCheck.length > 0 && totalPostDuration > 0 && totalPostDuration <= MAX_TALY_VIDEO_DURATION_SECONDS,
        fix: `Trim the staged videos to ${formatTime(MAX_TALY_VIDEO_DURATION_SECONDS)} total before entering battle.`,
      },
      {
        id: "battle-mode",
        label: "Battle mode auto selected",
        approved: true,
        fix: "",
      },
      {
        id: "safe-zones",
        label: "Battle safe zones",
        approved: timelineRows.every((row) => {
          if (!["sticker", "text", "caption"].includes(row.type)) {
            return true;
          }
          const position = keepOverlayInSafeArea(
            typeof row.x === "number" ? row.x : getDefaultOverlayPosition(row.type).x,
            typeof row.y === "number" ? row.y : getDefaultOverlayPosition(row.type).y,
            typeof row.size === "number" ? row.size : getDefaultOverlaySize(row.type),
            row.type === "caption" ? 12 : 14,
          );
          return position.x === (typeof row.x === "number" ? row.x : getDefaultOverlayPosition(row.type).x) && position.y === (typeof row.y === "number" ? row.y : getDefaultOverlayPosition(row.type).y);
        }),
        fix: "Move stickers or text away from the live battle buttons and icons.",
      },
      {
        id: "format",
        label: "9:16 creator frame",
        approved: true,
        fix: "",
      },
    ];

    const firstFailedCheck = checks.find((check) => !check.approved);

    return {
      approved: !firstFailedCheck,
      checks,
      reason: firstFailedCheck?.fix || "Approved for battle.",
    };
  }

  const handleEnterBattle = async () => {
    const review = runBattleEligibilityCheck();

    if (!review.approved) {
      setBattleSubmission({
        status: "needs-fix",
        checks: review.checks,
        message: review.reason,
      });
      setStatus(review.reason);
      return;
    }

    const submittedAt = new Date().toISOString();
    const sourceClips =
      videoClips.length > 0
        ? videoClips
        : [{ id: "active-video", name: videoName, url: videoUrl, duration: trimDuration || effectiveDuration, file: null }];
    const submissionClips = sourceClips.map(
      (clip, index) => {
        const isActiveClip = clip.url === videoUrl;
        return {
          id: clip.id || `clip-${index + 1}`,
          title: clip.name?.replace(/\.[^/.]+$/, "") || `Clip ${index + 1}`,
          videoName: clip.name || `Clip ${index + 1}`,
          videoUrl: clip.url || "",
          durationSeconds: Math.round(isActiveClip ? trimDuration || effectiveDuration : clip.duration || 0),
          trimStartSeconds: isActiveClip ? trimStartSeconds : 0,
          trimEndSeconds: isActiveClip ? trimEndSeconds : clip.duration || 0,
          cropTransform: normalizeCropTransform(isActiveClip ? project.cropTransform : clip.cropTransform || defaultCropTransform),
          order: index + 1,
          source: "creator-studio",
        };
      },
    );
    const transitionPayload = transitionRows.map((row) => ({
      id: row.id,
      type: row.type,
      label: row.label,
      start: row.start,
      end: row.end,
      variant: getTransitionVariant(row.label),
      placement: row.placement || "timeline",
      fromClipId: row.fromClipId || "",
      toClipId: row.toClipId || "",
    }));
    const primaryClip = submissionClips.find((clip) => clip.videoUrl === videoUrl) || submissionClips[0];
    const primarySourceClip = sourceClips.find((clip) => clip.url === primaryClip?.videoUrl) || sourceClips[0] || null;
    const submission = {
      id: `studio-battle-${Date.now()}`,
      title: project.title || primaryClip?.title || "Untitled project",
      videoName: primaryClip?.videoName || videoName,
      videoUrl: primaryClip?.videoUrl || videoUrl,
      durationSeconds: submissionClips.reduce((total, clip) => total + (clip.durationSeconds || 0), 0),
      clipCount: submissionClips.length,
      clips: submissionClips,
      effect: {
        name: selectedEffectId || "None",
        type: selectedEffectType,
        strength: effectStrength,
      },
      filter: {
        id: filterIsActive ? project.filterId : "original",
        label: activeFilter.label,
        css: activeFilterCss,
        strength: filterIsActive ? project.filterStrength : 0,
      },
      speed: {
        id: project.speedId,
        value: activeSpeed.value,
      },
      audio: {
        videoAudioOn,
        volume: project.volume,
        tracks: audioRows.map((row) => ({
          id: row.id,
          type: row.audioType || "music",
          label: row.label,
          src: row.src || "",
          start: row.start,
          end: row.end,
          durationSeconds: row.durationSeconds || 0,
        })),
      },
      trimStartSeconds,
      trimEndSeconds,
      frame: "9:16",
      cropTransform: normalizeCropTransform(project.cropTransform || defaultCropTransform),
      status: "approved",
      queueReady: true,
      submittedAt,
      overlays: timelineRows.map((row) => ({
        id: row.id,
        type: row.type,
        label: row.label,
        imageSrc: row.imageSrc || "",
        start: row.start,
        end: row.end,
        x: row.x,
        y: row.y,
        size: row.size,
        textEffect: row.textEffect || "",
        src: row.src || "",
        audioType: row.audioType || "",
        durationSeconds: row.durationSeconds || 0,
      })),
      transitions: transitionPayload,
      checks: review.checks,
    };

    try {
      if (primarySourceClip?.file instanceof File) {
        await saveStudioBattleDraftFile(primarySourceClip.file);
      }
      const saved = window.localStorage.getItem(STUDIO_BATTLE_SUBMISSIONS_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : [];
      const nextSubmissions = Array.isArray(parsed) ? [submission, ...parsed].slice(0, 20) : [submission];
      window.localStorage.setItem(STUDIO_BATTLE_SUBMISSIONS_STORAGE_KEY, JSON.stringify(nextSubmissions));
      window.localStorage.setItem(
        TALY_BATTLE_DRAFT_KEY,
        JSON.stringify({
          battleTypeForm: {
            title: submission.title,
            description: "Submitted from Creator Studio after TALY auto eligibility approval.",
            visibility: "public",
          },
          battleUploadDraft: {
            creatorAName: "",
            creatorBName: "",
          },
          battleUploadAsset: {
            publicUrl: primaryClip?.videoUrl || videoUrl,
            fileName: primaryClip?.videoName || videoName,
            durationSeconds: primaryClip?.durationSeconds || submission.durationSeconds,
            cropTransform: primaryClip?.cropTransform || normalizeCropTransform(project.cropTransform || defaultCropTransform),
            source: "creator-studio",
            studioEdit: {
              effect: submission.effect,
              filter: submission.filter,
              speed: submission.speed,
              audio: submission.audio,
              overlays: submission.overlays,
              transitions: submission.transitions,
              trimStartSeconds,
              trimEndSeconds,
              frame: submission.frame,
              cropTransform: submission.cropTransform,
            },
          },
          battleUploadAssets: submissionClips.map((clip) => ({
            publicUrl: clip.videoUrl,
            fileName: clip.videoName,
            durationSeconds: clip.durationSeconds,
            cropTransform: clip.cropTransform,
            source: "creator-studio",
            order: clip.order,
            studioEdit: {
              effect: submission.effect,
              filter: submission.filter,
              speed: submission.speed,
              audio: submission.audio,
              overlays: submission.overlays,
              transitions: submission.transitions,
              trimStartSeconds,
              trimEndSeconds,
              frame: submission.frame,
              cropTransform: submission.cropTransform,
            },
          })),
          battlePublishMode: "now",
          battleCoverFrameId: "auto",
          selectedStudioTrimId: "custom",
          studioEffect: {
            name: selectedEffectId || "None",
            type: selectedEffectType,
            strength: effectStrength,
          },
          studioFilter: submission.filter,
          studioAudio: submission.audio,
          studioOverlays: submission.overlays,
          studioTransitions: submission.transitions,
          studioTrimRange: {
            start: project.trimStart,
            end: project.trimEnd,
          },
          studioExportMode: "battle",
        }),
      );
      window.dispatchEvent(new CustomEvent("taly-creator-studio-battle-draft-ready", { detail: submission }));
    } catch {}

    handlePatchProject({ exportMode: "battle" });
    setBattleSubmission({
      status: "approved",
      checks: review.checks,
      message: `${submissionClips.length} video${submissionClips.length === 1 ? "" : "s"} approved. Review and submit it on the Upload screen.`,
      submission,
    });
    setStatus("Battle draft ready. Opening Upload for final submission.");

    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        window.location.assign(TALY_ENTER_BATTLE_ROUTE);
      }, 650);
    }
  };

  const handleConfirmExport = async () => {
    if (!videoUrl) {
      setStatus("Upload a video before exporting.");
      return;
    }

    const mimeType = getEditedExportMimeType();
    if (!mimeType || typeof document === "undefined") {
      setStatus("Rendered export is not supported in this browser.");
      return;
    }

    setExportRendering(true);
    setExportProgress(0);
    setStatus("Rendering edited video...");

    const { width, height, bitrate, frameRate, audioBitrate } = getExportCanvasSize(exportQuality);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });

    if (!context) {
      setExportRendering(false);
      setStatus("Rendered export could not start.");
      return;
    }

    const renderVideo = document.createElement("video");
    renderVideo.src = videoUrl;
    renderVideo.muted = !videoAudioOn;
    renderVideo.volume = videoAudioOn ? clamp((project.volume || 70) / 100, 0, 1) : 0;
    renderVideo.playsInline = true;
    renderVideo.preload = "auto";
    renderVideo.crossOrigin = "anonymous";

    const renderEffectVideo = effectIsActive && selectedEffectOverlayVideo ? document.createElement("video") : null;
    if (renderEffectVideo) {
      renderEffectVideo.src = selectedEffectOverlayVideo;
      renderEffectVideo.muted = true;
      renderEffectVideo.loop = true;
      renderEffectVideo.playsInline = true;
      renderEffectVideo.preload = "auto";
      renderEffectVideo.crossOrigin = "anonymous";
    }

    const startSeconds = clamp(trimStartSeconds, 0, effectiveDuration || videoDuration || 0);
    const endSeconds = clamp(trimEndSeconds || effectiveDuration || videoDuration || 0, startSeconds + 0.1, effectiveDuration || videoDuration || startSeconds + 0.1);
    const sourceDuration = Math.max(0.1, endSeconds - startSeconds);
    const playbackRate = activeSpeed.value || 1;
    const exportDurationMs = (sourceDuration / playbackRate) * 1000;
    const imageCache = new Map();
    let audioContext = null;
    let audioDestination = null;
    const exportAudioElements = [];
    let progressTimer = null;

    try {
      if (renderVideo.readyState < 1) {
        await waitForMediaEvent(renderVideo, "loadedmetadata");
      }
      if (renderEffectVideo && renderEffectVideo.readyState < 1) {
        await waitForMediaEvent(renderEffectVideo, "loadedmetadata").catch(() => {});
      }

      renderVideo.currentTime = startSeconds;
      await waitForMediaEvent(renderVideo, "seeked").catch(() => {});
      renderVideo.playbackRate = playbackRate;
      if (renderEffectVideo) {
        renderEffectVideo.currentTime = 0;
        await waitForMediaEvent(renderEffectVideo, "seeked").catch(() => {});
        renderEffectVideo.playbackRate = playbackRate;
      }

      const canvasStream = canvas.captureStream(frameRate);
      const stream = new MediaStream(canvasStream.getVideoTracks());

      const AudioContextClass = window.AudioContext || window["webkitAudioContext"];
      if (AudioContextClass) {
        audioContext = new AudioContextClass();
        audioDestination = audioContext.createMediaStreamDestination();

        if (videoAudioOn) {
          const mediaElementSource = audioContext.createMediaElementSource(renderVideo);
          const videoGain = audioContext.createGain();
          videoGain.gain.value = clamp((project.volume || 70) / 100, 0, 1);
          mediaElementSource.connect(videoGain);
          videoGain.connect(audioDestination);
        }

        audioRows.forEach((row) => {
          if (!row.src) {
            return;
          }
          const rowStartSeconds = startSeconds + (sourceDuration * clamp(row.start, 0, 100)) / 100;
          const rowEndSeconds = startSeconds + (sourceDuration * clamp(row.end, 0, 100)) / 100;
          if (rowEndSeconds <= startSeconds || rowStartSeconds >= endSeconds) {
            return;
          }

          const audio = new Audio(row.src);
          audio.crossOrigin = "anonymous";
          audio.preload = "auto";
          audio.volume = clamp((project.volume || 70) / 100, 0, 1) * (row.audioType === "sfx" ? 1 : 0.92);
          const source = audioContext.createMediaElementSource(audio);
          const gain = audioContext.createGain();
          gain.gain.value = audio.volume;
          source.connect(gain);
          gain.connect(audioDestination);
          exportAudioElements.push({
            audio,
            delayMs: Math.max(0, ((rowStartSeconds - startSeconds) / playbackRate) * 1000),
            sourceOffsetSeconds: row.durationSeconds ? Math.max(0, startSeconds - rowStartSeconds) : 0,
          });
        });

        audioDestination.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
      }

      const chunks = [];
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: bitrate,
        audioBitsPerSecond: audioBitrate,
      });
      const recordingDone = new Promise((resolve, reject) => {
        recorder.ondataavailable = (event) => {
          if (event.data?.size > 0) {
            chunks.push(event.data);
          }
        };
        recorder.onstop = resolve;
        recorder.onerror = () => reject(new Error("Recording failed."));
      });

      const drawFrame = async () => {
        const sourceTime = clamp(renderVideo.currentTime || startSeconds, startSeconds, endSeconds);
        const timelinePercent = sourceDuration > 0 ? clamp(((sourceTime - startSeconds) / sourceDuration) * 100, 0, 100) : 0;
        const activeRows = overlayRows.filter((row) => timelinePercent >= row.start && timelinePercent <= row.end);
        const activeTransition = transitionRows.find((row) => timelinePercent >= row.start && timelinePercent <= row.end);

        context.save();
        context.fillStyle = "#050505";
        context.fillRect(0, 0, width, height);
        context.filter = activeFilterCss;
        drawStudioVideoFrame(
          context,
          renderVideo,
          width,
          height,
          project,
          getKeyframedFrameOptions(project, sourceTime - startSeconds, sourceDuration, activeFrame),
        );
        context.filter = "none";
        if (filterIsActive) {
          drawFilterLookOverlay(context, width, height, activeFilter, project.filterStrength);
        }

        const exportEffectAlpha = effectIsActive ? clamp(Number(project.effectStrength ?? 84) || 84, 20, 100) / 100 : 0;
        if (effectIsActive && (selectedEffectType === "light" || selectedEffectType === "pop")) {
          const gradient = context.createLinearGradient(0, 0, width, height);
          gradient.addColorStop(0, `rgba(68, 220, 255, ${0.08 + exportEffectAlpha * 0.16})`);
          gradient.addColorStop(0.55, "rgba(255, 255, 255, 0.05)");
          gradient.addColorStop(1, `rgba(255, 92, 180, ${0.07 + exportEffectAlpha * 0.15})`);
          context.fillStyle = gradient;
          context.fillRect(0, 0, width, height);
        }

        if (effectIsActive && selectedEffectType === "vintage") {
          context.fillStyle = `rgba(245, 204, 136, ${0.04 + exportEffectAlpha * 0.13})`;
          context.fillRect(0, 0, width, height);
        }

        if (renderEffectVideo) {
          drawEffectVideoOverlay(context, renderEffectVideo, width, height, exportEffectAlpha);
        }

        if (activeTransition) {
          const rowProgress = clamp((timelinePercent - activeTransition.start) / Math.max(1, activeTransition.end - activeTransition.start), 0, 1);
          drawExportTransition(context, renderVideo, width, height, activeTransition, rowProgress, {
            ...getKeyframedFrameOptions(project, sourceTime - startSeconds, sourceDuration, activeFrame),
          });
        }

        for (const row of activeRows) {
          if (row.type === "sticker") {
            await drawExportSticker(context, row, width, height, imageCache);
          } else if (row.type === "text" && row.imageSrc) {
            const image = await loadExportImage(row.imageSrc, imageCache);
            if (image) {
              const safePosition = keepOverlayInSafeArea(row.x ?? 50, row.y ?? 20, row.size ?? 36, 14);
              const imageWidth = (clamp(row.size || 36, 18, 72) / 100) * width;
              const imageHeight = imageWidth * (image.height / Math.max(1, image.width));
              context.drawImage(image, (safePosition.x / 100) * width - imageWidth / 2, (safePosition.y / 100) * height - imageHeight / 2, imageWidth, imageHeight);
            } else {
              drawExportText(context, row, width, height);
            }
          } else if (row.type === "text" || row.type === "caption") {
            drawExportText(context, row, width, height);
          }
        }
        context.restore();

        if (!renderVideo.paused && renderVideo.currentTime < endSeconds) {
          const scheduleFrame =
            typeof renderVideo.requestVideoFrameCallback === "function"
              ? (callback) => renderVideo.requestVideoFrameCallback(callback)
              : (callback) => requestAnimationFrame(callback);
          scheduleFrame(() => {
            drawFrame();
          });
        }
      };

      recorder.start(250);
      progressTimer = window.setInterval(() => {
        const elapsed = Math.max(0, (renderVideo.currentTime - startSeconds) / playbackRate);
        setExportProgress(clamp(Math.round((elapsed / Math.max(0.1, exportDurationMs / 1000)) * 100), 0, 99));
      }, 250);

      exportAudioElements.forEach(({ audio, delayMs, sourceOffsetSeconds }) => {
        window.setTimeout(() => {
          audio.currentTime = sourceOffsetSeconds;
          audio.playbackRate = playbackRate;
          audio.play().catch(() => {});
        }, delayMs);
      });

      drawFrame();
      if (renderEffectVideo) {
        renderEffectVideo.play().catch(() => {});
      }
      await renderVideo.play();

      await new Promise((resolve) => {
        const stopAtEnd = () => {
          if (renderVideo.currentTime >= endSeconds || renderVideo.ended) {
            resolve();
            return;
          }
          requestAnimationFrame(stopAtEnd);
        };
        window.setTimeout(resolve, exportDurationMs + 450);
        stopAtEnd();
      });

      renderVideo.pause();
      renderEffectVideo?.pause();
      exportAudioElements.forEach(({ audio }) => audio.pause());
      recorder.stop();
      await recordingDone;

      const renderedBlob = new Blob(chunks, { type: mimeType });
      const safeTitle = (project.title || "taly-studio-export").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-");
      const exportTitle = safeTitle || "taly-studio-export";

      if (isMp4ExportMimeType(mimeType)) {
        downloadExportBlob(renderedBlob, `${exportTitle}.mp4`);
        setStatus(`Rendered edited ${activeExportMode.label.toLowerCase()} MP4 downloaded.`);
        setExportProgress(100);
        setExportOpen(false);
        return;
      }

      try {
        setStatus("Converting rendered edit to MP4...");
        const mp4Response = await fetch(`/api/studio/render-mp4?quality=${encodeURIComponent(exportQuality)}`, {
          method: "POST",
          headers: {
            "Content-Type": renderedBlob.type || "video/webm",
            "X-TALY-Export-Quality": exportQuality,
          },
          body: renderedBlob,
        });

        if (!mp4Response.ok) {
          throw new Error("MP4 conversion is unavailable.");
        }

        const mp4Blob = await mp4Response.blob();
        downloadExportBlob(mp4Blob, `${exportTitle}.mp4`);
        setStatus(`Rendered edited ${activeExportMode.label.toLowerCase()} MP4 downloaded.`);
      } catch {
        downloadExportBlob(renderedBlob, `${exportTitle}.webm`);
        setStatus("MP4 conversion was unavailable, so the rendered WebM edit downloaded instead.");
      }
      setExportProgress(100);
      setExportOpen(false);
    } catch (error) {
      setStatus(error?.message || "Rendered export failed. Try a shorter clip or Platform quality.");
    } finally {
      if (progressTimer) {
        window.clearInterval(progressTimer);
      }
      renderVideo.pause();
      renderEffectVideo?.pause();
      exportAudioElements.forEach(({ audio }) => audio.pause());
      if (audioContext?.state && audioContext.state !== "closed") {
        audioContext.close().catch(() => {});
      }
      setExportRendering(false);
    }
  };

  const handleTemplateApply = (template) => {
    if (!videoUrl || effectiveDuration <= 0) {
      setSelectedTemplateId(template.id);
      handlePatchProject({ textOverlay: template.title, desktopToolId: "media" });
      setStatus("Upload a video before applying a full template.");
      return;
    }

    setSelectedTemplateId(template.id);
    const recipe = templateRecipes[template.id] || {
      filterId: template.id.includes("night") ? "night-shift" : template.id.includes("clean") ? "clean" : "balanced",
      speedId: template.duration <= 20 ? "1.25" : "1.0",
      keyframePreset: template.id.includes("spotlight") ? "push-in" : "reveal-rise",
      rows: [
        { type: "text", label: template.title, detail: "Template title", start: 2, end: 30, size: 38, x: 50, y: 18, textEffect: "Clean Outline" },
        { type: "caption", label: template.detail.replace(/\.$/, ""), detail: "Template caption", start: 56, end: 94, size: 46, x: 50, y: 64 },
        { type: "transition", label: "Hero Fade", detail: "Template transition", start: 38, end: 48 },
      ],
    };
    const timestamp = Date.now();
    const nextRows = recipe.rows.map((row, index) => ({
      id: `template-${template.id}-${timestamp}-${index}`,
      size: getDefaultOverlaySize(row.type),
      ...getDefaultOverlayPosition(row.type, index),
      ...row,
      start: clamp(row.start, 0, 96),
      end: clamp(row.end, row.start + 4, 100),
    }));

    handlePatchProject({
      textOverlay: template.title,
      filterId: recipe.filterId,
      speedId: recipe.speedId,
      keyframePreset: recipe.keyframePreset,
      sceneAssistOn: true,
    });
    setSelectedEffectId(template.id.includes("clean") ? "Hero Fade" : template.id.includes("night") ? "Lens Bloom" : "Beat Throb");
    setTimelineRows((current) => [...current.filter((row) => !row.id.startsWith("template-")), ...nextRows].slice(-MAX_TIMELINE_ROWS));
    setSelectedTimelineRowId(nextRows[0]?.id || "video");
    setCurrentTime((effectiveDuration * (nextRows[0]?.start ?? 0)) / 100);
    setStatus(`${template.title} built a real edit: ${nextRows.length} timed layers, pacing, filter, and movement.`);
  };

  const handleShelfAction = (label, nextStatus) => {
    setStatus(nextStatus || `${label} ready.`);
  };

  const renderTimelineRow = (row) => {
    const Icon =
      row.type === "audio"
        ? Music2
        : row.type === "template"
          ? Wand2
          : row.type === "transition"
            ? Waves
            : row.type === "sticker"
              ? Sparkles
              : row.type === "caption"
                ? FileText
                : Type;
    const rowWidth = clamp(row.end - row.start, 6, 100);

    return (
      <div key={row.id} className="studio-standalone-timeline-layer">
        <button
          type="button"
          className={`studio-standalone-timeline-lane-button ${selectedTimelineRowId === row.id ? "is-active" : ""}`}
          title={
            row.type === "audio"
              ? "Audio row"
              : row.type === "template"
                ? "Template row"
                : row.type === "transition"
                  ? "Transition row"
                  : row.type === "sticker"
                    ? "Sticker row"
                    : "Text row"
          }
          onClick={() => setSelectedTimelineRowId(row.id)}
        >
          <Icon size={18} />
        </button>
        <div className="studio-standalone-timeline-lane">
          <span className="studio-standalone-timeline-row-playhead" style={{ left: `${playheadPercent}%` }} aria-hidden="true" />
          <button
            type="button"
            className={`studio-standalone-timeline-layer-clip is-${row.type} ${selectedTimelineRowId === row.id ? "is-selected" : ""}`}
            style={{ left: `${row.start}%`, width: `${rowWidth}%` }}
            onPointerDown={(event) => handleStartTimelineClipDrag(event, row.id, row)}
            onClick={(event) => {
              if (shouldIgnoreTimelineClickAfterDrag()) {
                event.preventDefault();
                event.stopPropagation();
                return;
              }

              setSelectedTimelineRowId(row.id);
              handleTimelineSeek((timelineDuration * row.start) / 100);
            }}
          >
            <span className="studio-standalone-timeline-trim-handle is-start" onPointerDown={(event) => handleStartTrimDrag(event, row.id, "start")} />
            <span className="studio-standalone-timeline-layer-badge">
              <Icon size={12} />
            </span>
            <strong>{row.label}</strong>
            <span className="studio-standalone-timeline-trim-handle is-end" onPointerDown={(event) => handleStartTrimDrag(event, row.id, "end")} />
          </button>
        </div>
      </div>
    );
  };

  const renderStageOverlay = (row) => {
    const stickerVisual = row.type === "sticker" ? getStickerVisual(row.label) : null;
    const safePosition = keepOverlayInSafeArea(
      typeof row.x === "number" ? row.x : getDefaultOverlayPosition(row.type).x,
      typeof row.y === "number" ? row.y : getDefaultOverlayPosition(row.type).y,
      typeof row.size === "number" ? row.size : getDefaultOverlaySize(row.type),
      row.type === "caption" ? 12 : 14,
    );
    const overlaySize = clamp(
      typeof row.size === "number" ? row.size : getDefaultOverlaySize(row.type),
      getOverlaySizeBounds(row.type).min,
      getOverlaySizeBounds(row.type).max,
    );
    const canResizeOverlay = ["sticker", "text", "caption"].includes(row.type);

    const isEditableText = ["text", "caption"].includes(row.type);

    return (
      <div
        key={row.id}
        role="button"
        tabIndex={0}
        className={`studio-standalone-stage-overlay is-${row.type} ${row.type === "text" && row.imageSrc ? "has-template-image" : ""} ${
          row.type === "text" && row.textEffect ? `is-text-effect is-${getTextEffectPreviewType(row.textEffect)}` : ""
        } ${
          selectedTimelineRowId === row.id ? "is-selected" : ""
        }`}
        style={asCssProperties({
          left: `${safePosition.x}%`,
          top: `${safePosition.y}%`,
          width: `${overlaySize}%`,
          "--overlay-font-scale": overlaySize / getDefaultOverlaySize(row.type),
        })}
        onPointerDown={(event) => handleStartOverlayDrag(event, row.id)}
        onClick={() => setSelectedTimelineRowId(row.id)}
      >
        {stickerVisual?.imageSrc ? (
          <img className="studio-stage-sticker-image" src={stickerVisual.imageSrc} alt="" />
        ) : row.type === "text" && row.imageSrc ? (
          <img className="studio-stage-text-template-image" src={row.imageSrc} alt={row.label} />
        ) : stickerVisual ? (
          <span className="studio-stage-sticker-glyph" aria-label={row.label}>
            <b>{stickerVisual.glyph}</b>
            <small>{row.label}</small>
          </span>
        ) : isEditableText && selectedTimelineRowId === row.id ? (
          <textarea
            className="studio-stage-text-editor"
            value={row.label}
            aria-label="Edit text"
            rows={2}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => handleUpdateTextRowLabel(row.id, event.target.value)}
          />
        ) : (
          <span>{row.label}</span>
        )}
        {canResizeOverlay && selectedTimelineRowId === row.id ? (
          <span
            className="studio-stage-overlay-resize-handle"
            role="presentation"
            aria-hidden="true"
            onPointerDown={(event) => handleStartOverlayResize(event, row)}
          />
        ) : null}
      </div>
    );
  };

  const renderCropOverlay = () =>
    cropEditorOpen && videoUrl ? (
      <div className="studio-standalone-crop-overlay" aria-label="9:16 crop frame">
        <span className="studio-standalone-crop-shade is-top" />
        <span className="studio-standalone-crop-shade is-bottom" />
        <div className="studio-standalone-crop-frame">
          <span className="studio-standalone-crop-grid is-v-one" />
          <span className="studio-standalone-crop-grid is-v-two" />
          <span className="studio-standalone-crop-grid is-h-one" />
          <span className="studio-standalone-crop-grid is-h-two" />
          <span className="studio-standalone-crop-handle is-top-left" />
          <span className="studio-standalone-crop-handle is-top-right" />
          <span className="studio-standalone-crop-handle is-bottom-left" />
          <span className="studio-standalone-crop-handle is-bottom-right" />
        </div>
      </div>
    ) : null;

  const renderTimelineEditor = ({ mobile = false } = {}) => (
    <div className={`studio-standalone-desktop-timeline-shell ${mobile ? "studio-standalone-mobile-timeline-shell" : ""}`}>
      {!mobile ? (
        <div className="studio-standalone-desktop-timeline-toolbar">
          <div className="studio-standalone-timeline-icon-group">
            <button type="button" className="studio-standalone-timeline-icon-button" aria-label="Reset" title="Reset" onClick={handleReset}>
              <RefreshCcw size={18} />
            </button>
            <button
              type="button"
              className="studio-standalone-timeline-icon-button"
              aria-label="Trim selected clip"
              title="Trim selected clip"
              onClick={handleTrimSelectedClip}
            >
              <Scissors size={18} />
            </button>
            <button
              type="button"
              className={`studio-standalone-timeline-icon-button ${cropEditorOpen ? "is-active" : ""}`}
              aria-label="Crop video"
              title="Crop video"
              onClick={handleCropVideo}
            >
              <Crop size={18} />
            </button>
            <button
              type="button"
              className="studio-standalone-timeline-icon-button"
              aria-label="Delete selected item"
              title="Delete selected item"
              onClick={handleDeleteSelectedTimelineRow}
            >
              <Trash2 size={18} />
            </button>
            <button type="button" className="studio-standalone-timeline-icon-button" aria-label="Export" title="Export" onClick={handleExport}>
              <Download size={18} />
            </button>
          </div>
          <div className="studio-standalone-desktop-timeline-play">
            <button
              type="button"
              className="studio-standalone-play-button"
              aria-label={isPlaying ? "Pause" : "Play"}
              title={isPlaying ? "Pause" : "Play"}
              onClick={handleTogglePlayback}
            >
              {isPlaying ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <span>
              {formatTime(currentTime)} / {displayedDurationTime}
            </span>
          </div>
          <div className="studio-standalone-timeline-icon-group">
            <div className="studio-standalone-zoom-controls" aria-label="Zoom controls">
              <button
                type="button"
                className="studio-standalone-zoom-button"
                aria-label="Zoom out"
                title="Zoom out"
                onClick={() => handleZoomChange((cropEditorOpen ? draftCrop.scale : project.zoom || 1) - 0.1)}
              >
                <Minus size={16} />
              </button>
              <input
                className="studio-standalone-zoom-slider"
                type="range"
                min="1"
                max="2.5"
                step="0.01"
                value={cropEditorOpen ? draftCrop.scale : project.zoom || 1}
                aria-label="Zoom"
                onChange={(event) => handleZoomChange(event.target.value)}
              />
              <button
                type="button"
                className="studio-standalone-zoom-button"
                aria-label="Zoom in"
                title="Zoom in"
                onClick={() => handleZoomChange((cropEditorOpen ? draftCrop.scale : project.zoom || 1) + 0.1)}
              >
                <Plus size={16} />
              </button>
            </div>
            <button
              type="button"
              className={`studio-standalone-timeline-icon-button ${compareOn ? "is-active" : ""}`}
              aria-label="Compare"
              title="Compare"
              onClick={handleToggleCompare}
            >
              <Columns2 size={18} />
            </button>
            <button
              type="button"
              className={`studio-standalone-timeline-icon-button ${guidesOn ? "is-active" : ""}`}
              aria-label="Guides"
              title="Guides"
              onClick={() => setGuidesOn((current) => !current)}
            >
              <Grid2X2 size={18} />
            </button>
            <button
              type="button"
              className="studio-standalone-timeline-icon-button"
              aria-label="Auto Edit"
              title="Auto Edit"
              onClick={handleAutoEdit}
            >
              <Wand2 size={18} />
            </button>
          </div>
        </div>
      ) : null}
      <div className="studio-standalone-desktop-timeline-ruler">
        {timelineMarkers.map((marker, index) => (
          <span key={`${marker.label}-${index}`} style={{ left: `${marker.position}%` }}>
            {marker.label}
          </span>
        ))}
      </div>
      <div className="studio-standalone-desktop-timeline-stack">
        {overlayRows.map((row) => renderTimelineRow(row))}
        {timelineTransitionRows.map((row) => renderTimelineRow(row))}
        <div className="studio-standalone-desktop-timeline">
          <button
            type="button"
            className={`studio-standalone-timeline-audio-button ${selectedTimelineRowId === "video" ? "is-active" : ""}`}
            aria-label="Toggle video row audio"
            title="Toggle video row audio"
            onClick={() => {
              setSelectedTimelineRowId("video");
              handleToggleClipMute();
            }}
          >
            {videoAudioOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <div className="studio-standalone-desktop-timeline-track">
            <span className="studio-standalone-timeline-row-playhead" style={{ left: `${playheadPercent}%` }} aria-hidden="true" />
            <input
              className="studio-standalone-timeline-range"
              type="range"
              min="0"
              max={Math.max(timelineDuration, 0.1)}
              step="0.01"
              value={clamp(timelineCurrentTime, 0, Math.max(timelineDuration, 0.1))}
              onChange={(event) => handleTimelineSeek(Number(event.target.value))}
            />
            {videoUrl ? (
              <>
                {videoTimelineClips.map((clip) => {
                  const isActiveTimelineClip = clip.url === videoUrl;
                  const timelineFrame = clip.frame || (isActiveTimelineClip ? videoTimelineFrame : "");

                  return (
                    <button
                      key={clip.id}
                      type="button"
                      className={`studio-standalone-timeline-clip ${isActiveTimelineClip && selectedTimelineRowId === "video" ? "is-selected" : ""}`}
                      aria-label={`Select ${clip.name || "video clip"}`}
                      title={clip.name || "Select video clip"}
                      style={{
                        left: `${clip.left}%`,
                        width: `${clip.width}%`,
                        backgroundPosition: `${clamp(keyframedFrame.mediaX, 0, 100)}% ${clamp(keyframedFrame.mediaY, 0, 100)}%`,
                        backgroundSize: `${Math.round(clamp(keyframedFrame.zoom, 1, 2.5) * 100)}% auto`,
                        ...(timelineFrame
                          ? {
                              backgroundImage: `linear-gradient(90deg, rgba(0, 0, 0, 0.06), rgba(0, 0, 0, 0.18)), url(${timelineFrame})`,
                            }
                          : {}),
                      }}
                      onPointerDown={(event) => {
                        if (videoTimelineClips.length === 1 && isActiveTimelineClip) {
                          handleStartTimelineClipDrag(event, "video");
                        }
                      }}
                      onClick={(event) => {
                        if (shouldIgnoreTimelineClickAfterDrag()) {
                          event.preventDefault();
                          event.stopPropagation();
                          return;
                        }

                        if (!isActiveTimelineClip && clip.url) {
                          activateVideoClip(clip);
                          return;
                        }

                        setSelectedTimelineRowId("video");
                      }}
                    >
                      {videoTimelineClips.length === 1 && isActiveTimelineClip ? (
                        <>
                          <span className="studio-standalone-timeline-trim-handle is-start" onPointerDown={(event) => handleStartTrimDrag(event, "video", "start")} />
                          <span className="studio-standalone-timeline-trim-handle is-end" onPointerDown={(event) => handleStartTrimDrag(event, "video", "end")} />
                        </>
                      ) : null}
                    </button>
                  );
                })}
                {videoTransitionBoundaries
                  .filter((boundary) => !boundary.hasTransition)
                  .map((boundary) => (
                    <button
                      key={boundary.id}
                      type="button"
                      className={`studio-standalone-video-row-add-transition ${
                        pendingTransitionBoundary?.id === boundary.id ? "is-pending" : ""
                      }`}
                      aria-label={`Add transition between ${boundary.fromLabel} and ${boundary.toLabel}`}
                      title={`Add transition between ${boundary.fromLabel} and ${boundary.toLabel}`}
                      style={{ left: `${boundary.displayLeft}%` }}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        handleOpenTransitionBoundary(boundary);
                      }}
                    >
                      <Plus size={15} />
                    </button>
                  ))}
                {betweenVideoTransitionRows.map((row) => {
                  const rowWidth = clamp(row.end - row.start, 2, BETWEEN_VIDEO_TRANSITION_WIDTH_PERCENT);

                  return (
                    <button
                      key={row.id}
                      type="button"
                      className={`studio-standalone-video-row-transition ${selectedTimelineRowId === row.id ? "is-selected" : ""}`}
                      aria-label={`${row.label} between videos`}
                      title={`${row.label} between videos`}
                      style={{ left: `${row.start}%`, width: `${rowWidth}%` }}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setSelectedTimelineRowId(row.id);
                        handleTimelineSeek((timelineDuration * row.start) / 100);
                      }}
                    >
                      <Waves size={13} />
                    </button>
                  );
                })}
                <button
                  type="button"
                  className="studio-standalone-timeline-upload-button is-append"
                  aria-label="Upload another video"
                  title="Upload another video"
                  style={{ left: `${appendUploadLeftPercent}%` }}
                  onClick={openVideoPicker}
                >
                  <Upload size={20} />
                </button>
              </>
            ) : (
              <button type="button" className="studio-standalone-timeline-upload-button is-empty" aria-label="Upload videos" title="Upload videos" onClick={openVideoPicker}>
                <Upload size={28} />
                <strong>Upload videos</strong>
              </button>
            )}
          </div>
        </div>
        {audioRows.map((row) => renderTimelineRow(row))}
      </div>
    </div>
  );

  const previewMedia = (ref, compare = false, compareRef = compareVideoRef) =>
    videoUrl ? (
      <>
        <video
          ref={ref}
          src={videoUrl}
          className={`studio-standalone-video ${project.backgroundMode === "cutout" ? "is-cutout" : ""} ${
            project.stabilizationOn ? "is-stabilized" : ""
          } ${cropEditorOpen ? "is-crop-editing" : ""} ${dragMediaState ? "is-crop-dragging" : ""} ${
            activeTransitionVariant ? `is-transition-${activeTransitionVariant}` : ""
          }`}
          playsInline
          muted={!videoAudioOn}
          onPointerDown={compare || !cropEditorOpen ? undefined : handleStartMediaDrag}
          onLoadedMetadata={(event) => {
            const nextDuration = Number(event.currentTarget.duration) || 14;
            setVideoDuration(nextDuration);
            setVideoClips((current) => current.map((clip) => (clip.url === videoUrl ? { ...clip, duration: nextDuration } : clip)));
            setCurrentTime(clipTimelineStartSeconds);
            setStatus("Preview ready.");
          }}
          onLoadedData={(event) => {
            try {
              const video = event.currentTarget;
              const canvas = document.createElement("canvas");
              canvas.width = video.videoWidth || 320;
              canvas.height = video.videoHeight || 180;
              const context = canvas.getContext("2d");
              context?.drawImage(video, 0, 0, canvas.width, canvas.height);
              const nextFrame = canvas.toDataURL("image/jpeg", 0.74);
              setVideoTimelineFrame(nextFrame);
              setVideoClips((current) => current.map((clip) => (clip.url === videoUrl ? { ...clip, frame: nextFrame } : clip)));
            } catch {
              setVideoTimelineFrame("");
            }
          }}
          onTimeUpdate={(event) => {
            if ((isMobileViewport && ref !== mobileVideoRef) || (!isMobileViewport && ref !== videoRef)) {
              return;
            }

            const sourceTime = clamp(event.currentTarget.currentTime || 0, trimStartSeconds, trimEndSeconds || effectiveDuration || 0);
            const localTimelineTime = sourceTime - trimStartSeconds;
            const nextTime = clamp(clipTimelineStartSeconds + localTimelineTime, clipTimelineStartSeconds, clipTimelineEndSeconds);
            if (sourceTime >= trimEndSeconds - 0.03) {
              setIsPlaying(false);
              event.currentTarget.pause();
              setCurrentTime(clipTimelineEndSeconds);
              return;
            }
            setCurrentTime((current) => (Math.abs(current - nextTime) > 0.08 ? nextTime : current));
          }}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(clipTimelineEndSeconds);
          }}
          style={{ objectPosition: previewMediaObjectPosition, transform: previewMediaTransform }}
        />
        {project.backgroundMode === "cutout" ? <div className="studio-standalone-cutout-backdrop" aria-hidden="true" /> : null}
        {compare ? (
          <div className="studio-standalone-compare" style={{ clipPath: `inset(0 ${100 - comparePosition}% 0 0)` }}>
            <video
              ref={compareRef}
              src={videoUrl}
              className={`studio-standalone-video ${activeTransitionVariant ? `is-transition-${activeTransitionVariant}` : ""}`}
              playsInline
              muted
              style={{ objectPosition: previewMediaObjectPosition, transform: previewMediaTransform }}
            />
          </div>
        ) : null}
        {!compare && filterIsActive ? (
          <div className="studio-filter-look" style={activeFilterLookStyle} aria-hidden="true" />
        ) : null}
        {!compare && effectIsActive && selectedEffectOverlayVideo ? (
          <video
            ref={effectOverlayVideoRef}
            className="studio-standalone-effect-overlay-video"
            src={selectedEffectOverlayVideo}
            playsInline
            muted
            loop
            autoPlay
            preload="auto"
            style={{ opacity: effectStrength / 100 }}
            aria-hidden="true"
          />
        ) : null}
        {activeTransitionVariant ? (
          <div
            className={`studio-standalone-transition-overlay is-${activeTransitionVariant}`}
            aria-hidden="true"
          >
            <span className="studio-standalone-transition-layer is-a" />
            <span className="studio-standalone-transition-layer is-b" />
            <span className="studio-standalone-transition-layer is-c" />
          </div>
        ) : null}
      </>
    ) : (
      <div
        className={`studio-standalone-empty ${stageDragActive ? "is-drag-active" : ""}`}
        role="button"
        tabIndex={0}
        aria-label="Upload video to studio"
        onClick={openVideoPicker}
        onKeyDown={handleStageUploadKeyDown}
        onDragEnter={handleStageDragEnter}
        onDragOver={handleStageDragOver}
        onDragLeave={handleStageDragLeave}
        onDrop={handleStageDrop}
      >
        <div className="studio-standalone-empty-upload-icon">
          <Upload size={34} strokeWidth={2.2} />
        </div>
        <strong>Upload video</strong>
        <p>Tap to choose one or more clips.</p>
        <span className="studio-standalone-empty-limit">{formatTime(MAX_TALY_VIDEO_DURATION_SECONDS)} max when posting</span>
      </div>
    );

  const renderRowShelf = (section, activeId, onSelect, options = {}) => (
    <section key={section.id} className="studio-library-section">
      <div className="studio-library-section-head">
        <h4>{section.label}</h4>
        <button type="button" onClick={() => handleShelfAction(section.label, `${section.label} shelf opened.`)}>
          View all
        </button>
      </div>
      <div className="studio-library-row">
        {createRowItems(section.items, section.id)
          .filter((item) => !selectedLibraryFilter || item.title.toLowerCase().includes(selectedLibraryFilter.toLowerCase()))
          .map((item) => (
            <button
              key={item.id}
              type="button"
              className={`studio-library-tile ${options.assetType ? "is-overlay-draggable" : ""} ${activeId === item.title ? "is-active" : ""}`}
              onPointerDown={(event) => {
                if (!options.assetType) {
                  return;
                }
                handleStartAssetDrag(event, {
                  type: options.assetType,
                  label: item.title,
                  imageSrc: options.assetType === "text" ? textTemplateImages[item.title] || "" : undefined,
                });
              }}
              onClick={(event) => {
                if (shouldIgnoreAssetClickAfterDrag()) {
                  event.preventDefault();
                  event.stopPropagation();
                  return;
                }
                onSelect(item.title);
              }}
            >
              <div
                className={`studio-library-art is-${item.accent} is-${item.motion} ${item.imageSrc ? "has-image" : ""} ${
                  item.isTextTemplate ? "has-text-template" : ""
                } ${stickerImages[item.title] ? "has-sticker-image" : ""
                }`}
                aria-hidden="true"
              >
                {item.imageSrc ? <img src={item.imageSrc} alt="" /> : <span>{item.glyph}</span>}
              </div>
              <strong>{item.title}</strong>
            </button>
          ))}
      </div>
    </section>
  );

  const renderEffectPreview = (item, itemIndex = 0, options = {}) => {
    const overlayVideo = getEffectOverlayVideo(item);
    return (
      <div className="studio-effect-preview" aria-hidden="true">
        {overlayVideo ? (
          <video
            ref={options.stageOverlayRef || undefined}
            className="studio-effect-thumb is-video-overlay"
            src={overlayVideo}
            playsInline
            muted
            loop
            autoPlay
            preload="metadata"
          />
        ) : (
          <img className="studio-effect-thumb" src={getEffectPreviewImage(item, itemIndex)} alt="" decoding="async" />
        )}
        {!overlayVideo ? (
          <>
            <span className="studio-effect-badge">{getEffectPreviewBadge(item)}</span>
            <span className="studio-effect-subject" />
            <span className="studio-effect-layer is-one" />
            <span className="studio-effect-layer is-two" />
            <span className="studio-effect-layer is-three" />
            <span className="studio-effect-spark is-a" />
            <span className="studio-effect-spark is-b" />
            <span className="studio-effect-spark is-c" />
          </>
        ) : null}
      </div>
    );
  };

  const renderFilterShelf = (section, sectionIndex) => (
    <section key={section.id} className="studio-library-section">
      <div className="studio-library-section-head">
        <h4>{section.label}</h4>
        <button type="button" onClick={() => handleShelfAction(section.label, `${section.label} filters opened.`)}>
          View all
        </button>
      </div>
      <div className="studio-library-row studio-filter-row">
        {section.items.map((item, itemIndex) => {
          const preview = getFilterPreview(item, sectionIndex, itemIndex);
          const meta = getFilterMeta(preview);
          const isActive = project.filterId === preview.id;
          return (
            <button
              key={`${section.id}-${item}`}
              type="button"
              className={`studio-filter-tile ${isActive ? "is-active" : ""}`}
              onClick={() => {
                const nextStrength = preview.id === defaultState.filterId ? defaultState.filterStrength : Math.max(project.filterStrength || 84, 72);
                handlePatchProject({ filterId: preview.id, filterStrength: nextStrength });
                setStatus(preview.id === defaultState.filterId ? "Original video restored." : `${item} filter applied.`);
              }}
            >
              <div
                className="studio-filter-preview"
                style={getFilterPreviewStyle(preview, project.filterStrength, preview.previewImage)}
                aria-hidden="true"
              >
                {isActive ? <span className="studio-filter-active-mark"><Check size={14} /></span> : null}
                <span className="studio-filter-meter" style={asCssProperties({ "--filter-meter": `${meta.score}%` })} />
              </div>
              <div className="studio-filter-copy">
                <strong>{item}</strong>
                <span>{preview.vibe || preview.label}</span>
              </div>
              <div className="studio-filter-meta" aria-hidden="true">
                <span>{meta.tone}</span>
                <i />
                <span>{meta.score}%</span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );

  const renderEffectShelf = (section) => (
    <section key={section.id} className="studio-library-section">
      <div className="studio-library-section-head">
        <h4>{section.label}</h4>
        <button type="button" onClick={() => handleShelfAction(section.label, `${section.label} effects opened.`)}>
          View all
        </button>
      </div>
      <div className="studio-library-row studio-effect-row">
        {section.items
          .map((item, itemIndex) => {
            const previewType = getEffectPreviewType(item);
            const previewMeta = getEffectPreviewMeta(item);
            return (
              <button
                key={`${section.id}-${item}`}
                type="button"
                className={`studio-effect-tile is-${previewType} ${selectedEffectId === item ? "is-active" : ""}`}
                style={{ ...getEffectPreviewAccent(item, itemIndex), ...effectIntensityStyle }}
                aria-pressed={selectedEffectId === item}
                onClick={() => {
                  setSelectedEffectId(item);
                  setStatus(`${item} effect applied.`);
                }}
              >
                {renderEffectPreview(item, itemIndex)}
                <div className="studio-effect-copy">
                  <strong>{item}</strong>
                  <span>{getEffectPreviewCopy(item)}</span>
                </div>
                <div className="studio-effect-meta" aria-hidden="true">
                  <span>{previewMeta.timing}</span>
                  <span>{previewMeta.layer}</span>
                  <i style={asCssProperties({ "--effect-meter": `${previewMeta.intensity}%` })} />
                </div>
              </button>
            );
          })}
      </div>
    </section>
  );

  const renderTextEffectShelf = (section) => (
    <section key={section.id} className="studio-library-section">
      <div className="studio-library-section-head">
        <h4>{section.label}</h4>
        <button type="button" onClick={() => handleShelfAction(section.label, `${section.label} text effects opened.`)}>
          View all
        </button>
      </div>
      <div className="studio-library-row studio-text-effect-row">
        {section.items
          .filter((item) => !selectedLibraryFilter || item.toLowerCase().includes(selectedLibraryFilter.toLowerCase()))
          .map((item) => {
            const previewType = getTextEffectPreviewType(item);
            return (
              <button
                key={`${section.id}-${item}`}
                type="button"
                className={`studio-text-effect-tile is-overlay-draggable is-${previewType} ${selectedTextItem === item ? "is-active" : ""}`}
                onPointerDown={(event) =>
                  handleStartAssetDrag(event, {
                    type: "text",
                    label: "TALY",
                    textEffect: item,
                  })
                }
                onClick={(event) => {
                  if (shouldIgnoreAssetClickAfterDrag()) {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                  }
                  setSelectedTextItem(item);
                  handlePatchProject({ textOverlay: "TALY" });
                  const nextRow = addTimelineRow({ type: "text", label: "TALY", textEffect: item });
                  setStatus(nextRow ? `${item} text effect added.` : `${item} is ready.`);
                }}
              >
                <div className="studio-text-effect-preview" aria-hidden="true">
                  <span className="studio-text-effect-sample">TALY</span>
                  <span className="studio-text-effect-layer is-one">TALY</span>
                  <span className="studio-text-effect-layer is-two">TALY</span>
                </div>
                <strong>{item}</strong>
                <span>{textEffectDescriptions[item] || "Styled text"}</span>
              </button>
            );
          })}
      </div>
    </section>
  );

  const renderTransitionShelf = (section) => (
    <section key={section.id} className="studio-library-section">
      <div className="studio-library-section-head">
        <h4>{section.label}</h4>
        <button type="button" onClick={() => handleShelfAction(section.label, `${section.label} transitions opened.`)}>
          View all
        </button>
      </div>
      <div className="studio-library-row studio-transition-row">
        {section.items
          .filter((item) => !selectedLibraryFilter || item.toLowerCase().includes(selectedLibraryFilter.toLowerCase()))
          .map((item) => {
            const preview = getTransitionPreview(item);
            return (
              <button
                key={`${section.id}-${item}`}
                type="button"
                className={`studio-transition-tile is-${preview.variant} ${selectedTransitionId === item ? "is-active" : ""}`}
                onClick={() => handleAddTransition(item)}
              >
                <div className="studio-transition-card-preview" aria-hidden="true">
                  <img src={TRANSITION_PREVIEW_IMAGE_SRC} alt="" />
                  <span className="studio-transition-frame is-before" />
                  <span className="studio-transition-frame is-after" />
                  <span className="studio-transition-motion" />
                  <span className="studio-transition-beam is-one" />
                  <span className="studio-transition-beam is-two" />
                </div>
                <strong>{item}</strong>
                <span className="studio-transition-meta">
                  <span>{preview.description}</span>
                  <small>{preview.pace}</small>
                </span>
              </button>
            );
          })}
      </div>
    </section>
  );

  const renderDesktopPanel = () => {
    switch (project.desktopToolId) {
      case "elements":
        return (
          <div className="studio-library-panel">
            <div className="studio-library-search">
              <Search size={18} />
              <input value={selectedLibraryFilter} onChange={(event) => setSelectedLibraryFilter(event.target.value)} placeholder="Search stickers" />
            </div>
            {stickerCategories.map((section) =>
              renderRowShelf(section, selectedStickerCategory === section.id ? "" : null, (item) => {
                setSelectedStickerCategory(section.id);
                handlePatchProject({ textOverlay: item });
                const nextRow = addTimelineRow({ type: "sticker", label: item });
                setStatus(nextRow ? `${item} sticker added to the timeline.` : `${item} sticker is ready.`);
              }, { assetType: "sticker" }),
            )}
          </div>
        );
      case "audio":
        return (
          <div className="studio-library-panel">
            <div className="studio-library-tabs">
              <button type="button" className={selectedAudioTab === "music" ? "is-active" : ""} onClick={() => setSelectedAudioTab("music")}>
                Music
              </button>
              <button type="button" className={selectedAudioTab === "sfx" ? "is-active" : ""} onClick={() => setSelectedAudioTab("sfx")}>
                Sound effects
              </button>
            </div>
            <div className="studio-library-search">
              <Search size={18} />
              <input placeholder={selectedAudioTab === "music" ? "Search music" : "Search sound effects"} />
            </div>
            <button type="button" className="studio-media-upload" onClick={() => audioInputRef.current?.click()}>
              <Music2 size={18} />
              Upload your own audio
            </button>
            <div className="studio-audio-list">
              {(selectedAudioTab === "music" ? musicTracks : soundEffects).map((track) => (
                <article
                  key={track.id}
                  className="studio-audio-row"
                >
                  <div className="studio-audio-thumb">
                    <Music2 size={28} />
                  </div>
                  <div className="studio-audio-meta">
                    <strong>{track.title}</strong>
                    <span>
                      {track.duration} · {track.artist}
                    </span>
                  </div>
                  <div className="studio-audio-actions">
                    <button
                      type="button"
                      className={`studio-audio-action-button ${previewAudioId === track.id ? "is-active" : ""}`}
                      aria-label={previewAudioId === track.id ? "Pause preview" : "Play preview"}
                      title={previewAudioId === track.id ? "Pause preview" : "Play preview"}
                      onClick={() => handlePreviewAudio(track, selectedAudioTab === "sfx" ? "sfx" : "music")}
                    >
                      {previewAudioId === track.id ? <Pause size={18} /> : <Play size={18} />}
                    </button>
                    <button
                      type="button"
                      className="studio-audio-action-button is-primary"
                      aria-label="Add to timeline"
                      title="Add to timeline"
                      onClick={() => handleAddAudioTrack(track, selectedAudioTab === "sfx" ? "sfx" : "music")}
                    >
                      <Plus size={18} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        );
      case "text":
        return (
          <div className="studio-library-panel">
            <div className="studio-library-tabs">
              <button type="button" className={selectedTextTab === "templates" ? "is-active" : ""} onClick={() => setSelectedTextTab("templates")}>
                Texts
              </button>
              <button type="button" className={selectedTextTab === "effects" ? "is-active" : ""} onClick={() => setSelectedTextTab("effects")}>
                Text effects
              </button>
            </div>
            {selectedEditableTextRow ? (
              <label className="studio-standalone-field dark">
                <span>Edit selected text</span>
                <textarea
                  rows={3}
                  value={selectedEditableTextRow.label}
                  onChange={(event) => handleUpdateTextRowLabel(selectedEditableTextRow.id, event.target.value)}
                />
              </label>
            ) : null}
            <div className="studio-text-basics">
              <button
                type="button"
                onClick={() => {
                  handlePatchProject({ textOverlay: "Add headline" });
                  const nextRow = addTimelineRow({ type: "text", label: "Add headline" });
                  setStatus(nextRow ? "Headline added to the timeline." : "Headline is ready.");
                }}
              >
                Add headline
              </button>
              <button
                type="button"
                onClick={() => {
                  setCaptionDraft("Add caption text");
                  const nextRow = addTimelineRow({ type: "text", label: "Add caption text" });
                  setStatus(nextRow ? "Caption text added to the timeline." : "Caption text is ready.");
                }}
              >
                Add caption text
              </button>
            </div>
            {selectedTextTab === "templates"
              ? textTemplateSections.map((section) =>
                  renderRowShelf(section, selectedTextItem, (item) => {
                    setSelectedTextItem(item);
                    handlePatchProject({ textOverlay: item });
                    const nextRow = addTimelineRow({ type: "text", label: item, imageSrc: textTemplateImages[item] || "" });
                    setStatus(nextRow ? `${item} template added.` : `${item} is ready.`);
                  }, { assetType: "text" }),
                )
              : textEffectSections.map((section) => renderTextEffectShelf(section))}
          </div>
        );
      case "captions":
        return (
          <div className="studio-library-panel">
            <div className="studio-captions-grid">
              {[
                { id: "auto", title: "Auto captions", detail: "Automatically recognize speech in videos." },
                { id: "upload", title: "Upload caption file", detail: "Supports .srt, .ass, .lrc" },
              ].map((card) => (
                <button
                  key={card.id}
                  type="button"
                  className="studio-caption-card"
                  onClick={() => {
                    if (card.id === "auto") {
                      handleGenerateSmartCaptions();
                      return;
                    }
                    if (card.id === "upload") {
                      captionInputRef.current?.click();
                    }
                    setStatus(`${card.title} opened.`);
                  }}
                >
                  <strong>{card.title}</strong>
                  <p>{card.detail}</p>
                </button>
              ))}
            </div>
            <label className="studio-standalone-field dark">
              <span>Caption draft</span>
              <textarea rows={5} value={captionDraft} onChange={(event) => setCaptionDraft(event.target.value)} />
            </label>
            <div className="studio-standalone-actions">
              <button
                type="button"
                className="studio-standalone-primary"
                onClick={() => {
                  handleGenerateSmartCaptions(captionDraft);
                }}
              >
                Apply captions
              </button>
              <button type="button" className="studio-standalone-secondary dark" onClick={() => handleAiWrite("Generate captions for this edit")}>
                Generate
              </button>
            </div>
          </div>
        );
      case "effects":
        return (
          <div className="studio-library-panel">
            <div className="studio-effect-control-card">
              {effectIsActive ? (
                <div className={`studio-effect-control-preview is-${selectedEffectType}`} style={{ ...getEffectPreviewAccent(selectedEffectId, 0), ...effectIntensityStyle }}>
                  {renderEffectPreview(selectedEffectId, 0)}
                </div>
              ) : null}
              <div className="studio-effect-control-copy">
                <span>Active effect</span>
                <strong>{effectIsActive ? selectedEffectId : "None"}</strong>
                <p>{selectedEffectMeta.timing} timing · {selectedEffectMeta.layer} layer</p>
                {effectIsActive ? (
                  <label className="studio-effect-strength">
                    <span>Strength</span>
                    <input
                      type="range"
                      min="20"
                      max="100"
                      value={effectStrength}
                      onChange={(event) => {
                        handlePatchProject({ effectStrength: Number(event.target.value) });
                      }}
                    />
                    <b>{effectStrength}%</b>
                  </label>
                ) : null}
              </div>
            </div>
            <div className="studio-effect-quick-row" aria-label="Quick effect styles">
              {effectQuickStyles.map((style) => (
                <button
                  key={style.id}
                  type="button"
                  className={selectedEffectId === style.effectId ? "is-active" : ""}
                  aria-pressed={selectedEffectId === style.effectId}
                  onClick={() => {
                    setSelectedEffectId(style.effectId);
                    handlePatchProject({ filterId: style.filterId, speedId: style.speedId, effectStrength: style.strength });
                    setStatus(`${style.label} effect stack applied.`);
                  }}
                >
                  {style.label}
                </button>
              ))}
            </div>
            <div className="studio-library-search">
              <Search size={18} />
              <input aria-label="Search effects" value={selectedLibraryFilter} onChange={(event) => setSelectedLibraryFilter(event.target.value)} placeholder="Search effects" />
            </div>
            {filteredEffectSections.length > 0 ? (
              filteredEffectSections.map((section) => renderEffectShelf(section))
            ) : (
              <div className="studio-library-empty-state">
                <strong>No effects found</strong>
                <span>Try motion, glow, split, film, beat, or blur.</span>
              </div>
            )}
          </div>
        );
      case "transitions":
        return (
          <div className="studio-library-panel">
            <div className="studio-transition-help">
              <div className={`studio-transition-demo is-${getTransitionVariant(selectedTransitionId)}`}>
                <span className="studio-transition-demo-cut is-a" />
                <span className="studio-transition-demo-cut is-b" />
                <span className="studio-transition-demo-glow" />
              </div>
              <div className="studio-transition-help-copy">
                <strong>{selectedTransitionId}</strong>
                <span>{getTransitionPreview(selectedTransitionId).description} · {getTransitionPreview(selectedTransitionId).accent}</span>
                <p>Add one to the timeline, then scrub or play across the clip to see the move in context.</p>
              </div>
            </div>
            {transitionSections.map((section) => renderTransitionShelf(section))}
          </div>
        );
      case "filters":
        return (
          <div className="studio-library-panel studio-filter-panel">
            <div className="studio-filter-workbench">
              <div
                className="studio-filter-hero-preview"
                style={getFilterPreviewStyle(activeFilter, project.filterStrength, filterPreviewImageSource)}
                aria-hidden="true"
              />
              <div className="studio-filter-hero-copy">
                <span>Active filter</span>
                <strong>{activeFilter.label}</strong>
                <p>{getFilterMeta(activeFilter).tone} look · {activeFilter.vibe}</p>
              </div>
              <label className="studio-filter-strength">
                <span>Strength</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={project.filterStrength}
                  onChange={(event) => handlePatchProject({ filterStrength: Number(event.target.value) })}
                />
                <b>{project.filterStrength}%</b>
              </label>
              <button
                type="button"
                className="studio-filter-reset"
                onClick={() => {
                  handlePatchProject({ filterId: defaultState.filterId, filterStrength: defaultState.filterStrength });
                  setStatus("Filter cleared. Original video restored.");
                }}
              >
                <RefreshCcw size={16} />
                Clear
              </button>
            </div>
            <div className="studio-library-search studio-filter-search">
              <Search size={18} />
              <input value={selectedLibraryFilter} onChange={(event) => setSelectedLibraryFilter(event.target.value)} placeholder="Search filters by tone or vibe" />
              {selectedLibraryFilter ? (
                <button type="button" onClick={() => setSelectedLibraryFilter("")} aria-label="Clear filter search">
                  <X size={16} />
                </button>
              ) : null}
            </div>
            <div className="studio-filter-category-tabs" role="tablist" aria-label="Filter categories">
              {filterCategoryTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={selectedFilterSection === tab.id ? "is-active" : ""}
                  onClick={() => setSelectedFilterSection(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {filteredFilterSections.length > 0 ? (
              filteredFilterSections.map((section, sectionIndex) => renderFilterShelf(section, sectionIndex))
            ) : (
              <div className="studio-filter-empty">
                <SlidersHorizontal size={22} />
                <strong>No filters found</strong>
                <span>Try a tone like warm, cool, film, vivid, or high contrast.</span>
              </div>
            )}
          </div>
        );
      case "smart":
        return (
          <div className="studio-library-panel">
            <div className="studio-smart-grid">
              {smartToolCards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  className={`studio-smart-card ${
                    (card.id === "cutout" && project.backgroundMode === "cutout") ||
                    (card.id === "stabilize" && project.stabilizationOn) ||
                    (card.id === "scene" && project.sceneAssistOn) ||
                    (card.id === "keyframes" && project.keyframePreset !== "none")
                      ? "is-active"
                      : ""
                  }`}
                  onClick={() => handleApplySmartTool(card.id)}
                >
                  <strong>{card.title}</strong>
                  <span>{card.detail}</span>
                </button>
              ))}
            </div>
            <label className="studio-standalone-field dark">
              <span>Transcript editor</span>
              <textarea
                rows={5}
                value={transcriptDraft}
                onChange={(event) => setTranscriptDraft(event.target.value)}
                placeholder="Paste spoken lines, then sync as timed captions."
              />
            </label>
            <div className="studio-keyframe-panel">
              <p>Keyframe movement</p>
              <div className="studio-keyframe-icon-row">
                {keyframePresets.map((preset) => {
                  const Icon = preset.icon;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`studio-keyframe-icon-button ${project.keyframePreset === preset.id ? "is-active" : ""}`}
                      title={`${preset.label}: ${preset.detail}`}
                      aria-label={`${preset.label}: ${preset.detail}`}
                      onClick={() => {
                        handlePatchProject({ keyframePreset: preset.id });
                        setStatus(`${preset.label} keyframe preset applied.`);
                      }}
                    >
                      <Icon size={22} strokeWidth={2.3} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      case "ai":
        return (
          <div className="studio-library-panel">
            <div className="studio-ai-panel studio-ai-tools-panel">
              <div className="studio-ai-tool-grid">
                <button type="button" className="studio-ai-tool-card" onClick={() => handleAiWrite(aiActions[0].label)}>
                  <Wand2 size={18} />
                  <strong>Write</strong>
                  <span>Hook, caption, and voiceover.</span>
                </button>
                <button type="button" className="studio-ai-tool-card" onClick={handleApplyAiDraft}>
                  <Bot size={18} />
                  <strong>Apply draft</strong>
                  <span>Add AI text to the timeline.</span>
                </button>
                <button type="button" className="studio-ai-tool-card" onClick={() => handleGenerateSmartCaptions(transcriptDraft || aiDraft.caption)}>
                  <Waves size={18} />
                  <strong>Captions</strong>
                  <span>Generate timed caption rows.</span>
                </button>
                <button type="button" className="studio-ai-tool-card" onClick={() => handleApplySmartTool("transcript")}>
                  <Languages size={18} />
                  <strong>Transcript</strong>
                  <span>Build edit text from speech.</span>
                </button>
                <button type="button" className="studio-ai-tool-card" onClick={handleAutoEdit}>
                  <Sparkles size={18} />
                  <strong>Auto edit</strong>
                  <span>Choose pacing and finish.</span>
                </button>
                <button type="button" className="studio-ai-tool-card" onClick={() => handleApplySmartTool("scene")}>
                  <Scissors size={18} />
                  <strong>Scene assist</strong>
                  <span>Mark beats and cut points.</span>
                </button>
              </div>
              <label className="studio-standalone-field dark">
                <span>AI script</span>
                <textarea rows={6} value={transcriptDraft} onChange={(event) => setTranscriptDraft(event.target.value)} />
              </label>
              <div className="studio-standalone-actions studio-ai-compact-actions">
                <button type="button" className="studio-standalone-primary" onClick={handleApplyAiDraft}>
                  Apply AI draft
                </button>
                <button type="button" className="studio-standalone-secondary dark" onClick={() => setTranscriptDraft(`${aiDraft.voiceover}\n\nAlt ending card.`)}>
                  Build one-minute script
                </button>
              </div>
            </div>
          </div>
        );
      case "media":
      default:
        return (
          <div className="studio-library-panel">
            <button type="button" className="studio-media-upload" onClick={openVideoPicker}>
              <Upload size={18} />
              Upload videos
            </button>
            <div className="studio-standalone-actions studio-ai-compact-actions">
              <button type="button" className="studio-standalone-secondary dark" onClick={handleTrimSelectedClip}>
                Split/trim
              </button>
              <button type="button" className="studio-standalone-secondary dark" onClick={handleDuplicateSelectedTimelineRow}>
                Duplicate layer
              </button>
              <button type="button" className="studio-standalone-secondary dark" onClick={handleAutoBeatCut}>
                Auto beat cut
              </button>
            </div>
            {uploadedClipCount > 0 ? (
              <div className="studio-media-clip-list" aria-label="Uploaded videos">
                {videoClips.map((clip, index) => (
                  <article key={clip.id} className={`studio-media-clip-card ${clip.url === videoUrl ? "is-active" : ""}`}>
                    <button type="button" className="studio-media-clip-select" onClick={() => activateVideoClip(clip)}>
                      <span className="studio-media-clip-thumb">
                        {clip.frame ? <img src={clip.frame} alt="" /> : <Play size={18} />}
                      </span>
                      <span className="studio-media-clip-copy">
                        <strong>{clip.name}</strong>
                        <small>
                          Clip {index + 1} · {formatTime(clip.duration)}
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="studio-media-clip-remove"
                      aria-label={`Remove ${clip.name}`}
                      title="Remove video"
                      onClick={() => removeVideoClip(clip.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="studio-media-dropzone">
                <strong>Uploaded videos will appear here.</strong>
                <p>Stage multiple videos here. Enter Battle allows {formatTime(MAX_TALY_VIDEO_DURATION_SECONDS)} total.</p>
              </div>
            )}
            {uploadedClipCount > 1 ? (
              <div className="studio-media-batch-note">
                <strong>{uploadedClipCount} videos staged for publish</strong>
                <p>The selected clip opens in the editor. Enter Battle publishes the full staged batch.</p>
              </div>
            ) : null}
          </div>
        );
    }
  };

  return (
    <div className="studio-standalone-page">
      {!isMobileViewport ? (
      <section className="studio-standalone-desktop-shell">
        <div className="studio-standalone-site-header-band">
          <SharedTalyHeader
            shellClassName="taly-v2-shared-header-shell taly-live-shared-header-shell"
            menuOpen={projectMenuOpen}
            menuControls="header-explore-menu"
            onMenuClick={handleProjectMenuToggle}
            menuFlyout={projectMenuOpen ? (
              <div id="header-explore-menu" className="header-flyout header-flyout-menu" role="menu" aria-label="Page menu">
                <p className="flyout-label">Pages</p>
                <div className="flyout-menu-list">
                  {studioHeaderMenuItems.map((item) => {
                    const Icon = item.icon;

                    return (
                      <a key={item.label} className="flyout-menu-item" href={item.href} role="menuitem" onClick={() => setProjectMenuOpen(false)}>
                        <span className="home-menu-icon">
                          <Icon size={18} />
                        </span>
                        <span>{item.label}</span>
                      </a>
                    );
                  })}
                </div>
              </div>
            ) : null}
            searchOpen={studioSearchOpen}
            searchControls="studio-header-search-menu"
            onSearchClick={handleOpenStudioSearch}
            searchFlyout={studioSearchOpen ? (
              <div id="studio-header-search-menu" className="header-flyout studio-header-flyout studio-header-search-flyout" role="dialog" aria-label="Studio search">
                <form className="studio-header-search-form" onSubmit={handleStudioSearchSubmit}>
                  <Search size={16} />
                  <input
                    value={studioSearchQuery}
                    onChange={(event) => setStudioSearchQuery(event.target.value)}
                    placeholder="Search tools or assets"
                    autoFocus
                  />
                </form>
                <div className="studio-header-quick-grid">
                  {desktopTools.slice(0, 6).map((tool) => {
                    const ToolIcon = tool.icon;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => {
                          handlePatchProject({ desktopToolId: tool.id });
                          setStudioSearchOpen(false);
                          setStatus(`${tool.label} opened.`);
                        }}
                      >
                        <ToolIcon size={16} />
                        <span>{tool.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            onAiClick={handleOpenAiTools}
            profileOpen={profileMenuOpen}
            profileControls="studio-profile-menu"
            profileLabel={studioProfile.authenticated ? "Profile" : "Guest menu"}
            onProfileClick={handleProfileMenuToggle}
            profileAvatar={<StudioProfileAvatar profile={studioProfile} size="sm" />}
            profileFlyout={profileMenuOpen ? <StudioProfileMenu id="studio-profile-menu" profile={studioProfile} onClose={() => setProfileMenuOpen(false)} /> : null}
          />
        </div>

        <main className="studio-standalone-desktop-workspace">
          <nav className="studio-standalone-desktop-rail" aria-label="Studio tools">
            {desktopTools.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  className={`studio-standalone-desktop-rail-button ${project.desktopToolId === tool.id ? "is-active" : ""}`}
                  onClick={() => handlePatchProject({ desktopToolId: tool.id })}
                >
                  <Icon size={22} />
                  <span>{tool.label}</span>
                </button>
              );
            })}
          </nav>

          <aside className="studio-standalone-desktop-sidebar">
            <div className="studio-standalone-sidebar-card">
              <div className="studio-standalone-sidebar-head">
                <p>{activeDesktopTool.label}</p>
              </div>
              {renderDesktopPanel()}
            </div>
          </aside>

          <section className="studio-standalone-stage-shell">
            <div className="studio-standalone-stage-toolbar">
              <div className="studio-standalone-stage-toolbar-group">
                <button
                  type="button"
                  className="studio-standalone-icon-button"
                  onClick={handleUndo}
                  disabled={undoStackRef.current.length === 0}
                  aria-label="Undo"
                  title="Undo"
                >
                  <Undo2 size={16} />
                </button>
                <button
                  type="button"
                  className="studio-standalone-icon-button"
                  onClick={handleRedo}
                  disabled={redoStackRef.current.length === 0}
                  aria-label="Redo"
                  title="Redo"
                >
                  <Redo2 size={16} />
                </button>
                <button type="button" className="studio-standalone-enter-battle-button" onClick={handleEnterBattle}>
                  <Check size={16} />
                  Enter Battle
                </button>
              </div>
            </div>

            <div className="studio-standalone-stage-info-bar" aria-label="Studio status">
              <div className="studio-standalone-project-status">
                <span className={`studio-readiness-dot ${readinessSummary.ready ? "is-ready" : "is-warning"}`} aria-hidden="true" />
                <div>
                  <p>{readinessSummary.ready ? "Battle ready" : "Draft needs attention"}</p>
                  <input
                    className="studio-standalone-title-input"
                    value={project.title || ""}
                    onChange={(event) => {
                      handlePatchProject({ title: event.target.value.slice(0, 90) });
                    }}
                    onBlur={(event) => {
                      if (!event.target.value.trim()) {
                        handlePatchProject({ title: "Untitled project" });
                      }
                    }}
                    aria-label="Battle title"
                    placeholder="Untitled project"
                  />
                </div>
              </div>
              <div className="studio-standalone-status-pills" aria-label="Project details">
                <span>{videoUrl ? `${formatTime(trimDuration || effectiveDuration)} cut` : "No video"}</span>
                <span>{readinessSummary.layerCount} layers</span>
                <span>{readinessSummary.audioCount} audio</span>
                <span>{readinessSummary.approvedCount}/{readinessSummary.totalCount} checks</span>
              </div>
              <div className="studio-standalone-status-message" title={status}>
                {status}
              </div>
            </div>

            <div className="studio-standalone-stage-area">
              <div
                ref={stageCanvasRef}
                className={`studio-standalone-stage-canvas ${effectIsActive ? `effect-stage is-${selectedEffectType}` : ""} ${
                  stageDragActive || assetDragState?.isOverStage ? "is-drag-active" : ""
                }`}
                style={{ ...getEffectPreviewAccent(selectedEffectId, 0), ...effectIntensityStyle }}
                onDragEnter={handleStageDragEnter}
                onDragOver={handleStageDragOver}
                onDragLeave={handleStageDragLeave}
                onDrop={handleStageDrop}
              >
                {previewMedia(videoRef, compareOn)}
                {videoUrl && effectIsActive ? (
                  <div className="studio-stage-effect" aria-hidden="true">
                    <span className="studio-stage-effect-layer is-one" />
                    <span className="studio-stage-effect-layer is-two" />
                    <span className="studio-stage-effect-layer is-three" />
                  </div>
                ) : null}
                {videoUrl && guidesOn ? (
                  <div className="studio-standalone-guides" aria-hidden="true">
                    <span className="is-axis-y" />
                    <span className="is-axis-x" />
                    <span className="is-safe-zone is-top-actions" />
                    <span className="is-safe-zone is-bottom-controls" />
                  </div>
                ) : null}
                {renderCropOverlay()}
                {renderActiveStageOverlays()}
                {videoUrl ? (
                  <button
                    type="button"
                    className="studio-standalone-append-upload-button"
                    aria-label="Upload another video"
                    title="Upload another video"
                    onClick={openVideoPicker}
                  >
                    <Upload size={18} />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="studio-standalone-stage-bottom">
              {compareOn ? (
                <div className="studio-standalone-compare-slider">
                  <input type="range" min="0" max="100" value={comparePosition} onChange={(event) => setComparePosition(Number(event.target.value))} />
                </div>
              ) : null}
              {cropEditorOpen ? (
                <div className="studio-standalone-crop-actions" aria-label="Crop editor actions">
                  <div className="studio-standalone-crop-actions-copy">
                    <strong>9:16 crop</strong>
                    <span>Drag the video and adjust zoom.</span>
                  </div>
                  <button type="button" className="studio-standalone-secondary" onClick={resetDraftCrop}>
                    Reset
                  </button>
                  <button type="button" className="studio-standalone-secondary" onClick={cancelCropEdits}>
                    Cancel
                  </button>
                  <button type="button" className="studio-standalone-primary" onClick={() => applyCropEdits("video")}>
                    Apply crop
                  </button>
                </div>
              ) : null}
              <div className="studio-readiness-strip" aria-label="Battle readiness checks">
                {battleReadiness.checks.map((check) => (
                  <span key={check.id} className={check.approved ? "is-approved" : "is-blocked"} title={check.approved ? check.label : check.fix}>
                    {check.approved ? <Check size={13} /> : <CircleHelp size={13} />}
                    {check.label}
                  </span>
                ))}
              </div>
              {renderTimelineEditor()}
            </div>
          </section>
        </main>
        <StudioFooter />
      </section>
      ) : null}

      {isMobileViewport ? (
      <section className="studio-standalone-mobile-shell">
        <StudioMobileHeader
          searchOpen={studioSearchOpen}
          menuOpen={projectMenuOpen}
          profileOpen={profileMenuOpen}
          profile={studioProfile}
          searchQuery={studioSearchQuery}
          onSearch={handleOpenStudioSearch}
          onSearchQueryChange={setStudioSearchQuery}
          onSearchSubmit={handleStudioSearchSubmit}
          onQuickTool={(tool) => {
            handlePatchProject({ desktopToolId: tool.id, mobileToolId: tool.id });
            setMobileDrawerMode(tool.id);
            setStudioSearchOpen(false);
            setStatus(`${tool.label} opened.`);
          }}
          onMenu={handleProjectMenuToggle}
          onAi={handleOpenAiTools}
          onMedia={openVideoPicker}
          onProfile={handleProfileMenuToggle}
          onCloseMenu={() => setProjectMenuOpen(false)}
          onCloseProfile={() => setProfileMenuOpen(false)}
        />
        <button type="button" className="studio-standalone-mobile-enter-battle studio-standalone-mobile-enter-battle-floating" onClick={handleEnterBattle}>
          <Check size={18} />
          <span>Enter Battle</span>
        </button>

        <main className="studio-standalone-mobile-stage">
          <div
            className={`studio-standalone-mobile-canvas ${effectIsActive ? `effect-stage is-${selectedEffectType}` : ""} ${
              stageDragActive || assetDragState?.isOverStage ? "is-drag-active" : ""
            }`}
            style={{ ...getEffectPreviewAccent(selectedEffectId, 0), ...effectIntensityStyle }}
            onDragEnter={handleStageDragEnter}
            onDragOver={handleStageDragOver}
            onDragLeave={handleStageDragLeave}
            onDrop={handleStageDrop}
          >
            {previewMedia(mobileVideoRef, compareOn, mobileCompareVideoRef)}
            {videoUrl && effectIsActive ? (
              <div className="studio-stage-effect" aria-hidden="true">
                <span className="studio-stage-effect-layer is-one" />
                <span className="studio-stage-effect-layer is-two" />
                <span className="studio-stage-effect-layer is-three" />
              </div>
            ) : null}
            {renderCropOverlay()}
            {renderActiveStageOverlays()}
            {videoUrl ? (
              <button
                type="button"
                className="studio-standalone-append-upload-button"
                aria-label="Upload another video"
                title="Upload another video"
                onClick={openVideoPicker}
              >
                <Upload size={18} />
              </button>
            ) : null}
          </div>
          <div className="studio-standalone-mobile-status">
          <div className="studio-standalone-mobile-command-row" aria-label="Mobile timeline controls">
            <button type="button" aria-label={isPlaying ? "Pause" : "Play"} title={isPlaying ? "Pause" : "Play"} onClick={handleTogglePlayback}>
              {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              <span>{isPlaying ? "Pause" : "Play"}</span>
            </button>
            <button
              type="button"
              className={videoAudioOn ? "is-active" : ""}
              aria-label="Toggle video audio"
              title="Toggle video audio"
              onClick={handleToggleClipMute}
            >
              {videoAudioOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
              <span>Audio</span>
            </button>
            <button type="button" aria-label="Undo" title="Undo" onClick={handleUndo} disabled={undoStackRef.current.length === 0}>
              <Undo2 size={15} />
              <span>Undo</span>
            </button>
            <button type="button" aria-label="Redo" title="Redo" onClick={handleRedo} disabled={redoStackRef.current.length === 0}>
              <Redo2 size={15} />
              <span>Redo</span>
            </button>
            <button type="button" aria-label="Export" title="Export" onClick={handleExport}>
              <Download size={15} />
              <span>Export</span>
            </button>
            <button type="button" aria-label="Reset" title="Reset" onClick={handleReset}>
              <RefreshCcw size={15} />
              <span>Reset</span>
            </button>
            <button type="button" aria-label="Trim selected clip" title="Trim selected clip" onClick={handleTrimSelectedClip}>
              <Scissors size={15} />
              <span>Trim</span>
            </button>
            <button
              type="button"
              className={cropEditorOpen ? "is-active" : ""}
              aria-label="Crop video"
              title="Crop video"
              onClick={handleCropVideo}
            >
              <Crop size={15} />
              <span>Crop</span>
            </button>
            <button
              type="button"
              className={compareOn ? "is-active" : ""}
              aria-label="Compare"
              title="Compare"
              onClick={handleToggleCompare}
            >
              <Columns2 size={15} />
              <span>Compare</span>
            </button>
            <button
              type="button"
              className={guidesOn ? "is-active" : ""}
              aria-label="Guides"
              title="Guides"
              onClick={() => setGuidesOn((current) => !current)}
            >
              <Grid2X2 size={15} />
              <span>Guides</span>
            </button>
            <button type="button" aria-label="Auto Edit" title="Auto Edit" onClick={handleAutoEdit}>
              <Wand2 size={15} />
              <span>Auto</span>
            </button>
            <button type="button" aria-label="Delete selected item" title="Delete selected item" onClick={handleDeleteSelectedTimelineRow}>
              <Trash2 size={15} />
              <span>Delete</span>
            </button>
          </div>
          {renderTimelineEditor({ mobile: true })}
          {cropEditorOpen ? (
            <div className="studio-standalone-mobile-crop-actions" aria-label="Crop editor actions">
              <div className="studio-standalone-mobile-crop-zoom">
                <button type="button" aria-label="Zoom out" onClick={() => handleZoomChange(draftCrop.scale - 0.1)}>
                  <Minus size={14} />
                </button>
                <input
                  type="range"
                  min="1"
                  max="2.5"
                  step="0.01"
                  value={draftCrop.scale}
                  aria-label="Crop zoom"
                  onChange={(event) => handleZoomChange(event.target.value)}
                />
                <button type="button" aria-label="Zoom in" onClick={() => handleZoomChange(draftCrop.scale + 0.1)}>
                  <Plus size={14} />
                </button>
              </div>
              <button type="button" onClick={resetDraftCrop}>Reset</button>
              <button type="button" onClick={cancelCropEdits}>Cancel</button>
              <button type="button" className="is-primary" onClick={() => applyCropEdits("video")}>Apply crop</button>
            </div>
          ) : null}
          </div>
          <div className="studio-standalone-mobile-sheet">
            <div className="studio-standalone-mobile-sheet-head">
              <div>
                <p>{activeMobileTool.label}</p>
                <strong>{status}</strong>
              </div>
            </div>
            {renderDesktopPanel()}
          </div>
        </main>

        <nav className="studio-standalone-mobile-bottom-nav" aria-label="Mobile editor tools">
          {mobileTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                className={`studio-standalone-mobile-nav-button ${
                  tool.id === "smart" || tool.id === "ai" ? "is-priority" : ""
                } ${project.mobileToolId === tool.id ? "is-active" : ""}`}
                onClick={() => handleSelectMobileTool(tool.id)}
              >
                <Icon size={18} />
                <span>{tool.id === "smart" ? "Smart" : tool.label}</span>
              </button>
            );
          })}
        </nav>

        <StudioMobilePrimaryNav />
      </section>
      ) : null}

      {assetDragState?.hasMoved ? (
        <div
          className={`studio-asset-drag-preview is-${assetDragState.type} ${assetDragState.isOverStage ? "is-over-stage" : ""}`}
          style={{
            left: assetDragState.currentClientX,
            top: assetDragState.currentClientY,
          }}
          aria-hidden="true"
        >
          {assetDragState.type === "sticker" && getStickerVisual(assetDragState.label).imageSrc ? (
            <img src={getStickerVisual(assetDragState.label).imageSrc} alt="" />
          ) : (
            <span>{assetDragState.type === "sticker" ? getStickerVisual(assetDragState.label).glyph : assetDragState.label}</span>
          )}
        </div>
      ) : null}

      <input ref={fileInputRef} className="studio-standalone-file-input" type="file" accept={VIDEO_INPUT_ACCEPT} multiple onChange={handleUpload} />
      <input ref={audioInputRef} className="studio-standalone-file-input" type="file" accept="audio/*" onChange={handleAudioUpload} />
      <input ref={captionInputRef} className="studio-standalone-file-input" type="file" accept=".srt,.ass,.lrc,.vtt" onChange={handleCaptionUpload} />

      {exportOpen ? (
        <div className="studio-standalone-export-overlay" role="dialog" aria-modal="true" aria-label="Export project">
          <div className="studio-standalone-export-card">
            <div className="studio-standalone-panel-head">
              <div>
                <p>Export</p>
                <strong>{project.title}</strong>
              </div>
              <button type="button" className="studio-standalone-icon-button" aria-label="Close export" title="Close export" onClick={() => setExportOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="studio-standalone-chip-row">
              {["1080p", "4K", "Platform"].map((quality) => (
                <button
                  key={quality}
                  type="button"
                  className={`studio-standalone-chip ${exportQuality === quality ? "is-active" : ""}`}
                  onClick={() => setExportQuality(quality)}
                >
                  {quality}
                </button>
              ))}
            </div>
            <div className="studio-standalone-chip-row">
              {exportModes.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  className={`studio-standalone-chip ${project.exportMode === mode.id ? "is-active" : ""}`}
                  onClick={() => handlePatchProject({ exportMode: mode.id })}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <p className="studio-standalone-export-copy">{activeExportMode.detail}</p>
            <div className="studio-export-readiness" aria-label="Export details">
              <strong>Rendered export includes your visible edit.</strong>
              <p>Trim, crop, zoom, smart cutout, stabilization, keyframes, filters, text, captions, stickers, transition flashes, effect color, and timeline audio are rendered first, then converted to an MP4 file.</p>
              <div>
                {battleReadiness.checks.map((check) => (
                  <span key={check.id} className={check.approved ? "is-approved" : "is-blocked"}>
                    {check.approved ? <Check size={13} /> : <CircleHelp size={13} />}
                    {check.label}
                  </span>
                ))}
              </div>
            </div>
            {exportRendering ? (
              <div className="studio-standalone-export-progress" role="status" aria-live="polite">
                <span style={{ width: `${exportProgress}%` }} />
                <strong>{exportProgress}%</strong>
              </div>
            ) : null}
            <div className="studio-standalone-export-actions">
              <button type="button" className="studio-standalone-secondary" onClick={handleQuickSourceDownload} disabled={exportRendering}>
                <Download size={16} />
                <span>Quick source</span>
              </button>
              <button type="button" className="studio-standalone-primary" onClick={handleConfirmExport} disabled={exportRendering}>
                <Download size={16} />
                <span>{exportRendering ? "Rendering..." : "Render MP4 video"}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {battleSubmission ? (
        <div className={`studio-battle-submit-toast is-${battleSubmission.status}`} role="status" aria-live="polite">
          <strong>{battleSubmission.status === "approved" ? "Ready to enter battle" : "Needs one fix"}</strong>
          <span>{battleSubmission.message}</span>
        </div>
      ) : null}

      {shortcutsOpen ? (
        <div className="studio-standalone-export-overlay" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
          <div className="studio-shortcuts-card">
            <div className="studio-standalone-panel-head">
              <div>
                <p>Shortcuts</p>
                <strong>Desktop studio controls</strong>
              </div>
              <button type="button" className="studio-standalone-icon-button" onClick={() => setShortcutsOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="studio-shortcuts-grid">
              {shortcuts.map((section) => (
                <section key={section.group}>
                  <h4>{section.group}</h4>
                  {section.rows.map(([label, key]) => (
                    <div key={label} className="studio-shortcut-row">
                      <span>{label}</span>
                      <strong>{key}</strong>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
