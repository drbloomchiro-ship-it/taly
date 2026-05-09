import assert from "node:assert/strict";
import test from "node:test";

import { buildFinalizedCoinWallet } from "./finalize-coins.js";

test("successful coin finalization credits persisted wallet exactly once", () => {
  const wallet = {
    balance: 200,
    purchased: 500,
    spent: 300,
    giftsSent: 1,
    giftingStreak: 1,
    lastGiftDay: "2026-04-21",
    lastPack: "500 TALY Coins",
    lastGift: "Rose",
  };

  const credited = buildFinalizedCoinWallet({
    currentWallet: wallet,
    creditedCoins: 1000,
    shouldCreditWallet: true,
    packTitle: "1,000 TALY Coins",
  });

  assert.equal(credited.balance, 1200);
  assert.equal(credited.purchased, 1500);
  assert.equal(credited.spent, 300);
  assert.equal(credited.lastPack, "1,000 TALY Coins");
});

test("retry or refresh after an existing payment row does not double-credit coins", () => {
  const wallet = {
    balance: 1200,
    purchased: 1500,
    spent: 300,
    giftsSent: 1,
    giftingStreak: 1,
    lastGiftDay: "2026-04-21",
    lastPack: "1,000 TALY Coins",
    lastGift: "Rose",
  };

  const retried = buildFinalizedCoinWallet({
    currentWallet: wallet,
    creditedCoins: 1000,
    shouldCreditWallet: false,
    packTitle: "1,000 TALY Coins",
  });

  assert.deepEqual(retried, wallet);
});
