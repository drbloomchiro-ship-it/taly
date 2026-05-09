# TALY Apple Launch Readiness

This checklist tracks the remaining work required before TALY can be submitted to the App Store as a real iPhone app.

See also:

- `docs/taly-app-store-connect-packet.md`
- `docs/taly-live-dashboard-config-checklist.md`
- `docs/taly-button-qa-sweep.md`
- `docs/taly-ai-end-to-end-qa-sweep.md`
- `docs/taly-launch-day-runbook.md`
- `docs/taly-release-decision-log.md`
- `docs/taly-production-monitoring-checklist.md`
- `docs/taly-rollback-hotfix-plan.md`
- `docs/taly-feature-flag-matrix.md`
- `docs/taly-support-triage-playbook.md`
- `docs/taly-evidence-folder-standard.md`

## Current State

- TALY product surfaces, AI help, plans, coins, creator flows, trust pages, and account deletion exist in the web app.
- TALY now includes a native iOS shell in `ios/App` built with Capacitor.
- TALY now includes an `Info.plist`, `PrivacyInfo.xcprivacy`, a TALY app icon, a TALY launch screen, and a native `taly://` URL scheme.
- TALY now includes a native StoreKit bridge for coin purchases, Apple plan purchases, and Apple subscription restore inside the iPhone shell.
- Web plan billing now uses real Stripe subscription checkout/update flows instead of one-time payments.
- TestFlight signing, Apple product configuration, device validation, and final legal signoff still need to be completed outside this repo.

## Completed In Repo

### Native iOS shell

- Real Xcode project created at `ios/App/App.xcodeproj`
- Bundle identifier set to `com.taly.app`
- Capacitor config added at `capacitor.config.ts`
- Native build/sync scripts added to `package.json`
- TALY app icon added to the iOS asset catalog
- TALY-branded launch screen added
- TALY deep-link scheme registered as `taly://`

### Native privacy and permissions

- `Info.plist` now includes camera, microphone, photo-library read, and photo-library write usage descriptions
- `PrivacyInfo.xcprivacy` exists and is bundled in the app target
- Non-exempt encryption declaration added

### Native bridge scaffolding

- Native StoreKit message bridge added for TALY coin purchases
- Native StoreKit message bridge added for Pro / Elite Apple subscription purchase
- Native StoreKit restore path added for Apple subscriptions
- Web layer can now talk to the iOS shell through `talyStoreKit`

### Subscription infrastructure

- Apple plan product IDs now exist in the shared plan catalog
- Apple verification and restore server functions now exist
- Stripe web plans now use subscription mode and can update an existing Stripe subscription
- Stripe billing portal session function now exists for web subscription management
- Stripe branding should use legal entity `Talix Labs LLC` with statement descriptor `TALY`
- Client-side plan purchase flow now reads back verified provider state instead of only using local demo switching

## Required Before Submission

### Native iOS packaging

- Finalize Apple signing, team configuration, and release archive settings in Xcode
- Decide final production bundle ID if `com.taly.app` is only a staging identifier
- Add any final entitlements required by the production app
- Build and archive the iOS app in Xcode for TestFlight

### App Store billing

- Configure the matching App Store Connect subscription products for:
  - `com.taly.plan.pro.monthly`
  - `com.taly.plan.pro.annual`
  - `com.taly.plan.elite.monthly`
  - `com.taly.plan.elite.annual`
- Place Pro and Elite products in the same Apple subscription group and validate upgrade / downgrade behavior on device
- Complete Apple receipt / server verification end to end in sandbox / TestFlight
- Validate coin purchase verification against live Apple sandbox / TestFlight receipts

### Privacy and compliance

- Finalize App Privacy answers in App Store Connect
- Publish the final privacy policy URL and support URL
- Validate in-app account deletion against production account storage
- Validate retention behavior for content, moderation, and legal records

### UGC and trust

- Verify production reporting, blocking, moderation, and appeal flows
- Verify copyright / DMCA workflows and contact routing
- Confirm age rating, safety disclosures, and reviewer notes

### Submission QA

- Test on current iPhones with safe areas, keyboard, backgrounding, audio interruption, and low network
- Verify autoplay, loop, and sound behavior on device
- Verify subscriptions, coins, creator onboarding, payouts, account deletion, and restore flows on device
- Remove any remaining staging-only or reviewer-confusing behavior
- Execute `docs/taly-button-qa-sweep.md`
- Execute `docs/taly-ai-end-to-end-qa-sweep.md`
- Execute `docs/taly-launch-day-runbook.md`
- Store proof using `docs/taly-evidence-folder-standard.md`
- Record the go / no-go call in `docs/taly-release-decision-log.md`

### Operations readiness

- Confirm rollback and hotfix ownership using `docs/taly-rollback-hotfix-plan.md`
- Confirm production monitoring ownership using `docs/taly-production-monitoring-checklist.md`
- Confirm support escalation categories using `docs/taly-support-triage-playbook.md`
- Confirm feature disable paths using `docs/taly-feature-flag-matrix.md`

## In-Repo Signals Already Present

- In-app account deletion flow exists in the TALY profile surface
- Native Apple IAP bridge scaffolding now exists for coin purchases
- Unified server-side billing / entitlement logic exists in the product layer
- Public support contacts exist in the TALY trust/help surfaces:
  - `support@talyvote.com`
  - `privacy@talyvote.com`
  - `accessibility@talyvote.com`
  - `dmca@talyvote.com`

## Highest-Priority Next Step

Open the new iOS project in Xcode, complete signing + StoreKit product setup, run `npm run launch:check`, execute the real on-device TestFlight-ready validation pass, and then complete `docs/taly-launch-day-runbook.md`. TALY is materially closer now, but it is still not truthfully App Store-ready until those device-level, legal/compliance, and operations-readiness steps are complete.
