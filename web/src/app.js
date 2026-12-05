import { authoringBrief } from "./authoring.js";
import { prepareTests } from "./test-import.js";
import { openCatalogWorksheet, worksheetCatalog } from "./worksheet-catalog.js";
import {
  memoryScope,
  memoryView,
  memoryUnits,
  unitPracticeKeys,
} from "./worksheet-view.js";
import "./style.css";
import "./worksheet.css";
import { Store, client, localEnabled } from "./store.js";
import { samples } from "./sample.js";
import { SCHOOL, schoolGroup, schoolSummary, validateTest } from "./school.js";
import { analysisView, testsView, testDialog, testTrend } from "./school-ui.js";
import {
  questionList,
  mistakeCount,
  practiceMistakes,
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
  goalsView,
  inboxView,
  paperView,
  planContext,
  planView,
  validateSheet,
} from "./workbench.js";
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
  tab: "today",
  schoolGroup: "数II",
  schoolCourse: "",
  analysisSource: "practice",
  testOld: null,
  subject: "",
  unit: "",
  kind: "",
  days: 30,
  budget: 20,
  historyId: "",
  busy: false,
  modal: null,
  practice: null,
  originalResult: "",
  onlyMarked: false,
  memorySheet: "",
  source: "",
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
  recallSession: "",
  reviewOnly: true,
  includeVariants: false,
  practiceMode: "recommended",
};
const titles = {
  today: "今日の学習",
  inbox: "受信箱",
  goals: "目標",
  subjects: "教科別の演習",
  memory: "覚える",
  paper: "正誤記録シート",
  analysis: "学習の見取り図",
  test_records: "テストの記録",
  history: "学習の記録",
  author: "教材を作る",
  settings: "設定とデータ",
};
const navGroups = [
  ["学習計画", ["today", "inbox", "goals"]],
  ["取り組む", ["subjects", "memory", "paper", "author"]],
  ["振り返る", ["analysis", "test_records", "history", "settings"]],
];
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
function kindFilter() {
  return `<label>問題の種類<select id="kind">${options(["review", "variant"], state.kind, "復習と類題").replace(">review<", ">テストの復習<").replace(">variant<", ">類題<")}</select></label>`;
}
function head(text, sub) {
  return `<div class="page-head"><div><h1 id="page-title" tabindex="-1">${text}</h1>${sub ? `<p class="muted">${sub}</p>` : ""}</div></div>`;
}
function login(message = "") {
  state.store = null;
  state.practice = null;
  state.tab = "today";
  state.planDraft = null;
  state.classroom = [];
  state.memoryOpen.clear();
  state.memorySeen.clear();
  state.memoryUnit = 0;
  state.memoryActive = "";
  state.practiceDrafts.clear();
  state.paperEdit = state.goalEdit = state.goalParent = "";
  state.paperItem = null;
  state.paperSeed = null;
  importRows = testImportInput = sheetImport = null;
  app.innerHTML = `<main class="login" id="main"><section class="login-intro"><div class="brand"><span class="brand-mark">4</span>4Study</div><h1>学習の記録と計画</h1><p>提出課題、毎日の計画、解き直しをひとつの場所で。</p></section><section class="panel login-form"><h2>${localEnabled ? "このPCで使う" : "ログイン"}</h2>${client ? `<form id="login-form" class="stack"><label>メールアドレス<input type="email" name="email" autocomplete="username" required></label><label>パスワード<input type="password" name="password" autocomplete="current-password" required></label><p class="error" id="login-error" role="alert">${esc(message)}</p><button class="primary" type="submit">ログイン</button></form>` : localEnabled ? `<p>入力と記録はこのブラウザに保存します。設定からJSONを書き出せます。</p><div class="actions"><button class="primary" data-action="local">端末内で使う</button><button data-action="demo">サンプルで試す</button></div><p class="meta">サンプルは合成問題を使った体験用です。</p>` : '<p class="error">Supabaseの接続先が未設定のため、現在ログインできません。</p>'}</section></main>`;
}
async function enter(user = null, local = false) {
  if (!user && !localEnabled) return login();
  const generation = ++state.generation;
  const store = new Store(user, client, local);
  app.innerHTML =
    '<main id="main" class="panel" aria-busy="true">学習記録を読み込んでいます…</main>';
  await store.load();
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
  const requested = new URLSearchParams(location.search).get("worksheet");
  if (worksheetCatalog.some(({ id }) => id === requested)) {
    try {
      await selectCatalogWorksheet(requested);
    } catch (error) {
      if (state.store === store) {
        state.tab = "memory";
        await render();
        notice(error.message);
      }
      return;
    }
  }
  if (generation !== state.generation) return;
  await render();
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
  return `<article class="question-row"><div><span class="badge">${esc(schoolGroup(q.subject, q.course) || q.subject)}</span> <small>${esc(q.course)} / ${esc(q.unit)}</small><h3>${esc(q.prompt.length > 60 ? q.prompt.slice(0, 60) + "…" : q.prompt)}</h3><p class="meta">${q.kind === "variant" ? "類題" : "復習"} ・ ${q.minutes}分${reason ? ` ・ ${esc(reason)}` : ""}<br>${q.source_fidelity === "exact" ? "原文照合済み" : q.source_fidelity === "adapted" ? "復習用に編集" : "原文一致は未確認"} ・ ${esc(originalLabels[q.original_result ?? "unknown"])} ・ 演習の誤答 ${practiceMistakes(state.store.data.attempts, q)}回 ・ 暗記の印 ${mistakeCount(state.store.data.recall_events, q)}回</p></div><div class="actions"><button ${done ? "" : 'class="primary"'} data-action="solve" data-key="${esc(keyOf(q))}">${done ? "もう一度" : "解く"}</button><button data-action="memorize" data-key="${esc(keyOf(q))}">覚える</button></div></article>`;
}
function chart(groups) {
  if (groups.length < 3)
    return `<div class="bars">${groups.map((g) => `<div><div class="bar-label"><span>${esc(g.label)}</span><strong>${g.rate === null ? "未評価" : `${g.rate.toFixed(0)}%`}</strong></div><div class="bar-track"><span style="width:${g.rate ?? 0}%"></span></div></div>`).join("")}</div>`;
  const n = groups.length,
    cx = 180,
    cy = 160,
    radius = 106;
  const pt = (i, ratio) => {
    const angle = (i * 2 * Math.PI) / n - Math.PI / 2;
    return [
      cx + Math.cos(angle) * radius * ratio,
      cy + Math.sin(angle) * radius * ratio,
    ];
  };
  const points = (ratio) =>
    groups.map((g, i) => pt(i, ratio).join(",")).join(" ");
  return `<svg class="chart" viewBox="0 0 360 330" role="img" aria-label="${esc(groups.map((g) => `${g.label} ${g.rate === null ? "未評価" : Math.round(g.rate) + "パーセント"}`).join("、"))}">${[0.25, 0.5, 0.75, 1].map((r) => `<polygon class="ring" points="${points(r)}"/>`).join("")}${groups
    .map((g, i) => {
      const [x, y] = pt(i, 1),
        [tx, ty] = pt(i, 1.28);
      return `<line class="ring" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"/><text x="${tx}" y="${ty}" text-anchor="middle" dominant-baseline="middle">${esc(g.label.slice(0, 12))}</text>`;
    })
    .join(
      "",
    )}${groups.every((g) => g.rate !== null) ? `<polygon class="area" points="${groups.map((g, i) => pt(i, g.rate / 100).join(",")).join(" ")}"/>` : ""}${groups
    .map((g, i) => {
      if (g.rate === null) return "";
      const [x, y] = pt(i, g.rate / 100);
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
  const units = [
    ...new Set(
      state.store.data.questions
        .filter(
          (q) =>
            !state.subject ||
            schoolGroup(q.subject, q.course) === state.subject,
        )
        .map((q) => q.unit),
    ),
  ];
  const sources = [
    ...new Map(
      state.store.data.questions
        .filter(
          (q) =>
            !state.subject ||
            schoolGroup(q.subject, q.course) === state.subject,
        )
        .map((q) => [q.source_id, q.source_label]),
    ).entries(),
  ];
  return `<div class="filters"><label>教材・元テスト<select id="source"><option value="">すべての教材</option>${sources.map(([id, label]) => `<option value="${esc(id)}" ${state.source === id ? "selected" : ""}>${esc(label)}</option>`).join("")}</select></label>${subjectFilter()}<label>単元<select id="unit">${options(units, state.unit, "すべての単元")}</select></label>${kindFilter()}<label>元テストの結果<select id="original-result"><option value="">正解・誤答をすべて表示</option>${Object.entries(
    originalLabels,
  )
    .map(
      ([k, v]) =>
        `<option value="${k}" ${state.originalResult === k ? "selected" : ""}>${v}</option>`,
    )
    .join(
      "",
    )}</select></label><label class="check"><input type="checkbox" id="exact-only" ${state.exactOnly ? "checked" : ""}>原文照合済みの元テスト問題のみ</label></div>`;
}
function exercises() {
  const all = questionList(state.store.data, state);
  const suggestions = recommended(state.store.data, state, jstDay());
  const rows =
    state.practiceMode === "recommended" && !state.store.demo
      ? [
          ...suggestions,
          ...all
            .filter((q) => q.kind === "variant")
            .map((q) => ({ q, reason: "選択した類題" })),
        ]
      : all.map((q) => ({
          q,
          reason: dueFor(q, state.store.data.attempts).reason,
        }));
  const previous = state.store.privateValue("practice", null);
  const modes = [
    ["recommended", "おすすめ"],
    ["tests", "テストを選ぶ"],
    ["units", "教科・単元を選ぶ"],
  ];
  const pending = state.store.data.questions.filter(
    (q) =>
      q.status !== "verified" &&
      (!state.source || q.source_id === state.source) &&
      (!state.subject || schoolGroup(q.subject, q.course) === state.subject),
  );
  return `${head("教科別の演習", "過去のテストや確認済みの問題を解き直す")}<div class="segmented">${modes.map(([mode, label]) => `<button data-action="practice-mode" data-mode="${mode}" aria-pressed="${mode === state.practiceMode}">${label}</button>`).join("")}</div>
  ${exerciseFilters()}<label class="check"><input id="include-variants" type="checkbox" ${state.includeVariants ? "checked" : ""}>類題も含める</label>
  <p class="muted">${rows.length}問 · 要確認 ${pending.length}件</p><div class="actions">${rows.length ? `<button class="primary" data-action="solve" data-key="${esc(keyOf(rows[0].q))}">このセットを解く</button>` : ""}${previous?.drafts.length ? '<button data-action="resume-practice">途中の演習を再開</button>' : ""}</div>
  <section class="panel"><div class="section-title"><h2>${esc(state.subject || modes.find(([mode]) => mode === state.practiceMode)[1])}</h2></div>${rows.map(({ q, reason }) => row(q, reason)).join("") || '<p class="empty">ここで解ける問題はありません。教科・単元から探すか、教材を登録してください。</p>'}</section>`;
}
function memory() {
  const sheet = memoryView(state.store.data, state, {
    esc,
    filters: exerciseFilters(),
    catalog: worksheetCatalog,
  });
  return `${head("覚える", "")}<div class="recall-content">${sheet}</div>`;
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
        ${paper.map((g) => `<p>${esc(g.material)} · p.${g.page} 大問${esc(g.number)} · ${g.score == null ? (g.count ? "配点なし" : "未回答・未集計") : `${g.score}/${g.max}点`}</p>`).join("")}<button data-action="tab" data-tab="paper">正誤記録シート</button></section>`
      : testTrend(state.store.data, state, esc))
  );
}
function test_records() {
  return testsView(state.store.data, state, { esc, head });
}

function history() {
  const qs = new Map(state.store.data.questions.map((q) => [keyOf(q), q]));
  const effective = new Set(
    activeAttempts(state.store.data.attempts).map((a) => a.id),
  );
  const attempts = state.store.data.attempts
    .slice()
    .sort((a, b) => b.attempted_at.localeCompare(a.attempted_at))
    .filter(
      (a) =>
        (!state.historyId ||
          state.historyId.split("|").includes(a.question_id)) &&
        (!state.subject ||
          schoolGroup(
            qs.get(`${a.question_id}@${a.question_version}`)?.subject || "",
            qs.get(`${a.question_id}@${a.question_version}`)?.course || "",
          ) === state.subject),
    );
  return `${head("学習の記録", "一度の結果で決めつけず、解き直しの変化を残していきます。")}<div class="filters">${subjectFilter()}${state.historyId ? '<button data-action="clear-history">問題の絞り込みを解除</button>' : ""}<button data-action="activity">読んだ・覚えたを記録</button></div><section class="panel"><h2>解答の履歴 <small>${attempts.length}件</small></h2>${
    attempts
      .map((a) => {
        const q = qs.get(`${a.question_id}@${a.question_version}`);
        return `<article class="history-item"><small>${esc(dateLabel(a.attempted_at))} ・ ${esc(q?.subject)} / ${esc(q?.unit)} ・ 第${a.question_version}版</small><p><strong>${esc(q?.prompt || a.question_id)}</strong></p><span class="score">${a.score === null ? "未採点" : `${a.score} / ${a.max_points}`}</span> <span class="badge">${a.grading === "school" ? "学校採点" : a.grading === "self" ? "自己採点" : "未採点"}</span> ${!effective.has(a.id) ? '<span class="badge warn">訂正前</span>' : ""}<p class="prose">${esc(a.response || "回答メモなし")}</p><small>自信: ${{ sure: "あり", unsure: "不安", unknown: "未回答" }[a.confidence]} ・ ヒント${a.hint ? "あり" : "なし"} ・ ${a.seconds}秒${a.supersedes ? " ・ 採点訂正" : ""}</small><div class="source">出典 ${esc(q?.source_label)} / ページ ${esc(q?.source_page)}<br>原本ID ${esc(q?.source_id)} ・ 分析ID ${esc(q?.analysis_id)} ・ 弱点ID ${esc(q?.weakness_id)}${q?.parent_id ? `<br>親問題ID ${esc(q.parent_id)}` : ""}</div><div class="actions"><button data-action="solve" data-key="${esc(keyOf(q || { id: a.question_id, version: a.question_version }))}">解き直す</button>${effective.has(a.id) ? `<button class="quiet" data-action="correct" data-id="${a.id}">採点を訂正</button>` : ""}</div></article>`;
      })
      .join("") ||
    '<p class="empty">まだ記録がありません。最初の一問から始めましょう。</p>'
  }</section><section class="panel"><h2>解説・暗記などの学習</h2>${
    state.store.data.activities
      .slice()
      .reverse()
      .filter((a) => !state.subject || a.subject === state.subject)
      .map(
        (a) =>
          `<p>${esc(dateLabel(a.occurred_at))} ・ ${esc(a.subject)} / ${esc(a.unit)} ・ ${{ reading: "解説読了", memorization: "暗記", paper: "紙の演習", other: "その他" }[a.kind]} ・ ${a.minutes}分 <small>${esc(a.source_id)}</small></p>`,
      )
      .join("") || '<p class="muted">解答以外の学習もここに残せます。</p>'
  }</section>`;
}
function settings() {
  return `${head("設定とデータ", "学習の記録を手元に残し、問題を少しずつ追加しましょう。")}<div class="grid"><section class="panel"><h2>問題を追加する</h2><details><summary>Luna等で問題を作る</summary><p>利用するチャットでモデルを選び、この依頼文と対象資料を指定してください。作成後は原本・解答を照合してJSONを取り込みます。</p><label>問題作成の依頼文<textarea readonly rows="10">${esc(authoringBrief)}</textarea></label><button data-action="authoring-brief">依頼文を保存</button></details><p class="muted">確認済みの問題JSONを選び、内容を確認して取り込みます。既存の問題を直すときは版を増やしてください。</p><div class="callout">${state.store.onDevice ? "このブラウザに保存します。" : "取り込みを実行すると、選んだ問題文・解答・出典IDをSupabaseの本人用領域へ送信します。"}原本ファイルや氏名などの個人情報は含めず、照合済みの問題・解答を使ってください。</div><label>問題JSON<input class="file-input" id="question-file" type="file" accept="application/json,.json"></label><div id="import-preview"></div><div class="actions"><button data-action="sample-json">サンプルJSONを書き出す</button></div></section><div><section class="panel"><h2>テスト記録を追加する</h2><p>確認済み成績のJSONを読み込みます。受験日不明は空欄のまま保存し、分析では「全期間」のみに含めます。</p><label>テスト記録JSON<input id="test-record-file" type="file" accept="application/json,.json"></label><div id="test-import-preview"></div></section><section class="panel"><h2>学習データの保存</h2><p class="muted">問題・解答・学習活動・日次プランをJSONで書き出せます。Vaultへの取り込みにはPythonの import-study コマンドを使います。</p><button class="primary" data-action="export">全記録を書き出す</button><p class="chart-legend" style="margin-top:16px">未同期の記録も含みます。ファイルは個人用の場所に保管してください。書き出しだけでは独立バックアップの検証完了になりません。</p></section><section class="panel"><h2>一日の目安時間</h2><form id="budget-form"><label>目標（分）<input name="budget" type="number" min="1" max="120" value="${state.budget}" required></label><button type="submit" style="margin-top:12px">保存</button></form><p class="chart-legend" style="margin-top:12px">今日のプランは固定です。変更は次の日の作成に使われます。この端末で保持します。</p></section></div></div>`;
}
async function render(focus = false) {
  if (!state.store) return login();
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
  const content = {
    today,
    inbox: () => inboxView(state, { esc, head }),
    goals: () => goalsView(state, { esc, head }),
    paper: () => paperView(state, { esc, head }),
    author: () => authorView({ esc, head }, authoringBrief),
    subjects: exercises,
    memory,
    practice: practiceScreen,
    analysis,
    history,
    test_records,
    settings,
  }[state.tab]();
  const nav = navGroups
    .map(
      ([section, keys]) =>
        `<div class="nav-group"><p>${section}</p>${keys
          .map(
            (key) =>
              `<button data-action="tab" data-tab="${key}" ${state.tab === key ? 'aria-current="page"' : ""}>${titles[key]}</button>`,
          )
          .join("")}</div>`,
    )
    .join("");
  const status = `<div class="status"><span class="badge ${state.store.pending.length ? "warn" : ""}">${state.store.demo ? "サンプル" : state.store.local ? "端末に保存" : state.store.pending.length ? `未同期 ${state.store.pending.length}件` : "同期済み"}</span>
    ${!state.store.onDevice ? '<button data-action="sync">同期</button>' : ""}<button data-action="logout">${state.store.onDevice ? "入口へ戻る" : "ログアウト"}</button></div>`;
  app.innerHTML = `<div class="shell"><aside class="sidebar"><div class="brand"><span class="brand-mark">4</span>4Study</div><nav aria-label="主なメニュー">${nav}</nav></aside>
    <div class="main-wrap"><header class="top"><div class="breadcrumb"><span>4Study</span><span aria-hidden="true">/</span><strong>${titles[state.tab] || "解く"}</strong></div>
    ${status}</header><main id="main">${content}
    ${state.tab === "settings" && state.store.conflicts.length ? '<div class="panel"><p>別端末と競合した変更が保留されています。</p><button data-action="conflicts">保留した入力を書き出す</button></div>' : ""}
    ${state.tab === "settings" && state.store.local ? '<section class="panel"><h2>端末内に記録を復元</h2><form id="restore-device" class="stack"><label>4Studyの書き出しJSON<input type="file" name="backup" accept="application/json,.json" required></label><label class="check"><input type="checkbox" required>空の端末内領域にこのファイルを復元する</label><button class="primary" type="submit">端末内に復元する</button><p role="alert" class="error"></p></form></section>' : ""}</main></div></div>`;
  document.title = `4Study — ${titles[state.tab] || "問題を解く"}`;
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
  }
  if (focus) {
    document.querySelector("#page-title")?.focus();
    const nav = document.querySelector(".sidebar nav");
    const selected = nav?.querySelector('[aria-current="page"]');
    if (selected && nav.scrollWidth > nav.clientWidth)
      nav.scrollLeft +=
        selected.getBoundingClientRect().left -
        nav.getBoundingClientRect().left -
        8;
  }
}
function consultation(title, text) {
  modal(
    `<h2>${esc(title)}の相談</h2><p>コピーする前に共有する範囲を確認してください。</p><label>共有内容<textarea id="consult-text" rows="10">${esc(text)}</textarea></label><button data-action="consult-copy">コピーする</button>`,
  );
}

function rememberDraft() {
  const form = document.querySelector("main #attempt-form");
  if (!form || !state.practice || state.practice.saved) return;
  const values = [...form.elements]
    .filter((el) => el.name)
    .map((el) => ({
      name: el.name,
      value: el.value,
      checked: el.checked,
      type: el.type,
    }));
  state.practiceDrafts.set(keyOf(state.practice.q), {
    values,
    revealed: !form.querySelector("#grading").hidden,
    started: state.practice.started,
  });
  state.store.write("practice", {
    key: keyOf(state.practice.q),
    from: state.practice.from,
    queue: state.practice.queue,
    drafts: [...state.practiceDrafts],
  });
}

function revealAttempt(form, q) {
  if (q.choices?.length === 4 && !state.modal?.old) {
    const selected = form.querySelector("[name=response]:checked");
    if (!selected) throw new Error("答えを1つ選んでください。");
    const correct = selected.value === q.answer;
    form.elements.score.value = correct ? q.max_points : 0;
    form.querySelector("#choice-feedback").textContent = correct
      ? "正解です。点数を確認して記録してください。"
      : "今回は不正解です。解説と点数を確認してください。";
    form.querySelectorAll("[name=response]").forEach((element) => {
      element.disabled = true;
    });
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = "response";
    input.value = selected.value;
    form.append(input);
  } else if (q.answer_format === "short" && !state.modal?.old) {
    const value = form.elements.response.value.trim();
    if (!value) throw new Error("答えを入力してください。");
    const correct =
      value.normalize("NFKC") === q.answer.trim().normalize("NFKC");
    form.elements.score.value = correct ? q.max_points : 0;
    form.querySelector("#choice-feedback").textContent = correct
      ? "正解です。"
      : "登録した答えとは異なります。解説と点数を確認してください。";
  }
  form.querySelector("#grading").hidden = false;
  form.querySelector("[data-action=reveal]").hidden = true;
  form.classList.add("is-grading");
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
function gradeFields(q, old = null) {
  return `<div class="two"><label>獲得点 / ${q.max_points}点<input name="score" type="number" min="0" max="${q.max_points}" step="any" value="${old?.score ?? ""}" placeholder="空欄なら未採点"></label><label>採点方法<select name="grading"><option value="self" ${old?.grading === "self" ? "selected" : ""}>自己採点</option><option value="school" ${old?.grading === "school" ? "selected" : ""}>学校採点</option></select></label></div><label>解くときの自信<select name="confidence"><option value="unknown">未回答</option><option value="sure" ${old?.confidence === "sure" ? "selected" : ""}>自信あり</option><option value="unsure" ${old?.confidence === "unsure" ? "selected" : ""}>不安がある</option></select></label><label class="check"><input type="checkbox" name="hint" ${old?.hint ? "checked" : ""}>解答前にヒントを使った</label>`;
}
async function solve(key, old = null, unitQueue = null) {
  const q = state.store.data.questions.find(
    (q) => keyOf(q) === key && q.status === "verified",
  );
  if (!q) throw new Error("確認済みの問題が見つかりません。");
  if (!old) {
    const continuing = state.tab === "practice";
    if (continuing) rememberDraft();
    const previous = state.store.privateValue("practice", null);
    const resuming = state.resumePractice && previous;
    if (!continuing) state.practiceDrafts = new Map(previous?.drafts ?? []);
    const from = continuing
      ? state.practice.from
      : resuming
        ? previous.from
        : state.tab;
    const queue = continuing
      ? state.practice.queue
      : resuming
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
              : state.practiceMode === "recommended" && !state.store.demo
                ? [
                    ...recommended(state.store.data, state, jstDay()).map(
                      ({ q }) => keyOf(q),
                    ),
                    ...questionList(state.store.data, state)
                      .filter((q) => q.kind === "variant")
                      .map(keyOf),
                  ]
                : questionList(state.store.data, state).map(keyOf)));
    if (!queue.includes(key)) queue.push(key);
    state.resumePractice = false;
    state.practice = {
      q,
      old: null,
      started: Date.now(),
      from,
      queue,
      saved: false,
    };
    state.tab = "practice";
    await render(true);
    const draft = state.practiceDrafts.get(key);
    if (draft) {
      const form = document.querySelector("#attempt-form");
      const selected = draft.values.find(
        (entry) =>
          entry.name === "response" && entry.type === "radio" && entry.checked,
      );
      const shortValue = draft.values.find(
        (entry) => entry.name === "response" && entry.type === "text",
      );
      if (shortValue && form.elements.response instanceof HTMLInputElement)
        form.elements.response.value = shortValue.value;
      if (draft.revealed) {
        if (selected) {
          const choice = [...form.querySelectorAll("[name=response]")].find(
            (c) => c.value === selected.value,
          );
          if (choice) choice.checked = true;
        }
        revealAttempt(form, q);
      }
      for (const entry of draft.values) {
        const matches = [...form.elements].filter(
          (e) => e.name === entry.name && e.type === entry.type,
        );
        for (const el of matches) {
          if (el.type === "radio" || el.type === "checkbox") {
            if (el.value === entry.value) el.checked = entry.checked;
          } else el.value = entry.value;
        }
      }
      state.practice.started = draft.started;
    }
    rememberDraft();
    document
      .querySelector(".practice-toolbar")
      ?.scrollIntoView({ block: "start" });
    return;
  }
  state.modal = { q, old, started: Date.now() };
  const dialog = modal(attemptForm(q, old));
  if (old) {
    dialog.querySelector("#grading").hidden = false;
    dialog.querySelector("[data-action=reveal]").hidden = true;
  }
}
function attemptForm(q, old = null) {
  const choices = q.choices?.length === 4 && !old;
  const source = q.context_ref
    ? state.store.data.questions.find(
        (candidate) =>
          keyOf(candidate) === q.context_ref && candidate.status === "verified",
      )
    : q;
  const context = source?.shared_context;
  const figure =
    context?.figure &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(
      context.figure,
    );
  const shared =
    context?.text || figure
      ? ` <details class="shared-context" open><summary>共通本文・図表</summary><p class="prose">${esc(context.text)}</p>${figure ? `<img src="${esc(context.figure)}" alt="${esc(context.alt || "共通図表")}">` : ""}<p class="meta">${esc(source.source_label)} · p.${esc(source.source_page)}</p></details>`
      : "";
  return `<h2>${esc(q.subject)} / ${esc(q.unit)}</h2><small>${q.kind === "variant" ? "類題" : "復習"} ・ ${q.minutes}分 ・ 第${q.version}版${old ? " ・ 採点訂正" : ""} ・ ${esc(originalLabels[q.original_result ?? "unknown"])}</small>${shared}<p class="problem prose">${esc(q.prompt)}</p><form id="attempt-form" class="stack">${choices ? `<fieldset class="choice-list"><legend>答えを1つ選んでください</legend>${q.choices.map((c, i) => `<label class="choice"><input type="radio" name="response" value="${esc(c)}" required><span>${i + 1}. ${esc(c)}</span></label>`).join("")}</fieldset>` : q.answer_format === "short" && !old ? `<label>答え<input name="response" maxlength="200" required></label>` : `<label>自分の回答・途中式<textarea name="response" maxlength="20000" placeholder="紙で解いた場合はメモだけでも構いません。">${esc(old?.response || "")}</textarea></label>`}<button type="button" class="primary" data-action="reveal">解答・解説を確認する</button><div id="grading" hidden><div class="answer-block"><h3>解答</h3><p class="answer prose">${esc(q.answer)}</p><p id="choice-feedback" role="status"></p><h3>解答解説・考え方</h3><p class="prose">${esc(q.explanation || "解説は未登録です。出典を確認してください。")}</p></div><div class="stack">${gradeFields(q, old)}<p class="source">出典 ${esc(q.source_label)} / ${esc(q.source_page)}ページ / 問${esc(q.source_question || "未登録")}<br>原本ID ${esc(q.source_id)} ・ 分析ID ${esc(q.analysis_id)} ・ 弱点ID ${esc(q.weakness_id)}</p><button class="primary" type="submit">${old ? "訂正を記録する" : "結果を記録する"}</button></div></div><p class="error" role="alert" id="attempt-error"></p></form>`;
}
function practiceScreen() {
  const p = state.practice;
  const pos = p.queue.indexOf(keyOf(p.q));
  const next = p.queue[pos + 1];
  return `${head("問題を解く", `${p.from === "today" ? "今日の問題" : "教科別の演習"} ・ ${Math.max(1, pos + 1)} / ${Math.max(1, p.queue.length)}問`)}<div class="practice-toolbar"><button data-action="practice-back">一覧に戻る</button><small>番号で移動できます。途中の回答はこのブラウザに保存します。</small></div><nav class="question-navigator" aria-label="問題番号">${p.queue.map((key, i) => `<button data-action="solve" data-key="${esc(key)}" ${key === keyOf(p.q) ? 'aria-current="step"' : ""}>${i + 1}${state.store.data.attempts.some((a) => `${a.question_id}@${a.question_version}` === key) ? " ✓" : ""}</button>`).join("")}</nav><section class="panel practice-sheet">${p.saved ? `<h2>結果を記録しました</h2><p class="prose">${esc(p.q.prompt)}</p><div class="answer-block"><h3>解答</h3><p class="prose">${esc(p.q.answer)}</p><h3>解答解説・考え方</h3><p class="prose">${esc(p.q.explanation || "解説は未登録です。")}</p></div><div class="actions">${next ? `<button class="primary" data-action="solve" data-key="${esc(next)}">次の問題へ</button>` : ""}<button data-action="solve" data-key="${esc(keyOf(p.q))}">この問題をもう一度</button><button data-action="memorize" data-key="${esc(keyOf(p.q))}">この問題を覚える</button><button data-action="practice-back">一覧へ戻る</button></div>` : attemptForm(p.q)}</section>`;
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
  state.source =
    state.subject =
    state.unit =
    state.kind =
    state.originalResult =
      "";
  state.exactOnly = state.onlyMarked = false;
  state.memorySheet = id;
  state.memoryUnit = 0;
  state.tab = "memory";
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
document.addEventListener("click", async (event) => {
  const jump = event.target.closest('.recall-sheet a[href^="#recall-q-"]');
  if (jump) {
    const target = document.getElementById(jump.hash.slice(1));
    if (target) {
      event.preventDefault();
      for (
        let detail = target.closest("details");
        detail;
        detail = detail.parentElement.closest("details")
      )
        detail.open = true;
      target.scrollIntoView({ block: "center" });
      target.focus({ preventScroll: true });
    }
    return;
  }
  const button = event.target.closest("button[data-action]");
  if (!button || state.busy) return;
  const action = button.dataset.action;
  try {
    state.busy = true;
    button.disabled = true;
    if (action === "authoring-brief") {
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
    else if (action === "tab") {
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
      if (
        state.planView !== "today" &&
        state.store.data.study_records.some(
          (row) =>
            row.kind === "calendar" && row.record_key === "classroom-config",
        )
      )
        await refreshClassroom(false);
      await render(true);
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
    } else if (["paper-edit", "paper-plan", "paper-sub"].includes(action)) {
      state.paperEdit = action === "paper-edit" ? button.dataset.id : "";
      state.paperSeed = null;
      state.paperItem =
        action === "paper-plan"
          ? planContext(state).saved?.payload.items.find(
              (i) => i.id === button.dataset.id,
            )
          : null;
      if (action === "paper-sub") {
        const row = latestRecords(state.store.data.study_records, "paper").find(
          (r) => r.record_key === button.dataset.id,
        );
        if (row)
          state.paperSeed = {
            ...row.payload,
            sub: "",
            result: "unanswered",
            score: null,
            max: null,
            memo: "",
          };
      } else if (action === "paper-plan") {
        const range = state.paperItem?.range?.match(
          /p\.?\s*(\d+)(?:\s*[-–〜]\s*(\d+))?/i,
        );
        if (range)
          state.paperSeed = {
            first: Number(range[1]),
            last: Number(range[2] || range[1]),
            page: Number(range[1]),
          };
      }
      state.tab = "paper";
      await render(true);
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
    } else if (action === "practice-mode") {
      state.practiceMode = button.dataset.mode;
      state.source = state.subject = state.unit = state.kind = "";
      await render();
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
      state.unit = "";
      state.source = "";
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
    else if (action === "practice-back") {
      rememberDraft();
      state.tab = state.practice.from;
      state.practice = null;
      await render(true);
    } else if (action === "memorize") {
      const q = state.store.data.questions.find(
        (q) => keyOf(q) === button.dataset.key,
      );
      state.subject = schoolGroup(q.subject, q.course) || "";
      state.unit = q.unit;
      state.kind = "";
      state.originalResult = "";
      state.onlyMarked = false;
      state.source = q.source_id;
      state.exactOnly = false;
      state.memorySheet = `source:${q.source_id}`;
      const targetUnit = memoryUnits(sheetData(state.store.data, state)).find(
        (unit) =>
          unit.panes.some((pane) =>
            pane.items.some((item) => keyOf(item.q) === keyOf(q)),
          ),
      );
      state.memoryUnit = targetUnit?.index ?? 0;
      resetMemory();
      state.tab = "memory";
      state.practice = null;
      await render(true);
      document
        .querySelector(`[data-memory-key="${CSS.escape(keyOf(q))}"]`)
        ?.scrollIntoView({ block: "start" });
    } else if (action === "memory-unit") {
      const index = Number(button.dataset.unit);
      await selectMemoryUnit(
        index,
        button.closest(".recall-next")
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
        "memory-plus",
        "memory-minus",
      ].includes(action)
    ) {
      const sheet = sheetData(state.store.data, state);
      const activeUnit = memoryScope(memoryUnits(sheet), state.memoryUnit);
      const items = state.onlyMarked
        ? sheet.visible
            .flatMap((section) => section.items)
            .filter(
              (item) =>
                mistakeCount(
                  state.store.data.recall_events,
                  item.q,
                  item.b.id,
                ) > 0,
            )
        : (activeUnit?.panes.flatMap((section) => section.items) ?? []);
      let focusNumber = state.memoryActive;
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
        if (state.memoryOpen.has(focusNumber)) {
          state.memoryOpen.delete(focusNumber);
          if (state.memoryActive === focusNumber) state.memoryActive = "";
        } else {
          state.memoryOpen.add(focusNumber);
          state.memorySeen.add(`${sheet.key}:${focusNumber}`);
          state.memoryActive = focusNumber;
        }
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
      const focus = ["flip-blank", "memory-close"].includes(action)
        ? document.querySelector('[data-number="' + focusNumber + '"]')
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
      const p = state.tab === "practice" ? state.practice : state.modal;
      const form = button.closest("form");
      revealAttempt(form, p.q);
      rememberDraft();
      form.elements.score.focus();
    } else if (action === "sync") {
      try {
        await state.store.flush();
        await state.store.load();
      } catch (error) {
        rememberDraft();
        await render();
        throw error;
      }
      if (state.store.demo) await state.store.plan(jstDay(), state.budget);
      rememberDraft();
      await render();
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
    } else if (action === "export")
      download(state.store.export(), `4Study-${jstDay()}.json`);
    else if (action === "sample-json")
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
    } else if (action === "activity")
      modal(
        `<h2 style="margin-top:20px">解答以外の学習を記録</h2><form id="activity-form" class="stack"><label>教科<select name="subject" required>${options(subjects(), state.subject, "選択してください")}</select></label><label>単元<input name="unit" maxlength="100"></label><label>種類<select name="kind"><option value="reading">解説を読んだ</option><option value="memorization">暗記</option><option value="paper">紙で演習した</option><option value="other">その他</option></select></label><label>学習時間（分）<input type="number" name="minutes" min="1" max="1440" required></label><label>出典ID（任意）<input name="source_id" maxlength="200"></label><button class="primary" type="submit">学習を記録する</button><p role="alert" class="error" id="activity-error"></p></form>`,
      );
  } catch (error) {
    notice(error.message);
  } finally {
    state.busy = false;
    if (button.isConnected)
      button.disabled = button.dataset.keepDisabled === "true";
  }
});
document.addEventListener("change", async (event) => {
  const el = event.target;
  if (["source", "memory-sheet", "exact-only"].includes(el.id)) {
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
        state.busy = false;
        if (state.store === store) {
          await render();
          document.getElementById(el.id)?.focus();
        }
      }
      return;
    }
    if (el.id === "source") {
      state.source = el.value;
      state.memorySheet = "";
      state.memoryUnit = 0;
    }
    if (el.id === "memory-sheet") {
      state.memorySheet = el.value;
      state.memoryUnit = 0;
    }
    if (state.tab === "memory") resetMemory();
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
    if (!el.checked && state.kind === "variant") state.kind = "";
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
  if (["subject", "unit", "kind", "days"].includes(el.id)) {
    state[el.id] = el.id === "days" ? Number(el.value) : el.value;
    if (el.id === "subject") {
      state.unit = "";
      state.source = "";
      state.memorySheet = "";
    }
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
    button = form.querySelector("button[type=submit]");
  state.busy = true;
  if (button) button.disabled = true;
  try {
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
    if (form.id === "memory-paper") {
      const { sheet } = sheetData(state.store.data, state);
      const items = new Map(
        sheet.sections.flatMap((section) =>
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
      const { q, old, started } =
        state.tab === "practice" ? state.practice : state.modal;
      if (form.querySelector("#grading").hidden)
        throw new Error("解答を確認してから記録してください。");
      const raw = data.get("score").trim(),
        score = raw === "" ? null : Number(raw);
      if (
        score !== null &&
        (!Number.isFinite(score) || score < 0 || score > q.max_points)
      )
        throw new Error("配点の範囲内で得点を入力してください。");
      const row = {
        id: crypto.randomUUID(),
        question_id: q.id,
        question_version: q.version,
        attempted_at: old?.attempted_at || new Date().toISOString(),
        response: data.get("response"),
        score,
        max_points: q.max_points,
        grading: score === null ? "ungraded" : data.get("grading"),
        confidence: data.get("confidence"),
        hint: data.has("hint"),
        seconds:
          old?.seconds ??
          Math.min(86400, Math.floor((Date.now() - started) / 1000)),
        supersedes: old?.id || null,
      };
      let syncError;
      try {
        await state.store.record("attempts", row);
      } catch (e) {
        if (!state.store.data.attempts.some((a) => a.id === row.id)) throw e;
        syncError = e.message;
      }
      if (old) form.closest("dialog").close();
      else {
        state.practice.saved = true;
        state.practiceDrafts.delete(keyOf(q));
        state.store.write(
          "practice",
          state.practiceDrafts.size
            ? {
                key: state.practiceDrafts.keys().next().value,
                from: state.practice.from,
                queue: state.practice.queue,
                drafts: [...state.practiceDrafts],
              }
            : null,
        );
        if (
          state.practice.from === "today" &&
          (!state.store.demo || state.usePlanner)
        ) {
          try {
            await state.store.saveStudy("progress", "review:" + keyOf(q), {
              status: "done",
              day: jstDay(),
              finished: q.source_question,
            });
          } catch (error) {
            syncError ||= error.message;
          }
        }
      }
      await render(true);
      notice(syncError || "学習結果を記録しました。");
    }
    if (form.id === "activity-form") {
      const row = {
        id: crypto.randomUUID(),
        occurred_at: new Date().toISOString(),
        subject: data.get("subject"),
        unit: data.get("unit"),
        kind: data.get("kind"),
        minutes: Number(data.get("minutes")),
        source_id: data.get("source_id"),
      };
      let syncError;
      try {
        await state.store.record("activities", row);
      } catch (e) {
        if (!state.store.data.activities.some((a) => a.id === row.id)) throw e;
        syncError = e.message;
      }
      form.closest("dialog").close();
      await render();
      notice(syncError || "学習活動を記録しました。");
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
    state.busy = false;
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
