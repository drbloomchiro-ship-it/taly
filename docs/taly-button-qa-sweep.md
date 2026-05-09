# TALY Button QA Sweep

This is the final button-by-button manual QA checklist for TALY.

Run it on real iPhone hardware and again in the web app where web billing or desktop-specific flows apply.

## Header + Global Navigation

- TALY logo opens the expected home surface
- Header menu opens and closes
- `AI Assist` opens TALY AI and focuses the input
- Search opens and returns results
- Global sound toggle updates video sound correctly
- Footer `Programs` menu opens and routes correctly
- Footer `Policies` menu opens and routes correctly

## Home Arena

- Vote buttons work for each side
- Comment button opens comments
- Gift button opens gifting
- Hashtag interactions open the expected route
- Sponsored / TALY promo actions open the right surface
- Countdown and post-vote states remain interactive

## Plans

- Monthly / Annual toggle switches cleanly
- Free / Pro / Elite CTA buttons route correctly by current plan state
- `Manage billing` opens Apple subscription management on iPhone or Stripe billing on web
- `Restore access` triggers Apple restore on iPhone and recovery messaging elsewhere
- `Ask TALY AI` opens AI Assist in plan context

## Coins

- Each coin pack button starts the correct provider flow
- Pending / loading states resolve cleanly
- Wallet balance refreshes after purchase

## Auth + Profile

- Sign up
- Sign in
- Sign out
- Profile edit actions
- Saved content actions
- Account deletion flow
- Billing warning before deletion

## Community

- Message / conversation actions
- Alert actions
- Featured Community profile jumps

## Discover + Search

- Search query submit
- Search result selection
- Hashtag result selection
- Creator result selection

## Live + Rankings

- Leaderboards tab switches
- Past Winners tab switches
- Winner detail open / close
- Live room entry actions

## Creator Surfaces

- Submit battle
- Upload video
- AI match preview
- Review submit button
- Creator Studio filters
- Creator Studio effects
- Creator Studio stickers
- Creator Dashboard actions
- Creator Agreement actions
- Creator onboarding modal actions

## Trust + Support

- Help contact mail actions
- Report actions
- Block actions
- Privacy actions
- Accessibility actions
- DMCA actions

## Advertising + Contracts

- Campaign builder actions
- Review / upload actions
- Contract open / sign actions
- Billing actions
- Oversight actions

## Release Rule

Do not call TALY button-complete until every section above has been manually executed on the target release build and all blockers are resolved.
