import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { libraryItem, publicLibrary } from "../src/library.js";

const read = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const catalog = read("../src/worksheet-catalog.json");
const layouts = read("../src/worksheet-layouts.json");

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
