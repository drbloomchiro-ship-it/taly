import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Bug, CheckCircle2, Paperclip, RefreshCw, Send, X } from "lucide-react";
import { buildSafeBugDiagnostics, openBugReportFlow } from "./internalDiagnostics";
import { getSupabaseClient } from "./supabaseClient";

const INITIAL_FORM = {
  issueSummary: "",
  expectedAction: "",
  stepsToReproduce: "",
  deviceInfo: "",
  contactEmail: "",
  includeDiagnostics: true,
};

const MAX_SCREENSHOT_UPLOAD_BYTES = 2.5 * 1024 * 1024;
const MAX_SCREENSHOT_SOURCE_BYTES = 12 * 1024 * 1024;
const BUG_REPORT_SUBMIT_TIMEOUT_MS = 10000;
const SCREENSHOT_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function getDefaultDeviceInfo() {
  if (typeof window === "undefined") {
    return "";
  }

  const parts = [
    navigator.userAgent || "",
    `${window.innerWidth || 0}x${window.innerHeight || 0}`,
    navigator.platform || "",
  ].filter(Boolean);
  return parts.join(" · ").slice(0, 500);
}

function formatFileSize(bytes = 0) {
  const size = Number(bytes || 0);
  if (!Number.isFinite(size) || size <= 0) {
    return "0 KB";
  }

  if (size >= 1024 * 1024) {
    return `${(size / (1024 * 1024)).toFixed(size >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
  }

  return `${Math.ceil(size / 1024)} KB`;
}

function getFeatureArea() {
  if (typeof window === "undefined") {
    return "app";
  }

  const path = String(window.location.pathname || "/").toLowerCase();
  if (path.startsWith("/auth")) return "Auth";
  if (path.startsWith("/creator-studio")) return "Creator Studio";
  if (path.startsWith("/admin")) return "Admin";
  if (path.includes("safety")) return "Safety";
  if (path.includes("help")) return "Help";
  if (path.includes("profile")) return "Profile";
  if (path.includes("battle") || path === "/" || path === "/feed") return "Battles";
  return "App";
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }

        reject(new Error("Unable to prepare screenshot."));
      },
      type,
      quality,
    );
  });
}

function renameAsJpeg(name = "screenshot") {
  const trimmed = String(name || "screenshot").replace(/\.[a-z0-9]+$/i, "").slice(0, 140) || "screenshot";
  return `${trimmed}.jpg`;
}

async function blobToDataUrl(blob) {
  return readFileAsDataUrl(blob);
}

async function compressScreenshot(file, initialDataUrl) {
  if (typeof document === "undefined") {
    throw new Error("Screenshot is too large to send.");
  }

  const image = await loadImage(initialDataUrl);
  const sourceWidth = image.naturalWidth || image.width || 0;
  const sourceHeight = image.naturalHeight || image.height || 0;
  const largestSide = Math.max(sourceWidth, sourceHeight);
  if (!sourceWidth || !sourceHeight || !largestSide) {
    throw new Error("Screenshot could not be read.");
  }

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Screenshot could not be prepared.");
  }

  const qualities = [0.82, 0.72, 0.62, 0.52, 0.44];
  let scale = Math.min(1, 1800 / largestSide);
  let bestBlob = null;

  for (let pass = 0; pass < 5; pass += 1) {
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    for (const quality of qualities) {
      const blob = await canvasToBlob(canvas, "image/jpeg", quality);
      if (!bestBlob || blob.size < bestBlob.size) {
        bestBlob = blob;
      }

      if (blob.size <= MAX_SCREENSHOT_UPLOAD_BYTES) {
        return {
          name: renameAsJpeg(file.name),
          type: "image/jpeg",
          size: blob.size,
          dataUrl: await blobToDataUrl(blob),
        };
      }
    }

    scale *= 0.78;
  }

  if (bestBlob && bestBlob.size <= MAX_SCREENSHOT_UPLOAD_BYTES) {
    return {
      name: renameAsJpeg(file.name),
      type: "image/jpeg",
      size: bestBlob.size,
      dataUrl: await blobToDataUrl(bestBlob),
    };
  }

  throw new Error("Screenshot is too large to send.");
}

async function readScreenshot(file) {
  if (!file) {
    return null;
  }

  const type = String(file.type || "").toLowerCase();
  if (!SCREENSHOT_IMAGE_TYPES.has(type)) {
    throw new Error("Use a PNG, JPEG, or WebP screenshot.");
  }

  if (file.size > MAX_SCREENSHOT_SOURCE_BYTES) {
    throw new Error("Screenshot is too large to send.");
  }

  const dataUrl = await readFileAsDataUrl(file);
  if (file.size <= MAX_SCREENSHOT_UPLOAD_BYTES) {
    return {
      name: file.name,
      type,
      size: file.size,
      dataUrl,
    };
  }

  return compressScreenshot(file, dataUrl);
}

async function getAuthSession() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return null;
  }

  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  return data?.session || null;
}

async function submitBugReport(payload, accessToken = "") {
  if (typeof AbortController !== "function" || typeof window === "undefined") {
    return fetch("/api/bug-report", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => {
    controller.abort();
  }, BUG_REPORT_SUBMIT_TIMEOUT_MS);

  try {
    return await fetch("/api/bug-report", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Report request timed out. Please try again.");
    }

    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function ReportBugButton({ className = "", children = "Report a Bug", source = "app", context = "" }) {
  return (
    <button
      type="button"
      className={className || "taly-bug-report-inline-button"}
      onClick={() => openBugReportFlow({ source, context })}
    >
      <Bug size={16} aria-hidden="true" />
      <span>{children}</span>
    </button>
  );
}

export function BugReportErrorFallback({ message = "Something went wrong. You can refresh or send a report so TALY can fix it." }) {
  return (
    <main className="taly-bug-error-shell">
      <section className="taly-bug-error-panel" role="alert">
        <AlertTriangle size={30} aria-hidden="true" />
        <h1>Something went wrong</h1>
        <p>{message}</p>
        <div className="taly-bug-error-actions">
          <button type="button" onClick={() => window.location.reload()}>
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>
          <ReportBugButton source="error-state" context="fallback-error" />
        </div>
      </section>
    </main>
  );
}

export default function BugReportCenter() {
  const fileInputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [sourceContext, setSourceContext] = useState({ source: "", context: "" });
  const [form, setForm] = useState(() => ({ ...INITIAL_FORM, deviceInfo: getDefaultDeviceInfo() }));
  const [screenshot, setScreenshot] = useState(null);
  const [status, setStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const handleOpen = (event) => {
      setSourceContext(event?.detail || {});
      setForm((current) => ({
        ...INITIAL_FORM,
        deviceInfo: current.deviceInfo || getDefaultDeviceInfo(),
      }));
      setScreenshot(null);
      setStatus("");
      setSubmitted(false);
      setOpen(true);
    };

    window.addEventListener("taly:open-bug-report", handleOpen);
    return () => window.removeEventListener("taly:open-bug-report", handleOpen);
  }, []);

  const screenshotLabel = useMemo(() => {
    if (!screenshot) {
      return "Add screenshot";
    }

    return `${screenshot.name} · ${formatFileSize(screenshot.size)}`;
  }, [screenshot]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) {
      return;
    }

    if (!form.issueSummary.trim() || !form.expectedAction.trim()) {
      setStatus("Add what happened and what you were trying to do.");
      return;
    }

    setSubmitting(true);
    setStatus("");

    try {
      const session = await getAuthSession();
      const screenshotPayload = await readScreenshot(screenshot);
      const diagnostics = form.includeDiagnostics
        ? buildSafeBugDiagnostics({
            userId: session?.user?.id || "",
            featureArea: sourceContext.context || getFeatureArea(),
          })
        : null;

      const response = await submitBugReport(
        {
          issueSummary: form.issueSummary,
          expectedAction: form.expectedAction,
          stepsToReproduce: form.stepsToReproduce,
          deviceInfo: form.deviceInfo,
          contactEmail: form.contactEmail,
          route: typeof window !== "undefined" ? window.location.pathname : "",
          featureArea: sourceContext.context || getFeatureArea(),
          includeDiagnostics: form.includeDiagnostics,
          diagnostics,
          screenshot: screenshotPayload,
          source: sourceContext.source || "web",
        },
        session?.access_token || "",
      );

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.error || "Report failed");
      }

      setSubmitted(true);
      setStatus("Thanks. TALY received your report.");
    } catch (error) {
      setStatus(error?.message || "We could not send that report. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) {
    return null;
  }

  return (
    <div className="taly-bug-report-layer" role="presentation" onMouseDown={() => setOpen(false)}>
      <section
        className="taly-bug-report-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="taly-bug-report-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button type="button" className="taly-bug-report-close" onClick={() => setOpen(false)} aria-label="Close bug report">
          <X size={18} aria-hidden="true" />
        </button>

        {submitted ? (
          <div className="taly-bug-report-done">
            <CheckCircle2 size={34} aria-hidden="true" />
            <h2 id="taly-bug-report-title">Report sent</h2>
            <p>Thank you. TALY will review it privately.</p>
            <button type="button" onClick={() => setOpen(false)}>Done</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="taly-bug-report-form">
            <div className="taly-bug-report-head">
              <span className="taly-bug-report-mark" aria-hidden="true">
                <Bug size={18} />
              </span>
              <div>
                <p>Support</p>
                <h2 id="taly-bug-report-title">Report a Bug</h2>
              </div>
            </div>

            <label>
              <span>What happened?</span>
              <textarea value={form.issueSummary} onChange={(event) => updateField("issueSummary", event.target.value)} rows={3} maxLength={2000} required />
            </label>

            <label>
              <span>What were you trying to do?</span>
              <textarea value={form.expectedAction} onChange={(event) => updateField("expectedAction", event.target.value)} rows={2} maxLength={1200} required />
            </label>

            <label>
              <span>Steps to reproduce</span>
              <textarea value={form.stepsToReproduce} onChange={(event) => updateField("stepsToReproduce", event.target.value)} rows={3} maxLength={2500} />
            </label>

            <label>
              <span>Device/browser/app info</span>
              <input value={form.deviceInfo} onChange={(event) => updateField("deviceInfo", event.target.value)} maxLength={600} />
            </label>

            <label>
              <span>Optional email/contact</span>
              <input type="email" value={form.contactEmail} onChange={(event) => updateField("contactEmail", event.target.value)} maxLength={160} />
            </label>

            <div className="taly-bug-report-row">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => setScreenshot(event.target.files?.[0] || null)}
                hidden
              />
              <button type="button" className="taly-bug-report-attachment" onClick={() => fileInputRef.current?.click()}>
                <Paperclip size={16} aria-hidden="true" />
                <span>{screenshotLabel}</span>
              </button>
            </div>

            <label className="taly-bug-report-check">
              <input
                type="checkbox"
                checked={form.includeDiagnostics}
                onChange={(event) => updateField("includeDiagnostics", event.target.checked)}
              />
              <span>Include technical diagnostics to help TALY fix this faster</span>
            </label>

            {status ? <p className="taly-bug-report-status">{status}</p> : null}

            <div className="taly-bug-report-actions">
              <button type="button" onClick={() => setOpen(false)}>Cancel</button>
              <button type="submit" disabled={submitting}>
                <Send size={16} aria-hidden="true" />
                {submitting ? "Sending" : "Send Report"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
