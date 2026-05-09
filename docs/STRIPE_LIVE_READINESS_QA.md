# Stripe Live-Readiness QA

Use this compact checklist before promoting billing changes to production. Keep webhook behavior unchanged unless a test or production trace identifies a concrete bug.

## Billing State Reflection

- Active subscription: complete Stripe Checkout for Pro and Elite, return to `/billing/success`, and confirm the Plans page shows the paid tier as active with paid feature gating unlocked.
- Canceled but active until period end: cancel from the Stripe portal, refresh Plans, and confirm the paid tier remains active with an access-ending banner and a visible Manage billing action.
- Expired or fully canceled subscription: advance/cancel until the period is no longer active, refresh Plans, and confirm Free gating is restored while the prior paid tier is named as ended.
- Failed payment / unpaid: force `past_due` and `unpaid` subscription states from Stripe test tools, refresh Plans, and confirm billing risk is shown without granting unpaid Elite/Pro access.
- Recovered subscription: pay the failed invoice or reactivate the subscription, refresh Plans, and confirm the paid tier and paid feature gates return.

## Coin Purchase Finalization

- Successful coin checkout: complete a Stripe coin pack purchase, return to Coins, and confirm the persisted wallet balance increases by the pack amount.
- Retry / refresh safety: reload the return page and the Coins page several times with the same checkout session, and confirm the wallet does not increase again.
- Cross-account safety: sign out, sign in as another account, and confirm the original checkout session cannot finalize into the wrong wallet.

## Production Smoke

- Broken buttons: check plan cards, yearly/monthly toggle, Manage billing, Restore access, coin pack buttons, sign-in/sign-up buttons, vote buttons, share buttons, and video studio controls.
- Mobile layout: verify `/plans`, `/coins`, `/auth/signin`, `/auth/signup`, `/battles`, `/notifications`, and `/edit-videos` at 390px width for overlap, clipped labels, and unreachable controls.
- Auth: verify email sign-up, email verification callback, sign-in, password reset, Google callback, Apple callback, sign-out, and protected-route redirects.
- Stripe wiring: verify live price IDs, live secret key, checkout success/cancel URLs, billing portal URL, and authenticated user/customer matching.
- Webhook health: verify `checkout.session.completed`, `payment_intent.succeeded`, `customer.subscription.updated`, `customer.subscription.deleted`, and `invoice.payment_failed` logs are accepted and idempotent.
- Pro / Elite gating: verify Pro tools unlock for Pro and Elite, Elite-only tools stay locked for Pro, and all paid tools lock when a subscription is expired or unpaid.
- Video rendering: verify battle feed videos, shared video routes, profile media cards, upload preview, and studio preview render with fallback states when media is missing.
- Voting: verify signed-out voting prompts auth, signed-in voting records one vote per battle, winner lock conditions still work, and repeated clicks do not duplicate remote votes.
- Notifications: verify signed-out notification page gates correctly and signed-in notification items navigate to their targets.
- Runtime health: run build and targeted tests, then smoke the deployed site for console errors.
