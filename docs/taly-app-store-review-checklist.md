# TALY App Store Review Checklist

Use this before calling TALY ready for TestFlight or App Review.

Companion docs:

- `docs/taly-app-store-connect-packet.md`
- `docs/taly-button-qa-sweep.md`
- `docs/taly-ai-end-to-end-qa-sweep.md`
- `docs/taly-live-dashboard-config-checklist.md`
- `docs/taly-launch-day-runbook.md`
- `docs/taly-release-decision-log.md`
- `docs/taly-evidence-folder-standard.md`
- `docs/taly-rollback-hotfix-plan.md`

## App Packaging

- Open `ios/App/App.xcodeproj` in Xcode
- Confirm signing team and bundle ID
- Confirm version and build number
- Build for simulator
- Build for device
- Archive successfully

## Core Product QA

- Home feed opens without clipped layout on current iPhones
- Videos autoplay correctly
- Videos loop correctly
- Sound toggle works correctly
- Search opens and returns results
- AI Assist opens from the header and answers TALY product questions
- Plans page fits correctly on iPhone screens
- Coins page opens and purchase paths resolve correctly by platform
- Account deletion flow works end to end

## Billing QA

- iPhone coin purchases route through Apple IAP only
- Web coin purchases route through Stripe only
- Plan states update correctly for Free / Pro / Elite
- Billing issue states show correct messaging
- Restore flow works for Apple purchases

## Trust / Compliance QA

- Report flow works
- Block flow works
- DMCA path works
- Support links and emails are visible where expected
- Privacy and accessibility pages are reachable
- Reviewer is not shown staging or internal-only surfaces

## Reviewer Notes To Prepare

- Test account credentials
- Any required demo content or reviewer path notes
- Apple billing explanation for in-app digital purchases
- Support URL
- Privacy Policy URL
- Account deletion instructions
- Final App Store Connect listing copy from `docs/taly-app-store-connect-packet.md`
- Evidence folder for the exact build under review
- Release decision log entry marked Go

## Operations QA

- Confirm rollback owner and feature disable paths
- Confirm support triage owner for App Review questions
- Confirm production monitoring owner for the first launch window
- Confirm evidence has been stored for high-risk flows

## External Signoff Still Required

- Legal review of contracts, policies, arbitration, taxes, payouts, and retention
- Compliance review of App Privacy answers
- Final App Store Connect metadata review
