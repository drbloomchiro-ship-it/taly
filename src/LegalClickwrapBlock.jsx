import React from "react";

import {
  LEGAL_ACCEPTANCE_ESIGN_NOTICE,
} from "./legalDocuments";

function stopCheckboxToggle(event) {
  event.stopPropagation();
}

export default function LegalClickwrapBlock({
  checkboxId,
  checked = false,
  onCheckedChange,
  termsUrl = "",
  privacyUrl = "",
  disabled = false,
  errorMessage = "",
  className = "",
  noticeText = LEGAL_ACCEPTANCE_ESIGN_NOTICE,
  linkConnectorText = " and ",
  trailingText = ", and I consent to the use of electronic records and electronic signatures.",
}) {
  const noticeId = `${checkboxId}-notice`;
  const errorId = `${checkboxId}-error`;
  const describedBy = [noticeId, errorMessage ? errorId : ""].filter(Boolean).join(" ");
  const shellClassName = ["legal-clickwrap-block", className].filter(Boolean).join(" ");

  return (
    <div className={shellClassName}>
      <div className="legal-clickwrap-checkbox-row checkbox-row">
        <input
          id={checkboxId}
          type="checkbox"
          className="legal-clickwrap-checkbox"
          checked={checked}
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={(event) => onCheckedChange?.(event.target.checked)}
        />
        <label htmlFor={checkboxId} className="legal-clickwrap-label">
          I have read and agree to the TALY{" "}
          <a
            href={termsUrl || "#"}
            target="_blank"
            rel="noreferrer"
            className="legal-clickwrap-link"
            onClick={stopCheckboxToggle}
          >
            Terms of Service
          </a>{" "}
          {linkConnectorText}
          <a
            href={privacyUrl || "#"}
            target="_blank"
            rel="noreferrer"
            className="legal-clickwrap-link"
            onClick={stopCheckboxToggle}
          >
            Privacy Policy
          </a>
          {trailingText}
        </label>
      </div>
      <p id={noticeId} className="legal-clickwrap-notice">
        {noticeText}
      </p>
      {errorMessage ? (
        <p id={errorId} className="legal-clickwrap-error" role="status" aria-live="polite">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
