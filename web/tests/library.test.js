import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  chooseExamScope,
  libraryItem,
  matchesLibrary,
  publicLibrary,
  upcomingScopes,
} from "../src/library.js";

const read = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const catalog = read("../src/worksheet-catalog.json");
const layouts = {
  ...read("../src/worksheet-layouts.json"),
  "GEO-AGRI-MEMORY-20261205": read("../src/agri-recall-layout.json"),
  "GEO-WINNING-COMPASS-MEMORY-20261206": read(
    "../src/winning-recall-layout.json",
  ),
};

test("published geography source labels resolve to one material and eight units", () => {
  const id = "GEO-AGRI-MEMORY-20261205";
  const { questions } = read(
    "../public/study/worksheets/geo-agri-memory-20261205-1.json",
  );
  const published = publicLibrary(catalog, layouts, "memory").filter(
    (item) => item.materials === id,
  );
  const sourceEntries = questions.flatMap((q) => [
    libraryItem(q),
    libraryItem(q, `source:${q.source_id}`),
  ]);
  assert.deepEqual(
    [...new Set(sourceEntries.map((item) => item.materials))],
    [id],
  );
  assert.equal(published.length, 8);
  assert.deepEqual(
    new Set(sourceEntries.map((item) => item.fields)),
    new Set(published.map((item) => item.fields)),
  );

  const unrelated = {
    ...questions[0],
    source_id: "independent-study-guide",
    source_label: questions[0].unit,
  };
  assert.equal(libraryItem(unrelated).materials, unrelated.source_id);
});

test("Winning pages share the catalog material and recommendations only include upcoming selected units", () => {
  const id = "GEO-WINNING-COMPASS-MEMORY-20261206";
  const { questions } = read(
    "../public/study/worksheets/geo-winning-compass-memory-20261206-3.json",
  );
  const entries = [
    ...publicLibrary(catalog, layouts, "memory"),
    ...questions.map((q) => libraryItem(q)),
  ];
  assert.deepEqual(
    [...new Set(questions.map((q) => libraryItem(q).materials))],
    [id],
  );
  const payload = {
    examDate: "2026-12-07",
    examMaterial: id,
    examUnits: ["主要な穀物と家畜", "商業的な農業"],
    pages: "p.40–51",
  };
  const records = ["current", "past"].map((record_key, i) => ({
    kind: "goal",
    record_key,
    revision: 1,
    payload: { ...payload, examDate: i ? "2026-12-05" : payload.examDate },
  }));
  const scopes = upcomingScopes(records, entries, "2026-12-06");
  assert.deepEqual(
    scopes.map((scope) => scope.key),
    ["current"],
  );
  const selection = chooseExamScope(entries, scopes[0]);
  const filtered = entries.filter((item) => matchesLibrary(item, selection));
  assert.deepEqual(
    new Set(filtered.map((item) => item.materials)),
    new Set([id]),
  );
  assert.deepEqual(
    new Set(filtered.map((item) => item.fieldLabel)),
    new Set(payload.examUnits),
  );
});
