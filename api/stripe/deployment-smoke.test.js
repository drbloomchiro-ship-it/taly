import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { ROUTES } from "../api-router.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const frontendSourceDirs = ["src", "lib"].map((dir) => path.join(rootDir, dir));

async function readTextFile(relativePath) {
  return await readFile(path.join(rootDir, relativePath), "utf8");
}

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return await listFiles(entryPath);
      }
      return entryPath;
    }),
  );

  return files.flat();
}

async function listExistingFiles(dirs) {
  const existingDirs = dirs.filter((dir) => existsSync(dir));
  const files = await Promise.all(existingDirs.map((dir) => listFiles(dir)));

  return files.flat();
}

function normalizeIgnoreEntry(line = "") {
  return line
    .trim()
    .replace(/^\//, "")
    .replace(/\/+$/, "");
}

function isIgnoredByVercelignore(relativeFilePath, vercelignore) {
  const normalizedPath = relativeFilePath.replaceAll(path.sep, "/");
  return vercelignore
    .split("\n")
    .map(normalizeIgnoreEntry)
    .filter((entry) => entry && !entry.startsWith("#") && !entry.startsWith("!"))
    .some((entry) => normalizedPath === entry || normalizedPath.startsWith(`${entry}/`));
}

function getStripeRouteFromUrl(url) {
  return String(url || "")
    .replace(/^\/api\/stripe\//, "")
    .split(/[?#]/)[0]
    .replace(/^\/+|\/+$/g, "");
}

function getStripeRewriteDestination(vercelConfig, route) {
  const rewrites = Array.isArray(vercelConfig.rewrites) ? vercelConfig.rewrites : [];
  const exactRewrite = rewrites.find((rewrite) => rewrite.source === `/api/stripe/${route}`);
  if (exactRewrite) {
    return exactRewrite.destination;
  }

  const wildcardRewrite = rewrites.find((rewrite) =>
    ["/api/stripe/(.*)", "/api/stripe/:path*"].includes(String(rewrite.source || "")),
  );
  return wildcardRewrite?.destination || "";
}

function rewriteDeploysRoute(destination, route) {
  if (!destination) {
    return false;
  }

  const url = new URL(destination, "https://www.talyvote.com");
  if (url.pathname !== "/api/api-router") {
    return true;
  }

  const namespace = url.searchParams.get("namespace");
  const rewrittenRoute = url.searchParams.get("route");

  if (namespace !== "stripe") {
    return false;
  }

  return rewrittenRoute === route || rewrittenRoute === "$1" || rewrittenRoute === ":path*"
    ? typeof ROUTES.stripe?.[route] === "function"
    : false;
}

test("frontend /api/stripe URLs have deployable Vercel handlers or rewrites", async () => {
  const [vercelignore, vercelConfig, frontendFiles] = await Promise.all([
    readTextFile(".vercelignore"),
    readTextFile("vercel.json").then(JSON.parse),
    listExistingFiles(frontendSourceDirs),
  ]);

  const frontendStripeUrls = new Set();
  const stripeUrlPattern = /\/api\/stripe\/[A-Za-z0-9/_-]+(?:\?[A-Za-z0-9_=&${}().+\-:%]+)?/g;

  for (const file of frontendFiles.filter((srcFile) => /\.(jsx?|tsx?)$/.test(srcFile))) {
    const contents = await readFile(file, "utf8");
    for (const match of contents.matchAll(stripeUrlPattern)) {
      frontendStripeUrls.add(match[0]);
    }
  }

  assert.ok(frontendStripeUrls.size > 0, "Expected at least one frontend /api/stripe URL to smoke-test.");

  const missingDeployTargets = [];
  for (const url of [...frontendStripeUrls].sort()) {
    const route = getStripeRouteFromUrl(url);
    const handlerPath = `api/stripe/${route}.js`;
    const hasDeployableHandler = existsSync(path.join(rootDir, handlerPath)) &&
      !isIgnoredByVercelignore(handlerPath, vercelignore);
    const hasRewrite = rewriteDeploysRoute(getStripeRewriteDestination(vercelConfig, route), route);

    if (!hasDeployableHandler && !hasRewrite) {
      missingDeployTargets.push(`${url} -> ${handlerPath}`);
    }
  }

  assert.deepEqual(missingDeployTargets, []);
});
