export type TalyAppRole = 'creator' | 'brand' | 'admin';
export type AdminAccessLevel = 'none' | 'operations' | 'finance' | 'super_admin';
export type StripeConnectStatus = 'not_connected' | 'pending' | 'active' | 'restricted';
export type BrandStatus = 'active' | 'paused' | 'suspended' | 'archived';
export type BillingStatus = 'none' | 'card_added' | 'authorized' | 'failed';
export type CreatorTier = 'starter' | 'growth' | 'elite' | 'signature';
export type MonetizationStatus = 'pending' | 'active' | 'restricted' | 'paused';
export type CampaignBillingState = 'draft' | 'awaiting_payment' | 'funded' | 'live' | 'completed' | 'archived';
export type CampaignStatus = CampaignBillingState | 'paused' | 'scheduled' | 'rejected';
export type CampaignType =
  | 'sponsored_battle'
  | 'creator_campaign'
  | 'challenge_campaign'
  | 'featured_placement';
export type ContractAcceptanceMode = 'campaign_wide' | 'per_creator';
export type PayoutType = 'flat_fee' | 'flat_fee_bonus' | 'performance_bonus';
export type BonusType = 'none' | 'flat' | 'performance';
export type SuggestedFormat =
  | 'sponsored_battle'
  | 'sponsored_creator_content'
  | 'challenge_campaign'
  | 'post_vote_cta';
export type MatchStatus =
  | 'suggested'
  | 'invited'
  | 'auto_enrolled'
  | 'accepted'
  | 'declined'
  | 'ineligible'
  | 'contract_pending';
export type SignatureStatus =
  | 'pending'
  | 'brand_approved_pending_creator'
  | 'signed'
  | 'fully_executed'
  | 'declined'
  | 'voided';
export type SubmissionStatus = 'draft' | 'submitted' | 'in_review' | 'approved' | 'rejected' | 'launched';
export type ReviewOutcome = 'pending' | 'approve' | 'review' | 'reject';
export type PayoutStatus = 'pending' | 'ready' | 'paid' | 'failed' | 'on_hold';
export type AuditActorType =
  | 'user'
  | 'brand'
  | 'creator'
  | 'admin'
  | 'system'
  | 'ai'
  | 'webhook'
  | 'system_automation';
export type PromptType = 'brand_matching_ai' | 'campaign_generation_ai' | 'content_review_ai';
export type SettingStatus = 'active' | 'inactive';
export type AutomationJobStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'on_hold';
export type BusinessVerificationStatus = 'not_started' | 'pending' | 'verified' | 'rejected' | 'not_required';
export type PayoutOnboardingStatus = 'pending' | 'ready' | 'restricted';
export type TaxOnboardingStatus = 'pending' | 'submitted' | 'verified' | 'restricted';
export type ArbitrationMode = 'arbitration' | 'court_litigation' | 'brand_configurable';
export type FraudReviewStatus = 'clear' | 'review' | 'hold';
export type CampaignContractStatus =
  | 'draft'
  | 'generated'
  | 'awaiting_brand_signature'
  | 'awaiting_creator_signature'
  | 'fully_executed'
  | 'voided'
  | 'replaced';
export type ContractTemplateJurisdictionMode = 'configurable_us' | 'state_specific' | 'international_fallback';
export type CampaignDisclosureMode =
  | 'caption_disclosure'
  | 'on_screen_label'
  | 'platform_sponsored_label'
  | 'combination';
export type ContractSignerRole = 'brand' | 'creator' | 'taly';
export type ContractSignatureType = 'clickwrap' | 'continued_use_acceptance';
export type ContractAcceptanceEventType =
  | 'generated'
  | 'viewed'
  | 'downloaded_pdf'
  | 'emailed_copy'
  | 'brand_signed'
  | 'creator_signed'
  | 'executed'
  | 'voided'
  | 'replaced';
export type CreatorAvailabilityStatus = 'available' | 'limited' | 'unavailable';
export type AssignmentMode = 'auto_invite' | 'auto_enroll' | 'manual';
export type UploadScanStatus = 'pending' | 'clean' | 'flagged' | 'failed';
export type FraudRiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type FraudCaseStatus = 'open' | 'monitoring' | 'on_hold' | 'resolved' | 'dismissed';

export interface Base44Record {
  id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface BrandDealUserFields extends Base44Record {
  appRole?: TalyAppRole;
  brandId?: string;
  creatorId?: string;
  adminAccessLevel?: AdminAccessLevel;
  legalName?: string;
  stripeConnectStatus?: StripeConnectStatus;
  countryCode?: string;
  isActive?: boolean;
  mfaEnabled?: boolean;
}

export interface BrandRecord extends Base44Record {
  brand_key: string;
  owner_user_id?: string;
  business_name: string;
  legal_business_name?: string;
  entity_type?: string;
  business_address?: string;
  address_json?: string;
  country_region?: string;
  currency?: string;
  industry?: string;
  website_url?: string;
  contact_name: string;
  contact_title?: string;
  contact_email: string;
  business_verification_status?: BusinessVerificationStatus;
  business_verification_required?: boolean;
  verification_notes?: string;
  stripe_customer_id?: string;
  billing_status?: BillingStatus;
  payment_provider?: string;
  payment_method_last4?: string;
  billing_state?: CampaignBillingState;
  fraud_review_status?: FraudReviewStatus;
  status?: BrandStatus;
}

export interface CreatorRecord extends Base44Record {
  creator_key: string;
  user_id: string;
  email: string;
  username: string;
  display_name: string;
  legal_name?: string;
  mailing_address?: string;
  bio?: string;
  avatar_url?: string;
  cover_image_url?: string;
  website_url?: string;
  category?: string;
  creator_tier?: CreatorTier;
  category_tags?: string[];
  engagement_score?: number;
  quality_score?: number;
  consistency_score?: number;
  performance_history_score?: number;
  auto_enroll_enabled?: boolean;
  monetization_status?: MonetizationStatus;
  stripe_connect_account_id?: string;
  country_code?: string;
  payout_ready?: boolean;
  tax_profile_completed?: boolean;
  payout_onboarding_status?: PayoutOnboardingStatus;
  tax_onboarding_status?: TaxOnboardingStatus;
  creator_availability_status?: CreatorAvailabilityStatus;
  status?: 'active' | 'suspended' | 'deactivated' | 'pending_review';
  is_public?: boolean;
  follower_count?: number;
  total_videos?: number;
  battle_count?: number;
  total_wins?: number;
  total_votes_received?: number;
  win_rate?: number;
  is_verified?: boolean;
  plan?: 'free' | 'pro' | 'elite';
  rank_label?: string;
  profile_url?: string;
  profile_completion_score?: number;
  is_ai_managed?: boolean;
  brand_safety_score?: number;
  content_quality_score?: number;
  last_risk_review_at?: string;
}

export interface CampaignRecord extends Base44Record {
  campaign_key: string;
  brand_id: string;
  title: string;
  product_service?: string;
  objective: string;
  campaign_type?: CampaignType;
  category: string;
  target_audience: string;
  target_audience_json?: string;
  budget_total: number;
  budget_daily?: number;
  currency_code?: string;
  budget_per_creator?: number;
  creator_count_desired?: number;
  creator_count_recommended?: number;
  recommended_creator_mix?: string[];
  start_date: string;
  end_date: string;
  auto_invite_enabled?: boolean;
  auto_enroll_enabled?: boolean;
  auto_approve_content?: boolean;
  auto_scale_enabled?: boolean;
  auto_launch_enabled?: boolean;
  creator_pool_mode?: boolean;
  creator_pool_id?: string;
  phase_strategy?: string;
  enterprise_mode?: boolean;
  brand_safety_preferences_json?: string;
  campaign_status?: CampaignStatus;
  billing_state?: CampaignBillingState;
  payment_authorization_status?: 'pending' | 'authorized' | 'failed';
  payment_authorized_at?: string;
  contract_acceptance_mode?: ContractAcceptanceMode;
  contract_template_key?: string;
  governing_law_state?: string;
  arbitration_mode?: ArbitrationMode;
  payout_rule_type?: PayoutType;
  suggested_format?: SuggestedFormat;
  deliverable_preferences?: string;
  submission_deadline?: string;
  live_window_start?: string;
  live_window_end?: string;
  disclosure_requirements?: string;
  platform_fee_summary?: string;
  bonus_rules_json?: string;
  request_fingerprint?: string;
  risk_review_status?: FraudReviewStatus;
  launch_hold_reason?: string;
  campaign_order_locked_at?: string;
  cta_text?: string;
  cta_url?: string;
  ai_generated_summary?: string;
}

export interface CampaignPhaseRecord extends Base44Record {
  campaign_id: string;
  phase_name: string;
  phase_order: number;
  budget: number;
  creator_count?: number;
  creator_tier_targets?: string[];
  performance_goals_json?: string;
  phase_status?: 'draft' | 'scheduled' | 'active' | 'live' | 'paused' | 'completed' | 'archived';
  launch_timing_mode?: 'manual' | 'auto_when_ready' | 'auto_on_date' | 'auto_after_prior_phase';
  start_date?: string;
  end_date?: string;
  performance_summary_json?: string;
}

export interface CreatorPoolRecord extends Base44Record {
  pool_name: string;
  category?: string;
  category_slug?: string;
  pool_type: 'fixed_count' | 'elite' | 'category_specific' | 'performance';
  creator_count: number;
  tier_mix_json?: string;
  estimated_budget_min?: number;
  estimated_budget_max?: number;
  eligibility_rules_json?: string;
  description: string;
  featured_label?: string;
  is_active?: boolean;
}

export interface BrandDocumentRecord extends Base44Record {
  document_key: string;
  brand_id: string;
  document_type: string;
  file_url: string;
  verification_status?: 'unverified' | 'pending' | 'verified' | 'rejected';
  review_notes?: string;
  reviewed_at?: string;
}

export interface CreatorTaxProfileRecord extends Base44Record {
  tax_profile_key: string;
  creator_id: string;
  legal_name: string;
  tax_classification?: string;
  country_code: string;
  w9_status?: 'unverified' | 'pending' | 'verified' | 'rejected';
  tax_form_reference?: string;
  last_verified_at?: string;
}

export interface ContractTemplateRecord extends Base44Record {
  template_key: string;
  version: string;
  title: string;
  jurisdiction_mode?: ContractTemplateJurisdictionMode;
  template_body_markdown: string;
  is_active?: boolean;
}

export interface CampaignOrderRecord extends Base44Record {
  order_key: string;
  campaign_id: string;
  brand_id: string;
  creator_id?: string;
  campaign_name?: string;
  deliverables_summary?: string;
  compensation_terms?: string;
  submission_deadline?: string;
  live_window_start?: string;
  live_window_end?: string;
  usage_rights?: string;
  disclosure_text?: string;
  disclosure_mode?: CampaignDisclosureMode;
  bonus_terms?: string;
  platform_fee_summary?: string;
  results_not_guaranteed_note?: string;
  order_json: string;
  locked_at?: string;
}

export interface CampaignCreatorMatchRecord extends Base44Record {
  match_key: string;
  campaign_id: string;
  phase_id?: string;
  creator_id: string;
  assignment_mode?: AssignmentMode;
  creator_pool_id?: string;
  creator_grouping_id?: string;
  match_score: number;
  match_reason: string;
  match_status?: MatchStatus;
  invited_at?: string;
  accepted_at?: string;
  declined_at?: string;
  assignment_summary_json?: string;
}

export interface CampaignContractRecord extends Base44Record {
  contract_key: string;
  campaign_id: string;
  campaign_order_id?: string;
  creator_id: string;
  brand_id: string;
  template_id?: string;
  contract_version: string;
  status?: CampaignContractStatus;
  effective_date?: string;
  rendered_contract_html?: string;
  rendered_contract_text?: string;
  rendered_contract_pdf_url?: string;
  contract_text: string;
  contract_hash: string;
  signature_status?: SignatureStatus;
  brand_acceptance_mode?: ContractAcceptanceMode;
  brand_accepted_at?: string;
  signed_name?: string;
  signed_at?: string;
  signer_ip?: string;
  signer_metadata_json?: string;
  executed_at?: string;
  replaced_by_contract_id?: string;
}

export interface ContractSignatureRecord extends Base44Record {
  signature_key: string;
  campaign_contract_id: string;
  signer_role: ContractSignerRole;
  signer_user_id?: string;
  signer_name: string;
  signer_title?: string;
  signer_email?: string;
  signature_type?: ContractSignatureType;
  signature_intent_checkbox?: boolean;
  authority_checkbox?: boolean;
  signed_at?: string;
  ip_address?: string;
  user_agent?: string;
  contract_version?: string;
  contract_hash?: string;
  audit_metadata_json?: string;
}

export interface ContractAcceptanceEventRecord {
  id?: string;
  event_key: string;
  campaign_contract_id: string;
  event_type: ContractAcceptanceEventType;
  event_metadata_json?: string;
  created_at?: string;
}

export interface CampaignDisclosureRequirementRecord extends Base44Record {
  requirement_key: string;
  campaign_id: string;
  disclosure_text: string;
  disclosure_mode?: CampaignDisclosureMode;
  disclosure_required?: boolean;
}

export interface CampaignSubmissionRecord extends Base44Record {
  submission_key: string;
  campaign_id: string;
  creator_id: string;
  video_id: string;
  campaign_contract_id?: string;
  disclosure_requirement_id?: string;
  launch_surface?: SuggestedFormat;
  submission_status?: SubmissionStatus;
  caption?: string;
  cta_text?: string;
  cta_url?: string;
  disclosure_text?: string;
  disclosure_mode?: CampaignDisclosureMode;
  disclosure_checked?: boolean;
  disclosure_confirmed_at?: string;
  disclosure_metadata_json?: string;
  upload_scan_status?: UploadScanStatus;
  upload_scan_summary?: string;
  video_content_hash?: string;
  submitted_at?: string;
  ai_review_status?: ReviewOutcome;
  ai_review_summary?: string;
  ai_flags_json?: string;
  review_hold_reason?: string;
  approved_at?: string;
  launched_at?: string;
  resubmission_count?: number;
}

export interface CampaignMetricRecord {
  id?: string;
  metric_key: string;
  campaign_id: string;
  phase_id?: string;
  creator_id: string;
  video_id?: string;
  metric_date?: string;
  impressions?: number;
  views?: number;
  clicks?: number;
  votes?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  watch_time?: number;
  spend?: number;
  engagement_rate?: number;
  ctr?: number;
  updated_at?: string;
}

export interface CampaignPayoutRecord extends Base44Record {
  payout_key: string;
  campaign_id: string;
  campaign_order_id?: string;
  campaign_contract_id?: string;
  creator_id: string;
  payout_type: PayoutType;
  payout_amount?: number;
  currency_code?: string;
  bonus_amount?: number;
  platform_fee_amount?: number;
  payout_status?: PayoutStatus;
  stripe_transfer_id?: string;
  eligibility_reason?: string;
  retry_count?: number;
  failure_reason?: string;
  compliance_hold_reason?: string;
  payout_summary_json?: string;
  metadata_json?: string;
  calculated_at?: string;
  paid_at?: string;
}

export interface SystemAuditLogRecord {
  id?: string;
  log_key: string;
  entity_type: string;
  entity_id: string;
  action_type: string;
  actor_type: AuditActorType;
  actor_id?: string;
  request_id?: string;
  risk_level?: string;
  metadata_json?: string;
  created_at?: string;
}

export interface CampaignScalingActionRecord extends Base44Record {
  campaign_id: string;
  phase_id?: string;
  action_type:
    | 'scale_up'
    | 'hold'
    | 'reduce'
    | 'reallocate'
    | 'duplicate_prepare'
    | 'phase_advance'
    | 'phase_hold'
    | 'increase_budget'
    | 'decrease_budget'
    | 'reallocate_budget'
    | 'advance_phase'
    | 'duplicate_campaign'
    | 'pause_campaign'
    | 'hold_campaign';
  action_summary: string;
  previous_budget?: number;
  new_budget?: number;
  metadata_json?: string;
  actor_type?: 'brand' | 'admin' | 'system' | 'ai' | 'system_automation';
  actor_id?: string;
}

export interface FraudSignalRecord extends Base44Record {
  signal_key: string;
  entity_type: string;
  entity_id: string;
  signal_type: string;
  risk_score: number;
  signal_metadata_json?: string;
}

export interface FraudCaseRecord extends Base44Record {
  case_key: string;
  entity_type: string;
  entity_id: string;
  risk_level: FraudRiskLevel;
  status: FraudCaseStatus;
  last_signal_type?: string;
  last_signal_score?: number;
  case_metadata_json?: string;
}

export interface AIPromptVersionRecord extends Base44Record {
  prompt_key: string;
  prompt_type: PromptType;
  version_name: string;
  prompt_text: string;
  is_active?: boolean;
}

export interface PayoutRuleRecord extends Base44Record {
  rule_key: string;
  name: string;
  payout_type: PayoutType;
  base_fee?: number;
  bonus_type?: BonusType;
  bonus_value?: number;
  minimum_threshold?: number;
  is_active?: boolean;
}

export interface CampaignPolicySettingRecord extends Base44Record {
  setting_key: string;
  setting_name: string;
  setting_value_json: string;
  status?: SettingStatus;
}

export interface AutomationJobRecord extends Base44Record {
  job_key: string;
  job_type: string;
  entity_type: string;
  entity_id: string;
  payload_json?: string;
  status?: AutomationJobStatus;
  idempotency_key: string;
  attempt_count?: number;
  last_error?: string;
  scheduled_for?: string;
  locked_at?: string;
  completed_at?: string;
}

export interface SponsoredVideoFields extends Base44Record {
  campaign_id?: string;
  campaign_submission_id?: string;
  sponsorship_status?: 'none' | 'draft' | 'in_review' | 'approved' | 'launched';
  sponsored_label?: string;
  sponsor_brand_name?: string;
  launch_surface?: SuggestedFormat;
  disclosure_text?: string;
  campaign_cta_text?: string;
  campaign_cta_url?: string;
  click_count?: number;
  watch_time?: number;
}

export interface CampaignBuilderInput {
  product_service: string;
  objective: string;
  category: string;
  target_audience: string;
  budget_total: number;
  duration_days: number;
  creator_count_desired: number;
  deliverable_preferences?: string;
}

export interface CampaignGenerationRecommendation {
  title: string;
  ai_generated_summary: string;
  creator_count_recommended: number;
  recommended_creator_mix: string[];
  recommended_budget_split: string;
  suggested_format: SuggestedFormat;
  performance_disclaimer: string;
}

export interface BrandMatchSuggestion {
  creator_id: string;
  match_score: number;
  match_reason: string;
  creator_tier?: CreatorTier;
}

export interface ContentReviewResult {
  outcome: Exclude<ReviewOutcome, 'pending'>;
  summary: string;
  flags: string[];
}

export interface CreatorBrandDealMigrationManifest {
  id: string;
  phase: number;
  description: string;
  architecture: {
    schema_source_of_truth: string[];
    backend_pattern: string;
    agent_pattern: string;
    frontend_domain_typing: string;
  };
}
