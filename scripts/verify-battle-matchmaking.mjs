import assert from "node:assert/strict";
import { buildQueuedBattleAutoMatches } from "../api/_lib/economy.js";

const baseDate = Date.parse("2026-04-24T12:00:00.000Z");

function makeQueuedBattle(id, { title, category, activity = "", hashtags = [], audio = "" }, index = 0) {
  return {
    id,
    title,
    status: "queued",
    creator_id: `user-${id}`,
    creator_a_id: `user-${id}`,
    creator_b_id: null,
    created_at: new Date(baseDate + index * 60_000).toISOString(),
    clip_length_seconds: 18,
    battle_metadata: {
      localBattleId: `local-${id}`,
      source: "creator_upload",
      status: "queued",
      visibility: "public",
      matchingState: "queued",
      queuedForMatch: true,
      matchedCategory: category,
      ownerHandle: `creator_${id}`,
      ownerDisplayName: `Creator ${id}`,
      hashtags,
      videoScan: {
        categoryHint: category,
        activityHint: activity,
        styleLane: activity || category,
        transcriptExcerpt: audio,
        labels: hashtags,
        signals: hashtags,
      },
      contenderA: {
        creator: `Creator ${id}`,
        creatorHandle: `creator_${id}`,
        creatorUserId: `user-${id}`,
        clipTitle: title,
        video: `https://cdn.example.test/${id}.mp4`,
        contentScan: {
          categoryHint: category,
          activityHint: activity,
          styleLane: activity || category,
          transcriptExcerpt: audio,
          labels: hashtags,
          signals: hashtags,
        },
      },
      contenderB: {},
    },
  };
}

function matchKeys(rows) {
  return buildQueuedBattleAutoMatches(rows, { limit: 10 }).matches
    .map((match) => [match.left.rowId, match.right.rowId].sort().join("+"))
    .sort();
}

function assertMatches(label, rows, expected) {
  assert.deepEqual(matchKeys(rows), expected.sort(), label);
}

assertMatches(
  "pairs exact sports lanes and does not cross surfing with skateboarding",
  [
    makeQueuedBattle("surf-a", { title: "North shore surfing", category: "Fitness / Strength / Stunts", activity: "Surfing", hashtags: ["surfing"] }, 0),
    makeQueuedBattle("skate-a", { title: "Kickflip line", category: "Fitness / Strength / Stunts", activity: "Skateboarding", hashtags: ["skateboarding"] }, 1),
    makeQueuedBattle("surf-b", { title: "Wave barrel run", category: "Fitness / Strength / Stunts", activity: "Surfing", hashtags: ["surfing"] }, 2),
    makeQueuedBattle("skate-b", { title: "Ollie stairs", category: "Fitness / Strength / Stunts", activity: "Skateboarding", hashtags: ["skateboarding"] }, 3),
  ],
  ["skate-a+skate-b", "surf-a+surf-b"],
);

assertMatches(
  "keeps yoga away from singing and unmatched when no yoga opponent exists",
  [
    makeQueuedBattle("yoga-a", { title: "Morning yoga flow", category: "Fitness / Strength / Stunts", activity: "Yoga", hashtags: ["yoga"] }, 0),
    makeQueuedBattle("sing-a", { title: "Vocal cover", category: "Singing / Vocals", activity: "Singing", hashtags: ["singing"] }, 1),
  ],
  [],
);

assertMatches(
  "keeps comedy and dancing separate",
  [
    makeQueuedBattle("joke-a", { title: "Best jokes set", category: "Comedy / Stand-Up", activity: "Jokes", hashtags: ["jokes"] }, 0),
    makeQueuedBattle("dance-a", { title: "Freestyle dance", category: "Dancing", activity: "Dancing", hashtags: ["dance"] }, 1),
  ],
  [],
);

assertMatches(
  "uses hashtags to refine within a compatible category",
  [
    makeQueuedBattle("cake-a", { title: "Birthday dessert", category: "Cooking", hashtags: ["cake", "frosting"] }, 0),
    makeQueuedBattle("cake-b", { title: "Layer dessert", category: "Cooking", hashtags: ["cake", "buttercream"] }, 1),
    makeQueuedBattle("pasta-a", { title: "Dinner plate", category: "Cooking", hashtags: ["pasta"] }, 2),
  ],
  ["cake-a+cake-b"],
);

assertMatches(
  "keeps specific instruments in their own lane",
  [
    makeQueuedBattle("guitar-a", { title: "Guitar", category: "Music (Instruments & Bands)", hashtags: ["guitar"] }, 0),
    makeQueuedBattle("violin-a", { title: "Violin", category: "Music (Instruments & Bands)", hashtags: ["violin"] }, 1),
  ],
  [],
);

assertMatches(
  "pairs guitar with guitar and violin with violin before using broad instrument family",
  [
    makeQueuedBattle("guitar-a", { title: "Guitar", category: "Music (Instruments & Bands)", hashtags: ["guitar"] }, 0),
    makeQueuedBattle("violin-a", { title: "Violin", category: "Music (Instruments & Bands)", hashtags: ["violin"] }, 1),
    makeQueuedBattle("cake-a", { title: "Cake", category: "Food", hashtags: ["cake"] }, 2),
    makeQueuedBattle("guitar-b", { title: "Acoustic guitar", category: "Performance", hashtags: ["music"] }, 3),
    makeQueuedBattle("violin-b", { title: "Violin solo", category: "Performance", hashtags: ["music"] }, 4),
    makeQueuedBattle("cake-b", { title: "Cake decorating", category: "Performance", hashtags: ["dessert"] }, 5),
  ],
  ["cake-a+cake-b", "guitar-a+guitar-b", "violin-a+violin-b"],
);

assertMatches(
  "shared hashtags do not override category safety",
  [
    makeQueuedBattle("comedy-a", { title: "Quick comedy", category: "Comedy / Stand-Up", activity: "Comedy", hashtags: ["viral"] }, 0),
    makeQueuedBattle("dance-b", { title: "Quick dance", category: "Dancing", activity: "Dancing", hashtags: ["viral"] }, 1),
  ],
  [],
);

assertMatches(
  "audio signals refine matches inside the same category",
  [
    makeQueuedBattle("dance-pop-a", { title: "Dance challenge one", category: "Dancing", activity: "Dancing", hashtags: ["dance", "summerbeat"], audio: "summer beat dance pop chorus" }, 0),
    makeQueuedBattle("dance-rock-a", { title: "Dance challenge two", category: "Dancing", activity: "Dancing", hashtags: ["dance", "rock"], audio: "rock guitar riff drums" }, 1),
    makeQueuedBattle("dance-pop-b", { title: "Dance challenge three", category: "Dancing", activity: "Dancing", hashtags: ["dance", "summerbeat"], audio: "summer beat pop hook chorus" }, 2),
  ],
  ["dance-pop-a+dance-pop-b"],
);

assertMatches(
  "same audio does not override category safety",
  [
    makeQueuedBattle("sing-audio-a", { title: "Vocal cover", category: "Singing / Vocals", activity: "Singing", hashtags: ["summerbeat"], audio: "summer beat pop hook chorus" }, 0),
    makeQueuedBattle("dance-audio-a", { title: "Dance combo", category: "Dancing", activity: "Dancing", hashtags: ["summerbeat"], audio: "summer beat pop hook chorus" }, 1),
  ],
  [],
);

assertMatches(
  "specific dance styles wait instead of crossing styles",
  [
    makeQueuedBattle("salsa-a", { title: "Salsa footwork", category: "Dancing", activity: "Salsa Dancing", hashtags: ["salsa"] }, 0),
    makeQueuedBattle("hiphop-a", { title: "Hip hop combo", category: "Dancing", activity: "Hip-Hop Dancing", hashtags: ["hiphop"] }, 1),
  ],
  [],
);

assertMatches(
  "aerial only pairs with aerial",
  [
    makeQueuedBattle("aerial-a", { title: "Aerial silks drop", category: "Acrobats / Circus / Aerial", activity: "Aerial", hashtags: ["aerial"] }, 0),
    makeQueuedBattle("aerial-b", { title: "Lyra spin", category: "Acrobats / Circus / Aerial", activity: "Aerial", hashtags: ["aerial"] }, 1),
    makeQueuedBattle("yoga-b", { title: "Vinyasa pose", category: "Fitness / Strength / Stunts", activity: "Yoga", hashtags: ["yoga"] }, 2),
  ],
  ["aerial-a+aerial-b"],
);

assertMatches(
  "keeps singing away from aerial even when both are performance clips",
  [
    makeQueuedBattle("singing-a", { title: "Singing", category: "Performance", activity: "Singing", hashtags: ["performance"] }, 0),
    makeQueuedBattle("aerial-a", { title: "Aerial Yoga Flip", category: "Performance", activity: "Aerial", hashtags: ["performance"] }, 1),
  ],
  [],
);

console.log("Battle matchmaking verification passed.");
