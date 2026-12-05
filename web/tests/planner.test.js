import assert from "node:assert/strict";
import test from "node:test";
import {
  availableMinutes,
  busyRanges,
  clockRanges,
  dateCandidate,
  freeStudyWindows,
  openWindows,
  paintRange,
  paperSummary,
  proposePlan,
  selectablePlanItems,
  shiftDay,
  studySlots,
  weekStart,
  weekPlan,
} from "../src/planner.js";

const row = (kind, record_key, payload, revision = 1) => ({
  kind,
  record_key,
  payload,
  revision,
});
const day = "2026-12-04";

test("JST weeks, tentative deadlines and overlapping busy intervals", () => {
  assert.equal(weekStart(day), "2026-11-29");
  assert.equal(dateCandidate("数学 p.42–45、金曜まで", day), day);
  assert.equal(dateCandidate("数学 p.42–45", day), "");
  const event = (start, end) => ({
    start: `${day}T${start}:00+09:00`,
    end: `${day}T${end}:00+09:00`,
  });
  const busy = [event("17:15", "17:45"), event("17:30", "18:00")];
  assert.equal(availableMinutes("17:00", "18:20", busy, null, day), 35);
  assert.equal(availableMinutes("17:00", "18:20", busy, 20, day), 20);
  const open = freeStudyWindows("17:00", "18:20", busy, day);
  assert.deepEqual(
    studySlots([{ minutes: 12 }, { minutes: 20 }, { minutes: 1 }], open),
    [
      [
        Date.parse(`${day}T17:00:00+09:00`),
        Date.parse(`${day}T17:12:00+09:00`),
      ],
      [
        Date.parse(`${day}T18:00:00+09:00`),
        Date.parse(`${day}T18:20:00+09:00`),
      ],
      null,
    ],
  );
});

test("calendar painting supports multiple windows and preserves old Monday plans", () => {
  const times = (start, end) => ({ start, end });
  const availability = paintRange([times(480, 600)], 510, 540, true);
  assert.deepEqual(availability, [times(480, 510), times(540, 600)]);
  assert.deepEqual(paintRange(availability, 510, 540, false), [
    times(480, 600),
  ]);
  const busy = busyRanges(
    [times(`${day}T09:30:00+09:00`, `${day}T11:00:00+09:00`)],
    day,
  );
  assert.equal(
    openWindows(clockRanges({ intervals: availability }), busy, day).reduce(
      (sum, [start, end]) => sum + (end - start) / 60000,
      0,
    ),
    60,
  );
  assert.deepEqual(
    clockRanges({ intervals: [], from: "17:00", to: "21:00" }),
    [],
  );
  const legacy = row("plan", "week:2026-11-30", {
    period: "week",
    start: "2026-11-30",
    end: "2026-12-06",
    items: [
      { id: "legacy", day },
      { id: "sunday", day: "2026-12-06" },
    ],
  });
  assert.equal(weekPlan([legacy], "2026-11-29").payload.items[0].id, "legacy");
  assert.equal(weekPlan([legacy], "2026-12-06").payload.items[0].id, "sunday");
  const current = row("plan", "week:2026-11-29", {
    period: "week",
    start: "2026-11-29",
    items: [],
  });
  assert.equal(weekPlan([legacy, current], "2026-11-29"), current);
});

test("confirmed automatic plans remain selectable and time-box alternatives can replace suggestions", () => {
  const context = {
    start: day,
    today: day,
    period: "day",
    budgets: { [day]: 30 },
    days: [day],
  };
  const planned = row("plan", `day:${day}`, {
    start: day,
    period: "day",
    items: [
      {
        id: "import:study:a",
        title: "自動追加",
        day,
        minutes: 20,
        range: "p.1",
        reason: "範囲",
      },
    ],
  });
  const reviews = row("task", "prep", {
    title: "暗記",
    preparation: "memorize",
    goal: "short",
    minutes: 20,
  });
  const long = row("goal", "long", { title: "長期", due: shiftDay(day, 40) });
  const mid = row("goal", "mid", {
    parent: "long",
    title: "中期",
    due: shiftDay(day, 20),
  });
  const short = row("goal", "short", {
    level: "short",
    parent: "mid",
    title: "短期",
    due: shiftDay(day, 2),
    minutes: 20,
  });
  const missing = row("task", "unknown", { title: "時間未入力" });
  const data = {
    questions: [],
    attempts: [],
    study_records: [planned, reviews, long, mid, short, missing],
  };
  const proposal = proposePlan(data, context);
  const candidates = selectablePlanItems(proposal, context);
  assert.deepEqual(
    candidates.map(({ id, preselected }) => [id, preselected]),
    [
      ["import:study:a", true],
      ["task:prep", false],
      ["goal:short", false],
    ],
  );
  assert.equal(candidates[1].target, "short");
  assert.equal(candidates[2].parent, "mid");
  assert.ok(candidates.every((item) => item.day === day));
});

test("mid-term pages are distributed with goal revisions, task deadlines and preserved work", () => {
  const records = [
    row("goal", "long", { title: "長期", due: "2027-02-28", priority: 3 }, 2),
    row("goal", "mid", {
      title: "中期",
      parent: "long",
      due: "2026-12-20",
      range: "p.42–45",
      remaining: 4,
      minutes: 30,
    }),
    row("task", "homework", { title: "提出", due: day, minutes: 25 }),
    row("task", "unknown", { title: "見積もりなし" }),
  ];
  const data = { questions: [], attempts: [], study_records: records };
  const thursday = "2026-12-03";
  const week = proposePlan(data, {
    start: weekStart(day),
    today: thursday,
    period: "week",
    budgets: { [thursday]: 25, [day]: 15, "2026-12-05": 15 },
  });
  assert.deepEqual(
    week.items.map((i) => [i.day, i.minutes]),
    [
      [thursday, 25],
      [day, 15],
      ["2026-12-05", 15],
    ],
  );
  assert.ok(week.waiting.some((i) => i.issue === "見積もり待ち"));
  const fitting = proposePlan(data, {
    start: weekStart(day),
    today: thursday,
    period: "week",
    budgets: { [thursday]: 15, [day]: 15, "2026-12-05": 15 },
  });
  const pages = fitting.items.filter((i) => i.goal === "mid");
  assert.deepEqual(
    pages.map((i) => i.range),
    ["p.42–43", "p.44–45"],
  );
  assert.equal(pages[0].parentRevision, 2);
  records.push(row("plan", `week:${weekStart(day)}`, fitting));
  const tomorrow = proposePlan(data, {
    start: "2026-12-05",
    today: day,
    period: "day",
    budgets: { "2026-12-05": 15 },
  });
  assert.equal(tomorrow.items[0].weekRevision, 1);
});

test("paper practice never double-counts a major problem and its subparts", () => {
  const values = (overrides) => ({
    material: "問題集",
    page: 42,
    number: "1",
    ...overrides,
  });
  const rows = [
    row(
      "paper",
      "a",
      values({ sub: "a", subCount: 2, result: "correct", score: 3, max: 3 }),
    ),
    row("paper", "b", values({ sub: "b", subCount: 2, result: "unanswered" })),
  ];
  assert.equal(paperSummary(rows)[0].count, 0);
  rows.push(
    row(
      "paper",
      "b",
      values({ sub: "b", subCount: 2, result: "incorrect", score: 0, max: 3 }),
      2,
    ),
  );
  assert.deepEqual(
    paperSummary(rows).map((x) => [x.count, x.score, x.max]),
    [[1, 3, 6]],
  );
  rows.push(
    row("paper", "major", values({ result: "partial", score: 4, max: 8 })),
  );
  assert.deepEqual(
    paperSummary(rows).map((x) => [x.count, x.score, x.max]),
    [[1, 4, 8]],
  );
});
