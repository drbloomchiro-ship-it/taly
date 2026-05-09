# TALY Security Production Release Gates

Status: conditionally ready for production. The remediation is not complete until every blocker below is closed for the live deployment.

## Blockers Before Redeploy

1. Rotate every secret that existed in quarantined local files, including Supabase service-role keys, Stripe live/restricted/webhook secrets, Apple `.p8` keys, Vercel environment values, Mux secrets, and any other provider tokens.
2. Replace production and local environment variables with the newly rotated values.
3. Apply `docs/security-critical-rls-remediation.sql` or the equivalent current master SQL to the live Supabase project.
4. Configure production `CRON_SECRET` in Vercel and verify cron endpoints accept only `Authorization: Bearer $CRON_SECRET`.
5. Assign admin users through Supabase `app_metadata`, such as `app_metadata.role = "admin"` or `app_metadata.taly_admin = true`. Do not authorize admins from user-controlled metadata.

## Manual Production Verification

- `users` is not publicly readable through anon or authenticated clients.
- `payments` denies anon and normal authenticated client access.
- `public_profiles` exposes only intended public fields: `id`, `username`, `display_name`, `avatar_url`, and timestamps.
- Owner-only tables still work for their owner.
- Service/admin paths work only from server-side service-role code.
- If `public_profiles` ever becomes a view, it uses `security_invoker = true` on Postgres 15+ or has access restricted so it cannot bypass RLS.
- Cron jobs are idempotent, because production invocations can overlap or be delivered more than once.

## Merge Checks

- Run `npm run release:security-gate`.
- Confirm the GitHub workflow `.github/workflows/security-release-gate.yml` is required for merge or deployment promotion.
- Confirm `~/.taly-secret-quarantine-20260509` is not synced by Time Machine, iCloud, Dropbox, shell history tooling, or backup scripts.
- Confirm `.vercelignore` does not exclude API route wrappers, shared API libraries, app source, `public`, `package.json`, `package-lock.json`, `vercel.json`, `vite.config.js`, or `index.html`.
- Treat the current Pixabay rate limiter as an in-memory guard only until a durable cross-instance limiter is configured or explicitly accepted for launch risk.
- Confirm Mux ingest rejects redirects, mixed-case schemes, encoded cross-user Supabase paths, localhost, IPv4 private networks, and IPv6 private/local hosts.
- Confirm client-safe errors still leave structured server logs for incident response.

## Suggested Merge Note

### Summary

Adds a production security release gate that blocks release unless the repository passes the canonical security gate command: secret scanning, `.vercelignore` runtime guard validation, audit checks, tests, production build, and content guard verification.

### Changes

- Added `npm run release:security-gate`
- Added GitHub Actions workflow for the security release gate
- Added `.vercelignore` verification script
- Tightened secret scanning for committed env, key, credential, and secret files
- Hardened Mux ingest URL validation against redirects, mixed-case schemes, private/local IPv6 hosts, and encoded cross-user URL cases
- Added production release-gate documentation
- Updated rotation checklist, launch runbook, release decision log, monitoring checklist, and video setup notes
- Cleared high-severity audit blocker by overriding `localtunnel`'s Axios dependency to `axios@1.16.0`

### Verification

The canonical release gate command now includes the build/content guard/audit path.

- `npm run release:security-gate`
- 104 tests passed
- Production build passed
- Content guard passed
- `npm audit --audit-level=high` reports `0 vulnerabilities`
- `npm ls axios` resolves `localtunnel -> axios@1.16.0`

### Release Caveat

This local folder is not a Git checkout, so branch protection and required-status settings must be verified in the real GitHub repository.

Code-side remediation is green, but production remains blocked until the live operational actions are completed:

- Rotate exposed secrets
- Replace production env vars
- Apply Supabase SQL to the live project
- Configure `CRON_SECRET`
- Assign admin `app_metadata`
- Record the durable Pixabay rate-limit decision

References: [Supabase RLS docs](https://supabase.com/docs/guides/database/postgres/row-level-security), [Vercel cron docs](https://vercel.com/docs/cron-jobs/manage-cron-jobs).
