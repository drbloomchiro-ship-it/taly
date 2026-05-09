# TALY Native iOS Workflow

This document covers the current native iPhone shell that now lives beside the TALY web app.

## Files

- `capacitor.config.ts`
- `ios/App/App.xcodeproj`
- `ios/App/App/Info.plist`
- `ios/App/App/PrivacyInfo.xcprivacy`
- `ios/App/App/TalyBridgeViewController.swift`
- `ios/App/App/TalyStoreKitBridge.swift`

## Commands

- `npm run ios:copy`
  Builds the web app and copies the latest TALY web assets into the iOS app bundle.

- `npm run ios:sync`
  Builds the web app, copies assets, and syncs Capacitor plugins into the iOS project.

- `npm run ios:open`
  Opens the native TALY iOS project in Xcode.

## Current Native Behavior

- TALY opens in a real Capacitor iOS shell.
- TALY registers the `taly://` deep-link scheme.
- TALY includes Apple permission strings for:
  - Camera
  - Microphone
  - Photo library read
  - Photo library write
- TALY includes a native StoreKit message bridge for coin purchases.
- TALY includes a native StoreKit message bridge for Pro / Elite Apple plan purchases.
- TALY includes Apple subscription restore in the native shell.
- TALY can hand web subscribers to Stripe billing management from the Plans surface.

## Current Native Gaps

- Apple subscription products still need to be configured in App Store Connect and validated in the same subscription group.
- Receipt verification still needs full sandbox/TestFlight proof against real Apple environments.
- App Store signing, archive, and TestFlight upload still need to be completed in Xcode.
- Real device QA still needs to cover autoplay/audio, purchases, restore, deletion, and long-session video stability.

## Native Build Notes

- The project currently uses bundle identifier `com.taly.app`.
- The native shell is portrait-first on iPhone and supports landscape on iPad.
- The launch screen and app icon are TALY-branded instead of the default Capacitor assets.
- The shared Apple plan product IDs expected by TALY are:
  - `com.taly.plan.pro.monthly`
  - `com.taly.plan.pro.annual`
  - `com.taly.plan.elite.monthly`
  - `com.taly.plan.elite.annual`
