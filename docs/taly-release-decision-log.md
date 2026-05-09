# TALY Release Decision Log

Use this log for every release candidate, TestFlight upload, App Review submission, production deploy, and launch-day hotfix.

The goal is to preserve the decision trail: what was shipped, what was verified, what risks were accepted, and who made the go / no-go call.

## Release Entry Template

Copy this section for each candidate.

### Release Candidate

- Date:
- Owner:
- Platform:
  - Web
  - iOS TestFlight
  - App Review
  - Production
- Version:
- Build number:
- Commit / deployment URL:
- Supabase project:
- Stripe mode:
  - Test
  - Live
- Apple environment:
  - Sandbox
  - TestFlight
  - Production

## Change Summary

- User-facing changes:
- Billing / entitlement changes:
- AI behavior changes:
- Trust, safety, or legal changes:
- Admin or dashboard changes:
- Infrastructure / env changes:

## Verification Completed

- `npm run release:security-gate`
- `npm run launch:check`
- `npm run build`
- `docs/security-production-release-gates.md`
- `docs/security-rotation-checklist.md`
- `docs/taly-device-qa-matrix.md`
- `docs/taly-ai-end-to-end-qa-sweep.md`
- `docs/taly-button-qa-sweep.md`
- `docs/taly-live-dashboard-config-checklist.md`
- `docs/taly-app-store-review-checklist.md`
- `docs/taly-production-monitoring-checklist.md`

## Evidence Links

Record evidence using `docs/taly-evidence-folder-standard.md`.

- Build/archive screenshot:
- TestFlight install proof:
- Apple purchase / restore proof:
- Stripe checkout / webhook proof:
- Account deletion proof:
- Report / block proof:
- AI answer proof:
- Production smoke proof:
- Secret rotation proof:
- Supabase SQL application proof:
- Supabase RLS anon/auth owner verification proof:
- Production cron proof:

## Known Risks

- Open bugs:
- Expected App Review concerns:
- Known staging/demo behavior:
- Features behind flags:
- Operational risks:

## Security Release Blockers

Mark each item complete before any production deploy, App Review submission, or launch-day hotfix after the security remediation.

- Secrets rotated and production/local env vars replaced:
- Live Supabase SQL remediation applied:
- `users`, `payments`, `public_profiles`, owner-only, and service/admin RLS checks verified:
- `public_profiles` confirmed as a table, or view behavior verified with `security_invoker` / restricted access:
- Supabase admin users assigned through `app_metadata`, not user-controlled metadata:
- Production `CRON_SECRET` configured and cron idempotence checked:
- `.vercelignore` deployment guard passed:
- Pixabay durable rate-limit decision recorded:
- Mux ingest bypass checks passed:
- Structured server logs confirmed for client-safe errors:

## Decision

- Decision:
  - Go
  - No-go
  - Hold for fix
- Approver:
- Approval time:
- Reason:
- Follow-up owner:
- Follow-up deadline:

## Release Rule

Do not submit to App Review, promote a release, or call launch complete unless the latest release entry has a clear decision and links to the evidence needed to defend that decision.
