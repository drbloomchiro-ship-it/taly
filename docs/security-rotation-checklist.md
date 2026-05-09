# TALY Secret Rotation Checklist

Use this checklist outside the repository. Do not paste secret values into tickets, docs, commits, screenshots, or chat.

This checklist is a production release blocker after any local secret exposure. Do not redeploy production until every applicable provider value has been rotated and replaced.

1. Rotate any Supabase service role keys that were present in local workspace env files or Vercel env exports.
2. Rotate Stripe live/restricted keys and webhook signing secrets that were present in local workspace env files.
3. Revoke and recreate Apple private keys (`.p8`) that were present in the workspace.
4. Rotate Mux, Pixabay, monitoring, email, and any other provider tokens that were present in local workspace env files.
5. Replace production Vercel environment variables from the provider dashboards or Vercel project settings.
6. Replace local development env vars with the rotated values only after production is updated.
7. Confirm `~/.taly-secret-quarantine-20260509` is not synced by Time Machine, iCloud, Dropbox, shell history tooling, or backup scripts.
8. Delete local downloaded Vercel env exports and private key files after the replacements are verified and rollback is no longer needed.
9. Run `npm run release:security-gate` before commits, merge, and deployment promotion.
10. Confirm no `.env*`, `.p8`, `.pem`, `.key`, credential JSON, secret JSON, service-role, Stripe live-key, or Apple private-key files are tracked.

## Evidence To Record

- Rotation timestamp for each provider
- Person who rotated the value
- Production env var replacement timestamp
- Local env cleanup timestamp
- Secret scan result
- Quarantine backup exclusion confirmation
