import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

const requiredFiles = [
  "docs/taly-apple-launch-readiness.md",
  "docs/taly-testflight-signing-handoff.md",
  "docs/taly-device-qa-matrix.md",
  "docs/taly-ai-validation-matrix.md",
  "docs/taly-ai-end-to-end-qa-sweep.md",
  "docs/taly-button-qa-sweep.md",
  "docs/taly-app-store-connect-packet.md",
  "docs/taly-live-dashboard-config-checklist.md",
  "docs/taly-legal-compliance-review.md",
  "docs/taly-legal-review-checklist.md",
  "docs/taly-app-store-review-checklist.md",
  "docs/taly-ios-workflow.md",
  "docs/taly-launch-day-runbook.md",
  "docs/taly-release-decision-log.md",
  "docs/taly-rollback-hotfix-plan.md",
  "docs/taly-production-monitoring-checklist.md",
  "docs/taly-support-triage-playbook.md",
  "docs/taly-evidence-folder-standard.md",
  "docs/taly-feature-flag-matrix.md",
  "ios/App/App/Info.plist",
  "ios/App/App/PrivacyInfo.xcprivacy",
  "src/App.jsx",
  "src/AdvertisingExperience.jsx",
];

const contentChecks = [
  {
    file: "src/App.jsx",
    includes: [
      "Where content competes.",
      "Talix Labs LLC",
      "const talyFooterCopyrightLine = `© 2026 ${publicBrandName}. All rights reserved.`;",
      "const talyFooterOperatorLine = `${publicBrandName} is operated by ${legalEntityName}.`;",
      '"policy-help"',
      '"privacy-policy"',
    ],
  },
  {
    file: "ios/App/App/Info.plist",
    includes: ["CFBundleDisplayName", "<string>TALY</string>", "<string>taly</string>"],
  },
  {
    file: "docs/taly-app-store-connect-packet.md",
    includes: [
      "https://www.talyvote.com",
      "https://www.talyvote.com/#policy-help",
      "https://www.talyvote.com/#privacy-policy",
      "Vote. Compete. Go Viral.",
      "Talix Labs LLC",
    ],
  },
  {
    file: "docs/taly-live-dashboard-config-checklist.md",
    includes: [
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "TALY_PUBLIC_APP_ORIGIN",
      "com.taly.app",
    ],
  },
  {
    file: "docs/taly-launch-day-runbook.md",
    includes: [
      "Go / No-Go Gate",
      "docs/taly-production-monitoring-checklist.md",
      "docs/taly-release-decision-log.md",
    ],
  },
  {
    file: "docs/taly-rollback-hotfix-plan.md",
    includes: ["P0", "Web Rollback", "Billing Hotfix Rules"],
  },
  {
    file: "docs/taly-support-triage-playbook.md",
    includes: ["support@talyvote.com", "privacy@talyvote.com", "dmca@talyvote.com"],
  },
];

const missingFiles = requiredFiles.filter((relativeFile) => !fs.existsSync(path.join(root, relativeFile)));

if (missingFiles.length > 0) {
  console.error("Missing required launch packet files:");
  missingFiles.forEach((file) => console.error(`- ${file}`));
  process.exit(1);
}

const failedChecks = [];

for (const check of contentChecks) {
  const absolutePath = path.join(root, check.file);
  const contents = fs.readFileSync(absolutePath, "utf8");

  for (const needle of check.includes) {
    if (!contents.includes(needle)) {
      failedChecks.push(`${check.file} is missing: ${needle}`);
    }
  }
}

if (failedChecks.length > 0) {
  console.error("Launch packet verification failed:");
  failedChecks.forEach((message) => console.error(`- ${message}`));
  process.exit(1);
}

console.log("TALY launch packet is present in-repo.");
console.log("Verified docs, iOS metadata, billing identifiers, legal branding, and support URLs.");
