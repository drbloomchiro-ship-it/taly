# TALY Ads + Contracts + Creator Marketplace API

Production API contract for TALY advertising, creator marketplace, contract execution, submission review, analytics, scaling, payouts, and audit logs.

Key notes:

- Results are not guaranteed.
- Performance may vary depending on content, audience fit, timing, creator participation, billing status, and compliance checks.
- Auth routes are handled by the Base44 auth/session surface.
- Contract signing uses explicit clickwrap plus signature metadata, contract hash, version, IP, and user-agent logging.
- Payout execution is gated by Stripe Connect readiness, contract execution status, and compliance state.

Primary machine-readable spec:

- `base44/functions/_adsApi/spec.ts`
- `base44/functions/getTalyAdsApiSpec/entry.ts`

Supporting implementation references:

- `docs/taly-ads-contracts-security-postgres.sql`
- `docs/taly-ads-security-architecture.md`

Route groups:

- Auth
- Brand
- Campaigns
- AI
- Creator Marketplace
- Contracts
- Submissions
- Dashboards
- Payouts
- Audit
- Security

Operational requirements:

- idempotent launch, scaling, duplication, and payout jobs
- background queues for matching, contract generation, review, launch, analytics, scaling, and payouts
- background queues for fraud monitoring and risk review
- secure logging and audit trails
- ESIGN-compliant signature tracking
- fraud signals, fraud cases, and review holds
- advanced-campaign launch gating for business verification where applicable
- legal-safe copy only
