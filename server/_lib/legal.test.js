import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCurrentLegalDocumentSignature,
  hasAcceptedCurrentLegalDocuments,
} from "./legal.js";

const currentDocuments = [
  {
    document_type: "terms",
    version: "terms-2026-04-19",
    effective_at: "2026-04-19T00:00:00.000Z",
  },
  {
    document_type: "privacy",
    version: "privacy-2026-04-19",
    effective_at: "2026-04-19T00:00:00.000Z",
  },
];

test("legal document signature includes terms and privacy versions", () => {
  assert.equal(
    buildCurrentLegalDocumentSignature(currentDocuments),
    "privacy:privacy-2026-04-19|terms:terms-2026-04-19",
  );
});

test("current signature acceptance remains valid even when accepted before effective date", () => {
  assert.equal(
    hasAcceptedCurrentLegalDocuments({
      currentDocuments,
      latestAcceptance: {
        id: "acceptance-1",
        agreed_to_terms: true,
        terms_version: "privacy:privacy-2026-04-19|terms:terms-2026-04-19",
        created_at: "2026-04-18T23:59:59.000Z",
      },
    }),
    true,
  );
});

test("legacy terms-only acceptance is valid only after current documents are effective", () => {
  assert.equal(
    hasAcceptedCurrentLegalDocuments({
      currentDocuments,
      latestAcceptance: {
        id: "acceptance-2",
        agreed_to_terms: true,
        terms_version: "terms-2026-04-19",
        created_at: "2026-04-20T00:00:00.000Z",
      },
    }),
    true,
  );
});

test("separate terms and privacy versions are accepted when both are current", () => {
  assert.equal(
    hasAcceptedCurrentLegalDocuments({
      currentDocuments,
      latestAcceptance: {
        id: "acceptance-4",
        agreed_to_terms: true,
        terms_version: "terms-2026-04-19",
        privacy_version: "privacy-2026-04-19",
        created_at: "2026-04-18T23:59:59.000Z",
      },
    }),
    true,
  );
});

test("legacy terms-only acceptance before a current privacy change requires review", () => {
  const changedPrivacyDocuments = [
    currentDocuments[0],
    {
      document_type: "privacy",
      version: "privacy-2026-05-01",
      effective_at: "2026-05-01T00:00:00.000Z",
    },
  ];

  assert.equal(
    hasAcceptedCurrentLegalDocuments({
      currentDocuments: changedPrivacyDocuments,
      latestAcceptance: {
        id: "acceptance-3",
        agreed_to_terms: true,
        terms_version: "terms-2026-04-19",
        created_at: "2026-04-20T00:00:00.000Z",
      },
    }),
    false,
  );
});
