# Vercel API Routing

TALY uses `vercel.json` rewrites as the public API contract.

- `/api/economy/*` rewrites to `api/economy-router.js` with an `action` query parameter.
- `/api/legal/*` rewrites to `api/legal-router.js` with an `action` query parameter.
- Stripe checkout routes use direct files under `/api/stripe/*` so payments do not cold-start the grouped API router.
- Grouped namespaces such as `/api/pixabay/*`, `/api/studio/*`, `/api/telemetry/*`, `/api/video/*`, and `/api/webhooks/*` rewrite to `api/api-router.js`.
- `api/api-router.js` imports canonical handlers for grouped namespaces from `server/_routes/<namespace>/<route>.js`.

When adding or renaming an API route:

1. Add or update the handler under `server/_routes` or a direct `api/<namespace>` function.
2. Register it in `api/api-router.js` only when it belongs to a grouped namespace.
3. Add or update the `vercel.json` rewrite when the route uses the grouped router.
4. Update `api/api-router.rewrites.test.js` so the rewrite and router registry stay in sync.
