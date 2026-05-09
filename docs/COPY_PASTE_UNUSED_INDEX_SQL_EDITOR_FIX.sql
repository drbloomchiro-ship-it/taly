-- TALY Supabase unused-index linter fix for the Supabase SQL Editor.
--
-- The SQL Editor runs statements inside a transaction, so DROP INDEX
-- CONCURRENTLY is not allowed there. This transaction-safe version uses plain
-- DROP INDEX IF EXISTS and verifies that the linted indexes are gone.

set lock_timeout = '10s';
set statement_timeout = '15min';

create temporary table taly_unused_linter_indexes (
  index_name text primary key
) on commit drop;

insert into taly_unused_linter_indexes(index_name)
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
  ('votes_voter_id_idx');

do $$
declare
  linter_index_name text;
begin
  for linter_index_name in
    select index_name
    from taly_unused_linter_indexes
    order by index_name
  loop
    execute format('drop index if exists public.%I', linter_index_name);
  end loop;
end;
$$;

-- Verification for Supabase lint 0005. This should return zero rows.
select index_name as remaining_unused_index
from taly_unused_linter_indexes
where to_regclass(format('public.%I', index_name)) is not null
order by index_name;

