# TALY Support Triage Playbook

Use this playbook for production support, TestFlight feedback, App Review questions, and launch-week issue triage.

Support contacts:

- General support: `support@talyvote.com`
- Privacy: `privacy@talyvote.com`
- Accessibility: `accessibility@talyvote.com`
- DMCA: `dmca@talyvote.com`

## Triage Rules

- Start by identifying the user, platform, time, and affected feature
- Ask for screenshots or screen recordings when helpful
- Never ask for full card numbers, passwords, private keys, or Apple/Stripe secrets
- Do not promise refunds, legal outcomes, tax treatment, content approval, payout timing, or guaranteed reach
- Escalate privacy, deletion, payment, DMCA, and safety issues immediately

## Billing Issue

Common signals:

- Subscription did not activate
- Restore failed
- Coin balance did not update
- User was charged but sees Free plan
- Stripe checkout succeeded but plan is unchanged

Check:

- Platform: iPhone Apple IAP or web Stripe
- Product or price ID
- Provider transaction/session ID if available
- Verified entitlement state
- Webhook or receipt verification logs

Do not promise:

- Refund approval
- Immediate activation before verification
- Apple or Stripe policy exceptions

Escalate as P0/P1 if money moved and entitlement state is wrong.

## Account Deletion or Privacy Request

Common signals:

- User wants account deleted
- User cannot find deletion
- User asks what data TALY keeps
- User asks about retention

Check:

- User identity and account email
- Whether the in-app deletion flow is reachable
- Active subscription warning state
- Whether legal, safety, moderation, or transaction retention applies

Route:

- Privacy questions to `privacy@talyvote.com`
- General deletion navigation to support

Escalate immediately if deletion fails or affects the wrong account.

## Report, Block, Safety, or Moderation Issue

Common signals:

- User reports content or another creator
- Block did not work
- Content appears abusive, unsafe, or illegal
- User asks for appeal or moderation review

Check:

- Content URL or creator handle
- Report submission status
- Block state
- Whether moderation/admin queues show the case

Do not promise:

- Specific takedown outcome
- Final legal determination
- Exact enforcement timing

Escalate credible safety risk immediately.

## Copyright / DMCA Issue

Common signals:

- User claims copied content
- User asks to submit a DMCA notice
- User asks about counter-notice

Route:

- Send DMCA matters to `dmca@talyvote.com`
- Point to the Copyright / DMCA surface in the app

Do not:

- Give legal advice
- Decide ownership in support
- Promise removal without process review

## Creator Onboarding, Agreement, or Payout Issue

Common signals:

- Creator cannot finish onboarding
- Agreement signing failed
- Payout setup does not open
- Creator asks when they will be paid

Check:

- Creator profile state
- Agreement acceptance state
- Payout onboarding state
- Any dashboard errors

Do not promise:

- Tax advice
- Payout eligibility
- Exact payout date without verified provider state

Escalate payout state mismatches.

## Upload, Video, or Battle Issue

Common signals:

- Upload failed
- Video will not play
- Battle did not submit
- Matchup appears wrong
- Share link is broken

Check:

- Device and browser/app version
- File type and size
- Network state
- Upload/storage logs
- Battle record and asset state
- Supabase Storage Settings global file size limit; Free projects cap uploads at 50 MB, and the `battle-videos` bucket must stay at or below that global limit

Escalate if uploads fail broadly or content becomes associated with the wrong account.

## AI Assist Issue

Common signals:

- AI gives outdated plan guidance
- AI promises approval, refund, payout, or legal outcome
- AI routes to the wrong platform path

Check:

- Prompt
- Page/context where AI opened
- User plan/provider state
- Visible plan cards or support surfaces

Escalate if AI guidance creates payment, legal, privacy, or safety risk.

## Release Rule

Every support issue that touches payments, privacy, deletion, safety, DMCA, or payout state must have an owner, evidence, and an escalation decision.
