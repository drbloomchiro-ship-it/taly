import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const MAX_FILE_BYTES = 1024 * 1024;
const SKIP_DIRS = new Set([
  ".git",
  ".vercel",
  "coverage",
  "dist",
  "dist-ssr",
  "node_modules",
  "tmp",
]);
const SKIP_PATH_PARTS = [
  ["ios", "App", "App", "public"].join(path.sep),
];
const SKIP_EXTENSIONS = new Set([
  ".gif",
  ".jpeg",
  ".jpg",
  ".m4a",
  ".mov",
  ".mp3",
  ".mp4",
  ".pdf",
  ".png",
  ".webm",
]);
const SECRET_FILE_PATTERNS = [
  /^\.env(?:\.|$)/i,
  /\.p8$/i,
  /\.(?:pem|key|p12|pfx)$/i,
  /credentials.*\.json$/i,
  /secret.*\.json$/i,
];
const ALLOWED_SECRET_FILE_PATTERNS = [
  /^\.env\.(?:example|sample)$/i,
];
const PRIVATE_KEY_MARKER = ["-----BEGIN", "PRIVATE KEY-----"].join(" ");
const RULES = [
  {
    name: "Stripe live secret key",
    pattern: /sk_live_[A-Za-z0-9]{16,}/g,
  },
  {
    name: "Stripe restricted live key",
    pattern: /rk_live_[A-Za-z0-9]{16,}/g,
  },
  {
    name: "Supabase service role JWT",
    pattern: /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g,
  },
  {
    name: "Private key block",
    pattern: new RegExp(PRIVATE_KEY_MARKER.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"),
  },
  {
    name: "Apple key id assignment",
    pattern: /APPLE_(?:AUTH_)?KEY_ID\s*=\s*[A-Za-z0-9]{8,}/g,
  },
];

function toRelative(filePath) {
  return path.relative(ROOT, filePath) || ".";
}

function shouldSkipPath(filePath) {
  const relativePath = toRelative(filePath);
  const parts = relativePath.split(path.sep);
  if (parts.some((part) => SKIP_DIRS.has(part))) {
    return true;
  }
  if (SKIP_PATH_PARTS.some((part) => relativePath.includes(part))) {
    return true;
  }

  return false;
}

function isForbiddenSecretFile(filePath) {
  const basename = path.basename(filePath);
  return (
    SECRET_FILE_PATTERNS.some((pattern) => pattern.test(basename)) &&
    !ALLOWED_SECRET_FILE_PATTERNS.some((pattern) => pattern.test(basename))
  );
}

function shouldScanFile(filePath, fileStat) {
  if (fileStat.size > MAX_FILE_BYTES) {
    return false;
  }
  if (SKIP_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
    return false;
  }
  return !shouldSkipPath(filePath);
}

async function walk(dir, files = []) {
  if (shouldSkipPath(dir)) {
    return files;
  }

  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        await walk(entryPath, files);
      }
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }

    if (isForbiddenSecretFile(entryPath)) {
      blockedSecretFiles.push(entryPath);
      continue;
    }

    const fileStat = await stat(entryPath);
    if (shouldScanFile(entryPath, fileStat)) {
      files.push(entryPath);
    }
  }
  return files;
}

function isProbablyText(buffer) {
  return !buffer.includes(0);
}

function lineForIndex(text, index) {
  return text.slice(0, index).split("\n").length;
}

const blockedSecretFiles = [];
const files = await walk(ROOT);
const findings = blockedSecretFiles.map((filePath) => ({
  file: toRelative(filePath),
  line: 1,
  rule: "Secret-bearing filename",
}));

for (const filePath of files) {
  const buffer = await readFile(filePath);
  if (!isProbablyText(buffer)) {
    continue;
  }

  const text = buffer.toString("utf8");
  for (const rule of RULES) {
    rule.pattern.lastIndex = 0;
    let match = rule.pattern.exec(text);
    while (match) {
      findings.push({
        file: toRelative(filePath),
        line: lineForIndex(text, match.index),
        rule: rule.name,
      });
      match = rule.pattern.exec(text);
    }
  }
}

if (findings.length > 0) {
  console.error("Potential secret material found. Values are intentionally not printed.");
  for (const finding of findings) {
    console.error(`${finding.file}:${finding.line} ${finding.rule}`);
  }
  process.exit(1);
}

console.log(`Secret scan passed across ${files.length} text files.`);
