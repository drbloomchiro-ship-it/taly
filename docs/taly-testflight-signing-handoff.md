# TALY TestFlight + Signing Handoff

Use this handoff when moving TALY from repo-ready state into real Xcode signing, archive, and TestFlight upload.

Companion docs:

- `docs/taly-app-store-connect-packet.md`
- `docs/taly-live-dashboard-config-checklist.md`
- `docs/taly-device-qa-matrix.md`
- `docs/taly-button-qa-sweep.md`
- `docs/taly-ai-end-to-end-qa-sweep.md`

## Current Repo State

- Native iOS project exists at `ios/App/App.xcodeproj`
- Bundle identifier is `com.taly.app`
- `Info.plist` and `PrivacyInfo.xcprivacy` are bundled
- TALY app icon and TALY launch screen are in place
- StoreKit bridge supports:
  - coin purchases
  - Pro / Elite Apple subscription purchases
  - Apple subscription restore

## Xcode Signing Setup

1. Open `ios/App/App.xcodeproj` in full Xcode.
2. Select the `App` target.
3. In `Signing & Capabilities`:
   - choose the Apple Developer Team
   - confirm `Automatically manage signing`
   - confirm the final production bundle identifier
4. Verify the app name, display name, version, and build number.

## App Store Connect Prerequisites

Create or verify these subscription products:

- `com.taly.plan.pro.monthly`
- `com.taly.plan.pro.annual`
- `com.taly.plan.elite.monthly`
- `com.taly.plan.elite.annual`

Important:

- Put Pro / Elite monthly and annual products in the same subscription group.
- Confirm localizations, pricing, review screenshots, and review notes are complete.

## Stripe Web Billing Prerequisites

Set live Stripe values for:

- `STRIPE_PRO_MONTHLY_PRICE_ID`
- `STRIPE_PRO_ANNUAL_PRICE_ID`
- `STRIPE_ELITE_MONTHLY_PRICE_ID`
- `STRIPE_ELITE_ANNUAL_PRICE_ID`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `TALY_PUBLIC_APP_ORIGIN`

Stripe account branding should be:

- Business name: `Talix Labs LLC`
- Statement descriptor: `TALY`

## Native Build Flow

1. Run `npm run launch:check`.
2. Run `npm run ios:sync`.
3. Archive from Xcode using the `App` scheme.
4. Validate archive signing.
5. Upload to TestFlight.
6. Install from TestFlight on real devices and validate:
   - sign in
   - plan purchase
   - restore purchase
   - manage subscription
   - coin purchase
   - account deletion
   - autoplay, loop, and sound
   - button-by-button sweep from `docs/taly-button-qa-sweep.md`
   - AI sweep from `docs/taly-ai-end-to-end-qa-sweep.md`

## Known External Blockers

- This repo cannot finish signing or TestFlight upload without full Xcode and Apple account access.
- This repo cannot prove Apple receipt verification without real sandbox / TestFlight purchase attempts.
