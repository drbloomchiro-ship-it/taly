# TALY Web

TALY is a short-form battle video app where viewers watch two sides, vote for the stronger clip, and follow creators as real audience momentum builds.

## Core Surfaces

- `Battles`: the primary watch, vote, result, and share loop.
- `Search`: discovery for battles, creators, and hashtags.
- `Upload`: creator entry point for new battle submissions.
- `Creator Dashboard` and `Creator Studio`: creator setup, editing, and growth tools.
- `Plans`, `Coins`, and `Wallet`: account economy surfaces.
- `Help`, `Safety`, `Terms`, `Privacy`, and `Accessibility`: support and trust surfaces.

## Local Development

1. Install dependencies with `npm install`.
2. Create `.env.local` with the required Base44, Supabase, Stripe, Apple, and public site variables for the environment you are testing.
3. Run `npm run dev`.

### Video Content Scan

Battle uploads use `/api/studio/moderate-battle-video` to sample video frames, transcribe audio, check audio profanity, and classify activities such as dancing, cooking, skating, surfing, and singing before matching.

Required for real AI scanning:

- `OPENAI_API_KEY`

Optional model overrides:

- `OPENAI_TRANSCRIBE_MODEL`
- `OPENAI_VISION_MODEL`

If `OPENAI_API_KEY` is missing, uploads are marked for review instead of being falsely approved.

## Verification

Use these before release or publish:

- `npm run build`
- `npm run lint`
- `npm run launch:check`
- Manual QA from `docs/taly-button-qa-sweep.md`
- Production monitoring from `docs/taly-production-monitoring-checklist.md`
- Million-video Supabase hardening from `docs/supabase-million-video-readiness.sql`

## Release Notes

Release decisions, evidence, known risks, and go/no-go calls belong in `docs/taly-release-decision-log.md`.
