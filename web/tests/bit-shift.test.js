import test from "node:test";
import assert from "node:assert/strict";
import "../public/games/bit-shift/round.js";
const { summarize, coaching, ranks, streakBonus, roundMs } =
  globalThis.BitRound;
test("time attack rewards solved problems, accuracy and third-hit extensions", () => {
  const hit = { hit: true, skill: "mask" },
    miss = { hit: false, skill: "mask" };
  assert.deepEqual(roundMs, { easy: 60000, normal: 90000, hard: 120000 });
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map(streakBonus),
    [0, 0, 0, 3000, 0, 0, 3000],
  );
  assert.equal(summarize([]).rank, null);
  assert.equal(summarize([]).accuracy, 0);
  assert.equal(summarize([miss]).rank, ranks[0]);
  assert.equal(summarize([hit, miss]).score, 88);
  assert.equal(summarize(Array(11).fill(hit)).score, 1100);
  assert.equal(summarize(Array(10).fill(hit)).rank, ranks.at(-1));
  assert.match(
    coaching([hit, miss], [{ id: "mask", title: "マスク" }]),
    /マスク.*2問中1問/,
  );
  assert.match(coaching([], []), /未回答/);
});
