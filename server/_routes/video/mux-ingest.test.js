import assert from "node:assert/strict";
import test from "node:test";

import { isApprovedMuxIngestUrl, verifyMuxIngestSourceUrl } from "./mux-ingest.js";

const ORIGINAL_SUPABASE_URL = process.env.SUPABASE_URL;

function withSupabaseUrl(value, fn) {
  process.env.SUPABASE_URL = value;
  let restoreImmediately = true;
  try {
    const result = fn();
    if (result && typeof result.then === "function") {
      restoreImmediately = false;
      return result.finally(() => {
        if (ORIGINAL_SUPABASE_URL === undefined) {
          delete process.env.SUPABASE_URL;
        } else {
          process.env.SUPABASE_URL = ORIGINAL_SUPABASE_URL;
        }
      });
    }
    return result;
  } finally {
    if (restoreImmediately) {
      if (ORIGINAL_SUPABASE_URL === undefined) {
        delete process.env.SUPABASE_URL;
      } else {
        process.env.SUPABASE_URL = ORIGINAL_SUPABASE_URL;
      }
    }
  }
}

test("Mux ingest approves TALY-owned and user-owned Supabase battle video URLs", () => {
  withSupabaseUrl("https://project-ref.supabase.co", () => {
    const userId = "11111111-1111-4111-8111-111111111111";

    assert.equal(isApprovedMuxIngestUrl("https://www.talyvote.com/assets/video.mp4", userId), true);
    assert.equal(
      isApprovedMuxIngestUrl(
        `https://project-ref.supabase.co/storage/v1/object/public/battle-videos/${userId}/clip/video.mp4`,
        userId,
      ),
      true,
    );
  });
});

test("Mux ingest rejects unapproved, private, localhost, and cross-user URLs", () => {
  withSupabaseUrl("https://project-ref.supabase.co", () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const otherUserId = "22222222-2222-4222-8222-222222222222";

    assert.equal(isApprovedMuxIngestUrl("http://www.talyvote.com/assets/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("hTTp://www.talyvote.com/assets/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("HtTpS://www.talyvote.com/assets/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("https://localhost/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("HTTPS://LOCALHOST/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("https://127.0.0.1/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("https://[::1]/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("https://[fc00::1]/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("https://[fd00::1]/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("https://[fe80::1]/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("https://192.168.1.10/video.mp4", userId), false);
    assert.equal(isApprovedMuxIngestUrl("https://media.example.com/video.mp4", userId), false);
    assert.equal(
      isApprovedMuxIngestUrl(
        `https://project-ref.supabase.co/storage/v1/object/public/battle-videos/${otherUserId}/clip/video.mp4`,
        userId,
      ),
      false,
    );
    assert.equal(
      isApprovedMuxIngestUrl(
        "https://project-ref.supabase.co/storage/v1/object/public/battle-videos/%32%32%32%32%32%32%32%32-2222-4222-8222-222222222222/clip/video.mp4",
        userId,
      ),
      false,
    );
  });
});

test("Mux ingest source verification rejects redirects before handing URLs to Mux", async () => {
  await withSupabaseUrl("https://project-ref.supabase.co", async () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const sourceUrl = `https://project-ref.supabase.co/storage/v1/object/public/battle-videos/${userId}/clip/video.mp4`;

    assert.equal(
      await verifyMuxIngestSourceUrl(sourceUrl, userId, {
        fetchImpl: async () => ({
          ok: false,
          redirected: false,
          status: 302,
        }),
      }),
      false,
    );
    assert.equal(
      await verifyMuxIngestSourceUrl(sourceUrl, userId, {
        fetchImpl: async () => ({
          ok: true,
          redirected: true,
          status: 200,
        }),
      }),
      false,
    );

    assert.equal(
      await verifyMuxIngestSourceUrl(sourceUrl, userId, {
        fetchImpl: async () => ({
          ok: true,
          redirected: false,
          status: 200,
        }),
      }),
      true,
    );
  });
});
