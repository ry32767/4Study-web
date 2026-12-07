import {
  titles,
  navigation,
  exerciseNavigation,
  routeUrl,
  readRoute,
} from "./navigation.js";
import { authoringBrief } from "./authoring.js";
import { applyGoogleCalendar } from "./google-calendar-ui.js";
import { prepareTests } from "./test-import.js";
import {
  loadCatalogWorksheet,
  openCatalogWorksheet,
  practicePresentation,
  preparePracticeQuestion,
  worksheetCatalog,
} from "./worksheet-catalog.js";
import {
  chooseExamScope,
  libraryFilters,
  libraryItem,
  librarySelection,
  matchesLibrary,
  publicLibrary,
  questionLibrary,
  upcomingScopes,
  updateLibrarySelection,
} from "./library.js";
import {
  markedMemoryUnits,
  memoryScope,
  memoryUnitItems,
  memoryView,
  memoryUnits,
  recallChoices,
  unitPracticeKeys,
  worksheetLayouts,
} from "./worksheet-view.js";
import "./style.css";
import "./library.css";
import "./worksheet.css";
import { Store, client, localEnabled } from "./store.js";
import { safeStudyImage } from "./core.js";
import { cropFigure } from "./study-figures.js";
import {
  changeWordOrder,
  restoreWordOrder,
  wordOrderFields,
} from "./word-order.js";
import winningUnderlines from "./winning-underlines.json";
import { samples } from "./sample.js";
import { SCHOOL, schoolGroup, schoolSummary, validateTest } from "./school.js";
import { analysisView, testsView, testDialog, testTrend } from "./school-ui.js";
import {
  questionList,
  recallableKeys,
  objectiveAnswer,
  practiceChoices,
  isPracticeMistake,
  practiceMistakeCounts,
  mistakeCount,
  originalLabels,
  activeSessionEvent,
  paperNumbers,
  recommended,
  sheetData,
} from "./practice.js";
import {
  dateCandidate,
  latestRecords,
  paperSummary,
  proposePlan,
} from "./planner.js";
import {
  applyWorkbench,
  authorView,
  classroomAction,
  dashboardView,
  fillAvailabilityForm,
  goalsView,
  inboxView,
  planContext,
  planView,
  updatePlanSelection,
  validateSheet,
} from "./workbench.js";
import { bindWeekCalendar } from "./week-calendar.js";
import {
  jstDay,
  keyOf,
  summarize,
  activeAttempts,
  validateQuestions,
  dueFor,
} from "./core.js";

const app = document.querySelector("#app");
const esc = (v = "") =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const dateLabel = (v) =>
  new Date(v).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const state = {
  store: null,
  tab: "dashboard",
  schoolGroup: "数II",
  schoolCourse: "",
  analysisSource: "practice",
  radarMode: "all",
  deviationReport: "",
  testKind: "",
  testLimit: 12,
  testOld: null,
  subject: "",
  kind: "",
  days: 30,
  budget: 20,
  historyId: "",
  busy: false,
  modal: null,
  practice: null,
  originalResult: "",
  onlyMarked: false,
  minimumMistakes: 1,
  memorySheet: "",
  exactOnly: false,
  practiceDrafts: new Map(),
  generation: 0,
  planView: "today",
  planDraft: null,
  classroom: [],
  memoryOpen: new Set(),
  memorySeen: new Set(),
  memoryUnit: 0,
  memoryActive: "",
  memoryChoice: null,
  recallSession: "",
  includeVariants: false,
  practiceMode: "all",
  practiceMinimumMistakes: 1,
  exerciseFilters: librarySelection(),
  memoryFilters: librarySelection(),
  libraryOpen: {
    exercise: new Set(["filters"]),
    memory: new Set(["filters"]),
  },
};
const publicExercises = publicLibrary(
  worksheetCatalog,
  worksheetLayouts,
  "exercise",
);
const publicSheets = publicLibrary(
  worksheetCatalog,
  worksheetLayouts,
  "memory",
);
const examScopes = (entries) =>
  upcomingScopes(state.store.data.study_records, entries, jstDay());
const additionalTables = {
  memory: ["recall_events"],
};
// Keep private filters, worksheet positions and practice sessions in memory. Only
// the public page name, planning period and public worksheet ID enter the URL.
const routeSnapshots = new Map();
let currentEntry = null;
let currentScreen = "";
let pendingTraversal = false;
window.history.scrollRestoration = "manual";
window.addEventListener(
  "scroll",
  () => {
    const entry = routeSnapshots.get(currentEntry);
    if (entry) entry.scrollY = window.scrollY;
  },
  { passive: true },
);

function clearNavigation() {
  routeSnapshots.clear();
  currentEntry = null;
  currentScreen = "";
  pendingTraversal = false;
}

function recordRoute() {
  const publicSheet =
    state.tab === "memory" &&
    worksheetCatalog.some(({ id }) => id === state.memorySheet)
      ? state.memorySheet
      : "";
  const url = routeUrl(
    state.tab,
    state.planView,
    publicSheet,
    state.memoryUnit,
  );
  const screen = JSON.stringify([
    state.tab,
    state.tab === "today" ? state.planView : "",
    state.tab === "memory" ? [state.memorySheet, state.memoryUnit] : "",
  ]);
  if (pendingTraversal && currentScreen !== screen) return;
  if (!currentEntry || currentScreen !== screen) {
    const first = !currentEntry;
    currentEntry = crypto.randomUUID();
    currentScreen = screen;
    window.history[first ? "replaceState" : "pushState"](
      { studyEntry: currentEntry },
      "",
      url,
    );
  }
  const fields = [
    "tab",
    "planView",
    "planWeekOffset",
    "dashboardWeekOffset",
    "usePlanner",
    "historyId",
    "subject",
    "source",
    "unit",
    "kind",
    "memorySheet",
    "memoryUnit",
    "onlyMarked",
    "minimumMistakes",
    "exactOnly",
    "practiceMode",
    "practiceMinimumMistakes",
    "includeVariants",
    "schoolGroup",
    "schoolCourse",
    "analysisSource",
    "radarMode",
    "deviationReport",
    "testKind",
    "testLimit",
    "days",
    "originalResult",
  ];
  const snapshot = Object.fromEntries(fields.map((key) => [key, state[key]]));
  if (state.tab === "subjects" || state.tab === "memory") {
    snapshot.exerciseFilters = structuredClone(state.exerciseFilters);
    snapshot.memoryFilters = structuredClone(state.memoryFilters);
    snapshot.libraryOpen = structuredClone(state.libraryOpen);
    snapshot.memoryOpen = new Set(state.memoryOpen);
    snapshot.memoryActive = state.memoryActive;
    snapshot.memoryChoice = state.memoryChoice;
  }
  if (state.tab === "practice") {
    snapshot.practice = state.practice;
    snapshot.practiceDrafts = state.practiceDrafts;
  }
  routeSnapshots.set(currentEntry, {
    screen,
    snapshot,
    scrollY: routeSnapshots.get(currentEntry)?.scrollY ?? 0,
  });
  if (routeSnapshots.size > 80)
    routeSnapshots.delete(routeSnapshots.keys().next().value);
}

async function restoreRoute() {
  const store = state.store;
  if (!store) return;
  rememberDraft();
  document.querySelector("dialog[open]")?.close();
  state.planDraft = null;
  state.modal = null;
  const entry = window.history.state?.studyEntry;
  const saved = routeSnapshots.get(entry);
  if (saved) {
    currentEntry = entry;
    currentScreen = saved.screen;
    Object.assign(state, saved.snapshot);
    await render(true);
    if (state.tab === "practice") restorePracticeDraft();
    window.scrollTo(0, saved.scrollY);
  } else {
    currentEntry = null;
    const rendered = await openLocation();
    if (!rendered && state.store === store) await render(true);
  }
}

async function openLocation() {
  const { tab, planView, worksheet, unit } = readRoute();
  state.tab = tab === "practice" ? "subjects" : tab;
  state.planView = planView;
  if (tab === "practice") {
    const previous = state.store.privateValue("practice", null);
    if (
      previous &&
      state.store.data.questions.some(
        (q) => keyOf(q) === previous.key && q.status === "verified",
      )
    ) {
      state.resumePractice = true;
      await solve(previous.key);
      return true;
    }
  }
  if (state.tab === "inbox") await refreshClassroom();
  if (
    state.tab === "memory" &&
    worksheetCatalog.some(({ id }) => id === worksheet)
  ) {
    try {
      await selectCatalogWorksheet(worksheet);
      if (state.store && Number.isSafeInteger(unit) && unit > 0) {
        const units = memoryUnits(sheetData(state.store.data, state));
        if (units.some((item) => item.index === unit)) state.memoryUnit = unit;
      }
    } catch (error) {
      notice(error.message);
    }
  }
}

window.addEventListener("popstate", () => {
  if (!state.store) return;
  if (state.busy) pendingTraversal = true;
  else restoreRoute().catch((error) => notice(error.message));
});

function finishAction() {
  state.busy = false;
  if (pendingTraversal) {
    pendingTraversal = false;
    restoreRoute().catch((error) => notice(error.message));
  }
}
let noticeTimer;
function notice(message) {
  clearTimeout(noticeTimer);
  document.querySelector("#notice").textContent = message;
  noticeTimer = setTimeout(() => {
    document.querySelector("#notice").textContent = "";
  }, 8000);
}
function subjects() {
  return [
    ...new Set([
      ...SCHOOL.map((g) => g.label),
      ...state.store.data.questions
        .map((q) => schoolGroup(q.subject, q.course))
        .filter(Boolean),
    ]),
  ];
}

function options(values, current, first) {
  return `<option value="">${first}</option>${values.map((s) => `<option ${s === current ? "selected" : ""} value="${esc(s)}">${esc(s)}</option>`).join("")}`;
}
function subjectFilter() {
  return `<label>教科<select id="subject">${options(subjects(), state.subject, "すべての教科")}</select></label>`;
}
function head(text, sub) {
  return `<div class="page-head"><div><h1 id="page-title" tabindex="-1">${text}</h1>${sub ? `<p class="muted">${sub}</p>` : ""}</div></div>${["subjects", "memory"].includes(state.tab) ? exerciseNavigation(state.tab) : ""}`;
}
function login(message = "") {
  state.store = null;
  state.minimumMistakes = 1;
  state.practiceMode = "all";
  state.practiceMinimumMistakes = 1;
  state.practice = null;
  clearNavigation();
  state.tab = "dashboard";
  state.planDraft = null;
  state.classroom = [];
  state.memoryOpen.clear();
  state.memorySeen.clear();
  state.memoryUnit = 0;
  state.memoryActive = "";
  state.memorySheet = "";
  state.memoryFilters = librarySelection();
  state.exerciseFilters = librarySelection();
  state.libraryOpen = {
    exercise: new Set(["filters"]),
    memory: new Set(["filters"]),
  };
  state.practiceDrafts.clear();
  state.goalEdit = state.goalParent = state.prepGoal = "";
  state.availabilityDay = "";
  state.availabilityOpen = false;
  state.planWeekOffset = state.dashboardWeekOffset = 0;
  state.calendarScroll = new Map();
  state.weekPaint = new Map();
  importRows = testImportInput = sheetImport = null;
  app.innerHTML = `<main class="login" id="main"><section class="login-intro"><div class="brand"><span class="brand-mark">4</span>4Study</div><h1>学習の記録と計画</h1><p>提出課題、毎日の計画、解き直しをひとつの場所で。</p></section><section class="panel login-form"><h2>${localEnabled ? "このPCで使う" : "ログイン"}</h2>${client ? `<form id="login-form" class="stack"><label>メールアドレス<input type="email" name="email" autocomplete="username" required></label><label>パスワード<input type="password" name="password" autocomplete="current-password" required></label><p class="error" id="login-error" role="alert">${esc(message)}</p><button class="primary" type="submit">ログイン</button></form>` : localEnabled ? `<p>入力と記録はこのブラウザに保存します。設定からJSONを書き出せます。</p><div class="actions"><button class="primary" data-action="local">端末内で使う</button><button data-action="demo">サンプルで試す</button></div><p class="meta">サンプルは合成問題を使った体験用です。</p>` : '<p class="error">Supabaseの接続先が未設定のため、現在ログインできません。</p>'}<p class="meta"><a href="./games/index.html">ミニゲームで遊ぶ →</a></p></section></main>`;
}
async function enter(user = null, local = false) {
  if (!user && !localEnabled) return login();
  const generation = ++state.generation;
  const store = new Store(user, client, local);
  app.innerHTML =
    '<main id="main" class="panel" aria-busy="true">学習記録を読み込んでいます…</main>';
  const { tab } = readRoute();
  await store.loadInitial(
    additionalTables[tab === "practice" ? "subjects" : tab],
  );
  if (generation !== state.generation) return;
  state.store = store;
  state.planView = "today";
  state.usePlanner = false;
  state.recallSession =
    store.privateValue("recall-session", null) || crypto.randomUUID();
  store.write("recall-session", state.recallSession);
  state.practiceDrafts = new Map(
    store.privateValue("practice", null)?.drafts ?? [],
  );
  try {
    await store.flush();
  } catch (e) {
    notice(e.message);
  }
  if (store.demo) await store.plan(jstDay(), state.budget);
  if (generation !== state.generation) return;
  const rendered = await openLocation();
  if (generation === state.generation && !rendered) await render();
}
function doneToday(q) {
  return activeAttempts(state.store.data.attempts).some(
    (a) =>
      a.question_id === q.id &&
      a.question_version === q.version &&
      jstDay(new Date(a.attempted_at)) === jstDay(),
  );
}
function row(q, reason = "") {
  const done = doneToday(q);
  const context = [q.course, q.unit, reason]
    .filter(Boolean)
    .map(esc)
    .join(" · ");
  return `<article class="question-row"><div><p class="meta">${context}</p><h3>${esc(q.prompt.length > 72 ? q.prompt.slice(0, 72) + "…" : q.prompt)}</h3></div><div class="actions"><button data-action="solve" data-key="${esc(keyOf(q))}">${done ? "もう一度" : "解く"}</button></div></article>`;
}
function chart(groups, { max = 100, unit = "%", reference } = {}) {
  const label = groups
    .map(
      (g) =>
        `${g.label} ${g.rate === null ? "未評価" : Math.round(g.rate * 10) / 10 + (unit ? "パーセント" : "")}`,
    )
    .join("、");
  if (groups.length < 3)
    return `<div class="bars" role="img" aria-label="${esc(label)}">${groups.map((g) => `<div><div class="bar-label"><span>${esc(g.label)}</span><strong>${g.rate === null ? "未評価" : `${Number(g.rate.toFixed(1))}${unit}`}</strong></div><div class="bar-track"><span style="width:${((g.rate ?? 0) / max) * 100}%"></span></div></div>`).join("")}</div>`;
  const n = groups.length,
    cx = 180,
    cy = 160,
    radius = 90;
  const pt = (i, ratio) => {
    const angle = (i * 2 * Math.PI) / n - Math.PI / 2;
    return [
      cx + Math.cos(angle) * radius * ratio,
      cy + Math.sin(angle) * radius * ratio,
    ];
  };
  const points = (ratio) =>
    groups.map((g, i) => pt(i, ratio).join(",")).join(" ");
  return `<svg class="chart" viewBox="0 0 360 320" role="img" aria-label="${esc(label)}">${[0.25, 0.5, 0.75, 1].map((r) => `<polygon class="ring" points="${points(r)}"/>`).join("")}${groups
    .map((g, i) => {
      const [x, y] = pt(i, 1),
        [tx, ty] = pt(i, 1.28);
      return `<line class="ring" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"/><text x="${tx}" y="${ty}" text-anchor="middle" dominant-baseline="middle">${esc(g.label.slice(0, 12))}</text>`;
    })
    .join(
      "",
    )}${groups.every((g) => g.rate !== null) ? `<polygon class="area" points="${groups.map((g, i) => pt(i, g.rate / max).join(",")).join(" ")}"/>` : ""}${reference != null ? `<polygon class="radar-reference" points="${points(reference / max)}"/>` : ""}${groups
    .map((g, i) => {
      if (g.rate === null) return "";
      const [x, y] = pt(i, g.rate / max);
      return `<circle class="dot" cx="${x}" cy="${y}" r="4"/>`;
    })
    .join("")}</svg>`;
}
function stats() {
  return summarize(state.store.data.questions, state.store.data.attempts, {
    days: state.days,
    subject: state.subject,
    kind: state.kind,
  });
}
function today() {
  if (!state.store.demo || state.planView !== "today" || state.usePlanner)
    return planView(state, { esc, head });
  const plan = state.store.data.daily_sets.find((p) => p.day === jstDay());
  const qs = plan.items
    .map((item) => ({
      q: state.store.data.questions.find(
        (q) => q.id === item.question_id && q.version === item.question_version,
      ),
      reason: item.reason,
    }))
    .filter((r) => r.q);
  const complete = qs.filter((r) => doneToday(r.q)).length;
  const minutes = qs
    .filter((r) => !doneToday(r.q))
    .reduce((n, r) => n + r.q.minutes, 0);
  const next = qs.find((r) => !doneToday(r.q));
  const groups = schoolSummary(state.store.data);
  return `${head("今日の学習", "思い出す、確かめる、もう一度解く。今日の復習をここから。")}<section class="hero"><div><p class="eyebrow">今日の復習プラン</p><h2>${qs.length ? (complete === qs.length ? "今日の予定を完了しました。" : `残り${minutes}分。自分のペースで進もう。`) : "次の学びを用意しよう。"}</h2><p class="muted">${qs.length ? (state.store.demo ? "復習のタイミングと前回の結果から選びました。サンプルの記録は、このブラウザに保存します。" : "復習のタイミングと前回の結果から選びました。今日の問題は、端末を変えても同じです。") : "復習期限が来た問題はありません。教科別の演習から自由に解くか、確認済み問題を追加できます。"}</p>${next ? `<button class="primary" data-action="solve" data-key="${esc(keyOf(next.q))}">続きからはじめる →</button>` : '<button class="primary" data-action="tab" data-tab="subjects">教科別の演習を見る →</button>'}</div><div class="hero-stat"><strong>${complete}<span style="font-size:22px"> / ${qs.length}</span></strong><div class="progress" role="progressbar" aria-label="今日の完了問題" aria-valuenow="${complete}" aria-valuemin="0" aria-valuemax="${Math.max(qs.length, 1)}"><span style="width:${qs.length ? (complete / qs.length) * 100 : 0}%"></span></div><small>今日の完了数</small></div></section><div class="grid"><section class="panel"><div class="section-title"><h2>今日取り組む問題</h2><small>目標 ${plan.budget}分</small></div>${qs.map((r) => row(r.q, doneToday(r.q) ? "今日の記録あり" : r.reason)).join("") || '<p class="empty">今日の復習候補はありません。</p>'}</section><section class="panel"><div class="section-title"><h2>教科のバランス</h2><button class="link" data-action="tab" data-tab="analysis">詳しく</button></div>${chart(groups)}<p class="chart-legend">直近30日・各問題の最新得点。未評価の軸は点を表示しません。</p><ul class="metric-list"><li><span>これまでの解答</span><strong>${activeAttempts(state.store.data.attempts).length}回</strong></li><li><span>解答以外の学習</span><strong>${state.store.data.activities.reduce((n, a) => n + a.minutes, 0)}分</strong></li></ul></section></div>`;
}
function exerciseFilters() {
  return `<details class="library-extra" data-library-group="extra" ${state.libraryOpen.exercise.has("extra") ? "open" : ""}><summary>問題の条件</summary><div class="filters"><label>元テストの結果<select id="original-result"><option value="">すべて</option>${Object.entries(
    originalLabels,
  )
    .map(
      ([k, v]) =>
        `<option value="${k}" ${state.originalResult === k ? "selected" : ""}>${v}</option>`,
    )
    .join(
      "",
    )}</select></label><label class="check"><input type="checkbox" id="exact-only" ${state.exactOnly ? "checked" : ""}>原文照合済みの元テスト問題のみ</label><label class="check"><input id="include-variants" type="checkbox" ${state.includeVariants ? "checked" : ""}>類題も含める</label><label class="check"><input id="recommended-only" type="checkbox" ${state.practiceMode === "recommended" ? "checked" : ""}>復習時期が来た問題を表示</label></div></details>`;
}
function exerciseItems() {
  const questions = state.store.data.questions.filter(
    (q) => q.answer_format !== "memory",
  );
  return [...questionLibrary(questions, publicExercises), ...publicExercises];
}
function exerciseContext(entries = exerciseItems()) {
  const selected = state.exerciseFilters;
  const mistakesOnly = state.practiceMode === "mistakes";
  const criteria = {
    reviewOnly: true,
    includeVariants: state.includeVariants,
    exactOnly: state.exactOnly,
    originalResult: state.originalResult,
  };
  const all = questionList(state.store.data, criteria);
  const counts = mistakesOnly
    ? practiceMistakeCounts(state.store.data.attempts)
    : null;
  const matched = entries.filter((item) => matchesLibrary(item, selected));
  const byKey = new Map(
    matched.filter((item) => item.q).map((item) => [item.key, item]),
  );
  const rows = (
    state.practiceMode === "recommended"
      ? [
          ...recommended(state.store.data, criteria, jstDay()),
          ...all
            .filter((q) => q.kind === "variant")
            .map((q) => ({ q, reason: "選択した類題" })),
        ]
      : counts
        ? all.flatMap((q) => {
            const count = counts.get(q.id) ?? 0;
            return count >= state.practiceMinimumMistakes
              ? [{ q, reason: `誤答・部分点 ${count}回` }]
              : [];
          })
        : all.map((q) => ({
            q,
            reason: dueFor(q, state.store.data.attempts).reason,
          }))
  ).filter(({ q }) => byKey.has(keyOf(q)));
  const availableIds = new Set(
    state.store.data.questions
      .filter((q) => q.status === "verified")
      .map((q) => q.id),
  );
  const previews = new Map();
  if (
    !mistakesOnly &&
    !state.exactOnly &&
    (!state.originalResult || state.originalResult === "unknown")
  ) {
    for (const item of matched.filter(({ q, public: entry }) => !q && entry)) {
      const keys = item.keys.filter(
        (key) => !availableIds.has(key.split("@")[0]),
      );
      if (!keys.length) continue;
      if (!previews.has(item.materials))
        previews.set(item.materials, { title: item.materialLabel, keys: [] });
      previews.get(item.materials).keys.push(...keys);
    }
  }
  return {
    rows,
    previews,
    byKey,
    pending: mistakesOnly
      ? 0
      : matched.filter((item) => item.q && item.q.status !== "verified").length,
  };
}
function exercises() {
  const entries = exerciseItems();
  const { rows, previews, byKey, pending } = exerciseContext(entries);
  const mistakesOnly = state.practiceMode === "mistakes";
  const count =
    rows.length +
    [...previews.values()].reduce((n, item) => n + item.keys.length, 0);
  const loaded = new Map();
  for (const { q } of rows) {
    const { materials } = byKey.get(keyOf(q));
    loaded.set(materials, (loaded.get(materials) ?? 0) + 1);
  }
  const previous = state.store.privateValue("practice", null);
  return `${head("教科別の演習", "")}
    ${libraryFilters(entries, state.exerciseFilters, { esc, open: state.libraryOpen.exercise, scopes: examScopes(entries), mode: "exercise" })}
    ${exerciseFilters()}
    <section class="panel"><div class="section-title"><h2>演習問題</h2><p class="muted">${count}問${pending ? ` · 要確認 ${pending}件` : ""}</p></div>
      <div class="actions"><button type="button" class="${mistakesOnly ? "primary" : ""}" data-action="library-mistakes" aria-pressed="${mistakesOnly}">間違えた問題</button>${count ? `<button class="primary" data-action="library-solve">${mistakesOnly ? "このセットを解き直す" : "このセットを解く"}</button>` : ""}${previous?.key ? '<button data-action="resume-practice">途中の演習を再開</button>' : ""}</div>
      ${mistakesOnly ? `<form id="practice-threshold" class="recall-threshold"><label for="practice-minimum">間違い回数</label><input type="number" name="minimum" id="practice-minimum" min="1" step="1" value="${state.practiceMinimumMistakes}" aria-describedby="practice-minimum-unit" required><span id="practice-minimum-unit">回以上</span><button type="submit">絞り込む</button></form>` : ""}
      ${[...previews].map(([id, preview]) => `<article class="question-row"><div><h3>${esc(preview.title)}</h3><p class="meta">公開教材 · ${preview.keys.length + (loaded.get(id) ?? 0)}問</p></div><button type="button" data-action="library-solve" data-material="${esc(id)}">この教材を解く</button></article>`).join("")}
      ${rows.map(({ q, reason }) => row(q, reason)).join("")}
      ${count ? "" : `<p class="empty">${mistakesOnly ? `条件に合う、${state.practiceMinimumMistakes}回以上間違えた問題はありません。` : "条件に合う演習問題はありません。"}</p>`}
    </section>`;
}
function memoryItems(view = sheetData(state.store.data, state)) {
  const installed = [...view.available].flatMap(([id, sheet]) =>
    sheet.sections.flatMap((section) =>
      section.items.map(({ q }) => libraryItem(q, id, sheet.label)),
    ),
  );
  return [...installed, ...publicSheets];
}
function memory() {
  const view = sheetData(state.store.data, state);
  const entries = memoryItems(view);
  const filtered = new Set(
    entries
      .filter((item) => matchesLibrary(item, state.memoryFilters))
      .map((item) => item.materials),
  );
  const sheet = memoryView(state.store.data, state, view, {
    esc,
    catalog: worksheetCatalog.filter(({ id }) => filtered.has(id)),
  });
  return `${head("暗記シート", "")}
    ${libraryFilters(entries, state.memoryFilters, { esc, open: state.libraryOpen.memory, scopes: examScopes(entries), mode: "memory" })}
    <div class="recall-content">${sheet}</div>`;
}
function trend() {
  const all = activeAttempts(state.store.data.attempts);
  const weeks = [3, 2, 1, 0].map((i) => {
    const end = Date.now() - i * 7 * 86400000,
      start = end - 7 * 86400000;
    const rows = all.filter(
      (a) =>
        +new Date(a.attempted_at) > start &&
        +new Date(a.attempted_at) <= end &&
        a.score !== null &&
        state.store.data.questions.some(
          (q) =>
            q.id === a.question_id &&
            q.version === a.question_version &&
            (!state.subject ||
              schoolGroup(q.subject, q.course) === state.subject) &&
            (!state.kind || q.kind === state.kind),
        ),
    );
    const max = rows.reduce((n, a) => n + a.max_points, 0);
    return {
      label: i ? `${i}週前` : "直近7日",
      count: rows.length,
      rate: max ? (rows.reduce((n, a) => n + a.score, 0) / max) * 100 : null,
    };
  });
  return `<div class="trend">${weeks.map((w) => `<div class="trend-col" title="${w.label}: ${w.rate === null ? "未評価" : w.rate.toFixed(1) + "%"} (${w.count}回)"><span style="height:${w.rate ?? 0}%;${w.rate === null ? "background:var(--border)" : ""}"></span><small>${w.label}</small></div>`).join("")}</div><p class="chart-legend">${weeks.map((w) => `${w.label}: ${w.rate === null ? "未評価" : w.rate.toFixed(0) + "%"}（${w.count}回）`).join(" / ")}<br>推移は再演習を含む全採点結果。上のレーダーとは集計方法が異なります。</p>`;
}
function analysis() {
  const paper = paperSummary(state.store.data.study_records);
  return (
    analysisView(state.store.data, state, { esc, chart, head, options }) +
    '<div class="actions"><button data-action="consult" data-topic="analysis">相談用にコピー</button></div>' +
    (state.analysisSource === "practice"
      ? `<section class="panel"><h2>4週間の変化</h2>${trend()}</section>
        <section class="panel"><h2>紙の演習</h2><p>採点済み大問 ${paper.reduce((n, g) => n + g.count, 0)}件</p>
        ${paper.map((g) => `<p>${esc(g.material)} · p.${g.page} 大問${esc(g.number)} · ${g.score == null ? (g.count ? "配点なし" : "未回答・未集計") : `${g.score}/${g.max}点`}</p>`).join("")}</section>`
      : `<details class="analysis-method"><summary>教科別の得点推移</summary>${testTrend(state.store.data, state, esc)}</details>`)
  );
}
function test_records() {
  return testsView(state.store.data, state, { esc, head });
}

function history() {
  const questions = new Map(
    state.store.data.questions.map((q) => [keyOf(q), q]),
  );
  const evidence = new Set(state.historyId.split("|").filter(Boolean));
  const attempts = activeAttempts(state.store.data.attempts)
    .filter((a) => {
      const q = questions.get(`${a.question_id}@${a.question_version}`);
      return (
        (!evidence.size || evidence.has(a.question_id)) &&
        (!state.subject ||
          (q &&
            (schoolGroup(q.subject, q.course) || q.subject) === state.subject))
      );
    })
    .sort((a, b) => b.attempted_at.localeCompare(a.attempted_at));
  const byQuestion = [...Map.groupBy(attempts, (a) => a.question_id).values()];
  const mistakes = byQuestion
    .flatMap((rows) => {
      const missed = rows.filter(
        (a) => a.score !== null && a.score < a.max_points,
      );
      return missed.length
        ? [{ attempt: missed[0], misses: missed.length }]
        : [];
    })
    .sort(
      (a, b) =>
        b.misses - a.misses ||
        b.attempt.attempted_at.localeCompare(a.attempt.attempted_at),
    );
  const answerRow = ({ attempt: a, misses }) => {
    const key = `${a.question_id}@${a.question_version}`;
    const q = questions.get(key);
    return `<details class="review-entry"><summary><span class="review-question"><small>${esc(q?.unit || q?.subject || "演習")} · ${esc(dateLabel(a.attempted_at))}</small><strong>${esc(q?.prompt || "問題文を取得できません")}</strong></span><span class="review-mark">${misses ? `誤答・部分点 ${misses}回` : esc(practiceResultLabel(a))}</span></summary><div class="review-body"><p class="meta">${esc(practiceResultLabel(a))}${q?.source_label ? ` · ${esc(q.source_label)} p.${esc(q.source_page)}` : ""}</p>${a.response ? `<p class="prose">${esc(a.response)}</p>` : ""}<div class="actions">${q?.status === "verified" ? `<button data-action="solve" data-key="${esc(key)}">解き直す</button>` : ""}${q ? `<button class="quiet" data-action="correct" data-id="${esc(a.id)}">採点を訂正</button>` : ""}</div></div></details>`;
  };
  const recent = attempts.slice(0, 8).map((attempt) => answerRow({ attempt }));
  return `${head("学習の記録", "")}<div class="filters">${subjectFilter()}${evidence.size ? '<button data-action="clear-history">問題の絞り込みを解除</button>' : ""}</div>
    <section class="panel"><div class="section-title"><h2>${evidence.size ? "分野の解答記録" : "解き直し候補"}</h2>${!evidence.size && mistakes.length ? "<small>間違えた回数が多い順</small>" : ""}</div>
    ${evidence.size ? recent.join("") || '<p class="meta">該当する記録はありません。</p>' : mistakes.slice(0, 6).map(answerRow).join("") || '<p class="meta">この教科の誤答・部分点の記録はありません。</p>'}
    </section>${!evidence.size && recent.length ? `<section class="panel"><details class="review-recent"><summary>最近の解答（${recent.length}件）</summary>${recent.join("")}</details></section>` : ""}`;
}
function settings() {
  return `${head("設定とデータ", "学習の記録を手元に残し、問題を少しずつ追加しましょう。")}<div class="grid"><section class="panel"><h2>問題を追加する</h2><details><summary>Luna等で問題を作る</summary><p>利用するチャットでモデルを選び、この依頼文と対象資料を指定してください。作成後は原本・解答を照合してJSONを取り込みます。</p><label>問題作成の依頼文<textarea readonly rows="10">${esc(authoringBrief)}</textarea></label><button data-action="authoring-brief">依頼文を保存</button></details><p class="muted">確認済みの問題JSONを選び、内容を確認して取り込みます。既存の問題を直すときは版を増やしてください。</p><div class="callout">${state.store.onDevice ? "このブラウザに保存します。" : "取り込みを実行すると、選んだ問題文・解答・出典IDをSupabaseの本人用領域へ送信します。"}原本ファイルや氏名などの個人情報は含めず、照合済みの問題・解答を使ってください。</div><label>問題JSON<input class="file-input" id="question-file" type="file" accept="application/json,.json"></label><div id="import-preview"></div><div class="actions"><button data-action="sample-json">サンプルJSONを書き出す</button></div></section><div><section class="panel"><h2>テスト記録を追加する</h2><p>確認済み成績のJSONを読み込みます。受験日不明は空欄のまま保存し、分析では「全期間」のみに含めます。</p><label>テスト記録JSON<input id="test-record-file" type="file" accept="application/json,.json"></label><div id="test-import-preview"></div></section><section class="panel"><h2>学習データの保存</h2><p class="muted">問題・解答・学習活動・日次プランをJSONで書き出せます。Vaultへの取り込みにはPythonの import-study コマンドを使います。</p><button class="primary" data-action="export">全記録を書き出す</button><p class="chart-legend" style="margin-top:16px">未同期の記録も含みます。ファイルは個人用の場所に保管してください。書き出しだけでは独立バックアップの検証完了になりません。</p></section><section class="panel"><h2>一日の目安時間</h2><form id="budget-form"><label>目標（分）<input name="budget" type="number" min="1" max="120" value="${state.budget}" required></label><button type="submit" style="margin-top:12px">保存</button></form><p class="chart-legend" style="margin-top:12px">今日のプランは固定です。変更は次の日の作成に使われます。この端末で保持します。</p></section></div></div>`;
}
async function render(focus = false) {
  const { store, tab } = state;
  if (!store) return login();
  const loading = store.ensure(additionalTables[tab] ?? []);
  let loadError = "";
  if (loading) {
    try {
      await loading;
    } catch (error) {
      loadError = error.message;
    }
    if (state.store !== store || state.tab !== tab) return;
  }
  const leavingPractice =
    state.tab !== "practice" && !!app.querySelector(".practice-workspace");
  const prepGroups = new Map(
    [...app.querySelectorAll("[data-prep-group]")].map((el) => [
      el.dataset.prepGroup,
      el.open,
    ]),
  );
  const oldSheet = app.querySelector("[data-worksheet]");
  const openDetails = [
    ...(oldSheet?.querySelectorAll("[data-disclosure][open]") ?? []),
  ].map((el) => el.dataset.disclosure);
  const picturePositions = [
    ...(oldSheet?.querySelectorAll("[data-picture]") ?? []),
  ].map((el) => [
    el.dataset.picture,
    { scroll: el.scrollLeft, zoom: el.classList.contains("is-zoomed") },
  ]);
  const tablePositions = new Map(
    [...(oldSheet?.querySelectorAll("[data-recall-scroll]") ?? [])].map(
      (el) => [el.dataset.recallScroll, el.scrollLeft],
    ),
  );
  const view = {
    dashboard: () => dashboardView(state, { esc, head }),
    today,
    inbox: () => inboxView(state, { esc, head }),
    goals: () => goalsView(state, { esc, head }),
    author: () => authorView({ esc, head }, authoringBrief),
    subjects: exercises,
    memory,
    practice: practiceScreen,
    analysis,
    history,
    test_records,
    settings,
  }[tab];
  const content = loadError
    ? `${head(titles[tab], "")}<section class="panel"><p class="error" role="alert">${esc(loadError)}</p><button data-action="retry-data">読み込みを再試行</button></section>`
    : view();
  recordRoute();
  const status = `<div class="status"><span class="badge ${state.store.pending.length ? "warn" : ""}">${state.store.demo ? "サンプル" : state.store.local ? "端末に保存" : state.store.pending.length ? `未同期 ${state.store.pending.length}件` : "同期済み"}</span>
    ${!state.store.onDevice ? '<button data-action="sync">同期</button>' : ""}<button data-action="logout">${state.store.onDevice ? "入口へ戻る" : "ログアウト"}</button></div>`;
  app.innerHTML = `<div class="shell">${navigation(state.tab)}
    <div class="main-wrap"><header class="top"><div class="breadcrumb"><span>4Study</span><span aria-hidden="true">/</span><strong>${titles[state.tab] || "解く"}</strong></div>
    ${status}</header><main id="main">${content}
    ${state.tab === "settings" && state.store.conflicts.length ? '<div class="panel"><p>別端末と競合した変更が保留されています。</p><button data-action="conflicts">保留した入力を書き出す</button></div>' : ""}
    ${state.tab === "settings" && state.store.local ? '<section class="panel"><h2>端末内に記録を復元</h2><form id="restore-device" class="stack"><label>4Studyの書き出しJSON<input type="file" name="backup" accept="application/json,.json" required></label><label class="check"><input type="checkbox" required>空の端末内領域にこのファイルを復元する</label><button class="primary" type="submit">端末内に復元する</button><p role="alert" class="error"></p></form></section>' : ""}</main></div></div>`;
  document.title = `4Study — ${titles[state.tab] || "問題を解く"}`;
  bindWeekCalendar(app, state);
  for (const el of app.querySelectorAll("[data-prep-group]"))
    if (prepGroups.has(el.dataset.prepGroup))
      el.open = prepGroups.get(el.dataset.prepGroup);
  const currentSheet = app.querySelector("[data-worksheet]");
  if (
    currentSheet &&
    currentSheet.dataset.worksheet === oldSheet?.dataset.worksheet
  ) {
    for (const el of currentSheet.querySelectorAll("[data-disclosure]"))
      el.open = openDetails.includes(el.dataset.disclosure);
    const pictures = new Map(picturePositions);
    for (const frame of currentSheet.querySelectorAll("[data-picture]")) {
      const previous = pictures.get(frame.dataset.picture);
      if (!previous) continue;
      setMemoryZoom(frame, previous.zoom);
      frame.scrollLeft = previous.scroll;
    }
    for (const table of currentSheet.querySelectorAll("[data-recall-scroll]")) {
      table.scrollLeft = tablePositions.get(table.dataset.recallScroll) ?? 0;
    }
  }
  if (focus) {
    document.querySelector("#page-title")?.focus();
    window.scrollTo(0, 0);
  }
  if (leavingPractice) syncPractice(state.store);
}
function consultation(title, text) {
  modal(
    `<h2>${esc(title)}の相談</h2><p>コピーする前に共有する範囲を確認してください。</p><label>共有内容<textarea id="consult-text" rows="10">${esc(text)}</textarea></label><button data-action="consult-copy">コピーする</button>`,
  );
}

function persistPractice(p) {
  const key = p.summary ? null : keyOf(p.q);
  state.store.write(
    "practice",
    key
      ? {
          key,
          from: p.from,
          queue: p.queue,
          drafts: [...p.drafts],
          results: [...p.results],
          last: p.last,
        }
      : null,
  );
}

const practiceSyncs = new WeakMap();
function syncPractice(store) {
  if (store.onDevice || !store.pending.length || practiceSyncs.has(store))
    return;
  const sync = store
    .flush()
    .catch((error) => {
      if (state.store === store) notice(error.message);
    })
    .finally(() => {
      practiceSyncs.delete(store);
      if (state.store !== store) return;
      const status = app.querySelector(".status .badge");
      if (!status) return;
      const pending = store.pending.length;
      status.classList.toggle("warn", !!pending);
      status.textContent = pending ? `未同期 ${pending}件` : "同期済み";
    });
  practiceSyncs.set(store, sync);
}

let feedbackAudio;
function playFeedback(correct) {
  try {
    feedbackAudio ??= new AudioContext();
    const audio = feedbackAudio;
    const play = () => {
      const start = audio.currentTime;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.connect(gain).connect(audio.destination);
      oscillator.frequency.setValueAtTime(correct ? 523 : 330, start);
      oscillator.frequency.setValueAtTime(correct ? 784 : 247, start + 0.08);
      gain.gain.setValueAtTime(0.07, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.19);
      oscillator.start(start);
      oscillator.stop(start + 0.2);
    };
    if (audio.state === "running") play();
    else
      void audio
        .resume()
        .then(play)
        .catch(() => {});
  } catch {
    // The textual and visual result is also available on browsers without audio.
  }
}

function rememberDraft() {
  if (state.tab !== "practice") return;
  const p = state.practice;
  const form = document.querySelector("main #attempt-form");
  if (!form || !p || p.results.has(keyOf(p.q))) return;
  const values = [...form.elements]
    .filter((el) => el.name)
    .map((el) => ({
      name: el.name,
      value: el.value,
      checked: el.checked,
      type: el.type,
    }));
  p.drafts.set(keyOf(p.q), {
    values,
    revealed: form.querySelector("#grading")?.hidden === false,
    started: p.started,
    attemptId: p.attemptId,
  });
  persistPractice(p);
}

function revealAttempt(form) {
  form.querySelector("#grading").hidden = false;
  form.querySelector("[data-action=reveal]").hidden = true;
  form.classList.add("is-grading");
}

function restorePracticeDraft() {
  const p = state.practice;
  const nav = document.querySelector(".question-navigator");
  const current = nav?.querySelector('[aria-current="step"]');
  if (current && nav.scrollWidth > nav.clientWidth)
    nav.scrollLeft +=
      current.getBoundingClientRect().left -
      nav.getBoundingClientRect().left -
      (nav.clientWidth - current.offsetWidth) / 2;
  const form = document.querySelector("main #attempt-form");
  const draft = p?.drafts.get(keyOf(p.q));
  if (!form || !draft) return;
  for (const entry of draft.values) {
    const fields = [...form.elements].filter(
      (el) => el.name === entry.name && el.type === entry.type,
    );
    for (const field of fields) {
      if (field.type === "radio" || field.type === "checkbox") {
        if (field.value === entry.value) field.checked = entry.checked;
      } else field.value = entry.value;
    }
  }
  restoreWordOrder(form);
  if (draft.revealed && form.querySelector("#grading")) revealAttempt(form);
}
function modal(html) {
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "演習と学習記録");
  dialog.innerHTML = `<div class="dialog-content"><div class="dialog-top"><span class="badge">学習の時間</span><button type="button" data-action="close" aria-label="閉じる">閉じる</button></div>${html}</div>`;
  dialog.addEventListener("close", () => {
    dialog.remove();
    state.modal = null;
  });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
function attemptContextFields(old = null) {
  return `<label>解くときの自信<select name="confidence"><option value="unknown">未回答</option><option value="sure" ${old?.confidence === "sure" ? "selected" : ""}>自信あり</option><option value="unsure" ${old?.confidence === "unsure" ? "selected" : ""}>不安がある</option></select></label><label class="check"><input type="checkbox" name="hint" ${old?.hint ? "checked" : ""}>解答前にヒントを使った</label>`;
}

function gradeFields(q, old = null) {
  return `<div class="two"><label>獲得点 / ${q.max_points}点<input name="score" type="number" min="0" max="${q.max_points}" step="any" value="${old?.score ?? ""}" placeholder="空欄なら未採点"></label><label>採点方法<select name="grading"><option value="self" ${old?.grading === "self" ? "selected" : ""}>自己採点</option><option value="school" ${old?.grading === "school" ? "selected" : ""}>学校採点</option></select></label></div>${attemptContextFields(old)}`;
}
async function solve(key, old = null, unitQueue = null) {
  const q = state.store.data.questions.find(
    (q) => keyOf(q) === key && q.status === "verified",
  );
  if (!q) throw new Error("確認済みの問題が見つかりません。");
  const store = state.store;
  await preparePracticeQuestion(q);
  if (state.store !== store) return;
  if (!old) {
    const continuing = state.tab === "practice" && !unitQueue;
    if (continuing) rememberDraft();
    const previous = state.resumePractice
      ? state.store.privateValue("practice", null)
      : null;
    const from =
      state.tab === "practice"
        ? state.practice.from
        : previous
          ? previous.from
          : state.tab;
    const queue = continuing
      ? state.practice.queue
      : previous
        ? previous.queue.filter((key) =>
            state.store.data.questions.some(
              (q) => keyOf(q) === key && q.status === "verified",
            ),
          )
        : (unitQueue ??
          (from === "today" && state.store.demo && !state.usePlanner
            ? state.store.data.daily_sets
                .find((p) => p.day === jstDay())
                .items.map((i) => `${i.question_id}@${i.question_version}`)
            : from === "today"
              ? (planContext(state).saved?.payload.items ?? [])
                  .map((i) => i.question)
                  .filter(Boolean)
              : from === "history"
                ? [key]
                : exerciseContext().rows.map(({ q }) => keyOf(q))));
    const completed =
      !continuing && !unitQueue && !previous && from === "today"
        ? new Set(
            activeAttempts(state.store.data.attempts)
              .filter((a) => jstDay(new Date(a.attempted_at)) === jstDay())
              .map((a) => `${a.question_id}@${a.question_version}`),
          )
        : new Set();
    const available = new Set([
      ...queue.filter((key) => !completed.has(key)),
      key,
    ]);
    const drafts = continuing
      ? state.practice.drafts
      : new Map((previous?.drafts ?? []).filter(([key]) => available.has(key)));
    const results = continuing
      ? state.practice.results
      : new Map(
          (previous?.results ?? []).filter(([key]) => available.has(key)),
        );
    let last = continuing ? state.practice.last : previous?.last;
    if (previous) {
      const attempts = new Set(state.store.data.attempts.map(({ id }) => id));
      for (const [resultKey, attemptId] of results)
        if (!attempts.has(attemptId)) results.delete(resultKey);
      for (const [draftKey, draft] of drafts) {
        if (!attempts.has(draft.attemptId)) continue;
        results.set(draftKey, draft.attemptId);
        drafts.delete(draftKey);
        last = draftKey;
      }
    }
    const current = key;
    const draft = drafts.get(current);
    state.practiceDrafts = drafts;
    state.resumePractice = false;
    state.practice = {
      q,
      started: draft?.started ?? Date.now(),
      attemptId: draft?.attemptId ?? crypto.randomUUID(),
      from,
      queue: [...available],
      drafts,
      results,
      last,
      summary: false,
    };
    state.tab = "practice";
    await render(true);
    restorePracticeDraft();
    rememberDraft();
    if (state.practice.summary || state.practice.results.has(current))
      persistPractice(state.practice);
    return;
  }
  state.modal = { q, old, started: Date.now() };
  const dialog = modal(attemptForm(q, old));
  if (old) {
    dialog.querySelector("#grading").hidden = false;
    dialog.querySelector("[data-action=reveal]").hidden = true;
  }
}
function practiceProblem(q) {
  return `<p class="problem prose">${esc(practicePresentation(q).prompt)}</p>`;
}

function practiceContext(q, reviewing = false) {
  const source = q.context_ref
    ? state.store.data.questions.find(
        (candidate) =>
          keyOf(candidate) === q.context_ref && candidate.status === "verified",
      )
    : practicePresentation(q);
  const context = source?.shared_context;
  const figure = safeStudyImage(context?.figure);
  const cropped =
    figure && context?.crops?.length
      ? context.crops
          .map((crop) =>
            cropFigure(context.figure, crop, context.alt || "原本の図表", esc),
          )
          .join("")
      : "";
  if (!context?.text && !figure) return "";
  let contextText = esc(context.text);
  for (const phrase of winningUnderlines[source.id] ?? []) {
    const literal = esc(phrase);
    contextText = contextText.replace(literal, `<u>${literal}</u>`);
  }
  const content = `${context.text ? `<p class="prose">${contextText}</p>` : ""}${figure ? `${cropped || `<img src="${esc(context.figure)}" alt="${esc(context.alt || "共通図表")}">`}${context.figure.startsWith("study/worksheets/") ? `<p><a href="${esc(context.figure)}" target="_blank" rel="noopener noreferrer">原本画像を拡大して開く</a></p>` : ""}` : ""}<p class="meta">${esc(source.source_label)} · p.${esc(source.source_page)}</p>`;
  return reviewing
    ? `<section class="shared-context" aria-label="共通本文・図表">${content}</section>`
    : `<details class="shared-context" open><summary>共通本文・図表</summary>${content}</details>`;
}

function attemptForm(q, old = null) {
  const choices = old ? [] : practiceChoices(q);
  const automatic = !old && objectiveAnswer(q);
  const words = automatic?.words;
  const choiceLegend =
    q.shared_context?.choice_texts && q.prompt.includes("【　】")
      ? "【　】に入る答えを1つ選んでください"
      : "答えを1つ選んでください";
  const response = words
    ? wordOrderFields(words, esc)
    : choices.length
      ? `<fieldset class="choice-list"><legend>${choiceLegend}</legend>${choices.map((choice, i) => `<label class="choice"><input type="radio" name="response" value="${esc(choice.id)}" required><span>${q.shared_context?.choice_texts ? "" : `${i + 1}. `}${esc(choice.text)}</span></label>`).join("")}</fieldset>`
      : q.answer_format === "short" && !old
        ? `<label>答え<input name="response" maxlength="200" required></label>`
        : `<label>自分の回答・途中式<textarea name="response" maxlength="20000" placeholder="紙で解いた場合はメモだけでも構いません。">${esc(old?.response || "")}</textarea></label>`;
  const controls = automatic
    ? `<button class="primary" type="submit" ${words ? "disabled" : ""}>回答する</button>`
    : `<button type="button" class="primary" data-action="reveal">解答・解説を確認する</button><div id="grading" hidden>${practiceExplanation(q)}<div class="stack">${gradeFields(q, old)}<button class="primary" type="submit">${old ? "訂正を記録する" : "結果を記録する"}</button></div></div>`;
  return `<h2>${esc(q.subject)} / ${esc(q.unit)}</h2>${old ? '<p class="meta">採点訂正</p>' : ""}${practiceProblem(q)}${practiceContext(q)}<form id="attempt-form" class="stack">${response}${controls}<p class="error" role="alert" id="attempt-error"></p></form>`;
}

function practiceExplanation(q, attempt = null) {
  const answer = objectiveAnswer(q)?.label ?? q.answer;
  return `<div class="answer-block"><dl class="answer-pair">${attempt?.response ? `<div><dt>あなたの回答</dt><dd>${esc(attempt.response)}</dd></div>` : ""}<div><dt>正答</dt><dd class="answer">${esc(answer)}</dd></div></dl><h3>解説</h3><p class="prose">${esc(practicePresentation(q).explanation || "解説は未登録です。")}</p><p class="meta">${esc(q.source_label)} · p.${esc(q.source_page)}${q.source_question ? ` · 問${esc(q.source_question)}` : ""}</p></div>`;
}

function practiceResultLabel(a) {
  if (a.score === null) return "未採点";
  const outcome =
    a.score === a.max_points ? "正解" : a.score === 0 ? "不正解" : "部分点";
  return `${outcome} · ${a.score}/${a.max_points}点`;
}

function practiceResultDetails(q, attempt, label) {
  return `<details class="practice-feedback"><summary>${label} · ${practiceResultLabel(attempt)}<span>解説</span></summary>${practiceProblem(q)}${practiceContext(q, true)}${practiceExplanation(q, attempt)}</details>`;
}

function nextPracticeKey(p) {
  const next = p.queue.indexOf(keyOf(p.q)) + 1;
  return [...p.queue.slice(next), ...p.queue.slice(0, next)].find(
    (key) => !p.results.has(key),
  );
}

function missedPracticeKeys(p) {
  const missed = new Set(
    activeAttempts(state.store.data.attempts)
      .filter(isPracticeMistake)
      .map(({ id }) => id),
  );
  return p.queue.filter((key) => missed.has(p.results.get(key)));
}

function practiceScreen() {
  const p = state.practice;
  const current = keyOf(p.q);
  const pos = p.queue.indexOf(current);
  const questions = new Map(
    state.store.data.questions.map((q) => [keyOf(q), q]),
  );
  const attempts = new Map(state.store.data.attempts.map((a) => [a.id, a]));
  const resultFor = (key) => attempts.get(p.results.get(key));
  const nav = `<nav class="question-navigator" aria-label="問題番号">${p.queue.map((key, i) => `<button data-action="solve" data-key="${esc(key)}" ${key === current && !p.summary ? 'aria-current="step"' : ""} ${p.results.has(key) ? 'class="is-recorded"' : ""}>${i + 1}${p.results.has(key) ? '<span class="sr-text"> 記録済み</span>' : ""}</button>`).join("")}</nav>`;
  const result = resultFor(current);
  const title = p.summary ? "演習結果" : "問題を解く";
  const progress = p.summary
    ? `${p.results.size} / ${p.queue.length}問を記録`
    : `${p.from === "today" ? "今日の問題" : "教科別の演習"} ・ ${pos + 1} / ${p.queue.length}問`;
  let content;
  if (p.summary) {
    const results = p.queue.flatMap((key, index) => {
      const attempt = resultFor(key);
      const q = questions.get(key);
      return attempt && q ? [{ attempt, q, number: index + 1 }] : [];
    });
    const correct = results.filter(
      ({ attempt }) => attempt.score === attempt.max_points,
    ).length;
    const ungraded = results.filter(
      ({ attempt }) => attempt.score === null,
    ).length;
    const missed = missedPracticeKeys(p).length;
    content = `<h2>今回の結果</h2><p>正解 ${correct} / ${results.length - ungraded}問${ungraded ? ` ・ 未採点 ${ungraded}問` : ""}</p>${missed ? `<div class="actions"><button class="primary" data-action="practice-retry-set">間違えた問題を解き直す（${missed}問）</button></div>` : ""}${results.map(({ attempt, q, number }) => practiceResultDetails(q, attempt, `問${number}`)).join("")}`;
  } else if (result) {
    const outcome =
      result.score === null
        ? "ungraded"
        : result.score === result.max_points
          ? "correct"
          : result.score === 0
            ? "incorrect"
            : "partial";
    const next = nextPracticeKey(p);
    content = `<div class="practice-verdict" data-outcome="${outcome}"><h2 id="practice-verdict" tabindex="-1">${practiceResultLabel(result)}</h2><button class="primary" data-action="${next ? "practice-next" : "practice-summary"}">${next ? "次の問題へ" : "演習結果へ"}</button></div>${practiceExplanation(p.q, result)}<details class="practice-feedback"><summary>問題・図表を見る</summary>${practiceProblem(p.q)}${practiceContext(p.q, true)}</details><div class="actions"><button data-action="practice-retry">この問題をもう一度</button>${recallableKeys(state.store.data).has(current) ? `<button data-action="memorize" data-key="${esc(current)}">この問題を覚える</button>` : ""}</div>`;
  } else {
    content = attemptForm(p.q);
  }
  return `${head(title, progress)}<div class="practice-workspace"><div class="practice-toolbar"><button data-action="practice-back">一覧に戻る</button>${nav}<label class="practice-sound"><input id="practice-sound" type="checkbox" ${state.store.privateValue("feedback-sound", true) ? "checked" : ""}>効果音</label></div><section class="panel practice-sheet">${content}</section></div>`;
}
function download(value, filename) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
let importRows = null;
let testImportInput = null;
let sheetImport = null;
function resetMemory() {
  state.memoryOpen.clear();
  state.memoryActive = "";
}

function setMemoryZoom(frame, zoom) {
  frame.classList.toggle("is-zoomed", zoom);
  const button = frame.nextElementSibling.querySelector("button");
  button.setAttribute("aria-pressed", zoom);
  button.textContent = zoom ? "図を元の大きさに戻す" : "穴埋め図を拡大";
}

async function selectMemoryUnit(index, focusSelector) {
  state.memoryUnit = index;
  state.memoryActive = "";
  await render();
  const target = document.querySelector(focusSelector);
  target?.focus({ preventScroll: true });
  document
    .querySelector(`#memory-range-${index} .recall-unit-head`)
    ?.scrollIntoView({ block: "start" });
}

async function selectCatalogWorksheet(id) {
  const store = state.store;
  await openCatalogWorksheet(store, id);
  if (state.store !== store) return;
  resetMemory();
  state.onlyMarked = false;
  state.memorySheet = id;
  state.libraryOpen.memory.clear();
  state.memoryUnit = 0;
  state.tab = "memory";
}
async function startLibraryExercise(material) {
  const store = state.store;
  const { rows, previews, byKey } = exerciseContext();
  const keys = rows
    .map(({ q }) => keyOf(q))
    .filter((key) => !material || byKey.get(key).materials === material);
  const offered = [...previews].filter(([id]) => !material || material === id);
  if (offered.length) {
    const packs = await Promise.all(
      offered.map(([id]) => loadCatalogWorksheet(id)),
    );
    if (state.store !== store) return;
    const all = new Map(
      packs.flatMap(({ questions }) => questions.map((q) => [keyOf(q), q])),
    );
    const missing = offered.flatMap(([, preview]) => preview.keys);
    const imported = new Map();
    for (const key of missing) {
      const q = all.get(key);
      if (!q || q.status !== "verified" || q.answer_format === "memory")
        throw new Error("選択した公開演習を読み込めませんでした。");
      if (q.context_ref && all.has(q.context_ref))
        imported.set(q.context_ref, all.get(q.context_ref));
      imported.set(key, q);
    }
    await store.importQuestions([...imported.values()]);
    if (state.store !== store) return;
    keys.push(...missing);
  }
  if (keys.length) await solve(keys[0], null, keys);
}
function changeLibrarySelection(change) {
  const isMemory = state.tab === "memory";
  const field = isMemory ? "memoryFilters" : "exerciseFilters";
  const entries = isMemory ? memoryItems() : exerciseItems();
  state[field] = change(entries, state[field]);
  if (isMemory) {
    state.memoryUnit = 0;
    state.onlyMarked = false;
    resetMemory();
  }
}
async function renderLibraryFocus(selector) {
  const scroll = [...app.querySelectorAll("[data-library-facet]")].map(
    (group) => [
      group.dataset.libraryFacet,
      group.querySelector(".library-options")?.scrollTop,
    ],
  );
  await render();
  for (const [group, top] of scroll) {
    const options = app.querySelector(
      `[data-library-facet="${group}"] .library-options`,
    );
    if (options && top) options.scrollTop = top;
  }
  app.querySelector(selector)?.focus({ preventScroll: true });
}
function recallRow(item, previous = null) {
  return {
    id: crypto.randomUUID(),
    question_id: item.q.id,
    question_version: item.q.version,
    blank_id: item.b.id,
    occurred_at: new Date().toISOString(),
    session_id: state.recallSession,
    result: previous ? "undo" : "wrong",
    supersedes: previous?.id ?? null,
  };
}
async function saveRecalls(rows) {
  if (!rows.length) return;
  try {
    await state.store.recordBatch("recall_events", rows);
    notice("暗記の記録を保存しました。");
  } catch (e) {
    if (
      !rows.every((row) =>
        state.store.data.recall_events.some((r) => r.id === row.id),
      )
    ) {
      await render();
      throw e;
    }
    notice(e.message);
  }
}
const sessionEvent = (item) =>
  activeSessionEvent(
    state.store.data.recall_events,
    state.recallSession,
    item.q,
    item.b.id,
  );
async function refreshClassroom(manual = null) {
  try {
    state.classroom = await state.store.classroomStatus(manual);
  } catch (e) {
    if (manual !== null) notice(e.message);
  }
}
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const menu = app.querySelector('.menu-toggle[aria-expanded="true"]');
  if (!menu) return;
  menu.setAttribute("aria-expanded", "false");
  menu.focus();
});
document.addEventListener("click", async (event) => {
  const word = event.target.closest(
    ".word-order button[data-word-index], .word-order button[data-word-remove], .word-order button[data-word-reset]",
  );
  if (word) {
    if (state.busy || word.disabled) return;
    try {
      changeWordOrder(word);
      rememberDraft();
    } catch (error) {
      notice(error.message);
    }
    return;
  }
  const jump = event.target.closest('a[href^="#"]');
  if (jump) {
    const target = document.getElementById(jump.getAttribute("href").slice(1));
    if (target) {
      event.preventDefault();
      for (
        let detail = target.closest("details");
        detail;
        detail = detail.parentElement.closest("details")
      )
        detail.open = true;
      if (
        !target.hasAttribute("tabindex") &&
        !target.matches("button, input, select, summary, a[href]")
      )
        target.tabIndex = -1;
      target.scrollIntoView({
        block: jump.classList.contains("skip") ? "start" : "center",
      });
      target.focus({ preventScroll: true });
    }
    return;
  }
  const button = event.target.closest("button[data-action], a[data-action]");
  if (button?.tagName === "A") {
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    )
      return;
    event.preventDefault();
  }
  if (!button || state.busy) return;
  const action = button.dataset.action;
  try {
    state.busy = true;
    button.disabled = true;
    if (action === "menu") {
      button.setAttribute(
        "aria-expanded",
        String(button.getAttribute("aria-expanded") !== "true"),
      );
    } else if (action === "authoring-brief") {
      const url = URL.createObjectURL(
        new Blob([authoringBrief], { type: "text/plain;charset=utf-8" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "4Study-question-request.txt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else if (action === "demo") await enter();
    else if (action === "local") await enter(null, true);
    else if (action === "open-todos") {
      state.tab = "goals";
      await render(true);
      const target = document.querySelector("#preparation");
      target.tabIndex = -1;
      target.focus();
    } else if (action === "radar-mode") {
      state.radarMode = button.dataset.mode;
      await render();
      document.querySelector(`[data-mode="${state.radarMode}"]`)?.focus();
    } else if (action === "more-tests") {
      state.testLimit += 12;
      await render();
      document
        .querySelectorAll(".exam-group")
        [state.testLimit - 12]?.querySelector("summary")
        ?.focus();
    } else if (action === "tab") {
      rememberDraft();
      if (button.dataset.tab === "today") state.planView = "today";
      if (button.dataset.tab === "inbox") await refreshClassroom();
      if (button.dataset.tab === "memory" && state.tab !== "memory")
        resetMemory();
      state.tab = button.dataset.tab;
      state.historyId = "";
      await render(true);
    } else if (action === "plan-view") {
      state.tab = "today";
      state.usePlanner = true;
      state.planView = button.dataset.view;
      state.planDraft = null;
      state.planWeekOffset = Number(button.dataset.weekOffset || 0);
      state.availabilityDay = button.dataset.day || "";
      state.availabilityOpen = Boolean(button.dataset.day);
      if (
        state.planView !== "today" &&
        state.store.data.study_records.some(
          (row) =>
            row.kind === "calendar" && row.record_key === "classroom-config",
        )
      )
        await refreshClassroom(false);
      await render(true);
      if (state.availabilityOpen)
        document.getElementById("availability-day")?.focus();
    } else if (action === "calendar-jump") {
      const offset = Number(button.dataset.offset);
      if (!Number.isSafeInteger(offset) || Math.abs(offset) > 5200) return;
      if (state.tab === "dashboard") state.dashboardWeekOffset = offset;
      else state.planWeekOffset = offset;
      state.planDraft = null;
      await render();
      app
        .querySelector(
          `[data-action="calendar-jump"][data-direction="${button.dataset.direction}"]`,
        )
        ?.focus({ preventScroll: true });
    } else if (action === "plan-edit" || action === "plan-cancel") {
      const context = planContext(state);
      state.planDraft =
        action === "plan-edit"
          ? {
              key: context.key,
              base: context.saved?.revision ?? 0,
              value: proposePlan(state.store.data, context),
            }
          : null;
      await render();
    } else if (action === "classroom-refresh") {
      await refreshClassroom(true);
      await render();
    } else if (
      ["classroom-adopt", "classroom-exclude", "classroom-restore"].includes(
        action,
      )
    ) {
      await classroomAction(action, button.dataset.id, state.store);
      await render();
    } else if (action === "goal-edit" || action === "goal-child") {
      state.goalEdit = action === "goal-edit" ? button.dataset.id : "";
      state.goalParent = action === "goal-child" ? button.dataset.id : "";
      await render();
      document.querySelector("#goal-form [name=title]")?.focus();
    } else if (action === "goal-prep") {
      state.prepGoal = button.dataset.id;
      await render();
      document.querySelector("#prep-form [name=title]")?.focus();
    } else if (action === "consult") {
      if (button.dataset.topic === "week") {
        const c = planContext(state);
        const plan = c.saved?.payload ?? proposePlan(state.store.data, c);
        const safeItems = plan.items.map(
          (i) =>
            `${i.day} · ${i.task ? "提出課題" : i.goal ? "中期目標" : "復習"} ${i.minutes}分${i.due ? ` · 締切 ${i.due}` : ""}`,
        );
        consultation(
          "週次計画",
          `週 ${c.start}\n確定版 ${c.saved?.revision ?? "未確定"}\n使える時間 ${Object.values(c.budgets).reduce((a, b) => a + b, 0)}分\n${safeItems.join("\n")}\n優先したいこと `,
        );
      } else {
        const rows = schoolSummary(state.store.data, {
          source: state.analysisSource,
          group: state.schoolGroup,
          course: state.schoolCourse,
          days: state.days,
        });
        consultation(
          "学習分析",
          `${state.schoolGroup} · ${state.analysisSource === "tests" ? "学校テスト" : "演習"}\n期間 ${state.days ? `直近${state.days}日` : "全期間"}\n${rows.map((r, i) => `分野${i + 1} ${r.score}/${r.max}点 · ${r.count}件`).join("\n")}\n相談したい分野 `,
        );
      }
    } else if (action === "consult-copy") {
      await navigator.clipboard.writeText(
        document.querySelector("#consult-text").value,
      );
      notice("確認した内容をコピーしました。");
    } else if (action === "conflicts") {
      download(state.store.conflicts, "4Study-conflicts.json");
    } else if (action === "sheet-import") {
      if (!sheetImport || !document.querySelector("#sheet-consent").checked)
        throw new Error("暗記シートの内容と保存先を確認してください。");
      if (sheetImport.questions.length)
        await state.store.importQuestions(sheetImport.questions);
      const { id, ...payload } = sheetImport.sheet;
      await state.store.saveStudy("sheet", id, payload);
      sheetImport = null;
      await render();
      notice("暗記シートを登録しました。");
    } else if (action === "library-solve") {
      await startLibraryExercise(button.dataset.material);
    } else if (action === "library-mistakes") {
      state.practiceMode =
        state.practiceMode === "mistakes" ? "all" : "mistakes";
      await renderLibraryFocus('[data-action="library-mistakes"]');
    } else if (action === "worksheet-update") {
      await selectCatalogWorksheet(button.dataset.key);
      await render();
    } else if (action === "library-all") {
      const { group } = button.dataset;
      changeLibrarySelection((entries, selection) => {
        updateLibrarySelection(entries, selection, group, null);
        return selection;
      });
      await renderLibraryFocus(
        `[data-library-facet="${group}"] [data-action="library-all"]`,
      );
    } else if (action === "library-clear" || action === "library-scope") {
      const scope = examScopes(
        state.tab === "memory" ? memoryItems() : exerciseItems(),
      ).find(({ key }) => key === button.dataset.scope);
      if (
        scope &&
        state.tab === "memory" &&
        worksheetCatalog.some(({ id }) => id === scope.material)
      )
        await selectCatalogWorksheet(scope.material);
      changeLibrarySelection((entries) =>
        scope ? chooseExamScope(entries, scope) : librarySelection(),
      );
      if (scope && state.tab === "subjects") {
        state.exactOnly = false;
        state.originalResult = "";
        state.practiceMode = "all";
      }
      await renderLibraryFocus(
        scope
          ? `[data-scope="${CSS.escape(scope.key)}"]`
          : '[data-library-group="filters"] > summary',
      );
    } else if (action === "resume-practice") {
      const previous = state.store.privateValue("practice", null);
      if (previous) {
        state.resumePractice = true;
        await solve(previous.key);
      }
    } else if (action === "school-evidence") {
      if (button.dataset.level === "overall") {
        state.schoolGroup = button.dataset.label;
        state.schoolCourse = "";
        await render();
      } else if (state.analysisSource === "tests") {
        state.tab = "test_records";
        await render(true);
      } else {
        const g = schoolSummary(state.store.data, {
          group: state.schoolGroup,
          course: state.schoolCourse,
          days: state.days,
          source: "practice",
        }).find((g) => g.label === button.dataset.label);
        if (!g?.evidence.length)
          throw new Error("この分野にはまだ採点記録がありません。");
        state.historyId = g.evidence.map((a) => a.question_id).join("|");
        state.subject = "";
        state.tab = "history";
        await render(true);
      }
    } else if (action === "test-new" || action === "test-correct") {
      state.testOld =
        action === "test-correct"
          ? state.store.data.test_results.find(
              (t) => t.id === button.dataset.id,
            )
          : null;
      modal(testDialog(state.testOld, { esc }));
    } else if (action === "logout") {
      if (!state.store.onDevice) {
        const { error } = await client.auth.signOut();
        if (error)
          throw new Error("ログアウトできません。接続を確認してください。");
      }
      state.generation++;
      state.subject = "";
      state.exactOnly = false;
      state.practiceDrafts.clear();
      login();
    } else if (action === "memory-practice") {
      const sheet = sheetData(state.store.data, state);
      const unit = memoryScope(memoryUnits(sheet), state.memoryUnit);
      const queue = unitPracticeKeys(unit, state.store.data.questions);
      if (!queue.length)
        throw new Error("この単元の演習問題が見つかりません。");
      await solve(queue[0], null, queue);
    } else if (action === "solve") await solve(button.dataset.key);
    else if (action === "practice-retry") {
      const key = keyOf(state.practice.q);
      state.practice.results.delete(key);
      await solve(key);
    } else if (action === "practice-next") {
      const next = nextPracticeKey(state.practice);
      if (next) await solve(next);
    } else if (action === "practice-retry-set") {
      const queue = missedPracticeKeys(state.practice);
      if (queue.length) await solve(queue[0], null, queue);
    } else if (action === "practice-summary") {
      state.practice.summary = true;
      persistPractice(state.practice);
      await render(true);
      syncPractice(state.store);
    } else if (action === "practice-back") {
      rememberDraft();
      state.tab = state.practice.from;
      state.practice = null;
      await render(true);
    } else if (action === "memorize") {
      const key = button.dataset.key;
      state.memoryFilters = librarySelection();
      state.onlyMarked = false;
      const { sheets } = sheetData(state.store.data, state);
      const hasQuestion = ({ items }) =>
        items.some((item) => keyOf(item.q) === key);
      const target = sheets.find(([, sheet]) =>
        sheet.sections.some(hasQuestion),
      );
      if (!target) throw new Error("確認済みの暗記項目が見つかりません。");
      const [sheetId, sheet] = target;
      state.memorySheet = sheetId;
      state.libraryOpen.memory.clear();
      const targetUnit = memoryUnits({
        key: sheetId,
        sheet,
        visible: sheet.sections,
      }).find((unit) => unit.panes.some(hasQuestion));
      state.memoryUnit = targetUnit?.index ?? 0;
      resetMemory();
      state.tab = "memory";
      state.practice = null;
      await render(true);
      document
        .querySelector(`[data-memory-key="${CSS.escape(key)}"]`)
        ?.scrollIntoView({ block: "start" });
    } else if (action === "memory-unit") {
      const index = Number(button.dataset.unit);
      await selectMemoryUnit(
        index,
        button.closest(".recall-range-navigation")
          ? ".recall-unit-head h3"
          : `.recall-index [data-unit="${index}"]`,
      );
    } else if (action === "memory-mode") {
      state.onlyMarked = button.dataset.marked === "true";
      resetMemory();
      await render();
      document
        .querySelector(`[data-action="memory-mode"][aria-pressed="true"]`)
        ?.focus({ preventScroll: true });
    } else if (action === "memory-zoom") {
      const frame = document.getElementById(
        button.getAttribute("aria-controls"),
      );
      setMemoryZoom(frame, !frame.classList.contains("is-zoomed"));
    } else if (action === "memory-paper-dialog") {
      document.querySelector("#recall-paper-dialog").showModal();
    } else if (action === "memory-finish") {
      document.querySelector("#recall-finish-dialog").showModal();
    } else if (
      [
        "hide-answers",
        "memory-show",
        "memory-new",
        "memory-close",
        "flip-blank",
        "memory-choice",
        "memory-plus",
        "memory-minus",
      ].includes(action)
    ) {
      const sheet = sheetData(state.store.data, state);
      const units = memoryUnits(sheet);
      const items = state.onlyMarked
        ? markedMemoryUnits(
            units,
            (item) =>
              mistakeCount(state.store.data.recall_events, item.q, item.b.id) >=
              state.minimumMistakes,
          ).flatMap(memoryUnitItems)
        : memoryUnitItems(memoryScope(units, state.memoryUnit));
      let focusNumber = state.memoryActive;
      let focusOccurrence = 0;
      if (action === "hide-answers") {
        for (const item of items) state.memoryOpen.delete(String(item.number));
        state.memoryActive = "";
      }
      if (action === "memory-new") {
        resetMemory();
        state.memorySeen.clear();
        state.recallSession = crypto.randomUUID();
        state.store.write("recall-session", state.recallSession);
        notice("新しい復習を始めました。");
      }
      if (action === "memory-show") {
        for (const item of items) {
          state.memoryOpen.add(String(item.number));
          state.memorySeen.add(`${sheet.key}:${item.number}`);
        }
        state.memoryActive = "";
      }
      if (action === "memory-close") state.memoryActive = "";
      if (action === "flip-blank") {
        focusNumber = button.dataset.number;
        focusOccurrence = [
          ...document.querySelectorAll(`[data-number="${focusNumber}"]`),
        ].indexOf(button);
        if (state.memoryOpen.has(focusNumber)) {
          state.memoryOpen.delete(focusNumber);
          if (state.memoryActive === focusNumber) state.memoryActive = "";
        } else if (
          recallChoices(
            sheet,
            items.find((item) => String(item.number) === focusNumber),
            state.store.data.questions,
          ).length
        ) {
          state.memoryActive =
            state.memoryActive === focusNumber ? "" : focusNumber;
          state.memoryChoice = null;
        } else {
          state.memoryOpen.add(focusNumber);
          state.memorySeen.add(`${sheet.key}:${focusNumber}`);
          state.memoryActive = focusNumber;
        }
      }
      if (action === "memory-choice") {
        focusNumber = button.dataset.questionNumber ?? state.memoryActive;
        const item = items.find((i) => String(i.number) === focusNumber);
        const choice = recallChoices(sheet, item, state.store.data.questions)[
          Number(button.dataset.option)
        ];
        if (!choice || state.memoryOpen.has(focusNumber)) return;
        const correct = choice.text === item.b.answer;
        if (!correct && !sessionEvent(item))
          await saveRecalls([recallRow(item)]);
        state.memoryActive = focusNumber;
        state.memoryChoice = correct;
        state.memoryOpen.add(focusNumber);
        state.memorySeen.add(`${sheet.key}:${focusNumber}`);
      }
      if (action === "memory-plus" || action === "memory-minus") {
        const item = items.find((i) => String(i.number) === state.memoryActive);
        if (!item) return;
        const previous = sessionEvent(item);
        if (action === "memory-minus" && previous)
          await saveRecalls([recallRow(item, previous)]);
        if (action === "memory-plus" && !previous)
          await saveRecalls([recallRow(item)]);
      }
      await render();
      const choiceFocus =
        action === "flip-blank"
          ? (document.querySelector(
              `[data-question-number="${focusNumber}"]`,
            ) ??
            (focusNumber === state.memoryActive
              ? document.querySelector(".recall-options button")
              : null))
          : ["memory-choice", "memory-minus"].includes(action)
            ? document.querySelector('.recall-choice-feedback [role="status"]')
            : null;
      if (choiceFocus) {
        choiceFocus.focus();
        return;
      }
      const focus = ["flip-blank", "memory-close"].includes(action)
        ? document.querySelectorAll(`[data-number="${focusNumber}"]`)[
            focusOccurrence
          ]
        : document.querySelector(
            '[data-action="' + action + '"]:not(:disabled)',
          );
      (
        focus ??
        document.querySelector(".memory-record button:not(:disabled)") ??
        document.querySelector(".recall-footer button")
      )?.focus({ preventScroll: true });
    } else if (action === "close") button.closest("dialog").close();
    else if (action === "reveal") {
      const form = button.closest("form");
      if (!form.reportValidity()) return;
      revealAttempt(form);
      rememberDraft();
      form.elements.score.focus();
    } else if (action === "retry-data") await render(true);
    else if (action === "sync") {
      try {
        await state.store.flush();
        await state.store.refresh();
      } catch (error) {
        rememberDraft();
        await render();
        if (state.tab === "practice") restorePracticeDraft();
        throw error;
      }
      if (state.store.demo) await state.store.plan(jstDay(), state.budget);
      rememberDraft();
      await render();
      if (state.tab === "practice") restorePracticeDraft();
      notice("記録を同期しました。");
    } else if (action === "clear-history") {
      state.historyId = "";
      await render();
    } else if (action === "correct") {
      const a = state.store.data.attempts.find(
        (a) => a.id === button.dataset.id,
      );
      await solve(`${a.question_id}@${a.question_version}`, a);
    } else if (action === "evidence") {
      const g = stats().find((g) => g.label === button.dataset.label);
      if (!g?.evidence.length)
        throw new Error("この分野にはまだ採点記録がありません。");
      state.historyId = g.evidence.map((a) => a.question_id).join("|");
      state.tab = "history";
      await render(true);
    } else if (action === "export") {
      const store = state.store;
      const exported = await store.export();
      if (state.store === store) download(exported, `4Study-${jstDay()}.json`);
    } else if (action === "sample-json")
      download(
        { schema_version: 1, questions: samples },
        "4Study-sample-questions.json",
      );
    else if (action === "import-tests") {
      if (
        !document.querySelector("#test-import-consent")?.checked ||
        !testImportInput
      )
        throw new Error("保存先と内容を確認してください。");
      const rows = prepareTests(testImportInput, state.store.data.test_results);
      await state.store.recordBatch("test_results", rows);
      testImportInput = null;
      await render();
      notice(
        `${rows.length}件のテスト記録を追加しました。日付不明は分析の全期間で確認できます。`,
      );
    } else if (action === "import") {
      if (!document.querySelector("#import-consent")?.checked)
        throw new Error("保存先と内容を確認してチェックしてください。");
      const count = await state.store.importQuestions(importRows);
      importRows = null;
      await render();
      notice(
        `${count}問を取り込みました。今日のセットは固定のため、教科別の演習から解けます。`,
      );
    }
  } catch (error) {
    notice(error.message);
  } finally {
    finishAction();
    if (button.isConnected)
      button.disabled = button.dataset.keepDisabled === "true";
  }
});
document.addEventListener(
  "toggle",
  (event) => {
    const group = event.target.dataset?.libraryGroup;
    if (!group || !event.target.isConnected) return;
    const open =
      state.libraryOpen[state.tab === "memory" ? "memory" : "exercise"];
    if (event.target.open) open.add(group);
    else open.delete(group);
  },
  true,
);
document.addEventListener("change", async (event) => {
  const el = event.target;
  if (el.id === "practice-sound") {
    state.store.write("feedback-sound", el.checked);
    return;
  }
  if (el.id === "goal-exam-material") {
    for (const group of el.form.querySelectorAll("[data-exam-material]"))
      group.hidden = group.disabled = group.dataset.examMaterial !== el.value;
    return;
  }
  if (el.id === "deviation-report" || el.id === "test-kind") {
    if (el.id === "deviation-report") state.deviationReport = el.value;
    else {
      state.testKind = el.value;
      state.testLimit = 12;
    }
    await render();
    document.getElementById(el.id)?.focus();
    return;
  }
  if (el.id === "availability-day") {
    state.availabilityDay = el.value;
    fillAvailabilityForm(el.form, el.value, state);
    return;
  }
  if (el.matches("input[data-library]")) {
    const { library: group } = el.dataset;
    changeLibrarySelection((entries, selection) => {
      updateLibrarySelection(entries, selection, group, el.value, el.checked);
      return selection;
    });
    await renderLibraryFocus(
      `input[data-library="${group}"][value="${CSS.escape(el.value)}"]`,
    );
    return;
  }
  if (["memory-sheet", "exact-only"].includes(el.id)) {
    if (el.id === "memory-sheet" && el.value.startsWith("catalog:")) {
      if (state.busy) return;
      const store = state.store;
      state.busy = el.disabled = true;
      el.setAttribute("aria-busy", "true");
      notice("公開ワークシートを読み込んでいます…");
      try {
        await selectCatalogWorksheet(el.value.slice("catalog:".length));
        if (state.store === store) notice("");
      } catch (error) {
        if (state.store === store) notice(error.message);
      } finally {
        finishAction();
        if (state.store === store) {
          await render();
          document.getElementById(el.id)?.focus();
        }
      }
      return;
    }
    if (el.id === "memory-sheet") {
      state.memorySheet = el.value;
      state.memoryUnit = 0;
      state.onlyMarked = false;
      resetMemory();
    }
    if (el.id === "exact-only") state.exactOnly = el.checked;
    await render();
    document.getElementById(el.id)?.focus();
    return;
  }
  if (el.id === "only-marked") {
    state.onlyMarked = el.checked;
    resetMemory();
    await render();
    document.getElementById(el.id)?.focus();
  }
  if (el.id === "memory-jump")
    await selectMemoryUnit(Number(el.value), "#memory-jump");
  if (el.id === "include-variants") {
    state.includeVariants = el.checked;
    await render();
    document.getElementById(el.id)?.focus();
  }
  if (el.id === "recommended-only") {
    state.practiceMode = el.checked ? "recommended" : "all";
    await render();
    document.getElementById(el.id)?.focus();
  }
  if (el.id === "sheet-file") {
    const target = document.querySelector("#sheet-preview");
    sheetImport = null;
    try {
      const file = el.files[0];
      if (!file) {
        target.textContent = "";
        return;
      }
      if (file.size > 1000000)
        throw new Error("1 MB以下の暗記シートJSONを選んでください。");
      const input = JSON.parse(await file.text());
      const questions = input.sheet
        ? validateQuestions(input.questions ?? [])
        : [];
      const merged = [...state.store.data.questions, ...questions];
      const sheet = validateSheet(input.sheet ?? input, merged);
      sheetImport = { sheet, questions };
      target.innerHTML =
        "<h3>" +
        esc(sheet.title) +
        "</h3><p>原本 " +
        esc(sheet.source_id) +
        "</p>" +
        sheet.sections
          .map(
            (section) =>
              "<details><summary>" +
              esc(section.title) +
              " · p." +
              esc(section.page) +
              "</summary>" +
              section.items
                .map((item) => {
                  const q = merged.find((q) => keyOf(q) === item.question);
                  const b = q?.blanks?.find((b) => b.id === item.blank);
                  return `<p>${item.number}番 · ${esc(b?.before || q?.prompt)} <strong>${esc(b?.answer || q?.answer)}</strong> ${esc(b?.after)} · p.${esc(q?.source_page)}</p>`;
                })
                .join("") +
              "</details>",
          )
          .join("") +
        '<label class="check"><input id="sheet-consent" type="checkbox">本文・答え・図と出典を照合しました</label><button data-action="sheet-import">暗記シートを登録</button>';
    } catch (e) {
      target.textContent = e.message;
    }
  }
  if (el.id === "original-result") {
    state.originalResult = el.value;
    await render();
    document.getElementById(el.id)?.focus();
  }
  if (el.name === "subject" && el.closest("#test-form"))
    el.closest("form").elements.course.value = el.value;
  if (["school-group", "school-course", "analysis-source"].includes(el.id)) {
    const field = {
      "school-group": "schoolGroup",
      "school-course": "schoolCourse",
      "analysis-source": "analysisSource",
    }[el.id];
    state[field] = el.value;
    if (el.id === "school-group") state.schoolCourse = "";
    await render();
    document.getElementById(el.id)?.focus();
  }
  if (["subject", "kind", "days"].includes(el.id)) {
    state[el.id] = el.id === "days" ? Number(el.value) : el.value;
    await render();
    document.getElementById(el.id)?.focus();
  }
  if (el.id === "test-record-file") {
    testImportInput = null;
    const target = document.querySelector("#test-import-preview");
    try {
      const file = el.files[0];
      if (!file) return;
      if (file.size > 10000000)
        throw new Error("10MB以下のJSONを選んでください。");
      const input = JSON.parse(await file.text());
      const rows = prepareTests(input, state.store.data.test_results);
      testImportInput = input;
      target.innerHTML = `<p>${rows.length}件追加 / 日付不明 ${rows.filter((t) => !t.taken_on).length}件</p><ul>${rows.map((t) => `<li>${esc(t.course)}・${esc(t.exam_title)}: ${t.score ?? "未採点"}/${t.max_points} (${esc(t.taken_on || "日付不明")})</li>`).join("")}</ul><label class="check"><input type="checkbox" id="test-import-consent">内容と${state.store.onDevice ? "端末内" : "Supabase本人用領域への"}保存を確認しました</label><button data-action="import-tests">テスト記録を取り込む</button><p>途中で通信が切れた場合は同期後に同じJSONを再選択できます。同じIDの記録は増やしません。</p>`;
    } catch (e) {
      target.textContent = e.message;
    }
  }
  if (el.id === "question-file") {
    importRows = null;
    const target = document.querySelector("#import-preview");
    try {
      const file = el.files[0];
      if (!file) return;
      if (file.size > 10000000)
        throw new Error("10MB以下の問題JSONを選んでください。");
      const input = JSON.parse(await file.text());
      importRows = validateQuestions(input.questions ?? input);
      target.innerHTML = `<div class="callout">${importRows.length}問 / ${esc([...new Set(importRows.map((q) => q.subject))].join("・"))}<br>先頭: ${esc(importRows[0]?.prompt || "なし")}</div><label class="check"><input type="checkbox" id="import-consent">内容と${state.store.onDevice ? "端末内" : "Supabaseへの"}保存を確認しました</label><button class="primary" data-action="import" style="margin-top:16px">取り込みを実行する</button>`;
    } catch (e) {
      target.textContent = e.message;
    }
  }
});
document.addEventListener("input", (event) => {
  const plan = event.target.closest("#plan-confirm");
  if (plan) updatePlanSelection(plan);
  if (event.target.id === "task-text") {
    const candidate = dateCandidate(event.target.value);
    document.querySelector("#deadline-candidate").textContent = candidate
      ? "期限の候補 " + candidate
      : "";
  }
  if (event.target.closest("main #attempt-form")) {
    try {
      rememberDraft();
    } catch (e) {
      notice(e.message);
    }
  }
});
document.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (state.busy) return;
  const form = event.target,
    data = new FormData(form),
    button = event.submitter || form.querySelector("button[type=submit]");
  state.busy = true;
  if (button) button.disabled = true;
  try {
    if (form.dataset.calendar) {
      await applyGoogleCalendar(form, data, event.submitter, state, {
        render,
        notice,
      });
      return;
    }
    if (form.dataset.work) {
      await applyWorkbench(form, data, state, { render, notice, consultation });
      return;
    }
    if (form.id === "restore-device") {
      const file = data.get("backup");
      if (!file || file.size > 10000000)
        throw new Error("10 MB以下の書き出しJSONを選んでください。");
      await state.store.restoreDevice(JSON.parse(await file.text()));
      await render();
      notice("記録をこの端末に復元しました。");
      return;
    }
    if (form.id === "memory-threshold" || form.id === "practice-threshold") {
      const minimum = Number(data.get("minimum"));
      if (!Number.isSafeInteger(minimum) || minimum < 1)
        throw new Error("間違い回数は1以上の整数で入力してください。");
      const memory = form.id === "memory-threshold";
      if (memory) {
        state.minimumMistakes = minimum;
        resetMemory();
      } else {
        state.practiceMinimumMistakes = minimum;
      }
      await render();
      document
        .getElementById(memory ? "memory-minimum" : "practice-minimum")
        ?.focus({ preventScroll: true });
      return;
    }
    if (form.id === "memory-paper") {
      const { sheet } = sheetData(state.store.data, state);
      const items = new Map(
        sheet.sections
          .filter((section) => !section.supplemental)
          .flatMap((section) =>
            section.items.map((item) => [item.number, item]),
          ),
      );
      const seen = new Set();
      const rows = [];
      for (const n of paperNumbers(data.get("numbers"), items)) {
        const item = items.get(n);
        const key = keyOf(item.q) + ":" + item.b.id;
        if (!seen.has(key) && !sessionEvent(item)) rows.push(recallRow(item));
        seen.add(key);
      }
      await saveRecalls(rows);
      await render();
      document.querySelector("#recall-paper-dialog")?.showModal();
      if (!rows.length)
        notice("指定した箇所は今回の復習ですでに記録されています。");
      return;
    }
    if (form.id === "login-form") {
      const { data: auth, error } = await client.auth.signInWithPassword({
        email: data.get("email"),
        password: data.get("password"),
      });
      if (error)
        throw new Error(
          error.status && error.status < 500 && error.status !== 0
            ? "ログインできません。メールアドレスとパスワードを確認してください。"
            : "Supabaseに接続できません。プロジェクトの稼働状態と接続設定を確認してください。",
        );

      try {
        await enter(auth.user);
      } catch (e) {
        login(e.message);
      }
    }
    if (form.id === "attempt-form") {
      if (!form.isConnected) return;
      const practice = form.closest("main") ? state.practice : null;
      const { q, old, started } = practice ?? state.modal;
      const key = keyOf(q);
      if (practice?.results.has(key)) return;
      const store = state.store;
      const automatic = practice && objectiveAnswer(q);
      if (!automatic && form.querySelector("#grading").hidden)
        throw new Error("解答を確認してから記録してください。");
      const input = data.get("response") ?? "";
      if (automatic && !input.trim())
        throw new Error("答えを入力してください。");
      const raw = data.get("score")?.trim() ?? "";
      const score = automatic
        ? automatic.matches(input)
          ? q.max_points
          : 0
        : raw === ""
          ? null
          : Number(raw);
      if (
        score !== null &&
        (!Number.isFinite(score) || score < 0 || score > q.max_points)
      )
        throw new Error("配点の範囲内で得点を入力してください。");
      const row = {
        id: practice?.attemptId ?? crypto.randomUUID(),
        question_id: q.id,
        question_version: q.version,
        attempted_at: old?.attempted_at || new Date().toISOString(),
        response: old
          ? input
          : (practiceChoices(q).find((choice) => choice.id === input)?.text ??
            input),
        score,
        max_points: q.max_points,
        grading: automatic
          ? "auto"
          : score === null
            ? "ungraded"
            : data.get("grading"),
        confidence: data.get("confidence") ?? "unknown",
        hint: data.has("hint"),
        seconds:
          old?.seconds ??
          Math.min(
            86400,
            Math.max(0, Math.floor((Date.now() - started) / 1000)),
          ),
        supersedes: old?.id || null,
      };
      let syncError;
      try {
        await store.record("attempts", row, { defer: !!practice });
      } catch (e) {
        if (!store.data.attempts.some((a) => a.id === row.id)) throw e;
        syncError = e.message;
      }
      if (state.store !== store) return;
      if (old) {
        form.closest("dialog").close();
        await render(true);
        notice(syncError || "学習結果を記録しました。");
      } else {
        practice.results.set(key, row.id);
        practice.drafts.delete(key);
        practice.last = key;
        persistPractice(practice);
        if (practice.from === "today" && (!store.demo || state.usePlanner)) {
          try {
            await store.saveStudy(
              "progress",
              "review:" + key,
              {
                status: "done",
                day: jstDay(new Date(row.attempted_at)),
                finished: q.source_question,
              },
              undefined,
              { defer: true },
            );
          } catch (error) {
            syncError ||= error.message;
          }
        }
        if (state.store !== store) return;
        if (automatic && store.privateValue("feedback-sound", true))
          playFeedback(score === q.max_points);
        await render(true);
        document.querySelector("#practice-verdict")?.focus();
        if (
          store.pending.filter((item) => item.table === "attempts").length >= 20
        )
          syncPractice(store);
        if (syncError) notice(syncError);
      }
    }
    if (form.id === "test-form") {
      const numeric = (name) =>
        data.get(name).trim() === "" ? null : Number(data.get(name));
      const old = state.testOld;
      const row = validateTest({
        id: crypto.randomUUID(),
        exam_title: data.get("exam_title"),
        exam_kind: data.get("exam_kind"),
        taken_on: data.get("taken_on") || null,
        subject: data.get("subject"),
        course: data.get("course"),
        score: numeric("score"),
        max_points: numeric("max_points"),
        series: data.get("series").trim(),
        deviation: numeric("deviation"),
        deviation_source: data.get("deviation_source").trim(),
        answer_source_id: data.get("answer_source_id").trim(),
        solution_source_id: data.get("solution_source_id").trim(),
        grading_source_id: data.get("grading_source_id").trim(),
        average: numeric("average"),
        rank: numeric("rank"),
        participants: numeric("participants"),
        source_id: data.get("source_id"),
        analysis_id: data.get("analysis_id"),
        memo: data.get("memo"),
        supersedes: old?.id || null,
      });
      let syncError;
      try {
        await state.store.record("test_results", row);
      } catch (e) {
        if (!state.store.data.test_results.some((t) => t.id === row.id))
          throw e;
        syncError = e.message;
      }
      form.closest("dialog").close();
      state.testOld = null;
      await render();
      notice(syncError || "テスト結果を記録しました。");
    }
    if (form.id === "budget-form") {
      state.budget = Math.min(120, Math.max(1, Number(data.get("budget"))));
      localStorage.setItem("four-study:budget", String(state.budget));
      notice("目標時間を保存しました。次の日の選定に反映します。");
    }
  } catch (e) {
    const target = form.querySelector("[role=alert]");
    if (target) target.textContent = e.message;
    else notice(e.message);
  } finally {
    finishAction();
    if (button?.isConnected) button.disabled = false;
  }
});
// Date rollover is refreshed when returning to the tab. The server chooses JST for cloud plans.
document.addEventListener("visibilitychange", async () => {
  if (
    !document.hidden &&
    state.store?.demo &&
    !state.busy &&
    !document.querySelector("dialog[open]") &&
    state.tab === "today" &&
    !state.usePlanner
  ) {
    try {
      await state.store.plan(jstDay(), state.budget);
      await render();
    } catch (e) {
      notice(e.message);
    }
  }
});
setInterval(async () => {
  if (
    !document.hidden &&
    state.store?.demo &&
    !state.busy &&
    !document.querySelector("dialog[open]") &&
    state.tab === "today" &&
    !state.usePlanner &&
    !state.store.data.daily_sets.some((p) => p.day === jstDay())
  ) {
    try {
      await state.store.plan(jstDay(), state.budget);
      await render();
    } catch (e) {
      notice(e.message);
    }
  }
}, 60000);
async function bootstrap() {
  try {
    state.budget = Math.min(
      120,
      Math.max(1, Number(localStorage.getItem("four-study:budget")) || 20),
    );
    if (client) {
      const { data, error } = await client.auth.getUser();
      if (data.user) await enter(data.user);
      else
        login(
          error && error.name !== "AuthSessionMissingError"
            ? "Supabaseに接続できません。接続設定を確認してください。"
            : "",
        );
      client.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT") {
          state.generation++;
          document.querySelector("dialog")?.close();
          login();
        }
      });
    } else login();
  } catch (e) {
    login(e.message);
  }
}
bootstrap();
