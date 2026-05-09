import {
  dmcaCounterNoticeSchema,
  dmcaNoticeSchema,
  generalContactSchema,
  privacyRequestSchema,
  submitSecureLegalRequest,
} from "../server/_lib/secure-contact.js";
import { getRequestSearchParams } from "../server/_lib/stripe.js";

const formConfigurations = {
  dmca: {
    endpointKey: "dmca",
    destinationEnvKey: "DMCA_CONTACT_EMAIL",
    schema: dmcaNoticeSchema,
    subject: "[TALY DMCA Notice]",
    heading: "TALY DMCA Notice Submission",
    buildFields: (payload) => [
      `Full name: ${payload.fullName}`,
      `Company or rights holder: ${payload.companyOrRightsHolder || "Not provided"}`,
      `Email: ${payload.email}`,
      `Phone: ${payload.phone || "Not provided"}`,
      `Copyrighted work description:\n${payload.copyrightedWorkDescription}`,
      `Infringing URL:\n${payload.infringingUrl}`,
      `Additional details:\n${payload.additionalDetails || "Not provided"}`,
      `Good faith checkbox: ${payload.goodFaithCheckbox ? "Yes" : "No"}`,
      `Perjury checkbox: ${payload.perjuryCheckbox ? "Yes" : "No"}`,
      `Signature: ${payload.signature}`,
    ],
  },
  "dmca-counter": {
    endpointKey: "dmca-counter",
    destinationEnvKey: "DMCA_CONTACT_EMAIL",
    schema: dmcaCounterNoticeSchema,
    subject: "[TALY DMCA Counter-Notice]",
    heading: "TALY DMCA Counter-Notice Submission",
    buildFields: (payload) => [
      `Full name: ${payload.fullName}`,
      `Email: ${payload.email}`,
      `Phone: ${payload.phone || "Not provided"}`,
      `Removed content URL:\n${payload.removedContentUrl}`,
      `Explanation:\n${payload.explanation}`,
      `Consent to jurisdiction checkbox: ${payload.consentToJurisdictionCheckbox ? "Yes" : "No"}`,
      `Perjury checkbox: ${payload.perjuryCheckbox ? "Yes" : "No"}`,
      `Signature: ${payload.signature}`,
    ],
  },
  privacy: {
    endpointKey: "privacy",
    destinationEnvKeys: ["PRIVACY_CONTACT_EMAIL"],
    schema: privacyRequestSchema,
    subject: "[TALY Privacy Request]",
    heading: "TALY Privacy Request Submission",
    teamLabel: "TALY Privacy",
    buildFields: (payload) => [
      `Full name: ${payload.fullName}`,
      `Email: ${payload.email}`,
      `Request type: ${payload.requestType}`,
      `Username: ${payload.username || "Not provided"}`,
      `Details:\n${payload.details}`,
      `Acknowledgement checkbox: ${payload.acknowledgementCheckbox ? "Yes" : "No"}`,
    ],
  },
  contact: {
    endpointKey: "contact",
    destinationEnvKey: "ADMIN_CONTACT_EMAIL",
    schema: generalContactSchema,
    subject: "[TALY Legal Contact]",
    heading: "TALY Legal / Support Contact Submission",
    buildFields: (payload) => [
      `Full name: ${payload.fullName}`,
      `Email: ${payload.email}`,
      `Subject: ${payload.subject}`,
      `Message:\n${payload.message}`,
    ],
  },
  support: {
    endpointKey: "support",
    destinationEnvKeys: ["SUPPORT_CONTACT_EMAIL"],
    schema: generalContactSchema,
    subject: "[TALY Support Request]",
    heading: "TALY Support Request Submission",
    teamLabel: "TALY Support",
    buildFields: (payload) => [
      `Full name: ${payload.fullName}`,
      `Email: ${payload.email}`,
      `Subject: ${payload.subject}`,
      `Message:\n${payload.message}`,
    ],
  },
  accessibility: {
    endpointKey: "accessibility",
    destinationEnvKeys: ["ACCESSIBILITY_CONTACT_EMAIL"],
    schema: generalContactSchema,
    subject: "[TALY Accessibility Request]",
    heading: "TALY Accessibility Request Submission",
    teamLabel: "TALY Accessibility",
    buildFields: (payload) => [
      `Full name: ${payload.fullName}`,
      `Email: ${payload.email}`,
      `Subject: ${payload.subject}`,
      `Message:\n${payload.message}`,
    ],
  },
  safety: {
    endpointKey: "safety",
    destinationEnvKeys: ["SAFETY_CONTACT_EMAIL"],
    schema: generalContactSchema,
    subject: "[TALY Safety Report]",
    heading: "TALY Safety Report Submission",
    teamLabel: "TALY Safety",
    buildFields: (payload) => [
      `Full name: ${payload.fullName}`,
      `Email: ${payload.email}`,
      `Subject: ${payload.subject}`,
      `Message:\n${payload.message}`,
    ],
  },
};

export default async function handler(req, res) {
  const formId = String(getRequestSearchParams(req).get("form") || "").trim();
  const configuration = formConfigurations[formId];

  if (!configuration) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "We couldn’t submit your request right now. Please try again." }));
    return;
  }

  await submitSecureLegalRequest(req, res, configuration);
}
