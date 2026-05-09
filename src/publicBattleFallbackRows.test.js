import assert from "node:assert/strict";
import test from "node:test";

import { PUBLIC_BATTLE_FALLBACK_ROWS } from "./publicBattleFallbackRows.js";

test("production public battle fallback rows are disabled", () => {
  assert.deepEqual(PUBLIC_BATTLE_FALLBACK_ROWS, []);
});
