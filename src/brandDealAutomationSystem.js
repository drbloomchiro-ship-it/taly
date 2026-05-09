const promptRegistry = [
  {
    id: "prompt-campaign-generation-v3",
    prompt_type: "campaign_generation_ai",
    version_name: "Campaign Generation AI v3",
    prompt_text:
      "Generate premium TALY campaign structures from brand inputs. Return a campaign title, concise summary, creator count recommendation, creator tier recommendation, per-creator budget suggestion, duration guidance, and content format recommendation. Use realistic assumptions only. Do not promise reach, conversions, creator selection, approval speed, or revenue.",
  },
  {
    id: "prompt-brand-matching-v3",
    prompt_type: "brand_matching_ai",
    version_name: "Brand Matching AI v3",
    prompt_text:
      "Score and rank creators using category relevance, engagement score, audience fit, creator tier, content quality signals, brand preferences, and monetization readiness. Return ranked suggestions with a match score and concise match reason. Never guarantee outcomes or hide the basis of a recommendation.",
  },
  {
    id: "prompt-content-review-v3",
    prompt_type: "content_review_ai",
    version_name: "Content Review AI v3",
    prompt_text:
      "Review campaign submissions for campaign fit, prohibited or unsafe content, misleading claims, restricted category issues, disclosure gaps, and low-quality or broken media. Return approve, review, or reject with concise neutral summaries and policy flags. Never permanently remove content automatically.",
  },
];

export const creatorBrandAutomationRoleCards = [
  {
    id: "brand",
    title: "Brand",
    copy: "Create campaigns, review creator matches, set approval modes, authorize budget, and track campaign performance.",
  },
  {
    id: "creator",
    title: "Creator",
    copy: "Review invites, opt into auto-enroll, sign contracts, upload sponsored content, track performance, and monitor payouts.",
  },
  {
    id: "ops",
    title: "Operations",
    copy: "Review flagged campaigns, support payouts, update AI systems, and step in only when a campaign needs human follow-up.",
  },
  {
    id: "system",
    title: "Automated system",
    copy: "Run matching, agreements, review, launch timing, reporting, and payout routing automatically wherever possible.",
  },
];

export const creatorBrandAutomationModels = [
  {
    name: "brands",
    fields: ["id", "business_name", "contact_name", "contact_email", "stripe_customer_id", "created_at", "status"],
  },
  {
    name: "creators",
    fields: [
      "id",
      "user_id",
      "creator_tier",
      "category_tags",
      "engagement_score",
      "auto_enroll_enabled",
      "monetization_status",
      "stripe_connect_account_id",
      "created_at",
      "status",
    ],
  },
  {
    name: "campaigns",
    fields: [
      "id",
      "brand_id",
      "title",
      "objective",
      "category",
      "target_audience",
      "budget_total",
      "budget_per_creator",
      "start_date",
      "end_date",
      "auto_invite_enabled",
      "auto_approve_content",
      "campaign_status",
      "ai_generated_summary",
      "created_at",
    ],
  },
  {
    name: "campaign_creator_matches",
    fields: ["id", "campaign_id", "creator_id", "match_score", "match_reason", "match_status", "invited_at", "accepted_at"],
  },
  {
    name: "campaign_contracts",
    fields: [
      "id",
      "campaign_id",
      "creator_id",
      "brand_id",
      "contract_version",
      "contract_text",
      "contract_hash",
      "signature_status",
      "signed_name",
      "signed_at",
      "signer_ip",
      "created_at",
    ],
  },
  {
    name: "campaign_submissions",
    fields: [
      "id",
      "campaign_id",
      "creator_id",
      "video_id",
      "submission_status",
      "submitted_at",
      "ai_review_status",
      "ai_review_summary",
      "ai_flags_json",
      "approved_at",
      "launched_at",
    ],
  },
  {
    name: "campaign_metrics",
    fields: [
      "id",
      "campaign_id",
      "creator_id",
      "impressions",
      "views",
      "clicks",
      "votes",
      "likes",
      "comments",
      "shares",
      "watch_time",
      "engagement_rate",
      "updated_at",
    ],
  },
  {
    name: "campaign_payouts",
    fields: [
      "id",
      "campaign_id",
      "creator_id",
      "payout_type",
      "payout_amount",
      "payout_status",
      "stripe_transfer_id",
      "calculated_at",
      "paid_at",
    ],
  },
  {
    name: "system_audit_logs",
    fields: ["id", "entity_type", "entity_id", "action_type", "actor_type", "actor_id", "metadata_json", "created_at"],
  },
  {
    name: "ai_prompt_versions",
    fields: ["id", "prompt_type", "version_name", "prompt_text", "is_active", "created_at"],
  },
];

export const creatorBrandAutomationMigrations = [
  {
    id: "001_brand_foundation",
    title: "001_brand_foundation",
    copy: "Create brands, campaigns, ai_prompt_versions, and system_audit_logs with indexes on brand status, campaign status, prompt type, and audit timestamps.",
  },
  {
    id: "002_creator_matching",
    title: "002_creator_matching",
    copy: "Create creators and campaign_creator_matches with indexes on creator tier, category tags, engagement score, campaign_id, creator_id, and match_status.",
  },
  {
    id: "003_contract_submission",
    title: "003_contract_submission",
    copy: "Create campaign_contracts and campaign_submissions with indexes on signature_status, submission_status, ai_review_status, and launched_at.",
  },
  {
    id: "004_metrics_payouts",
    title: "004_metrics_payouts",
    copy: "Create campaign_metrics and campaign_payouts with indexes on campaign_id, creator_id, payout_status, calculated_at, and paid_at.",
  },
  {
    id: "005_idempotency_jobs",
    title: "005_idempotency_jobs",
    copy: "Add job idempotency keys, retry counters, and event subscriptions so launch and payout jobs remain safe across retries and concurrent workloads.",
  },
];

export const creatorBrandAutomationApiGroups = [
  {
    title: "Brand APIs",
    endpoints: [
      "Function createBrandCampaign",
      "Function generateBrandCampaignPlan",
      "Function createCampaignFundingSession",
      "Function matchCampaignCreators",
      "Function aggregateCampaignMetrics",
    ],
  },
  {
    title: "Creator APIs",
    endpoints: [
      "Function signCampaignContract",
      "Function submitCampaignSubmission",
      "Function reviewCampaignSubmission",
      "Function launchCampaignSubmission",
      "Function processCampaignPayouts",
    ],
  },
  {
    title: "Automation APIs",
    endpoints: [
      "Function runBrandDealAutomationQueue",
      "AutomationJob queue entity",
      "Stripe webhook funding trigger",
      "Idempotent launch job flow",
      "Idempotent payout distribution flow",
    ],
  },
  {
    title: "Admin APIs",
    endpoints: [
      "Function listAutomationAuditLogs",
      "Function updateAutomationPromptVersion",
      "Function updatePayoutRule",
      "Function updateCampaignPolicySetting",
      "Function listFlaggedCampaignSubmissions",
    ],
  },
];

export const creatorBrandAutomationServiceCards = [
  {
    title: "Campaign planning",
    copy: "Builds AI-assisted campaign titles, summaries, creator-count recommendations, budget allocation, and format guidance.",
  },
  {
    title: "Creator matching",
    copy: "Ranks creators, explains fit, and routes eligible creators into invite or auto-enroll flows based on campaign settings.",
  },
  {
    title: "Digital agreements",
    copy: "Generates campaign-ready agreements, saves the signed version, and locks acceptance after signing.",
  },
  {
    title: "Content review",
    copy: "Runs AI review for campaign fit, disclosure, restricted-category rules, unsafe content, and low-quality submissions.",
  },
  {
    title: "Launch scheduling",
    copy: "Places approved submissions into sponsored battles, creator posts, challenge placements, and post-vote CTAs with clear labels.",
  },
  {
    title: "Creator payouts",
    copy: "Calculates flat-fee and bonus payouts, checks Stripe Connect readiness, and routes transfers safely.",
  },
  {
    title: "Performance insights",
    copy: "Refreshes campaign and creator metrics automatically so dashboards and earnings views stay current.",
  },
];

export const creatorBrandAutomationBackgroundJobs = [
  {
    id: "job-campaign-generation",
    title: "Campaign planning",
    copy: "Build AI campaign structures after brands enter campaign inputs.",
  },
  {
    id: "job-creator-matching",
    title: "Creator matching",
    copy: "Score creators, rank matches, and route eligible creators into invite or auto-enroll flows.",
  },
  {
    id: "job-contracts",
    title: "Agreement generation",
    copy: "Create and save campaign agreement records for each matched creator.",
  },
  {
    id: "job-ai-review",
    title: "Submission review",
    copy: "Run AI content review and return approve, review, or reject outcomes without deleting content automatically.",
  },
  {
    id: "job-launch",
    title: "Launch scheduling",
    copy: "Launch approved sponsored units into battle, creator post, or challenge placements.",
  },
  {
    id: "job-analytics",
    title: "Metrics refresh",
    copy: "Refresh impressions, views, clicks, votes, likes, comments, shares, watch time, and engagement rate.",
  },
  {
    id: "job-payouts",
    title: "Payout routing",
    copy: "Calculate and distribute Stripe Connect payouts automatically when eligibility and campaign conditions are satisfied.",
  },
];

export const creatorBrandAutomationBillingStates = [
  "draft",
  "awaiting_payment",
  "funded",
  "live",
  "completed",
  "archived",
];

export const creatorBrandAutomationPayoutRuleCards = [
  {
    id: "flat_fee",
    title: "Flat fee",
    copy: "Fixed creator compensation that may pay after launch or completion if campaign conditions are satisfied.",
  },
  {
    id: "flat_fee_bonus",
    title: "Flat fee + bonus",
    copy: "Guaranteed base fee with a conditional bonus based on milestone or campaign completion where applicable.",
  },
  {
    id: "performance_bonus",
    title: "Performance bonus",
    copy: "Estimated bonus layer based on campaign metrics such as views, clicks, engagement, or votes if the campaign supports those metrics.",
  },
];

export const creatorBrandAutomationLaunchSurfaces = [
  "Sponsored battle",
  "Sponsored creator post",
  "Challenge placement",
  "Optional post-vote CTA",
];

export const creatorBrandAutomationSubmissionStates = ["draft", "submitted", "in_review", "approved", "rejected", "launched"];
export const creatorBrandAutomationPayoutStates = ["pending", "ready", "paid", "failed", "on_hold"];

export const creatorBrandAutomationAdminControls = [
  "AI system updates",
  "Payout review",
  "Campaign policies",
  "Restricted category review",
  "Failed payout follow-up",
  "Flagged submission review",
  "Activity history",
];

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function safeNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseBudgetAmount(label) {
  const matches = String(label || "").match(/\$[\d,.]+/g);
  if (!matches?.length) {
    return 0;
  }
  const numeric = matches[matches.length - 1].replace(/[$,]/g, "");
  return safeNumber(numeric, 0);
}

function parseDurationDays(label) {
  const match = String(label || "").match(/(\d+)/);
  return match ? Math.max(1, safeNumber(match[1], 7)) : 7;
}

function hashString(value) {
  let hash = 5381;
  const input = String(value || "");

  for (let index = 0; index < input.length; index += 1) {
    hash = (hash * 33) ^ input.charCodeAt(index);
  }

  return `ctr_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function formatBudgetLabel(amount) {
  return `$${Math.max(0, Math.round(amount)).toLocaleString()}`;
}

function buildObjectiveLabel(goal) {
  const goalMap = {
    awareness: "Awareness",
    traffic: "Traffic",
    battle_participation: "Battle participation",
    creator_content: "Creator content",
    challenge_launch: "Challenge launch",
    conversions: "Conversions",
  };

  return goalMap[String(goal || "").trim()] || "Awareness";
}

function buildSuggestedFormat(goal) {
  const goalMap = {
    awareness: "Sponsored battle",
    traffic: "Sponsored creator post",
    battle_participation: "Sponsored battle",
    creator_content: "Creator video",
    challenge_launch: "Challenge campaign",
    conversions: "Sponsored creator post",
  };

  return goalMap[String(goal || "").trim()] || "Sponsored battle";
}

function buildTierRecommendation(perCreatorBudget) {
  if (perCreatorBudget >= 1200) {
    return ["Elite", "Premier", "Signature"];
  }
  if (perCreatorBudget >= 450) {
    return ["Growth", "Prime", "High-fit"];
  }
  return ["Starter", "Rising", "Pilot"];
}

export function createSystemAuditEntry({ entityType, entityId, actionType, actorType, actorId, metadata, createdAt }) {
  return {
    id: `audit-${hashString(`${entityType}-${entityId}-${actionType}-${createdAt || new Date().toISOString()}`)}`,
    entity_type: entityType,
    entity_id: entityId,
    action_type: actionType,
    actor_type: actorType,
    actor_id: actorId,
    metadata_json: metadata || {},
    created_at: createdAt || new Date().toISOString(),
  };
}

export function createQueueJobRecord({ type, entityId, status, actorType = "system/automation", attempts = 0, createdAt }) {
  const timestamp = createdAt || new Date().toISOString();
  return {
    id: `job-${slugify(type)}-${hashString(`${entityId}-${timestamp}`)}`,
    type,
    entityId,
    status,
    attempts,
    actorType,
    createdAt: timestamp,
    idempotencyKey: `${slugify(type)}:${entityId}`,
  };
}

export function buildCampaignGenerationAi({ promotedItem, goal, category, audienceType, budgetValue, duration, desiredCreatorCount, deliverablePreferences }) {
  const budgetTotal = parseBudgetAmount(budgetValue);
  const durationDays = parseDurationDays(duration);
  const recommendedCreatorCount = Math.max(
    3,
    Math.min(
      24,
      desiredCreatorCount
        ? safeNumber(desiredCreatorCount, 8)
        : budgetTotal >= 10000
          ? 20
          : budgetTotal >= 2500
            ? 12
            : budgetTotal >= 900
              ? 8
              : 5,
    ),
  );
  const recommendedPerCreatorBudget = recommendedCreatorCount > 0 ? Number((budgetTotal / recommendedCreatorCount).toFixed(2)) : 0;
  const format = buildSuggestedFormat(goal);
  const title = `${String(promotedItem || "Brand").trim()} ${String(category || "Creator").trim()} ${format}`;
  const summary = `${String(promotedItem || "This campaign").trim()} may perform best with a ${durationDays}-day ${format.toLowerCase()} focused on ${String(
    audienceType || "target audiences",
  ).trim().toLowerCase()} and creator outputs that match ${String(category || "the selected").trim().toLowerCase()} category behavior. Performance may vary.`;

  return {
    title,
    summary,
    recommendedCreatorCount,
    recommendedCreatorTiers: buildTierRecommendation(recommendedPerCreatorBudget),
    recommendedPerCreatorBudget,
    suggestedDuration: `${durationDays} days`,
    suggestedFormat: format,
    estimatedBudgetAllocation: {
      creatorPool: Number((budgetTotal * 0.72).toFixed(2)),
      platformOps: Number((budgetTotal * 0.18).toFixed(2)),
      contingency: Number((budgetTotal * 0.1).toFixed(2)),
    },
    objectiveLabel: buildObjectiveLabel(goal),
    deliverablePreferences: String(deliverablePreferences || "Creator-led sponsored content with clear disclosure and campaign-safe CTA fields."),
    disclaimer: "Estimated plan only. Creator matching, approvals, performance, and campaign results are not guaranteed.",
  };
}

export function buildBrandMatchReason({ creator, campaignCategory, audienceType, preferredTier }) {
  const matchesCategory = Array.isArray(creator.category_tags)
    ? creator.category_tags.includes(campaignCategory)
    : String(creator.category_tags || "").includes(campaignCategory);
  const tierLabel = creator.creator_tier || "Growth";
  const audienceNote = audienceType ? `${audienceType.toLowerCase()} audience fit` : "audience alignment";
  const tierNote = preferredTier && preferredTier !== "mixed" ? `${preferredTier} tier preference` : `${tierLabel} tier alignment`;

  if (matchesCategory) {
    return `${campaignCategory} category match, ${audienceNote}, and ${tierNote}.`;
  }

  return `${audienceNote} and ${tierNote} with cross-category campaign flexibility.`;
}

export function rankCampaignCreators({ creators, campaignCategory, audienceType, preferredTier, brandPreferences }) {
  return [...(creators || [])]
    .map((creator) => {
      const tagList = Array.isArray(creator.category_tags) ? creator.category_tags : [];
      const categoryScore = tagList.includes(campaignCategory) ? 34 : 12;
      const engagementScore = safeNumber(creator.engagement_score, 0) * 0.42;
      const tierScore =
        preferredTier && preferredTier !== "mixed"
          ? String(creator.creator_tier || "").toLowerCase() === String(preferredTier).toLowerCase()
            ? 18
            : 4
          : 11;
      const monetizationScore = String(creator.monetization_status || "").toLowerCase() === "active" ? 10 : 4;
      const autoEnrollScore = creator.auto_enroll_enabled ? 8 : 2;
      const brandPreferenceScore = brandPreferences ? 6 : 0;
      const matchScore = Number((categoryScore + engagementScore + tierScore + monetizationScore + autoEnrollScore + brandPreferenceScore).toFixed(1));

      return {
        ...creator,
        matchScore,
        matchReason: buildBrandMatchReason({ creator, campaignCategory, audienceType, preferredTier }),
      };
    })
    .sort((left, right) => right.matchScore - left.matchScore);
}

export function buildCampaignContractRecord({
  campaign,
  creator,
  brand,
  compensationLine,
  contractVersion = "brand-deal-v2",
  createdAt,
}) {
  const timestamp = createdAt || new Date().toISOString();
  const deliverables = campaign.deliverable_preferences || "1 campaign-linked sponsored video upload with disclosure metadata.";
  const contractText = [
    `Brand: ${brand.business_name}`,
    `Creator: ${creator.display_name || creator.user_id}`,
    `Campaign Title: ${campaign.title}`,
    `Deliverables: ${deliverables}`,
    "Usage Rights: Limited campaign usage rights during the active campaign period, subject to TALY platform policy and campaign settings.",
    `Compensation Terms: ${compensationLine}`,
    `Timeline / Deadline: ${campaign.start_date} through ${campaign.end_date}`,
    "Disclosure Requirements: Creator must include required sponsored disclosure metadata and any campaign-specific disclosure language where applicable.",
    "Content Compliance Rules: Content remains subject to TALY policy review, restricted category controls, and campaign compliance checks.",
    "Payout Conditions: Payouts may be released after contract acceptance, approved submission, and campaign or milestone completion if eligibility conditions are met.",
    "Termination: TALY or the brand may pause or end a campaign for policy, payment, or compliance reasons subject to applicable terms.",
    "Limitation of Guarantees: Performance, distribution, creator selection, approval speed, and results are not guaranteed.",
    "Independent Contractor: Creator participates as an independent contractor where applicable and not as an employee of TALY or the brand.",
    "Platform Policies: Campaign activity remains subject to TALY platform policies, community standards, and advertising rules.",
  ].join("\n");

  return {
    id: `contract-${campaign.id}-${creator.id}`,
    campaign_id: campaign.id,
    creator_id: creator.id,
    brand_id: brand.id,
    contract_version: contractVersion,
    contract_text: contractText,
    contract_hash: hashString(contractText),
    signature_status: "pending",
    signed_name: "",
    signed_at: "",
    signer_ip: "",
    created_at: timestamp,
  };
}

export function buildSubmissionReviewResult({ caption, cta, disclosureChecked, mediaReady, campaignCategory }) {
  const flags = [];
  const combined = `${caption || ""} ${cta || ""}`.toLowerCase();

  if (!disclosureChecked) {
    flags.push("missing_disclosure");
  }
  if (!mediaReady) {
    flags.push("missing_media");
  }
  if (/(guarantee|guaranteed|instant results|instant revenue|instant conversions)/.test(combined)) {
    flags.push("misleading_claim_risk");
  }
  if (/(drug|weapon|bet|wager|gambling|illegal)/.test(combined)) {
    flags.push("restricted_category_risk");
  }
  if (String(campaignCategory || "").toLowerCase() === "health" && /(cure|heal|treat)/.test(combined)) {
    flags.push("health_claim_risk");
  }

  if (flags.length === 0) {
    return {
      outcome: "approve",
      summary: "AI review recommends approve. Campaign fit, disclosure, and policy checks look clear in the current submission.",
      flags,
    };
  }

  if (flags.includes("restricted_category_risk") || flags.includes("health_claim_risk")) {
    return {
      outcome: "review",
      summary: "AI review recommends additional review before launch because the submission may contain restricted or higher-risk claims.",
      flags,
    };
  }

  return {
    outcome: "reject",
    summary: "AI review recommends changes before launch because the submission is missing required campaign or disclosure elements.",
    flags,
  };
}

export function createBrandDealAutomationKernel({ campaigns, creators, now }) {
  const createdAt = now || new Date().toISOString();
  const brandRows = Array.from(
    new Map(
      (campaigns || []).map((campaign) => {
        const brandId = `brand-${slugify(campaign.brand)}`;
        return [
          brandId,
          {
            id: brandId,
            business_name: campaign.brand,
            contact_name: `${campaign.brand} Marketing`,
            contact_email: "ads@talyvote.com",
            stripe_customer_id: `cus_${slugify(campaign.brand).slice(0, 14) || "brand"}`,
            created_at: createdAt,
            status: "active",
          },
        ];
      }),
    ).values(),
  );

  const creatorRows = (creators || []).map((creator, index) => ({
    id: creator.id || `creator-seed-${index + 1}`,
    user_id: creator.handle || `@creator${index + 1}`,
    display_name: creator.displayName || creator.handle || `Creator ${index + 1}`,
    creator_tier:
      safeNumber(creator.performanceScore, 0) >= 90
        ? "Elite"
        : safeNumber(creator.performanceScore, 0) >= 82
          ? "Growth"
          : "Starter",
    category_tags: Array.isArray(creator.categories) ? creator.categories : [],
    engagement_score: Number(safeNumber(creator.engagementRate, 0).toFixed(1)),
    auto_enroll_enabled: Boolean(creator.autoCampaignsOptIn),
    monetization_status: "active",
    stripe_connect_account_id: `acct_${slugify(creator.handle || creator.displayName || `creator-${index + 1}`)}`,
    created_at: createdAt,
    status: "active",
    audience_behavior: creator.audienceBehavior || "Strong creator fit",
    avatar: creator.avatar || "",
    location: creator.location || "United States",
  }));

  const campaignRows = (campaigns || []).map((campaign) => {
    const brandId = `brand-${slugify(campaign.brand)}`;
    const budgetTotal = parseBudgetAmount(campaign.budget);
    const creatorCount = budgetTotal >= 10000 ? 20 : budgetTotal >= 2500 ? 12 : budgetTotal >= 900 ? 8 : 5;
    const budgetPerCreator = creatorCount > 0 ? Number((budgetTotal / creatorCount).toFixed(2)) : 0;

    return {
      id: campaign.id,
      brand_id: brandId,
      title: campaign.title,
      objective: buildObjectiveLabel(campaign.type === "Creator Brand Deal" ? "creator_content" : "battle_participation"),
      category: campaign.category,
      target_audience: campaign.targetAudience,
      budget_total: budgetTotal,
      budget_per_creator: budgetPerCreator,
      start_date: createdAt.slice(0, 10),
      end_date: new Date(Date.now() + parseDurationDays(campaign.duration) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      auto_invite_enabled: true,
      auto_approve_content: false,
      campaign_status: String(campaign.status || "draft").toLowerCase().replace(/\s+/g, "_"),
      ai_generated_summary: campaign.nativeAdCopy || `${campaign.brand} campaign built for TALY creator activation.`,
      created_at: createdAt,
      billing_state:
        String(campaign.status || "").toLowerCase() === "active"
          ? "live"
          : String(campaign.status || "").toLowerCase() === "paused"
            ? "funded"
            : "draft",
      desired_creator_count: creatorCount,
      deliverable_preferences: "1 sponsored TALY content upload with disclosure metadata and campaign-linked CTA where applicable.",
      recommended_format: campaign.type === "Creator Brand Deal" ? "Sponsored creator post" : "Sponsored battle",
    };
  });

  return {
    brands: brandRows,
    creators: creatorRows,
    campaigns: campaignRows,
    campaign_creator_matches: [],
    campaign_contracts: [],
    campaign_submissions: [],
    campaign_metrics: [],
    campaign_payouts: [],
    system_audit_logs: [
      createSystemAuditEntry({
        entityType: "system",
        entityId: "taly-creator-brand-automation",
        actionType: "system_initialized",
        actorType: "system/automation",
        actorId: "taly-automation-core",
        metadata: {
          campaigns: campaignRows.length,
          creators: creatorRows.length,
          brands: brandRows.length,
        },
        createdAt,
      }),
    ],
    ai_prompt_versions: promptRegistry.map((prompt) => ({
      ...prompt,
      is_active: true,
      created_at: createdAt,
    })),
    queue_jobs: [],
    admin_settings: {
      restrictedCategories: ["Gambling", "Weapons", "Illegal substances"],
      payoutRules: creatorBrandAutomationPayoutRuleCards,
      policyMode: "automated_with_safe_review",
      retryPolicy: "3 automated retries before safe hold",
      launchPolicy: "approved content only",
    },
  };
}

export function buildCreatorCampaignBuckets({ assignments, currentHandle }) {
  const normalizedHandle = String(currentHandle || "").toLowerCase();
  const creatorAssignments = (assignments || []).filter(
    (assignment) => String(assignment.creatorHandle || "").toLowerCase() === normalizedHandle,
  );

  return {
    invites: creatorAssignments.filter((assignment) => assignment.status === "invited"),
    pendingSignature: creatorAssignments.filter((assignment) => assignment.status === "contract_pending"),
    pendingUpload: creatorAssignments.filter((assignment) => assignment.status === "accepted"),
    inReview: creatorAssignments.filter((assignment) => assignment.status === "submitted"),
    live: creatorAssignments.filter((assignment) => assignment.status === "live"),
    completed: creatorAssignments.filter((assignment) => assignment.status === "paid"),
  };
}
