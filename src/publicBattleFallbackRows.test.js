import assert from "node:assert/strict";
import test from "node:test";

import { PUBLIC_BATTLE_FALLBACK_ROWS } from "./publicBattleFallbackRows.js";

test("production public battle fallback rows are launch-ready", () => {
  assert.ok(PUBLIC_BATTLE_FALLBACK_ROWS.length >= 2);

  for (const row of PUBLIC_BATTLE_FALLBACK_ROWS) {
    assert.equal(row.visibility, "public");
    assert.match(row.status, /^(live|active|matched|ended)$/);
    assert.ok(row.battle_metadata?.contenderA?.video, row.id);
    assert.ok(row.battle_metadata?.contenderB?.video, row.id);
    assert.doesNotMatch(JSON.stringify(row).toLowerCase(), /public[_-]launch[_-]fallback/);
  }
});
