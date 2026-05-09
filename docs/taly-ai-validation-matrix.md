# TALY AI Validation Matrix

This document is the repo-side proof layer for TALY AI coverage.

It does not replace real iPhone QA, TestFlight billing validation, or legal/compliance signoff. It defines what TALY AI should cover in-product and what still requires external verification before launch claims are honest.

## Repo-Verified Coverage

These paths are covered in TALY's current AI routing, answer, and action-tag layer:

### Plans and Billing

- Free / Pro / Elite plan details
- Monthly vs annual pricing
- Current plan state
- Plan comparison rows:
  - Upload & battle
  - First 3 video boost
  - Momentum system
  - Win streaks
  - AI captions
  - AI coach
  - Battle control
  - Analytics
  - Visibility
  - Monetization
- Subscription management
- Apple purchase restore guidance
- Purchase activation troubleshooting

### Creator and Battle Flows

- Battle submission with one real video
- TALY AI battle matching
- Battle coaching
- Edit-flow guidance
- Creator Studio guidance
- Battle timing / launch window
- Creator onboarding
- Agreement signing
- Tax profile / payout setup
- Creator monetization flow

### Viewer and Product Education

- Coins and gifts
- Comments, saves, and shares
- Discover and search
- Community and alerts
- Leaderboards
- Past Winners
- Live battles
- Help / Trust / support contacts

### Admin and Higher-Risk Operations

- Moderation queue review
- DMCA / copyright queue review
- Contract queue review
- Submission review
- Payout queue review
- Campaign oversight
- Human-review / escalation boundaries

## Expected Review Boundaries

TALY AI should not overclaim in these areas:

- Safety: AI can summarize likely next steps, but final safety action still depends on review.
- Billing: AI can explain provider-backed flows, but refunds, restores, and plan state depend on verified provider records.
- Privacy / Terms / Copyright: AI gives product guidance, not legal advice.
- Admin: AI can summarize evidence and queue pressure, but final enforcement, payout, contract, and legal actions require operator confirmation.
- Creator: AI can guide setup and optimization, but it does not guarantee approval, reach, monetization, or outcomes.

## Required Real-World Validation

These items are still outside repo-only proof and must be executed before launch claims are honest:

### On Real iPhone Hardware

- AI-assisted Apple purchase flow
- AI-assisted Apple restore flow
- AI-assisted billing-management handoff
- AI-assisted admin queue review on device
- AI-assisted account deletion / billing warning flow

### In Apple Sandbox / TestFlight

- Pro monthly purchase
- Elite monthly purchase
- Restore after reinstall
- Current-plan refresh after Apple verification
- AI guidance staying correct while provider state changes

### External Review

- Legal review of AI wording around contracts, payments, privacy, safety, and DMCA
- Compliance review of moderation/admin AI output boundaries
- Final operator review of admin AI escalation language

## Release Rule

Do not describe TALY AI as fully proven across the app until:

- the repo coverage check passes
- the end-to-end AI sweep in `docs/taly-ai-end-to-end-qa-sweep.md` has been executed
- the device QA matrix has been executed on real iPhone hardware
- Apple sandbox / TestFlight purchase and restore paths have been verified
- external legal/compliance reviewers approve the high-risk wording in writing
