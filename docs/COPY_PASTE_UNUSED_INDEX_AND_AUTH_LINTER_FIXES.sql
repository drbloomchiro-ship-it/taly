-- TALY Supabase unused-index and Auth connection-strategy linter fixes.
--
-- Run the DROP INDEX statements outside an explicit transaction.
-- DROP INDEX CONCURRENTLY keeps normal table reads/writes available while each
-- unused index is removed.

set lock_timeout = '10s';
set statement_timeout = '15min';

drop index concurrently if exists public.account_deletion_requests_user_id_idx;
drop index concurrently if exists public.account_strikes_active_expires_idx;
drop index concurrently if exists public.account_strikes_entry_id_idx;
drop index concurrently if exists public.account_strikes_issued_by_idx;
drop index concurrently if exists public.ad_campaign_audit_events_campaign_idx;
drop index concurrently if exists public.ad_campaign_audit_events_type_idx;
drop index concurrently if exists public.ad_campaign_audit_events_user_idx;
drop index concurrently if exists public.ad_clicks_campaign_id_idx;
drop index concurrently if exists public.ad_clicks_creative_id_idx;
drop index concurrently if exists public.ad_clicks_user_id_idx;
drop index concurrently if exists public.ad_creatives_campaign_id_idx;
drop index concurrently if exists public.ad_disclosure_records_campaign_idx;
drop index concurrently if exists public.ad_disclosure_records_user_id_idx;
drop index concurrently if exists public.ad_impressions_campaign_id_idx;
drop index concurrently if exists public.ad_impressions_creative_id_idx;
drop index concurrently if exists public.ad_impressions_user_id_idx;
drop index concurrently if exists public.admin_audit_log_created_idx;
drop index concurrently if exists public.advertiser_terms_acceptances_campaign_idx;
drop index concurrently if exists public.advertiser_terms_acceptances_email_idx;
drop index concurrently if exists public.advertiser_terms_acceptances_user_idx;
drop index concurrently if exists public.battle_comments_battle_id_idx;
drop index concurrently if exists public.battle_comments_created_at_idx;
drop index concurrently if exists public.battles_distribution_phase_idx;
drop index concurrently if exists public.battles_winner_id_idx;
drop index concurrently if exists public.blocks_blocked_id_idx;
drop index concurrently if exists public.campaigns_paid_status_idx;
drop index concurrently if exists public.campaigns_user_status_idx;
drop index concurrently if exists public.comments_author_id_idx;
drop index concurrently if exists public.comments_video_idx;
drop index concurrently if exists public.competition_memberships_competition_idx;
drop index concurrently if exists public.competition_memberships_user_idx;
drop index concurrently if exists public.content_appeals_appellant_id_idx;
drop index concurrently if exists public.creator_agreement_acceptances_country_idx;
drop index concurrently if exists public.creator_agreement_acceptances_display_name_idx;
drop index concurrently if exists public.creator_agreement_acceptances_email_idx;
drop index concurrently if exists public.creator_agreement_acceptances_username_idx;
drop index concurrently if exists public.creator_agreement_audit_events_acceptance_idx;
drop index concurrently if exists public.creator_agreement_audit_events_user_id_idx;
drop index concurrently if exists public.creator_earnings_ledger_creator_id_idx;
drop index concurrently if exists public.creator_gifts_creator_id_idx;
drop index concurrently if exists public.creator_gifts_entry_id_idx;
drop index concurrently if exists public.creator_gifts_sender_id_idx;
drop index concurrently if exists public.creator_payout_audit_logs_created_at_idx;
drop index concurrently if exists public.creator_payout_audit_logs_stripe_account_id_idx;
drop index concurrently if exists public.entries_removed_by_idx;
drop index concurrently if exists public.entry_comments_user_id_idx;
drop index concurrently if exists public.entry_reports_status_created_idx;
drop index concurrently if exists public.entry_shares_user_id_idx;
drop index concurrently if exists public.follows_following_id_idx;
drop index concurrently if exists public.idx_entries_status;
drop index concurrently if exists public.idx_notifications_user_id;
drop index concurrently if exists public.idx_reports_status;
drop index concurrently if exists public.idx_votes_competition_id;
drop index concurrently if exists public.idx_votes_entry_id;
drop index concurrently if exists public.ip_reports_reporter_id_idx;
drop index concurrently if exists public.leaderboard_events_competition_id_idx;
drop index concurrently if exists public.leaderboard_events_entry_id_idx;
drop index concurrently if exists public.leaderboard_events_profile_id_idx;
drop index concurrently if exists public.matchups_entry_a_id_idx;
drop index concurrently if exists public.matchups_entry_b_id_idx;
drop index concurrently if exists public.matchups_winner_entry_id_idx;
drop index concurrently if exists public.notifications_entry_id_idx;
drop index concurrently if exists public.payments_created_at_idx;
drop index concurrently if exists public.payments_type_payment_intent_idx;
drop index concurrently if exists public.payments_user_type_created_at_idx;
drop index concurrently if exists public.payouts_status_idx;
drop index concurrently if exists public.payouts_user_id_idx;
drop index concurrently if exists public.reports_reporter_id_idx;
drop index concurrently if exists public.subscriptions_user_id_idx;
drop index concurrently if exists public.support_cases_status_updated_idx;
drop index concurrently if exists public.terms_acceptances_context_idx;
drop index concurrently if exists public.terms_acceptances_created_at_idx;
drop index concurrently if exists public.terms_acceptances_email_idx;
drop index concurrently if exists public.terms_acceptances_path_idx;
drop index concurrently if exists public.terms_acceptances_privacy_version_idx;
drop index concurrently if exists public.terms_acceptances_terms_version_idx;
drop index concurrently if exists public.transactions_type_status_idx;
drop index concurrently if exists public.transactions_user_id_idx;
drop index concurrently if exists public.user_app_state_billing_stripe_customer_idx;
drop index concurrently if exists public.user_battle_collections_battle_id_idx;
drop index concurrently if exists public.user_consents_email_idx;
drop index concurrently if exists public.user_consents_terms_version_idx;
drop index concurrently if exists public.user_follows_handle_idx;
drop index concurrently if exists public.users_device_fingerprint_idx;
drop index concurrently if exists public.users_email_idx;
drop index concurrently if exists public.users_username_idx;
drop index concurrently if exists public.videos_creator_id_idx;
drop index concurrently if exists public.votes_battle_id_idx;
drop index concurrently if exists public.votes_battle_side_idx;
drop index concurrently if exists public.votes_user_id_idx;
drop index concurrently if exists public.votes_voter_id_idx;

-- Verification for Supabase lint 0005. This should return zero rows.
with linter_indexes(index_name) as (
  values
    ('account_deletion_requests_user_id_idx'),
    ('account_strikes_active_expires_idx'),
    ('account_strikes_entry_id_idx'),
    ('account_strikes_issued_by_idx'),
    ('ad_campaign_audit_events_campaign_idx'),
    ('ad_campaign_audit_events_type_idx'),
    ('ad_campaign_audit_events_user_idx'),
    ('ad_clicks_campaign_id_idx'),
    ('ad_clicks_creative_id_idx'),
    ('ad_clicks_user_id_idx'),
    ('ad_creatives_campaign_id_idx'),
    ('ad_disclosure_records_campaign_idx'),
    ('ad_disclosure_records_user_id_idx'),
    ('ad_impressions_campaign_id_idx'),
    ('ad_impressions_creative_id_idx'),
    ('ad_impressions_user_id_idx'),
    ('admin_audit_log_created_idx'),
    ('advertiser_terms_acceptances_campaign_idx'),
    ('advertiser_terms_acceptances_email_idx'),
    ('advertiser_terms_acceptances_user_idx'),
    ('battle_comments_battle_id_idx'),
    ('battle_comments_created_at_idx'),
    ('battles_distribution_phase_idx'),
    ('battles_winner_id_idx'),
    ('blocks_blocked_id_idx'),
    ('campaigns_paid_status_idx'),
    ('campaigns_user_status_idx'),
    ('comments_author_id_idx'),
    ('comments_video_idx'),
    ('competition_memberships_competition_idx'),
    ('competition_memberships_user_idx'),
    ('content_appeals_appellant_id_idx'),
    ('creator_agreement_acceptances_country_idx'),
    ('creator_agreement_acceptances_display_name_idx'),
    ('creator_agreement_acceptances_email_idx'),
    ('creator_agreement_acceptances_username_idx'),
    ('creator_agreement_audit_events_acceptance_idx'),
    ('creator_agreement_audit_events_user_id_idx'),
    ('creator_earnings_ledger_creator_id_idx'),
    ('creator_gifts_creator_id_idx'),
    ('creator_gifts_entry_id_idx'),
    ('creator_gifts_sender_id_idx'),
    ('creator_payout_audit_logs_created_at_idx'),
    ('creator_payout_audit_logs_stripe_account_id_idx'),
    ('entries_removed_by_idx'),
    ('entry_comments_user_id_idx'),
    ('entry_reports_status_created_idx'),
    ('entry_shares_user_id_idx'),
    ('follows_following_id_idx'),
    ('idx_entries_status'),
    ('idx_notifications_user_id'),
    ('idx_reports_status'),
    ('idx_votes_competition_id'),
    ('idx_votes_entry_id'),
    ('ip_reports_reporter_id_idx'),
    ('leaderboard_events_competition_id_idx'),
    ('leaderboard_events_entry_id_idx'),
    ('leaderboard_events_profile_id_idx'),
    ('matchups_entry_a_id_idx'),
    ('matchups_entry_b_id_idx'),
    ('matchups_winner_entry_id_idx'),
    ('notifications_entry_id_idx'),
    ('payments_created_at_idx'),
    ('payments_type_payment_intent_idx'),
    ('payments_user_type_created_at_idx'),
    ('payouts_status_idx'),
    ('payouts_user_id_idx'),
    ('reports_reporter_id_idx'),
    ('subscriptions_user_id_idx'),
    ('support_cases_status_updated_idx'),
    ('terms_acceptances_context_idx'),
    ('terms_acceptances_created_at_idx'),
    ('terms_acceptances_email_idx'),
    ('terms_acceptances_path_idx'),
    ('terms_acceptances_privacy_version_idx'),
    ('terms_acceptances_terms_version_idx'),
    ('transactions_type_status_idx'),
    ('transactions_user_id_idx'),
    ('user_app_state_billing_stripe_customer_idx'),
    ('user_battle_collections_battle_id_idx'),
    ('user_consents_email_idx'),
    ('user_consents_terms_version_idx'),
    ('user_follows_handle_idx'),
    ('users_device_fingerprint_idx'),
    ('users_email_idx'),
    ('users_username_idx'),
    ('videos_creator_id_idx'),
    ('votes_battle_id_idx'),
    ('votes_battle_side_idx'),
    ('votes_user_id_idx'),
    ('votes_voter_id_idx')
)
select index_name as remaining_unused_index
from linter_indexes
where to_regclass(format('public.%I', index_name)) is not null
order by index_name;

-- Auth DB connection strategy is not a SQL setting. Fix it in Supabase Dashboard:
-- Authentication > Configuration > Performance > Database connections.
-- Change the allocation strategy from "connections" to "percentage".
--
-- Equivalent Supabase Management API PATCH body for project ref eqxwavbmgodghkokgxpy:
-- {
--   "db_max_pool_size": 40,
--   "db_max_pool_size_unit": "percentage"
-- }
--
-- Endpoint:
-- PATCH https://api.supabase.com/v1/projects/eqxwavbmgodghkokgxpy/config/auth
