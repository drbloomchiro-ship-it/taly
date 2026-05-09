const TALY_NOTIFICATION_SW_VERSION = "2026-05-05";
const DEFAULT_NOTIFICATION_URL = "/notifications";
const CANONICAL_TALY_PUBLIC_ORIGIN = "https://www.talyvote.com";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function getPublicOrigin() {
  try {
    const currentUrl = new URL(self.location.href);
    if (/\.vercel\.app$/i.test(currentUrl.hostname) || /(^|\.)talyvote\.com$/i.test(currentUrl.hostname)) {
      return CANONICAL_TALY_PUBLIC_ORIGIN;
    }
    return currentUrl.origin;
  } catch {
    return CANONICAL_TALY_PUBLIC_ORIGIN;
  }
}

function resolveNotificationUrl(value) {
  const publicOrigin = getPublicOrigin();

  try {
    const targetUrl = new URL(value || DEFAULT_NOTIFICATION_URL, publicOrigin);
    return targetUrl.origin === publicOrigin ? targetUrl.href : `${publicOrigin}${DEFAULT_NOTIFICATION_URL}`;
  } catch {
    return `${publicOrigin}${DEFAULT_NOTIFICATION_URL}`;
  }
}

function buildNotificationPayload(data) {
  const source = data && typeof data === "object" ? data : {};
  const title = String(source.title || "TALY update").trim() || "TALY update";
  const body = String(source.body || source.detail || "TALY activity updated.").trim() || "TALY activity updated.";
  const notificationId = String(source.notificationId || source.id || title).trim();
  const url = resolveNotificationUrl(source.url || source.href || DEFAULT_NOTIFICATION_URL);

  return {
    title,
    options: {
      body,
      icon: source.icon || "/brand/taly-icon-192.png",
      badge: source.badge || "/favicon-32.png",
      tag: String(source.tag || `taly:${notificationId}`).slice(0, 128),
      renotify: Boolean(source.renotify || source.tone === "winner"),
      timestamp: Number(source.timestamp) || Date.now(),
      data: {
        notificationId,
        url,
        version: TALY_NOTIFICATION_SW_VERSION,
      },
      vibrate: Array.isArray(source.vibrate) ? source.vibrate : [60],
    },
  };
}

async function showTalyNotification(data) {
  const payload = buildNotificationPayload(data);
  await self.registration.showNotification(payload.title, payload.options);
}

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "TALY_SHOW_NOTIFICATION") {
    return;
  }

  event.waitUntil(showTalyNotification(data.notification || {}));
});

self.addEventListener("push", (event) => {
  let payload = {};

  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      title: "TALY update",
      body: event.data ? event.data.text() : "TALY activity updated.",
    };
  }

  event.waitUntil(showTalyNotification(payload));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = resolveNotificationUrl(event.notification?.data?.url || DEFAULT_NOTIFICATION_URL);

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === targetUrl && "focus" in client) {
          return client.focus();
        }
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }

      return undefined;
    }),
  );
});
