import * as tus from "tus-js-client";
import { supabase } from "./supabaseClient";

const BATTLE_VIDEOS_BUCKET = "battle-videos";
const BATTLE_VIDEO_MAX_UPLOAD_BYTES = 5 * 1024 * 1024 * 1024;
const RESUMABLE_UPLOAD_MIN_BYTES = 1;
const RESUMABLE_UPLOAD_CHUNK_BYTES = 6 * 1024 * 1024;
const SERVER_OPTIMIZER_MAX_INPUT_BYTES = 160 * 1024 * 1024;
const SERVER_FALLBACK_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
const supabaseUrl =
  import.meta.env.NEXT_PUBLIC_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL || "";
const supabaseAnonKey =
  import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || "";
const battleVideoCdnBaseUrl = String(
  import.meta.env.VITE_TALY_VIDEO_CDN_BASE_URL ||
    import.meta.env.NEXT_PUBLIC_TALY_VIDEO_CDN_BASE_URL ||
    import.meta.env.VITE_VIDEO_CDN_BASE_URL ||
    import.meta.env.NEXT_PUBLIC_VIDEO_CDN_BASE_URL ||
    "",
).trim();

function getBattleVideoCdnBaseUrl() {
  return battleVideoCdnBaseUrl.replace(/\/+$/, "");
}

function encodeBattleVideoStoragePath(storagePath = "") {
  return String(storagePath || "")
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function getBattleVideoDeliveryUrl(storagePath = "", fallbackPublicUrl = "") {
  const cdnBaseUrl = getBattleVideoCdnBaseUrl();
  const safeStoragePath = String(storagePath || "").replace(/^\/+/, "");

  if (!cdnBaseUrl || !safeStoragePath) {
    return String(fallbackPublicUrl || "").trim();
  }

  return `${cdnBaseUrl}/${encodeBattleVideoStoragePath(safeStoragePath)}`;
}

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (!Number.isFinite(value) || value <= 0) {
    return "";
  }

  if (value >= 1024 * 1024 * 1024) {
    return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }

  return `${Math.round(value / (1024 * 1024))} MB`;
}

function sanitizeFileNameSegment(value = "") {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "battle-video";
}

function getFileExtension(file) {
  const originalName = String(file?.name || "").trim();
  const inferredFromName = originalName.includes(".") ? originalName.split(".").pop() : "";

  if (inferredFromName) {
    return inferredFromName.toLowerCase();
  }

  const mimeType = String(file?.type || "").toLowerCase();

  if (mimeType.includes("quicktime")) {
    return "mov";
  }

  if (mimeType.includes("webm")) {
    return "webm";
  }

  return "mp4";
}

function normalizeMimeType(value = "") {
  return String(value || "")
    .toLowerCase()
    .split(";")[0]
    .trim();
}

function getUploadContentType(file) {
  const mimeType = normalizeMimeType(file?.type);
  const extension = getFileExtension(file);

  if ((extension === "mov" || extension === "qt") && (mimeType === "video/mov" || mimeType === "video/x-quicktime" || mimeType === "application/quicktime" || mimeType === "application/octet-stream" || !mimeType)) {
    return "video/quicktime";
  }

  if (extension === "m4v" && (mimeType === "application/octet-stream" || !mimeType)) {
    return "video/x-m4v";
  }

  if (extension === "mp4" && (mimeType === "application/mp4" || mimeType === "application/octet-stream" || !mimeType)) {
    return "video/mp4";
  }

  if (extension === "webm" && (mimeType === "application/octet-stream" || !mimeType)) {
    return "video/webm";
  }

  if (mimeType === "video/mpeg" || mimeType === "video/mpg") {
    return "video/mpeg";
  }

  return mimeType || "video/mp4";
}

function readUploadErrorMessage(error) {
  return String(error?.message || error?.details || error?.hint || error || "");
}

function isTransientUploadError(error) {
  const message = readUploadErrorMessage(error).toLowerCase();
  const statusCode = Number(error?.statusCode || error?.status || 0);

  return (
    message.includes("load failed") ||
    message.includes("timed out") ||
    message.includes("timeout") ||
    message.includes("failed to fetch") ||
    message.includes("network") ||
    message.includes("connection") ||
    message.includes("database") ||
    statusCode === 408 ||
    statusCode === 409 ||
    statusCode === 425 ||
    statusCode === 429 ||
    statusCode >= 500
  );
}

function isAuthUploadError(error) {
  const message = readUploadErrorMessage(error).toLowerCase();
  const statusCode = Number(error?.statusCode || error?.status || 0);

  return (
    statusCode === 401 ||
    statusCode === 403 ||
    message.includes("invalid compact jws") ||
    message.includes("jwt") ||
    message.includes("token") ||
    message.includes("auth") ||
    message.includes("unauthorized") ||
    message.includes("permission denied") ||
    message.includes("not authorized")
  );
}

function isSignedUploadHtmlBadRequestError(error) {
  const message = readUploadErrorMessage(error).toLowerCase();
  const statusCode = Number(error?.statusCode || error?.status || 0);

  return (
    statusCode === 400 &&
    (message.includes("<html") ||
      message.includes("<!doctype") ||
      message.includes("400 bad request") ||
      message.includes("storage upload failed with status 400"))
  );
}

function isRecoverableStorageUploadRouteError(error) {
  const message = readUploadErrorMessage(error).toLowerCase();
  const statusCode = Number(error?.statusCode || error?.status || 0);

  return (
    statusCode === 400 &&
    !isUploadTooLargeError(error) &&
    !message.includes("unsupported") &&
    !message.includes("mime") &&
    !message.includes("content-type")
  );
}

function isUploadTooLargeError(error) {
  const message = readUploadErrorMessage(error).toLowerCase();
  const statusCode = Number(error?.statusCode || error?.status || 0);

  return (
    message.includes("maximum allowed size") ||
    message.includes("too large") ||
    message.includes("payload too large") ||
    message.includes("entity too large") ||
    statusCode === 413
  );
}

function isStorageLimitConfigurationError(error) {
  const message = readUploadErrorMessage(error).toLowerCase();

  return (
    message.includes("storage limit is still below") ||
    message.includes("storage is still capped") ||
    message.includes("project storage is capped") ||
    message.includes("supabase global storage limit")
  );
}

function isStoragePolicyError(error) {
  const message = readUploadErrorMessage(error).toLowerCase();
  const statusCode = Number(error?.statusCode || error?.status || 0);

  return (
    message.includes("row-level security") ||
    message.includes("violates row-level security") ||
    message.includes("storage policy") ||
    message.includes("not authorized") ||
    message.includes("unauthorized") ||
    statusCode === 401 ||
    statusCode === 403
  );
}

export function getBattleUploadErrorCopy(error) {
  const rawMessage = readUploadErrorMessage(error).trim();
  const normalizedMessage = rawMessage.toLowerCase();
  const statusCode = Number(error?.statusCode || error?.status || 0);

  if (isStoragePolicyError(error)) {
    return {
      kind: "permission",
      title: "Upload permission failed",
      detail: "TALY could not save this video to your account. Retry the upload so TALY can refresh the signed upload permission.",
      diagnostic: rawMessage,
    };
  }

  if (isUploadTooLargeError(error)) {
    return {
      kind: "too_large",
      title: "Video is too large",
      detail: `TALY accepts video files up to ${formatBytes(BATTLE_VIDEO_MAX_UPLOAD_BYTES)}. Try a shorter or smaller export before uploading again.`,
      diagnostic: rawMessage,
    };
  }

  if (isStorageLimitConfigurationError(error)) {
    const maxUploadBytes = Number(error?.maxUploadBytes || 0);
    const limitCopy = maxUploadBytes > 0 ? formatBytes(maxUploadBytes) : "the current Supabase Storage limit";
    return {
      kind: "storage_limit",
      title: "Storage limit needs repair",
      detail: `This project is currently capped at ${limitCopy}. Upload a smaller export, or raise the Supabase global Storage limit to ${formatBytes(BATTLE_VIDEO_MAX_UPLOAD_BYTES)}.`,
      diagnostic: rawMessage,
    };
  }

  if (normalizedMessage.includes("optimization") || normalizedMessage.includes("ffmpeg")) {
    return {
      kind: "optimization",
      title: "Video optimization failed",
      detail: "TALY could not shrink this video automatically. Try a shorter or smaller clip, then upload again.",
      diagnostic: rawMessage,
    };
  }

  if (
    normalizedMessage.includes("format") ||
    normalizedMessage.includes("mime") ||
    normalizedMessage.includes("content-type") ||
    normalizedMessage.includes("unsupported")
  ) {
    return {
      kind: "format",
      title: "Unsupported video format",
      detail: "Upload a real video file.",
      diagnostic: rawMessage,
    };
  }

  if (
    normalizedMessage.includes("load failed") ||
    normalizedMessage.includes("network") ||
    normalizedMessage.includes("failed to fetch") ||
    normalizedMessage.includes("connection") ||
    normalizedMessage.includes("timeout") ||
    statusCode === 408 ||
    statusCode === 429 ||
    statusCode >= 500
  ) {
    return {
      kind: "network",
      title: "Upload connection failed",
      detail: "The upload connection dropped. Check your connection and retry the same video.",
      diagnostic: rawMessage,
    };
  }

  return {
    kind: "upload",
    title: "Upload failed",
    detail: rawMessage || "TALY could not store this video yet. Retry the upload or choose another video.",
    diagnostic: rawMessage,
  };
}

function createFileLikeFromBlob(blob, originalFile) {
  const nextName = String(originalFile?.name || "battle-video.mp4").replace(/\.[^.]+$/, "") + ".mp4";

  if (typeof File === "function") {
    return new File([blob], nextName, {
      type: "video/mp4",
      lastModified: Date.now(),
    });
  }

  blob.name = nextName;
  blob.lastModified = Date.now();
  return blob;
}

function createNormalizedVideoUploadFile(file) {
  const normalizedType = getUploadContentType(file);

  if (!file || String(file.type || "") === normalizedType) {
    return file;
  }

  const fileName = String(file.name || "battle-video.mp4");
  const lastModified = Number(file.lastModified || Date.now());

  if (typeof File === "function") {
    return new File([file], fileName, {
      type: normalizedType,
      lastModified,
    });
  }

  try {
    file.type = normalizedType;
  } catch {}

  return file;
}

function shouldApplyFastStartRemux(file) {
  const extension = getFileExtension(file);
  const contentType = getUploadContentType(file);
  const fileSize = Number(file?.size || 0);

  return (
    fileSize > 0 &&
    fileSize <= SERVER_FALLBACK_UPLOAD_MAX_BYTES &&
    ["mp4", "m4v", "mov", "qt"].includes(extension) &&
    /video\/(mp4|quicktime|x-m4v)|application\/(mp4|quicktime)/i.test(contentType)
  );
}

async function fastStartVideoForUpload(file, signal = null) {
  if (typeof fetch !== "function" || !shouldApplyFastStartRemux(file)) {
    return file;
  }

  const response = await fetch("/api/studio/compress-upload", {
    method: "POST",
    signal,
    credentials: "omit",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "X-TALY-File-Name": String(file.name || "battle-video.mp4"),
      "X-TALY-Optimization-Mode": "faststart",
    },
    body: file,
  });

  if (!response.ok) {
    throw new Error("Fast-start upload optimization failed.");
  }

  const optimizedBlob = await response.blob();
  return createFileLikeFromBlob(optimizedBlob, file);
}

async function requestStoredBattleVideoFastStart({
  bucket = BATTLE_VIDEOS_BUCKET,
  storagePath = "",
  fileSize = 0,
  accessToken = "",
}) {
  if (!accessToken || typeof fetch !== "function" || !storagePath) {
    return null;
  }

  if (Number(fileSize || 0) > SERVER_OPTIMIZER_MAX_INPUT_BYTES) {
    return null;
  }

  const response = await fetch("/api/studio/faststart-battle-video", {
    method: "POST",
    credentials: "omit",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      bucket,
      storagePath,
      fileSize: Number(fileSize || 0),
    }),
  });

  return await response.json().catch(() => null);
}

function createUploadError(message, statusCode = 0) {
  const error = /** @type {Error & { status?: number, statusCode?: number, maxUploadBytes?: number, targetMaxUploadBytes?: number, storageLimitAction?: string, globalLimitRepairAction?: string }} */ (new Error(message || "Upload failed."));
  error.status = statusCode;
  error.statusCode = statusCode;
  return error;
}

function createAbortError(message = "Upload aborted.") {
  const error = createUploadError(message, 0);
  error.name = "AbortError";
  return error;
}

function createStorageLimitConfigurationError(file) {
  return createUploadError(
    `TALY storage is still capped below the app upload limit. This ${formatBytes(file?.size || 0)} video should be allowed; set the battle-videos bucket and Supabase global storage limit to at least ${formatBytes(BATTLE_VIDEO_MAX_UPLOAD_BYTES)}.`,
    503,
  );
}

function getSupabaseResumableUploadEndpoints() {
  const configuredUrl = String(supabaseUrl || "").trim();
  if (!configuredUrl) {
    return [];
  }

  try {
    const url = new URL(configuredUrl);
    const projectRef = url.hostname.split(".")[0] || "";
    const endpoints = [];
    const addEndpoint = (value = "") => {
      const endpoint = String(value || "").trim();
      if (endpoint && !endpoints.includes(endpoint)) {
        endpoints.push(endpoint);
      }
    };

    if (/\.storage\.supabase\.co$/i.test(url.hostname)) {
      url.pathname = "/storage/v1/upload/resumable";
      url.search = "";
      url.hash = "";
      addEndpoint(url.toString());
      return endpoints;
    }

    addEndpoint(new URL("/storage/v1/upload/resumable", url).toString());

    if (projectRef && /\.supabase\.co$/i.test(url.hostname)) {
      addEndpoint(`${url.protocol}//${projectRef}.storage.supabase.co/storage/v1/upload/resumable`);
    }

    return endpoints;
  } catch {
    return [];
  }
}

function createTusUploadError(error) {
  const originalResponse = error?.originalResponse || null;
  let statusCode = Number(error?.status || error?.statusCode || 0);
  let responseBody = "";

  if (originalResponse) {
    try {
      statusCode = Number(originalResponse.getStatus?.() || statusCode || 0);
    } catch {}

    try {
      responseBody = String(originalResponse.getBody?.() || "").trim();
    } catch {}
  }

  let message = readUploadErrorMessage(error).trim();
  if (responseBody) {
    try {
      const payload = JSON.parse(responseBody);
      message = String(payload?.message || payload?.error || message || responseBody).trim();
    } catch {
      message = message || responseBody;
    }
  }

  return createUploadError(message || "Resumable video upload failed.", statusCode);
}

function shouldRetryTusUpload(error) {
  const uploadError = createTusUploadError(error);

  return (
    !isAuthUploadError(uploadError) &&
    !isUploadTooLargeError(uploadError) &&
    (isTransientUploadError(uploadError) || isRecoverableStorageUploadRouteError(uploadError))
  );
}

function shouldTryNextTusEndpoint(error) {
  const statusCode = Number(error?.statusCode || error?.status || 0);

  return (
    isTransientUploadError(error) ||
    isRecoverableStorageUploadRouteError(error) ||
    statusCode === 404 ||
    statusCode === 405
  );
}

async function resolveFreshUploadAccessToken(userId = "", fallbackAccessToken = "") {
  const fallbackToken = String(fallbackAccessToken || "").trim();

  if (!supabase?.auth || typeof supabase.auth.getSession !== "function") {
    return fallbackToken;
  }

  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session || null;
    const sessionUserId = String(session?.user?.id || "").trim();
    const expectedUserId = String(userId || "").trim();
    const sessionAccessToken = String(session?.access_token || "").trim();

    if (sessionAccessToken && (!expectedUserId || sessionUserId === expectedUserId)) {
      return sessionAccessToken;
    }
  } catch {}

  return fallbackToken;
}

async function refreshUploadAccessToken(userId = "", fallbackAccessToken = "") {
  const fallbackToken = String(fallbackAccessToken || "").trim();

  if (!supabase?.auth || typeof supabase.auth.refreshSession !== "function") {
    return fallbackToken;
  }

  try {
    const { data } = await supabase.auth.refreshSession();
    const session = data?.session || null;
    const sessionUserId = String(session?.user?.id || "").trim();
    const expectedUserId = String(userId || "").trim();
    const sessionAccessToken = String(session?.access_token || "").trim();

    if (sessionAccessToken && (!expectedUserId || sessionUserId === expectedUserId)) {
      return sessionAccessToken;
    }
  } catch {}

  return await resolveFreshUploadAccessToken(userId, fallbackToken);
}

/**
 * @param {{ file?: { name?: string, type?: string }, userId?: string, battleId?: string, timestamp?: number }} options
 */
function buildBattleVideoStoragePath({ file, userId = "", battleId = "", timestamp = Date.now() } = {}) {
  const extension = getFileExtension(file);
  const fileStem = sanitizeFileNameSegment(String(file?.name || "").replace(/\.[^.]+$/, ""));
  const safeBattleId = sanitizeFileNameSegment(battleId || `${timestamp}`);

  return `${userId}/${safeBattleId}/${timestamp}-${fileStem}.${extension}`;
}

function waitForUploadRetry(delayMs, signal = null) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    let timeoutId = 0;
    let settled = false;
    const handleAbort = () => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
      if (signal && typeof signal.removeEventListener === "function") {
        signal.removeEventListener("abort", handleAbort);
      }
      reject(createAbortError());
    };

    if (signal && typeof signal.addEventListener === "function") {
      signal.addEventListener("abort", handleAbort, { once: true });
    }

    timeoutId = window.setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      if (signal && typeof signal.removeEventListener === "function") {
        signal.removeEventListener("abort", handleAbort);
      }
      resolve();
    }, delayMs);
  });
}

function toUploadProgress(loadedBytes, totalBytes) {
  const safeLoadedBytes = Math.max(0, Number(loadedBytes || 0));
  const safeTotalBytes = Math.max(safeLoadedBytes, Number(totalBytes || 0));

  return {
    loadedBytes: safeLoadedBytes,
    totalBytes: safeTotalBytes,
    percent:
      safeTotalBytes > 0 ? Math.max(1, Math.min(99, Math.round((safeLoadedBytes / safeTotalBytes) * 100))) : 0,
  };
}

function parseStorageUploadError(responseText, statusCode) {
  try {
    const payload = JSON.parse(responseText);
    if (typeof payload?.message === "string" && payload.message.trim()) {
      return payload.message.trim();
    }
    if (typeof payload?.error === "string" && payload.error.trim()) {
      return payload.error.trim();
    }
  } catch {}

  const text = String(responseText || "").trim();
  if (/<html[\s>]/i.test(text) || /<!doctype html/i.test(text)) {
    const title = text.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || "";
    const heading = text.match(/<h1[^>]*>([^<]+)<\/h1>/i)?.[1] || "";
    const summary = String(title || heading || "Bad Request").replace(/\s+/g, " ").trim();

    return `Storage upload failed with status ${statusCode || 0}: ${summary}.`;
  }

  return text || `Upload failed with status ${statusCode || 0}.`;
}

function buildSignedBattleUploadPayload({ bucketId, storagePath, file, accessToken }) {
  return {
    accessToken,
    bucket: bucketId,
    storagePath,
    contentType: getUploadContentType(file),
    fileSize: Number(file?.size || 0),
  };
}

function createSignedUploadSetupError(message, statusCode, payload = null) {
  const uploadError = createUploadError(message, statusCode);
  uploadError.maxUploadBytes = Number(payload?.maxUploadBytes || 0);
  uploadError.targetMaxUploadBytes = Number(payload?.targetMaxUploadBytes || 0);
  uploadError.storageLimitAction = String(payload?.storageLimitAction || "");
  uploadError.globalLimitRepairAction = String(payload?.globalLimitRepairAction || "");
  return uploadError;
}

async function requestSignedBattleUploadWithFetch({ payload, signal = null }) {
  if (typeof fetch !== "function") {
    throw createUploadError("Signed upload is not available.", 0);
  }

  const response = await fetch("/api/studio/signed-battle-upload", {
    method: "POST",
    signal,
    credentials: "omit",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let message = `Signed upload setup failed with status ${response.status}.`;
    let responsePayload = null;

    try {
      responsePayload = await response.json();
      if (responsePayload?.error) {
        message = responsePayload.error;
      }
    } catch {}

    throw createSignedUploadSetupError(message, response.status, responsePayload);
  }

  return response.json();
}

async function requestSignedBattleUploadWithXhr({ payload, signal = null }) {
  if (typeof XMLHttpRequest !== "function") {
    throw createUploadError("Signed upload fallback is not available.", 0);
  }

  return await new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    const xhr = new XMLHttpRequest();
    let settled = false;
    const finish = (callback, value) => {
      if (settled) {
        return;
      }
      settled = true;
      if (signal && typeof signal.removeEventListener === "function") {
        signal.removeEventListener("abort", handleAbort);
      }
      callback(value);
    };
    const handleAbort = () => {
      try {
        xhr.abort();
      } catch {}
    };

    xhr.open("POST", "/api/studio/signed-battle-upload");
    xhr.responseType = "text";
    xhr.setRequestHeader("Content-Type", "application/json");

    xhr.onerror = () => {
      finish(reject, createUploadError("Network error while setting up the signed video upload.", xhr.status || 0));
    };

    xhr.onabort = () => {
      finish(reject, createAbortError());
    };

    xhr.onload = () => {
      let responsePayload = null;

      try {
        responsePayload = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {}

      if (xhr.status >= 200 && xhr.status < 300) {
        finish(resolve, responsePayload || {});
        return;
      }

      const message =
        responsePayload?.error ||
        responsePayload?.message ||
        `Signed upload setup failed with status ${xhr.status || 0}.`;
      finish(reject, createSignedUploadSetupError(message, xhr.status || 0, responsePayload));
    };

    if (signal && typeof signal.addEventListener === "function") {
      signal.addEventListener("abort", handleAbort, { once: true });
    }

    xhr.send(JSON.stringify(payload));
  });
}

async function requestSignedBattleUpload({
  bucketId = BATTLE_VIDEOS_BUCKET,
  storagePath,
  file,
  accessToken = "",
  signal = null,
}) {
  if (!accessToken) {
    throw createUploadError("Signed upload is not available.", 0);
  }

  const payload = buildSignedBattleUploadPayload({
    bucketId,
    storagePath,
    file,
    accessToken,
  });

  try {
    return await requestSignedBattleUploadWithFetch({ payload, signal });
  } catch (error) {
    if (!isTransientUploadError(error)) {
      throw error;
    }

    return await requestSignedBattleUploadWithXhr({ payload, signal });
  }
}

async function ensureBattleVideoStorageReadyForUpload({
  bucketId = BATTLE_VIDEOS_BUCKET,
  storagePath,
  file,
  accessToken = "",
  signal = null,
}) {
  if (!accessToken) {
    return null;
  }

  return await requestSignedBattleUpload({
    bucketId,
    storagePath,
    file,
    accessToken,
    signal,
  });
}

async function uploadBattleVideoFileViaServer({
  bucketId = BATTLE_VIDEOS_BUCKET,
  storagePath,
  file,
  accessToken = "",
  signal = null,
  onProgress = null,
}) {
  if (!accessToken || typeof fetch !== "function") {
    throw createUploadError("Protected upload is not available.", 0);
  }

  const response = await fetch("/api/studio/upload-battle-video", {
    method: "POST",
    signal,
    credentials: "omit",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": getUploadContentType(file),
      "X-TALY-Bucket": bucketId,
      "X-TALY-Storage-Path": storagePath,
      "X-TALY-File-Name": String(file.name || "battle-video.mp4"),
      "X-TALY-File-Size": String(Number(file?.size || 0)),
    },
    body: file,
  });

  if (!response.ok) {
    let message = `Protected upload failed with status ${response.status}.`;

    try {
      const payload = await response.json();
      if (payload?.error) {
        message = payload.error;
      }
    } catch {}

    throw createUploadError(message, response.status);
  }

  if (typeof onProgress === "function") {
    onProgress(toUploadProgress(file?.size || 0, file?.size || 0));
  }
}

async function uploadBattleVideoFileWithTusEndpoint({
  endpoint,
  storagePath,
  file,
  accessToken = "",
  onProgress = null,
  signal = null,
}) {
  if (!accessToken || !endpoint || typeof tus?.Upload !== "function") {
    throw createUploadError("Resumable upload is not available.", 0);
  }

  return await new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    let upload = null;
    let settled = false;
    const finish = (callback, value) => {
      if (settled) {
        return;
      }
      settled = true;
      if (signal && typeof signal.removeEventListener === "function") {
        signal.removeEventListener("abort", handleAbort);
      }
      callback(value);
    };
    const handleAbort = () => {
      try {
        upload?.abort?.(true);
      } catch {}
      finish(reject, createAbortError());
    };

    upload = new tus.Upload(file, {
      endpoint,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      chunkSize: RESUMABLE_UPLOAD_CHUNK_BYTES,
      uploadSize: Number(file?.size || 0),
      uploadDataDuringCreation: true,
      parallelUploads: 1,
      removeFingerprintOnSuccess: true,
      fingerprint: (uploadFile, options) =>
        Promise.resolve(
          [
            "taly-battle-video",
            BATTLE_VIDEOS_BUCKET,
            storagePath,
            String(uploadFile?.name || file?.name || ""),
            String(uploadFile?.type || file?.type || ""),
            String(uploadFile?.size || file?.size || 0),
            String(uploadFile?.lastModified || file?.lastModified || 0),
            String(options?.endpoint || endpoint || ""),
          ].join("-"),
        ),
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(supabaseAnonKey ? { apikey: supabaseAnonKey } : {}),
        "x-upsert": "true",
      },
      metadata: {
        bucketName: BATTLE_VIDEOS_BUCKET,
        objectName: storagePath,
        contentType: getUploadContentType(file),
        cacheControl: "31536000",
      },
      onError: (error) => {
        finish(reject, createTusUploadError(error));
      },
      onShouldRetry: (error) => {
        if (signal?.aborted) {
          return false;
        }

        return shouldRetryTusUpload(error);
      },
      onProgress: (bytesUploaded, bytesTotal) => {
        if (typeof onProgress === "function") {
          onProgress(toUploadProgress(bytesUploaded, bytesTotal));
        }
      },
      onSuccess: () => {
        if (typeof onProgress === "function") {
          onProgress(toUploadProgress(file?.size || 0, file?.size || 0));
        }
        finish(resolve, storagePath);
      },
    });

    if (signal && typeof signal.addEventListener === "function") {
      signal.addEventListener("abort", handleAbort, { once: true });
    }

    const startUpload = () => {
      if (signal?.aborted) {
        handleAbort();
        return;
      }

      upload.start();
    };

    if (typeof upload.findPreviousUploads === "function" && typeof upload.resumeFromPreviousUpload === "function") {
      upload
        .findPreviousUploads()
        .then((previousUploads) => {
          if (Array.isArray(previousUploads) && previousUploads.length > 0) {
            upload.resumeFromPreviousUpload(previousUploads[0]);
          }
          startUpload();
        })
        .catch(startUpload);
      return;
    }

    startUpload();
  });
}

async function uploadBattleVideoFileWithTus({
  storagePath,
  file,
  accessToken = "",
  onProgress = null,
  signal = null,
}) {
  const endpoints = getSupabaseResumableUploadEndpoints();

  if (!accessToken || endpoints.length === 0 || typeof tus?.Upload !== "function") {
    throw createUploadError("Resumable upload is not available.", 0);
  }

  let lastError = null;

  for (const endpoint of endpoints) {
    try {
      return await uploadBattleVideoFileWithTusEndpoint({
        endpoint,
        storagePath,
        file,
        accessToken,
        onProgress,
        signal,
      });
    } catch (error) {
      lastError = error;

      if (signal?.aborted || !shouldTryNextTusEndpoint(error)) {
        throw error;
      }
    }
  }

  throw lastError || createUploadError("Resumable video upload failed.", 0);
}

async function uploadBattleVideoFileWithSignedXhr({
  bucketId = BATTLE_VIDEOS_BUCKET,
  storagePath,
  file,
  accessToken = "",
  onProgress = null,
  signal = null,
}) {
  if (!accessToken || typeof XMLHttpRequest !== "function") {
    throw createUploadError("Signed browser upload is not available.", 0);
  }

  const payload = await requestSignedBattleUpload({
    bucketId,
    storagePath,
    file,
    accessToken,
    signal,
  });
  const signedUrl = String(payload?.signedUrl || "").trim();
  const signedPath = String(payload?.path || storagePath || "").trim();

  if (!signedUrl || !signedPath) {
    throw createUploadError("Signed upload setup did not return a signed upload URL.", 0);
  }

  await new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    const xhr = new XMLHttpRequest();
    let settled = false;
    const finish = (callback, value) => {
      if (settled) {
        return;
      }
      settled = true;
      if (signal && typeof signal.removeEventListener === "function") {
        signal.removeEventListener("abort", handleAbort);
      }
      callback(value);
    };
    const handleAbort = () => {
      try {
        xhr.abort();
      } catch {}
    };

    xhr.open("PUT", signedUrl);
    xhr.responseType = "text";
    xhr.setRequestHeader("x-upsert", "true");

    if (supabaseAnonKey) {
      xhr.setRequestHeader("apikey", supabaseAnonKey);
    }

    let body = file;
    if (typeof FormData === "function") {
      const formData = new FormData();
      formData.append("cacheControl", "31536000");
      formData.append("", file);
      body = formData;
    } else {
      xhr.setRequestHeader("cache-control", "max-age=31536000");
      xhr.setRequestHeader("content-type", getUploadContentType(file));
    }

    if (typeof onProgress === "function") {
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable || !event.total) {
          return;
        }

        onProgress(toUploadProgress(event.loaded, event.total));
      };
    }

    xhr.onerror = () => {
      finish(reject, createUploadError("Network error while uploading the signed video.", xhr.status || 0));
    };

    xhr.onabort = () => {
      finish(reject, createAbortError());
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === "function") {
          onProgress(toUploadProgress(file?.size || 0, file?.size || 0));
        }
        finish(resolve);
        return;
      }

      finish(reject, createUploadError(parseStorageUploadError(xhr.responseText, xhr.status), xhr.status));
    };

    if (signal && typeof signal.addEventListener === "function") {
      signal.addEventListener("abort", handleAbort, { once: true });
    }

    xhr.send(body);
  });

  return signedPath;
}

async function uploadBattleVideoFileWithSignedUrl({
  bucketId = BATTLE_VIDEOS_BUCKET,
  storagePath,
  file,
  accessToken = "",
  onProgress = null,
  signal = null,
}) {
  if (!accessToken || typeof fetch !== "function") {
    throw createUploadError("Signed upload is not available.", 0);
  }

  const payload = await requestSignedBattleUpload({
    bucketId,
    storagePath,
    file,
    accessToken,
    signal,
  });
  const token = String(payload?.token || "").trim();
  const signedPath = String(payload?.path || storagePath || "").trim();

  if (!token || !signedPath) {
    throw createUploadError("Signed upload setup did not return an upload token.", 0);
  }

  const { error } = await supabase.storage.from(bucketId).uploadToSignedUrl(signedPath, token, file, {
    cacheControl: "31536000",
    contentType: getUploadContentType(file),
    upsert: true,
  });

  if (error) {
    throw error;
  }

  if (typeof onProgress === "function") {
    onProgress(toUploadProgress(file?.size || 0, file?.size || 0));
  }
}

async function optimizeVideoForUpload(file, signal = null) {
  if (typeof fetch !== "function") {
    throw new Error("Video upload optimization is not available in this browser.");
  }

  if (Number(file?.size || 0) > SERVER_OPTIMIZER_MAX_INPUT_BYTES) {
    throw createUploadError(
      `This video is larger than the fallback optimizer can safely process. TALY accepts uploads up to ${formatBytes(BATTLE_VIDEO_MAX_UPLOAD_BYTES)} when storage is ready.`,
      413,
    );
  }

  const response = await fetch("/api/studio/compress-upload", {
    method: "POST",
    signal,
    credentials: "omit",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "X-TALY-File-Name": String(file.name || "battle-video.mp4"),
    },
    body: file,
  });

  if (!response.ok) {
    let message = "Video optimization failed.";

    try {
      const payload = await response.json();
      if (payload?.error) {
        message = payload.error;
      }
    } catch {}

    throw new Error(message);
  }

  const optimizedBlob = await response.blob();
  return createFileLikeFromBlob(optimizedBlob, file);
}

async function uploadBattleVideoFileWithRetry({
  storagePath,
  file,
  accessToken = "",
  onProgress = null,
  signal = null,
}) {
  const storageBucket = supabase.storage.from(BATTLE_VIDEOS_BUCKET);
  let lastError = null;
  const fileSize = Number(file?.size || 0);
  const preferResumableUpload = Boolean(accessToken && fileSize >= RESUMABLE_UPLOAD_MIN_BYTES);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (signal?.aborted) {
      return createAbortError();
    }

    try {
      if (preferResumableUpload) {
        try {
          await ensureBattleVideoStorageReadyForUpload({
            storagePath,
            file,
            accessToken,
            signal,
          });
        } catch (setupError) {
          if (!isTransientUploadError(setupError)) {
            throw setupError;
          }
        }

        await uploadBattleVideoFileWithTus({
          storagePath,
          file,
          accessToken,
          onProgress,
          signal,
        });
      } else if (accessToken) {
        await uploadBattleVideoFileWithSignedUrl({
          storagePath,
          file,
          accessToken,
          onProgress,
          signal,
        });
      } else {
        const { error } = await storageBucket.upload(storagePath, file, {
          cacheControl: "31536000",
          upsert: true,
          contentType: getUploadContentType(file),
        });

        if (error) {
          throw error;
        }

        if (typeof onProgress === "function") {
          onProgress(toUploadProgress(file?.size || 0, file?.size || 0));
        }
      }

      return null;
    } catch (error) {
      lastError = error;
    }

    if (preferResumableUpload && !isAuthUploadError(lastError) && !isUploadTooLargeError(lastError)) {
      try {
        await uploadBattleVideoFileWithSignedUrl({
          storagePath,
          file,
          accessToken,
          onProgress,
          signal,
        });
        return null;
      } catch (signedUploadError) {
        lastError = signedUploadError;
      }
    }

    if (
      (isStoragePolicyError(lastError) ||
        isTransientUploadError(lastError) ||
        isSignedUploadHtmlBadRequestError(lastError) ||
        isRecoverableStorageUploadRouteError(lastError)) &&
      accessToken
    ) {
      try {
        await uploadBattleVideoFileWithSignedXhr({
          storagePath,
          file,
          accessToken,
          onProgress,
          signal,
        });
        return null;
      } catch (signedXhrUploadError) {
        lastError = signedXhrUploadError;
      }

      try {
        if (fileSize <= SERVER_FALLBACK_UPLOAD_MAX_BYTES) {
          await uploadBattleVideoFileViaServer({
            storagePath,
            file,
            accessToken,
            onProgress,
            signal,
          });
          return null;
        }
      } catch (serverUploadError) {
        lastError = serverUploadError;
      }
    }

    if (!isTransientUploadError(lastError) || attempt === 2) {
      break;
    }

    try {
      await waitForUploadRetry(350 * (attempt + 1), signal);
    } catch (error) {
      return error;
    }
  }

  return lastError;
}

export async function getLocalVideoDurationSeconds(file) {
  if (typeof document === "undefined" || !file) {
    return 0;
  }

  return await new Promise((resolve) => {
    const video = document.createElement("video");
    const objectUrl = URL.createObjectURL(file);

    const cleanup = () => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
      try {
        video.removeAttribute("src");
        video.load();
      } catch {}
    };

    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    video.addEventListener(
      "loadedmetadata",
      () => {
        const nextDuration = Number(video.duration || 0);
        cleanup();
        resolve(Number.isFinite(nextDuration) ? nextDuration : 0);
      },
      { once: true },
    );

    video.addEventListener(
      "error",
      () => {
        cleanup();
        resolve(0);
      },
      { once: true },
    );

    video.src = objectUrl;

    try {
      video.load();
    } catch {
      cleanup();
      resolve(0);
    }
  });
}

export async function uploadBattleVideoAsset({
  file,
  userId,
  battleId = "",
  accessToken = "",
  durationSeconds: providedDurationSeconds = 0,
  durationSecondsPromise: providedDurationSecondsPromise = null,
  onProgress = null,
  signal = null,
}) {
  if (!supabase) {
    return {
      data: null,
      error: new Error("Supabase is not configured."),
    };
  }

  if (!file || !userId) {
    return {
      data: null,
      error: new Error("A signed-in TALY user and one real video file are required."),
    };
  }

  if (Number(file?.size || 0) > BATTLE_VIDEO_MAX_UPLOAD_BYTES) {
    return {
      data: null,
      error: createUploadError(
        `This video is ${formatBytes(file.size)}. TALY accepts video files up to ${formatBytes(BATTLE_VIDEO_MAX_UPLOAD_BYTES)}.`,
        413,
      ),
    };
  }

  let uploadFile = createNormalizedVideoUploadFile(file);
  let activeAccessToken = await resolveFreshUploadAccessToken(userId, accessToken);
  const durationSecondsPromise =
    providedDurationSecondsPromise && typeof providedDurationSecondsPromise.then === "function"
      ? Promise.resolve(providedDurationSecondsPromise)
          .then((value) => {
            const nextDuration = Number(value || 0);
            return Number.isFinite(nextDuration) && nextDuration > 0 ? nextDuration : 0;
          })
          .catch(() => 0)
      : Number.isFinite(Number(providedDurationSeconds)) && Number(providedDurationSeconds) > 0
        ? Promise.resolve(Number(providedDurationSeconds))
      : getLocalVideoDurationSeconds(uploadFile).catch(() => 0);

  let fastStartAppliedBeforeUpload = false;
  try {
    const fastStartedUploadFile = await fastStartVideoForUpload(uploadFile, signal);
    fastStartAppliedBeforeUpload = fastStartedUploadFile !== uploadFile;
    uploadFile = fastStartedUploadFile;
  } catch {
    uploadFile = createNormalizedVideoUploadFile(file);
    fastStartAppliedBeforeUpload = false;
  }

  let storagePath = buildBattleVideoStoragePath({
    file: uploadFile,
    userId,
    battleId,
  });

  const error = await uploadBattleVideoFileWithRetry({
    storagePath,
    file: uploadFile,
    accessToken: activeAccessToken,
    onProgress,
    signal,
  });

  let resolvedError = error;
  if (resolvedError && isAuthUploadError(resolvedError)) {
    const refreshedAccessToken = await refreshUploadAccessToken(userId, activeAccessToken);
    if (refreshedAccessToken && refreshedAccessToken !== activeAccessToken) {
      activeAccessToken = refreshedAccessToken;
      resolvedError = await uploadBattleVideoFileWithRetry({
        storagePath,
        file: uploadFile,
        accessToken: activeAccessToken,
        onProgress,
        signal,
      });
    }
  }

  if (resolvedError && isUploadTooLargeError(resolvedError)) {
    if (Number(uploadFile?.size || 0) > SERVER_OPTIMIZER_MAX_INPUT_BYTES) {
      return {
        data: null,
        error: createStorageLimitConfigurationError(uploadFile),
      };
    }

    uploadFile = await optimizeVideoForUpload(uploadFile, signal);
    storagePath = buildBattleVideoStoragePath({
      file: uploadFile,
      userId,
      battleId,
    });

    const retriedError = await uploadBattleVideoFileWithRetry({
      storagePath,
      file: uploadFile,
      accessToken: activeAccessToken,
      onProgress,
      signal,
    });

    let resolvedRetriedError = retriedError;
    if (resolvedRetriedError && isAuthUploadError(resolvedRetriedError)) {
      const refreshedAccessToken = await refreshUploadAccessToken(userId, activeAccessToken);
      if (refreshedAccessToken && refreshedAccessToken !== activeAccessToken) {
        activeAccessToken = refreshedAccessToken;
        resolvedRetriedError = await uploadBattleVideoFileWithRetry({
          storagePath,
          file: uploadFile,
          accessToken: activeAccessToken,
          onProgress,
          signal,
        });
      }
    }

    if (resolvedRetriedError) {
      return {
        data: null,
        error: resolvedRetriedError,
      };
    }
  } else if (resolvedError) {
    return {
      data: null,
      error: resolvedError,
    };
  }

  if (!fastStartAppliedBeforeUpload && activeAccessToken) {
    void requestStoredBattleVideoFastStart({
      bucket: BATTLE_VIDEOS_BUCKET,
      storagePath,
      fileSize: Number(uploadFile.size || file.size || 0),
      accessToken: activeAccessToken,
    }).catch(() => null);
  }

  const durationSeconds = await durationSecondsPromise;
  const { data: publicUrlData } = supabase.storage.from(BATTLE_VIDEOS_BUCKET).getPublicUrl(storagePath);
  const publicUrl = String(publicUrlData?.publicUrl || "").trim();

  return {
    data: {
      bucket: BATTLE_VIDEOS_BUCKET,
      storagePath,
      publicUrl: getBattleVideoDeliveryUrl(storagePath, publicUrl),
      fileName: String(uploadFile.name || file.name || "").trim(),
      mimeType: String(uploadFile.type || file.type || "").trim() || "video/mp4",
      fileSize: Number(uploadFile.size || file.size || 0),
      durationSeconds: Number(durationSeconds || 0),
    },
    error: null,
  };
}
