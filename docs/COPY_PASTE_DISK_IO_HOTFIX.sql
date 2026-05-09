-- TALY live Supabase disk I/O hotfix
-- Paste this into the Supabase SQL Editor for an existing live project.
-- These indexes are aligned to the current TALY query patterns and use
-- CONCURRENTLY so they avoid long write locks on production tables.
--
-- Notes:
-- - Do not wrap this file in BEGIN/COMMIT. CREATE INDEX CONCURRENTLY must run
--   outside a transaction block.
-- - The SQL Editor may take a while to finish on larger tables.

create index concurrently if not exists battles_public_feed_idx
  on public.battles (visibility, status, final_score desc, created_at desc);

create index concurrently if not exists battles_public_video_keyset_idx
  on public.battles ((coalesce(final_score, 0)) desc, created_at desc, id desc)
  where coalesce(visibility, 'public') = 'public'
    and coalesce(status, 'active') in ('active', 'live', 'ended')
    and coalesce(battle_metadata #>> '{contenderA,video}', '') <> ''
    and coalesce(battle_metadata #>> '{contenderB,video}', '') <> '';

create index concurrently if not exists battles_status_created_at_idx
  on public.battles (status, created_at desc);

create index concurrently if not exists battles_creator_id_created_at_idx
  on public.battles (creator_id, created_at desc);

create index concurrently if not exists battles_creator_keyset_idx
  on public.battles (creator_id, created_at desc, id desc);

create index concurrently if not exists battles_creator_a_idx
  on public.battles (creator_a_id, created_at desc);

create index concurrently if not exists battles_creator_a_keyset_idx
  on public.battles (creator_a_id, created_at desc, id desc);

create index concurrently if not exists battles_creator_b_idx
  on public.battles (creator_b_id, created_at desc);

create index concurrently if not exists battles_creator_b_keyset_idx
  on public.battles (creator_b_id, created_at desc, id desc);

create index concurrently if not exists campaigns_user_created_at_idx
  on public.campaigns (user_id, created_at desc);

create index concurrently if not exists campaigns_user_status_idx
  on public.campaigns (user_id, status, created_at desc);

create index concurrently if not exists creator_ledger_creator_created_at_idx
  on public.creator_ledger (creator_id, created_at desc);

create index concurrently if not exists payments_user_type_created_at_idx
  on public.payments (user_id, type, created_at desc);

create index concurrently if not exists payments_type_payment_intent_idx
  on public.payments (type, ((metadata ->> 'paymentIntentId')))
  where metadata ? 'paymentIntentId';

create index concurrently if not exists user_app_state_billing_stripe_customer_idx
  on public.user_app_state (((billing_state ->> 'stripeCustomerId')))
  where billing_state ? 'stripeCustomerId';

create index concurrently if not exists battle_comments_user_created_at_idx
  on public.battle_comments (user_id, created_at desc);

create index concurrently if not exists battle_comments_battle_created_at_idx
  on public.battle_comments (battle_id, created_at desc);

create index concurrently if not exists comments_video_created_at_idx
  on public.comments (video_id, created_at desc);

create index concurrently if not exists likes_video_created_at_idx
  on public.likes (video_id, created_at desc);

create index concurrently if not exists saves_video_created_at_idx
  on public.saves (video_id, created_at desc);

create index concurrently if not exists taly_ai_logs_user_created_at_idx
  on public.taly_ai_logs (user_id, created_at desc);

create index concurrently if not exists user_follows_user_created_at_idx
  on public.user_follows (user_id, created_at desc);

create index concurrently if not exists user_battle_collections_user_created_at_idx
  on public.user_battle_collections (user_id, created_at desc);
