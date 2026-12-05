import { activeAttempts } from "./core.js";
import {
  goalLevel,
  latestRecords,
  proposePlan,
  minutesPerDay,
} from "./planner.js";
import { googleCalendarPanel } from "./google-calendar-ui.js";
import { calendarDays, renderWeekCalendar } from "./week-calendar.js";

export const goalLabels = { long: "長期", mid: "中期", short: "短期" };
export const prepLabels = { assignment: "課題", memorize: "暗記" };

const itemGroups = [
  ["memorize", "暗記", "#6e56ad"],
  ["tasks", "課題", "#2457ae"],
  ["goals", "目標", "#32766d"],
  ["review", "復習", "#95551d"],
  ["other", "その他の予定", "#536079"],
  ["busy", "予定あり", "#68738b"],
  ["free", "学習枠の残り", "#b9dfd8"],
  ["other-time", "その他の時間", "#dce3f0"],
];

const timeFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const timeText = (value) => {
  const date = new Date(value);
  return Number.isFinite(+date) ? timeFormat.format(date) : "";
};

function groupOf(item) {
  if (item.preparation === "memorize") return "memorize";
  if (item.task) return "tasks";
  if (item.goal) return "goals";
  if (item.question) return "review";
  return "other";
}

function minutesOf(items) {
  return items.reduce((sum, item) => sum + (Number(item.minutes) || 0), 0);
}

export function dailyChart(items, budget, occupied, esc) {
  const used = minutesOf(items);
  const busy = Math.min(
    minutesPerDay,
    Math.floor(
      occupied.reduce((sum, range) => sum + range.end - range.start, 0),
    ),
  );
  const remainingStudy = Math.max(0, budget - used);
  const parts = { busy, free: remainingStudy, "other-time": minutesPerDay };
  let available = minutesPerDay - busy;
  let angle = 0;
  const segments = itemGroups.flatMap(([key, label, color]) => {
    const group = items.filter((item) => groupOf(item) === key);
    const value =
      key === "busy"
        ? busy
        : Math.min(available, parts[key] ?? minutesOf(group));
    if (key !== "busy") available -= value;
    if (!value) return [];
    const from = angle;
    angle += (value / minutesPerDay) * 360;
    return [{ key, label, color, group, value, from, to: angle }];
  });
  const ring = segments
    .map(({ key, color, group, from, to }) => {
      const arc = Math.min(360, to - from);
      const circle = `<circle cx="50" cy="50" r="40" fill="none" stroke="${color}" stroke-width="20" pathLength="360" stroke-dasharray="${arc} ${360 - arc}" transform="rotate(${from - 90} 50 50)"></circle>`;
      return group.length
        ? `<a tabindex="-1" href="#daily-chart-${key}">${circle}</a>`
        : circle;
    })
    .join("");
  return `<div class="daily-distribution"><div class="daily-pie" aria-hidden="true"><svg viewBox="0 0 100 100" focusable="false"><circle cx="50" cy="50" r="40" fill="none" stroke="var(--border)" stroke-width="20"></circle>${ring}</svg><span><strong>24</strong>時間</span></div><div>
    <p class="meta">学習 ${used}分 / 学習枠 ${budget}分</p>
    <div class="daily-breakdown">${segments.map(({ key, label, color, value, group }) => (group.length ? `<details name="daily-distribution"><summary id="daily-chart-${key}" style="--slice:${color}">${label} <strong>${value}分</strong> <small>${((value / minutesPerDay) * 100).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}%</small></summary><ul>${group.map((item) => `<li>${esc(item.title)} · ${esc(item.minutes)}分</li>`).join("")}</ul></details>` : `<p style="--slice:${color}">${label} <strong>${value}分</strong> <small>${((value / minutesPerDay) * 100).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}%</small></p>`)).join("")}</div>${items.length ? "" : '<p class="empty">今日の予定はまだありません。</p>'}
  </div></div>`;
}

export function weeklyTimetable(plan, context, state, options, view = {}) {
  const items = calendarDays(plan, context, state.store, view).flatMap(
    ({ day, confirmed, items }) =>
      confirmed
        ? items.flatMap(({ id, slot, title }) => {
            if (!slot) return [];
            const start = Math.ceil(slot.start);
            const end = Math.floor(slot.end);
            return end > start ? [{ id, title, day, start, end }] : [];
          })
        : [],
  );
  return (
    renderWeekCalendar(plan, context, state, options, view) +
    googleCalendarPanel(state, {
      esc: options.esc,
      start: context.start,
      items,
    })
  );
}

export function preparationRows(store) {
  const records = store.data.study_records;
  const progress = new Map(
    latestRecords(records, "progress").map((row) => [
      row.record_key,
      row.payload,
    ]),
  );
  return latestRecords(records, "task")
    .filter((row) => Object.hasOwn(prepLabels, row.payload.preparation))
    .map((row) => ({
      ...row,
      complete: progress.get(`task:${row.record_key}`)?.status === "done",
    }))
    .sort(
      (a, b) =>
        Number(a.complete) - Number(b.complete) ||
        (a.payload.due || "9999").localeCompare(b.payload.due || "9999"),
    );
}

export function goalTimeline(goals, { esc, dateText, today }) {
  const sorted = goals
    .filter(
      ({ payload }) =>
        typeof payload.due === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(payload.due),
    )
    .sort((a, b) => a.payload.due.localeCompare(b.payload.due));
  const byMonth = Map.groupBy(sorted, ({ payload }) => payload.due.slice(0, 7));
  const first =
    sorted
      .find(({ payload }) => payload.due >= today)
      ?.payload.due.slice(0, 7) ?? [...byMonth.keys()].at(-1);
  const titles = new Map(
    goals.map(({ record_key, payload }) => [record_key, payload.title]),
  );
  return (
    [...byMonth]
      .map(
        ([month, milestones]) =>
          `<details name="goal-timeline" class="timeline-month" ${month === first ? "open" : ""}><summary>${Number(month.slice(0, 4))}年${Number(month.slice(5))}月 <small>${milestones.length}件</small></summary><ol>${milestones.map(({ payload }) => `<li><time datetime="${esc(payload.due)}">${dateText(payload.due)}</time><div><small>${esc(goalLabels[goalLevel(payload)])}目標</small><strong>${esc(payload.title)}</strong>${payload.measure ? `<p>${esc(payload.measure)}</p>` : ""}${titles.has(payload.parent) ? `<small>親目標 ${esc(titles.get(payload.parent))}</small>` : ""}</div></li>`).join("")}</ol></details>`,
      )
      .join("") ||
    '<p class="empty">目標に期限が入ると月ごとの予定が表示されます。</p>'
  );
}

export function dashboard(state, { esc, head, dateText, today, week }) {
  const { store } = state;
  const data = store.data;
  const daily = today.saved?.payload ?? proposePlan(data, today);
  const weekly = week.saved?.payload ?? proposePlan(data, week);
  const goals = latestRecords(data.study_records, "goal");
  const prep = preparationRows(store);
  const remaining = prep.filter((row) => !row.complete).length;
  const attempts = activeAttempts(data.attempts).length;
  const tests = activeAttempts(data.test_results).sort((a, b) =>
    (b.taken_on || "").localeCompare(a.taken_on || ""),
  );
  const link = (tab, label) =>
    `<button class="link" data-action="tab" data-tab="${tab}">${label}</button>`;
  return `${head("ダッシュボード", dateText(today.start))}
  <div class="dashboard-grid"><section class="panel"><div class="section-title"><div><h2>今日の計画</h2><p class="meta">${today.saved ? `確定 · 第${esc(today.saved.revision)}版` : "計画案"}</p></div><button data-action="plan-view" data-view="today" class="primary">今日の計画を開く</button></div>
    ${dailyChart(daily.items, today.budgets[today.start], today.occupied[today.start], esc)}
    <button class="link" data-action="plan-view" data-view="tomorrow">明日の計画を見る</button>
  </section>
  <section class="panel"><div class="section-title"><h2>目標のタイムライン</h2>${link("goals", "目標を開く")}</div>${goalTimeline(goals, { esc, dateText, today: today.start })}</section></div>
  <section class="panel dashboard-week"><div class="section-title"><div><h2>週間時間割</h2><p class="meta">${dateText(week.start)} – ${dateText(weekly.end)} · ${week.saved ? "確定" : "計画案"}</p></div><button data-action="plan-view" data-view="week" data-week-offset="${week.offset}">週間計画を開く</button></div><p class="meta">時刻は使える時間帯と登録した予定から計算した目安です。</p>${weeklyTimetable(weekly, week, state, { esc, dateText })}</section>
  <div class="dashboard-grid"><section class="panel"><div class="section-title"><h2>テスト対策のToDo</h2>${link("goals", "ToDoを開く")}</div><p>${prep.length ? `${prep.length - remaining} / ${prep.length}件完了` : "課題や暗記項目を目標と結び付けて管理できます。"}</p>${
    remaining
      ? `<ul class="dashboard-todos">${prep
          .filter((row) => !row.complete)
          .slice(0, 3)
          .map(
            ({ payload }) =>
              `<li><span>${esc(payload.title)}</span><small>${prepLabels[payload.preparation]}${payload.due ? ` · ${dateText(payload.due)}` : ""}</small></li>`,
          )
          .join("")}</ul>`
      : ""
  }</section>
  <section class="panel"><div class="section-title"><h2>学習記録</h2>${link("analysis", "分析を見る")}</div><ul class="metric-list"><li><span>演習の記録</span><strong>${attempts}回</strong></li><li><span>テストの記録</span><strong>${tests.length}件</strong></li></ul>${tests[0]?.taken_on ? `<p class="meta">最近のテスト ${dateText(tests[0].taken_on)} · ${esc(tests[0].course || tests[0].subject)}</p>` : ""}<div class="actions">${link("subjects", "問題を解く")}${link("memory", "暗記シート")}${link("test_records", "テストの記録")}</div></section></div>`;
}
