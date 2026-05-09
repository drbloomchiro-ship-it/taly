# TALY Launch Status

**Status:** Active release candidate  
**Last updated:** 2026-04-22  
**Mode:** Ship with verification evidence

TALY is launch-focused, but changes are allowed when they improve the viewer loop, reduce release risk, clarify trust signals, or fix production blockers.

## Current Product Focus

- First-time users should understand the loop quickly: watch both sides, vote, see the result, and follow or share the creator.
- Main navigation should prioritize viewer actions first: Battles, Search, Upload, Inbox, and Profile.
- Creator, wallet, plan, advertising, and policy surfaces stay available without crowding the first-run path.
- Vote totals should represent real voting activity. Automated launch momentum may lift non-vote engagement signals only unless explicitly enabled for a non-production test.

## Verification Checklist

- [ ] `npm run build`
- [ ] `npm run lint`
- [ ] `npm run launch:check`
- [ ] Manual button QA in `docs/taly-button-qa-sweep.md`
- [ ] Production monitoring sweep in `docs/taly-production-monitoring-checklist.md`
- [ ] Release decision entry in `docs/taly-release-decision-log.md`

## High-Risk Areas

- Auth, sign-up, sign-in, sign-out, and account deletion.
- Video playback, upload validation, voting, sharing, and battle persistence.
- Apple and Stripe purchase, restore, webhook, and entitlement states.
- Trust, safety, privacy, DMCA, accessibility, and support routes.
- AI guidance that references plan, billing, legal, safety, or creator payout behavior.

## Release Rule

Do not call a build launch-complete until the exact deployment has fresh verification evidence and a clear go/no-go entry in `docs/taly-release-decision-log.md`.
