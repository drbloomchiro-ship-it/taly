import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { ROUTES } from "./api-router.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

async function loadVercelConfig() {
  const raw = await readFile(path.join(rootDir, "vercel.json"), "utf8");
  return JSON.parse(raw);
}

test("Vercel namespace rewrites are registered in api-router", async () => {
  const vercelConfig = await loadVercelConfig();
  const namespaceRewrites = vercelConfig.rewrites.filter((rewrite) =>
    String(rewrite.destination || "").startsWith("/api/api-router?namespace="),
  );

  assert.deepEqual(
    namespaceRewrites.map((rewrite) => rewrite.source),
    [
      "/api/stripe/(.*)",
      "/api/pixabay/(.*)",
      "/api/studio/(.*)",
      "/api/telemetry/(.*)",
      "/api/video/(.*)",
      "/api/webhooks/(.*)",
    ],
  );

  for (const rewrite of namespaceRewrites) {
    const destination = new URL(rewrite.destination, "https://www.talyvote.com");
    const namespace = destination.searchParams.get("namespace");
    assert.ok(namespace, rewrite.source);
    assert.ok(ROUTES[namespace], `Missing api-router namespace for ${rewrite.source}`);
    assert.ok(Object.keys(ROUTES[namespace]).length > 0, `Empty api-router namespace for ${namespace}`);
  }
});

test("Important Vercel API rewrites remain present", async () => {
  const vercelConfig = await loadVercelConfig();
  const rewriteMap = new Map(vercelConfig.rewrites.map((rewrite) => [rewrite.source, rewrite.destination]));

  const expected = {
    "/api/economy/gift": "/api/economy-router?action=gift",
    "/api/economy/vote": "/api/economy-router?action=vote",
    "/api/economy/public-feed": "/api/economy-router?action=public_feed",
    "/api/economy/public-profiles": "/api/economy-router?action=public_profiles",
    "/api/economy/unlock": "/api/economy-router?action=unlock",
    "/api/economy/match-queue": "/api/economy-router?action=auto_match_queued_battles",
    "/api/legal/current": "/api/legal-router?action=current",
    "/api/legal/accept": "/api/legal-router?action=accept",
    "/api/legal/acceptances": "/api/legal-router?action=acceptances",
    "/api/admin/bug-reports": "/api/admin/bug-reports",
    "/api/auth/callback/apple": "/api/auth-callback-apple",
  };

  for (const [source, destination] of Object.entries(expected)) {
    assert.equal(rewriteMap.get(source), destination, source);
  }
});

test("Critical api-router route handlers are registered", () => {
  const expectedRoutes = [
    ["pixabay", "search"],
    ["pixabay", "import"],
    ["stripe", "checkout-coins"],
    ["stripe", "checkout-plans"],
    ["stripe", "webhook"],
    ["studio", "upload-battle-video"],
    ["telemetry", "events"],
    ["video", "mux-direct-upload"],
    ["video", "mux-ingest"],
    ["webhooks", "mux"],
  ];

  for (const [namespace, route] of expectedRoutes) {
    assert.equal(typeof ROUTES[namespace]?.[route], "function", `${namespace}/${route}`);
  }
});
