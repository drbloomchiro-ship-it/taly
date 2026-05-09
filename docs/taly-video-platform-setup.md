# TALY Video Platform Setup

This build is ready to use Mux as the adaptive video layer for Home, Battles, and Live. Until Mux credentials are added, TALY keeps using the existing Supabase video URLs so upload and playback do not break.

## 1. Add Mux environment variables in Vercel

Create a Mux access token with Video read/write access, then add these Vercel environment variables for Production and Preview:

```bash
MUX_TOKEN_ID=...
MUX_TOKEN_SECRET=...
MUX_WEBHOOK_SECRET=...
MUX_BACKFILL_SECRET=...
VITE_MUX_DATA_ENV_KEY=...
```

Optional tuning variables:

```bash
MUX_VIDEO_QUALITY=basic
MUX_MAX_RESOLUTION_TIER=1080p
MUX_HLS_MAX_RESOLUTION=720p
```

`MUX_HLS_MAX_RESOLUTION=720p` is a good default for TikTok-style swipe feeds because it keeps startup fast while still looking sharp on phones.

`VITE_MUX_DATA_ENV_KEY` is the Mux Data environment key from the Data dashboard. It is used by the browser to send playback quality and engagement metrics. It is different from the server-side Mux Video API token.

## 2. Add the Mux webhook

In the Mux dashboard, create a webhook pointing to:

```text
https://www.talyvote.com/api/webhooks/mux
```

Subscribe to these events:

```text
video.asset.ready
video.asset.errored
video.asset.updated
video.asset.static_rendition.ready
video.asset.static_rendition.errored
video.upload.asset_created
```

Copy the webhook signing secret into `MUX_WEBHOOK_SECRET`.

## 3. Redeploy TALY

After the environment variables are saved, redeploy the Vercel production deployment. New battle uploads will request a Mux asset, store the playback metadata on the battle, and the feed will prefer Mux HLS when the asset is ready.

## 4. Verify ingest URL protection

Before launch, run the Mux ingest tests and verify production logs show client-safe errors with structured server diagnostics:

```bash
npm test -- api/_routes/video/mux-ingest.test.js
```

Mux ingest should accept only TALY-owned or verified user-owned Supabase battle video URLs. It should reject redirects, mixed-case schemes, non-HTTPS schemes, localhost, private/local IPv4 and IPv6 hosts, encoded cross-user Supabase paths, and unapproved external hosts before handing an ingest URL to Mux.

## 5. Backfill existing battle videos

Run this in small batches after the Mux credentials are live:

```bash
curl -X POST https://www.talyvote.com/api/video/mux-backfill \
  -H "Authorization: Bearer $MUX_BACKFILL_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"limit":10}'
```

Repeat until it returns `"count":0`. The endpoint skips videos that already have Mux playback metadata.

## What this changes

- New uploads still land in Supabase first, then TALY asks Mux to transcode them.
- Home, Battles, and Live prefer adaptive Mux HLS once the asset is ready.
- Existing Supabase MP4 URLs remain as fallback while Mux prepares or if credentials are absent.
- The webhook updates stored battle metadata when Mux finishes processing or static renditions become ready.
