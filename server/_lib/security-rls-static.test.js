import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const sqlPath = (...parts) => path.join(rootDir, ...parts);

const userRlsSqlFiles = [
  "docs/security-critical-rls-remediation.sql",
  "docs/COPY_PASTE_THIS_IN_SUPABASE_SQL_EDITOR.sql",
  "docs/COPY_PASTE_CREATOR_VERIFICATION_SQL.sql",
  "docs/supabase-bootstrap.sql",
  "docs/supabase-engagement-core.sql",
  "docs/supabase_taly_full_platform.sql",
  "docs/supabase_taly_live_required_master.sql",
  "docs/supabase_taly_platform_repair.sql",
  "docs/supabase_taly_required_now.sql",
];

const paymentRlsSqlFiles = [
  "docs/security-critical-rls-remediation.sql",
  "docs/COPY_PASTE_THIS_IN_SUPABASE_SQL_EDITOR.sql",
  "docs/COPY_PASTE_CREATOR_VERIFICATION_SQL.sql",
  "docs/supabase-bootstrap.sql",
  "docs/supabase_taly_full_platform.sql",
  "docs/supabase_taly_live_required_master.sql",
  "docs/supabase_taly_required_now.sql",
];

async function readSql(relativePath) {
  return readFile(sqlPath(relativePath), "utf8");
}

function extractPublicProfilesTable(sql) {
  const match = /create table if not exists public\.public_profiles\s*\(([\s\S]*?)\);/i.exec(sql);
  return match?.[1] || "";
}

test("SQL docs expose only safe public profile columns instead of public users reads", async () => {
  for (const relativePath of userRlsSqlFiles) {
    const sql = await readSql(relativePath);
    const publicProfilesTable = extractPublicProfilesTable(sql);

    assert.doesNotMatch(sql, /create policy "public users read users"/i, relativePath);
    assert.match(sql, /create policy "authenticated users read own user row"/i, relativePath);
    assert.match(sql, /create policy "public read public profiles"/i, relativePath);
    assert.match(publicProfilesTable, /\bid\b/i, relativePath);
    assert.match(publicProfilesTable, /\busername\b/i, relativePath);
    assert.match(publicProfilesTable, /\bdisplay_name\b/i, relativePath);
    assert.match(publicProfilesTable, /\bavatar_url\b/i, relativePath);
    assert.doesNotMatch(publicProfilesTable, /\bemail\b/i, relativePath);
    assert.doesNotMatch(publicProfilesTable, /\bstripe_account_id\b/i, relativePath);
    assert.doesNotMatch(publicProfilesTable, /\bhas_accepted_terms\b/i, relativePath);
    assert.doesNotMatch(publicProfilesTable, /\baccepted_terms_version\b/i, relativePath);
  }
});

test("SQL docs deny all anon/authenticated client access to payments", async () => {
  for (const relativePath of paymentRlsSqlFiles) {
    const sql = await readSql(relativePath);

    assert.match(sql, /alter table public\.payments enable row level security;/i, relativePath);
    assert.match(sql, /create policy "payments no client access"/i, relativePath);
    assert.match(sql, /to authenticated,\s*anon/i, relativePath);
    assert.match(sql, /using \(false\)\s*with check \(false\)/i, relativePath);
  }
});
