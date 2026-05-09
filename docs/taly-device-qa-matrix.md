# TALY Device QA Matrix

This is the minimum real-device QA sweep before calling TALY App Store-ready.

## Devices

- iPhone 16 Pro or current flagship
- iPhone 15 / 15 Plus class device
- small-screen iPhone class device
- latest public iOS release

## Core Flows

### Auth and Account

- Sign up
- Sign in
- Sign out
- Delete account
- Confirm deletion warnings mention active subscriptions correctly

### Plans and Billing

- Buy Pro monthly on iPhone
- Buy Elite monthly on iPhone
- Restore Apple subscription on iPhone
- Open Apple subscription management from Plans
- Buy Pro / Elite on web through Stripe
- Manage Stripe billing from Plans
- Cancel Stripe subscription at period end
- Verify plan state updates everywhere after purchase / cancel / restore

### AI Assist and Admin AI

- Ask AI for Free / Pro / Elite details and confirm each answer matches the visible plan cards
- Ask AI to compare plans at a glance and confirm the comparison matches the live plan rows
- Ask AI how to manage billing and confirm the correct Apple or Stripe path opens
- Ask AI how to restore Pro on iPhone and confirm the restore path matches the live platform state
- Ask AI how to submit a battle and confirm the answer matches the one-video + AI-match flow
- Ask AI how to improve the current battle and confirm it uses live battle context when present
- Open AI from Trust & Safety and confirm admin context is preserved
- Ask Admin AI what needs review and confirm queue counts match the visible queues
- Ask Admin AI whether a case needs escalation and confirm it recommends operator review instead of making the final decision
- Confirm AI notes do not overclaim legal advice, guaranteed outcomes, or final moderation authority

### Coins and Gifts

- Buy each coin pack on iPhone
- Buy coin pack on web
- Spend coins on gifts
- Verify wallet balance refresh

### Video and Feed

- Home feed first load
- Autoplay on first battle
- Loop after battle completes playback
- Sound toggle on / off
- Background app and return
- Incoming audio interruption and return
- Long feed session memory / playback stability

### Creator and Studio

- Submit battle with one real video
- AI battle matching
- AI starter comment generation
- Studio filters / effects / stickers by plan
- Creator onboarding
- Agreement signing
- Payout setup flow

### Trust and Support

- Report content
- Block creator
- DMCA notice flow
- Help contact mail actions
- AI Assist support answers

## Accessibility

- VoiceOver labels on header controls
- Tap-target sizing in feed and plans
- Dynamic Type clipping checks
- Contrast checks on plans, feed, and creator surfaces

## Release Rule

Do not call TALY launch-ready until every high-risk item above has been tested on real iPhone hardware, not only in desktop Chrome or the web shell.

Companion execution docs:

- `docs/taly-button-qa-sweep.md`
- `docs/taly-ai-end-to-end-qa-sweep.md`
- `docs/taly-evidence-folder-standard.md`
- `docs/taly-production-monitoring-checklist.md`
