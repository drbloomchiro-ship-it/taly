# Vercel API Routing

TALY uses `vercel.json` rewrites as the public API contract.

- `/api/economy/*` rewrites to `api/economy-router.js` with an `action` query parameter.
- `/api/legal/*` rewrites to `api/legal-router.js` with an `action` query parameter.
- Grouped namespaces such as `/api/stripe/*`, `/api/pixabay/*`, `/api/studio/*`, `/api/telemetry/*`, `/api/video/*`, and `/api/webhooks/*` rewrite to `api/api-router.js`.
- `api/api-router.js` imports canonical handlers from `api/_routes/<namespace>/<route>.js`.
- Files under `api/<namespace>/` are compatibility wrappers only. New route logic should live under `api/_routes`.

When adding or renaming an API route:

1. Add or update the handler under `api/_routes`.
2. Register it in `api/api-router.js` when it belongs to a namespace.
3. Add or update the `vercel.json` rewrite.
4. Update `api/api-router.rewrites.test.js` so the rewrite and router registry stay in sync.
