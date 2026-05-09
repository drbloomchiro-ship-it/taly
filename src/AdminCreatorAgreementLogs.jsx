import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Printer,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

import { getSupabaseClient } from "./supabaseClient.js";

const DEFAULT_REDIRECT_PATH = "/creator-dashboard";

async function resolveAdminAccessToken() {
  try {
    const supabase = getSupabaseClient();
    const { data } = supabase ? await supabase.auth.getSession() : { data: null };
    return String(data?.session?.access_token || "").trim();
  } catch {
    return "";
  }
}

function buildQueryString(params = {}) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") {
      return;
    }
    searchParams.set(key, String(value));
  });
  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

async function requestAdminLogs(path, accessToken) {
  const response = await fetch(path, {
    method: "GET",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (response.headers.get("content-type")?.includes("text/csv")) {
    const blob = await response.blob();
    return {
      ok: response.ok,
      blob,
      error: response.ok ? "" : "Unable to export CSV.",
    };
  }

  const payload = await response.json().catch(() => ({}));
  return {
    ok: response.ok,
    payload,
    error: response.ok ? "" : String(payload?.error || "Unable to load TALY creator agreement logs."),
  };
}

async function copyText(value) {
  if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
    return false;
  }

  try {
    await navigator.clipboard.writeText(String(value || ""));
    return true;
  } catch {
    return false;
  }
}

function formatDateTime(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "Unavailable";
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function formatConsentStatus(value) {
  return value ? "Confirmed" : "Missing";
}

function formatCountry(value) {
  return value || "Unknown";
}

function buildAcceptanceSummary(record = {}) {
  return [
    "TALY Creator Agreement Acceptance Record",
    `Accepted At: ${formatDateTime(record.accepted_at_utc)}`,
    `Username: ${record.username || "Unavailable"}`,
    `Display Name: ${record.display_name || "Unavailable"}`,
    `Full Legal Name: ${record.full_name || "Unavailable"}`,
    `User ID: ${record.user_id || "Unavailable"}`,
    `Agreement Version: ${record.agreement_version || "Unavailable"}`,
    `Country: ${record.country || "Unknown"}`,
    `IP Address: ${record.ip_address || "Unavailable"}`,
    `User Agent: ${record.user_agent || "Unavailable"}`,
    `Consent Checkbox: ${record.checkbox_value ? "True" : "False"}`,
    `Typed Legal Name Present: ${record.typed_name_present ? "True" : "False"}`,
    `Event Name: ${record.acceptance_event_name || "creator_agreement_esigned"}`,
    `Source Route: ${record.source_route || "Unavailable"}`,
    `Status: ${record.status || "Valid"}`,
    `Anomaly Flags: ${Array.isArray(record.anomaly_flags) && record.anomaly_flags.length ? record.anomaly_flags.join(", ") : "None"}`,
    "Statement: Creator accepted through TALY's electronic clickwrap agreement flow.",
  ].join("\n");
}

function escapeHtml(value = "") {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function printAcceptanceRecord(record = {}) {
  if (typeof window === "undefined") {
    return;
  }

  const printWindow = window.open("", "_blank", "noopener,noreferrer,width=900,height=1200");
  if (!printWindow) {
    return;
  }

  const html = `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>TALY Creator Agreement Acceptance Record</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 40px; color: #111827; }
        h1 { font-size: 28px; margin-bottom: 8px; }
        p { margin: 0 0 12px; line-height: 1.55; }
        .meta { display: grid; grid-template-columns: 180px 1fr; gap: 10px 18px; margin-top: 28px; }
        .meta strong { color: #374151; }
        .note { margin-top: 28px; padding: 18px; border-radius: 16px; background: #f3f4f6; }
        pre { white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
      </style>
    </head>
    <body>
      <h1>TALY Creator Agreement Acceptance Record</h1>
      <p>Printable audit summary for TALY creator agreement acceptance verification.</p>
      <div class="meta">
        <strong>Accepted At</strong><span>${escapeHtml(formatDateTime(record.accepted_at_utc))}</span>
        <strong>Username</strong><span>${escapeHtml(record.username || "Unavailable")}</span>
        <strong>Display Name</strong><span>${escapeHtml(record.display_name || "Unavailable")}</span>
        <strong>Full Legal Name</strong><span>${escapeHtml(record.full_name || "Unavailable")}</span>
        <strong>User ID</strong><span>${escapeHtml(record.user_id || "Unavailable")}</span>
        <strong>Agreement Version</strong><span>${escapeHtml(record.agreement_version || "Unavailable")}</span>
        <strong>Country</strong><span>${escapeHtml(record.country || "Unknown")}</span>
        <strong>IP Address</strong><span>${escapeHtml(record.ip_address || "Unavailable")}</span>
        <strong>User Agent</strong><span>${escapeHtml(record.user_agent || "Unavailable")}</span>
        <strong>Consent Checkbox</strong><span>${record.checkbox_value ? "True" : "False"}</span>
        <strong>Typed Legal Name Present</strong><span>${record.typed_name_present ? "True" : "False"}</span>
        <strong>Event Name</strong><span>${escapeHtml(record.acceptance_event_name || "creator_agreement_esigned")}</span>
        <strong>Source Route</strong><span>${escapeHtml(record.source_route || "Unavailable")}</span>
      </div>
      <div class="note">
        <p><strong>Statement</strong></p>
        <p>Creator accepted through TALY's electronic clickwrap flow and executed an electronic acceptance record equivalent to a signed contract.</p>
      </div>
      <div class="note">
        <p><strong>Raw Acceptance Summary</strong></p>
        <pre>${escapeHtml(buildAcceptanceSummary(record))}</pre>
      </div>
      <script>window.onload = () => window.print();</script>
    </body>
  </html>`;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}

function triggerBlobDownload(blob, filename) {
  if (typeof window === "undefined") {
    return;
  }

  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(objectUrl);
}

function createInitialFilters() {
  return {
    search: "",
    agreementVersion: "",
    acceptedFrom: "",
    acceptedTo: "",
    country: "",
    typedNamePresent: "",
    consentCheckbox: "",
  };
}

function StatusPill({ status = "Valid" }) {
  const toneClass =
    status === "Valid"
      ? "creator-agreement-admin-status valid"
      : status === "Missing data"
        ? "creator-agreement-admin-status missing"
        : "creator-agreement-admin-status review";

  return <span className={toneClass}>{status}</span>;
}

export default function AdminCreatorAgreementLogs({ redirectPath = DEFAULT_REDIRECT_PATH }) {
  const [adminAccessToken, setAdminAccessToken] = useState("");
  const [filters, setFilters] = useState(createInitialFilters);
  const [page, setPage] = useState(1);
  const [dataState, setDataState] = useState({
    loading: true,
    error: "",
    payload: null,
  });
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [redirectMessage, setRedirectMessage] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [exportingCsv, setExportingCsv] = useState(false);
  const deferredSearch = useDeferredValue(filters.search);

  const queryFilters = useMemo(
    () => ({
      ...filters,
      search: deferredSearch,
    }),
    [filters, deferredSearch],
  );

  useEffect(() => {
    let cancelled = false;

    resolveAdminAccessToken().then((token) => {
      if (cancelled) {
        return;
      }

      if (!token) {
        setRedirectMessage("Admin authorization required. Redirecting...");
        window.setTimeout(() => {
          window.location.replace(redirectPath);
        }, 220);
        return;
      }

      setAdminAccessToken(token);
    });

    return () => {
      cancelled = true;
    };
  }, [redirectPath]);

  useEffect(() => {
    if (!adminAccessToken) {
      return;
    }

    let cancelled = false;
    setDataState((current) => ({
      ...current,
      loading: true,
      error: "",
    }));

    const params = {
      flow: "creator_agreement",
      page,
      page_size: 25,
      search: queryFilters.search,
      agreement_version: queryFilters.agreementVersion,
      accepted_from: queryFilters.acceptedFrom,
      accepted_to: queryFilters.acceptedTo,
      country: queryFilters.country,
      typed_name_present: queryFilters.typedNamePresent,
      consent_checkbox: queryFilters.consentCheckbox,
    };

    requestAdminLogs(`/api/legal/acceptances${buildQueryString(params)}`, adminAccessToken).then((result) => {
      if (cancelled) {
        return;
      }

      if (!result.ok) {
        if (String(result.error || "").toLowerCase().includes("authorization")) {
          setRedirectMessage("Admin authorization required. Redirecting...");
          window.setTimeout(() => {
            window.location.replace(redirectPath);
          }, 220);
          return;
        }

        setDataState({
          loading: false,
          error: result.error || "We couldn't load the creator agreement logs right now.",
          payload: null,
        });
        return;
      }

      setDataState({
        loading: false,
        error: "",
        payload: result.payload || null,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [adminAccessToken, page, queryFilters, redirectPath]);

  useEffect(() => {
    setPage(1);
  }, [
    queryFilters.search,
    queryFilters.agreementVersion,
    queryFilters.acceptedFrom,
    queryFilters.acceptedTo,
    queryFilters.country,
    queryFilters.typedNamePresent,
    queryFilters.consentCheckbox,
  ]);

  const payload = dataState.payload;
  const records = payload?.acceptances || [];
  const summary = payload?.summary || {
    total_acceptances: 0,
    unique_creators: 0,
    latest_agreement_version: "creator-agreement-v1",
    acceptances_last_7_days: 0,
  };
  const pagination = payload?.pagination || {
    page: 1,
    page_size: 25,
    total: 0,
    total_pages: 1,
  };
  const availableVersions = payload?.filters?.agreement_versions || [];
  const availableCountries = payload?.filters?.countries || [];

  const handleFilterChange = (key, value) => {
    setFilters((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const handleCopy = async (label, value) => {
    const copied = await copyText(value);
    setCopyStatus(copied ? `${label} copied.` : `Couldn't copy ${label.toLowerCase()} right now.`);
    window.setTimeout(() => setCopyStatus(""), 2200);
  };

  const handleExportCsv = async () => {
    const token = adminAccessToken || (await resolveAdminAccessToken());
    if (!token || exportingCsv) {
      return;
    }

    setExportingCsv(true);
    const params = {
      flow: "creator_agreement",
      format: "csv",
      search: queryFilters.search,
      agreement_version: queryFilters.agreementVersion,
      accepted_from: queryFilters.acceptedFrom,
      accepted_to: queryFilters.acceptedTo,
      country: queryFilters.country,
      typed_name_present: queryFilters.typedNamePresent,
      consent_checkbox: queryFilters.consentCheckbox,
    };

    const result = await requestAdminLogs(`/api/legal/acceptances${buildQueryString(params)}`, token);
    if (result.ok && result.blob) {
      triggerBlobDownload(result.blob, "taly-creator-agreement-logs.csv");
    } else {
      setCopyStatus(result.error || "We couldn't export the CSV right now.");
      window.setTimeout(() => setCopyStatus(""), 2200);
    }

    setExportingCsv(false);
  };

  if (redirectMessage) {
    return (
      <section className="grid-section section-target footer-page-section">
        <div className="creator-agreement-admin-shell">
          <div className="creator-agreement-admin-empty">
            <ShieldCheck className="h-6 w-6" />
            <strong>{redirectMessage}</strong>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="grid-section section-target footer-page-section">
      <div className="creator-agreement-admin-shell">
        <div className="creator-agreement-admin-hero">
          <div>
            <p className="mini-section-label">Internal Legal Admin</p>
            <h2>Creator Agreement Logs</h2>
            <p>View legally binding creator agreement acceptance records</p>
          </div>
          <div className="creator-agreement-admin-hero-actions">
            <button type="button" className="policy-light-button" onClick={() => setFilters(createInitialFilters())}>
              Clear filters
            </button>
            <button type="button" className="policy-dark-button" onClick={handleExportCsv} disabled={exportingCsv}>
              <Download className="h-4 w-4" />
              {exportingCsv ? "Exporting..." : "Export CSV"}
            </button>
          </div>
        </div>

        <div className="creator-agreement-admin-summary-grid">
          <div className="creator-agreement-admin-summary-card">
            <span>Total acceptances</span>
            <strong>{summary.total_acceptances || 0}</strong>
          </div>
          <div className="creator-agreement-admin-summary-card">
            <span>Unique creators</span>
            <strong>{summary.unique_creators || 0}</strong>
          </div>
          <div className="creator-agreement-admin-summary-card">
            <span>Latest agreement version</span>
            <strong>{summary.latest_agreement_version || "creator-agreement-v1"}</strong>
          </div>
          <div className="creator-agreement-admin-summary-card">
            <span>Acceptances in last 7 days</span>
            <strong>{summary.acceptances_last_7_days || 0}</strong>
          </div>
        </div>

        <div className="creator-agreement-admin-filter-bar">
          <label className="creator-agreement-admin-search">
            <Search className="h-4 w-4" />
            <input
              type="search"
              value={filters.search}
              onChange={(event) => handleFilterChange("search", event.target.value)}
              placeholder="Search username, display name, legal name, or user ID"
            />
          </label>

          <select value={filters.agreementVersion} onChange={(event) => handleFilterChange("agreementVersion", event.target.value)}>
            <option value="">All versions</option>
            {availableVersions.map((version) => (
              <option key={version} value={version}>
                {version}
              </option>
            ))}
          </select>

          <select value={filters.country} onChange={(event) => handleFilterChange("country", event.target.value)}>
            <option value="">All countries</option>
            {availableCountries.map((country) => (
              <option key={country} value={country}>
                {country}
              </option>
            ))}
          </select>

          <select value={filters.typedNamePresent} onChange={(event) => handleFilterChange("typedNamePresent", event.target.value)}>
            <option value="">Legal name status</option>
            <option value="true">Has legal name</option>
            <option value="false">Missing legal name</option>
          </select>

          <select value={filters.consentCheckbox} onChange={(event) => handleFilterChange("consentCheckbox", event.target.value)}>
            <option value="">Consent status</option>
            <option value="true">Consent confirmed</option>
            <option value="false">Consent missing</option>
          </select>

          <label>
            <span>From</span>
            <input type="date" value={filters.acceptedFrom} onChange={(event) => handleFilterChange("acceptedFrom", event.target.value)} />
          </label>

          <label>
            <span>To</span>
            <input type="date" value={filters.acceptedTo} onChange={(event) => handleFilterChange("acceptedTo", event.target.value)} />
          </label>
        </div>

        {copyStatus ? <p className="creator-agreement-admin-feedback">{copyStatus}</p> : null}
        {dataState.error ? <p className="creator-agreement-admin-error">{dataState.error}</p> : null}

        {dataState.loading ? (
          <div className="creator-agreement-admin-loading">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={`skeleton-${index}`} className="creator-agreement-admin-skeleton" />
            ))}
          </div>
        ) : records.length === 0 ? (
          <div className="creator-agreement-admin-empty">
            <AlertTriangle className="h-6 w-6" />
            <strong>No creator agreement records found.</strong>
          </div>
        ) : (
          <>
            <div className="creator-agreement-admin-table-shell">
              <table className="creator-agreement-admin-table">
                <thead>
                  <tr>
                    <th>Accepted At</th>
                    <th>Username</th>
                    <th>Display Name</th>
                    <th>Legal Name</th>
                    <th>User ID</th>
                    <th>Agreement Version</th>
                    <th>Country</th>
                    <th>IP Address</th>
                    <th>Consent Status</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((record) => (
                    <tr key={record.id} onClick={() => setSelectedRecord(record)}>
                      <td>{formatDateTime(record.accepted_at_utc)}</td>
                      <td>{record.username || "Unavailable"}</td>
                      <td>{record.display_name || "Unavailable"}</td>
                      <td>{record.full_name || "Unavailable"}</td>
                      <td>{record.user_id || "Unavailable"}</td>
                      <td>{record.agreement_version || "Unavailable"}</td>
                      <td>{formatCountry(record.country)}</td>
                      <td>{record.ip_address || "Unavailable"}</td>
                      <td>
                        <div className="creator-agreement-admin-consent-cell">
                          <span>{formatConsentStatus(record.checkbox_value)}</span>
                          <StatusPill status={record.status} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="creator-agreement-admin-mobile-list">
              {records.map((record) => (
                <button
                  key={`${record.id}-mobile`}
                  type="button"
                  className="creator-agreement-admin-mobile-card"
                  onClick={() => setSelectedRecord(record)}
                >
                  <div className="creator-agreement-admin-mobile-card-head">
                    <strong>{record.username || record.display_name || "Creator record"}</strong>
                    <StatusPill status={record.status} />
                  </div>
                  <p>{record.full_name || "No legal name stored"}</p>
                  <div className="creator-agreement-admin-mobile-meta">
                    <span>{formatDateTime(record.accepted_at_utc)}</span>
                    <span>{record.agreement_version || "Unavailable"}</span>
                    <span>{formatCountry(record.country)}</span>
                    <span>{formatConsentStatus(record.checkbox_value)}</span>
                  </div>
                </button>
              ))}
            </div>

            <div className="creator-agreement-admin-pagination">
              <span>
                Page {pagination.page} of {pagination.total_pages} · {pagination.total} records
              </span>
              <div className="creator-agreement-admin-pagination-actions">
                <button
                  type="button"
                  className="policy-light-button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((current) => Math.max(current - 1, 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </button>
                <button
                  type="button"
                  className="policy-light-button"
                  disabled={pagination.page >= pagination.total_pages}
                  onClick={() => setPage((current) => Math.min(current + 1, pagination.total_pages))}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {selectedRecord ? (
        <div className="creator-agreement-admin-drawer-backdrop" role="presentation" onClick={() => setSelectedRecord(null)}>
          <aside
            className="creator-agreement-admin-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="creator-agreement-admin-drawer-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="creator-agreement-admin-drawer-head">
              <div>
                <p className="mini-section-label">Acceptance Detail</p>
                <h3 id="creator-agreement-admin-drawer-title">Creator agreement acceptance</h3>
              </div>
              <button type="button" className="policy-light-button" onClick={() => setSelectedRecord(null)}>
                <X className="h-4 w-4" />
                Close
              </button>
            </div>

            <div className="creator-agreement-admin-detail-grid">
              <div>
                <span>Full legal name</span>
                <strong>{selectedRecord.full_name || "Unavailable"}</strong>
              </div>
              <div>
                <span>Username</span>
                <strong>{selectedRecord.username || "Unavailable"}</strong>
              </div>
              <div>
                <span>Display name</span>
                <strong>{selectedRecord.display_name || "Unavailable"}</strong>
              </div>
              <div>
                <span>User ID</span>
                <strong>{selectedRecord.user_id || "Unavailable"}</strong>
              </div>
              <div>
                <span>Agreement version</span>
                <strong>{selectedRecord.agreement_version || "Unavailable"}</strong>
              </div>
              <div>
                <span>Accepted timestamp</span>
                <strong>{formatDateTime(selectedRecord.accepted_at_utc)}</strong>
              </div>
              <div>
                <span>IP address</span>
                <strong>{selectedRecord.ip_address || "Unavailable"}</strong>
              </div>
              <div>
                <span>Country</span>
                <strong>{selectedRecord.country || "Unknown"}</strong>
              </div>
              <div className="creator-agreement-admin-detail-full">
                <span>User agent</span>
                <strong>{selectedRecord.user_agent || "Unavailable"}</strong>
              </div>
              <div>
                <span>Consent checkbox status</span>
                <strong>{selectedRecord.checkbox_value ? "True" : "False"}</strong>
              </div>
              <div>
                <span>Typed legal name status</span>
                <strong>{selectedRecord.typed_name_present ? "True" : "False"}</strong>
              </div>
              <div>
                <span>Event name</span>
                <strong>{selectedRecord.acceptance_event_name || "creator_agreement_esigned"}</strong>
              </div>
              <div className="creator-agreement-admin-detail-full">
                <span>Source route</span>
                <strong>{selectedRecord.source_route || "Unavailable"}</strong>
              </div>
              <div className="creator-agreement-admin-detail-full">
                <span>Status</span>
                <div className="creator-agreement-admin-detail-status-row">
                  <StatusPill status={selectedRecord.status} />
                  {selectedRecord.anomaly_flags?.length ? (
                    <div className="creator-agreement-admin-anomaly-list">
                      {selectedRecord.anomaly_flags.map((flag) => (
                        <span key={`${selectedRecord.id}-${flag}`} className="creator-agreement-admin-anomaly-pill">
                          {flag}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="creator-agreement-admin-verified-copy">
                      <CheckCircle2 className="h-4 w-4" />
                      Valid acceptance record
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="creator-agreement-admin-drawer-actions">
              <button type="button" className="policy-light-button" onClick={() => handleCopy("User ID", selectedRecord.user_id)}>
                <Copy className="h-4 w-4" />
                Copy User ID
              </button>
              <button type="button" className="policy-light-button" onClick={() => handleCopy("IP address", selectedRecord.ip_address)}>
                <Copy className="h-4 w-4" />
                Copy IP Address
              </button>
              <button
                type="button"
                className="policy-light-button"
                onClick={() => handleCopy("Acceptance summary", buildAcceptanceSummary(selectedRecord))}
              >
                <Copy className="h-4 w-4" />
                Copy summary
              </button>
              <button type="button" className="policy-dark-button" onClick={() => printAcceptanceRecord(selectedRecord)}>
                <Printer className="h-4 w-4" />
                Print audit view
              </button>
            </div>

            <div className="creator-agreement-admin-metadata-card">
              <p className="mini-section-label">Raw audit metadata</p>
              <pre>{JSON.stringify(selectedRecord.metadata_json || {}, null, 2)}</pre>
            </div>
          </aside>
        </div>
      ) : null}
    </section>
  );
}
