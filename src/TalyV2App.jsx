import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Bookmark,
  Bot,
  BarChart3,
  Bug,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Crown,
  FileText,
  Gem,
  Gift,
  Hash,
  Heart,
  Home,
  LogIn,
  LogOut,
  Monitor,
  Menu,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Trophy,
  User,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import {
  attachTalyVideoSource,
  canVideoPlayHlsNatively,
  getBattleVideoPosterUrl,
  getPreferredBattleVideoPlaybackSource,
  isHlsPlaybackUrl,
} from "./videoPlayback";
import { buildTalySiteUrl } from "./siteConfig";
import { loadPublicProfiles } from "../lib/publicProfilesClient";
import { PUBLIC_BATTLE_FALLBACK_ROWS } from "./publicBattleFallbackRows";
import SharedTalyHeader from "./SharedTalyHeader";
import PublicTalyHeader, {
  PUBLIC_AUTHENTICATED_ACCOUNT_MENU,
  PUBLIC_GUEST_ACCOUNT_MENU,
  PUBLIC_HEADER_ITEMS_LOGGED_IN,
  PUBLIC_HEADER_ITEMS_LOGGED_OUT,
  PUBLIC_PRIMARY_MENU_GROUPS,
} from "./PublicTalyHeader";
import { ReportBugButton } from "./BugReportCenter";
import { openBugReportFlow } from "./internalDiagnostics";
import "./taly-v2.css";

const PUBLIC_FEED_LIMIT = 36;
const LOCAL_VOTES_KEY = "taly-v2-local-votes";
const SAVED_BATTLES_KEY = "taly-v2-saved-battles";
const VIDEO_SOUND_KEY = "taly-video-sound-on-v10";
const SIDE_SWIPE_MIN_DISTANCE = 38;
const SIDE_SWIPE_FAST_DISTANCE = 20;
const SIDE_SWIPE_FAST_VELOCITY = 0.32;
const BLOCKED_PUBLIC_BATTLE_TEXT_TOKENS = [
  ["public", "_launch", "_fallback"].join(""),
  ["public", "-launch", "-fallback"].join(""),
].map((value) => value.toLowerCase());
const BLOCKED_PUBLIC_BATTLE_USER_IDS = new Set([]);
const LEGAL_ROUTES = new Map([
  ["/terms", "Terms"],
  ["/privacy", "Privacy"],
  ["/dmca", "DMCA"],
  ["/copyright", "Copyright"],
  ["/community-guidelines", "Guidelines"],
  ["/guidelines", "Guidelines"],
]);
const TALY_TERMS_LAST_UPDATED = "May 2026";
const TALY_TERMS_INTRO =
  "Welcome to TALY. These Terms of Service govern your access to and use of the TALY platform, including video uploads, battles, voting systems, creator monetization features, subscriptions, virtual items, advertising tools, and related services. By accessing or using TALY, you agree to these Terms.";
const TALY_TERMS_SECTIONS = [
  {
    id: "eligibility",
    number: "01",
    title: "Eligibility",
    bullets: [
      "Users must be at least 13 years old.",
      "Additional age restrictions may apply by region.",
      "Users under majority age must have parental or guardian permission.",
      "TALY may suspend or terminate accounts that violate eligibility requirements.",
    ],
  },
  {
    id: "accounts-security",
    number: "02",
    title: "Accounts and Security",
    bullets: [
      "Users are responsible for maintaining account security.",
      "Users may not impersonate others or create deceptive accounts.",
      "TALY may reclaim usernames that violate trademarks or platform policies.",
      "Users are responsible for activity occurring under their accounts.",
    ],
  },
  {
    id: "user-content",
    number: "03",
    title: "User Content",
    bullets: [
      "Users retain ownership of content they upload.",
      "By uploading content, users grant TALY a worldwide, non-exclusive license to host, display, reproduce, distribute, and promote content in connection with platform operations and marketing.",
      "Users are responsible for ensuring they own or have rights to uploaded content.",
      "TALY may remove content that violates laws, rights, or platform policies.",
    ],
  },
  {
    id: "battles-voting-rankings",
    number: "04",
    title: "Battles, Voting, and Rankings",
    bullets: [
      "TALY allows users to participate in public competitions, voting systems, rankings, and creator battles.",
      "Vote totals, rankings, and visibility may be affected by moderation systems, fraud prevention systems, engagement systems, and platform algorithms.",
      "TALY may invalidate fraudulent engagement, artificial manipulation, bots, purchased engagement, or abusive activity.",
    ],
  },
  {
    id: "coins-virtual-items",
    number: "05",
    title: "Coins, Virtual Items, and Digital Purchases",
    bullets: [
      "TALY Coins and virtual items have no cash value and are licensed, not sold.",
      "Purchases may be non-refundable except where required by law.",
      "TALY may modify pricing, availability, or functionality of virtual items at any time.",
      "Unauthorized resale or transfer of virtual items is prohibited.",
    ],
  },
  {
    id: "creator-monetization-payouts",
    number: "06",
    title: "Creator Monetization and Payouts",
    bullets: [
      "Monetization features may require identity verification, tax documentation, legal acceptance flows, or Stripe Connect onboarding.",
      "Creator payouts may be delayed, withheld, adjusted, or reversed for fraud investigations, disputes, chargebacks, policy violations, or legal compliance.",
      "TALY may establish payout minimums, processing fees, and regional restrictions.",
      "Creators are responsible for taxes and reporting obligations.",
    ],
  },
  {
    id: "subscriptions-billing",
    number: "07",
    title: "Subscriptions and Billing",
    bullets: [
      "TALY Pro and Elite subscriptions automatically renew unless canceled.",
      "Billing may occur through Stripe, Apple, or other authorized payment providers.",
      "Users authorize recurring billing for active subscriptions.",
      "Failed payments may result in feature limitations or account downgrade.",
    ],
  },
  {
    id: "advertising",
    number: "08",
    title: "Advertising",
    bullets: [
      "Advertisers are responsible for ensuring advertising content complies with laws and platform policies.",
      "TALY may reject, remove, limit, or suspend advertising campaigns at its discretion.",
      "TALY does not guarantee impressions, engagement, conversions, or performance results.",
    ],
  },
  {
    id: "prohibited-conduct",
    number: "09",
    title: "Prohibited Conduct",
    preface: "Users may not:",
    bullets: [
      "Upload illegal, infringing, hateful, violent, sexually exploitative, fraudulent, or harmful content",
      "Manipulate engagement systems or voting systems",
      "Use bots, scraping systems, automation abuse, or unauthorized access methods",
      "Harass, threaten, impersonate, or exploit others",
      "Interfere with platform security or operations",
    ],
  },
  {
    id: "moderation-enforcement",
    number: "10",
    title: "Moderation and Enforcement",
    bullets: [
      "TALY uses automated systems and human review for moderation, fraud prevention, safety, and policy enforcement.",
      "TALY may remove content, restrict visibility, suspend monetization, limit features, or terminate accounts without prior notice for violations.",
      "Enforcement decisions may consider platform integrity, safety, authenticity, and legal obligations.",
    ],
  },
  {
    id: "copyright-dmca",
    number: "11",
    title: "Copyright and DMCA",
    bullets: [
      "TALY respects intellectual property rights.",
      "Copyright complaints may be submitted pursuant to applicable law and TALY copyright procedures.",
      "Repeat infringers may have accounts terminated.",
      "DMCA notices should be directed to: dmca@talyvote.com",
    ],
  },
  {
    id: "privacy",
    number: "12",
    title: "Privacy",
    paragraphs: ["TALY’s data practices are governed by the Privacy Policy."],
    links: [
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Privacy Center", href: "/privacy-center" },
    ],
  },
  {
    id: "third-party-services",
    number: "13",
    title: "Third-Party Services",
    bullets: [
      "TALY may integrate with third-party providers including payment processors, analytics systems, cloud providers, authentication providers, and advertising services.",
      "TALY is not responsible for third-party systems or outages.",
    ],
  },
  {
    id: "disclaimers",
    number: "14",
    title: "Disclaimers",
    bullets: [
      "TALY is provided “as is” and “as available.”",
      "TALY does not guarantee uninterrupted availability, accuracy, or error-free operation.",
      "Use of the platform is at the user’s own risk.",
    ],
  },
  {
    id: "limitation-liability",
    number: "15",
    title: "Limitation of Liability",
    bullets: [
      "TALY and its affiliates shall not be liable for indirect, incidental, consequential, special, exemplary, or punitive damages.",
      "Maximum liability shall not exceed amounts paid to TALY within the previous 12 months where permitted by law.",
    ],
  },
  {
    id: "arbitration-governing-law",
    number: "16",
    title: "Arbitration and Governing Law",
    bullets: [
      "Binding arbitration applies to disputes except where prohibited by law.",
      "Users waive the right to participate in class actions to the fullest extent permitted by applicable law.",
      "These Terms are governed by the laws of the State of Texas unless otherwise required by applicable law.",
      "Users may opt out of arbitration within a legally reasonable period where required.",
    ],
  },
  {
    id: "changes-to-terms",
    number: "17",
    title: "Changes to Terms",
    bullets: [
      "TALY may update these Terms periodically.",
      "Continued use after updates constitutes acceptance of revised Terms.",
    ],
  },
  {
    id: "contact",
    number: "18",
    title: "Contact",
    paragraphs: ["Contact information section:"],
    contactItems: [
      { label: "support@talyvote.com", href: "mailto:support@talyvote.com" },
      { label: "dmca@talyvote.com", href: "mailto:dmca@talyvote.com" },
      { label: "https://www.talyvote.com/privacy", href: "https://www.talyvote.com/privacy" },
      { label: "https://www.talyvote.com/community-guidelines", href: "https://www.talyvote.com/community-guidelines" },
    ],
  },
];
const TALY_GUIDELINES_LAST_UPDATED = "May 2026";
const TALY_GUIDELINES_INTRO =
  "TALY is built for creative competition, public voting, and creator expression. These Community Guidelines explain what is and is not allowed on TALY so battles stay fair, safe, authentic, and respectful.";
const TALY_GUIDELINES_SECTIONS = [
  {
    id: "safety-standard",
    number: "01",
    title: "Our Safety Standard",
    paragraphs: [
      "TALY does not allow content or behavior that creates serious risk of harm, exploits others, manipulates competition, or makes the platform unsafe. These Guidelines apply to videos, captions, usernames, profiles, comments, votes, gifts, ads, creator tools, messages, reports, and any other TALY feature.",
    ],
  },
  {
    id: "fair-competition",
    number: "02",
    title: "Fair Competition",
    paragraphs: ["TALY battles must be authentic. Users may not:"],
    bullets: [
      "Use bots, fake accounts, scripts, or automation to manipulate votes",
      "Buy or sell votes, engagement, comments, gifts, rankings, or battle results",
      "Coordinate fake engagement or harassment campaigns",
      "Interfere with another creator’s ability to compete fairly",
      "Misrepresent identity, affiliation, sponsorship, or ownership of content",
    ],
    followup:
      "TALY may remove votes, adjust rankings, limit visibility, suspend monetization, or disqualify battles when manipulation is detected.",
  },
  {
    id: "violence-dangerous-acts",
    number: "03",
    title: "Violence and Dangerous Acts",
    paragraphs: ["Do not post content that:"],
    bullets: [
      "Promotes, glorifies, or instructs real-world violence",
      "Shows graphic injury, gore, torture, or death for shock value",
      "Encourages dangerous challenges, reckless stunts, or self-endangering behavior",
      "Threatens physical harm against a person, group, school, business, or public place",
      "Promotes weapons misuse or instructions for causing harm",
    ],
    followup:
      "Fictional, cinematic, educational, or newsworthy content may be allowed when clearly contextualized and not graphic, instructional, or encouraging harm.",
  },
  {
    id: "harassment-bullying-threats",
    number: "04",
    title: "Harassment, Bullying, and Threats",
    paragraphs: ["TALY does not allow:"],
    bullets: [
      "Targeted insults, humiliation, or degrading attacks",
      "Sexual harassment",
      "Doxxing or sharing private information",
      "Threats, intimidation, stalking, or coordinated abuse",
      "Content encouraging others to harass or mass-report a user",
      "Attacks based on appearance, disability, illness, grief, trauma, or personal hardship",
    ],
  },
  {
    id: "hate-extremism",
    number: "05",
    title: "Hate and Extremism",
    paragraphs: [
      "Do not post content that promotes hatred, dehumanization, violence, exclusion, or harassment based on protected characteristics, including race, ethnicity, nationality, religion, caste, sex, gender identity, sexual orientation, disability, veteran status, immigration status, or serious disease.",
      "TALY also prohibits praise, support, recruitment, fundraising, propaganda, symbols, or instructions connected to terrorist, violent extremist, or organized hate groups.",
    ],
  },
  {
    id: "sexual-content-exploitation",
    number: "06",
    title: "Sexual Content and Exploitation",
    paragraphs: ["TALY prohibits:"],
    bullets: [
      "Sexual exploitation or abuse",
      "Non-consensual intimate imagery",
      "Sexual content involving minors or anyone who appears to be a minor",
      "Sexual solicitation",
      "Explicit nudity or pornography",
      "Deepfake sexual content or nudify-style content",
      "Threats to expose private sexual content",
    ],
    followup:
      "Minor safety violations may result in immediate removal, account termination, and reporting to appropriate authorities where required.",
  },
  {
    id: "child-safety",
    number: "07",
    title: "Child Safety",
    paragraphs: [
      "TALY has zero tolerance for child sexual abuse material, grooming, exploitation, sextortion, predatory behavior, or sexualized content involving minors. Users may not contact, pressure, manipulate, or exploit minors through TALY.",
    ],
  },
  {
    id: "self-harm-suicide-eating-disorders",
    number: "08",
    title: "Self-Harm, Suicide, and Eating Disorders",
    paragraphs: ["Do not post content that promotes, instructs, encourages, or romanticizes:"],
    bullets: [
      "Suicide",
      "Self-harm",
      "Disordered eating",
      "Dangerous weight-loss practices",
      "Harmful body comparison",
      "Abuse of medication, substances, or supplements",
    ],
    followup:
      "Supportive recovery, awareness, and educational content may be allowed when it does not include instructions, encouragement, or graphic detail.",
  },
  {
    id: "illegal-activity-regulated-goods",
    number: "09",
    title: "Illegal Activity and Regulated Goods",
    paragraphs: ["TALY does not allow content that promotes, sells, instructs, or facilitates:"],
    bullets: [
      "Illegal drugs or controlled substances",
      "Weapons misuse",
      "Fraud, scams, theft, or cybercrime",
      "Human trafficking or exploitation",
      "Counterfeit goods",
      "Illegal gambling",
      "Evading law enforcement",
      "Other unlawful activity",
    ],
  },
  {
    id: "intellectual-property",
    number: "10",
    title: "Intellectual Property",
    paragraphs: [
      "Only upload content you own or have permission to use. TALY may remove content that infringes copyrights, trademarks, publicity rights, or other intellectual property rights.",
      "Copyright concerns may be submitted through TALY’s DMCA process.",
    ],
    links: [{ label: "Copyright / DMCA", href: "/dmca" }],
  },
  {
    id: "privacy-personal-information",
    number: "11",
    title: "Privacy and Personal Information",
    paragraphs: ["Do not post another person’s private information without permission, including:"],
    bullets: [
      "Home addresses",
      "Phone numbers",
      "Private emails",
      "Government IDs",
      "Financial information",
      "Medical records",
      "Private messages",
      "Login credentials",
      "Precise real-time location",
    ],
  },
  {
    id: "spam-scams-fraud",
    number: "12",
    title: "Spam, Scams, and Fraud",
    paragraphs: ["TALY does not allow:"],
    bullets: [
      "Fake giveaways",
      "Phishing",
      "Impersonation scams",
      "Fake investment or money-making schemes",
      "Misleading links",
      "Malware",
      "Repetitive spam posting",
      "Artificial traffic or engagement farming",
    ],
  },
  {
    id: "misinformation-deceptive-media",
    number: "13",
    title: "Misinformation and Deceptive Media",
    paragraphs: [
      "Do not post manipulated, deceptive, or false content that may cause real-world harm, interfere with safety, impersonate others, or mislead users about public emergencies, elections, financial opportunities, medical issues, or legal rights.",
      "AI-generated or edited media must not deceive users about real people, real events, endorsements, or evidence.",
    ],
  },
  {
    id: "advertising-sponsored-content",
    number: "14",
    title: "Advertising and Sponsored Content",
    paragraphs: [
      "Ads and sponsored posts must be truthful, lawful, and clearly disclosed where required. Advertisers and creators may not promote unsafe products, scams, illegal goods, misleading claims, or prohibited content.",
      "TALY may reject, limit, pause, or remove ads that violate these Guidelines.",
    ],
  },
  {
    id: "creator-monetization",
    number: "15",
    title: "Creator Monetization",
    paragraphs: [
      "Creators using monetization tools must follow these Guidelines, the Terms of Service, and payout requirements. TALY may pause or remove monetization for fraud, policy violations, chargebacks, suspicious activity, or legal compliance.",
    ],
  },
  {
    id: "reporting-appeals",
    number: "16",
    title: "Reporting and Appeals",
    paragraphs: [
      "Users can report content, accounts, comments, battles, ads, or messages that may violate these Guidelines. TALY may use automated tools and human review to evaluate reports.",
      "Where available, users may appeal certain enforcement decisions.",
    ],
  },
  {
    id: "enforcement",
    number: "17",
    title: "Enforcement",
    paragraphs: ["TALY may take action including:"],
    bullets: [
      "Content removal",
      "Reduced visibility",
      "Warning notices",
      "Battle disqualification",
      "Vote removal",
      "Comment restrictions",
      "Feature limits",
      "Monetization suspension",
      "Account suspension",
      "Permanent account termination",
      "Legal or safety reporting where required",
    ],
    followup: "Severe violations may result in immediate termination without prior warning.",
  },
  {
    id: "platform-integrity",
    number: "18",
    title: "Platform Integrity",
    paragraphs: [
      "TALY may use automated systems, AI review, fraud detection, human moderation, and trust-and-safety tools to protect users, creators, advertisers, voting integrity, and platform reliability.",
    ],
  },
  {
    id: "related-policies",
    number: "19",
    title: "Related Policies",
    links: [
      { label: "Terms of Service → /terms", href: "/terms" },
      { label: "Privacy Policy → /privacy", href: "/privacy" },
      { label: "Privacy Center → /privacy-center", href: "/privacy-center" },
      { label: "Copyright / DMCA → /dmca", href: "/dmca" },
      { label: "Safety → /safety", href: "/safety" },
      { label: "Help → /help", href: "/help" },
    ],
  },
  {
    id: "contact",
    number: "20",
    title: "Contact",
    paragraphs: ["For safety, support, copyright, or policy questions, contact:"],
    contactItems: [
      { label: "support@talyvote.com", href: "mailto:support@talyvote.com" },
      { label: "dmca@talyvote.com", href: "mailto:dmca@talyvote.com" },
      { label: "privacy@talyvote.com", href: "mailto:privacy@talyvote.com" },
    ],
  },
];

const TALY_COPYRIGHT_LAST_UPDATED = "May 2026";
const TALY_COPYRIGHT_INTRO =
  "TALY respects intellectual property rights. This Copyright / DMCA Policy explains how copyright owners may report alleged infringement, how users may respond to takedown notices, and how TALY handles repeat infringement.";
const TALY_COPYRIGHT_SECTIONS = [
  {
    id: "copyright-ownership",
    number: "01",
    title: "Copyright Ownership",
    paragraphs: [
      "Users must only upload videos, images, audio, captions, names, logos, and other content that they own or have permission to use. Uploading content to TALY does not transfer ownership, but users are responsible for making sure they have all necessary rights.",
    ],
  },
  {
    id: "reporting-copyright-infringement",
    number: "02",
    title: "Reporting Copyright Infringement",
    paragraphs: [
      "If you believe content on TALY infringes your copyright, send a written DMCA notice to:",
      "DMCA Agent: TALY Copyright Team",
      "Email: dmca@talyvote.com",
      "Your notice should include:",
    ],
    bullets: [
      "Your physical or electronic signature",
      "Identification of the copyrighted work claimed to be infringed",
      "Identification of the material claimed to be infringing, including enough information for TALY to locate it",
      "Your contact information, including name, email address, mailing address, and phone number",
      "A statement that you have a good-faith belief the disputed use is not authorized by the copyright owner, its agent, or the law",
      "A statement that the information in the notice is accurate",
      "A statement, under penalty of perjury, that you are the copyright owner or authorized to act for the owner",
    ],
  },
  {
    id: "what-happens-after-notice",
    number: "03",
    title: "What Happens After a Notice",
    paragraphs: [
      "After receiving a valid notice, TALY may remove or disable access to the reported content, notify the user who posted it, restrict visibility, or take additional action under the Terms of Service and Community Guidelines.",
    ],
  },
  {
    id: "counter-notice",
    number: "04",
    title: "Counter-Notice",
    paragraphs: [
      "If your content was removed because of a copyright notice and you believe it was removed by mistake or misidentification, you may send a counter-notice to:",
      "Email: dmca@talyvote.com",
      "Your counter-notice should include:",
    ],
    bullets: [
      "Your physical or electronic signature",
      "Identification of the removed material and where it appeared before removal",
      "A statement, under penalty of perjury, that you have a good-faith belief the material was removed or disabled because of mistake or misidentification",
      "Your name, address, phone number, and email address",
      "A statement that you consent to the jurisdiction of the federal district court for your address, or if outside the United States, the jurisdiction of an appropriate federal court in the United States",
      "A statement that you will accept service of process from the person who submitted the original notice or their agent",
    ],
  },
  {
    id: "restoration-after-counter-notice",
    number: "05",
    title: "Restoration After Counter-Notice",
    paragraphs: [
      "After TALY receives a valid counter-notice, TALY may forward it to the original complainant. TALY may restore the removed content after the legally required waiting period unless the complainant notifies TALY that they have filed a court action seeking to prevent restoration.",
    ],
  },
  {
    id: "repeat-infringers",
    number: "06",
    title: "Repeat Infringers",
    paragraphs: [
      "TALY may terminate or restrict accounts of users who repeatedly infringe copyrights or repeatedly submit infringing material.",
    ],
  },
  {
    id: "false-abusive-notices",
    number: "07",
    title: "False or Abusive Notices",
    paragraphs: [
      "Submitting false, misleading, or abusive copyright notices or counter-notices may result in account penalties and legal consequences. Only submit notices when you have a good-faith belief that the content is infringing.",
    ],
  },
  {
    id: "trademark-other-rights",
    number: "08",
    title: "Trademark and Other Rights",
    paragraphs: [
      "This page is primarily for copyright complaints. Trademark, impersonation, privacy, publicity-rights, or other rights concerns may be reviewed under TALY’s Terms, Community Guidelines, or support process.",
    ],
  },
  {
    id: "ai-generated-edited-content",
    number: "09",
    title: "AI-Generated and Edited Content",
    paragraphs: [
      "AI-generated or edited content must not infringe another person’s copyrighted work, voice, likeness, music, video, brand, or protected material. Users are responsible for ensuring they have rights to upload and use AI-assisted content.",
    ],
  },
  {
    id: "contact",
    number: "10",
    title: "Contact",
    paragraphs: ["For copyright questions:"],
    contactItems: [{ label: "dmca@talyvote.com", href: "mailto:dmca@talyvote.com" }],
    links: [
      { label: "Terms of Service → /terms", href: "/terms" },
      { label: "Privacy Policy → /privacy", href: "/privacy" },
      { label: "Community Guidelines → /community-guidelines", href: "/community-guidelines" },
      { label: "Privacy Center → /privacy-center", href: "/privacy-center" },
    ],
  },
];
const TALY_V2_GIFT_OPTIONS = [
  { id: "rose", label: "Rose", coins: 1, iconSrc: "/gift-icons/rose.png" },
  { id: "star", label: "Star", coins: 5, iconSrc: "/gift-icons/star.png?v=2" },
  { id: "fire", label: "Fire", coins: 10, iconSrc: "/gift-icons/fire.png?v=2" },
  { id: "medal", label: "Medal", coins: 25, iconSrc: "/gift-icons/gold-medal.png?v=2" },
  { id: "trophy", label: "Trophy", coins: 50, iconSrc: "/gift-icons/trophy.png?v=2" },
  { id: "present", label: "Present", coins: 100, iconSrc: "/gift-icons/gift.png?v=2" },
];
const TALY_PREVIEW_AUTH_KEY = "taly-auth-v1";
const TALY_PREVIEW_ACCOUNT_KEY = "taly-preview-account-v1";
const TALY_CREATOR_PROFILE_KEY = "taly-creator-profile-v1";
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
const TALY_DEFAULT_ACCOUNT_PROFILE = {
  id: "",
  displayName: "TALY",
  handle: "@taly",
  avatar: TALY_PROFILE_AVATAR_SRC,
  email: "",
};
const TALY_PRELOAD_PROFILE_AVATAR_SRCS = [TALY_PROFILE_AVATAR_SRC];
const PUBLIC_FEED_API_TIMEOUT_MS = 4500;
const PUBLIC_FEED_DIRECT_TIMEOUT_MS = 3500;
const PUBLIC_FEED_CACHE_KEY = "taly-v2-public-feed-cache-v5";
const PUBLIC_FEED_CACHE_MAX_AGE_MS = 30 * 60 * 1000;
const FAST_MUX_RENDITION_ORDER = ["360p", "270p", "240p", "480p", "540p", "720p", "1080p"];

async function loadSupabaseClient() {
  const module = await withTimeout(
    import("./supabaseClient"),
    PUBLIC_FEED_DIRECT_TIMEOUT_MS,
    "Backup feed client timed out.",
  );
  return module.hasSupabaseConfig() ? module.getSupabaseClient() : null;
}

function markTalyReady() {
  if (typeof document === "undefined") {
    return;
  }

  document.documentElement.classList.add("taly-app-ready");

  try {
    if (typeof window !== "undefined" && typeof window.__talyReleaseInitialScrollLock === "function") {
      window.__talyReleaseInitialScrollLock();
    }
  } catch {}
}

function preloadProfileAvatarAssets() {
  if (typeof document === "undefined") {
    return;
  }

  TALY_PRELOAD_PROFILE_AVATAR_SRCS.forEach((href) => {
    if (!href || document.querySelector(`link[rel="preload"][as="image"][href="${href}"]`)) {
      return;
    }

    const link = document.createElement("link");
    link.rel = "preload";
    link.as = "image";
    link.href = href;
    document.head.appendChild(link);
  });
}

function getPathname() {
  if (typeof window === "undefined") {
    return "/";
  }

  return window.location.pathname || "/";
}

function getSelectedBattleId(pathname = "") {
  const match = String(pathname || "").match(/^\/battles\/([^/?#]+)/i);
  return match ? decodeURIComponent(match[1]) : "";
}

function readLocalVotes() {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const parsed = JSON.parse(window.localStorage.getItem(LOCAL_VOTES_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function persistLocalVotes(votes) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(LOCAL_VOTES_KEY, JSON.stringify(votes || {}));
  } catch {}
}

function readLocalSavedBattles() {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const parsed = JSON.parse(window.localStorage.getItem(SAVED_BATTLES_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function persistLocalSavedBattles(savedBattles) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(SAVED_BATTLES_KEY, JSON.stringify(savedBattles || {}));
  } catch {}
}

function readVideoSoundPreference() {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    return window.localStorage.getItem(VIDEO_SOUND_KEY) === "on";
  } catch {
    return false;
  }
}

function persistVideoSoundPreference(soundOn) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(VIDEO_SOUND_KEY, soundOn ? "on" : "off");
  } catch {}
}

function safeMetadata(row = {}) {
  const metadata = row?.battle_metadata ?? row?.metadata ?? {};

  if (metadata && typeof metadata === "object") {
    return metadata;
  }

  if (typeof metadata === "string") {
    try {
      const parsed = JSON.parse(metadata);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  return {};
}

function extractBattleVideoOwnerIdFromUrl(value = "") {
  const rawUrl = String(value || "").trim();

  if (!rawUrl) {
    return "";
  }

  try {
    const url = new URL(rawUrl, typeof window !== "undefined" ? window.location.href : "https://www.talyvote.com");
    const marker = "/storage/v1/object/public/battle-videos/";
    const markerIndex = url.pathname.indexOf(marker);

    if (markerIndex < 0) {
      return "";
    }

    return decodeURIComponent(url.pathname.slice(markerIndex + marker.length)).split("/")[0] || "";
  } catch {
    return "";
  }
}

function isBlockedPublicBattleRow(row = {}) {
  const metadata = safeMetadata(row);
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
    .map((candidate) => String(candidate || "").trim().toLowerCase())
    .filter(Boolean);

  if (rowUserIds.some((id) => BLOCKED_PUBLIC_BATTLE_USER_IDS.has(id))) {
    return true;
  }

  const rowText = JSON.stringify({
    id: row?.id,
    creator_id: row?.creator_id,
    creator_a_id: row?.creator_a_id,
    creator_b_id: row?.creator_b_id,
    title: row?.title,
    public_profiles: row?.public_profiles,
    battle_metadata: metadata,
  }).toLowerCase();

  return BLOCKED_PUBLIC_BATTLE_TEXT_TOKENS.some((token) => rowText.includes(token));
}

function safeNumber(value, fallback = 0) {
  const next = Number(value);
  return Number.isFinite(next) ? next : fallback;
}

function formatCompactNumber(value = 0) {
  const number = Math.max(0, Math.trunc(safeNumber(value)));

  if (number < 1000) {
    return String(number);
  }

  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: number >= 10000 ? 0 : 1,
  }).format(number);
}

function getBattleEndsAtMs(battle = {}) {
  const createdAtMs = Date.parse(battle.createdAt || "");
  const baseMs = Number.isFinite(createdAtMs) ? createdAtMs : Date.now();
  return baseMs + 30 * 24 * 60 * 60 * 1000;
}

function formatBattleRemainingTime(remainingMs = 0) {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value) => String(value).padStart(2, "0");

  return `${days}D ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function getBattleDisplayTitle(battle = {}) {
  return String(battle.title || "Real competitions")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function stripDataImage(value = "") {
  const normalized = String(value || "").trim();
  return normalized.toLowerCase().startsWith("data:image/") ? "" : normalized;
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
    return new URL(rawValue, typeof window !== "undefined" ? window.location.href : "https://www.talyvote.com")
      .pathname;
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

function normalizeProfileAvatarCandidate(value = "") {
  const avatar = stripDataImage(value);

  if (!avatar) {
    return "";
  }

  if (isDemoProfileAvatar(avatar)) {
    return "";
  }

  return isSharedTalyProfileAvatar(avatar) ? TALY_PROFILE_AVATAR_SRC : avatar;
}

function isTalyIconFallbackAvatar(value = "") {
  return getAvatarPathname(value) === TALY_PROFILE_AVATAR_SRC;
}

function getAvatarInitials(name = "", fallback = "T") {
  const source = String(name || fallback || "TALY")
    .replace(/^@/, "")
    .trim();
  const words = source.split(/[\s._-]+/).filter(Boolean);

  if (words.length >= 2) {
    return `${words[0][0] || ""}${words[1][0] || ""}`.toUpperCase();
  }

  return (words[0] || "T").slice(0, 2).toUpperCase();
}

function resolveProfileAvatarFallback() {
  return TALY_PROFILE_AVATAR_SRC;
}

function readStoredJson(key, fallback) {
  if (typeof window === "undefined") {
    return fallback;
  }

  try {
    const saved = window.localStorage.getItem(key);
    return saved ? { ...fallback, ...JSON.parse(saved) } : fallback;
  } catch {
    return fallback;
  }
}

function isProductionHost() {
  if (typeof window === "undefined") {
    return false;
  }

  const hostname = String(window.location.hostname || "").toLowerCase();
  return hostname === "talyvote.com" || hostname === "www.talyvote.com";
}

function buildAccountProfileFromSession(session, profileRow = null) {
  const metadata = session?.user?.user_metadata || {};
  const creatorProfile = readStoredJson(TALY_CREATOR_PROFILE_KEY, TALY_DEFAULT_ACCOUNT_PROFILE);
  const previewAccount = isProductionHost()
    ? TALY_DEFAULT_ACCOUNT_PROFILE
    : readStoredJson(TALY_PREVIEW_ACCOUNT_KEY, TALY_DEFAULT_ACCOUNT_PROFILE);
  const displayName =
    String(profileRow?.display_name || metadata.full_name || metadata.name || creatorProfile.displayName || previewAccount.displayName || "").trim() ||
    TALY_DEFAULT_ACCOUNT_PROFILE.displayName;
  const username = String(profileRow?.username || creatorProfile.handle || previewAccount.handle || "").trim().replace(/^@/, "");
  const handle = username ? `@${username}` : TALY_DEFAULT_ACCOUNT_PROFILE.handle;

  return {
    id: String(session?.user?.id || "").trim(),
    authenticated: Boolean(session?.user?.id),
    displayName,
    handle,
    email: session?.user?.email || previewAccount.email || "",
    avatar: String(profileRow?.avatar_url || metadata.avatar_url || metadata.picture || creatorProfile.avatar || "").trim(),
  };
}

function readPreviewAccountState() {
  if (typeof window === "undefined" || isProductionHost()) {
    return { ...TALY_DEFAULT_ACCOUNT_PROFILE, authenticated: false };
  }

  let authenticated = false;
  try {
    authenticated = window.localStorage.getItem(TALY_PREVIEW_AUTH_KEY) === "signed-in";
  } catch {
    authenticated = false;
  }

  if (!authenticated) {
    return { ...TALY_DEFAULT_ACCOUNT_PROFILE, authenticated: false };
  }

  const previewAccount = readStoredJson(TALY_PREVIEW_ACCOUNT_KEY, TALY_DEFAULT_ACCOUNT_PROFILE);
  const creatorProfile = readStoredJson(TALY_CREATOR_PROFILE_KEY, TALY_DEFAULT_ACCOUNT_PROFILE);
  const displayName = creatorProfile.displayName || previewAccount.displayName || TALY_DEFAULT_ACCOUNT_PROFILE.displayName;
  const handle = normalizeHandle(creatorProfile.handle || previewAccount.handle || TALY_DEFAULT_ACCOUNT_PROFILE.handle, "taly");

  return {
    id: String(previewAccount.id || "").trim(),
    authenticated: true,
    displayName,
    handle,
    email: previewAccount.email || "",
    avatar: creatorProfile.avatar || "",
  };
}

async function resolveAccountState() {
  const previewAccount = readPreviewAccountState();
  try {
    const supabase = await loadSupabaseClient();
    const { data } = supabase ? await supabase.auth.getSession() : { data: null };
    const session = data?.session || null;

    if (!session?.user?.id) {
      return previewAccount;
    }

    let profileRow = null;
    try {
      const [profileData] = await loadPublicProfiles({ ids: [session.user.id] });
      profileRow = profileData || null;
    } catch {}

    return buildAccountProfileFromSession(session, profileRow);
  } catch {
    return previewAccount;
  }
}

function normalizeHandle(value = "", fallback = "creator") {
  const normalized = String(value || "").trim();

  if (!normalized) {
    return `@${fallback}`;
  }

  return normalized.startsWith("@") ? normalized : `@${normalized.replace(/\s+/g, "").toLowerCase()}`;
}

function normalizeProfileLookupHandle(value = "") {
  return String(value || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
}

function normalizePublicProfile(profile = {}) {
  const id = String(profile?.id || profile?.user_id || profile?.userId || "").trim();
  const username = normalizeProfileLookupHandle(profile?.username || profile?.handle || "");
  const displayName = String(profile?.display_name || profile?.displayName || profile?.name || username || "TALY Creator").trim();
  const profileAvatarUrl = normalizeProfileAvatarCandidate(profile?.avatar_url || profile?.avatarUrl || profile?.avatar || "");

  if (!id && !username && !profileAvatarUrl) {
    return null;
  }

  return {
    id,
    username,
    displayName,
    avatarUrl: profileAvatarUrl || TALY_PROFILE_AVATAR_SRC,
  };
}

function getPublicProfilesForRow(row = {}) {
  const publicProfiles = row?.public_profiles ?? row?.publicProfiles ?? [];
  const list = Array.isArray(publicProfiles) ? publicProfiles : Object.values(publicProfiles || {});

  return list.map((profile) => normalizePublicProfile(profile)).filter(Boolean);
}

function getPublicProfileRowIds(rows = []) {
  return [
    ...new Set(
      rows
        .flatMap((row) => {
          const metadata = safeMetadata(row);
          const rawContenderA = metadata.contenderA || row.contenderA || {};
          const rawContenderB = metadata.contenderB || row.contenderB || {};

          return [
            ...getProfileIdCandidatesForSide(row, metadata, rawContenderA, "A"),
            ...getProfileIdCandidatesForSide(row, metadata, rawContenderB, "B"),
          ];
        })
        .map((id) => String(id || "").trim())
        .filter(Boolean),
    ),
  ];
}

function mergePublicProfile(existingProfile = null, nextProfile = null) {
  const existing = normalizePublicProfile(existingProfile || {});
  const next = normalizePublicProfile(nextProfile || {});

  if (!existing && !next) {
    return null;
  }

  return {
    id: next?.id || existing?.id || "",
    username: next?.username || existing?.username || "",
    displayName: next?.displayName || existing?.displayName || "TALY Creator",
    avatarUrl:
      (next?.avatarUrl && !isTalyIconFallbackAvatar(next.avatarUrl) ? next.avatarUrl : "") ||
      (existing?.avatarUrl && !isTalyIconFallbackAvatar(existing.avatarUrl) ? existing.avatarUrl : "") ||
      TALY_PROFILE_AVATAR_SRC,
  };
}

function attachPublicProfilesToRows(rows = [], profiles = []) {
  const loadedProfilesById = new Map(
    profiles
      .map((profile) => normalizePublicProfile(profile))
      .filter(Boolean)
      .map((profile) => [profile.id, profile]),
  );

  return rows.map((row) => {
    const existingProfiles = getPublicProfilesForRow(row);
    const existingById = new Map(existingProfiles.filter((profile) => profile.id).map((profile) => [profile.id, profile]));
    const metadata = safeMetadata(row);
    const rawContenderA = metadata.contenderA || row.contenderA || {};
    const rawContenderB = metadata.contenderB || row.contenderB || {};
    const rowProfileIds = [
      ...getProfileIdCandidatesForSide(row, metadata, rawContenderA, "A"),
      ...getProfileIdCandidatesForSide(row, metadata, rawContenderB, "B"),
    ];
    const publicProfiles = [
      ...new Map(
        rowProfileIds
          .map((id) => mergePublicProfile(existingById.get(id), loadedProfilesById.get(id)))
          .filter(Boolean)
          .map((profile) => [
            profile.id,
            {
              id: profile.id,
              username: profile.username,
              display_name: profile.displayName,
              avatar_url: profile.avatarUrl,
            },
          ]),
      ).values(),
    ];

    return publicProfiles.length > 0
      ? {
          ...row,
          public_profiles: publicProfiles,
        }
      : row;
  });
}

function getRawContenderVideo(rawContender = {}) {
  return String(rawContender.video || rawContender.videoUrl || rawContender.video_url || "").trim();
}

function getProfileIdCandidatesForSide(row = {}, metadata = {}, rawContender = {}, side = "A") {
  const normalizedSide = side === "B" ? "B" : "A";
  const sideKey = normalizedSide.toLowerCase();
  const candidates = [
    rawContender.creatorUserId,
    rawContender.creator_user_id,
    rawContender.ownerUserId,
    rawContender.owner_user_id,
    rawContender.userId,
    rawContender.user_id,
    row?.[`creator_${sideKey}_id`],
    metadata?.[`creator${normalizedSide}Id`],
    metadata?.[`creator_${sideKey}_id`],
    extractBattleVideoOwnerIdFromUrl(getRawContenderVideo(rawContender)),
  ];

  if (normalizedSide === "A") {
    candidates.push(row?.creator_id, metadata?.ownerUserId);
  }

  return [...new Set(candidates.map((value) => String(value || "").trim()).filter(Boolean))];
}

function resolvePublicProfileForContender(row = {}, metadata = {}, rawContender = {}, side = "A") {
  const profiles = getPublicProfilesForRow(row);

  if (profiles.length === 0) {
    return null;
  }

  const profileById = new Map(profiles.filter((profile) => profile.id).map((profile) => [profile.id, profile]));
  const idMatch = getProfileIdCandidatesForSide(row, metadata, rawContender, side)
    .map((id) => profileById.get(id))
    .find(Boolean);

  if (idMatch) {
    return idMatch;
  }

  const profileByHandle = new Map(
    profiles.filter((profile) => profile.username).map((profile) => [profile.username, profile]),
  );
  const handleMatch = [
    rawContender.creatorHandle,
    rawContender.handle,
    rawContender.username,
  ]
    .map(normalizeProfileLookupHandle)
    .map((handle) => profileByHandle.get(handle))
    .find(Boolean);

  return handleMatch || null;
}

function hydrateContenderWithPublicProfile(rawContender = {}, profile = null, side = "A") {
  if (!profile) {
    return rawContender;
  }

  const avatar =
    profile.avatarUrl ||
    normalizeProfileAvatarCandidate(rawContender.avatar || rawContender.avatarUrl || rawContender.avatar_url);
  const creatorHandle = profile.username ? `@${profile.username}` : rawContender.creatorHandle || rawContender.handle;

  return {
    ...rawContender,
    avatar,
    avatarUrl: avatar,
    avatar_url: avatar,
    creator: profile.displayName || rawContender.creator || rawContender.displayName || `Creator ${side}`,
    displayName: profile.displayName || rawContender.displayName,
    creatorHandle,
    handle: creatorHandle,
    creatorUserId: rawContender.creatorUserId || rawContender.creator_user_id || profile.id,
    ownerUserId: rawContender.ownerUserId || rawContender.owner_user_id || profile.id,
  };
}

function getMuxStaticRenditionUrl(playback = {}, options = {}) {
  const renditions = Array.isArray(playback.staticRenditions) ? playback.staticRenditions : [];
  const readyRenditions = renditions.filter((rendition) => {
    const resolution = String(rendition?.resolution || "").toLowerCase();
    const url = String(rendition?.url || "").trim();
    return String(rendition?.status || "").toLowerCase() === "ready" && resolution !== "audio-only" && url;
  });
  const preferredResolutions = options.preferFast ? FAST_MUX_RENDITION_ORDER : ["480p", "360p", "720p", "540p", "270p", "240p", "1080p"];
  const preferredRendition = preferredResolutions
    .map((resolution) => readyRenditions.find((rendition) => String(rendition?.resolution || "").toLowerCase() === resolution))
    .find(Boolean);

  if (preferredRendition?.url) {
    return String(preferredRendition.url).trim();
  }

  const directMp4 = String(playback.mp4Url || playback.mp4_url || playback.staticRenditionUrl || "").trim();
  if (directMp4) {
    return directMp4;
  }

  return String(readyRenditions[0]?.url || "").trim();
}

function shouldFavorFastLaunchPlayback() {
  if (typeof window === "undefined") {
    return true;
  }

  try {
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return Boolean(
      connection?.saveData ||
        window.matchMedia?.("(max-width: 900px)")?.matches ||
        window.matchMedia?.("(pointer: coarse)")?.matches,
    );
  } catch {
    return true;
  }
}

function getLaunchPlaybackSource(contender = {}) {
  const preferred = getPreferredBattleVideoPlaybackSource(contender);
  const playback = contender?.videoPlayback && typeof contender.videoPlayback === "object" ? contender.videoPlayback : {};
  const provider = String(playback.provider || "").toLowerCase();
  const status = String(playback.status || "").toLowerCase();
  const preferFastPlayback = shouldFavorFastLaunchPlayback();
  const staticRenditionUrl = getMuxStaticRenditionUrl(playback, { preferFast: preferFastPlayback });

  if (provider === "mux" && status === "ready" && staticRenditionUrl) {
    return staticRenditionUrl;
  }

  if (preferred && isHlsPlaybackUrl(preferred) && staticRenditionUrl && !canVideoPlayHlsNatively()) {
    return staticRenditionUrl;
  }

  return preferred;
}

function normalizeContender(rawContender = {}, side = "A") {
  const creator = String(rawContender.creator || rawContender.displayName || rawContender.name || `Creator ${side}`).trim();
  const handle = normalizeHandle(rawContender.creatorHandle || rawContender.handle || creator, `creator${side.toLowerCase()}`);
  const video = getRawContenderVideo(rawContender);
  const ownerUserId = String(
    rawContender.ownerUserId ||
      rawContender.owner_user_id ||
      rawContender.creatorUserId ||
      rawContender.creator_user_id ||
      rawContender.userId ||
      rawContender.user_id ||
      extractBattleVideoOwnerIdFromUrl(video) ||
      "",
  ).trim();
  const avatar =
    normalizeProfileAvatarCandidate(rawContender.avatar || rawContender.avatarUrl || rawContender.avatar_url) ||
    resolveProfileAvatarFallback();
  const baseContender = {
    ...rawContender,
    avatar,
    avatarUrl: avatar,
    avatar_url: avatar,
    clipTitle: String(rawContender.clipTitle || rawContender.title || creator || `Side ${side}`).trim(),
    creator,
    creatorHandle: handle,
    creatorUserId: String(rawContender.creatorUserId || rawContender.creator_user_id || ownerUserId || "").trim(),
    label: side,
    likes: safeNumber(rawContender.likes),
    comments: safeNumber(rawContender.comments),
    ownerUserId,
    video,
    videoPlayback:
      rawContender.videoPlayback && typeof rawContender.videoPlayback === "object" ? rawContender.videoPlayback : {},
  };
  const source = getLaunchPlaybackSource(baseContender);
  const provider = String(baseContender.videoPlayback?.provider || "").toLowerCase();
  const status = String(baseContender.videoPlayback?.status || "").toLowerCase();

  return {
    ...baseContender,
    isMuxReady: provider === "mux" && status === "ready" && Boolean(source),
    poster: getBattleVideoPosterUrl(baseContender),
    source,
  };
}

function normalizeBattle(row = {}) {
  const metadata = safeMetadata(row);
  const rawContenderA = metadata.contenderA || row.contenderA || {};
  const rawContenderB = metadata.contenderB || row.contenderB || {};
  const contenderA = normalizeContender(
    hydrateContenderWithPublicProfile(
      rawContenderA,
      resolvePublicProfileForContender(row, metadata, rawContenderA, "A"),
      "A",
    ),
    "A",
  );
  const contenderB = normalizeContender(
    hydrateContenderWithPublicProfile(
      rawContenderB,
      resolvePublicProfileForContender(row, metadata, rawContenderB, "B"),
      "B",
    ),
    "B",
  );
  const votesA = safeNumber(metadata.votesA ?? row.votes_a ?? row.votesA);
  const votesB = safeNumber(metadata.votesB ?? row.votes_b ?? row.votesB);
  const fallbackVotes = Math.max(0, safeNumber(row.votes) - votesA - votesB);

  return {
    id: String(row.id || metadata.localBattleId || globalThis.crypto?.randomUUID?.() || Math.random()).trim(),
    title: String(row.title || metadata.title || `${contenderA.creator} vs ${contenderB.creator}`).trim(),
    status: String(row.status || metadata.status || "live").trim(),
    visibility: String(row.visibility || metadata.visibility || "public").trim(),
    battleRound: String(metadata.battleRound || metadata.matchedCategory || "Live").trim(),
    createdAt: String(row.created_at || row.createdAt || "").trim(),
    finalScore: safeNumber(row.final_score || row.finalScore),
    gifts: safeNumber(metadata.gifts ?? row.gifts),
    views: safeNumber(row.views),
    comments: safeNumber(row.comments),
    shares: safeNumber(row.shares),
    votesA: votesA || Math.ceil(fallbackVotes / 2),
    votesB: votesB || Math.floor(fallbackVotes / 2),
    hashtags: Array.isArray(metadata.hashtags) ? metadata.hashtags.slice(0, 5).filter(Boolean) : [],
    contenderA,
    contenderB,
  };
}

function hasPlayableBattle(battle) {
  return Boolean(battle?.contenderA?.source && battle?.contenderB?.source);
}

function getPlayablePublicBattleRows(rows = []) {
  return rows.filter((row) => {
    if (isBlockedPublicBattleRow(row)) {
      return false;
    }

    try {
      const battle = normalizeBattle(row);
      return battle.visibility !== "private" && hasPlayableBattle(battle);
    } catch {
      return false;
    }
  });
}

function readCachedPublicBattleRows() {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const parsed = JSON.parse(window.localStorage.getItem(PUBLIC_FEED_CACHE_KEY) || "{}");
    const cachedAt = Number(parsed?.cachedAt || 0);
    const rows = Array.isArray(parsed?.rows) ? parsed.rows : [];

    if (!cachedAt || Date.now() - cachedAt > PUBLIC_FEED_CACHE_MAX_AGE_MS) {
      return [];
    }

    return getPlayablePublicBattleRows(rows);
  } catch {
    return [];
  }
}

function writeCachedPublicBattleRows(rows = []) {
  if (typeof window === "undefined") {
    return;
  }

  const playableRows = getPlayablePublicBattleRows(rows).slice(0, PUBLIC_FEED_LIMIT);

  if (playableRows.length === 0) {
    return;
  }

  try {
    window.localStorage.setItem(
      PUBLIC_FEED_CACHE_KEY,
      JSON.stringify({
        cachedAt: Date.now(),
        rows: playableRows,
      }),
    );
  } catch {}
}

function getBuiltInPublicBattleRows() {
  return getPlayablePublicBattleRows(PUBLIC_BATTLE_FALLBACK_ROWS);
}

function getImmediatePublicBattleRows() {
  const cachedRows = readCachedPublicBattleRows();
  return cachedRows.length > 0 ? cachedRows : getBuiltInPublicBattleRows();
}

function withTimeout(promise, timeoutMs, message) {
  if (typeof globalThis.setTimeout !== "function" || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }

  let timeoutId = 0;
  const timeout = new Promise((_, reject) => {
    timeoutId = globalThis.setTimeout(() => reject(new Error(message)), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timeoutId && typeof globalThis.clearTimeout === "function") {
      globalThis.clearTimeout(timeoutId);
    }
  });
}

async function fetchWithTimeout(resource, options = {}, timeoutMs = PUBLIC_FEED_API_TIMEOUT_MS) {
  if (typeof AbortController !== "function" || typeof globalThis.setTimeout !== "function") {
    return withTimeout(fetch(resource, options), timeoutMs, "Feed request timed out.");
  }

  const controller = new AbortController();
  let timeoutId = 0;
  let settled = false;
  const abortWithTimeout = () => {
    if (!settled) {
      controller.abort();
    }
  };
  const timeout = new Promise((_, reject) => {
    timeoutId = globalThis.setTimeout(() => {
      abortWithTimeout();
      reject(new Error("Feed request timed out."));
    }, timeoutMs);
  });
  const request = fetch(resource, {
    ...options,
    signal: controller.signal,
  });

  try {
    return await Promise.race([request, timeout]);
  } finally {
    settled = true;
    if (timeoutId) {
      globalThis.clearTimeout(timeoutId);
    }
  }
}

function isLikelyHeavyDirectVideo(contender = {}) {
  if (contender?.isMuxReady) {
    return false;
  }

  const source = String(contender?.source || contender?.video || "").split("?")[0].toLowerCase();
  return /\.(mov|qt|m4v)$/.test(source);
}

function getBattleFastPlaybackScore(battle = {}) {
  const contenders = [battle.contenderA, battle.contenderB].filter(Boolean);
  const muxReadyCount = contenders.filter((contender) => contender.isMuxReady).length;
  const heavyDirectCount = contenders.filter(isLikelyHeavyDirectVideo).length;
  const directCount = contenders.length - muxReadyCount;

  return muxReadyCount * 20 - directCount * 4 - heavyDirectCount * 10;
}

function sortBattlesForFastPlayback(battles = []) {
  return battles
    .map((battle, index) => ({
      battle,
      index,
      score: getBattleFastPlaybackScore(battle),
    }))
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }

      return left.index - right.index;
    })
    .map((entry) => entry.battle);
}

function prioritizeSelectedBattle(battles = [], selectedBattleId = "") {
  const normalizedId = String(selectedBattleId || "").trim();

  if (!normalizedId) {
    return battles;
  }

  return [...battles].sort((left, right) => {
    if (left.id === normalizedId) {
      return -1;
    }
    if (right.id === normalizedId) {
      return 1;
    }
    return 0;
  });
}

async function fetchPublicBattlesFromApi() {
  const response = await fetchWithTimeout(`/api/economy/public-feed?limit=${PUBLIC_FEED_LIMIT}`, {
    cache: "no-store",
    credentials: "omit",
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Feed request failed with ${response.status}`);
  }

  const payload = await response.json();
  if (payload?.ok === false && payload?.error) {
    throw new Error(String(payload.error));
  }

  return Array.isArray(payload?.battles) ? payload.battles.filter((row) => !isBlockedPublicBattleRow(row)) : [];
}

async function fetchPublicBattlesDirectly() {
  const supabase = await loadSupabaseClient();
  if (!supabase) {
    return [];
  }

  const query = supabase
    .from("battles")
    .select(
      "id,title,votes,created_at,status,visibility,views,likes,shares,comments,final_score,gifts,battle_metadata,creator_a_id,creator_b_id",
    )
    .eq("visibility", "public")
    .in("status", ["live", "active", "matched", "ended"])
    .order("created_at", { ascending: false })
    .limit(PUBLIC_FEED_LIMIT);
  const { data, error } = await withTimeout(
    query,
    PUBLIC_FEED_DIRECT_TIMEOUT_MS,
    "Backup feed request timed out.",
  );

  if (error) {
    throw error;
  }

  const rows = Array.isArray(data) ? data.filter((row) => !isBlockedPublicBattleRow(row)) : [];
  const profileIds = getPublicProfileRowIds(rows);

  if (profileIds.length === 0) {
    return rows;
  }

  try {
    const profiles = await withTimeout(
      loadPublicProfiles({ ids: profileIds }),
      PUBLIC_FEED_DIRECT_TIMEOUT_MS,
      "Backup profile request timed out.",
    );

    if (!Array.isArray(profiles)) {
      return rows;
    }

    return attachPublicProfilesToRows(rows, profiles);
  } catch {
    return rows;
  }
}

async function fetchPublicBattles() {
  let apiRows = [];

  try {
    apiRows = await fetchPublicBattlesFromApi();
    if (getPlayablePublicBattleRows(apiRows).length > 0) {
      writeCachedPublicBattleRows(apiRows);
      return apiRows;
    }
  } catch {}

  try {
    const directRows = await fetchPublicBattlesDirectly();
    if (getPlayablePublicBattleRows(directRows).length > 0) {
      writeCachedPublicBattleRows(directRows);
      return directRows;
    }
  } catch (error) {
    const cachedRows = readCachedPublicBattleRows();

    if (cachedRows.length > 0) {
      return cachedRows;
    }

    throw error;
  }

  const cachedRows = readCachedPublicBattleRows();
  return cachedRows.length > 0 ? cachedRows : getBuiltInPublicBattleRows();
}

function usePublicBattles(selectedBattleId, { enabled = true } = {}) {
  const [rows, setRows] = useState(() => (enabled ? getImmediatePublicBattleRows() : []));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setError("");
      return undefined;
    }

    let cancelled = false;
    const immediateRows = getImmediatePublicBattleRows();

    if (immediateRows.length > 0) {
      setRows(immediateRows);
    }

    setLoading(immediateRows.length === 0);
    setError("");

    fetchPublicBattles()
      .then((nextRows) => {
        if (cancelled) {
          return;
        }

        const playableRows = getPlayablePublicBattleRows(nextRows);
        setRows(playableRows.length > 0 ? playableRows : getBuiltInPublicBattleRows());
      })
      .catch((nextError) => {
        if (cancelled) {
          return;
        }

        setError(nextError instanceof Error ? nextError.message : "Feed unavailable");
        setRows((currentRows) => (currentRows.length > 0 ? currentRows : getBuiltInPublicBattleRows()));
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, reloadKey]);

  const battles = useMemo(
    () => {
      if (!enabled) {
        return [];
      }

      return prioritizeSelectedBattle(
        sortBattlesForFastPlayback(
          rows
            .filter((row) => !isBlockedPublicBattleRow(row))
            .map((row) => normalizeBattle(row))
            .filter((battle) => battle.visibility !== "private")
            .filter(hasPlayableBattle),
        ),
        selectedBattleId,
      );
    },
    [enabled, rows, selectedBattleId],
  );

  return {
    battles,
    error,
    loading,
    reload: () => {
      if (enabled) {
        setReloadKey((key) => key + 1);
      }
    },
  };
}

function TalyV2Video({
  battle,
  contender,
  isActive,
  shouldLoadPoster = true,
  shouldPrime,
  soundOn = true,
  onSoundChange = null,
}) {
  const videoRef = useRef(null);
  const [blocked, setBlocked] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const source = contender?.source || "";

  const attemptPlay = useCallback((nextSoundOn = soundOn, options = {}) => {
    const video = videoRef.current;
    if (!video || !source) {
      return;
    }

    const persistPreference = options.persistPreference !== false;
    const requestedSoundOn = Boolean(nextSoundOn);
    const applyAudioState = (withSound) => {
      video.muted = !withSound;
      video.defaultMuted = !withSound;

      if (withSound) {
        video.removeAttribute("muted");
      } else {
        video.setAttribute("muted", "");
      }

      try {
        video.volume = withSound ? 1 : 0;
      } catch {}
    };

    if (persistPreference && typeof onSoundChange === "function") {
      onSoundChange(requestedSoundOn);
    }

    setBlocked(false);
    applyAudioState(requestedSoundOn);
    video.playsInline = true;
    video.autoplay = true;

    const playResult = video.play();
    if (playResult && typeof playResult.then === "function") {
      playResult
        .then(() => {
          setBlocked(requestedSoundOn && video.muted);
        })
        .catch(() => {
          if (!requestedSoundOn) {
            setBlocked(true);
            return;
          }

          setBlocked(true);
          applyAudioState(false);
          const mutedPlayResult = video.play();

          if (mutedPlayResult && typeof mutedPlayResult.catch === "function") {
            mutedPlayResult
              .then(() => {
                setBlocked(true);
              })
              .catch(() => setBlocked(true));
          } else {
            setBlocked(true);
          }
        });
    }
  }, [onSoundChange, source, soundOn]);

  const toggleSound = useCallback(
    (event) => {
      event?.stopPropagation?.();
      attemptPlay(soundOn && !blocked ? false : true);
    },
    [attemptPlay, blocked, soundOn],
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !source || !shouldPrime) {
      return undefined;
    }

    setIsReady(false);
    setBlocked(false);
    video.dataset.talyBattleId = battle.id;
    video.dataset.talyVideoSide = contender.label;
    video.dataset.talyVideoActive = isActive ? "true" : "false";
    video.dataset.talyVideoTitle = `${battle.title} ${contender.label}`;
    video.dataset.talyVideoProvider = contender.isMuxReady ? "mux" : "direct";
    video.dataset.talySoundScope = "battle";
    video.muted = !soundOn;
    video.defaultMuted = !soundOn;
    if (!soundOn) {
      video.setAttribute("muted", "");
    } else {
      video.removeAttribute("muted");
    }
    try {
      video.volume = soundOn ? 1 : 0;
    } catch {}
    video.setAttribute("fetchpriority", isActive ? "high" : "auto");
    video.preload = "auto";
    video.loop = true;
    video.playsInline = true;
    attachTalyVideoSource(video, source, { monitor: false, shouldPlay: isActive });

    if (isActive) {
      window.requestAnimationFrame(() => attemptPlay(soundOn, { persistPreference: false }));
    } else {
      try {
        video.pause();
      } catch {}
    }

    return () => {
      try {
        video.pause();
      } catch {}
    };
  }, [attemptPlay, battle.id, battle.title, contender.isMuxReady, contender.label, isActive, shouldPrime, soundOn, source]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    if (isActive && shouldPrime) {
      attemptPlay(soundOn, { persistPreference: false });
      return;
    }

    try {
      video.pause();
    } catch {}
  }, [attemptPlay, isActive, shouldPrime, soundOn]);

  if (!shouldPrime) {
    return (
      <div
        className="taly-v2-video-poster"
        aria-hidden="true"
        style={{ backgroundImage: shouldLoadPoster && contender.poster ? `url("${contender.poster}")` : "" }}
      />
    );
  }

  const audible = soundOn && !blocked;
  const posterStyle =
    shouldLoadPoster && contender.poster
      ? { backgroundImage: `url("${contender.poster}")` }
      : undefined;

  return (
    <div className="taly-v2-video-shell">
      <div className="taly-v2-video-underlay" aria-hidden="true" style={posterStyle}>
        <span>{getBattleDisplayTitle(battle)}</span>
      </div>
      <video
        ref={videoRef}
        aria-label={`${battle.title} ${contender.label}`}
        autoPlay={isActive}
        className="taly-v2-video"
        controls={false}
        data-taly-sound-scope="battle"
        data-taly-video-active={isActive ? "true" : "false"}
        loop
        muted={!soundOn || blocked}
        onCanPlay={() => setIsReady(true)}
        onClick={toggleSound}
        onLoadedData={() => setIsReady(true)}
        onPlaying={() => {
          const video = videoRef.current;
          setBlocked(Boolean(soundOn && video?.muted));
          setIsReady(true);
        }}
        onWaiting={() => setIsReady(false)}
        playsInline
        poster={contender.poster || undefined}
        preload="auto"
      />
      {!isReady ? <div className="taly-v2-loading" aria-hidden="true" /> : null}
      {isActive ? (
        <button
          className={`taly-v2-sound-button ${audible ? "is-on" : ""} ${blocked ? "is-blocked" : ""}`}
          type="button"
          onClick={toggleSound}
          aria-label={audible ? "Mute video" : "Turn sound on"}
        >
          {audible ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
        </button>
      ) : null}
    </div>
  );
}

function isContenderOwnedByAccount(contender = {}, account = null) {
  const accountId = String(account?.id || "").trim();
  if (!accountId) {
    return false;
  }

  return [
    contender.creatorUserId,
    contender.creator_user_id,
    contender.ownerUserId,
    contender.owner_user_id,
    contender.userId,
    contender.user_id,
  ]
    .map((id) => String(id || "").trim())
    .some((id) => id === accountId);
}

function Avatar({ contender, account = null, videoButton = false }) {
  const [failedSrc, setFailedSrc] = useState("");
  const accountAvatarSrc =
    isContenderOwnedByAccount(contender, account) ? String(account?.avatar || "").trim() : "";
  const rawPrimarySrc = String(accountAvatarSrc || contender.avatar || "").trim();
  const primarySrc = normalizeProfileAvatarCandidate(rawPrimarySrc);
  const profileFallbackSrc = resolveProfileAvatarFallback();
  const avatarSrc =
    primarySrc && failedSrc !== primarySrc
      ? primarySrc
      : profileFallbackSrc && failedSrc !== profileFallbackSrc
        ? profileFallbackSrc
        : "";

  useEffect(() => {
    setFailedSrc("");
  }, [primarySrc, profileFallbackSrc, contender.creator, contender.creatorHandle]);

  if (avatarSrc) {
    return (
      <img
        alt=""
        className={[
          "taly-v2-avatar",
          videoButton ? "taly-v2-avatar-video-button" : "",
          isTalyIconFallbackAvatar(avatarSrc) ? "taly-v2-avatar-icon-fallback" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        src={avatarSrc}
        onError={() => setFailedSrc(avatarSrc)}
      />
    );
  }

  return <span className="taly-v2-avatar taly-v2-avatar-fallback">{getAvatarInitials(contender.creator)}</span>;
}

function AccountAvatar({ account, size = "sm", videoButton = false }) {
  if (!account?.authenticated) {
    return (
      <span
        className={`taly-v2-account-avatar taly-v2-account-avatar-${size} taly-v2-account-avatar-guest`}
        aria-hidden="true"
      >
        <User size={size === "md" ? 22 : 18} />
      </span>
    );
  }

  const contender = {
    creator: account?.displayName || "TALY",
    creatorHandle: account?.handle || "@taly",
    avatar: account?.avatar || "",
  };

  return (
    <span className={`taly-v2-account-avatar taly-v2-account-avatar-${size}`}>
      <Avatar contender={contender} videoButton={videoButton} />
    </span>
  );
}

function isTalyV2SwipeInteractiveTarget(target) {
  return Boolean(
    target instanceof Element &&
      target.closest(
        'button, a, input, textarea, select, [role="button"], [data-taly-v2-swipe-ignore="true"]',
      ),
  );
}

function BattleCard({
  activeIndex,
  account,
  accountMenuOpen = false,
  navMenuOpen = false,
  searchOpen = false,
  battle,
  displayIndex,
  isSaved,
  localVote,
  onChooseSide,
  onComment,
  onGift,
  onHeaderAction,
  onSave,
  onShare,
  onSoundChange,
  onTag,
  onVote,
  side,
  soundOn,
}) {
  const suppressSwipeClickRef = useRef(false);
  const swipeGestureRef = useRef({
    active: false,
    horizontal: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    deltaX: 0,
    deltaY: 0,
    startTime: 0,
  });
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [swipeActive, setSwipeActive] = useState(false);
  const [giftTrayOpen, setGiftTrayOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [countdownNow, setCountdownNow] = useState(() => Date.now());
  const activeSide = side === "B" ? "B" : "A";
  const contender = activeSide === "A" ? battle.contenderA : battle.contenderB;
  const isActive = activeIndex === displayIndex;
  const cardDistance = displayIndex - activeIndex;
  const shouldPrime = Math.abs(cardDistance) <= 1 && Boolean(contender.source);
  const shouldLoadPoster = Math.abs(cardDistance) <= 2;
  const swipeStyle = useMemo(
    () =>
      /** @type {import("react").CSSProperties & Record<string, string>} */ ({
        "--taly-v2-swipe-offset": `${swipeOffset}px`,
      }),
    [swipeOffset],
  );
  const votesA = battle.votesA + (localVote === "A" ? 1 : 0);
  const votesB = battle.votesB + (localVote === "B" ? 1 : 0);
  const activeVotes = activeSide === "A" ? votesA : votesB;
  const totalVotes = votesA + votesB;
  const votePercentA = totalVotes > 0 ? Math.round((votesA / totalVotes) * 100) : 50;
  const votePercentB = 100 - votePercentA;
  const countdownLabel = formatBattleRemainingTime(getBattleEndsAtMs(battle) - countdownNow);

  const handleVoteA = () => {
    onChooseSide(battle.id, "A");
    onVote(battle, "A");
  };

  const handleVoteB = () => {
    onChooseSide(battle.id, "B");
    onVote(battle, "B");
  };

  const handleGiftToggle = () => {
    setCommentsOpen(false);
    setGiftTrayOpen((open) => !open);
  };

  const handleGiftOption = (giftOption) => {
    onGift(battle, activeSide, giftOption);
    setGiftTrayOpen(false);
  };

  const handleCommentToggle = () => {
    setGiftTrayOpen(false);
    setCommentsOpen((open) => !open);
  };

  const handleCommentPost = () => {
    const normalizedDraft = commentDraft.trim();
    if (!normalizedDraft) {
      return;
    }

    setCommentDraft("");
    onComment(
      {
        ...battle,
        comments: Math.max(1, safeNumber(battle.comments)),
      },
      activeSide,
    );
  };

  useEffect(() => {
    setGiftTrayOpen(false);
    setCommentsOpen(false);
  }, [activeSide, battle.id, isActive]);

  useEffect(() => {
    setCountdownNow(Date.now());

    if (!isActive) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      setCountdownNow(Date.now());
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [battle.createdAt, battle.id, isActive]);

  const resetSideSwipe = useCallback(() => {
    swipeGestureRef.current = {
      active: false,
      horizontal: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      deltaX: 0,
      deltaY: 0,
      startTime: 0,
    };
    setSwipeActive(false);
    setSwipeOffset(0);
  }, []);

  const switchSide = useCallback(
    (nextSide) => {
      const normalizedSide = nextSide === "B" ? "B" : "A";
      if (normalizedSide !== activeSide) {
        onChooseSide(battle.id, normalizedSide);
      }
    },
    [activeSide, battle.id, onChooseSide],
  );

  const handleSidePointerDown = useCallback(
    (event) => {
      if (!isActive || isTalyV2SwipeInteractiveTarget(event.target)) {
        resetSideSwipe();
        return;
      }

      if (event.pointerType === "mouse" && event.button !== 0) {
        resetSideSwipe();
        return;
      }

      swipeGestureRef.current = {
        active: true,
        horizontal: false,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        deltaX: 0,
        deltaY: 0,
        startTime: event.timeStamp || (typeof performance !== "undefined" ? performance.now() : Date.now()),
      };

      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {}
    },
    [isActive, resetSideSwipe],
  );

  const handleSidePointerMove = useCallback(
    (event) => {
      const swipeState = swipeGestureRef.current;
      if (!swipeState.active || swipeState.pointerId !== event.pointerId) {
        return;
      }

      swipeState.deltaX = event.clientX - swipeState.startX;
      swipeState.deltaY = event.clientY - swipeState.startY;

      if (
        !swipeState.horizontal &&
        Math.abs(swipeState.deltaX) > 8 &&
        Math.abs(swipeState.deltaX) > Math.abs(swipeState.deltaY) * 0.72
      ) {
        swipeState.horizontal = true;
        setSwipeActive(true);
      }

      if (!swipeState.horizontal) {
        return;
      }

      if (event.cancelable !== false) {
        event.preventDefault();
      }

      const blockedLeft = activeSide === "B" && swipeState.deltaX < 0;
      const blockedRight = activeSide === "A" && swipeState.deltaX > 0;
      const resistance = blockedLeft || blockedRight ? 0.32 : 1;
      const nextOffset = Math.max(-76, Math.min(76, swipeState.deltaX * resistance));
      setSwipeOffset(nextOffset);
    },
    [activeSide],
  );

  const handleSidePointerUp = useCallback(
    (event) => {
      const swipeState = swipeGestureRef.current;
      if (!swipeState.active || swipeState.pointerId !== event.pointerId) {
        return;
      }

      const swipeDistance = swipeState.deltaX;
      const verticalDistance = Math.abs(swipeState.deltaY);
      const elapsedMs = Math.max(
        1,
        (event.timeStamp || (typeof performance !== "undefined" ? performance.now() : Date.now())) -
          (swipeState.startTime || 0),
      );
      const horizontalVelocity = Math.abs(swipeDistance) / elapsedMs;
      const isHorizontalSwipe =
        swipeState.horizontal &&
        Math.abs(swipeDistance) > verticalDistance * 0.72 + 4 &&
        (Math.abs(swipeDistance) >= SIDE_SWIPE_MIN_DISTANCE ||
          (Math.abs(swipeDistance) >= SIDE_SWIPE_FAST_DISTANCE &&
            horizontalVelocity >= SIDE_SWIPE_FAST_VELOCITY));

      if (swipeState.horizontal && event.cancelable !== false) {
        event.preventDefault();
      }

      resetSideSwipe();

      if (!isHorizontalSwipe) {
        return;
      }

      suppressSwipeClickRef.current = true;
      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          suppressSwipeClickRef.current = false;
        }, 0);
      }

      switchSide(swipeDistance < 0 ? "B" : "A");
    },
    [resetSideSwipe, switchSide],
  );

  const handleSideClickCapture = useCallback((event) => {
    if (!suppressSwipeClickRef.current) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    suppressSwipeClickRef.current = false;
  }, []);

  return (
    <article
      className="taly-v2-card"
      data-active={isActive ? "true" : "false"}
      data-battle-card-id={battle.id}
      data-side={activeSide}
      data-swipe-active={swipeActive ? "true" : "false"}
      onClickCapture={handleSideClickCapture}
      onPointerCancel={resetSideSwipe}
      onPointerDown={handleSidePointerDown}
      onPointerMove={handleSidePointerMove}
      onPointerUp={handleSidePointerUp}
      style={swipeStyle}
    >
      <TalyV2Video
        battle={battle}
        contender={contender}
        isActive={isActive}
        shouldLoadPoster={shouldLoadPoster}
        shouldPrime={shouldPrime}
        soundOn={soundOn}
        onSoundChange={onSoundChange}
      />

      <div className="taly-v2-gradient-top" aria-hidden="true" />
      <div className="taly-v2-gradient-bottom" aria-hidden="true" />

      <SharedTalyHeader
        shellClassName="taly-v2-shared-header-shell taly-live-shared-header-shell"
        menuOpen={navMenuOpen}
        menuControls="taly-v2-primary-menu"
        onMenuClick={() => onHeaderAction("menu", battle, activeSide)}
        menuFlyout={navMenuOpen ? (
          <PrimaryNavMenu onClose={() => onHeaderAction("menu", battle, activeSide)} />
        ) : null}
        searchOpen={searchOpen}
        onSearchClick={() => onHeaderAction("search", battle, activeSide)}
        onAiClick={() => onHeaderAction("ai", battle, activeSide)}
        profileOpen={accountMenuOpen}
        profileLabel={account?.authenticated ? "Profile" : "Guest menu"}
        onProfileClick={() => onHeaderAction("account", battle, activeSide)}
        profileAvatar={<AccountAvatar account={account} videoButton />}
        headerItems={account?.authenticated ? PUBLIC_HEADER_ITEMS_LOGGED_IN : PUBLIC_HEADER_ITEMS_LOGGED_OUT}
      />

      <aside className="taly-v2-actions" aria-label="Battle actions">
        <button
          type="button"
          className="taly-v2-action-avatar"
          onClick={() => onHeaderAction("profile", battle, activeSide)}
          aria-label={`Open ${contender.creator} profile`}
        >
          <Avatar contender={contender} account={account} videoButton />
        </button>
        <button type="button" onClick={() => onVote(battle, activeSide)} aria-label={`Vote for ${contender.creator}`}>
          <Heart size={23} fill={localVote === activeSide ? "currentColor" : "none"} aria-hidden="true" />
          <span>{formatCompactNumber(activeVotes)}</span>
        </button>
        <button
          type="button"
          onClick={handleCommentToggle}
          aria-label="Open comments"
          aria-expanded={commentsOpen}
        >
          <MessageCircle size={22} aria-hidden="true" />
          <span>{formatCompactNumber(battle.comments)}</span>
        </button>
        <button
          type="button"
          onClick={handleGiftToggle}
          aria-label={`Send gift to ${contender.creator}`}
          aria-expanded={giftTrayOpen}
        >
          <Gift size={21} aria-hidden="true" />
          <span>{formatCompactNumber(battle.gifts)}</span>
        </button>
        <button type="button" onClick={() => onSave(battle)} aria-label={isSaved ? "Unsave battle" : "Save battle"}>
          <Bookmark size={21} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
          <span>{isSaved ? "1" : "0"}</span>
        </button>
        <button type="button" onClick={() => onShare(battle, activeSide)} aria-label="Share battle">
          <Share2 size={21} aria-hidden="true" />
          <span>{formatCompactNumber(battle.shares)}</span>
        </button>
        <button type="button" onClick={() => onTag(battle)} aria-label="Hashtags">
          <Hash size={22} aria-hidden="true" />
          <span>{formatCompactNumber(battle.hashtags.length)}</span>
        </button>
      </aside>

      {giftTrayOpen ? (
        <div className="taly-v2-gift-tray" data-taly-v2-swipe-ignore="true" role="menu" aria-label={`Gifts for ${contender.creator}`}>
          <div className="taly-v2-gift-head">
            <strong>Send gift</strong>
            <span>Coins sent instantly</span>
            <span>Support creators with coins</span>
            <span>Estimated earnings update over time</span>
          </div>
          <div className="taly-v2-gift-list">
            {TALY_V2_GIFT_OPTIONS.map((giftOption) => (
              <button
                key={giftOption.id}
                type="button"
                className={`taly-v2-gift-option gift-option-${giftOption.id}`}
                onClick={() => handleGiftOption(giftOption)}
                role="menuitem"
                aria-label={`Send ${giftOption.label} gift to ${contender.creator}`}
              >
                <img alt="" src={giftOption.iconSrc} />
                <span>{formatCompactNumber(giftOption.coins)} coins</span>
              </button>
            ))}
          </div>
          <div className="taly-v2-gift-foot">
            <span>Balance 0 coins</span>
            <span>Recipient: {contender.creator}</span>
          </div>
        </div>
      ) : null}

      {commentsOpen ? (
        <div className="taly-v2-comments-panel" data-taly-v2-swipe-ignore="true" role="dialog" aria-label={`Comments on ${contender.creator}`}>
          <div className="taly-v2-comments-head">
            <div>
              <strong>Comments</strong>
              <span>Comment on {contender.creator}</span>
            </div>
            <button type="button" onClick={() => setCommentsOpen(false)}>
              Close
            </button>
          </div>
          <div className="taly-v2-comment-composer">
            <div className="taly-v2-comment-author">
              <Avatar contender={contender} account={account} videoButton />
              <div>
                <strong>{contender.creator}</strong>
                <span>{contender.creatorHandle || contender.clipTitle}</span>
              </div>
            </div>
            <textarea
              value={commentDraft}
              onChange={(event) => setCommentDraft(event.target.value.slice(0, 220))}
              placeholder={`Comment on ${contender.creator}`}
              maxLength={220}
            />
            <div className="taly-v2-comment-actions">
              <span>{commentDraft.trim().length}/220</span>
              <button type="button" disabled={!commentDraft.trim()} onClick={handleCommentPost}>
                Post
              </button>
            </div>
          </div>
          <div className="taly-v2-comment-empty">
            <strong>No comments yet</strong>
            <span>Start the conversation and let the battle momentum build from here.</span>
          </div>
          <p className="taly-v2-comment-meta">Live room · {formatCompactNumber(totalVotes)} votes</p>
        </div>
      ) : null}

      <section className="taly-v2-vote-dock" aria-label="Vote in this battle">
        <p className="taly-v2-countdown">Ends in {countdownLabel}</p>
        <div className="taly-v2-vote-buttons">
          <button
            className={localVote === "A" ? "is-active" : ""}
            type="button"
            onClick={handleVoteA}
            aria-pressed={localVote === "A"}
            aria-label={`Vote for ${battle.contenderA.creator}`}
          >
            <Avatar contender={battle.contenderA} account={account} videoButton />
            <span>Vote</span>
          </button>
          <button
            className={localVote === "B" ? "is-active" : ""}
            type="button"
            onClick={handleVoteB}
            aria-pressed={localVote === "B"}
            aria-label={`Vote for ${battle.contenderB.creator}`}
          >
            <Avatar contender={battle.contenderB} account={account} videoButton />
            <span>Vote</span>
          </button>
        </div>
        <div className="taly-v2-vote-meter" aria-label={`${votePercentA}% for ${battle.contenderA.creator}, ${votePercentB}% for ${battle.contenderB.creator}`}>
          <span className="taly-v2-vote-meter-a" style={{ width: `${votePercentA}%` }}>
            <strong>{votePercentA}%</strong>
          </span>
          <span className="taly-v2-vote-meter-b" style={{ width: `${votePercentB}%` }}>
            <strong>{votePercentB}%</strong>
          </span>
        </div>
      </section>

    </article>
  );
}

function FeedState({ error, loading, onReload, header = null }) {
  return (
    <>
      {header}
      <main className="taly-v2-state">
        <a className="taly-v2-logo" href="/battles" aria-label="TALY home">
          <img alt="" src="/brand/taly-auth-icon.png" />
          <span>TALY</span>
        </a>
        <section>
          <Zap size={34} aria-hidden="true" />
          <h1>{loading ? "Loading battles" : "TALY is warming up"}</h1>
          <p>
            {loading
              ? "Opening the live feed and checking for launch-ready battles."
              : error || "The public feed is reachable, but no launch-ready battles came back yet."}
          </p>
          <div className="taly-v2-state-actions">
            <button type="button" onClick={onReload}>
              <RefreshCw size={17} aria-hidden="true" />
              Retry
            </button>
            <ReportBugButton source="feed-error" context="TALY V2 feed" />
          </div>
        </section>
      </main>
    </>
  );
}

function Toast({ message }) {
  if (!message) {
    return null;
  }

  return (
    <div className="taly-v2-toast" role="status">
      {message}
    </div>
  );
}

function AccountMenuItem({ icon: Icon, label, href = "", onClick, tone = "default" }) {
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

function AccountMenu({ account, open, onClose, onSignOut }) {
  if (!open) {
    return null;
  }

  const menuGroups = account.authenticated ? PUBLIC_AUTHENTICATED_ACCOUNT_MENU : PUBLIC_GUEST_ACCOUNT_MENU;

  return (
    <div className="taly-v2-account-menu-backdrop" role="presentation" onClick={onClose}>
      <section
        className="taly-v2-account-menu"
        data-taly-v2-swipe-ignore="true"
        role="menu"
        aria-label={account.authenticated ? "Profile menu" : "Guest profile menu"}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={`taly-v2-account-menu-top ${account.authenticated ? "" : "is-guest"}`}>
          <AccountAvatar account={account} size="md" />
          <div>
            <h2>{account.authenticated ? account.displayName : "TALY"}</h2>
            <p>{account.authenticated ? account.handle || account.email : "Sign in to personalize your experience"}</p>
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
                <AccountMenuItem
                  key={item.label}
                  icon={item.icon}
                  label={item.label}
                  href={item.href}
                  onClick={(event) => {
                    if (item.action === "bug-report") {
                      event.preventDefault();
                      openBugReportFlow({ source: "profile-menu", context: "TALY V2 profile menu" });
                    }
                    onClose();
                  }}
                />
              ))}
            </div>
          </div>
        ))}

        {account.authenticated ? (
          <div className="taly-v2-account-menu-group">
            <AccountMenuItem icon={LogOut} label="Log out" tone="danger" onClick={onSignOut} />
          </div>
        ) : null}
      </section>
    </div>
  );
}

function PrimaryNavMenu({ onClose }) {
  return (
    <div id="taly-v2-primary-menu" className="header-flyout header-flyout-menu taly-v2-primary-menu" data-taly-v2-swipe-ignore="true" role="menu" aria-label="Page menu">
      <p className="flyout-label">Pages</p>
      {PUBLIC_PRIMARY_MENU_GROUPS.map((group) => (
        <div key={group.title} className="flyout-group">
          <p className="flyout-label">{group.title}</p>
          <div className="flyout-menu-list">
            {group.items.map((item) => {
              const Icon = item.icon;
              const content = (
                <>
                  <span className="home-menu-icon">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span>{item.label}</span>
                </>
              );
              if (item.action === "bug-report") {
                return (
                  <button
                    key={item.label}
                    type="button"
                    className="flyout-menu-item"
                    role="menuitem"
                    onClick={() => {
                      openBugReportFlow({ source: "help-menu", context: "TALY V2 menu" });
                      onClose();
                    }}
                  >
                    {content}
                  </button>
                );
              }
              return (
                <a key={item.label} className="flyout-menu-item" href={item.href} role="menuitem" onClick={onClose}>
                  {content}
                </a>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function ProfileSheet({ account, battle, contender, onClose }) {
  if (!battle || !contender) {
    return null;
  }

  return (
    <div className="taly-v2-profile-sheet" role="dialog" aria-modal="true" aria-label={`${contender.creator} profile`}>
      <div className="taly-v2-profile-panel">
        <button type="button" className="taly-v2-profile-close" onClick={onClose} aria-label="Close profile">
          <ChevronDown size={20} aria-hidden="true" />
        </button>
        <Avatar contender={contender} account={account} />
        <div className="taly-v2-profile-heading">
          <h2>{contender.creator}</h2>
          <p>{contender.creatorHandle || contender.clipTitle}</p>
        </div>
        <dl>
          <div>
            <dt>Current battle</dt>
            <dd>{battle.title}</dd>
          </div>
          <div>
            <dt>Clip</dt>
            <dd>{contender.clipTitle}</dd>
          </div>
          <div>
            <dt>Category</dt>
            <dd>{battle.battleRound || battle.hashtags[0] || "Battle"}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function LegalPage({ title, header = null }) {
  return (
    <>
      {header}
      <main className="taly-v2-legal">
        <section>
          <ShieldCheck size={32} aria-hidden="true" />
          <h1>{title}</h1>
          <p>
            TALY is built for creator-owned uploads, public voting, moderation review, copyright takedown handling,
            privacy requests, and automated queue matching.
          </p>
          <div className="taly-v2-legal-grid">
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
            <a href="/dmca">DMCA</a>
            <a href="/community-guidelines">Guidelines</a>
            <a href="/creator-studio">Creator Studio</a>
            <a href="/legacy">Legacy App</a>
          </div>
        </section>
      </main>
    </>
  );
}

function TermsPage({ header = null }) {
  return (
    <main className="taly-v2-terms-page">
      {header}

      <div className="taly-v2-terms-shell">
        <section className="taly-v2-terms-hero" aria-labelledby="taly-terms-title">
          <p className="taly-v2-terms-eyebrow">Legal</p>
          <h1 id="taly-terms-title">Terms of Service</h1>
          <p className="taly-v2-terms-intro">{TALY_TERMS_INTRO}</p>
          <p className="taly-v2-terms-updated">Last Updated: {TALY_TERMS_LAST_UPDATED}</p>
        </section>

        <div className="taly-v2-terms-layout">
          <aside className="taly-v2-terms-sidebar" aria-label="Terms navigation">
            <div className="taly-v2-terms-sidebar-card">
              <p className="taly-v2-terms-sidebar-label">On this page</p>
              <nav className="taly-v2-terms-nav">
                {TALY_TERMS_SECTIONS.map((section) => (
                  <a key={section.id} href={`#terms-${section.id}`} className="taly-v2-terms-nav-link">
                    <span>{section.number}</span>
                    <span>{section.title}</span>
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          <article className="taly-v2-terms-content">
            {TALY_TERMS_SECTIONS.map((section) => (
              <section key={section.id} id={`terms-${section.id}`} className="taly-v2-terms-section">
                <div className="taly-v2-terms-section-head">
                  <p className="taly-v2-terms-section-number">{section.number}</p>
                  <h2>{section.title}</h2>
                </div>

                <div className="taly-v2-terms-section-body">
                  {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {section.preface ? <p className="taly-v2-terms-preface">{section.preface}</p> : null}
                  {section.bullets?.length ? (
                    <ul className="taly-v2-terms-bullet-list">
                      {section.bullets.map((bullet) => (
                        <li key={bullet}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}
                  {section.links?.length ? (
                    <ul className="taly-v2-terms-link-list">
                      {section.links.map((link) => (
                        <li key={link.href}>
                          <a href={link.href}>{link.label}</a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {section.contactItems?.length ? (
                    <ul className="taly-v2-terms-link-list">
                      {section.contactItems.map((item) => (
                        <li key={item.href}>
                          <a href={item.href}>{item.label}</a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </section>
            ))}

            <footer className="taly-v2-terms-footer">
              <p>Last Updated: {TALY_TERMS_LAST_UPDATED}</p>
              <div className="taly-v2-terms-footer-links">
                <a href="/privacy">Privacy</a>
                <a href="/community-guidelines">Community Guidelines</a>
                <a href="/dmca">DMCA</a>
              </div>
            </footer>
          </article>
        </div>
      </div>

      <footer className="taly-v2-terms-production-footer">
        <div>
          <p>© 2026 TALY. All rights reserved.</p>
          <p>TALY is operated by Talix Labs LLC.</p>
        </div>
        <div className="taly-v2-terms-production-links">
          <a href="/program">Program</a>
          <a href="/policies">Policies</a>
        </div>
      </footer>
    </main>
  );
}

function CommunityGuidelinesPage({ header = null }) {
  return (
    <main className="taly-v2-terms-page">
      {header}

      <div className="taly-v2-terms-shell">
        <section className="taly-v2-terms-hero" aria-labelledby="taly-guidelines-title">
          <p className="taly-v2-terms-eyebrow">Policy</p>
          <h1 id="taly-guidelines-title">Community Guidelines</h1>
          <p className="taly-v2-terms-intro">{TALY_GUIDELINES_INTRO}</p>
          <p className="taly-v2-terms-updated">Last Updated: {TALY_GUIDELINES_LAST_UPDATED}</p>
        </section>

        <div className="taly-v2-terms-layout">
          <aside className="taly-v2-terms-sidebar" aria-label="Community guidelines navigation">
            <div className="taly-v2-terms-sidebar-card">
              <p className="taly-v2-terms-sidebar-label">On this page</p>
              <nav className="taly-v2-terms-nav">
                {TALY_GUIDELINES_SECTIONS.map((section) => (
                  <a key={section.id} href={`#guidelines-${section.id}`} className="taly-v2-terms-nav-link">
                    <span>{section.number}</span>
                    <span>{section.title}</span>
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          <article className="taly-v2-terms-content">
            {TALY_GUIDELINES_SECTIONS.map((section) => (
              <section key={section.id} id={`guidelines-${section.id}`} className="taly-v2-terms-section">
                <div className="taly-v2-terms-section-head">
                  <p className="taly-v2-terms-section-number">{section.number}</p>
                  <h2>{section.title}</h2>
                </div>

                <div className="taly-v2-terms-section-body">
                  {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {section.bullets?.length ? (
                    <ul className="taly-v2-terms-bullet-list">
                      {section.bullets.map((bullet) => (
                        <li key={bullet}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}
                  {section.followup ? <p>{section.followup}</p> : null}
                  {section.links?.length ? (
                    <ul className="taly-v2-terms-link-list">
                      {section.links.map((link) => (
                        <li key={link.href}>
                          <a href={link.href}>{link.label}</a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {section.contactItems?.length ? (
                    <ul className="taly-v2-terms-link-list">
                      {section.contactItems.map((item) => (
                        <li key={item.href}>
                          <a href={item.href}>{item.label}</a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </section>
            ))}

            <footer className="taly-v2-terms-footer">
              <p>Last Updated: {TALY_GUIDELINES_LAST_UPDATED}</p>
              <div className="taly-v2-terms-footer-links">
                <a href="/terms">Terms</a>
                <a href="/privacy">Privacy</a>
                <a href="/dmca">DMCA</a>
              </div>
            </footer>
          </article>
        </div>
      </div>

      <footer className="taly-v2-terms-production-footer">
        <div>
          <p>© 2026 TALY. All rights reserved.</p>
          <p>TALY is operated by Talix Labs LLC.</p>
        </div>
        <div className="taly-v2-terms-production-links">
          <a href="/program">Program</a>
          <a href="/policies">Policies</a>
        </div>
      </footer>
    </main>
  );
}

function CopyrightPage({ header = null }) {
  return (
    <main className="taly-v2-terms-page">
      {header}

      <div className="taly-v2-terms-shell">
        <section className="taly-v2-terms-hero" aria-labelledby="taly-copyright-title">
          <p className="taly-v2-terms-eyebrow">Copyright</p>
          <h1 id="taly-copyright-title">Copyright / DMCA Policy</h1>
          <p className="taly-v2-terms-intro">{TALY_COPYRIGHT_INTRO}</p>
          <p className="taly-v2-terms-updated">Last Updated: {TALY_COPYRIGHT_LAST_UPDATED}</p>
        </section>

        <div className="taly-v2-terms-layout">
          <aside className="taly-v2-terms-sidebar" aria-label="Copyright policy navigation">
            <div className="taly-v2-terms-sidebar-card">
              <p className="taly-v2-terms-sidebar-label">On this page</p>
              <nav className="taly-v2-terms-nav">
                {TALY_COPYRIGHT_SECTIONS.map((section) => (
                  <a key={section.id} href={`#copyright-${section.id}`} className="taly-v2-terms-nav-link">
                    <span>{section.number}</span>
                    <span>{section.title}</span>
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          <article className="taly-v2-terms-content">
            {TALY_COPYRIGHT_SECTIONS.map((section) => (
              <section key={section.id} id={`copyright-${section.id}`} className="taly-v2-terms-section">
                <div className="taly-v2-terms-section-head">
                  <p className="taly-v2-terms-section-number">{section.number}</p>
                  <h2>{section.title}</h2>
                </div>

                <div className="taly-v2-terms-section-body">
                  {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {section.bullets?.length ? (
                    <ul className="taly-v2-terms-bullet-list">
                      {section.bullets.map((bullet) => (
                        <li key={bullet}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}
                  {section.links?.length ? (
                    <ul className="taly-v2-terms-link-list">
                      {section.links.map((link) => (
                        <li key={link.href}>
                          <a href={link.href}>{link.label}</a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {section.contactItems?.length ? (
                    <ul className="taly-v2-terms-link-list">
                      {section.contactItems.map((item) => (
                        <li key={item.href}>
                          <a href={item.href}>{item.label}</a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </section>
            ))}

            <footer className="taly-v2-terms-footer">
              <p>Last Updated: {TALY_COPYRIGHT_LAST_UPDATED}</p>
              <div className="taly-v2-terms-footer-links">
                <a href="/terms">Terms</a>
                <a href="/privacy">Privacy</a>
                <a href="/community-guidelines">Community Guidelines</a>
              </div>
            </footer>
          </article>
        </div>
      </div>

      <footer className="taly-v2-terms-production-footer">
        <div>
          <p>© 2026 TALY. All rights reserved.</p>
          <p>TALY is operated by Talix Labs LLC.</p>
        </div>
        <div className="taly-v2-terms-production-links">
          <a href="/program">Program</a>
          <a href="/policies">Policies</a>
        </div>
      </footer>
    </main>
  );
}

export default function TalyV2App() {
  const feedRef = useRef(null);
  const scrollFrameRef = useRef(0);
  const searchInputRef = useRef(null);
  const aiInputRef = useRef(null);
  const [pathname, setPathname] = useState(getPathname);
  const [activeIndex, setActiveIndex] = useState(0);
  const [sideByBattle, setSideByBattle] = useState({});
  const [localVotes, setLocalVotes] = useState(readLocalVotes);
  const [savedBattles, setSavedBattles] = useState(readLocalSavedBattles);
  const [localGiftCounts, setLocalGiftCounts] = useState({});
  const [videoSoundOn, setVideoSoundOn] = useState(readVideoSoundPreference);
  const [toast, setToast] = useState("");
  const [profileSheet, setProfileSheet] = useState(null);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [account, setAccount] = useState(() => readPreviewAccountState());
  const selectedBattleId = getSelectedBattleId(pathname);
  const legalTitle = LEGAL_ROUTES.get(pathname);
  const shouldLoadBattleFeed = !legalTitle;
  const { battles, error, loading, reload } = usePublicBattles(selectedBattleId, {
    enabled: shouldLoadBattleFeed,
  });
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    if (pathname === "/guidelines") {
      window.history.replaceState({}, "", "/community-guidelines");
      setPathname("/community-guidelines");
      return;
    }

    if (pathname === "/dmca") {
      window.history.replaceState({}, "", "/copyright");
      setPathname("/copyright");
    }
  }, [pathname]);
  const searchResults = useMemo(() => {
    if (!normalizedSearchQuery) {
      return battles.slice(0, 4);
    }

    return battles
      .filter((battle) =>
        [
          battle.title,
          battle.battleRound,
          battle.contenderA.creator,
          battle.contenderA.creatorHandle,
          battle.contenderA.clipTitle,
          battle.contenderB.creator,
          battle.contenderB.creatorHandle,
          battle.contenderB.clipTitle,
          ...(battle.hashtags || []),
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearchQuery),
      )
      .slice(0, 6);
  }, [battles, normalizedSearchQuery]);

  useEffect(() => {
    preloadProfileAvatarAssets();
    markTalyReady();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.history) {
      return undefined;
    }

    const previousRestoration = window.history.scrollRestoration;
    try {
      window.history.scrollRestoration = "manual";
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    } catch {}

    return () => {
      try {
        window.history.scrollRestoration = previousRestoration;
      } catch {}
    };
  }, []);

  useEffect(() => {
    const handlePathChange = () => setPathname(getPathname());
    window.addEventListener("popstate", handlePathChange);
    window.addEventListener("hashchange", handlePathChange);

    return () => {
      window.removeEventListener("popstate", handlePathChange);
      window.removeEventListener("hashchange", handlePathChange);
    };
  }, []);

  useEffect(() => {
    persistLocalVotes(localVotes);
  }, [localVotes]);

  useEffect(() => {
    persistLocalSavedBattles(savedBattles);
  }, [savedBattles]);

  useEffect(() => {
    persistVideoSoundPreference(videoSoundOn);
  }, [videoSoundOn]);

  useEffect(() => {
    let active = true;
    let authSubscription = null;

    const refreshAccount = async () => {
      const nextAccount = await resolveAccountState();
      if (active) {
        setAccount(nextAccount);
      }
    };

    void refreshAccount();
    loadSupabaseClient()
      .then((supabase) => {
        if (!active || !supabase?.auth?.onAuthStateChange) {
          return;
        }

        const { data } = supabase.auth.onAuthStateChange(() => {
          void refreshAccount();
        });
        authSubscription = data?.subscription || null;
      })
      .catch(() => {});

    const handleStorage = (event) => {
      if ([TALY_PREVIEW_AUTH_KEY, TALY_PREVIEW_ACCOUNT_KEY, TALY_CREATOR_PROFILE_KEY].includes(event.key)) {
        void refreshAccount();
      }
    };

    window.addEventListener("storage", handleStorage);

    return () => {
      active = false;
      window.removeEventListener("storage", handleStorage);
      authSubscription?.unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!toast) {
      return undefined;
    }

    const timeout = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    setActiveIndex(0);
    feedRef.current?.scrollTo({ top: 0, behavior: "auto" });
    const frame = window.requestAnimationFrame(() => {
      setActiveIndex(0);
      feedRef.current?.scrollTo({ top: 0, behavior: "auto" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [battles.length, pathname, selectedBattleId]);

  const scrollToIndex = useCallback(
    (nextIndex) => {
      const feed = feedRef.current;
      if (!feed || battles.length === 0) {
        return;
      }

      const boundedIndex = Math.max(0, Math.min(battles.length - 1, nextIndex));
      feed.scrollTo({
        top: boundedIndex * feed.clientHeight,
        behavior: "smooth",
      });
      setActiveIndex(boundedIndex);
    },
    [battles.length],
  );

  const showToast = useCallback((message) => {
    setToast(message);
  }, []);

  const scrollToSearchMatch = useCallback(
    (query) => {
      const normalizedQuery = String(query || "").trim().toLowerCase();
      if (!normalizedQuery) {
        return;
      }

      const matchIndex = battles.findIndex((battle) => {
        const haystack = [
          battle.title,
          battle.battleRound,
          battle.contenderA.creator,
          battle.contenderA.creatorHandle,
          battle.contenderA.clipTitle,
          battle.contenderB.creator,
          battle.contenderB.creatorHandle,
          battle.contenderB.clipTitle,
          ...battle.hashtags,
        ]
          .join(" ")
          .toLowerCase();

        return haystack.includes(normalizedQuery);
      });

      if (matchIndex >= 0) {
        scrollToIndex(matchIndex);
        setToast("Battle found");
        return;
      }

      setToast("No matching battle");
    },
    [battles, scrollToIndex],
  );

  const openBattleSearch = useCallback(() => {
    setProfileSheet(null);
    setNavMenuOpen(false);
    setAccountMenuOpen(false);
    setAiOpen(false);
    setSearchOpen(true);
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  }, []);

  const closeBattleSearch = useCallback(() => {
    setSearchOpen(false);
  }, []);

  const openTalyAiPanel = useCallback(() => {
    setProfileSheet(null);
    setNavMenuOpen(false);
    setAccountMenuOpen(false);
    setSearchOpen(false);
    setAiOpen(true);
    window.requestAnimationFrame(() => {
      aiInputRef.current?.focus();
    });
  }, []);

  const closeTalyAiPanel = useCallback(() => {
    setAiOpen(false);
  }, []);

  const handleBattleSearchSubmit = useCallback(() => {
    const nextQuery = searchQuery.trim();
    if (!nextQuery) {
      searchInputRef.current?.focus();
      return;
    }

    scrollToSearchMatch(nextQuery);
    setSearchOpen(false);
  }, [scrollToSearchMatch, searchQuery]);

  const handleBattleSearchSelect = useCallback(
    (battle) => {
      const nextIndex = battles.findIndex((entry) => entry.id === battle.id);
      if (nextIndex >= 0) {
        scrollToIndex(nextIndex);
      }
      setSearchQuery(battle.title || battle.battleRound || "");
      setSearchOpen(false);
      showToast("Battle found");
    },
    [battles, scrollToIndex, showToast],
  );

  const handleScroll = useCallback(() => {
    const feed = feedRef.current;
    if (!feed || scrollFrameRef.current) {
      return;
    }

    scrollFrameRef.current = window.requestAnimationFrame(() => {
      scrollFrameRef.current = 0;
      const nextIndex = Math.max(0, Math.round(feed.scrollTop / Math.max(1, feed.clientHeight)));
      setActiveIndex((currentIndex) => (currentIndex === nextIndex ? currentIndex : nextIndex));
    });
  }, []);

  const chooseSide = useCallback((battleId, side) => {
    setSideByBattle((current) => ({
      ...current,
      [battleId]: side === "B" ? "B" : "A",
    }));
  }, []);

  const handleKeyDown = useCallback(
    (event) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const activeBattle = battles[activeIndex];
        if (activeBattle) {
          event.preventDefault();
          chooseSide(activeBattle.id, event.key === "ArrowRight" ? "B" : "A");
        }
      }
      if (event.key === "ArrowDown" || event.key === "PageDown") {
        event.preventDefault();
        scrollToIndex(activeIndex + 1);
      }
      if (event.key === "ArrowUp" || event.key === "PageUp") {
        event.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    },
    [activeIndex, battles, chooseSide, scrollToIndex],
  );

  const handleVideoSoundChange = useCallback((nextSoundOn) => {
    setVideoSoundOn(Boolean(nextSoundOn));
  }, []);

  const handleHeaderAction = useCallback(
    (action, battle, side) => {
      if (action === "menu") {
        setProfileSheet(null);
        setAccountMenuOpen(false);
        setSearchOpen(false);
        setAiOpen(false);
        setNavMenuOpen((value) => !value);
        return;
      }

      if (action === "profile") {
        const contender = side === "B" ? battle?.contenderB : battle?.contenderA;
        setProfileSheet(contender ? { battle, contender } : null);
        setNavMenuOpen(false);
        setAccountMenuOpen(false);
        setSearchOpen(false);
        setAiOpen(false);
        return;
      }

      if (action === "account") {
        setProfileSheet(null);
        setNavMenuOpen(false);
        setSearchOpen(false);
        setAiOpen(false);
        setAccountMenuOpen((value) => !value);
        return;
      }

      if (action === "ai") {
        openTalyAiPanel();
        return;
      }

      if (action === "search") {
        openBattleSearch();
      }
    },
    [openBattleSearch, openTalyAiPanel],
  );

  useEffect(() => {
    if (!searchOpen && !aiOpen && !accountMenuOpen && !navMenuOpen && !profileSheet) {
      return undefined;
    }

    const handleGlobalEscape = (event) => {
      if (event.key !== "Escape") {
        return;
      }

      setSearchOpen(false);
      setAiOpen(false);
      setAccountMenuOpen(false);
      setNavMenuOpen(false);
      setProfileSheet(null);
    };

    window.addEventListener("keydown", handleGlobalEscape);
    return () => {
      window.removeEventListener("keydown", handleGlobalEscape);
    };
  }, [accountMenuOpen, aiOpen, navMenuOpen, profileSheet, searchOpen]);

  const voteBattle = useCallback(
    async (battle, side) => {
      const normalizedSide = side === "B" ? "B" : "A";
      setLocalVotes((current) => ({
        ...current,
        [battle.id]: normalizedSide,
      }));

      try {
        const supabase = await loadSupabaseClient();
        const { data } = supabase ? await supabase.auth.getSession() : { data: null };
        const token = data?.session?.access_token || "";

        if (!token) {
          showToast("Vote saved");
          return;
        }

        const response = await fetch("/api/economy/vote", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            battleId: battle.id,
            side: normalizedSide,
          }),
        });

        if (!response.ok) {
          throw new Error(`Vote failed with ${response.status}`);
        }

        showToast("Vote locked");
      } catch {
        showToast("Vote saved");
      }
    },
    [showToast],
  );

  const shareBattle = useCallback(
    async (battle, side) => {
      const url = buildTalySiteUrl(`/battles/${encodeURIComponent(battle.id)}`, { side });
      const payload = {
        title: battle.title,
        text: `Watch ${battle.title} on TALY`,
        url,
      };

      try {
        if (typeof navigator.share === "function") {
          await navigator.share(payload);
          return;
        }

        await navigator.clipboard.writeText(url);
        showToast("Link copied");
      } catch {
        showToast("Share ready");
      }
    },
    [showToast],
  );

  const commentBattle = useCallback(
    (battle) => {
      showToast(`${formatCompactNumber(battle.comments)} comments`);
    },
    [showToast],
  );

  const giftBattle = useCallback(
    async (battle, side, giftOption = TALY_V2_GIFT_OPTIONS[0]) => {
      const contender = side === "B" ? battle.contenderB : battle.contenderA;
      const giftCoins = Math.max(1, safeNumber(giftOption.coins));
      const giftLabel = giftOption.label || "Gift";

      try {
        const supabase = await loadSupabaseClient();
        const { data } = supabase ? await supabase.auth.getSession() : { data: null };
        const token = data?.session?.access_token || "";
        const receiverId = contender.ownerUserId || contender.creatorUserId || "";

        if (!token || !receiverId) {
          showToast(!token ? "Sign in to send gifts" : "Creator gifts are not ready yet");
          return;
        }

        const response = await fetch("/api/economy/gift", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            battleId: battle.id,
            receiverId,
            coins: giftCoins,
            giftKey: giftOption.id,
            giftLabel: giftOption.label,
          }),
        });

        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload?.error || `Gift failed with ${response.status}`);
        }

        setLocalGiftCounts((current) => ({
          ...current,
          [battle.id]: safeNumber(current[battle.id]) + giftCoins,
        }));
        showToast(`${giftLabel} sent`);
      } catch (error) {
        if (/insufficient/i.test(error instanceof Error ? error.message : "")) {
          showToast("Add coins to send that gift");
          return;
        }

        showToast("Gift was not sent");
      }
    },
    [showToast],
  );

  const saveBattle = useCallback(
    (battle) => {
      setSavedBattles((current) => {
        const next = { ...current };
        if (next[battle.id]) {
          delete next[battle.id];
          showToast("Battle unsaved");
          return next;
        }

        next[battle.id] = true;
        showToast("Battle saved");
        return next;
      });
    },
    [showToast],
  );

  const copyBattleHashtags = useCallback(
    async (battle) => {
      const tags = (battle.hashtags.length > 0 ? battle.hashtags : [battle.battleRound])
        .map((tag) => `#${String(tag).replace(/^#/, "").replace(/\s+/g, "")}`)
        .filter((tag, index, list) => tag.length > 1 && list.indexOf(tag) === index);
      const tagCopy = tags.join(" ");

      try {
        await navigator.clipboard.writeText(tagCopy);
        showToast(tags.length === 1 ? "Hashtag copied" : "Hashtags copied");
      } catch {
        showToast(tagCopy);
      }
    },
    [showToast],
  );

  const handleAccountSignOut = useCallback(async () => {
    setAccountMenuOpen(false);
    setNavMenuOpen(false);
    setProfileSheet(null);

    try {
      const module = await import("./supabaseClient");
      await module.signOutSupabaseSession();
    } catch {}

    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(TALY_PREVIEW_AUTH_KEY);
        window.localStorage.removeItem(TALY_PREVIEW_ACCOUNT_KEY);
        window.localStorage.removeItem(TALY_CREATOR_PROFILE_KEY);
      } catch {}
    }

    setAccount({ ...TALY_DEFAULT_ACCOUNT_PROFILE, authenticated: false });
    showToast("Signed out");
    if (typeof window !== "undefined") {
      window.location.assign("/auth/signin");
    }
  }, [showToast]);

  const staticPublicHeader = <PublicTalyHeader account={account} onSignOut={handleAccountSignOut} />;

  if (pathname === "/terms") {
    return <TermsPage header={staticPublicHeader} />;
  }

  if (pathname === "/community-guidelines" || pathname === "/guidelines") {
    return <CommunityGuidelinesPage header={staticPublicHeader} />;
  }

  if (pathname === "/copyright" || pathname === "/dmca") {
    return <CopyrightPage header={staticPublicHeader} />;
  }

  if (legalTitle) {
    return <LegalPage title={legalTitle} header={staticPublicHeader} />;
  }

  if (battles.length === 0) {
    return <FeedState error={error} loading={loading} onReload={reload} header={staticPublicHeader} />;
  }

  return (
    <main className="taly-v2-app">
      <div
        ref={feedRef}
        className="taly-v2-feed"
        onKeyDown={handleKeyDown}
        onScroll={handleScroll}
        tabIndex={0}
        aria-label="TALY battle feed"
      >
        {battles.map((battle, index) => {
          const displayBattle = {
            ...battle,
            gifts: battle.gifts + safeNumber(localGiftCounts[battle.id]),
          };

          return (
            <BattleCard
              key={battle.id}
              account={account}
              accountMenuOpen={accountMenuOpen}
              navMenuOpen={navMenuOpen}
              searchOpen={searchOpen}
              activeIndex={activeIndex}
              battle={displayBattle}
              displayIndex={index}
              isSaved={Boolean(savedBattles[battle.id])}
              localVote={localVotes[battle.id]}
              onChooseSide={chooseSide}
              onComment={commentBattle}
              onGift={giftBattle}
              onHeaderAction={handleHeaderAction}
              onSave={saveBattle}
              onShare={shareBattle}
              onSoundChange={handleVideoSoundChange}
              onTag={copyBattleHashtags}
              onVote={voteBattle}
              side={sideByBattle[battle.id] || "A"}
              soundOn={videoSoundOn}
            />
          );
        })}
      </div>
      {searchOpen ? (
        <div className="header-search-layer" role="presentation" onMouseDown={closeBattleSearch}>
          <div
            id="shared-taly-search"
            className="header-search-popup"
            role="dialog"
            aria-label="Search TALY battles"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="header-search-popup-head">
              <div className="header-search-input-shell">
                <Search size={18} aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  className="header-search-input"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      handleBattleSearchSubmit();
                    }
                    if (event.key === "Escape") {
                      event.preventDefault();
                      closeBattleSearch();
                    }
                  }}
                  placeholder="Search battles, creators, hashtags"
                  aria-label="Search battles, creators, hashtags"
                />
              </div>
              <button type="button" className="header-search-close" onClick={closeBattleSearch} aria-label="Close search">
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="header-search-results-shell">
              <div className="header-search-section">
                <div className="header-search-section-head">
                  <span>{normalizedSearchQuery ? "Results" : "Trending battles"}</span>
                </div>
                <div className="header-search-result-list">
                  {searchResults.length > 0 ? (
                    searchResults.map((battle) => (
                      <button
                        key={battle.id}
                        type="button"
                        className="header-search-result-button"
                        onClick={() => handleBattleSearchSelect(battle)}
                      >
                        <span className="header-search-result-icon" aria-hidden="true">
                          <Zap size={16} />
                        </span>
                        <span className="header-search-result-copy">
                          <strong>{battle.title}</strong>
                          <span>
                            {battle.contenderA.creator} vs {battle.contenderB.creator}
                          </span>
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="header-search-empty compact">
                      <strong>No matching battles</strong>
                      <p>Try a creator, title, or hashtag from the live feed.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      {aiOpen ? (
        <div className="taly-v2-ai-layer" role="presentation" onMouseDown={closeTalyAiPanel}>
          <section
            className="taly-v2-ai-panel"
            role="dialog"
            aria-label="TALY AI"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="taly-v2-ai-panel-head">
              <span className="taly-v2-ai-icon" aria-hidden="true">
                <Bot size={18} />
              </span>
              <div>
                <p>TALY AI</p>
                <span>Battle support</span>
              </div>
              <button type="button" onClick={closeTalyAiPanel} aria-label="Close TALY AI">
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="taly-v2-ai-prompt-shell">
              <textarea
                ref={aiInputRef}
                value={aiPrompt}
                onChange={(event) => setAiPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    closeTalyAiPanel();
                  }
                }}
                placeholder="Ask about this battle"
                aria-label="Ask TALY AI"
                rows={3}
              />
              <button
                type="button"
                onClick={() => {
                  showToast("TALY AI is ready");
                  setAiPrompt("");
                }}
              >
                <Send size={16} aria-hidden="true" />
                <span>Ask</span>
              </button>
            </div>
            <div className="taly-v2-ai-suggestions" aria-label="TALY AI quick prompts">
              {["Improve caption", "Check readiness", "Find vote angle"].map((prompt) => (
                <button type="button" key={prompt} onClick={() => setAiPrompt(prompt)}>
                  {prompt}
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : null}
      <div className="taly-v2-jump-controls" aria-label="Feed navigation">
        <button type="button" onClick={() => scrollToIndex(activeIndex - 1)} aria-label="Previous battle">
          <ChevronUp size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => scrollToIndex(activeIndex + 1)} aria-label="Next battle">
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      </div>
      <footer className="taly-v2-bottom-nav" aria-label="Primary navigation">
        <a href="/battles" className="is-active" aria-label="Home">
          <Home size={18} aria-hidden="true" />
          <span>HOME</span>
        </a>
        <a href={account.authenticated ? "/coins" : "/auth/signin?next=%2Fcoins"} aria-label="Coins">
          <Gem size={18} aria-hidden="true" />
          <span>COINS</span>
        </a>
        <a href="/live" aria-label="Live">
          <Zap size={18} aria-hidden="true" />
          <span>LIVE</span>
        </a>
        <a
          href={account.authenticated ? "/upload-media" : "/auth/signup?next=%2Fupload-media"}
          className="taly-v2-upload-nav"
          aria-label="Upload"
        >
          <Plus size={19} aria-hidden="true" />
          <span>UPLOAD</span>
        </a>
        <a href={account.authenticated ? "/profile" : "/auth/signin?next=%2Fprofile"} aria-label="Profile">
          <AccountAvatar account={account} />
          <span>PROFILE</span>
        </a>
      </footer>
      <ProfileSheet
        account={account}
        battle={profileSheet?.battle}
        contender={profileSheet?.contender}
        onClose={() => setProfileSheet(null)}
      />
      <AccountMenu
        account={account}
        open={accountMenuOpen}
        onClose={() => setAccountMenuOpen(false)}
        onSignOut={handleAccountSignOut}
      />
      <Toast message={toast} />
    </main>
  );
}
