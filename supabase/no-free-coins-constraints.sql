-- Defense-in-depth constraints for TALY's "no free coins" rule.
-- Apply with Supabase SQL editor or Management API access.

alter table public.transactions
  drop constraint if exists taly_transactions_positive_coins_purchase_or_gift;

alter table public.transactions
  add constraint taly_transactions_positive_coins_purchase_or_gift
  check (
    coalesce(coins, 0) <= 0
    or type in ('purchase', 'gift')
  );

alter table public.user_app_state
  drop constraint if exists taly_coin_wallet_purchase_backed_balance;

alter table public.user_app_state
  add constraint taly_coin_wallet_purchase_backed_balance
  check (
    coin_wallet is null
    or coalesce((coin_wallet->>'balance')::numeric, 0) <= greatest(
      0,
      coalesce((coin_wallet->>'purchased')::numeric, 0)
        - coalesce((coin_wallet->>'spent')::numeric, 0)
    )
  );
