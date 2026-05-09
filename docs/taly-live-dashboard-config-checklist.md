# TALY Live Dashboard Config Checklist

Use this checklist when moving TALY from repo-ready state into live Apple, Stripe, and production dashboard configuration.

## Apple Developer + App Store Connect

- App name: `TALY`
- Legal entity / seller: `Talix Labs LLC`
- Bundle identifier: `com.taly.app`
- URL scheme: `taly://`
- Display name: `TALY`
- Privacy manifest bundled: `ios/App/App/PrivacyInfo.xcprivacy`
- Info plist bundled: `ios/App/App/Info.plist`

## Apple Subscription Products

Create or confirm:

- `com.taly.plan.pro.monthly`
- `com.taly.plan.pro.annual`
- `com.taly.plan.elite.monthly`
- `com.taly.plan.elite.annual`

Rules:

- Put all Pro / Elite durations in the same subscription group
- Confirm upgrade, downgrade, and restore behavior in sandbox and TestFlight
- Add localization, pricing, screenshots, and review notes

## Apple Coin Products

Create or confirm:

- `com.taly.coins.100`
- `com.taly.coins.500`
- `com.taly.coins.1000`
- `com.taly.coins.2200`
- `com.taly.coins.5000`
- `com.taly.coins.10000`

## Apple / Server Secrets

Set or confirm:

- `APPLE_BUNDLE_ID`
- `APPLE_SHARED_SECRET`
- `APPLE_PRO_MONTHLY_PRODUCT_ID`
- `APPLE_PRO_ANNUAL_PRODUCT_ID`
- `APPLE_ELITE_MONTHLY_PRODUCT_ID`
- `APPLE_ELITE_ANNUAL_PRODUCT_ID`
- `APPLE_COIN_PACK_100_PRODUCT_ID`
- `APPLE_COIN_PACK_500_PRODUCT_ID`
- `APPLE_COIN_PACK_1000_PRODUCT_ID`
- `APPLE_COIN_PACK_2200_PRODUCT_ID`
- `APPLE_COIN_PACK_5000_PRODUCT_ID`
- `APPLE_COIN_PACK_10000_PRODUCT_ID`

## Stripe Billing + Coins

Set or confirm:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRO_MONTHLY_PRICE_ID`
- `STRIPE_PRO_ANNUAL_PRICE_ID`
- `STRIPE_ELITE_MONTHLY_PRICE_ID`
- `STRIPE_ELITE_ANNUAL_PRICE_ID`
- `STRIPE_COIN_PACK_100_PRICE_ID`
- `STRIPE_COIN_PACK_500_PRICE_ID`
- `STRIPE_COIN_PACK_1000_PRICE_ID`
- `STRIPE_COIN_PACK_2200_PRICE_ID`
- `STRIPE_COIN_PACK_5000_PRICE_ID`
- `STRIPE_COIN_PACK_10000_PRICE_ID`

Stripe account branding should be:

- Business name: `Talix Labs LLC`
- Statement descriptor: `TALY`

## Web + Base44 Configuration

Set or confirm:

- `TALY_PUBLIC_APP_ORIGIN`
- `VITE_BASE44_APP_ID`
- `VITE_BASE44_APP_BASE_URL`

Recommended production origin:

- `https://www.talyvote.com`

## Signing + Release

Set or confirm in Xcode:

- Apple Developer Team
- Automatically managed signing
- Distribution certificate
- App Store provisioning profile
- Marketing version
- Build number
- Archive succeeds with the `App` scheme

## Public Links

Set or confirm:

- Marketing URL: `https://www.talyvote.com`
- Support URL: `https://www.talyvote.com/#policy-help`
- Privacy URL: `https://www.talyvote.com/#privacy-policy`

## Release Rule

Do not mark TALY live-ready until every value above is configured in the live dashboards and verified against a real archive / TestFlight build. Confirm operational controls in `docs/taly-feature-flag-matrix.md`, launch sequencing in `docs/taly-launch-day-runbook.md`, and post-deploy monitoring in `docs/taly-production-monitoring-checklist.md`.
