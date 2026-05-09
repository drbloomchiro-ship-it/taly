-- TALY Ads + Contracts + Security System
-- Postgres-ready reference schema
-- Note: the live repo runtime uses Base44 entities/functions. This SQL file is the
-- relational reference model aligned to the production spec.

CREATE TYPE user_role AS ENUM ('user','creator','brand','admin');
CREATE TYPE verification_status AS ENUM ('unverified','pending','verified','rejected');
CREATE TYPE campaign_status AS ENUM ('draft','awaiting_payment','funded','scheduled','live','paused','completed','archived','rejected');
CREATE TYPE campaign_type AS ENUM ('sponsored_battle','creator_campaign','challenge_campaign','featured_placement');
CREATE TYPE phase_status AS ENUM ('draft','scheduled','active','paused','completed');
CREATE TYPE contract_status AS ENUM ('draft','generated','awaiting_brand_signature','awaiting_creator_signature','fully_executed','voided','replaced');
CREATE TYPE signature_role AS ENUM ('brand','creator','taly');
CREATE TYPE submission_status AS ENUM ('draft','submitted','in_review','approved','rejected','launched');
CREATE TYPE ai_review_status AS ENUM ('approve','review','reject');
CREATE TYPE payout_status AS ENUM ('pending','ready','paid','failed','on_hold');
CREATE TYPE payout_type AS ENUM ('flat_fee','bonus','performance_bonus','milestone');
CREATE TYPE creator_tier_name AS ENUM ('emerging','growing','proven','elite');
CREATE TYPE assignment_mode AS ENUM ('auto_invite','auto_enroll','manual');
CREATE TYPE scaling_action_type AS ENUM ('increase_budget','decrease_budget','reallocate_budget','advance_phase','duplicate_campaign','pause_campaign','hold_campaign');
CREATE TYPE audit_actor_type AS ENUM ('user','admin','system','ai','webhook');
CREATE TYPE billing_status AS ENUM ('none','card_added','authorized','failed');

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email CITEXT UNIQUE NOT NULL,
  password_hash TEXT,
  display_name TEXT,
  username CITEXT UNIQUE,
  role user_role NOT NULL DEFAULT 'user',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE creators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  legal_name TEXT,
  creator_tier creator_tier_name NOT NULL DEFAULT 'emerging',
  engagement_score NUMERIC(10,4) NOT NULL DEFAULT 0,
  quality_score NUMERIC(10,4) NOT NULL DEFAULT 0,
  consistency_score NUMERIC(10,4) NOT NULL DEFAULT 0,
  auto_enroll_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  monetization_status verification_status NOT NULL DEFAULT 'unverified',
  stripe_connect_account_id TEXT,
  payout_ready BOOLEAN NOT NULL DEFAULT FALSE,
  tax_profile_completed BOOLEAN NOT NULL DEFAULT FALSE,
  country_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_creators_tier ON creators(creator_tier);
CREATE INDEX idx_creators_scores ON creators(engagement_score DESC, quality_score DESC);

CREATE TABLE creator_categories (
  id BIGSERIAL PRIMARY KEY,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  category_slug TEXT NOT NULL,
  UNIQUE (creator_id, category_slug)
);
CREATE INDEX idx_creator_categories_slug ON creator_categories(category_slug);

CREATE TABLE brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  legal_business_name TEXT NOT NULL,
  business_display_name TEXT,
  contact_name TEXT,
  contact_email CITEXT NOT NULL,
  industry TEXT,
  website_url TEXT,
  country_code TEXT,
  address_json JSONB,
  verification_status verification_status NOT NULL DEFAULT 'unverified',
  stripe_customer_id TEXT,
  billing_status billing_status NOT NULL DEFAULT 'none',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_brands_owner ON brands(owner_user_id);

CREATE TABLE brand_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL,
  file_url TEXT NOT NULL,
  verification_status verification_status NOT NULL DEFAULT 'pending',
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  campaign_type campaign_type NOT NULL,
  category_slug TEXT,
  target_audience_json JSONB,
  budget_total_cents BIGINT NOT NULL,
  budget_daily_cents BIGINT,
  currency_code TEXT NOT NULL DEFAULT 'USD',
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ,
  status campaign_status NOT NULL DEFAULT 'draft',
  auto_scale_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  auto_invite_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  auto_approve_content BOOLEAN NOT NULL DEFAULT FALSE,
  creator_pool_mode BOOLEAN NOT NULL DEFAULT FALSE,
  ai_generated_summary TEXT,
  disclosure_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_campaigns_brand ON campaigns(brand_id);
CREATE INDEX idx_campaigns_status ON campaigns(status);
CREATE INDEX idx_campaigns_type ON campaigns(campaign_type);

CREATE TABLE campaign_phases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  phase_name TEXT NOT NULL,
  phase_order INT NOT NULL,
  budget_cents BIGINT NOT NULL,
  creator_count_target INT,
  creator_tier_targets JSONB,
  status phase_status NOT NULL DEFAULT 'draft',
  performance_goal_json JSONB,
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ,
  performance_summary_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(campaign_id, phase_order)
);
CREATE INDEX idx_campaign_phases_campaign ON campaign_phases(campaign_id);

CREATE TABLE creator_groupings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_name TEXT NOT NULL,
  category_slug TEXT,
  description TEXT,
  group_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE creator_group_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grouping_id UUID NOT NULL REFERENCES creator_groupings(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(grouping_id, creator_id)
);

CREATE TABLE creator_pools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_name TEXT NOT NULL,
  category_slug TEXT,
  pool_type TEXT NOT NULL,
  creator_count INT NOT NULL,
  tier_mix_json JSONB,
  estimated_budget_min_cents BIGINT,
  estimated_budget_max_cents BIGINT,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE creator_pool_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES creator_pools(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(pool_id, creator_id)
);

CREATE TABLE campaign_creator_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  phase_id UUID REFERENCES campaign_phases(id) ON DELETE SET NULL,
  assignment_mode assignment_mode NOT NULL,
  match_score NUMERIC(10,4) NOT NULL,
  match_reason TEXT,
  match_status TEXT NOT NULL DEFAULT 'matched',
  invited_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  declined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(campaign_id, creator_id)
);
CREATE INDEX idx_matches_campaign ON campaign_creator_matches(campaign_id, match_score DESC);

CREATE TABLE contract_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_key TEXT NOT NULL,
  version TEXT NOT NULL,
  title TEXT NOT NULL,
  template_body_markdown TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(template_key, version)
);

CREATE TABLE campaign_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  brand_id UUID NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  order_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE campaign_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  campaign_order_id UUID NOT NULL REFERENCES campaign_orders(id) ON DELETE CASCADE,
  brand_id UUID NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  template_id UUID NOT NULL REFERENCES contract_templates(id),
  contract_version TEXT NOT NULL,
  rendered_contract_html TEXT NOT NULL,
  rendered_contract_text TEXT NOT NULL,
  rendered_contract_pdf_url TEXT,
  contract_hash TEXT NOT NULL,
  status contract_status NOT NULL DEFAULT 'generated',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_campaign_contracts_campaign ON campaign_contracts(campaign_id);

CREATE TABLE contract_signatures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_contract_id UUID NOT NULL REFERENCES campaign_contracts(id) ON DELETE CASCADE,
  signer_role signature_role NOT NULL,
  signer_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  signer_name TEXT NOT NULL,
  signer_title TEXT,
  signer_email CITEXT,
  signature_type TEXT NOT NULL DEFAULT 'clickwrap',
  signature_intent_checkbox BOOLEAN NOT NULL DEFAULT TRUE,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip_address INET,
  user_agent TEXT,
  audit_metadata_json JSONB,
  UNIQUE(campaign_contract_id, signer_role)
);

CREATE TABLE contract_acceptance_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_contract_id UUID NOT NULL REFERENCES campaign_contracts(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  event_metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID REFERENCES creators(id) ON DELETE SET NULL,
  uploader_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  storage_url TEXT NOT NULL,
  thumbnail_url TEXT,
  title TEXT,
  caption TEXT,
  category_slug TEXT,
  duration_seconds INT,
  aspect_ratio TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE campaign_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  video_id UUID REFERENCES videos(id) ON DELETE SET NULL,
  submission_status submission_status NOT NULL DEFAULT 'draft',
  disclosure_metadata_json JSONB,
  ai_review_status ai_review_status,
  ai_review_summary TEXT,
  ai_flags_json JSONB,
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  launched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(campaign_id, creator_id)
);

CREATE TABLE campaign_metrics_daily (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  phase_id UUID REFERENCES campaign_phases(id) ON DELETE SET NULL,
  creator_id UUID REFERENCES creators(id) ON DELETE SET NULL,
  metric_date DATE NOT NULL,
  impressions BIGINT NOT NULL DEFAULT 0,
  views BIGINT NOT NULL DEFAULT 0,
  clicks BIGINT NOT NULL DEFAULT 0,
  likes BIGINT NOT NULL DEFAULT 0,
  comments BIGINT NOT NULL DEFAULT 0,
  shares BIGINT NOT NULL DEFAULT 0,
  votes BIGINT NOT NULL DEFAULT 0,
  watch_time_seconds BIGINT NOT NULL DEFAULT 0,
  spend_cents BIGINT NOT NULL DEFAULT 0,
  engagement_rate NUMERIC(10,4) NOT NULL DEFAULT 0,
  ctr NUMERIC(10,4) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(campaign_id, phase_id, creator_id, metric_date)
);
CREATE INDEX idx_campaign_metrics_daily_campaign ON campaign_metrics_daily(campaign_id, metric_date DESC);

CREATE TABLE campaign_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  payout_type payout_type NOT NULL,
  payout_amount_cents BIGINT NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'USD',
  payout_status payout_status NOT NULL DEFAULT 'pending',
  stripe_transfer_id TEXT,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ,
  failure_reason TEXT,
  metadata_json JSONB
);
CREATE INDEX idx_campaign_payouts_status ON campaign_payouts(payout_status);

CREATE TABLE campaign_scaling_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  phase_id UUID REFERENCES campaign_phases(id) ON DELETE SET NULL,
  action_type scaling_action_type NOT NULL,
  action_summary TEXT NOT NULL,
  previous_budget_cents BIGINT,
  new_budget_cents BIGINT,
  metadata_json JSONB,
  actor_type audit_actor_type NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE campaign_duplications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  duplicated_campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  duplication_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ai_prompt_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt_type TEXT NOT NULL,
  version_name TEXT NOT NULL,
  prompt_text TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(prompt_type, version_name)
);

CREATE TABLE creator_tax_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL UNIQUE REFERENCES creators(id) ON DELETE CASCADE,
  legal_name TEXT NOT NULL,
  tax_classification TEXT,
  country_code TEXT NOT NULL,
  w9_status verification_status NOT NULL DEFAULT 'unverified',
  tax_form_reference TEXT,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE system_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID,
  action_type TEXT NOT NULL,
  actor_type audit_actor_type NOT NULL,
  actor_id UUID,
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_entity ON system_audit_logs(entity_type, entity_id, created_at DESC);

CREATE TABLE fraud_signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  signal_type TEXT NOT NULL,
  risk_score NUMERIC(10,4) NOT NULL,
  signal_metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE fraud_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  risk_level TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
