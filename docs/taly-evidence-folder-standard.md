# TALY Evidence Folder Standard

Use this standard for QA proof, App Review evidence, launch-day verification, and incident records.

Evidence should make a future reviewer able to answer: what build was tested, what environment was used, what was verified, and what the result was.

## Folder Naming

Recommended folder format:

`taly-evidence/YYYY-MM-DD_release-or-incident-name/`

Examples:

- `taly-evidence/2026-04-22_testflight-rc1/`
- `taly-evidence/2026-04-22_app-review-submission/`
- `taly-evidence/2026-04-22_stripe-webhook-hotfix/`

## Required Metadata File

Every evidence folder should include `README.md` with:

- Date and time range
- Owner
- Platform:
  - Web
  - iOS
  - App Review
  - Production
- Version and build number
- Deployment URL or commit
- Supabase project/environment
- Stripe mode
- Apple environment
- Related release decision log entry
- Known gaps

## File Naming

Use clear, sortable names:

- `01-home-production.png`
- `02-testflight-home.mov`
- `03-apple-pro-purchase.png`
- `04-apple-restore.png`
- `05-stripe-checkout.png`
- `06-ai-plan-answer.png`
- `07-report-flow.png`
- `08-account-deletion-warning.png`
- `09-supabase-errors.png`
- `10-stripe-webhook-delivery.png`

## Minimum Evidence by Area

### App Store / TestFlight

- Xcode archive success
- TestFlight build number
- TestFlight install on device
- Home screen on real iPhone
- App Store reviewer path screenshots

### Billing

- Apple purchase result
- Apple restore result
- Apple coin purchase result
- Stripe checkout result
- Stripe billing portal result
- Provider webhook or receipt verification proof
- Entitlement state after provider verification

### Trust and Legal

- Report flow
- Block flow
- DMCA route
- Privacy Policy route
- Help/support route
- Account deletion warning and confirmation path

### AI

- Free / Pro / Elite answer
- Apple vs Stripe billing answer
- Battle submission answer
- Support/privacy/DMCA routing answer
- Admin escalation wording, if applicable

### Production Monitoring

- Production URL home
- Vercel/runtime log snapshot
- Supabase error snapshot
- Stripe webhook snapshot
- Apple receipt verification snapshot, if available

## Handling Sensitive Information

- Redact user emails except test accounts
- Redact transaction IDs if sharing outside the core team
- Never store private keys, passwords, card data, Apple shared secrets, or Stripe secrets
- Keep privacy, payment, and deletion evidence access-limited

## Release Rule

No high-risk QA checklist is complete until evidence exists for the exact build, device, provider mode, and environment being evaluated.
