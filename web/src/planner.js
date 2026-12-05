import { activeAttempts, dueFor, jstDay, keyOf } from "./core.js";

export function shiftDay(day, offset) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function weekStart(day) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return shiftDay(day, -weekday);
}

export function dateCandidate(text, day = jstDay()) {
  const normalized = text.normalize("NFKC");
  const date = normalized.match(/\b\d{4}-\d{2}-\d{2}\b/);
  if (date) {
    const parsed = new Date(`${date[0]}T00:00:00Z`);
    return Number.isFinite(+parsed) && parsed.toISOString().startsWith(date[0])
      ? date[0]
      : "";
  }
  if (/明後日/.test(text)) return shiftDay(day, 2);
  if (/明日/.test(text)) return shiftDay(day, 1);
  if (/今日/.test(text)) return day;
  const weekday = text.match(/([月火水木金土日])曜(?:日)?まで/);
  if (!weekday) return "";
  const target = "日月火水木金土".indexOf(weekday[1]);
  const current = new Date(`${day}T00:00:00Z`).getUTCDay();
  return shiftDay(day, (target - current + 7) % 7);
}

export function latestRecords(rows, kind) {
  const latest = new Map();
  for (const row of rows) {
    if (row.kind !== kind) continue;
    if (
      !latest.has(row.record_key) ||
      latest.get(row.record_key).revision < row.revision
    )
      latest.set(row.record_key, row);
  }
  return [...latest.values()];
}

function coveringWeek(plans, day) {
  return (
    plans.find((row) => row.record_key === `week:${weekStart(day)}`) ??
    plans.find(
      ({ payload }) =>
        payload.period === "week" &&
        payload.start <= day &&
        day <= (payload.end ?? shiftDay(payload.start, 6)),
    )
  );
}

export function weekPlan(plans, start) {
  const key = `week:${start}`;
  const direct = plans.find((row) => row.record_key === key);
  if (direct) return direct;
  const days = Array.from({ length: 7 }, (_, index) => shiftDay(start, index));
  const sources = days.map((day) => [day, coveringWeek(plans, day)]);
  if (!sources.some(([, row]) => row)) return null;
  return {
    record_key: key,
    revision: 0,
    legacy: true,
    payload: {
      period: "week",
      start,
      end: days[6],
      budgets: Object.fromEntries(
        sources.map(([day, row]) => [day, row?.payload.budgets?.[day] ?? 0]),
      ),
      items: sources.flatMap(([day, row]) =>
        (row?.payload.items ?? []).filter((item) => item.day === day),
      ),
      waiting: [
        ...new Set(sources.map(([, row]) => row).filter(Boolean)),
      ].flatMap((row) => row.payload.waiting ?? []),
    },
  };
}

export const minutesPerDay = 1440;
export const calendarStep = 30;
const minute = 60000;

export function minuteLabel(value) {
  const mins = Math.trunc(value);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

function localMidnight(day) {
  return Date.parse(`${day}T00:00:00+09:00`);
}

function compareRanges(a, b) {
  return a.start - b.start || a.end - b.end;
}

export function mergeRanges(ranges) {
  const sorted = ranges
    .filter(
      ({ start, end }) =>
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        start >= 0 &&
        start < end &&
        end <= minutesPerDay,
    )
    .sort(compareRanges);
  const merged = [];
  for (const { start, end } of sorted) {
    const previous = merged.at(-1);
    if (previous && start <= previous.end)
      previous.end = Math.max(previous.end, end);
    else merged.push({ start, end });
  }
  return merged;
}

function subtractRanges(ranges, exclusions) {
  return exclusions.reduce(
    (available, { start, end }) =>
      available.flatMap((range) => {
        if (range.end <= start || range.start >= end) return [range];
        return [
          ...(start > range.start ? [{ start: range.start, end: start }] : []),
          ...(end < range.end ? [{ start: end, end: range.end }] : []),
        ];
      }),
    ranges,
  );
}

export function paintRange(ranges, start, end, erase) {
  return erase
    ? subtractRanges(ranges, [{ start, end }])
    : mergeRanges([...ranges, { start, end }]);
}

export function clockRanges(record) {
  if (Array.isArray(record?.intervals)) return mergeRanges(record.intervals);
  const parse = (text) => {
    const match = /^(\d{2}):([0-5]\d)$/.exec(text);
    return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  };
  return mergeRanges([{ start: parse(record?.from), end: parse(record?.to) }]);
}

export function busyRanges(busy, day) {
  const midnight = localMidnight(day);
  return mergeRanges(
    busy.map(({ start, end }) => ({
      start: Math.max(0, (Date.parse(start) - midnight) / minute),
      end: Math.min(minutesPerDay, (Date.parse(end) - midnight) / minute),
    })),
  );
}

export function openWindows(avail, busy, day) {
  const midnight = localMidnight(day);
  return subtractRanges(avail, busy).map(({ start, end }) => [
    midnight + start * minute,
    midnight + end * minute,
  ]);
}

export function minuteRanges(windows, day) {
  const midnight = localMidnight(day);
  return windows.map(([start, end]) => ({
    start: (start - midnight) / minute,
    end: (end - midnight) / minute,
  }));
}

export function goalLevel(payload) {
  return payload.level ?? (payload.parent ? "mid" : "long");
}

export function selectablePlanItems(plan, context) {
  const eligible = (item, day) =>
    day >= context.today &&
    (!item.fixedDay || day === item.fixedDay) &&
    (!item.earliest || day >= item.earliest) &&
    (!item.due || day <= item.due);
  const scheduled = plan.items.map((item) => ({ ...item, preselected: true }));
  const alternatives = plan.waiting.flatMap((item) => {
    if (item.issue !== "時間枠に未割当") return [];
    const day = context.days.find((day) => eligible(item, day));
    return day ? [{ ...item, day, preselected: false }] : [];
  });
  return [...scheduled, ...alternatives];
}

export function reviewCandidates(data, date) {
  const versions = new Map();
  for (const q of data.questions) {
    if (
      q.status !== "verified" ||
      q.kind === "variant" ||
      q.answer_format === "memory"
    )
      continue;
    if (!versions.has(q.id) || versions.get(q.id).version < q.version)
      versions.set(q.id, q);
  }
  const seen = new Set(
    activeAttempts(data.attempts).map(
      (a) => `${a.question_id}@${a.question_version}`,
    ),
  );
  return [...versions.values()]
    .map((q) => {
      const due = dueFor(q, data.attempts);
      const originalMiss =
        !seen.has(keyOf(q)) &&
        ["incorrect", "partial"].includes(q.original_result);
      return { q, due, originalMiss };
    })
    .filter(({ due, originalMiss }) => originalMiss || due.date <= date)
    .sort(
      (a, b) =>
        Number(b.originalMiss) - Number(a.originalMiss) ||
        a.due.date.localeCompare(b.due.date) ||
        a.q.id.localeCompare(b.q.id),
    );
}

export function goalWork(goal, parent) {
  if (!goal.payload.due) return null;
  const g = goal.payload;
  const level = goalLevel(g);
  const range = (g.range || "").match(
    /^(?:p\.?\s*)?(\d+)\s*[-–〜～]\s*(\d+)$/i,
  );
  return {
    id: `goal:${goal.record_key}`,
    goal: goal.record_key,
    goalRevision: goal.revision,
    parent: parent?.record_key,
    parentRevision: parent?.revision,
    title: g.title,
    range: g.range,
    first: range ? Number(range[1]) : null,
    last: range ? Number(range[2]) : null,
    due: g.due,
    invalidDue: Boolean(parent && g.due > parent.payload.due),
    remaining: g.remaining,
    minutes: g.minutes,
    priority: Number(parent?.payload.priority || g.priority || 0),
    flexible: level === "short" && !range,
    reason: [level === "short" ? "短期目標" : "中期目標", parent?.payload.title]
      .filter(Boolean)
      .join(" · "),
  };
}

export function nextMilestone(due, day = jstDay()) {
  if (!due || due < day) return "";
  const fourWeeks = shiftDay(day, 28);
  return due < fourWeeks ? due : fourWeeks;
}

export function remainingPages(start, end, restart) {
  if (
    ![start, end, restart].every(Number.isSafeInteger) ||
    start < 1 ||
    end < start ||
    restart < start ||
    restart > end + 1
  )
    throw new Error("ページ範囲と再開ページを確認してください。");
  return end - restart + 1;
}

export function freeStudyWindows(windowStart, windowEnd, busy, day) {
  const start = +new Date(`${day}T${windowStart}:00+09:00`);
  const end = +new Date(`${day}T${windowEnd}:00+09:00`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return [];
  const overlaps = busy
    .map((b) => [
      Math.max(start, +new Date(b.start)),
      Math.min(end, +new Date(b.end)),
    ])
    .filter(([a, b]) => b > a)
    .sort(([a], [b]) => a - b);
  const open = [];
  let boundary = start;
  for (const [a, b] of overlaps) {
    if (a > boundary) open.push([boundary, a]);
    boundary = Math.max(boundary, b);
  }
  if (boundary < end) open.push([boundary, end]);
  return open;
}

export function availableMinutes(windowStart, windowEnd, busy, override, day) {
  if (Number.isSafeInteger(override) && override >= 0 && override <= 1440)
    return override;
  const windows = freeStudyWindows(windowStart, windowEnd, busy, day);
  return Math.floor(
    windows.reduce((total, [start, end]) => total + end - start, 0) / 60000,
  );
}

export function studySlots(items, windows) {
  let cursor = 0;
  return items.map((item) => {
    const duration = Number(item.minutes) * 60000;
    if (!(duration > 0 && duration <= 86400000)) return null;
    const window = windows.find(
      ([start, end]) => Math.max(start, cursor) + duration <= end,
    );
    if (!window) return null;
    const start = Math.max(window[0], cursor);
    cursor = start + duration;
    return [start, cursor];
  });
}

export function proposePlan(
  data,
  { start, period, budgets, today = jstDay(), overrides = {} },
) {
  const { study_records: rows = [] } = data;
  const end = period === "week" ? shiftDay(start, 6) : start;
  const progress = new Map(
    latestRecords(rows, "progress").map((r) => [r.record_key, r.payload]),
  );
  const plans = latestRecords(rows, "plan");
  const doneToday = new Set(
    activeAttempts(data.attempts)
      .filter((a) => jstDay(new Date(a.attempted_at)) === start)
      .map((a) => `${a.question_id}@${a.question_version}`),
  );
  const week =
    period === "day" ? coveringWeek(plans, start) : weekPlan(plans, start);
  const goals = latestRecords(rows, "goal");
  const earlier =
    period === "day"
      ? plans
          .filter((r) => r.payload.period === "day" && r.payload.start < start)
          .flatMap((r) => r.payload.items)
      : [];
  const booked = new Set(
    period === "day"
      ? plans
          .filter((r) => r.payload.period === "day" && r.payload.start > start)
          .flatMap((r) => r.payload.items.map((i) => i.id))
      : [],
  );
  const tasks = latestRecords(rows, "task")
    .filter((r) => r.payload.status !== "done")
    .map(({ record_key: id, revision, payload: t }) => ({
      id: `task:${id}`,
      task: id,
      taskRevision: revision,
      title: t.title,
      range: t.range,
      due: t.due,
      target: t.goal,
      preparation: t.preparation,
      minutes: t.remainingMinutes ?? t.minutes,
      reason:
        t.preparation === "memorize"
          ? "テスト対策の暗記"
          : t.preparation === "assignment"
            ? "テスト対策の課題"
            : t.due
              ? "提出期限"
              : "受信箱の課題",
    }))
    .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  const milestones = goals
    .filter((g) => goalLevel(g.payload) !== "long")
    .map((g) =>
      goalWork(
        g,
        goals.find((p) => p.record_key === g.payload.parent),
      ),
    )
    .filter(Boolean)
    .sort((a, b) => b.priority - a.priority || a.due.localeCompare(b.due));
  const reviews = reviewCandidates(data, end).map(
    ({ q, due, originalMiss }) => ({
      id: `review:${keyOf(q)}`,
      question: keyOf(q),
      title: q.source_label,
      range: `p.${q.source_page}${q.source_question ? ` 問${q.source_question}` : ""}`,
      due: "",
      earliest: originalMiss ? "" : due.date,
      minutes: q.minutes,
      reason: originalMiss ? "元テストの誤答・部分点" : due.reason,
    }),
  );
  const days = Object.keys(budgets).filter(
    (day) => day >= today && day >= start && day <= end,
  );
  const left = Object.fromEntries(days.map((day) => [day, budgets[day]]));
  const spent = Object.fromEntries(days.map((day) => [day, 0]));
  let items = [];
  const waiting = [];
  const current =
    period === "week"
      ? week
      : plans.find((row) => row.record_key === `day:${start}`);
  const carried = (current?.payload.items ?? [])
    .filter((item) => item.day < today)
    .map((item) => ({ ...item, locked: true }));
  for (const day of days) {
    const previous = plans.find((r) => r.record_key === `day:${day}`);
    // Completed and partial work still occupies time in the current period.
    for (const item of previous?.payload.items ?? []) {
      const p = progress.get(item.id);
      if (p?.day !== day || !["done", "partial"].includes(p.status)) continue;
      const used = Number(p.status === "done" ? item.minutes : p.spent) || 0;
      left[day] = Math.max(0, left[day] - used);
      if (p.status === "done")
        carried.push({ ...item, minutes: used, locked: true });
      else spent[day] += used;
    }
  }
  const carriedIds = new Set(carried.map((item) => item.id));
  const planned = week?.payload.items ?? [];
  const imported = (current?.payload.items ?? []).filter(
    (item) => item.id.startsWith("import:") && item.day >= today,
  );
  function* candidates() {
    yield* imported.map((item) => ({
      ...item,
      earliest: item.day,
      fixedDay: item.day,
    }));
    yield* tasks;
    for (const entry of milestones) {
      if (
        entry.flexible ||
        entry.invalidDue ||
        !entry.remaining ||
        !entry.minutes ||
        entry.first == null ||
        entry.last - entry.first + 1 !== entry.remaining
      ) {
        yield entry;
        continue;
      }
      const scheduled = planned.filter(
        (i) => i.goal === entry.goal && i.goalRevision === entry.goalRevision,
      );
      if (period === "day" && scheduled.length) {
        yield* scheduled.filter((i) => i.day <= start);
        continue;
      }
      const pace = Math.max(1, entry.minutes / entry.remaining);
      const completed = plans
        .filter((r) => r.payload.period === "day")
        .flatMap((r) => r.payload.items)
        .filter(
          (i) =>
            i.goal === entry.goal &&
            progress.get(i.id)?.status === "done" &&
            i.first != null,
        );
      const pages = [];
      for (let page = entry.first; page <= entry.last; page++) {
        if (!completed.some((i) => i.first <= page && page <= i.last))
          pages.push(page);
      }
      let offset = 0;
      const group = (first, last, earliest, unassigned = false) => ({
        ...entry,
        id: entry.id + ":" + entry.goalRevision + ":" + first + "-" + last,
        range: first === last ? "p." + first : "p." + first + "–" + last,
        first,
        last,
        earliest,
        unassigned,
        minutes: Math.ceil((last - first + 1) * pace),
        remaining: last - first + 1,
      });
      for (const date of days.filter((date) => date <= entry.due)) {
        while (offset < pages.length && left[date] >= Math.ceil(pace)) {
          const first = pages[offset++];
          let last = first;
          const fit = Math.floor(left[date] / pace);
          while (pages[offset] === last + 1 && last - first + 1 < fit)
            last = pages[offset++];
          yield group(first, last, date);
        }
      }
      while (offset < pages.length) {
        const first = pages[offset++];
        let last = first;
        while (pages[offset] === last + 1) last = pages[offset++];
        yield group(first, last, "", true);
      }
    }
    yield* reviews;
  }
  for (const entry of candidates()) {
    const p = progress.get(entry.id);
    if (
      carriedIds.has(entry.id) ||
      (p?.status === "done" && !entry.question) ||
      doneToday.has(entry.question) ||
      booked.has(entry.id)
    )
      continue;
    const fromWeek = planned.find((i) => i.id === entry.id && i.day <= start);
    if (
      period === "day" &&
      week &&
      !fromWeek &&
      planned.some((i) => i.id === entry.id) &&
      !entry.task
    )
      continue;
    const resume = p?.resume;
    const proposal = {
      ...entry,
      range: resume || entry.range,
      minutes: overrides[entry.id] ?? p?.remainingMinutes ?? entry.minutes,
      ...(fromWeek
        ? { week: week.record_key, weekRevision: week.revision }
        : {}),
      reason: earlier.some((i) => i.id === entry.id)
        ? `残作業 · ${entry.reason}`
        : entry.reason,
    };
    const day = days.find(
      (d) =>
        !entry.unassigned &&
        (!entry.fixedDay || d === entry.fixedDay) &&
        (!entry.earliest || d >= entry.earliest) &&
        (!entry.due || d <= entry.due) &&
        left[d] >= proposal.minutes,
    );
    if (entry.invalidDue) {
      waiting.push({ ...proposal, issue: "親目標の期限を超過" });
    } else if (
      !proposal.minutes ||
      (entry.goal &&
        !entry.flexible &&
        (!entry.range || entry.remaining == null))
    ) {
      waiting.push({ ...proposal, issue: "見積もり待ち" });
    } else if (!day) {
      const later =
        period === "day" && (!entry.due || shiftDay(start, 1) <= entry.due);
      waiting.push({
        ...proposal,
        issue: entry.due && entry.due < today ? "期限超過" : "時間枠に未割当",
        suggested: later ? shiftDay(start, 1) : "",
      });
    } else {
      items.push({ ...proposal, day });
      left[day] -= proposal.minutes;
    }
  }
  items = [...carried, ...items];
  return {
    period,
    start,
    end,
    budgets,
    spent,
    items,
    waiting,
    generated: new Date().toISOString(),
  };
}

export function paperSummary(rows) {
  const records = latestRecords(rows, "paper");
  const groups = Map.groupBy(records, ({ payload: p }) =>
    JSON.stringify([p.material, p.page, p.number]),
  );
  return [...groups.values()].map((entries) => {
    const major = entries.find(({ payload }) => !payload.sub);
    const subs = entries.filter(({ payload }) => payload.sub);
    const expected = Math.max(
      ...entries.map(({ payload }) => payload.subCount || 0),
    );
    const usable = (r) => r.payload.result !== "unanswered";
    const combined =
      major && usable(major)
        ? [major]
        : expected && subs.length === expected && subs.every(usable)
          ? subs
          : [];
    const scored = combined.filter(
      ({ payload: p }) => p.score != null && p.max != null,
    );
    return {
      ...entries[0].payload,
      primary:
        major?.payload.result ?? (combined.length ? "小問から集約" : "未採点"),
      count: combined.length ? 1 : 0,
      score:
        scored.length === combined.length && scored.length
          ? scored.reduce((n, r) => n + r.payload.score, 0)
          : null,
      max:
        scored.length === combined.length && scored.length
          ? scored.reduce((n, r) => n + r.payload.max, 0)
          : null,
      subs,
    };
  });
}
