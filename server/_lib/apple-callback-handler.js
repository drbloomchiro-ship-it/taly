const TALY_APP_ORIGIN = "https://www.talyvote.com";
const TALY_APP_ORIGINS = [TALY_APP_ORIGIN, "https://talyvote.com"];

function parseBodyString(rawBody = "") {
  const trimmed = String(rawBody || "").trim();

  if (!trimmed) {
    return {};
  }

  try {
    return JSON.parse(trimmed);
  } catch {}

  return Object.fromEntries(new URLSearchParams(trimmed));
}

function readRequestBody(req) {
  if (!req || req.method !== "POST") {
    return Promise.resolve({});
  }

  if (req.body && typeof req.body === "object") {
    return Promise.resolve(req.body);
  }

  if (typeof req.body === "string") {
    return Promise.resolve(parseBodyString(req.body));
  }

  return new Promise((resolve) => {
    let rawBody = "";

    req.on("data", (chunk) => {
      rawBody += chunk;
    });
    req.on("end", () => {
      resolve(parseBodyString(rawBody));
    });
    req.on("error", () => {
      resolve({});
    });
  });
}

function buildCallbackPayload(params) {
  const rawUser = params.get("user") || "";
  let user = null;

  if (rawUser) {
    try {
      user = JSON.parse(rawUser);
    } catch {
      user = rawUser;
    }
  }

  return {
    type: "taly.appleSignIn",
    provider: "apple",
    idToken: params.get("id_token") || "",
    code: params.get("code") || "",
    state: params.get("state") || "",
    user,
    error: params.get("error") || "",
    errorDescription: params.get("error_description") || params.get("error") || "",
  };
}

function buildFallbackUrl(payload) {
  const url = new URL("/auth/callback", TALY_APP_ORIGIN);

  if (payload.error || payload.errorDescription) {
    url.searchParams.set("provider", "apple");
    url.searchParams.set("error", payload.error || "apple_sign_in_failed");
    url.searchParams.set("error_description", payload.errorDescription || "Apple sign-in failed.");
    return url.toString();
  }

  const hash = new URLSearchParams({
    provider: "apple",
    id_token: payload.idToken || "",
    code: payload.code || "",
    state: payload.state || "",
  });
  url.hash = hash.toString();
  return url.toString();
}

function escapeScriptJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export default async function handleAppleCallback(req, res) {
  const requestUrl = new URL(req.url || "/api/auth/callback/apple", TALY_APP_ORIGIN);
  const body = await readRequestBody(req);
  const params = new URLSearchParams(requestUrl.search);

  Object.entries(body || {}).forEach(([key, value]) => {
    if (value === undefined || value === null) {
      return;
    }

    params.set(key, typeof value === "string" ? value : JSON.stringify(value));
  });

  const payload = buildCallbackPayload(params);
  const fallbackUrl = buildFallbackUrl(payload);

  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  });
  res.end(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Finishing Apple sign-in</title>
    <style>
      body {
        align-items: center;
        background: #0b1118;
        color: #f6f8fb;
        display: flex;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        justify-content: center;
        min-height: 100vh;
        margin: 0;
        text-align: center;
      }
      main { max-width: 28rem; padding: 2rem; }
      p { color: #aeb8c5; line-height: 1.5; }
    </style>
  </head>
  <body>
    <main>
      <h1>Finishing Apple sign-in...</h1>
      <p>You can close this window if it does not close automatically.</p>
    </main>
    <script>
      const payload = ${escapeScriptJson(payload)};
      const fallbackUrl = ${escapeScriptJson(fallbackUrl)};
      const targetOrigins = ${escapeScriptJson(TALY_APP_ORIGINS)};

      function sendToOpener() {
        if (!window.opener || window.opener.closed) {
          return false;
        }

        for (const origin of targetOrigins) {
          try {
            window.opener.postMessage(payload, origin);
          } catch {}
        }

        return true;
      }

      if (sendToOpener()) {
        window.setTimeout(() => window.close(), 250);
        window.setTimeout(() => {
          document.querySelector("p").textContent = "Return to the TALY window to continue.";
        }, 900);
      } else {
        window.location.replace(fallbackUrl);
      }
    </script>
  </body>
</html>`);
}
