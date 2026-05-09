# TALY Ads + Contracts + Security Architecture

This repository keeps the live TALY ads system on the existing Base44 runtime while documenting the production security posture expected for a larger deployment.

## Runtime model

- Schema source of truth: `base44/entities/*.jsonc`
- Business logic: `base44/functions/*/entry.ts`
- Shared contract/automation logic: `base44/functions/_brandDeal/shared.ts`
- Shared security and fraud logic: `base44/functions/_brandDeal/security.ts`
- API contract: `base44/functions/_adsApi/spec.ts`

## Core security controls

### Identity and access

- authenticated actor resolution through the existing Base44 auth/session surface
- role-aware access checks for brand, creator, admin, and system automation flows
- contract, payout, and campaign endpoints verify actor ownership before returning data

### Contract integrity

- rendered contract text, HTML, PDF URL, version, and hash are stored on the contract record
- signatures capture intent to sign, legal name, title where applicable, IP, user agent, version, and hash
- contract views, downloads, signatures, execution, and replacements are written into acceptance events plus the audit log

### Billing and payout safety

- payout eligibility requires:
  - executed contract
  - approved or launched submission
  - funded and authorized campaign state
  - Stripe Connect readiness
  - verified tax state where applicable
  - no open/on-hold fraud cases
- payout records store hold reasons, retry counts, transfer IDs, and summary metadata

### Fraud model

- `FraudSignal` stores raw risk events
- `FraudCase` stores durable review/hold state
- monitoring currently checks:
  - vote spike anomalies
  - repeated rejected resubmissions
  - repeated payout failures
  - billing failure patterns

## Queue model

The `AutomationJob` entity remains the queue source of truth. Current supported job families include:

- `campaign.match-creators`
- `submission.review`
- `campaign.launch-approved-content`
- `campaign.refresh-metrics`
- `payout.distribute`
- `fraud.monitoring`

All queue work should remain idempotent and auditable.

## Rate limiting

The API helpers now support audit-log-backed rate limiting for high-risk actions such as:

- campaign creation
- contract signing
- submission upload

For a larger deployment, these limits should be enforced at the edge as well.

## Infrastructure recommendations

- validate Stripe webhook signatures
- use presigned upload URLs for media
- add malware scanning on upload
- encrypt sensitive records at rest where appropriate
- enforce MFA for admin and high-trust brand operations
- run background jobs with retries and dead-letter handling

## Legal-safe product rules

- paid placement must remain separate from organic ranking
- sponsored content must remain clearly labeled
- no guaranteed performance, reach, revenue, or creator outcomes
- AI may assist planning, matching, review, and optimization but may not silently rewrite signed terms
