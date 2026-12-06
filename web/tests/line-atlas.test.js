import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../public/games/line-atlas/catalog.js";
import "../public/games/line-atlas/map-data.js";
import "../public/games/line-atlas/geometry.js";
import "../public/games/line-atlas/ranks.js";
const { width, height, score, target } = globalThis.atlasGeometry;

test("every percentage receives a rank and only 100 unlocks the top medal", () => {
  const ranks = globalThis.atlasRanks;
  for (let value = 0; value <= 100; value++) {
    const rank = globalThis.atlasRankFor(value);
    assert.ok(rank.comment && rank.clip && rank.name.endsWith("級"));
    assert.equal(rank, ranks.filter((r) => r.min <= value).at(-1));
  }
  assert.notEqual(globalThis.atlasRankFor(99), ranks.at(-1));
  assert.equal(globalThis.atlasRankFor(100), ranks.at(-1));
});

test("the sound switch and every rank have distinct bundled PCM clips", () => {
  const clips = ["switch", ...globalThis.atlasRanks.map((rank) => rank.clip)];
  assert.equal(new Set(clips).size, clips.length);
  for (const clip of clips) {
    const file = new URL(
      "../public/games/line-atlas/audio/" + clip + ".wav",
      import.meta.url,
    );
    const bytes = readFileSync(file);
    assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
    assert.equal(bytes.toString("ascii", 8, 12), "WAVE");
    assert.equal(bytes.readUInt16LE(20), 1); // PCM
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
    assert.ok(bytes.subarray(44).some((value) => value !== 0));
  }
});

test("every catalog entry has a unique id, an attributable answer and a drawable regional extent", () => {
  const ids = new Set();
  for (const q of globalThis.atlasQuestions) {
    assert.ok(!ids.has(q.id), q.id);
    ids.add(q.id);
    for (const field of [
      "name",
      "region",
      "category",
      "task",
      "note",
      "source",
    ])
      assert.ok(q[field], q.id + " " + field);
    assert.equal(new URL(q.url).protocol, "https:");
    assert.ok(["exact", "guide"].includes(q.kind));
    const route = target(q, q.frame);
    assert.ok(route.length >= 2, q.id);
    for (const [x, y] of route)
      assert.ok(
        x >= -0.01 && x <= width + 0.01 && y >= -0.01 && y <= height + 0.01,
        q.id + " " + [x, y],
      );
    assert.equal(score(route, route, q.kind), 100, q.id);
    assert.equal(score(route.slice().reverse(), route, q.kind), 100, q.id);
  }
  for (const id of [
    "equator",
    "goyder",
    "hundredth-meridian",
    "date-line",
    "plains-500mm",
    "china-400mm",
  ])
    assert.ok(ids.has(id), id);
});

test("accuracy considers the whole stroke, handles variable input rates and scores reverse strokes equally", () => {
  const ref = [
    [0, 270],
    [900, 270],
  ];
  const aligned = [
    [0, 270],
    [1, 270],
    [3, 270],
    [4, 270],
    [800, 270],
    [900, 270],
  ];
  assert.equal(score(aligned, ref, "exact"), 100);
  const off = aligned.map(([x, y]) => [x, y + 30]);
  assert.ok(
    score(off, ref, "exact") < 100 &&
      score(off, ref, "exact") >
        score(
          [
            [0, 370],
            [900, 370],
          ],
          ref,
          "exact",
        ),
  );
  assert.equal(score(off, ref, "exact"), score(off.toReversed(), ref, "exact"));
  assert.equal(
    score(
      [
        [10, 10],
        [10, 10],
      ],
      ref,
      "exact",
    ),
    0,
  );
  assert.ok(
    score(
      [
        [440, 270],
        [460, 270],
      ],
      ref,
      "exact",
    ) < 20,
  );
  assert.ok(
    score(
      [
        [0, 270],
        [900, 270],
        [0, 270],
        [900, 270],
      ],
      ref,
      "exact",
    ) < 65,
  );
  assert.equal(
    score(
      [
        [0, 280],
        [900, 280],
      ],
      ref,
      "guide",
    ),
    100,
  );
  assert.ok(
    score(
      [
        [0, 280],
        [900, 280],
      ],
      ref,
      "exact",
    ) < 100,
  );
});

test("the sourced date-line segment is continuous across the antimeridian and rainfall lines differ from meridians", () => {
  const q = (id) => globalThis.atlasQuestions.find((item) => item.id === id);
  const date = q("date-line"),
    path = target(date, date.frame);
  for (let i = 1; i < path.length; i++)
    assert.ok(Math.abs(path[i][0] - path[i - 1][0]) < width * 0.45);
  const data = globalThis.atlasMapData.paths;
  assert.ok(data["goyder"].length > 20);
  assert.ok(
    new Set(data["plains-500mm"].map(([lon]) => Math.round(lon))).size >= 3,
  );
});
