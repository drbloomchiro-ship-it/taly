import assert from "node:assert/strict";
import test from "node:test";

import {
  attachPublicProfilesToPublicBattleFeedRows,
  buildQueuedBattleAutoMatches,
  decodePublicBattleFeedCursor,
  encodePublicBattleFeedCursor,
} from "./economy.js";
import {
  buildSupabaseBattleMetadataPayload,
  extractBattleVideoOwnerIdFromUrl,
} from "../../src/battlePersistence.js";

test("public battle feed cursors round-trip score, timestamp, and id", () => {
  const row = {
    id: "11111111-1111-4111-8111-111111111111",
    final_score: 42.5,
    created_at: "2026-04-28T12:30:00.000Z",
  };

  const cursor = encodePublicBattleFeedCursor(row);
  const decoded = decodePublicBattleFeedCursor(cursor);

  assert.equal(decoded.score, 42.5);
  assert.equal(decoded.createdAt, row.created_at);
  assert.equal(decoded.id, row.id);
});

test("public battle feed cursors ignore malformed input", () => {
  assert.equal(decodePublicBattleFeedCursor("not-a-cursor"), null);
  assert.equal(
    decodePublicBattleFeedCursor(
      Buffer.from(
        JSON.stringify({
          id: "not-a-uuid",
          score: 1,
          createdAt: "2026-04-28T12:30:00.000Z",
        }),
      ).toString("base64url"),
    ),
    null,
  );
});

test("public battle feed rows include only public creator profile fields", () => {
  const rows = [
    {
      id: "battle-with-profiles",
      creator_id: "user-a",
      creator_a_id: "user-a",
      creator_b_id: "user-b",
      battle_metadata: {},
    },
  ];
  const [row] = attachPublicProfilesToPublicBattleFeedRows(rows, [
    {
      id: "user-a",
      username: "ari",
      display_name: "Ari",
      avatar_url: "data:image/png;base64,avatar-a",
      email: "private-a@example.com",
    },
    {
      id: "user-b",
      username: "@bea",
      display_name: "Bea",
      avatar_url: "https://cdn.taly.test/bea.png",
      email: "private-b@example.com",
    },
  ]);

  assert.deepEqual(row.public_profiles, [
    {
      id: "user-a",
      username: "ari",
      display_name: "Ari",
      avatar_url: "/brand/taly-icon-192.png",
    },
    {
      id: "user-b",
      username: "bea",
      display_name: "Bea",
      avatar_url: "https://cdn.taly.test/bea.png",
    },
  ]);
  assert.equal("email" in row.public_profiles[0], false);
});

test("public battle feed profiles use battle video owner ids when side ids are missing", () => {
  const creatorAId = "11111111-1111-4111-8111-111111111111";
  const creatorBId = "22222222-2222-4222-8222-222222222222";
  const rows = [
    {
      id: "battle-with-inferred-profile",
      creator_id: creatorAId,
      creator_a_id: creatorAId,
      creator_b_id: null,
      battle_metadata: {
        contenderA: {
          video: `https://cdn.taly.test/storage/v1/object/public/battle-videos/${creatorAId}/a/video.mp4`,
        },
        contenderB: {
          video: `https://cdn.taly.test/storage/v1/object/public/battle-videos/${creatorBId}/b/video.mp4`,
        },
      },
    },
  ];
  const [row] = attachPublicProfilesToPublicBattleFeedRows(rows, [
    {
      id: creatorAId,
      username: "ari",
      display_name: "Ari",
      avatar_url: "https://cdn.taly.test/ari.png",
    },
    {
      id: creatorBId,
      username: "bea",
      display_name: "Bea",
      avatar_url: "https://cdn.taly.test/bea.png",
    },
  ]);

  assert.deepEqual(
    row.public_profiles.map((profile) => profile.id),
    [creatorAId, creatorBId],
  );
});

test("public battle feed keeps existing profile avatars when loaded rows have no avatar", () => {
  const creatorAId = "11111111-1111-4111-8111-111111111111";
  const rows = [
    {
      id: "battle-with-existing-avatar",
      creator_id: creatorAId,
      creator_a_id: creatorAId,
      battle_metadata: {},
      public_profiles: [
        {
          id: creatorAId,
          username: "ari",
          display_name: "Ari",
          avatar_url: "https://cdn.taly.test/current-avatar.jpg",
        },
      ],
    },
  ];
  const [row] = attachPublicProfilesToPublicBattleFeedRows(rows, [
    {
      id: creatorAId,
      username: "ari",
      display_name: "Ari",
      avatar_url: "",
    },
  ]);

  assert.equal(row.public_profiles[0].avatar_url, "https://cdn.taly.test/current-avatar.jpg");
});

test("public battle feed uses the TALY icon when creator profiles have no avatar", () => {
  const creatorAId = "80a43fc9-c57f-41f3-8311-79a53d7dbd7b";
  const creatorBId = "5fa13288-9960-463f-9e13-e40823396f65";
  const [row] = attachPublicProfilesToPublicBattleFeedRows(
    [
      {
        id: "battle-with-launch-profile-fallback",
        creator_id: creatorAId,
        creator_a_id: creatorAId,
        creator_b_id: creatorBId,
        battle_metadata: {},
      },
    ],
    [
      { id: creatorAId, username: "cora", display_name: "Cora B", avatar_url: "" },
      { id: creatorBId, username: "sagem", display_name: "Sage M", avatar_url: "" },
    ],
  );

  assert.deepEqual(
    row.public_profiles.map((profile) => profile.avatar_url),
    ["/brand/taly-icon-192.png", "/brand/taly-icon-192.png"],
  );
});

test("public battle feed strips stale demo profile avatar paths", () => {
  const creatorAId = "80a43fc9-c57f-41f3-8311-79a53d7dbd7b";
  const creatorBId = "5fa13288-9960-463f-9e13-e40823396f65";
  const [row] = attachPublicProfilesToPublicBattleFeedRows(
    [
      {
        id: "battle-with-stale-demo-profiles",
        creator_id: creatorAId,
        creator_a_id: creatorAId,
        creator_b_id: creatorBId,
        public_profiles: [
          { id: creatorAId, username: "cora", display_name: "Cora B", avatar_url: "/profile-avatars/cora-profile-v2.jpeg" },
          { id: creatorBId, username: "sagem", display_name: "Sage M", avatar_url: "/profile-avatars/sagem-profile-v2.jpeg" },
        ],
        battle_metadata: {},
      },
    ],
    [],
  );

  assert.deepEqual(
    row.public_profiles.map((profile) => profile.avatar_url),
    ["/brand/taly-icon-192.png", "/brand/taly-icon-192.png"],
  );
});

test("battle metadata preserves the side owner id from battle video storage paths", () => {
  const creatorBId = "22222222-2222-4222-8222-222222222222";
  const video = `https://cdn.taly.test/storage/v1/object/public/battle-videos/${creatorBId}/b/video.mp4`;
  const metadata = buildSupabaseBattleMetadataPayload({
    id: "battle-id",
    contenderA: {
      label: "A",
      creator: "Ari",
      video: "https://cdn.taly.test/a.mp4",
    },
    contenderB: {
      label: "B",
      creator: "Bea",
      video,
    },
  });

  assert.equal(extractBattleVideoOwnerIdFromUrl(video), creatorBId);
  assert.equal(metadata.contenderB.creatorUserId, creatorBId);
});

function createQueuedBattleRow({
  id,
  creatorId,
  creatorName,
  category = "Dancing",
  title = `${creatorName} queue clip`,
  hashtags = [category.toLowerCase()],
  activityHint = category,
  video = `https://cdn.taly.test/${id || "video"}.mp4`,
  createdAt = "2026-04-20T10:00:00.000Z",
} = {}) {
  return {
    id,
    creator_id: creatorId,
    creator_a_id: creatorId,
    creator_b_id: null,
    title,
    status: "queued",
    created_at: createdAt,
    clip_length_seconds: 18,
    battle_metadata: {
      localBattleId: `local-${id}`,
      source: "creator_upload",
      ownerHandle: `@${creatorName.toLowerCase().replace(/\s+/g, "")}`,
      ownerDisplayName: creatorName,
      matchedCategory: category,
      matchingState: "queued",
      queuedForMatch: true,
      clipLengthSeconds: 18,
      hashtags,
      contenderA: {
        label: "A",
        creator: creatorName,
        clipTitle: `${creatorName} clip`,
        video,
        creatorUserId: creatorId,
        contentScan: {
          categoryHint: category,
          activityHint,
          labels: [category, activityHint].filter(Boolean),
        },
      },
      contenderB: {
        label: "B",
        creator: "Opponent pending",
        video: "",
      },
    },
  };
}

function createReusableBattleRow(overrides = {}) {
  const row = createQueuedBattleRow(overrides);
  row.status = "live";
  row.battle_metadata = {
    ...row.battle_metadata,
    status: "matched",
    matchingState: "matched",
    queuedForMatch: false,
    matchedAt: "2026-04-20T09:00:00.000Z",
    matchedBattleId: `existing-${overrides.id || "battle"}`,
  };
  return row;
}

test("buildQueuedBattleAutoMatches pairs different users queued in the same category", () => {
  const first = createQueuedBattleRow({
    id: "queue-a",
    creatorId: "user-a",
    creatorName: "Ari",
    category: "Dancing",
  });
  const second = createQueuedBattleRow({
    id: "queue-b",
    creatorId: "user-b",
    creatorName: "Bea",
    category: "Dancing",
    createdAt: "2026-04-20T10:02:00.000Z",
  });

  const result = buildQueuedBattleAutoMatches([first, second]);

  assert.equal(result.candidates.length, 2);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].left.rowId, "queue-a");
  assert.equal(result.matches[0].right.rowId, "queue-b");
  assert.equal(result.matches[0].categoryMatch, true);
});

test("buildQueuedBattleAutoMatches does not use open fallback for unrelated topics", () => {
  const coffee = createQueuedBattleRow({
    id: "coffee-a",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Latte art coffee battle",
    category: "Drinks",
    activityHint: "Coffee",
    hashtags: ["coffee", "latte"],
    video: "https://cdn.taly.test/coffee-latte-art.mp4",
  });
  const surfing = createQueuedBattleRow({
    id: "surf-b",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Morning surf session",
    category: "Fitness / Strength / Stunts",
    activityHint: "Surfing",
    hashtags: ["surfing", "waves"],
    createdAt: "2026-04-20T10:02:00.000Z",
    video: "https://cdn.taly.test/surf-session.mp4",
  });

  const result = buildQueuedBattleAutoMatches([coffee, surfing]);

  assert.equal(result.candidates.length, 2);
  assert.equal(result.matches.length, 0);
});

test("buildQueuedBattleAutoMatches does not treat fitness as a style fit check", () => {
  const fitness = createQueuedBattleRow({
    id: "fitness-open",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Fitness workout",
    category: "Open",
    activityHint: "",
    hashtags: ["fitness", "workout"],
    video: "https://cdn.taly.test/fitness-workout.mp4",
  });
  const style = createQueuedBattleRow({
    id: "style-open",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Fit check",
    category: "Open",
    activityHint: "",
    hashtags: ["fitcheck", "outfit"],
    createdAt: "2026-04-20T10:02:00.000Z",
    video: "https://cdn.taly.test/fit-check.mp4",
  });

  const result = buildQueuedBattleAutoMatches([fitness, style]);
  const fitnessCandidate = result.candidates.find((candidate) => candidate.rowId === "fitness-open");
  const styleCandidate = result.candidates.find((candidate) => candidate.rowId === "style-open");

  assert.equal(fitnessCandidate?.category, "Fitness / Strength / Stunts");
  assert.equal(styleCandidate?.category, "Fashion / Style");
  assert.equal(result.matches.length, 0);
});

test("buildQueuedBattleAutoMatches refuses to battle a creator against their own queued video", () => {
  const first = createQueuedBattleRow({
    id: "queue-a",
    creatorId: "user-a",
    creatorName: "Ari",
    category: "Comedy / Stand-Up",
  });
  const second = createQueuedBattleRow({
    id: "queue-b",
    creatorId: "user-a",
    creatorName: "Ari",
    category: "Comedy / Stand-Up",
    createdAt: "2026-04-20T10:02:00.000Z",
  });

  const result = buildQueuedBattleAutoMatches([first, second]);

  assert.equal(result.candidates.length, 2);
  assert.equal(result.matches.length, 0);
});

test("buildQueuedBattleAutoMatches prioritizes the same activity without unrelated fallback pairs", () => {
  const dance = createQueuedBattleRow({
    id: "dance-a",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Boxing Dance",
    category: "Dancing",
    activityHint: "Dancing",
    hashtags: ["boxing", "dance"],
    createdAt: "2026-04-20T10:00:00.000Z",
    video: "https://cdn.taly.test/100-copy-dance.mov",
  });
  const skateA = createQueuedBattleRow({
    id: "skate-a",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Skateboarding",
    category: "Variety Acts",
    activityHint: "",
    hashtags: ["skateboarding", "opponent", "pending"],
    createdAt: "2026-04-20T10:02:00.000Z",
    video: "https://cdn.taly.test/101-skateboarding-video-1.mp4",
  });
  const surfB = createQueuedBattleRow({
    id: "surf-b",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Surfin",
    category: "Fitness / Strength / Stunts",
    activityHint: "",
    hashtags: ["surfin", "opponent", "pending"],
    createdAt: "2026-04-20T10:04:00.000Z",
    video: "https://cdn.taly.test/102-video.mp4",
  });
  const skateB = createQueuedBattleRow({
    id: "skate-b",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Boarding",
    category: "Variety Acts",
    activityHint: "",
    hashtags: ["boarding", "opponent", "pending"],
    createdAt: "2026-04-20T10:06:00.000Z",
    video: "https://cdn.taly.test/103-skateboarding-video-2.mp4",
  });

  const result = buildQueuedBattleAutoMatches([dance, skateA, surfB, skateB]);
  const firstMatchIds = new Set([result.matches[0].left.rowId, result.matches[0].right.rowId]);

  assert.equal(result.matches.length, 1);
  assert.deepEqual(firstMatchIds, new Set(["skate-a", "skate-b"]));
  assert.equal(result.matches[0].activityMatch, true);
});

test("buildQueuedBattleAutoMatches keeps gymnastics flips out of generic fitness matches", () => {
  const flip = createQueuedBattleRow({
    id: "flip-a",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Flip",
    category: "Gymnastics",
    activityHint: "Gymnastics",
    hashtags: ["flipping", "acrobatics", "gymnastics"],
    video: "https://cdn.taly.test/401-flip.mp4",
  });
  const workout = createQueuedBattleRow({
    id: "fitness-b",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Morning workout",
    category: "Fitness / Strength / Stunts",
    activityHint: "Fitness",
    hashtags: ["fitness", "workout"],
    createdAt: "2026-04-20T10:02:00.000Z",
    video: "https://cdn.taly.test/402-workout.mp4",
  });
  const acrobatics = createQueuedBattleRow({
    id: "acro-c",
    creatorId: "user-c",
    creatorName: "Cam",
    title: "Backflip combo",
    category: "Fitness / Strength / Stunts",
    activityHint: "Acrobatic flips",
    hashtags: ["backflip", "acrobatics"],
    createdAt: "2026-04-20T10:04:00.000Z",
    video: "https://cdn.taly.test/403-backflip.mp4",
  });

  const result = buildQueuedBattleAutoMatches([flip, workout, acrobatics]);
  const firstMatchIds = new Set([result.matches[0].left.rowId, result.matches[0].right.rowId]);

  assert.equal(result.matches.length, 1);
  assert.deepEqual(firstMatchIds, new Set(["flip-a", "acro-c"]));
  assert.equal(result.matches[0].activityMatch, true);
});

test("buildQueuedBattleAutoMatches keeps shared hashtags inside category safety", () => {
  const taggedFirst = createQueuedBattleRow({
    id: "qa",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Alpha entry",
    category: "Dancing",
    activityHint: "",
    hashtags: ["lyricalduel"],
    createdAt: "2026-04-20T10:00:00.000Z",
    video: "https://cdn.taly.test/301-neutral-a.mp4",
  });
  const taggedSecond = createQueuedBattleRow({
    id: "qb",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Beta entry",
    category: "Cooking",
    activityHint: "",
    hashtags: ["lyricalduel"],
    createdAt: "2026-04-20T10:02:00.000Z",
    video: "https://cdn.taly.test/302-neutral-b.mp4",
  });
  const untaggedThird = createQueuedBattleRow({
    id: "qc",
    creatorId: "user-c",
    creatorName: "Cam",
    title: "Gamma entry",
    category: "Comedy / Stand-Up",
    activityHint: "",
    hashtags: ["openround"],
    createdAt: "2026-04-20T10:04:00.000Z",
    video: "https://cdn.taly.test/303-neutral-c.mp4",
  });

  const result = buildQueuedBattleAutoMatches([taggedFirst, taggedSecond, untaggedThird]);

  assert.equal(result.matches.length, 0);
});

test("buildQueuedBattleAutoMatches repairs default category from specific video activity", () => {
  const first = createQueuedBattleRow({
    id: "coffee-default-a",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Latte art pour",
    category: "Variety Acts",
    activityHint: "Coffee",
    hashtags: ["coffee", "latte"],
    video: "https://cdn.taly.test/coffee-default-a.mp4",
  });
  const second = createQueuedBattleRow({
    id: "coffee-default-b",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Espresso crema check",
    category: "Variety Acts",
    activityHint: "Coffee",
    hashtags: ["espresso", "coffee"],
    createdAt: "2026-04-20T10:02:00.000Z",
    video: "https://cdn.taly.test/coffee-default-b.mp4",
  });

  const result = buildQueuedBattleAutoMatches([first, second]);

  assert.equal(result.candidates[0].category, "Drinks");
  assert.equal(result.candidates[1].category, "Drinks");
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].left.category, "Drinks");
});

test("buildQueuedBattleAutoMatches keeps cake videos out of violin battles", () => {
  const cake = createQueuedBattleRow({
    id: "cake-a",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Buttercream cake decorating",
    category: "Variety Acts",
    activityHint: "",
    hashtags: ["cake", "frosting"],
    video: "https://cdn.taly.test/birthday-cake-decorating.mp4",
  });
  const violin = createQueuedBattleRow({
    id: "violin-b",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Violin concerto practice",
    category: "Variety Acts",
    activityHint: "",
    hashtags: ["violin", "music"],
    createdAt: "2026-04-20T10:02:00.000Z",
    video: "https://cdn.taly.test/violin-performance.mp4",
  });

  const result = buildQueuedBattleAutoMatches([cake, violin]);
  const cakeCandidate = result.candidates.find((candidate) => candidate.rowId === "cake-a");
  const violinCandidate = result.candidates.find((candidate) => candidate.rowId === "violin-b");

  assert.equal(cakeCandidate?.category, "Cooking");
  assert.equal(cakeCandidate?.activityId, "cakes");
  assert.equal(violinCandidate?.category, "Music (Instruments & Bands)");
  assert.equal(violinCandidate?.activityId, "violin");
  assert.equal(result.matches.length, 0);
});

test("buildQueuedBattleAutoMatches prefers violin with violin over nearby instruments", () => {
  const violinA = createQueuedBattleRow({
    id: "violin-a",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Violin solo",
    category: "Variety Acts",
    hashtags: ["violin", "strings"],
    video: "https://cdn.taly.test/violin-a.mp4",
  });
  const sax = createQueuedBattleRow({
    id: "sax-b",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Tenor sax solo",
    category: "Variety Acts",
    hashtags: ["sax", "jazz"],
    createdAt: "2026-04-20T10:02:00.000Z",
    video: "https://cdn.taly.test/saxophone-b.mp4",
  });
  const violinC = createQueuedBattleRow({
    id: "violin-c",
    creatorId: "user-c",
    creatorName: "Cam",
    title: "Violin etude",
    category: "Variety Acts",
    hashtags: ["violin", "practice"],
    createdAt: "2026-04-20T10:04:00.000Z",
    video: "https://cdn.taly.test/violin-c.mp4",
  });

  const result = buildQueuedBattleAutoMatches([violinA, sax, violinC]);
  const matchIds = new Set([result.matches[0].left.rowId, result.matches[0].right.rowId]);

  assert.equal(result.matches.length, 1);
  assert.deepEqual(matchIds, new Set(["violin-a", "violin-c"]));
  assert.equal(result.matches[0].activityMatch, true);
});

test("buildQueuedBattleAutoMatches keeps specific instruments waiting for matching instruments", () => {
  const sax = createQueuedBattleRow({
    id: "sax-a",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Saxophone melody",
    category: "Variety Acts",
    hashtags: ["saxophone", "jazz"],
    video: "https://cdn.taly.test/saxophone-a.mp4",
  });
  const violin = createQueuedBattleRow({
    id: "violin-b",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Violin melody",
    category: "Variety Acts",
    hashtags: ["violin", "strings"],
    createdAt: "2026-04-20T10:02:00.000Z",
    video: "https://cdn.taly.test/violin-b.mp4",
  });

  const result = buildQueuedBattleAutoMatches([sax, violin]);

  assert.equal(result.matches.length, 0);
});

test("buildQueuedBattleAutoMatches prefers new queued videos before reusing older videos", () => {
  const newCakeA = createQueuedBattleRow({
    id: "new-cake-a",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Cake decorating one",
    category: "Cooking",
    hashtags: ["cake", "frosting"],
  });
  const newCakeB = createQueuedBattleRow({
    id: "new-cake-b",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Cake decorating two",
    category: "Cooking",
    hashtags: ["cake", "icing"],
    createdAt: "2026-04-20T10:02:00.000Z",
  });
  const oldCake = createReusableBattleRow({
    id: "old-cake-c",
    creatorId: "user-c",
    creatorName: "Cam",
    title: "Older cake battle clip",
    category: "Cooking",
    hashtags: ["cake", "buttercream"],
    createdAt: "2026-04-19T10:02:00.000Z",
  });

  const result = buildQueuedBattleAutoMatches([newCakeA, newCakeB], { reusableBattleRows: [oldCake] });
  const matchIds = new Set([result.matches[0].left.rowId, result.matches[0].right.rowId]);

  assert.equal(result.reusableCandidates.length, 1);
  assert.equal(result.matches.length, 1);
  assert.deepEqual(matchIds, new Set(["new-cake-a", "new-cake-b"]));
  assert.equal(result.matches[0].reusedExistingVideo, false);
});

test("buildQueuedBattleAutoMatches reuses an older compatible video when a new video has no new opponent", () => {
  const newSax = createQueuedBattleRow({
    id: "new-sax-a",
    creatorId: "user-a",
    creatorName: "Ari",
    title: "Saxophone solo",
    category: "Music (Instruments & Bands)",
    hashtags: ["saxophone", "jazz"],
  });
  const oldSax = createReusableBattleRow({
    id: "old-sax-b",
    creatorId: "user-b",
    creatorName: "Bea",
    title: "Older saxophone solo",
    category: "Music (Instruments & Bands)",
    hashtags: ["saxophone", "solo"],
    createdAt: "2026-04-19T10:02:00.000Z",
  });

  const result = buildQueuedBattleAutoMatches([newSax], { reusableBattleRows: [oldSax] });

  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].reusedExistingVideo, true);
  assert.equal(result.matches[0].left.rowId, "new-sax-a");
  assert.equal(result.matches[0].right.rowId, "old-sax-b:A");
  assert.equal(result.matches[0].activityMatch, true);
});

test("buildQueuedBattleAutoMatches refuses copied duplicate video files", () => {
  const first = createQueuedBattleRow({
    id: "copy-a",
    creatorId: "user-a",
    creatorName: "Ari",
    category: "Dancing",
    video: "https://cdn.taly.test/1777005570171-copy-ba5b603a-35cc-4046-b598-21846d2a76b4.mov",
  });
  const second = createQueuedBattleRow({
    id: "copy-b",
    creatorId: "user-b",
    creatorName: "Bea",
    category: "Dancing",
    createdAt: "2026-04-20T10:02:00.000Z",
    video: "https://cdn.taly.test/1777008889029-copy-ba5b603a-35cc-4046-b598-21846d2a76b4.mov",
  });

  const result = buildQueuedBattleAutoMatches([first, second]);

  assert.equal(result.candidates.length, 2);
  assert.equal(result.matches.length, 0);
});

test("buildQueuedBattleAutoMatches ignores one-sided queue rows already matched into a live battle", () => {
  const alreadyMatched = createQueuedBattleRow({
    id: "matched-source",
    creatorId: "user-a",
    creatorName: "Ari",
    category: "Dancing",
  });
  alreadyMatched.status = "matched";
  alreadyMatched.battle_metadata = {
    ...alreadyMatched.battle_metadata,
    status: "matched",
    matchingState: "matched",
    queuedForMatch: false,
    matchedAt: "2026-04-20T10:05:00.000Z",
    matchedBattleId: "live-battle-1",
  };
  const stillWaiting = createQueuedBattleRow({
    id: "queue-b",
    creatorId: "user-b",
    creatorName: "Bea",
    category: "Dancing",
    createdAt: "2026-04-20T10:07:00.000Z",
  });

  const result = buildQueuedBattleAutoMatches([alreadyMatched, stillWaiting]);

  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].rowId, "queue-b");
  assert.equal(result.matches.length, 0);
});
