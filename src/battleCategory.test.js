import assert from "node:assert/strict";
import test from "node:test";

import { getLeaderboardCategoryFromBattle } from "./battleCategory.js";

test("classifies fitness hashtags as Fitness / Strength / Stunts, not Fashion / Style", () => {
  assert.equal(
    getLeaderboardCategoryFromBattle({
      title: "@amberb vs @fitnessalpha",
      hashtags: ["fitness", "skating", "skateboarding", "boarding"],
    }),
    "Fitness / Strength / Stunts",
  );
});

test("classifies coffee uploads as Drinks", () => {
  assert.equal(
    getLeaderboardCategoryFromBattle({
      title: "Coffee",
      hashtags: ["coffee", "coffeemaking", "creamer", "latte"],
    }),
    "Drinks",
  );
});

test("keeps actual fit-check content in Fashion / Style", () => {
  assert.equal(
    getLeaderboardCategoryFromBattle({
      title: "Spring style",
      hashtags: ["fitcheck", "outfit"],
    }),
    "Fashion / Style",
  );
});

test("uses stored matched category for loaded upload battles", () => {
  assert.equal(
    getLeaderboardCategoryFromBattle({
      title: "@amberb vs @fitnessalpha",
      matchedCategory: "Fitness",
      hashtags: ["talybattle"],
    }),
    "Fitness / Strength / Stunts",
  );
});

test("uses video scan category when the stored category is only the default", () => {
  assert.equal(
    getLeaderboardCategoryFromBattle({
      title: "Creator battle",
      matchedCategory: "Performance",
      videoScan: {
        categoryHint: "Cooking",
      },
      hashtags: ["talybattle"],
    }),
    "Cooking",
  );
});

test("reads Supabase metadata category on raw battle rows", () => {
  assert.equal(
    getLeaderboardCategoryFromBattle({
      title: "Queued upload",
      battle_metadata: {
        matchedCategory: "Dance",
      },
    }),
    "Dancing",
  );
});

test("normalizes specific activity labels to top-level battle categories", () => {
  assert.equal(
    getLeaderboardCategoryFromBattle({
      title: "Aerial hoop final",
      matchedCategory: "Gymnastics",
    }),
    "Acrobats / Circus / Aerial",
  );
});
