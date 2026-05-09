# TALY Supabase SQL Editor Copy/Paste Packet

Use this as the current SQL Editor run order for the live TALY app.

## 1. Required Live App Bootstrap

Easiest copy/paste file:

```text
taly-versus-live (1)/docs/COPY_PASTE_THIS_IN_SUPABASE_SQL_EDITOR.sql
```

Copy/paste the full contents of:

```text
taly-versus-live (1)/docs/supabase-bootstrap.sql
```

This is the current live required SQL. It includes the core live TALY tables, policies, legal acceptance records, creator agreement audit records, creator payout audit logs, payments, notifications, inbox threads, and battle distribution scoring.

Equivalent source-of-truth copy:

```text
taly-versus-live (1)/docs/supabase_taly_live_required_master.sql
```

`supabase-bootstrap.sql` and `supabase_taly_live_required_master.sql` should stay identical.

## 2. Optional Media, Gifts, Payout Requests, Storage Bucket

Run this after the required bootstrap only if you want the optional media economy tables and `battle-videos` storage policies:

```text
taly-versus-live (1)/docs/supabase_taly_optional_media_storage.sql
```

## 3. Repair Scripts

Use these only when fixing an existing Supabase project that is missing pieces or when production raises a disk I/O budget alert.

```text
taly-versus-live (1)/docs/COPY_PASTE_SECURITY_DEFINER_EXECUTE_FIX.sql
taly-versus-live (1)/docs/COPY_PASTE_SECURITY_ADVISOR_FIXES.sql
taly-versus-live (1)/docs/COPY_PASTE_DISK_IO_HOTFIX.sql
taly-versus-live (1)/docs/COPY_PASTE_PERFORMANCE_LINTER_FIXES.sql
taly-versus-live (1)/docs/COPY_PASTE_UNUSED_INDEX_AND_AUTH_LINTER_FIXES.sql
taly-versus-live (1)/docs/supabase_taly_platform_repair.sql
taly-versus-live (1)/docs/supabase-notifications-repair.sql
```

`COPY_PASTE_UNUSED_INDEX_AND_AUTH_LINTER_FIXES.sql` clears Supabase lint
`0005_unused_index` with `DROP INDEX CONCURRENTLY`; run it outside any explicit
transaction. Its Auth connection-strategy note must be handled in Supabase
Dashboard or the Supabase Management API because it is not a SQL setting.

## 5. Legacy Or Slice Files

These are preserved for history or focused upgrades. Do not paste them as the main setup unless you are intentionally applying that specific slice:

```text
taly-versus-live (1)/docs/supabase-auth-campaigns.sql
taly-versus-live (1)/docs/supabase-battle-ranking-distribution.sql
taly-versus-live (1)/docs/supabase-creator-payout-ledger.sql
taly-versus-live (1)/docs/supabase-engagement-core.sql
taly-versus-live (1)/docs/supabase-gifts-battles-realtime.sql
taly-versus-live (1)/docs/supabase-legal-acceptance.sql
taly-versus-live (1)/docs/supabase-media-economy.sql
taly-versus-live (1)/docs/supabase-stripe-payments.sql
taly-versus-live (1)/docs/supabase-user-app-data.sql
taly-versus-live (1)/docs/supabase-viral-growth.sql
taly-versus-live (1)/docs/supabase_creator_agreement_acceptance.sql
taly-versus-live (1)/docs/supabase_creator_agreement_admin_logs_upgrade.sql
taly-versus-live (1)/docs/supabase_creator_payout_audit_logs.sql
taly-versus-live (1)/docs/supabase_taly_full_platform.sql
taly-versus-live (1)/docs/supabase_taly_required_now.sql
```

## 6. Reference Only

This is a relational reference model for ads/contracts/security, not the live app bootstrap:

```text
taly-versus-live (1)/docs/taly-ads-contracts-security-postgres.sql
```

These are legacy launch-ready competition schema references, not the current live app paste:

```text
taly_schema.sql
taly-launch-ready-kit/supabase/taly_schema.sql
```
