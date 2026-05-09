# TALY Rollback and Hotfix Plan

Use this plan when production, TestFlight, billing, video playback, account deletion, AI, or trust flows are broken enough that normal release pacing is too slow.

## Severity Levels

### P0: Stop-the-line incident

Examples:

- Users are charged incorrectly
- Apple or Stripe purchases verify to the wrong entitlement
- Account deletion fails or deletes the wrong data
- Private data is exposed
- Uploads, reporting, or blocking create safety risk
- Production app cannot load for most users

Action:

- Freeze nonessential changes
- Disable the affected feature if a flag or env switch exists
- Roll back the web deployment if the issue is web-side
- Stop new App Review submission until fixed
- Record the incident in `docs/taly-release-decision-log.md`

### P1: High-risk degradation

Examples:

- Purchases work but restore state is delayed
- AI gives stale plan guidance
- Video feed has repeated playback failures on one device class
- Report flow works but support routing is confusing

Action:

- Assign a hotfix owner
- Prepare a same-day fix if possible
- Add explicit monitoring notes
- Decide whether the current release can continue with known risk

### P2: Launch-quality issue

Examples:

- Copy mismatch
- Noncritical layout problem
- Missing screenshot evidence
- QA doc needs clarification

Action:

- Fix in the next release candidate
- Track in the decision log

## Immediate Containment Checklist

- Identify the affected surface:
  - Web
  - iOS shell
  - Apple IAP
  - Stripe
  - Supabase
  - AI Assist
  - Trust / moderation
  - Upload / video
- Capture reproduction steps and evidence
- Check whether the issue affects live users, testers, reviewers, or only local/dev
- Disable affected feature if available through `docs/taly-feature-flag-matrix.md`
- Confirm support, privacy, and DMCA contacts still route correctly
- Add a release decision log entry

## Web Rollback

- Identify the last known-good deployment
- Promote or redeploy the last known-good build
- Confirm environment variables match the intended production state
- Smoke test:
  - Home feed
  - Sign in
  - Plans
  - Coins
  - AI Assist
  - Report / block
  - Account deletion
- Monitor Stripe webhooks and Supabase errors after rollback

## iOS / App Review Response

- If the issue is in the native shell, prepare a new archive and TestFlight upload
- If the issue is web content inside the shell, deploy the web hotfix and verify inside TestFlight
- If the app is already in review, decide whether to cancel submission or reply with reviewer notes
- Update `docs/taly-app-store-connect-packet.md` if reviewer instructions changed

## Billing Hotfix Rules

- Do not promise refunds, activation, cancellation, or restore success before provider verification
- For Apple issues, validate product IDs, subscription group, sandbox receipts, and TestFlight receipts
- For Stripe issues, validate price IDs, checkout mode, webhook freshness, customer mapping, and entitlement writeback
- Re-test both purchase and restore/manage paths after any billing fix

## Communication Notes

- Support response should name the affected feature and the next action
- Avoid legal, tax, payout, or refund guarantees
- Escalate privacy, deletion, DMCA, and payment errors immediately
- Record user-facing incidents in the decision log

## Release Rule

After any P0 or P1 hotfix, execute `docs/taly-production-monitoring-checklist.md` and add fresh evidence before calling the app stable again.
