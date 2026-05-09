# Canonical TALY App

The deployable TALY web app is:

`/Users/amberbloom/Taly App/taly-versus-live (1)`

Treat sibling folders and loose files under `/Users/amberbloom/Taly App` as archived source snapshots or local artifacts unless a task explicitly says otherwise. Vercel builds should be run from the canonical app directory only.

Current protections:

- Workspace root `.gitignore` excludes archived sibling snapshots and loose root artifacts.
- App `.vercelignore` excludes local env/key files, generated folders, iOS build output, and known archive/artifact names.
- API routes are routed through the canonical app's `vercel.json`, not through sibling folders.
