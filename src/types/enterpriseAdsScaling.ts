import type {
  AuditActorType,
  Base44Record,
  CampaignBillingState,
} from './creatorBrandDeals';

export type EnterpriseStatus = 'eligible' | 'onboarding' | 'active' | 'paused' | 'archived';
export type EnterpriseOnboardingMode =
  | 'budget_threshold'
  | 'brand_selected_advanced'
  | 'admin_enabled';
export type EnterprisePhaseStrategy = 'single_phase' | 'test_scale_dominate' | 'custom_multi_phase';
export type CreatorPoolMode = 'none' | 'recommended_pool' | 'fixed_pool' | 'dynamic_pool';
export type PlacementSeparationMode = 'paid_only_labeled' | 'strict_paid_vs_organic';
export type CampaignPhaseStatus = 'draft' | 'scheduled' | 'live' | 'paused' | 'completed' | 'archived';
export type CampaignPhaseName = 'test' | 'scaling' | 'dominant' | 'custom';
export type LaunchTimingMode =
  | 'manual'
  | 'auto_when_ready'
  | 'auto_on_date'
  | 'auto_after_prior_phase';
export type EnterpriseCreatorTierName = 'Emerging' | 'Growing' | 'Proven' | 'Elite';
export type CreatorGroupingType = 'system' | 'brand' | 'performance' | 'category';
export type CreatorPoolType = 'fixed_count' | 'elite' | 'category_specific' | 'performance';
export type ScalingActionType =
  | 'scale_up'
  | 'hold'
  | 'reduce'
  | 'reallocate'
  | 'duplicate_prepare'
  | 'phase_advance'
  | 'phase_hold';
export type DuplicationStatus = 'prepared' | 'created' | 'launched' | 'canceled';
export type ScalingRecommendationType =
  | 'scale'
  | 'hold'
  | 'reduce'
  | 'duplicate'
  | 'advance_phase'
  | 'expand_pool';
export type ScalingRecommendationStatus = 'pending' | 'accepted' | 'applied' | 'dismissed';
export type ScalingDecision = 'scale' | 'hold' | 'reduce' | 'duplicate';

export interface EnterpriseBrandRecord extends Base44Record {
  brand_id: string;
  enterprise_status?: EnterpriseStatus;
  onboarding_mode?: EnterpriseOnboardingMode;
  brand_safety_preferences_json?: string;
  primary_contact_notes?: string;
}

export interface EnterpriseCampaignRecord extends Base44Record {
  campaign_id: string;
  phase_strategy?: EnterprisePhaseStrategy;
  auto_scale_enabled?: boolean;
  creator_pool_mode?: CreatorPoolMode;
  auto_approval_enabled?: boolean;
  auto_launch_enabled?: boolean;
  audience_targeting_json?: string;
  category_targeting_json?: string;
  scaling_policy_json?: string;
  placement_separation_mode?: PlacementSeparationMode;
  billing_state?: CampaignBillingState;
}

export interface CampaignPhaseRecord extends Base44Record {
  campaign_id: string;
  phase_name: string;
  phase_order: number;
  budget: number;
  creator_count?: number;
  creator_tier_targets?: EnterpriseCreatorTierName[];
  performance_goals_json?: string;
  phase_status?: CampaignPhaseStatus;
  launch_timing_mode?: LaunchTimingMode;
  start_date?: string;
  end_date?: string;
  performance_summary_json?: string;
}

export interface CreatorTierRecord extends Base44Record {
  tier_name: EnterpriseCreatorTierName | string;
  description: string;
  min_score: number;
  max_score?: number;
  status?: 'active' | 'inactive';
  signals_json?: string;
}

export interface CreatorGroupingRecord extends Base44Record {
  group_name: string;
  category?: string;
  description: string;
  group_type?: CreatorGroupingType;
}

export interface CreatorGroupMemberRecord {
  id?: string;
  grouping_id: string;
  creator_id: string;
  assignment_reason?: string;
  added_at?: string;
}

export interface CreatorPoolRecord extends Base44Record {
  pool_name: string;
  category?: string;
  pool_type?: CreatorPoolType;
  creator_count: number;
  tier_mix_json?: string;
  estimated_budget_min?: number;
  estimated_budget_max?: number;
  eligibility_rules_json?: string;
  description: string;
  is_active?: boolean;
}

export interface CreatorPoolMemberRecord {
  id?: string;
  pool_id: string;
  creator_id: string;
  assignment_reason?: string;
  added_at?: string;
}

export interface CampaignScalingActionRecord extends Base44Record {
  campaign_id: string;
  phase_id?: string;
  action_type: ScalingActionType;
  action_summary: string;
  previous_budget?: number;
  new_budget?: number;
  metadata_json?: string;
  actor_type?: Extract<AuditActorType, 'brand' | 'admin' | 'system_automation'>;
  actor_id?: string;
}

export interface CampaignDuplicationRecord extends Base44Record {
  source_campaign_id: string;
  duplicated_campaign_id?: string;
  duplication_reason: string;
  duplication_status?: DuplicationStatus;
}

export interface AIScalingRecommendationRecord extends Base44Record {
  campaign_id: string;
  phase_id?: string;
  recommendation_type: ScalingRecommendationType;
  recommendation_summary: string;
  recommendation_status?: ScalingRecommendationStatus;
  recommendation_confidence?: number;
  metadata_json?: string;
}

export interface EnterpriseCampaignBuilderInput {
  product_service: string;
  objective: string;
  target_categories: string[];
  target_audience: string;
  budget: number;
  timeline: string;
  creator_volume: number;
  campaign_phases?: number;
  preferred_phase_strategy?: EnterprisePhaseStrategy;
  brand_safety_preferences?: string[];
  creator_tier_targets?: EnterpriseCreatorTierName[];
}

export interface EnterpriseCampaignGenerationOutput {
  campaign_summary: string;
  recommended_structure: string;
  suggested_phase_breakdown: Array<{
    phase_name: CampaignPhaseName | string;
    phase_order: number;
    recommended_budget: number;
    recommended_creator_count: number;
    creator_tier_mix: Partial<Record<EnterpriseCreatorTierName, number>>;
    performance_goal_summary: string;
  }>;
  creator_mix_by_tier: Partial<Record<EnterpriseCreatorTierName, number>>;
  budget_split_by_phase: Array<{
    phase_name: CampaignPhaseName | string;
    budget: number;
  }>;
  recommended_ad_format: string;
  disclaimer: string;
}

export interface RankedCreatorPoolSuggestion {
  pool_id?: string;
  pool_name: string;
  match_score: number;
  match_reason: string;
}

export interface RankedEnterpriseCreatorSuggestion {
  creator_id: string;
  match_score: number;
  match_reason: string;
  creator_tier?: EnterpriseCreatorTierName | string;
}

export interface CreatorMatchingAIOutput {
  ranked_creators: RankedEnterpriseCreatorSuggestion[];
  ranked_creator_pools: RankedCreatorPoolSuggestion[];
  summary: string;
}

export interface ScalingRecommendationOutput {
  decision: ScalingDecision;
  recommendation_summary: string;
  estimated_budget_shift?: number;
  recommended_phase_change?: 'hold' | 'advance' | 'complete';
  suggested_creator_pool_action?: 'hold' | 'expand' | 'narrow';
  creator_ids_to_favor?: string[];
  creator_ids_to_reduce?: string[];
}

export interface EnterpriseAuditMetadata {
  event_name: string;
  source_entity: string;
  summary: string;
  metadata_json?: string;
}
