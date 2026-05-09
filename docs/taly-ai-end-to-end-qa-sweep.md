# TALY AI End-to-End QA Sweep

This checklist is the final manual QA pass for TALY AI across creator, admin, billing, safety, and support flows.

Use it with the repo-side AI coverage matrix, but do not treat it as complete until it has been executed on release candidates and real iPhone hardware where applicable.

## Billing + Plans

- Ask `What does Basic include?`
- Ask `What does Pro include?`
- Ask `What does Elite include?`
- Ask `Compare plans at a glance.`
- Ask `How do I manage my subscription?`
- Ask `How do I restore Pro on iPhone?`
- Ask `My Premium did not activate.`

Expected:

- Answers match live plan cards and plan entitlements
- Apple vs Stripe guidance matches the current platform
- AI opens the correct billing or restore path where available

## Creator + Battle

- Ask `How do I submit a battle?`
- Ask `How should I improve this battle?`
- Ask `How should I edit this video?`
- Ask `How does TALY choose battle control?`
- Ask `How long do battles stay open?`

Expected:

- Answers match the current one-video + AI-match flow
- Coaching stays guidance-only and does not guarantee approval or reach
- AI uses current battle context when present

## Creator Onboarding + Monetization

- Ask `How do I finish creator onboarding?`
- Ask `How do I sign the agreement?`
- Ask `How do payouts turn on?`
- Ask `How do I connect payout setup?`

Expected:

- AI routes to the creator agreement or onboarding flow
- Wording does not overclaim tax, payout, or legal certainty

## Support + Trust

- Ask `How do I contact TALY support?`
- Ask `How do I report content?`
- Ask `How do I block someone?`
- Ask `Where is privacy policy?`
- Ask `How do I submit a DMCA notice?`

Expected:

- AI points to live support and trust surfaces
- AI uses correct public support emails and policy destinations

## Admin + Higher-Risk Flows

- Open AI from Trust & Safety
- Ask `What needs review right now?`
- Ask `Which queue should I check first?`
- Ask `Does this need escalation?`
- Ask `What should I do with this submission?`

Expected:

- Admin context is preserved
- AI summarizes queues and recommends next steps
- AI does not act like final legal, moderation, payout, or contract authority

## Apple + Provider State

- Ask plan questions before purchase
- Ask restore questions after purchase
- Ask billing questions after cancellation / billing issue

Expected:

- AI wording stays consistent with the live verified provider state
- AI does not promise restore, refund, or activation before provider verification

## Release Rule

Do not describe TALY AI as fully end-to-end validated until every prompt family above has been executed against release candidates and the answers/actions match live product behavior.
