import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/store.js";
import { samples } from "../src/sample.js";

function useTestStorage() {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { locks: { request: async (_, task) => task() } },
  });
}

test("durable outbox survives failure, retries idempotently and is isolated by account", async () => {
  useTestStorage();
  let fail = true;
  const committed = new Map();
  const connection = {
    supabaseUrl: "https://test.supabase.co",
    from: () => ({
      upsert: async (row, opts) => {
        assert.equal(opts.ignoreDuplicates, true);
        committed.set(row.id, row); // Simulate a commit with a lost response.
        return { error: fail ? new Error("offline") : null };
      },
    }),
  };
  const store = new Store({ id: "owner-one" }, connection);
  const row = { id: "same-event", score: 5 };
  await assert.rejects(store.record("attempts", row), /未同期/);
  assert.equal(store.pending.length, 1);
  assert.equal(store.data.attempts.length, 1);
  assert.equal(new Store({ id: "owner-two" }, connection).pending.length, 0);
  fail = false;
  const reopened = new Store({ id: "owner-one" }, connection);
  await reopened.flush();
  assert.equal(reopened.pending.length, 0);
  assert.equal(committed.size, 1);
  assert.equal(committed.get("same-event").user_id, "owner-one");
});

test("practice saves locally per answer and uploads the batch only at sync", async () => {
  useTestStorage();
  const requests = [];
  const connection = {
    supabaseUrl: "https://test.supabase.co",
    from: (table) => ({
      upsert: async (data) => {
        assert.equal(table, "attempts");
        requests.push([data].flat().map(({ id }) => id));
        return { error: null };
      },
    }),
  };
  const store = new Store({ id: "owner-one" }, connection);
  const answers = Array.from({ length: 8 }, (_, i) => ({ id: `answer-${i}` }));
  for (const row of answers)
    await store.record("attempts", row, { defer: true });
  assert.equal(store.data.attempts.length, 8);
  assert.deepEqual(requests, []);
  const reopened = new Store({ id: "owner-one" }, connection);
  assert.equal(reopened.pending.length, 8);
  await reopened.flush();
  assert.deepEqual(requests, [answers.map(({ id }) => id)]);
  assert.deepEqual(reopened.pending, []);
});

function testCloud(read) {
  return {
    supabaseUrl: "https://test.supabase.co",
    from(table) {
      return {
        select() {
          return this;
        },
        eq(column, value) {
          assert.equal(column, "user_id");
          assert.equal(value, "owner-one");
          return this;
        },
        order() {
          return this;
        },
        range(from, to) {
          return read(table, from, to);
        },
      };
    },
  };
}

test("cloud startup and sync read four tables, while full export also loads deferred records", async () => {
  useTestStorage();
  const reads = [];
  const events = Array.from({ length: 1001 }, (_, index) => ({
    id: `event-${index}`,
  }));
  const connection = testCloud(async (table, from, to) => {
    reads.push([table, from]);
    const rows =
      {
        recall_events: events,
        activities: [{ id: "activity" }],
        daily_sets: [{ day: "2026-12-06" }],
      }[table] ?? [];
    return { data: rows.slice(from, to + 1) };
  });
  const store = new Store({ id: "owner-one" }, connection);
  store.write("queue", [{ table: "recall_events", row: { id: "pending" } }]);
  const startup = [
    ["questions", 0],
    ["attempts", 0],
    ["test_results", 0],
    ["study_records", 0],
  ];
  await store.loadInitial();
  assert.deepEqual(reads.splice(0), startup);
  await store.refresh();
  assert.deepEqual(reads.splice(0), startup);
  await Promise.all([
    store.ensure(["recall_events"]),
    store.ensure(["recall_events"]),
  ]);
  assert.deepEqual(reads.splice(0), [
    ["recall_events", 0],
    ["recall_events", 1000],
  ]);
  const exported = await store.export();
  assert.deepEqual(reads, [
    ["activities", 0],
    ["daily_sets", 0],
  ]);
  assert.equal(exported.recall_events.length, 1002);
  assert.equal(exported.recall_events.at(-1).id, "pending");
  assert.equal(exported.activities[0].id, "activity");
  assert.equal(exported.daily_sets[0].day, "2026-12-06");
  assert.equal(exported.pending_count, 1);
});

test("an unsuccessful deferred read can be retried, and importing questions refreshes only questions", async () => {
  useTestStorage();
  const reads = [];
  let failed = false;
  let questions = [];
  const connection = testCloud(async (table) => {
    reads.push(table);
    if (table === "activities" && !failed) {
      failed = true;
      return { error: new Error("offline") };
    }
    return { data: table === "questions" ? questions : [] };
  });
  connection.rpc = async (name, { p_questions }) => {
    assert.equal(name, "import_questions");
    questions = p_questions;
    return { data: questions.length };
  };
  const store = new Store({ id: "owner-one" }, connection);
  await assert.rejects(store.ensure(["activities"]), /取得できません/);
  await store.ensure(["activities"]);
  assert.equal(
    await store.importQuestions([samples[0], { ...samples[0], version: 2 }]),
    2,
  );
  assert.deepEqual(reads, ["activities", "activities", "questions"]);
  assert.deepEqual(
    store.data.questions.map(({ version }) => version),
    [1, 2],
  );
});

test("storage failure cannot be reported as saved in demo mode", async () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error("full");
    },
  };
  const store = new Store();
  await assert.rejects(store.record("attempts", { id: "lost" }), /full/);
  assert.equal(store.data.attempts.length, 0);
});

test("a concurrent read preserves writes acknowledged while its response is in flight", async () => {
  useTestStorage();
  const reply = Promise.withResolvers();
  const connection = testCloud(() => reply.promise);
  const from = connection.from;
  connection.from = (table) => ({
    ...from(table),
    upsert: async () => ({ error: null }),
  });
  const store = new Store({ id: "owner-one" }, connection);
  const reading = store.ensure(["activities"]);
  await store.record("activities", { id: "new-activity" });
  assert.equal(store.pending.length, 0);
  reply.resolve({ data: [] });
  await reading;
  assert.equal(store.data.activities[0].id, "new-activity");
});
