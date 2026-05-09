# TALY Feature Flag Matrix

Use this matrix to decide what can be disabled, hidden, or restricted during launch, App Review, production incidents, and hotfixes.

This document should be kept aligned with real env vars, dashboard switches, and code paths as they are added.

## Flag Categories

- Kill switch: turn off a feature quickly to reduce risk
- Read-only mode: keep viewing available but block writes or purchases
- Review mode: simplify behavior for App Review without misleading reviewers
- Gradual rollout: expose to a smaller audience before broad launch

## Current High-Risk Surfaces

### AI Assist

- Risk:
  - Outdated plan guidance
  - Overclaiming legal, moderation, refund, payout, or approval decisions
- Desired control:
  - Disable AI entry points
  - Restrict to support-only answers
  - Hide admin AI from reviewer-facing paths
- Validation after change:
  - Header state
  - Support paths
  - Plan guidance
  - Admin surfaces

### Coins and Gifts

- Risk:
  - Wallet mismatch
  - Purchase verifies incorrectly
  - Digital goods flow violates platform rules
- Desired control:
  - Disable coin purchase buttons
  - Disable gifts/spending while preserving wallet display
  - Force provider-specific routing by platform
- Validation after change:
  - Apple purchase path on iPhone
  - Stripe purchase path on web
  - Wallet balance display

### Plans and Subscriptions

- Risk:
  - Wrong entitlement
  - Restore failure
  - Upgrade/downgrade confusion
- Desired control:
  - Disable new plan purchases
  - Keep restore/manage available
  - Hide plan upgrade CTAs while showing current plan
- Validation after change:
  - Plan cards
  - Restore path
  - Stripe billing portal
  - Entitlement readback

### Creator Payouts and Onboarding

- Risk:
  - Creator thinks payout is guaranteed
  - Agreement or onboarding state is wrong
  - Tax/payout obligations are unclear
- Desired control:
  - Pause payout onboarding
  - Keep agreement read-only
  - Hide payout activation CTAs
- Validation after change:
  - Creator dashboard
  - Agreement state
  - AI payout guidance

### Public Voting and Battles

- Risk:
  - Vote integrity issue
  - Matchups generated incorrectly
  - Spam or abusive content reaches feed
- Desired control:
  - Pause voting
  - Pause new battle submissions
  - Keep viewing and leaderboard read-only
- Validation after change:
  - Vote buttons
  - Submit battle flow
  - Leaderboard state
  - Share links

### Uploads and Video Processing

- Risk:
  - Upload failures
  - Wrong asset linked to wrong creator
  - Playback instability
- Desired control:
  - Disable uploads
  - Keep existing video playback
  - Restrict accepted media types
- Validation after change:
  - Creator upload surface
  - Feed playback
  - Storage/media logs

### Comments, Messaging, and Community Surfaces

- Risk:
  - UGC safety issue
  - Report/block overload
  - Reviewer confusion
- Desired control:
  - Disable comments
  - Disable messaging
  - Keep report/block available wherever content remains visible
- Validation after change:
  - Comment entry points
  - Message entry points
  - Report/block paths

### Brand Deals and Advertising

- Risk:
  - Contract/security issue
  - Sponsored content policy issue
  - Dashboard data mismatch
- Desired control:
  - Hide brand deal creation
  - Pause campaign checkout
  - Keep ad docs/admin surfaces internal only
- Validation after change:
  - Advertise surface
  - Campaign checkout
  - Admin paths

## Matrix Template

Use this table when real flags are added.

| Feature | Flag / env / dashboard control | Default | Incident setting | Owner | Validation |
| --- | --- | --- | --- | --- | --- |
| AI Assist | TBD | Enabled | Disabled or support-only | TBD | AI QA sweep |
| Coins | TBD | Enabled | Purchase disabled | TBD | Apple/Stripe billing QA |
| Plans | TBD | Enabled | New purchase disabled, restore/manage enabled | TBD | Entitlement QA |
| Creator payouts | TBD | Enabled | Onboarding paused | TBD | Creator QA |
| Public voting | TBD | Enabled | Read-only | TBD | Battle QA |
| Uploads | TBD | Enabled | Disabled | TBD | Video QA |
| Comments/messages | TBD | Enabled | Disabled | TBD | Trust QA |
| Brand deals/ads | TBD | Enabled | Internal only | TBD | Ads QA |

## Release Rule

Before launch, every enabled high-risk feature should have either a real disable path or an explicit decision that disabling it requires a code hotfix.
