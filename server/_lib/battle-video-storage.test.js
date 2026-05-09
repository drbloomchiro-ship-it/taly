import assert from "node:assert/strict";
import test from "node:test";

import {
  BATTLE_VIDEO_ALLOWED_MIME_TYPES,
  BATTLE_VIDEO_GLOBAL_LIMIT_FALLBACK_BYTES,
  BATTLE_VIDEO_MAX_UPLOAD_BYTES,
  BATTLE_VIDEOS_BUCKET,
  ensureBattleVideosBucketReady,
  ensureBattleVideosStoragePoliciesReady,
  resetBattleVideosBucketReadyCacheForTests,
} from "./battle-video-storage.js";

function createStorageAdmin({ updateError = null, updateErrors = null, createError = null, bucket = null } = {}) {
  const calls = [];
  const queuedUpdateErrors = Array.isArray(updateErrors) ? [...updateErrors] : null;

  return {
    calls,
    storage: {
      async updateBucket(id, options) {
        calls.push({ method: "updateBucket", id, options });
        return { error: queuedUpdateErrors ? queuedUpdateErrors.shift() || null : updateError };
      },
      async createBucket(id, options) {
        calls.push({ method: "createBucket", id, options });
        return { error: createError };
      },
      async getBucket(id) {
        calls.push({ method: "getBucket", id });
        return {
          data: bucket || {
            id,
            file_size_limit: BATTLE_VIDEO_GLOBAL_LIMIT_FALLBACK_BYTES,
          },
          error: null,
        };
      },
    },
  };
}

test("ensureBattleVideosBucketReady updates the bucket for large resumable phone video uploads", async () => {
  resetBattleVideosBucketReadyCacheForTests();
  const supabaseAdmin = createStorageAdmin();

  const result = await ensureBattleVideosBucketReady(supabaseAdmin);
  const updateCall = supabaseAdmin.calls[0];

  assert.equal(result.action, "updated");
  assert.equal(updateCall.method, "updateBucket");
  assert.equal(updateCall.id, BATTLE_VIDEOS_BUCKET);
  assert.equal(updateCall.options.public, true);
  assert.equal(updateCall.options.fileSizeLimit, BATTLE_VIDEO_MAX_UPLOAD_BYTES);
  assert.equal(updateCall.options.fileSizeLimit, 5 * 1024 * 1024 * 1024);
  assert.deepEqual(updateCall.options.allowedMimeTypes, BATTLE_VIDEO_ALLOWED_MIME_TYPES);
  assert.ok(updateCall.options.allowedMimeTypes.includes("video/quicktime"));
  assert.ok(updateCall.options.allowedMimeTypes.includes("video/x-quicktime"));
  assert.ok(updateCall.options.allowedMimeTypes.includes("video/hevc"));
  assert.ok(updateCall.options.allowedMimeTypes.includes("video/3gpp"));
});

test("ensureBattleVideosBucketReady creates the bucket when production is missing it", async () => {
  resetBattleVideosBucketReadyCacheForTests();
  const missingBucketError = Object.assign(new Error("Bucket not found"), { status: 404 });
  const supabaseAdmin = createStorageAdmin({ updateError: missingBucketError });

  const result = await ensureBattleVideosBucketReady(supabaseAdmin);

  assert.equal(result.action, "created");
  assert.deepEqual(
    supabaseAdmin.calls.map((call) => call.method),
    ["updateBucket", "createBucket"],
  );
  assert.equal(supabaseAdmin.calls[1].id, BATTLE_VIDEOS_BUCKET);
  assert.equal(supabaseAdmin.calls[1].options.fileSizeLimit, BATTLE_VIDEO_MAX_UPLOAD_BYTES);
});

test("ensureBattleVideosBucketReady does not trust stale bucket metadata when the Supabase global limit is lower", async () => {
  resetBattleVideosBucketReadyCacheForTests();
  const globalLimitError = Object.assign(new Error("The object exceeded the maximum allowed size"), {
    statusCode: 413,
  });
  const supabaseAdmin = createStorageAdmin({
    updateErrors: [globalLimitError, null],
    bucket: {
      id: BATTLE_VIDEOS_BUCKET,
      file_size_limit: BATTLE_VIDEO_GLOBAL_LIMIT_FALLBACK_BYTES * 10,
    },
  });

  const result = await ensureBattleVideosBucketReady(supabaseAdmin);

  assert.equal(result.ok, false);
  assert.equal(result.action, "global-limit-blocked-mime-updated");
  assert.equal(result.maxUploadBytes, BATTLE_VIDEO_GLOBAL_LIMIT_FALLBACK_BYTES);
  assert.equal(result.bucketReportedMaxUploadBytes, BATTLE_VIDEO_GLOBAL_LIMIT_FALLBACK_BYTES * 10);
  assert.deepEqual(
    supabaseAdmin.calls.map((call) => call.method),
    ["updateBucket", "getBucket", "updateBucket"],
  );
  assert.equal(supabaseAdmin.calls[2].options.fileSizeLimit, undefined);
  assert.deepEqual(supabaseAdmin.calls[2].options.allowedMimeTypes, BATTLE_VIDEO_ALLOWED_MIME_TYPES);
});

test("ensureBattleVideosStoragePoliciesReady repairs owner-scoped storage RLS policies", async () => {
  resetBattleVideosBucketReadyCacheForTests();
  const originalFetch = globalThis.fetch;
  const originalAccessToken = process.env.SUPABASE_MANAGEMENT_ACCESS_TOKEN;
  const originalProjectRef = process.env.SUPABASE_PROJECT_REF;
  let request = null;

  process.env.SUPABASE_MANAGEMENT_ACCESS_TOKEN = "test-management-token";
  process.env.SUPABASE_PROJECT_REF = "test-project-ref";
  globalThis.fetch = async (url, init) => {
    request = { url, init };
    return {
      ok: true,
      status: 201,
      async text() {
        return "";
      },
    };
  };

  try {
    const result = await ensureBattleVideosStoragePoliciesReady();
    const body = JSON.parse(request.init.body);

    assert.equal(result.ok, true);
    assert.equal(result.action, "storage-policies-ready");
    assert.match(String(request.url), /\/projects\/test-project-ref\/database\/query$/);
    assert.match(body.query, /drop policy if exists "TALY battle videos are publicly readable"/);
    assert.match(body.query, /drop policy if exists "Battle videos are publicly viewable"/);
    assert.match(body.query, /create policy "TALY users upload their own battle videos"/);
    assert.match(body.query, /storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/);
    assert.match(body.query, new RegExp(`bucket_id = '${BATTLE_VIDEOS_BUCKET}'`));
    assert.doesNotMatch(body.query, /create policy "TALY battle videos are publicly readable"/);
    assert.doesNotMatch(body.query, /for select\s+to public/i);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalAccessToken === undefined) {
      delete process.env.SUPABASE_MANAGEMENT_ACCESS_TOKEN;
    } else {
      process.env.SUPABASE_MANAGEMENT_ACCESS_TOKEN = originalAccessToken;
    }
    if (originalProjectRef === undefined) {
      delete process.env.SUPABASE_PROJECT_REF;
    } else {
      process.env.SUPABASE_PROJECT_REF = originalProjectRef;
    }
    resetBattleVideosBucketReadyCacheForTests();
  }
});
