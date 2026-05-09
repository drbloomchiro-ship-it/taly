# TALY Share URL Workflow

Use these commands when you want a public URL for the local TALY app.

## Fresh share server

Starts a clean Vite server on port `5174` and opens a public LocalTunnel URL.

```bash
npm run share
```

## Tunnel an existing local server

If TALY is already running on `http://127.0.0.1:5173`, reuse that server instead of starting a second one.

```bash
npm run share:existing
```

## Reuse a preferred share URL when available

Ask LocalTunnel for a preferred subdomain. If it is already taken, the script falls back to a random public URL automatically.

```bash
TALY_SHARE_SUBDOMAIN=my-taly-demo npm run share
```

## Notes

- The tunnel is temporary and stays live only while the command is running.
- Vite is configured to allow the common tunnel hosts used by this workflow.
- Additional allowed tunnel hosts can be added with `TALY_DEV_ALLOWED_HOSTS=host1,host2`.
