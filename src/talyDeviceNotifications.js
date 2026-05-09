import { getPublicAppOrigin } from "./siteConfig";

const TALY_NOTIFICATION_SW_PATH = "/taly-notification-sw.js";
const TALY_DEVICE_NOTIFICATION_SEEN_KEY = "taly-device-notification-seen-v1";
const TALY_DEVICE_NOTIFICATION_PREF_KEY = "taly-device-notification-preferences-v1";
const TALY_NOTIFICATION_ICON = "/brand/taly-icon-192.png";
const TALY_NOTIFICATION_BADGE = "/favicon-32.png";
const MAX_SEEN_NOTIFICATION_IDS = 180;

let serviceWorkerRegistrationPromise = null;

function hasBrowserWindow() {
  return typeof window !== "undefined" && typeof navigator !== "undefined";
}

function safeLocalStorage() {
  if (!hasBrowserWindow()) {
    return null;
  }

  try {
    window.localStorage.getItem("__taly_notification_probe__");
    return window.localStorage;
  } catch {
    return null;
  }
}

function getNativeLocalNotificationsBridge() {
  if (!hasBrowserWindow()) {
    return null;
  }

  return window["Capacitor"]?.Plugins?.LocalNotifications || null;
}

function getStandaloneDisplayMode() {
  if (!hasBrowserWindow()) {
    return false;
  }

  try {
    return Boolean(window.navigator["standalone"]) || window.matchMedia?.("(display-mode: standalone)")?.matches;
  } catch {
    return false;
  }
}

function isAppleTouchDevice() {
  if (!hasBrowserWindow()) {
    return false;
  }

  const userAgent = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const touchPoints = Number(navigator.maxTouchPoints || 0);
  return /iPhone|iPad|iPod/i.test(userAgent) || (platform === "MacIntel" && touchPoints > 1);
}

function isSecureNotificationContext() {
  if (!hasBrowserWindow()) {
    return false;
  }

  const hostname = window.location.hostname || "";
  return (
    Boolean(window.isSecureContext) ||
    window.location.protocol === "https:" ||
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  );
}

function readStoredPreference() {
  const storage = safeLocalStorage();
  if (!storage) {
    return {};
  }

  try {
    const parsed = JSON.parse(storage.getItem(TALY_DEVICE_NOTIFICATION_PREF_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredPreference(nextPreference = {}) {
  const storage = safeLocalStorage();
  if (!storage) {
    return;
  }

  try {
    storage.setItem(
      TALY_DEVICE_NOTIFICATION_PREF_KEY,
      JSON.stringify({
        ...readStoredPreference(),
        ...nextPreference,
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {}
}

function getStoredNativePermissionFallback() {
  const preference = readStoredPreference();
  return preference.enabled === true ? "granted" : "default";
}

function sanitizeNotificationText(value = "", fallback = "") {
  const normalized = String(value || "")
    .replace(/\s+/g, " ")
    .trim();
  return normalized || fallback;
}

function hashNotificationId(value = "") {
  const source = String(value || "taly");
  let hash = 0;

  for (let index = 0; index < source.length; index += 1) {
    hash = (hash << 5) - hash + source.charCodeAt(index);
    hash |= 0;
  }

  return Math.max(1, Math.abs(hash % 2147483647));
}

function resolveNotificationUrl(href = "/notifications") {
  if (!hasBrowserWindow()) {
    return "/notifications";
  }

  try {
    const origin = getPublicAppOrigin();
    const targetUrl = new URL(String(href || "/notifications"), origin);
    return targetUrl.origin === origin ? targetUrl.href : `${origin}/notifications`;
  } catch {
    return `${getPublicAppOrigin()}/notifications`;
  }
}

function buildNotificationPayload(entry = {}) {
  const title = sanitizeNotificationText(entry.title, "TALY update");
  const body = sanitizeNotificationText(entry.detail || entry.body, "TALY activity updated.");
  const key = getTalyDeviceNotificationKey(entry);
  const url = resolveNotificationUrl(entry.href || "/notifications");
  const timestamp = Date.parse(entry.createdAt || "");

  return {
    title,
    body,
    key,
    url,
    options: {
      body,
      icon: TALY_NOTIFICATION_ICON,
      badge: TALY_NOTIFICATION_BADGE,
      tag: `taly:${key}`.slice(0, 128),
      renotify: entry.tone === "winner",
      timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
      data: {
        notificationId: key,
        url,
      },
      vibrate: entry.tone === "winner" ? [80, 35, 80] : [60],
    },
  };
}

async function showNativeDeviceNotification(payload) {
  const localNotifications = getNativeLocalNotificationsBridge();

  if (!localNotifications?.schedule) {
    return false;
  }

  try {
    await localNotifications.schedule({
      notifications: [
        {
          id: hashNotificationId(payload.key),
          title: payload.title,
          body: payload.body,
          schedule: { at: new Date(Date.now() + 250) },
          extra: {
            url: payload.url,
            notificationId: payload.key,
          },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export function getTalyDeviceNotificationKey(entry = {}) {
  const explicitId = sanitizeNotificationText(entry.id, "");
  if (explicitId) {
    return explicitId;
  }

  return sanitizeNotificationText(
    [entry.title, entry.status, entry.detail, entry.href].filter(Boolean).join("|"),
    `taly-notification-${Date.now()}`,
  ).slice(0, 180);
}

export function loadTalyDeviceNotificationSeenIds() {
  const storage = safeLocalStorage();
  if (!storage) {
    return [];
  }

  try {
    const parsed = JSON.parse(storage.getItem(TALY_DEVICE_NOTIFICATION_SEEN_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.map((value) => String(value || "").trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function saveTalyDeviceNotificationSeenIds(ids = []) {
  const storage = safeLocalStorage();
  if (!storage) {
    return;
  }

  try {
    const nextIds = Array.from(ids)
      .map((value) => String(value || "").trim())
      .filter(Boolean)
      .slice(-MAX_SEEN_NOTIFICATION_IDS);
    storage.setItem(TALY_DEVICE_NOTIFICATION_SEEN_KEY, JSON.stringify(nextIds));
  } catch {}
}

export function getTalyDeviceKind() {
  if (!hasBrowserWindow()) {
    return "desktop";
  }

  const userAgent = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const touchPoints = Number(navigator.maxTouchPoints || 0);
  const isIpad = /iPad/i.test(userAgent) || (platform === "MacIntel" && touchPoints > 1);

  if (isIpad || /Tablet|Android(?!.*Mobile)/i.test(userAgent)) {
    return "ipad";
  }

  if (/Mobi|iPhone|iPod|Android/i.test(userAgent)) {
    return "phone";
  }

  return "desktop";
}

export function getTalyDeviceNotificationPermission() {
  if (hasBrowserWindow() && "Notification" in window) {
    return window.Notification.permission || "default";
  }

  return getNativeLocalNotificationsBridge() ? getStoredNativePermissionFallback() : "unsupported";
}

export function getTalyDeviceNotificationCapability() {
  const hasNativeBridge = Boolean(getNativeLocalNotificationsBridge());
  const hasWebNotifications = hasBrowserWindow() && "Notification" in window;
  const hasServiceWorker = hasBrowserWindow() && "serviceWorker" in navigator;
  const secureContext = isSecureNotificationContext();
  const deviceKind = getTalyDeviceKind();
  const permission = getTalyDeviceNotificationPermission();
  const webSupported = hasWebNotifications && hasServiceWorker && secureContext;
  const supported = hasNativeBridge || webSupported;
  const appleTouchDevice = isAppleTouchDevice();

  return {
    supported,
    permission,
    deviceKind,
    deviceLabel: deviceKind === "ipad" ? "iPad" : deviceKind === "phone" ? "phone" : "desktop",
    canRequest: supported && permission === "default",
    canShow: supported && permission === "granted",
    hasNativeBridge,
    hasWebNotifications,
    hasServiceWorker,
    secureContext,
    needsAppleInstall: appleTouchDevice && !hasNativeBridge && !hasWebNotifications && !getStandaloneDisplayMode(),
  };
}

export async function registerTalyNotificationServiceWorker() {
  if (!hasBrowserWindow() || !("serviceWorker" in navigator) || !isSecureNotificationContext()) {
    return null;
  }

  if (!serviceWorkerRegistrationPromise) {
    serviceWorkerRegistrationPromise = navigator.serviceWorker
      .register(TALY_NOTIFICATION_SW_PATH, { scope: "/" })
      .then((registration) => registration)
      .catch(() => null);
  }

  return serviceWorkerRegistrationPromise;
}

export async function requestTalyDeviceNotificationPermission() {
  const capability = getTalyDeviceNotificationCapability();

  if (!capability.supported) {
    return "unsupported";
  }

  let nativePermission = "";
  const localNotifications = getNativeLocalNotificationsBridge();

  if (localNotifications?.requestPermissions) {
    try {
      const result = await localNotifications.requestPermissions();
      nativePermission = result?.display || result?.receive || "";
    } catch {
      nativePermission = "";
    }
  }

  let webPermission = getTalyDeviceNotificationPermission();

  if (capability.hasWebNotifications && webPermission === "default") {
    try {
      webPermission = await window.Notification.requestPermission();
    } catch {
      webPermission = getTalyDeviceNotificationPermission();
    }
  }

  const resolvedPermission =
    nativePermission === "granted" || webPermission === "granted"
      ? "granted"
      : nativePermission === "denied" || webPermission === "denied"
        ? "denied"
        : webPermission || "default";

  writeStoredPreference({ enabled: resolvedPermission === "granted", permission: resolvedPermission });

  if (resolvedPermission === "granted") {
    await registerTalyNotificationServiceWorker();
  }

  return resolvedPermission;
}

export async function showTalyDeviceNotification(entry = {}) {
  const capability = getTalyDeviceNotificationCapability();

  if (!capability.supported || getTalyDeviceNotificationPermission() !== "granted") {
    return false;
  }

  const payload = buildNotificationPayload(entry);

  if (await showNativeDeviceNotification(payload)) {
    return true;
  }

  if (!capability.hasWebNotifications) {
    return false;
  }

  try {
    const registration = await registerTalyNotificationServiceWorker();
    if (registration?.showNotification) {
      await registration.showNotification(payload.title, payload.options);
      return true;
    }

    if ("Notification" in window) {
      const notification = new window.Notification(payload.title, payload.options);
      notification.onclick = () => {
        window.focus();
        window.location.assign(payload.url);
      };
      return true;
    }
  } catch {}

  return false;
}
