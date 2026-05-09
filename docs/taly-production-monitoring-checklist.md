# TALY Production Monitoring Checklist

Use this checklist after production deploys, TestFlight uploads, App Review submission, launch day, and any P0/P1 hotfix.

For the first launch week, run this at least daily. Run it immediately after every production deploy.

## Core App Health

- Home opens from the production URL
- iOS TestFlight build opens to the expected TALY surface
- Sign up works
- Sign in works
- Sign out works
- Profile opens
- Account deletion flow is reachable and warns about active subscriptions where applicable

## Video and Battle Health

- Home feed loads battle content
- First video autoplays where platform rules allow
- Looping works after video end
- Sound toggle works
- Long scroll does not freeze playback
- Share links resolve
- Submit battle flow reaches upload/creation state

## Billing and Entitlements

- Apple Pro purchase verifies in the intended environment
- Apple Elite purchase verifies in the intended environment
- Apple restore returns the expected provider state
- Apple coin purchase verifies and wallet updates
- Stripe plan checkout opens on web
- Stripe billing portal opens on web
- Stripe coin checkout opens on web
- Stripe webhooks are current and not repeatedly failing
- Entitlement state updates across Plans, AI guidance, and gated features

## AI Assist

- AI opens from the header
- AI explains Free, Pro, and Elite consistently with live plan cards
- AI gives platform-correct billing guidance for Apple vs Stripe
- AI explains battle submission accurately
- AI routes support, privacy, DMCA, report, and block questions to live surfaces
- Admin AI does not overclaim legal, moderation, payout, or contract authority

## Trust, Safety, and Legal

- Report content flow works
- Block creator flow works
- DMCA path is reachable
- Privacy Policy is reachable
- Help/support path is reachable
- Accessibility contact is visible
- In-app account deletion is reachable from Profile
- Support emails route to the correct mailbox or workflow

## Dashboard and Provider Checks

- Supabase auth errors are not spiking
- Supabase database errors are not spiking
- Supabase storage/media errors are not spiking
- Stripe webhook delivery is healthy
- Apple receipt verification logs are clean for recent purchases
- Vercel deployment/runtime logs do not show repeated production exceptions

## Security Remediation Checks

- Rotated production secrets are active and old provider keys are revoked
- Live Supabase RLS blocks public `users` reads
- Live Supabase RLS blocks anon/authenticated `payments` reads and writes
- `public_profiles` returns only intended public fields
- Owner-only rows still work for the owning authenticated user
- Service/admin paths work only from server-side code
- `public_profiles` is a table, or any view uses `security_invoker` / restricted access
- Admin users have Supabase `app_metadata` claims, not user-controlled metadata claims
- Vercel cron requests include the expected `Authorization` bearer secret
- Cron jobs can safely tolerate overlap or duplicate delivery
- Mux ingest rejects redirecting, mixed-case scheme, non-HTTPS, cross-user, localhost, and private/local IPv4 or IPv6 URLs
- Pixabay rate limiting is durable across production instances, or the launch risk is explicitly accepted

## Evidence

Store screenshots, screen recordings, and log snippets according to `docs/taly-evidence-folder-standard.md`.

Minimum evidence after launch-day deploy:

- Production home screenshot
- TestFlight home screenshot
- Apple restore proof
- Stripe checkout or billing portal proof
- AI plan answer proof
- Report/block proof
- Account deletion reachability proof
- Supabase RLS proof
- Cron auth proof
- Secret rotation proof

## Release Rule

Do not call a launch, hotfix, or App Review submission stable until the high-risk checks above have fresh evidence for the exact build or deployment being evaluated.
