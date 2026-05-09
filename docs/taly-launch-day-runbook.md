# TALY Launch-Day Runbook

Use this as the ordered launch sequence. The companion checklists remain the deeper source of truth; this file tells you what to do and when.

## Before Launch Day

- Confirm legal/compliance review status in `docs/taly-legal-compliance-review.md`
- Confirm App Store metadata in `docs/taly-app-store-connect-packet.md`
- Confirm live dashboard values in `docs/taly-live-dashboard-config-checklist.md`
- Confirm production flags in `docs/taly-feature-flag-matrix.md`
- Confirm rollback plan in `docs/taly-rollback-hotfix-plan.md`
- Close every blocker in `docs/security-production-release-gates.md`
- Complete `docs/security-rotation-checklist.md` if any exposed local secret material existed
- Prepare an empty release entry in `docs/taly-release-decision-log.md`

## Security Remediation Gate

Stop the release if any item here is incomplete.

- Rotate exposed Supabase, Stripe, Apple, Vercel, Mux, Pixabay, monitoring, email, and provider secrets before redeploying
- Replace production Vercel environment variables with rotated values
- Apply the RLS remediation SQL to the live Supabase project
- Verify anon/auth/service behavior for `users`, `payments`, `public_profiles`, owner-only tables, and server-only admin paths
- Confirm admin authorization uses Supabase `app_metadata`
- Configure production `CRON_SECRET` and verify cron work is idempotent
- Run `npm run release:security-gate`

## Build and Archive

- Pull the intended release code
- Confirm production environment variables
- Run `npm run launch:check`
- Run `npm run build`
- Run `npm run ios:sync`
- Open Xcode with `npm run ios:open`
- Confirm signing team, bundle identifier, version, and build number
- Archive with the `App` scheme
- Upload to TestFlight or prepare App Review submission
- Store build/archive evidence

## TestFlight Smoke

- Install the exact uploaded build on a real iPhone
- Run the high-risk subset of `docs/taly-device-qa-matrix.md`
- Run billing checks for Apple purchase and restore
- Run AI plan, support, and battle guidance prompts
- Run report, block, privacy, help, and account deletion reachability checks
- Store evidence using `docs/taly-evidence-folder-standard.md`

## Web Production Smoke

- Deploy or confirm the intended production web build
- Open `https://www.talyvote.com`
- Verify home, auth, plans, coins, AI Assist, support, privacy, and account deletion
- Verify Stripe checkout and billing portal paths
- Verify Supabase and Vercel production logs are clean after smoke testing

## App Review Submission

- Paste final reviewer notes from `docs/taly-app-store-connect-packet.md`
- Include test account credentials
- Include Apple billing explanation for digital subscriptions and coins
- Confirm support and privacy URLs
- Confirm age rating and App Privacy answers
- Submit only after release decision is marked Go

## Launch Monitor

For the first production window:

- Run `docs/taly-production-monitoring-checklist.md`
- Watch Apple purchase/restore logs
- Watch Stripe webhook delivery
- Watch Supabase auth/database/storage errors
- Watch Vercel runtime errors
- Watch support inbox categories from `docs/taly-support-triage-playbook.md`
- Record any incident or accepted risk in the release decision log

## Go / No-Go Gate

Launch can proceed only when:

- Latest release entry says Go
- Required evidence is linked
- No unresolved P0 issues exist
- P1 issues have explicit owner and accepted risk
- Rollback/hotfix path is known for every enabled high-risk feature

## After Launch

- Run production monitoring daily for the first week
- Triage support daily using `docs/taly-support-triage-playbook.md`
- Keep feature flag notes current
- Add a post-launch release decision entry for every hotfix or production deploy

## Release Rule

This runbook is complete only when every launch action leaves evidence, a decision-log entry, or an explicit owner for unresolved risk.
