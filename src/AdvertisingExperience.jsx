import { useEffect, useMemo, useRef, useState } from "react";
import { Upload, X } from "lucide-react";

const LEGACY_AD_ROUTES = new Set([
  "builder",
  "ai",
  "upload",
  "dashboard",
  "contract",
  "payment",
  "success",
]);

const DAILY_BUDGET_PRESETS = [10, 25, 50];
const DURATION_OPTIONS = ["3 days", "7 days", "14 days"];
const OBJECTIVE_OPTIONS = [
  { id: "awareness", label: "Awareness" },
  { id: "engagement", label: "Engagement" },
  { id: "battle_participation", label: "Battle participation" },
];
const CTA_OPTIONS = ["Learn More", "Vote Now", "Join Battle"];
const FAKE_CAMPAIGN_MARKERS = [
  "optimum",
  "finals fuel",
  "marketing lead",
  "optimum nutrition",
  "new brand",
  "nike",
  "motion lab sprint",
  "sephora",
  "night shift glam",
  "sponsored by nike",
  "sponsored by optimum nutrition",
  "sponsored by sephora",
];

function normalizeRouteKey(routeKey) {
  return LEGACY_AD_ROUTES.has(routeKey) ? routeKey : "landing";
}

function createAdsRouter(navigate) {
  return {
    toAdvertising(query = {}, replace = false) {
      navigate("landing", {
        query,
        replace,
        label: "Advertising",
      });
    },
  };
}

function parseBudgetAmount(value) {
  const match = String(value || "").match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 0;
}

function getBudgetMode(form = {}) {
  const explicitMode = String(form?.budgetMode || form?.budget_mode || "").trim().toLowerCase();
  if (["battle", "daily", "enterprise"].includes(explicitMode)) {
    return explicitMode;
  }

  const budgetLabel = String(form?.budgetValue || form?.budget || "").trim().toLowerCase();
  if (/\/\s*day|per\s+day|daily/.test(budgetLabel)) {
    return "daily";
  }

  if (/enterprise/.test(budgetLabel)) {
    return "enterprise";
  }

  return "battle";
}

function getCreativePreviewUrl(file) {
  if (!(file instanceof File)) {
    return "";
  }

  return URL.createObjectURL(file);
}

function containsFakeMarker(value) {
  const haystack = String(value || "").toLowerCase();
  return FAKE_CAMPAIGN_MARKERS.some((marker) => haystack.includes(marker));
}

function isPlaceholderCampaign(campaign) {
  return containsFakeMarker(`${campaign?.title || ""} ${campaign?.brand || ""}`);
}

function isPlaceholderCreative(creative) {
  return containsFakeMarker(`${creative?.title || ""} ${creative?.detail || ""} ${creative?.brand || ""}`);
}

function deriveRecommendation(form, aiResponse) {
  const prompt = String(aiResponse?.summary || aiResponse?.title || "").toLowerCase();
  const objective =
    String(form.goal || "").trim() ||
    (prompt.includes("awareness") ? "awareness" : prompt.includes("engage") ? "engagement" : "battle_participation");
  const budgetAmount = parseBudgetAmount(form.budgetValue || "");
  const suggestedBudget = budgetAmount || 49;
  const budgetMode = getBudgetMode(form);
  const budgetLabel = String(form.budgetValue || "").trim() || "$49 / battle";
  const audience =
    objective === "battle_participation"
      ? "Battle-ready viewers"
      : objective === "engagement"
        ? "High-intent voters"
        : "Broad TALY audience";
  const estimatedReach =
    suggestedBudget >= 50 ? "4.2K–7.5K viewers" : suggestedBudget >= 25 ? "2.1K–3.9K viewers" : "900–1.8K viewers";
  const cta = String(form.ctaLabel || "").trim() || "Learn More";
  const rationale =
    objective === "battle_participation"
      ? "Best for pushing viewers directly into active battle engagement."
      : objective === "engagement"
        ? "This setup is tuned for quicker taps and higher interaction."
        : "This setup keeps the message broad and easy to understand.";

  return {
    objective,
    objectiveLabel: objective === "awareness" ? "Awareness" : objective === "engagement" ? "Engagement" : "Battle participation",
    audience,
    suggestedBudget,
    budgetMode,
    budgetLabel,
    estimatedReach,
    cta,
    rationale,
    bullets: [
      `Recommended audience: ${audience}`,
      `Estimated reach: ${estimatedReach}`,
      `Why this works: ${rationale}`,
    ],
  };
}

function OptionPillGroup({ options, value, onSelect }) {
  return (
    <div className="flex flex-wrap gap-3">
      {options.map((option) => {
        const optionValue = typeof option === "string" ? option : option.id;
        const optionLabel = typeof option === "string" ? option : option.label;
        const active = value === optionValue;

        return (
          <button
            key={optionValue}
            type="button"
            onClick={() => onSelect(optionValue)}
            className={
              active
                ? "inline-flex min-h-[46px] items-center justify-center rounded-[16px] bg-white px-4 text-sm font-semibold text-black transition active:scale-[0.98]"
                : "inline-flex min-h-[46px] items-center justify-center rounded-[16px] border border-white/10 bg-white/6 px-4 text-sm font-medium text-white/76 transition hover:bg-white/10 active:scale-[0.98]"
            }
          >
            {optionLabel}
          </button>
        );
      })}
    </div>
  );
}

function AdvertisingCard({ className = "", children, sectionRef = null }) {
  return (
    <section
      ref={sectionRef}
      className={[
        "rounded-[28px] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,0.035),rgba(255,255,255,0.018))] p-5 sm:p-6 shadow-[0_24px_70px_rgba(0,0,0,0.22)]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </section>
  );
}

const AD_TAP_MOVE_TOLERANCE_PX = 12;
const AD_TAP_DEDUPE_MS = 900;

function getAdTouchPoint(event) {
  return event?.changedTouches?.[0] || event?.touches?.[0] || null;
}

function useReliableAdButtonAction(action, disabled = false) {
  const touchRef = useRef(null);
  const activationRef = useRef(0);

  const activate = (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (disabled) {
      return;
    }

    const now = Date.now();
    if (now - activationRef.current < AD_TAP_DEDUPE_MS) {
      return;
    }

    activationRef.current = now;
    action?.(event);
  };

  return {
    onTouchStart(event) {
      const touch = getAdTouchPoint(event);
      touchRef.current = touch
        ? {
            startX: touch.clientX,
            startY: touch.clientY,
            moved: false,
          }
        : null;
    },
    onTouchMove(event) {
      const state = touchRef.current;
      const touch = getAdTouchPoint(event);
      if (!state || !touch) {
        return;
      }

      if (
        Math.abs(touch.clientX - state.startX) > AD_TAP_MOVE_TOLERANCE_PX ||
        Math.abs(touch.clientY - state.startY) > AD_TAP_MOVE_TOLERANCE_PX
      ) {
        state.moved = true;
      }
    },
    onTouchCancel() {
      touchRef.current = null;
    },
    onTouchEnd(event) {
      const state = touchRef.current;
      const touch = getAdTouchPoint(event);
      touchRef.current = null;

      if (state?.moved) {
        return;
      }

      if (
        touch &&
        state &&
        (Math.abs(touch.clientX - state.startX) > AD_TAP_MOVE_TOLERANCE_PX ||
          Math.abs(touch.clientY - state.startY) > AD_TAP_MOVE_TOLERANCE_PX)
      ) {
        return;
      }

      activate(event);
    },
    onClick: activate,
  };
}

export default function AdvertisingExperience({
  routeKey,
  routeQuery,
  navigate,
  builder,
  contract,
  upload,
  dashboard,
  payment,
  aiModal,
  actions,
  aiInputRef,
}) {
  void aiInputRef;
  const router = createAdsRouter(navigate);
  const flowRef = useRef(null);
  const normalizedRouteKey = normalizeRouteKey(routeKey);
  const [creativePreviewUrl, setCreativePreviewUrl] = useState("");
  const [creativePreviewError, setCreativePreviewError] = useState(false);
  const [selectedExistingCreativeId, setSelectedExistingCreativeId] = useState("");
  const [showFullTerms, setShowFullTerms] = useState(false);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [verificationState, setVerificationState] = useState("idle");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [launchError, setLaunchError] = useState("");

  const form = builder.form || {};
  const budgetAmount = parseBudgetAmount(form.budgetValue || "");
  const budgetMode = getBudgetMode(form);
  const pricingTiers = Array.isArray(builder.pricingTiers) ? builder.pricingTiers : [];
  const selectedPricingTierId =
    budgetMode === "battle"
      ? pricingTiers.find((tier) => String(tier.price || "").trim() === String(form.budgetValue || "").trim())?.id || ""
      : "";
  const filteredCampaigns = useMemo(
    () => (dashboard.campaignRows || []).filter((campaign) => !isPlaceholderCampaign(campaign)),
    [dashboard.campaignRows],
  );
  const availableCreative = useMemo(
    () =>
      (dashboard.creativeEntries || []).filter(
        (creative) => !isPlaceholderCreative(creative) && Boolean(String(creative?.video || "").trim()),
      ),
    [dashboard.creativeEntries],
  );
  const selectedExistingCreative = availableCreative.find((creative) => creative.id === selectedExistingCreativeId) || null;
  const hasCreative = Boolean(upload.file || selectedExistingCreative);
  const selectedContentTitle = String(form.title || selectedExistingCreative?.title || upload.file?.name || "")
    .replace(/\.[a-z0-9]+$/i, "")
    .trim();
  const effectiveDuration = String(form.duration || "7 days").trim() || "7 days";
  const recommendationReady = hasCreative && Boolean(String(form.goal || "").trim()) && Boolean(String(form.budgetValue || "").trim());
  const recommendation = recommendationReady ? deriveRecommendation(form, aiModal.response) : null;
  const signerName = String(
    contract.brandSignature?.fullName ||
      builder.user?.full_name ||
      builder.user?.user_metadata?.full_name ||
      builder.user?.user_metadata?.name ||
      builder.user?.email ||
      "",
  ).trim();
  const canLaunch = hasCreative && Boolean(contract.brandSignature?.authorityAccepted);
  const showSummary = hasCreative;
  const summaryContentLabel = selectedContentTitle || "Selected video";
  const summaryBudgetLabel = String(form.budgetValue || "").trim() || "$49 / battle";
  const summaryDurationLabel = effectiveDuration;
  const summaryReachLabel = recommendation?.estimatedReach || "";

  useEffect(() => {
    if (normalizedRouteKey !== "landing") {
      router.toAdvertising(routeQuery, true);
    }
  }, [normalizedRouteKey, routeQuery, router]);

  useEffect(() => {
    if (!String(form.goal || "").trim()) {
      actions.fieldChange("goal", "battle_participation");
    }

    if (!String(form.budgetValue || "").trim()) {
      actions.fieldChange("budgetMode", "battle");
      actions.fieldChange("budgetValue", "$49 / battle");
    }

    if (!String(form.duration || "").trim()) {
      actions.fieldChange("duration", "7 days");
    }

    if (!String(form.ctaLabel || "").trim()) {
      actions.fieldChange("ctaLabel", "Learn More");
    }
  }, [actions, form.budgetValue, form.ctaLabel, form.duration, form.goal]);

  useEffect(() => {
    if (!upload.file) {
      if (selectedExistingCreative?.video) {
        setCreativePreviewUrl(selectedExistingCreative.video);
        setCreativePreviewError(false);
        return undefined;
      }

      setCreativePreviewUrl("");
      setCreativePreviewError(false);
      return undefined;
    }

    const nextUrl = getCreativePreviewUrl(upload.file);
    setCreativePreviewUrl(nextUrl);
    setCreativePreviewError(false);

    return () => {
      try {
        URL.revokeObjectURL(nextUrl);
      } catch {}
    };
  }, [selectedExistingCreative?.video, upload.file]);

  useEffect(() => {
    if (!selectedExistingCreative) {
      return;
    }

    if (!String(form.title || "").trim()) {
      actions.fieldChange("title", selectedExistingCreative.title || "New TALY Campaign");
    }
  }, [actions, form.title, selectedExistingCreative]);

  useEffect(() => {
    if (!showFullTerms || contract.renderedHtml || typeof actions.prepareContract !== "function") {
      return;
    }

    void actions.prepareContract();
  }, [actions, contract.renderedHtml, showFullTerms]);

  useEffect(() => {
    const sessionId = String(routeQuery?.session_id || payment?.sessionId || "").trim();
    const campaignId = String(routeQuery?.campaign_id || payment?.campaignId || "").trim();

    if (!sessionId || !campaignId) {
      return;
    }

    let active = true;

    setVerificationState("loading");
    setVerificationMessage("Verifying your live campaign launch...");

    actions
      .verifyCheckout({ sessionId, campaignId })
      .then((result) => {
        if (!active) {
          return;
        }

        if (result?.paid) {
          setVerificationState("success");
          setVerificationMessage("Campaign launched. TALY is now tracking it in production.");
          return;
        }

        setVerificationState("pending");
        setVerificationMessage("Payment is still syncing. TALY will update the campaign status as soon as Stripe confirms it.");
      })
      .catch((error) => {
        if (!active) {
          return;
        }

        setVerificationState("error");
        setVerificationMessage(error instanceof Error ? error.message : "Campaign verification is unavailable right now.");
      });

    return () => {
      active = false;
    };
  }, [actions, payment?.campaignId, payment?.sessionId, routeQuery?.campaign_id, routeQuery?.session_id]);

  const scrollToFlow = () => {
    flowRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleFieldChange = (field, value) => {
    setLaunchError("");
    actions.fieldChange(field, value);
  };

  const handleBudgetPresetSelect = (amount) => {
    setLaunchError("");
    actions.fieldChange("budgetMode", "daily");
    actions.fieldChange("budgetValue", `$${amount}/day`);
  };

  const handleCustomBudgetChange = (value) => {
    const nextValue = Math.max(0, Number(value) || 0);
    setLaunchError("");
    actions.fieldChange("budgetMode", "daily");
    actions.fieldChange("budgetValue", nextValue ? `$${nextValue}/day` : "");
  };

  const handlePricingTierSelect = (tierId) => {
    const selectedTier = pricingTiers.find((tier) => tier.id === tierId);
    if (!selectedTier) {
      return;
    }

    setLaunchError("");
    actions.fieldChange("budgetMode", "battle");
    actions.fieldChange("budgetValue", selectedTier.price);
  };

  const handleSelectExistingCreative = (creative) => {
    if (!creative) {
      return;
    }

    setLaunchError("");
    setSelectedExistingCreativeId(creative.id);

    if (!String(form.title || "").trim()) {
      actions.fieldChange("title", creative.title || "New TALY Campaign");
    }
  };

  const handleLaunch = async () => {
    setLaunchError("");
    console.info("[TALY_STRIPE_WORKFLOW]", {
      event: "button_clicked",
      buttonName: "advertising_launch_campaign",
      route: typeof window !== "undefined" ? window.location.pathname : "",
      hasCreative,
      hasSignerName: Boolean(signerName),
      acceptedAdvertisingTerms: Boolean(contract.brandSignature?.authorityAccepted),
    });

    if (!hasCreative) {
      setLaunchError("Choose a video to continue.");
      return;
    }

    if (!signerName) {
      setLaunchError("Sign in again so TALY can attach your agreement acceptance to a real account.");
      return;
    }

    if (!contract.brandSignature?.authorityAccepted) {
      setLaunchError("Confirm authority and accept the advertising terms to continue.");
      return;
    }

    try {
      if (!String(contract.brandSignature?.fullName || "").trim()) {
        actions.setContractField("brandSignature", "fullName", signerName);
      }

      if (!contract.brandSignature?.signedAt) {
        await actions.signBrandAgreement();
      }

      await actions.startCheckout();
    } catch (error) {
      setLaunchError(error instanceof Error ? error.message : "Unable to launch the campaign right now.");
    }
  };

  const startCampaignButtonHandlers = useReliableAdButtonAction(scrollToFlow);
  const advancedOptionsButtonHandlers = useReliableAdButtonAction(() =>
    setShowAdvancedOptions((current) => !current)
  );
  const viewFullTermsButtonHandlers = useReliableAdButtonAction(() => setShowFullTerms(true));
  const closeFullTermsButtonHandlers = useReliableAdButtonAction(() => setShowFullTerms(false));
  const launchCampaignButtonHandlers = useReliableAdButtonAction(() => {
    void handleLaunch();
  }, !canLaunch);

  return (
    <div className="min-h-screen bg-black text-white animate-[fadeIn_0.3s_ease]">
      <div className="advertising-page-content mx-auto w-full max-w-[1120px] px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="grid gap-5">
          <AdvertisingCard className="overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(125,211,252,0.08),transparent_28%),linear-gradient(180deg,rgba(10,14,22,0.98),rgba(5,8,14,0.98))]">
            <div className="grid gap-3">
              <div className="grid gap-3">
                <h1 className="max-w-[38rem] text-[2rem] leading-none font-semibold tracking-[-0.06em] text-white sm:text-[2.6rem]">
                  Promote on TALY
                </h1>
                <p className="max-w-[38rem] text-sm leading-7 text-white/64">
                  Launch a campaign in minutes. TALY auto-builds the setup around your content.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  {...startCampaignButtonHandlers}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[16px] border border-white/10 bg-white/6 px-4 text-sm font-medium text-white/74 transition hover:bg-white/10 hover:text-white active:scale-[0.98]"
                >
                  Start Campaign
                </button>
              </div>
            </div>
          </AdvertisingCard>

          {verificationMessage ? (
            <AdvertisingCard className={verificationState === "error" ? "border-red-400/18 bg-red-500/6" : "border-sky-300/14 bg-sky-400/6"}>
              <div className="grid gap-2">
                <strong className="text-base font-semibold text-white">
                  {verificationState === "success"
                    ? "Campaign launched"
                    : verificationState === "pending"
                      ? "Campaign syncing"
                      : verificationState === "error"
                        ? "Launch needs attention"
                        : "Verifying campaign"}
                </strong>
                <p className="text-sm leading-7 text-white/68">{verificationMessage}</p>
              </div>
            </AdvertisingCard>
          ) : null}

          <AdvertisingCard sectionRef={flowRef}>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.04fr)_minmax(320px,0.96fr)]">
              <div className="grid gap-4">
                {availableCreative.length ? (
                  <div className="grid gap-3">
                    <div className="flex flex-wrap gap-3">
                      {availableCreative.slice(0, 3).map((creative) => {
                        const active = selectedExistingCreativeId === creative.id;
                        return (
                          <button
                            key={creative.id}
                            type="button"
                            onClick={() => handleSelectExistingCreative(creative)}
                            className={
                              active
                                ? "grid min-w-[180px] flex-1 gap-2 rounded-[20px] border border-white/16 bg-white/[0.08] p-4 text-left shadow-[0_16px_40px_rgba(0,0,0,0.18)]"
                                : "grid min-w-[180px] flex-1 gap-2 rounded-[20px] border border-white/8 bg-white/[0.03] p-4 text-left transition hover:bg-white/[0.06]"
                            }
                          >
                            <span className="text-sm font-semibold text-white">{creative.title}</span>
                            <span className="text-sm leading-6 text-white/58">{creative.detail || "Use existing post"}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-2 rounded-[22px] border border-white/8 bg-white/[0.03] p-5">
                    <strong className="text-lg font-semibold text-white">Choose a video to promote</strong>
                    <p className="text-sm leading-7 text-white/60">
                      Upload a video or select existing content to keep the preview visible while you launch.
                    </p>
                  </div>
                )}

                <label className="inline-flex min-h-[56px] cursor-pointer items-center justify-center gap-2 rounded-[20px] border border-dashed border-white/14 bg-white/[0.03] px-4 text-sm font-semibold text-white transition hover:bg-white/[0.06] active:scale-[0.99]">
                  <Upload className="h-4 w-4" />
                  {availableCreative.length ? "Upload video" : "Choose a video to promote"}
                  <input type="file" accept="video/*" className="sr-only" onChange={actions.uploadFileChange} />
                </label>

                {pricingTiers.length ? (
                  <div className="grid gap-2">
                    <strong className="text-sm font-semibold text-white">Battle package</strong>
                    <OptionPillGroup
                      options={pricingTiers.map((tier) => ({
                        id: tier.id,
                        label: `${tier.label} · ${tier.price}`,
                      }))}
                      value={selectedPricingTierId}
                      onSelect={handlePricingTierSelect}
                    />
                  </div>
                ) : null}

                <div className="grid gap-2">
                  <strong className="text-sm font-semibold text-white">Daily budget</strong>
                  <OptionPillGroup
                    options={DAILY_BUDGET_PRESETS.map((amount) => `$${amount}`)}
                    value={budgetMode === "daily" && DAILY_BUDGET_PRESETS.includes(budgetAmount) ? `$${budgetAmount}` : "Custom"}
                    onSelect={(value) => {
                      const parsed = Number(String(value).replace("$", ""));
                      if (Number.isFinite(parsed) && parsed > 0) {
                        handleBudgetPresetSelect(parsed);
                      }
                    }}
                  />
                </div>

                <OptionPillGroup
                  options={DURATION_OPTIONS}
                  value={effectiveDuration}
                  onSelect={(value) => handleFieldChange("duration", value)}
                />

                {hasCreative && recommendation ? (
                  <div className="grid gap-3 rounded-[22px] border border-white/8 bg-white/[0.03] p-4">
                    <strong className="text-sm font-semibold text-white">TALY Recommendation</strong>
	                    <div className="grid gap-2 text-sm leading-7 text-white/68">
	                      <span><strong className="text-white">Objective:</strong> {recommendation.objectiveLabel}</span>
	                      <span><strong className="text-white">Budget:</strong> {recommendation.budgetLabel}</span>
                      <span><strong className="text-white">Duration:</strong> {summaryDurationLabel}</span>
                      <span><strong className="text-white">CTA:</strong> {recommendation.cta}</span>
                      <span><strong className="text-white">Estimated reach:</strong> {recommendation.estimatedReach}</span>
                      <span><strong className="text-white">Why this works:</strong> {recommendation.rationale}</span>
                    </div>
                  </div>
                ) : null}

                <button
                  type="button"
                  {...advancedOptionsButtonHandlers}
                  className="w-fit text-sm font-medium text-white/62 underline underline-offset-4 transition hover:text-white"
                >
                  Advanced options
                </button>

                {showAdvancedOptions ? (
                  <div className="grid gap-3 rounded-[22px] border border-white/8 bg-white/[0.03] p-4">
                    <div className="grid gap-2">
                      <strong className="text-sm font-semibold text-white">Objective</strong>
                      <OptionPillGroup
                        options={OBJECTIVE_OPTIONS}
                        value={String(form.goal || "battle_participation")}
                        onSelect={(value) => handleFieldChange("goal", value)}
                      />
                    </div>

                    <div className="grid gap-2">
                      <strong className="text-sm font-semibold text-white">CTA</strong>
                      <OptionPillGroup
                        options={CTA_OPTIONS}
                        value={String(form.ctaLabel || "Learn More")}
                        onSelect={(value) => handleFieldChange("ctaLabel", value)}
                      />
                    </div>

                    <label className="grid gap-2 text-sm text-white/74">
                      <span className="font-medium text-white/82">Custom daily budget ($)</span>
                      <input
                        type="number"
                        min="10"
                        value={budgetAmount || ""}
                        onChange={(event) => handleCustomBudgetChange(event.target.value)}
                        placeholder="Custom daily budget ($)"
                        className="min-h-[54px] rounded-[18px] border border-white/10 bg-white/[0.03] px-4 text-sm text-white outline-none transition placeholder:text-white/28 focus:border-white/18"
                      />
                    </label>
                  </div>
                ) : null}

                {showSummary ? (
                  <div className="grid gap-3 rounded-[22px] border border-white/8 bg-white/[0.03] p-4 text-sm leading-7 text-white/64">
                    <strong className="text-base font-semibold text-white">Summary</strong>
                    <div className="flex items-center gap-3">
                      {creativePreviewUrl ? (
                        <div className="h-16 w-12 overflow-hidden rounded-[12px] border border-white/10 bg-black">
                          <video
                            src={creativePreviewUrl}
                            className="h-full w-full object-cover"
                            muted
                            playsInline
                            preload="metadata"
                          />
                        </div>
                      ) : null}
                      <div className="grid gap-1">
                        <span><strong className="text-white">Content:</strong> {summaryContentLabel}</span>
                      </div>
                    </div>
                    <div><strong className="text-white">Budget:</strong> {summaryBudgetLabel}</div>
                    <div><strong className="text-white">Duration:</strong> {summaryDurationLabel}</div>
                    {summaryReachLabel ? <div><strong className="text-white">Estimated reach:</strong> {summaryReachLabel}</div> : null}
                  </div>
                ) : null}

                <div className="mt-3 grid gap-3 rounded-[22px] border border-white/8 bg-white/[0.03] p-5">
                  <label className="flex items-start gap-3 text-sm leading-7 text-white/86">
                    <input
                      type="checkbox"
                      checked={Boolean(contract.brandSignature?.authorityAccepted)}
                      onChange={(event) =>
                        actions.setContractCheckbox("brandSignature", "authorityAccepted", event.target.checked)
                      }
                      className="mt-1 h-5 w-5 accent-white"
                    />
                    <span>I confirm I am authorized and agree to TALY Advertising Terms.</span>
                  </label>
                  <button
                    type="button"
                    {...viewFullTermsButtonHandlers}
                    className="w-fit text-sm font-medium text-white/62 underline underline-offset-4 transition hover:text-white"
                  >
                    View full terms
                  </button>
                </div>

                <div className="hidden lg:block">
                  {launchError ? <p className="mb-3 text-sm leading-6 text-red-300">{launchError}</p> : null}
                  <button
                    type="button"
                    disabled={!canLaunch}
                    {...launchCampaignButtonHandlers}
                    className={
                      canLaunch
                        ? "inline-flex min-h-[56px] w-full items-center justify-center rounded-[18px] bg-white px-5 text-sm font-semibold text-black shadow-[0_18px_40px_rgba(255,255,255,0.08)] transition hover:opacity-90 active:scale-[0.98]"
                        : "inline-flex min-h-[56px] w-full items-center justify-center rounded-[18px] border border-white/10 bg-white/[0.08] px-5 text-sm font-semibold text-white/48 transition"
                    }
                  >
                    Launch Campaign
                  </button>
                </div>
              </div>

              <div className="grid content-start gap-4">
                {creativePreviewUrl ? (
                  <div className="overflow-hidden rounded-[24px] border border-white/10 bg-black/40 p-3">
                    <div className="relative mx-auto aspect-[9/16] min-h-[320px] w-full max-w-[380px] overflow-hidden rounded-[20px] bg-black">
                      <video
                        key={creativePreviewUrl}
                        src={creativePreviewUrl}
                        className="h-full w-full object-contain"
                        autoPlay
                        loop
                        muted
                        playsInline
                        preload="metadata"
                        onLoadedData={() => setCreativePreviewError(false)}
                        onCanPlay={() => setCreativePreviewError(false)}
                        onError={() => setCreativePreviewError(true)}
                      />
                      {creativePreviewError ? (
                        <div className="absolute inset-0 grid place-items-center bg-black/78 px-6 text-center text-sm leading-7 text-white/72">
                          Preview unavailable. Re-upload the file to continue.
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="grid min-h-[320px] place-items-center rounded-[24px] border border-white/10 bg-white/[0.03] p-6 text-center">
                    <div className="h-full w-full rounded-[20px] border border-dashed border-white/10 bg-black/20" />
                  </div>
                )}

                {filteredCampaigns.length ? (
                  <div className="grid gap-3">
                    {filteredCampaigns.slice(0, 3).map((campaign) => (
                      <div key={campaign.id} className="rounded-[24px] border border-white/8 bg-white/[0.03] p-5">
                        <div className="flex items-start justify-between gap-4">
                          <div className="grid gap-1">
                            <strong className="text-base font-semibold text-white">{campaign.title}</strong>
                            <p className="text-sm text-white/56">{campaign.status}</p>
                          </div>
                          <div className="grid gap-1 text-right text-sm text-white/58">
                            <span>Spend {campaign.budget || "$0/day"}</span>
                            <span>Views {campaign.views || 0}</span>
                            <span>Votes {campaign.votesGenerated || 0}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </AdvertisingCard>
        </div>
      </div>

      {showFullTerms ? (
        <div className="fixed inset-0 z-40 bg-black/72 backdrop-blur-sm">
          <div className="flex min-h-full items-end justify-center p-4 sm:items-center sm:p-6">
            <div className="max-h-[min(88dvh,880px)] w-full max-w-[720px] overflow-hidden rounded-[28px] border border-white/10 bg-[rgba(8,12,18,0.98)] shadow-[0_30px_120px_rgba(0,0,0,0.45)]">
              <div className="flex items-center justify-between border-b border-white/8 px-5 py-4 sm:px-6">
                <div className="grid gap-1">
                  <strong className="text-base font-semibold text-white">TALY Advertising Terms</strong>
                  <p className="text-sm text-white/52">Review the full terms without leaving your campaign flow.</p>
                </div>
                <button
                  type="button"
                  {...closeFullTermsButtonHandlers}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/6 text-white/72 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-[calc(min(88dvh,880px)-84px)] overflow-y-auto px-5 py-5 text-sm leading-7 text-white/66 sm:px-6 [-webkit-overflow-scrolling:touch]">
                {contract.renderedHtml ? (
                  <div
                    className="grid gap-4 [&_.advertising-contract-meta]:grid [&_.advertising-contract-meta]:gap-2 [&_.advertising-contract-meta_span]:text-xs [&_.advertising-contract-meta_span]:tracking-[0.14em] [&_.advertising-contract-meta_span]:text-white/40 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-white [&_h3]:tracking-[-0.02em] [&_section]:grid [&_section]:gap-2 [&_section]:pt-4"
                    dangerouslySetInnerHTML={{ __html: contract.renderedHtml }}
                  />
                ) : (
                  <p>The full advertising terms are loading.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="advertising-mobile-launch-bar fixed inset-x-0 border-t border-white/10 bg-[rgba(3,6,12,0.88)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-3 px-4 py-4 sm:px-6">
          {launchError ? <p className="text-sm leading-6 text-red-300">{launchError}</p> : null}
          <button
            type="button"
            disabled={!canLaunch}
            {...launchCampaignButtonHandlers}
            className={
              canLaunch
                ? "inline-flex min-h-[56px] items-center justify-center rounded-[18px] bg-white px-5 text-sm font-semibold text-black shadow-[0_18px_40px_rgba(255,255,255,0.08)] transition hover:opacity-90 active:scale-[0.98]"
                : "inline-flex min-h-[56px] items-center justify-center rounded-[18px] border border-white/10 bg-white/[0.08] px-5 text-sm font-semibold text-white/48 transition"
            }
          >
            Launch Campaign
          </button>
        </div>
      </div>
    </div>
  );
}
