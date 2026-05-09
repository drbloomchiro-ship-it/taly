import { readFile } from "node:fs/promises";

const VERCELIGNORE_PATH = ".vercelignore";

const protectedEntries = [
  "api",
  "api/_lib",
  "api/_routes",
  "lib",
  "public",
  "src",
  "index.html",
  "package.json",
  "package-lock.json",
  "vercel.json",
  "vite.config.js",
];

const requiredSensitiveIgnores = [
  ".env",
  ".env.*",
  ".vercel",
  "*.p8",
  "*.pem",
  "*.key",
  "*credentials*.json",
  "*secret*.json",
];

const broadRuntimeGlobs = [
  "*.js",
  "*.jsx",
  "*.mjs",
  "*.ts",
  "*.tsx",
  "*.json",
  "**/*.js",
  "**/*.jsx",
  "**/*.mjs",
  "**/*.ts",
  "**/*.tsx",
  "**/*.json",
];

function normalizeEntry(line = "") {
  return line
    .replace(/\r/g, "")
    .trim()
    .replace(/^\//, "")
    .replace(/\/+$/, "");
}

function isCommentOrBlank(line = "") {
  const trimmed = line.trim();
  return !trimmed || trimmed.startsWith("#");
}

function blocksProtectedEntry(entry, protectedEntry) {
  return (
    entry === protectedEntry ||
    entry === `${protectedEntry}/**` ||
    entry === `${protectedEntry}/**/*` ||
    protectedEntry.startsWith(`${entry}/`)
  );
}

let contents = "";
try {
  contents = await readFile(VERCELIGNORE_PATH, "utf8");
} catch (error) {
  console.error(`Missing ${VERCELIGNORE_PATH}; cannot verify deployment ignore rules.`);
  process.exit(1);
}

const findings = [];
const lines = contents.split("\n");
const presentIgnoreEntries = new Set();

lines.forEach((line, index) => {
  if (isCommentOrBlank(line)) {
    return;
  }

  const trimmed = line.trim();
  const isNegated = trimmed.startsWith("!");
  const entry = normalizeEntry(isNegated ? trimmed.slice(1) : trimmed);
  if (!entry) {
    return;
  }

  if (!isNegated) {
    presentIgnoreEntries.add(entry);
  }

  if (isNegated) {
    return;
  }

  if (broadRuntimeGlobs.includes(entry)) {
    findings.push({
      line: index + 1,
      entry,
      reason: "broad runtime file glob",
    });
    return;
  }

  const blockedProtectedEntry = protectedEntries.find((protectedEntry) => blocksProtectedEntry(entry, protectedEntry));
  if (blockedProtectedEntry) {
    findings.push({
      line: index + 1,
      entry,
      reason: `would exclude ${blockedProtectedEntry}`,
    });
  }
});

const missingSensitiveIgnores = requiredSensitiveIgnores.filter((entry) => !presentIgnoreEntries.has(entry));
missingSensitiveIgnores.forEach((entry) => {
  findings.push({
    line: 0,
    entry,
    reason: "required sensitive-file ignore pattern is missing",
  });
});

if (findings.length > 0) {
  console.error(`${VERCELIGNORE_PATH} guard failed:`);
  findings.forEach((finding) => {
    const location = finding.line > 0 ? `${VERCELIGNORE_PATH}:${finding.line}` : VERCELIGNORE_PATH;
    console.error(`- ${location} "${finding.entry}" ${finding.reason}`);
  });
  process.exit(1);
}

console.log(`${VERCELIGNORE_PATH} guard passed.`);
