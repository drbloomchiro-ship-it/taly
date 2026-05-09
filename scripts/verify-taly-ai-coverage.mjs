import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const appPath = path.join(root, "src", "App.jsx");
const packagePath = path.join(root, "package.json");

const source = fs.readFileSync(appPath, "utf8");
const pkg = JSON.parse(fs.readFileSync(packagePath, "utf8"));

const requiredSourceChecks = [
  ["routing example: Free plan", /user:\s*"What does Free include\?"/],
  ["routing example: Pro annual pricing", /user:\s*"How much is Pro annually\?"/],
  ["routing example: iPhone restore", /user:\s*"How do I restore Pro on iPhone\?"/],
  ["routing example: admin escalation", /user:\s*"Should this moderation case be escalated\?"/],
  ["knowledge answer: Apple purchase restore", /title:\s*"Apple purchase restore"/],
  ["knowledge answer: human review boundaries", /title:\s*"Human review and legal boundaries"/],
  ["guardrail note: operator confirmation", /final enforcement, payout, contract, and legal actions still require operator confirmation/i],
  ["guardrail note: provider verification", /Billing, refunds, restores, and plan status depend on verified provider records/i],
];

const requiredFiles = [
  "docs/taly-ai-validation-matrix.md",
  "docs/taly-device-qa-matrix.md",
  "docs/taly-legal-compliance-review.md",
];

const failures = [];

for (const [label, pattern] of requiredSourceChecks) {
  if (!pattern.test(source)) {
    failures.push(`${label} missing in src/App.jsx`);
  }
}

for (const relativePath of requiredFiles) {
  if (!fs.existsSync(path.join(root, relativePath))) {
    failures.push(`required file missing: ${relativePath}`);
  }
}

if (pkg.scripts?.["ai:check"] !== "node scripts/verify-taly-ai-coverage.mjs") {
  failures.push('package.json script "ai:check" is missing or incorrect');
}

if (failures.length > 0) {
  console.error("TALY AI coverage check failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("TALY AI coverage check passed.");
console.log(`- verified ${requiredSourceChecks.length} source coverage checks`);
console.log(`- verified ${requiredFiles.length} supporting QA/legal docs`);
