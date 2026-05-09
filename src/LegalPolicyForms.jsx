import { FileText, Scale, Send, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";

const SUCCESS_MESSAGE = "Your request has been submitted.";
const ERROR_MESSAGE = "We couldn’t submit your request right now. Please try again.";
const requestTypeOptions = [
  "Access my data",
  "Delete my data",
  "Delete my account",
  "Update my account information",
  "Other",
];

function getSourcePage() {
  if (typeof window === "undefined") {
    return "";
  }

  return window.location.href;
}

function LegalPolicyFormShell({
  eyebrow,
  title,
  description,
  icon: Icon,
  children,
}) {
  return (
    <section className="policy-soft-card legal-policy-form-card">
      <div className="legal-policy-form-head">
        <div className="legal-policy-form-icon">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="policy-apple-section-label">{eyebrow}</p>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function useSecurePolicySubmission(initialState, endpoint, validate) {
  const [formState, setFormState] = useState(initialState);
  const [status, setStatus] = useState({ kind: "", message: "" });
  const [submitting, setSubmitting] = useState(false);

  const updateField = (field, value) => {
    setFormState((current) => ({ ...current, [field]: value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const validationMessage = validate?.(formState) || "";
    if (validationMessage) {
      setStatus({ kind: "error", message: validationMessage });
      return;
    }

    setSubmitting(true);
    setStatus({ kind: "", message: "" });

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...formState,
          sourcePage: getSourcePage(),
        }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        setStatus({ kind: "error", message: payload?.error || ERROR_MESSAGE });
        return;
      }

      setStatus({ kind: "success", message: payload?.message || SUCCESS_MESSAGE });
      setFormState(initialState);
    } catch {
      setStatus({ kind: "error", message: ERROR_MESSAGE });
    } finally {
      setSubmitting(false);
    }
  };

  return {
    formState,
    status,
    submitting,
    submit,
    updateField,
  };
}

function validateEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

function renderStatus(status) {
  if (!status.message) {
    return null;
  }

  return (
    <p className={status.kind === "success" ? "legal-policy-form-status success" : "legal-policy-form-status error"}>
      {status.message}
    </p>
  );
}

export function DmcaNoticeForm() {
  const initialState = useMemo(
    () => ({
      fullName: "",
      companyOrRightsHolder: "",
      email: "",
      phone: "",
      copyrightedWorkDescription: "",
      infringingUrl: "",
      additionalDetails: "",
      goodFaithCheckbox: false,
      perjuryCheckbox: false,
      signature: "",
      honeypot: "",
    }),
    [],
  );
  const { formState, updateField, submit, status, submitting } = useSecurePolicySubmission(
    initialState,
    "/api/dmca",
    (values) => {
      if (!values.fullName.trim() || !values.copyrightedWorkDescription.trim() || !values.infringingUrl.trim() || !values.signature.trim()) {
        return ERROR_MESSAGE;
      }
      if (!validateEmail(values.email)) {
        return ERROR_MESSAGE;
      }
      if (!values.goodFaithCheckbox || !values.perjuryCheckbox) {
        return ERROR_MESSAGE;
      }
      return "";
    },
  );

  return (
    <LegalPolicyFormShell
      eyebrow="Submit a DMCA Notice"
      title="Copyright claims are submitted securely."
      description="Use this server-side form for copyright takedown requests. TALY records the request metadata automatically when you submit."
      icon={ShieldCheck}
    >
      <form className="policy-form-grid legal-policy-form-grid" onSubmit={submit}>
        <div className="legal-policy-form-two-column">
          <label className="legal-policy-field">
            <span>Full Name</span>
            <input className="policy-light-input" value={formState.fullName} onChange={(event) => updateField("fullName", event.target.value)} maxLength={160} required />
          </label>
          <label className="legal-policy-field">
            <span>Company or Rights Holder</span>
            <input className="policy-light-input" value={formState.companyOrRightsHolder} onChange={(event) => updateField("companyOrRightsHolder", event.target.value)} maxLength={160} />
          </label>
        </div>

        <div className="legal-policy-form-two-column">
          <label className="legal-policy-field">
            <span>Email</span>
            <input type="email" className="policy-light-input" value={formState.email} onChange={(event) => updateField("email", event.target.value)} maxLength={160} required />
          </label>
          <label className="legal-policy-field">
            <span>Phone</span>
            <input type="tel" className="policy-light-input" value={formState.phone} onChange={(event) => updateField("phone", event.target.value)} maxLength={40} />
          </label>
        </div>

        <label className="legal-policy-field">
          <span>Copyrighted Work Description</span>
          <textarea className="policy-light-textarea" value={formState.copyrightedWorkDescription} onChange={(event) => updateField("copyrightedWorkDescription", event.target.value)} maxLength={3000} required />
        </label>

        <label className="legal-policy-field">
          <span>Infringing URL</span>
          <textarea className="policy-light-textarea legal-policy-short-textarea" value={formState.infringingUrl} onChange={(event) => updateField("infringingUrl", event.target.value)} maxLength={1000} required />
        </label>

        <label className="legal-policy-field">
          <span>Additional Details</span>
          <textarea className="policy-light-textarea" value={formState.additionalDetails} onChange={(event) => updateField("additionalDetails", event.target.value)} maxLength={2500} />
        </label>

        <input
          type="text"
          value={formState.honeypot}
          onChange={(event) => updateField("honeypot", event.target.value)}
          className="legal-policy-honeypot"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />

        <div className="legal-policy-checkbox-list">
          <label className="legal-policy-checkbox-row">
            <input type="checkbox" checked={formState.goodFaithCheckbox} onChange={(event) => updateField("goodFaithCheckbox", event.target.checked)} required />
            <span>I have a good-faith belief this use is not authorized.</span>
          </label>
          <label className="legal-policy-checkbox-row">
            <input type="checkbox" checked={formState.perjuryCheckbox} onChange={(event) => updateField("perjuryCheckbox", event.target.checked)} required />
            <span>I declare under penalty of perjury that the information is accurate and I am authorized to act.</span>
          </label>
        </div>

        <label className="legal-policy-field">
          <span>Signature</span>
          <input className="policy-light-input" value={formState.signature} onChange={(event) => updateField("signature", event.target.value)} maxLength={160} required />
        </label>

        <div className="legal-policy-form-actions">
          <button type="submit" className="policy-dark-button" disabled={submitting}>
            <Send className="h-4 w-4" />
            {submitting ? "Submitting..." : "Submit DMCA Notice"}
          </button>
          {renderStatus(status)}
        </div>
      </form>
    </LegalPolicyFormShell>
  );
}

export function DmcaCounterNoticeForm() {
  const initialState = useMemo(
    () => ({
      fullName: "",
      email: "",
      phone: "",
      removedContentUrl: "",
      explanation: "",
      consentToJurisdictionCheckbox: false,
      perjuryCheckbox: false,
      signature: "",
      honeypot: "",
    }),
    [],
  );
  const { formState, updateField, submit, status, submitting } = useSecurePolicySubmission(
    initialState,
    "/api/dmca-counter",
    (values) => {
      if (!values.fullName.trim() || !values.removedContentUrl.trim() || !values.explanation.trim() || !values.signature.trim()) {
        return ERROR_MESSAGE;
      }
      if (!validateEmail(values.email)) {
        return ERROR_MESSAGE;
      }
      if (!values.consentToJurisdictionCheckbox || !values.perjuryCheckbox) {
        return ERROR_MESSAGE;
      }
      return "";
    },
  );

  return (
    <LegalPolicyFormShell
      eyebrow="Submit Counter-Notice"
      title="Counter-notices stay private and structured."
      description="If your content was removed in error, submit the required counter-notice details here. TALY routes the submission securely on the server."
      icon={Scale}
    >
      <form className="policy-form-grid legal-policy-form-grid" onSubmit={submit}>
        <div className="legal-policy-form-two-column">
          <label className="legal-policy-field">
            <span>Full Name</span>
            <input className="policy-light-input" value={formState.fullName} onChange={(event) => updateField("fullName", event.target.value)} maxLength={160} required />
          </label>
          <label className="legal-policy-field">
            <span>Email</span>
            <input type="email" className="policy-light-input" value={formState.email} onChange={(event) => updateField("email", event.target.value)} maxLength={160} required />
          </label>
        </div>

        <div className="legal-policy-form-two-column">
          <label className="legal-policy-field">
            <span>Phone</span>
            <input type="tel" className="policy-light-input" value={formState.phone} onChange={(event) => updateField("phone", event.target.value)} maxLength={40} />
          </label>
          <label className="legal-policy-field">
            <span>Signature</span>
            <input className="policy-light-input" value={formState.signature} onChange={(event) => updateField("signature", event.target.value)} maxLength={160} required />
          </label>
        </div>

        <label className="legal-policy-field">
          <span>Removed Content URL</span>
          <textarea className="policy-light-textarea legal-policy-short-textarea" value={formState.removedContentUrl} onChange={(event) => updateField("removedContentUrl", event.target.value)} maxLength={1000} required />
        </label>

        <label className="legal-policy-field">
          <span>Explanation</span>
          <textarea className="policy-light-textarea" value={formState.explanation} onChange={(event) => updateField("explanation", event.target.value)} maxLength={3000} required />
        </label>

        <input
          type="text"
          value={formState.honeypot}
          onChange={(event) => updateField("honeypot", event.target.value)}
          className="legal-policy-honeypot"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />

        <div className="legal-policy-checkbox-list">
          <label className="legal-policy-checkbox-row">
            <input type="checkbox" checked={formState.consentToJurisdictionCheckbox} onChange={(event) => updateField("consentToJurisdictionCheckbox", event.target.checked)} required />
            <span>I consent to the applicable jurisdiction for this counter-notice.</span>
          </label>
          <label className="legal-policy-checkbox-row">
            <input type="checkbox" checked={formState.perjuryCheckbox} onChange={(event) => updateField("perjuryCheckbox", event.target.checked)} required />
            <span>I declare under penalty of perjury that this counter-notice is accurate.</span>
          </label>
        </div>

        <div className="legal-policy-form-actions">
          <button type="submit" className="policy-dark-button" disabled={submitting}>
            <FileText className="h-4 w-4" />
            {submitting ? "Submitting..." : "Submit Counter-Notice"}
          </button>
          {renderStatus(status)}
        </div>
      </form>
    </LegalPolicyFormShell>
  );
}

export function PrivacyRequestForm() {
  const initialState = useMemo(
    () => ({
      fullName: "",
      email: "",
      requestType: requestTypeOptions[0],
      username: "",
      details: "",
      acknowledgementCheckbox: false,
      honeypot: "",
    }),
    [],
  );
  const { formState, updateField, submit, status, submitting } = useSecurePolicySubmission(
    initialState,
    "/api/privacy",
    (values) => {
      if (!values.fullName.trim() || !values.details.trim()) {
        return ERROR_MESSAGE;
      }
      if (!validateEmail(values.email) || !values.acknowledgementCheckbox) {
        return ERROR_MESSAGE;
      }
      return "";
    },
  );

  return (
    <LegalPolicyFormShell
      eyebrow="Privacy Request"
      title="Privacy requests go through a protected server flow."
      description="Use this form for access, deletion, account information updates, and other privacy-related requests."
      icon={ShieldCheck}
    >
      <form className="policy-form-grid legal-policy-form-grid" onSubmit={submit}>
        <div className="legal-policy-form-two-column">
          <label className="legal-policy-field">
            <span>Full Name</span>
            <input className="policy-light-input" value={formState.fullName} onChange={(event) => updateField("fullName", event.target.value)} maxLength={160} required />
          </label>
          <label className="legal-policy-field">
            <span>Email</span>
            <input type="email" className="policy-light-input" value={formState.email} onChange={(event) => updateField("email", event.target.value)} maxLength={160} required />
          </label>
        </div>

        <div className="legal-policy-form-two-column">
          <label className="legal-policy-field">
            <span>Request Type</span>
            <select className="policy-light-input legal-policy-select" value={formState.requestType} onChange={(event) => updateField("requestType", event.target.value)}>
              {requestTypeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="legal-policy-field">
            <span>Username</span>
            <input className="policy-light-input" value={formState.username} onChange={(event) => updateField("username", event.target.value)} maxLength={80} />
          </label>
        </div>

        <label className="legal-policy-field">
          <span>Details</span>
          <textarea className="policy-light-textarea" value={formState.details} onChange={(event) => updateField("details", event.target.value)} maxLength={3000} required />
        </label>

        <input
          type="text"
          value={formState.honeypot}
          onChange={(event) => updateField("honeypot", event.target.value)}
          className="legal-policy-honeypot"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />

        <label className="legal-policy-checkbox-row">
          <input type="checkbox" checked={formState.acknowledgementCheckbox} onChange={(event) => updateField("acknowledgementCheckbox", event.target.checked)} required />
          <span>I certify that the information provided is accurate and that I am authorized to make this request.</span>
        </label>

        <div className="legal-policy-form-actions">
          <button type="submit" className="policy-dark-button" disabled={submitting}>
            <Send className="h-4 w-4" />
            {submitting ? "Submitting..." : "Submit Request"}
          </button>
          {renderStatus(status)}
        </div>
      </form>
    </LegalPolicyFormShell>
  );
}

export function GeneralLegalContactForm({
  eyebrow = "General Legal / Support",
  title = "Secure support requests stay off the public page.",
  description = "Use this form for legal, support, accessibility, or policy questions without exposing destination inboxes.",
  endpoint = "/api/contact",
  subjectLabel = "Subject",
  messageLabel = "Message",
  submitLabel = "Submit Request",
  initialSubject = "",
}) {
  const initialState = useMemo(
    () => ({
      fullName: "",
      email: "",
      subject: initialSubject,
      message: "",
      honeypot: "",
    }),
    [initialSubject],
  );
  const { formState, updateField, submit, status, submitting } = useSecurePolicySubmission(
    initialState,
    endpoint,
    (values) => {
      if (!values.fullName.trim() || !values.subject.trim() || !values.message.trim()) {
        return ERROR_MESSAGE;
      }
      if (!validateEmail(values.email)) {
        return ERROR_MESSAGE;
      }
      return "";
    },
  );

  return (
    <LegalPolicyFormShell eyebrow={eyebrow} title={title} description={description} icon={Send}>
      <form className="policy-form-grid legal-policy-form-grid" onSubmit={submit}>
        <div className="legal-policy-form-two-column">
          <label className="legal-policy-field">
            <span>Full Name</span>
            <input className="policy-light-input" value={formState.fullName} onChange={(event) => updateField("fullName", event.target.value)} maxLength={160} required />
          </label>
          <label className="legal-policy-field">
            <span>Email</span>
            <input type="email" className="policy-light-input" value={formState.email} onChange={(event) => updateField("email", event.target.value)} maxLength={160} required />
          </label>
        </div>

        <label className="legal-policy-field">
          <span>{subjectLabel}</span>
          <input className="policy-light-input" value={formState.subject} onChange={(event) => updateField("subject", event.target.value)} maxLength={200} required />
        </label>

        <label className="legal-policy-field">
          <span>{messageLabel}</span>
          <textarea className="policy-light-textarea" value={formState.message} onChange={(event) => updateField("message", event.target.value)} maxLength={3000} required />
        </label>

        <input
          type="text"
          value={formState.honeypot}
          onChange={(event) => updateField("honeypot", event.target.value)}
          className="legal-policy-honeypot"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />

        <div className="legal-policy-form-actions">
          <button type="submit" className="policy-dark-button" disabled={submitting}>
            <Send className="h-4 w-4" />
            {submitting ? "Submitting..." : submitLabel}
          </button>
          {renderStatus(status)}
        </div>
      </form>
    </LegalPolicyFormShell>
  );
}
