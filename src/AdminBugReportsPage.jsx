import React, { useEffect, useMemo, useState } from "react";
import { Bug, RefreshCw, ShieldCheck } from "lucide-react";

import { getSupabaseClient } from "./supabaseClient.js";

const STATUS_OPTIONS = ["new", "investigating", "fixed", "closed"];
const PRIORITY_OPTIONS = ["low", "normal", "high", "urgent"];

async function resolveAdminAccessToken() {
  try {
    const supabase = getSupabaseClient();
    const { data } = supabase ? await supabase.auth.getSession() : { data: null };
    return String(data?.session?.access_token || "").trim();
  } catch {
    return "";
  }
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "Unknown";
}

function DiagnosticsViewer({ diagnostics }) {
  if (!diagnostics || typeof diagnostics !== "object") {
    return <p className="taly-admin-bugs-muted">No diagnostics included.</p>;
  }

  return <pre className="taly-admin-bugs-diagnostics">{JSON.stringify(diagnostics, null, 2)}</pre>;
}

export default function AdminBugReportsPage() {
  const [adminAccessToken, setAdminAccessToken] = useState("");
  const [reports, setReports] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");

  const selectedReport = useMemo(
    () => reports.find((report) => report.id === selectedId) || reports[0] || null,
    [reports, selectedId],
  );

  const loadReports = async (token = adminAccessToken) => {
    const resolvedToken = token || (await resolveAdminAccessToken());
    if (resolvedToken && resolvedToken !== adminAccessToken) {
      setAdminAccessToken(resolvedToken);
    }

    if (!resolvedToken) {
      setStatus("Sign in with a TALY admin account.");
      return;
    }

    setLoading(true);
    setStatus("");
    try {
      const response = await fetch("/api/admin/bug-reports", {
        headers: { Authorization: `Bearer ${resolvedToken}` },
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || "Unable to load bug reports.");
      }
      setReports(Array.isArray(payload.reports) ? payload.reports : []);
      setSelectedId((current) => current || payload.reports?.[0]?.id || "");
      setStatus(`Loaded ${payload.reports?.length || 0} reports.`);
    } catch {
      setReports([]);
      setStatus("Unable to load bug reports.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReports();
  }, []);

  const updateReport = async (reportId, patch) => {
    setStatus("");
    try {
      const token = adminAccessToken || (await resolveAdminAccessToken());
      const response = await fetch("/api/admin/bug-reports", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: reportId, ...patch }),
      });
      if (!response.ok) {
        throw new Error("Update failed");
      }
      await loadReports(token);
      setSelectedId(reportId);
      setStatus("Report updated.");
    } catch {
      setStatus("Could not update that report.");
    }
  };

  return (
    <main className="taly-admin-bugs-shell">
      <header className="taly-admin-bugs-header">
        <div>
          <p>Internal</p>
          <h1>Bug Reports</h1>
        </div>
        <div className="taly-admin-bugs-token">
          <button type="button" onClick={() => loadReports()} disabled={loading}>
            <ShieldCheck size={16} aria-hidden="true" />
            Admin refresh
          </button>
          <button type="button" onClick={() => loadReports()} disabled={loading}>
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      {status ? <p className="taly-admin-bugs-status">{status}</p> : null}

      <div className="taly-admin-bugs-layout">
        <section className="taly-admin-bugs-list" aria-label="New bugs">
          {reports.map((report) => (
            <button
              type="button"
              key={report.id}
              className={selectedReport?.id === report.id ? "is-active" : ""}
              onClick={() => setSelectedId(report.id)}
            >
              <span>
                <Bug size={15} aria-hidden="true" />
                {report.issue_summary || "Bug report"}
              </span>
              <small>{report.status} · {report.priority} · {formatDate(report.created_at)}</small>
            </button>
          ))}
          {!reports.length ? <p className="taly-admin-bugs-muted">No reports loaded.</p> : null}
        </section>

        <section className="taly-admin-bugs-detail" aria-label="Bug report detail">
          {selectedReport ? (
            <>
              <div className="taly-admin-bugs-detail-head">
                <div>
                  <p>{selectedReport.route || "No route"} · {formatDate(selectedReport.created_at)}</p>
                  <h2>{selectedReport.issue_summary}</h2>
                </div>
                {selectedReport.screenshot_url ? (
                  <a href={selectedReport.screenshot_url} target="_blank" rel="noreferrer">Screenshot</a>
                ) : null}
              </div>

              <div className="taly-admin-bugs-controls">
                <label>
                  Status
                  <select value={selectedReport.status} onChange={(event) => updateReport(selectedReport.id, { status: event.target.value })}>
                    {STATUS_OPTIONS.map((option) => <option key={option}>{option}</option>)}
                  </select>
                </label>
                <label>
                  Priority
                  <select value={selectedReport.priority} onChange={(event) => updateReport(selectedReport.id, { priority: event.target.value })}>
                    {PRIORITY_OPTIONS.map((option) => <option key={option}>{option}</option>)}
                  </select>
                </label>
              </div>

              <dl className="taly-admin-bugs-meta">
                <div><dt>User/contact</dt><dd>{selectedReport.user_id || selectedReport.contact_email || "Not provided"}</dd></div>
                <div><dt>Trying to do</dt><dd>{selectedReport.expected_action || "Not provided"}</dd></div>
                <div><dt>Steps</dt><dd>{selectedReport.steps_to_reproduce || "Not provided"}</dd></div>
                <div><dt>User agent</dt><dd>{selectedReport.user_agent || "Not provided"}</dd></div>
              </dl>

              <label className="taly-admin-bugs-notes">
                Notes
                <textarea
                  value={selectedReport.notes || ""}
                  onChange={(event) => {
                    const value = event.target.value;
                    setReports((current) => current.map((report) => report.id === selectedReport.id ? { ...report, notes: value } : report));
                  }}
                  onBlur={(event) => updateReport(selectedReport.id, { notes: event.target.value })}
                  rows={4}
                />
              </label>

              <DiagnosticsViewer diagnostics={selectedReport.diagnostics} />
            </>
          ) : (
            <p className="taly-admin-bugs-muted">Select a report.</p>
          )}
        </section>
      </div>
    </main>
  );
}
