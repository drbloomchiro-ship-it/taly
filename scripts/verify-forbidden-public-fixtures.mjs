import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const includeBuildOutput = process.argv.includes("--include-build-output");
const includeIosOutput = process.argv.includes("--include-ios-output");

const forbiddenNeedles = [
  ["public-launch", "-fallback"].join(""),
  ["public_launch", "_fallback"].join(""),
  ["<span>", "Mu", "x", "</span>"].join(""),
  ["eqxwavbmgodghkokgxpy.supabase.co", "/storage/v1/object/public/battle-videos"].join(""),
].map((value) => value.toLowerCase());

const skippedDirectories = new Set([
  ".git",
  ".vercel",
  "node_modules",
  ...(includeBuildOutput ? [] : ["dist"]),
]);

const skippedFiles = new Set([
  ".DS_Store",
  ".env.local",
  "package-lock.json",
]);

const binaryExtensions = new Set([
  ".gif",
  ".ico",
  ".jpeg",
  ".jpg",
  ".mov",
  ".mp4",
  ".pdf",
  ".png",
  ".webp",
]);

const matches = [];

function shouldSkipDirectory(relativePath, directoryName) {
  if (skippedDirectories.has(directoryName)) {
    return true;
  }

  if (!includeIosOutput && relativePath.startsWith(`ios${path.sep}App${path.sep}App${path.sep}public`)) {
    return true;
  }

  return false;
}

function shouldSkipFile(filePath, fileName) {
  return skippedFiles.has(fileName) || binaryExtensions.has(path.extname(filePath).toLowerCase());
}

function scanFile(filePath) {
  const relativePath = path.relative(root, filePath);
  const content = fs.readFileSync(filePath, "utf8").toLowerCase();

  forbiddenNeedles.forEach((needle) => {
    const index = content.indexOf(needle);

    if (index >= 0) {
      const line = content.slice(0, index).split("\n").length;
      matches.push(`${relativePath}:${line} contains blocked launch fixture content`);
    }
  });
}

function walk(directoryPath) {
  fs.readdirSync(directoryPath, { withFileTypes: true }).forEach((entry) => {
    const absolutePath = path.join(directoryPath, entry.name);
    const relativePath = path.relative(root, absolutePath);

    if (entry.isDirectory()) {
      if (!shouldSkipDirectory(relativePath, entry.name)) {
        walk(absolutePath);
      }
      return;
    }

    if (entry.isFile() && !shouldSkipFile(absolutePath, entry.name)) {
      scanFile(absolutePath);
    }
  });
}

walk(root);

if (matches.length > 0) {
  console.error("Blocked launch fixture content found:");
  matches.forEach((match) => console.error(`- ${match}`));
  process.exit(1);
}

console.log("No blocked launch fixture content found.");
