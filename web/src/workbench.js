import { jstDay, keyOf } from "./core.js";
import {
  availableMinutes,
  dateCandidate,
  latestRecords,
  nextMilestone,
  paperSummary,
  proposePlan,
  remainingPages,
  shiftDay,
  weekStart,
} from "./planner.js";
import {
  figureFootprint,
  hasFigureSize,
  recallBlanks,
  validWorksheetFigure,
} from "./practice.js";

const states = {
  todo: "未着手",
  partial: "途中",
  done: "完了",
  skipped: "見送り",
};
const outcomes = {
  correct: "正解",
  partial: "部分点",
  incorrect: "不正解",
  unanswered: "未回答",
};
const daysJP = ["日", "月", "火", "水", "木", "金", "土"];
const number = (data, key) =>
  data.get(key) === "" || !data.has(key) ? null : Number(data.get(key));
const dateText = (day) =>
  `${Number(day.slice(5, 7))}/${Number(day.slice(8))}（${daysJP[new Date(`${day}T00:00:00Z`).getUTCDay()]}）`;
const active = (store, kind) => latestRecords(store.data.study_records, kind);
const find = (store, kind, key) =>
  active(store, kind).find((row) => row.record_key === key);
const actionButton = (action, label, attributes = "") =>
  `<button data-action="${action}" ${attributes}>${label}</button>`;
const option = (key, label, selected, esc) =>
  `<option value="${esc(key)}" ${selected === key ? "selected" : ""}>${esc(label)}</option>`;

export function planContext(state) {
  const today = jstDay();
  const period = state.planView === "week" ? "week" : "day";
  const start =
    period === "week"
      ? weekStart(today)
      : shiftDay(today, state.planView === "tomorrow" ? 1 : 0);
  const key = `${period}:${start}`;
  const saved = find(state.store, "plan", key);
  const calendar = find(state.store, "calendar", "busy")?.payload.busy ?? [];
  const days = Array.from({ length: period === "week" ? 7 : 1 }, (_, i) =>
    shiftDay(start, i),
  );
  const budgets = Object.fromEntries(
    days.map((d) => {
      const availability = find(state.store, "calendar", d)?.payload;
      const minutes = availability
        ? availableMinutes(
            availability.from,
            availability.to,
            [...calendar, ...(availability.busy ?? [])],
            availability.override,
            d,
          )
        : Math.min(
            state.budget,
            availableMinutes("17:00", "21:00", calendar, null, d),
          );
      return [d, d < today ? 0 : minutes];
    }),
  );
  return { key, start, period, saved, days, budgets, today };
}

function progressForm(item, p, esc) {
  return `<details class="progress-form"><summary>${p?.status ? "記録を更新" : "進捗を記録"}</summary><form id="progress-${esc(item.id)}" data-work="progress" data-key="${esc(item.id)}" data-task="${esc(item.task || "")}" data-day="${item.day}" class="stack">
    <div class="form-grid"><label>状態<select name="status">${Object.entries(
      states,
    )
      .map(([key, label]) => option(key, label, p?.status, esc))
      .join("")}</select></label>
    <label>使った時間（分）<input name="spent" type="number" min="0" max="1440" value="${p?.spent ?? ""}"></label>
    <label>残り時間（分）<input name="remainingMinutes" type="number" min="1" max="1440" value="${p?.remainingMinutes ?? ""}"></label>
    <label>済んだ範囲<input name="finished" maxlength="200" value="${esc(p?.finished)}"></label>
    <label>残りの量<input name="remaining" maxlength="200" value="${esc(p?.remaining)}"></label>
    <label>再開箇所<input name="resume" maxlength="200" value="${esc(p?.resume)}"></label></div><button type="submit">進捗を保存</button><p class="error" role="alert"></p>
  </form></details>`;
}

export function planView(state, { esc, head }) {
  const context = planContext(state);
  const { key, saved, start, budgets, days, period } = context;
  const proposal = state.planDraft?.key === key ? state.planDraft : null;
  const draft =
    proposal?.value ?? (!saved ? proposePlan(state.store.data, context) : null);
  const plan = draft || saved?.payload;
  const progress = new Map(
    active(state.store, "progress").map((r) => [r.record_key, r.payload]),
  );
  const completed = plan.items.filter(
    (item) => progress.get(item.id)?.status === "done",
  ).length;
  const used = plan.items.reduce((sum, item) => sum + item.minutes, 0);
  const edited = new Map(
    (saved?.payload.items ?? []).map((item) => [item.id, item]),
  );
  const difference =
    draft && saved
      ? [
          ...draft.items
            .filter(
              (i) =>
                !edited.has(i.id) ||
                edited.get(i.id).day !== i.day ||
                edited.get(i.id).minutes !== i.minutes,
            )
            .map((i) => `${i.title} → ${dateText(i.day)}・${i.minutes}分`),
          ...saved.payload.items
            .filter((i) => !draft.items.some((d) => d.id === i.id))
            .map(
              (i) =>
                `${i.title} → ${draft.waiting.find((w) => w.id === i.id)?.issue || "今回の案から外す"}`,
            ),
        ]
      : [];
  const glyph = { today: "今日", tomorrow: "明日", week: "今週" };
  return `${head(state.planView === "today" ? "今日の学習" : `${glyph[state.planView]}の計画`, period === "week" ? `${dateText(start)} – ${dateText(shiftDay(start, 6))}` : dateText(start))}
  <div class="segmented" aria-label="計画の期間">${Object.entries(glyph)
    .map(([view, label]) =>
      actionButton(
        "plan-view",
        label,
        `data-view="${view}" aria-pressed="${view === state.planView}"`,
      ),
    )
    .join("")}</div>
  <section class="day-overview"><div><span class="date-chip">${draft ? (saved ? "見直し案" : "計画案") : `確定 · 第${saved.revision}版`}</span><h2>${used}<small> 分の学習</small></h2><p>${plan.items.length}件の予定 · ${completed}件完了</p></div><div class="actions">${actionButton("tab", "課題を追加", 'data-tab="inbox"')}${actionButton("plan-view", "明日の計画を見る", 'data-view="tomorrow"')}${saved ? actionButton("plan-edit", "計画を修正") : ""}</div></section>
  <div class="desk-columns"><section class="panel plan-panel"><div class="section-title"><h2>${draft ? "候補を確認" : "取り組むこと"}</h2>${saved && draft ? actionButton("plan-cancel", "確定版に戻る") : ""}</div>
  ${difference.length ? `<details open class="callout"><summary>確定版からの変更</summary><ul>${difference.map((item) => `<li>${esc(item)}</li>`).join("")}</ul></details>` : ""}
  ${draft ? `<form id="plan-confirm" data-work="plan-confirm" data-key="${key}" class="stack">` : ""}
  ${
    plan.items
      .map((item, index) => {
        const p = progress.get(item.id);
        return `<article class="plan-row"><div class="plan-time">${dateText(item.day)}<strong>${item.minutes}<small>分</small></strong></div><div class="plan-content"><h3>${esc(item.title)}</h3><p class="meta">${esc(item.range || "範囲未入力")} · ${esc(item.reason)}${item.due ? ` · 期限 ${dateText(item.due)}` : ""}</p>${p?.resume ? `<p>再開 ${esc(p.resume)}${p.remaining ? ` · 残り ${esc(p.remaining)}` : ""}</p>` : ""}${p ? `<span class="badge">${states[p.status]}</span>` : ""}
    ${
      draft
        ? item.locked
          ? "<small>実施済みの時間</small>"
          : `<div class="plan-edit-row"><label class="check"><input type="checkbox" name="choose-${index}" checked>計画に入れる</label><label>時間（分）<input name="time-${index}" type="number" min="1" max="1440" value="${item.minutes}"></label><label>順序<input name="order-${index}" type="number" min="1" value="${index + 1}"></label>${
              period === "week"
                ? `<label>日付<select name="day-${index}">${days
                    .filter((d) => d >= context.today)
                    .map((d) => option(d, dateText(d), item.day, esc))
                    .join("")}</select></label>`
                : ""
            }</div>`
        : `<div class="actions">${item.question ? actionButton("solve", "解く", `data-key="${esc(item.question)}"`) + actionButton("memorize", "覚える", `data-key="${esc(item.question)}"`) : ""}${actionButton("paper-plan", "紙の正誤を記録", `data-id="${esc(item.id)}"`)}</div>${progressForm(item, p, esc)}`
    }
    </div></article>`;
      })
      .join("") ||
    `<p class="empty">使える時間と、課題・復習候補を確認してください。</p>`
  }
  ${draft ? `<button class="primary" type="submit">この計画を確定</button><p class="error" role="alert"></p></form>` : ""}
  ${plan.waiting.length ? `<div class="plan-wait"><h3>見積もり待ち・未割当</h3>${plan.waiting.map((item) => `<p><strong>${esc(item.title)}</strong> · ${esc(item.issue)}${item.due ? ` · 期限 ${dateText(item.due)}` : ""}${item.suggested ? ` · 次の候補 ${dateText(item.suggested)}` : ""}</p>`).join("")}</div>` : ""}
  </section><aside class="desk-aside"><section class="panel"><h2>使える時間</h2><ul class="metric-list">${days.map((day) => `<li><span>${dateText(day)}</span><strong>${budgets[day]}分</strong></li>`).join("")}</ul>
    <details><summary>予定と学習時間を入力</summary><form id="availability-form" data-work="availability" class="stack">
    <label>日付<select name="day">${days.map((d) => option(d, dateText(d), start, esc)).join("")}</select></label>
    <div class="two"><label>開始<input name="from" type="time" value="17:00" required></label><label>終了<input name="to" type="time" value="20:00" required></label></div>
    <label>予定で使えない時間（例 18:00-19:00）<textarea name="busy" rows="2" maxlength="500"></textarea></label>
    <label>上書き（使える分数）<input name="override" type="number" min="0" max="1440" placeholder="${state.budget}"></label>
    <button type="submit">時間を保存して案を更新</button><p role="alert" class="error"></p></form></details>
    <p class="meta">${find(state.store, "calendar", "busy") ? "Googleカレンダーの取得済み時間帯を使用" : "カレンダー未連携 · 手入力で設定できます"}</p></section>
    <section class="panel"><h2>計画の根拠</h2><p class="muted">提出期限、目標の残り、確認済みの復習から候補を選びます。</p><div class="actions">${actionButton("tab", "目標を開く", 'data-tab="goals"')}${period === "week" ? actionButton("consult", "相談用にコピー", 'data-topic="week"') : ""}</div></section></aside></div>`;
}

export function inboxView(state, { esc, head }) {
  const { store } = state;
  const tasks = active(store, "task").sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  const posts = active(store, "classroom");
  const statuses = {
    waiting: "更新待ち",
    running: "取得中",
    success: "取得済み",
    failed: "取得失敗",
  };
  const [last, success] = state.classroom ?? [];
  return `${head("受信箱", "提出課題、Classroom、テストを登録する")}
  <section class="panel quick-capture"><h2>課題を追加</h2><form id="task-capture" data-work="task-capture"><label for="task-text" class="sr-text">課題の内容</label><input id="task-text" name="raw" maxlength="1000" placeholder="例　数学 p.42–45、金曜まで" required><button type="submit" class="primary">追加</button><p role="alert" class="error"></p></form><p id="deadline-candidate" class="meta" aria-live="polite"></p><div class="actions">${actionButton("test-new", "テストを登録")}</div></section>
  <div class="desk-columns"><section class="panel"><h2>登録した課題</h2>${
    tasks
      .map((row) => {
        const t = row.payload;
        const p = find(store, "progress", `task:${row.record_key}`)?.payload;
        return `<article class="plan-row"><div class="plan-content"><h3>${esc(t.title)}</h3><p class="meta">${esc(t.due ? `期限 ${dateText(t.due)}` : "期限未設定")}${t.proposed ? ` · 候補 ${dateText(t.proposed)}` : ""} · ${t.minutes ? `${t.minutes}分` : "見積もり待ち"}${p ? ` · ${states[p.status]}` : ""}</p>
    <details><summary>詳細を編集</summary><form id="task-${esc(row.record_key)}" data-key="${esc(row.record_key)}" data-work="task-edit" class="stack"><label>タイトル<input name="title" maxlength="1000" required value="${esc(t.title)}"></label><p class="meta">入力原文 ${esc(t.raw)}</p><div class="form-grid"><label>期限<input name="due" type="date" value="${esc(t.due || t.proposed)}"></label><label>所要時間（分）<input name="minutes" type="number" min="1" max="1440" value="${t.minutes ?? ""}"></label><label>教材・ページ<input name="range" maxlength="200" value="${esc(t.range)}"></label><label>科目・単元<input name="unit" maxlength="200" value="${esc(t.unit)}"></label></div><label>本人のメモ<textarea name="memo" maxlength="2000">${esc(t.memo)}</textarea></label><button type="submit">課題の詳細を保存</button><p role="alert" class="error"></p></form></details></div></article>`;
      })
      .join("") || '<p class="empty">登録した課題はありません。</p>'
  }</section><aside class="desk-aside"><section class="panel"><h2>Classroom</h2><p class="meta">${esc(statuses[last?.status] || (store.onDevice ? "この端末では接続未設定" : "更新履歴なし"))}${success?.finished_at ? ` · 最終成功 ${esc(new Date(success.finished_at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }))}` : ""}</p>
 ${!store.onDevice ? actionButton("classroom-refresh", "Classroomを更新") : ""}<details><summary>投稿を貼り付ける</summary><form id="classroom-paste" data-work="classroom-paste" class="stack"><label>課題名<input name="title" required maxlength="1000"></label><label>元投稿のリンク<input name="link" type="url" maxlength="500"></label><label>自分用の要点<textarea name="summary" maxlength="2000"></textarea></label><label>期限<input name="due" type="date"></label><button type="submit">受信箱に追加</button><p role="alert" class="error"></p></form></details>
 ${["adopted", "review", "excluded"]
   .map((status) => {
     const matched = posts.filter((row) => row.payload.status === status);
     return matched.length
       ? `<details ${status === "adopted" ? "open" : ""}><summary>${{ adopted: "学習関連", review: "要確認", excluded: "除外済み" }[status]} ${matched.length}件</summary>${matched
           .map((row) => {
             const p = row.payload;
             return `<article class="classroom-post"><strong>${esc(p.title || row.record_key)}</strong><p class="meta">${esc(p.course)} · ${esc(p.kind)} ${p.due ? `· ${dateText(p.due)}` : ""}</p><p>${esc(p.summary)} ${esc(p.range)}</p>${safeLink(p.link) ? `<a href="${esc(p.link)}" target="_blank" rel="noreferrer">元投稿を開く</a>` : ""}${(
               p.attachments ?? []
             )
               .filter(safeLink)
               .map(
                 (url, i) =>
                   ` <a href="${esc(url)}" target="_blank" rel="noreferrer">資料${i + 1}</a>`,
               )
               .join(
                 "",
               )}<div class="actions">${status === "excluded" ? actionButton("classroom-restore", "一覧に戻す", `data-id="${esc(row.record_key)}"`) : actionButton("classroom-adopt", "課題に追加", `data-id="${esc(row.record_key)}"`) + actionButton("classroom-exclude", "除外", `data-id="${esc(row.record_key)}"`)}</div>${status !== "excluded" ? `<details><summary>要約を訂正</summary><form class="stack" data-work="classroom-edit" data-key="${esc(row.record_key)}"><label>要点<textarea name="summary" maxlength="2000">${esc(p.summary)}</textarea></label><label>範囲<input name="range" maxlength="200" value="${esc(p.range)}"></label><button type="submit">保存</button><p role="alert" class="error"></p></form></details>` : ""}</article>`;
           })
           .join("")}</details>`
       : "";
   })
   .join("")}</section></aside></div>`;
}

function safeLink(url) {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

export function goalsView(state, { esc, head }) {
  const goals = active(state.store, "goal");
  const parents = goals.filter((g) => !g.payload.parent);
  const edit =
    state.goalEdit && goals.find((g) => g.record_key === state.goalEdit);
  const g = edit?.payload ?? {};
  return `${head("目標", "長期目標から中期の到達点と教材範囲を決める")}
  <div class="desk-columns"><section class="panel"><h2>目標と到達点</h2>${
    parents
      .map((row) => {
        const p = row.payload;
        return `<article class="goal-row"><h3>${esc(p.title)}</h3><p class="meta">期限 ${dateText(p.due)} · 優先度 ${p.priority} · 第${row.revision}版</p><p>${esc(p.measure)}</p><div class="actions">${actionButton("goal-edit", "目標を編集", `data-id="${esc(row.record_key)}"`)}${actionButton("goal-child", "到達点を追加", `data-id="${esc(row.record_key)}"`)}</div><ul>${goals
          .filter((r) => r.payload.parent === row.record_key)
          .map(
            (r) =>
              `<li><strong>${esc(r.payload.title)}</strong> · ${dateText(r.payload.due)} · ${esc(r.payload.range || "範囲未入力")}${r.payload.due > p.due ? " · 親目標の期限を超過" : ""} ${actionButton("goal-edit", "編集", `data-id="${esc(r.record_key)}"`)}</li>`,
          )
          .join("")}</ul></article>`;
      })
      .join("") ||
    '<p class="empty">長期目標を登録すると中期の到達点を追加できます。</p>'
  }</section>
  <section class="panel"><h2>${edit ? "目標を編集" : "目標を追加"}</h2><form id="goal-form" data-work="goal" data-key="${esc(edit?.record_key)}" class="stack">
  <label>親目標<select name="parent">${option("", "長期目標として登録", g.parent ?? state.goalParent ?? "", esc)}${parents
    .filter((r) => r.record_key !== edit?.record_key)
    .map((r) =>
      option(r.record_key, r.payload.title, g.parent ?? state.goalParent, esc),
    )
    .join("")}</select></label>
  <label>目標・到達点<input name="title" maxlength="200" required value="${esc(g.title)}"></label>
  <label>期限<input name="due" required type="date" value="${esc(g.due ?? nextMilestone(parents.find((r) => r.record_key === state.goalParent)?.payload.due))}"></label>
  <label>達成の確認方法<input name="measure" maxlength="500" required value="${esc(g.measure)}"></label><label>優先度（1〜5）<input name="priority" type="number" min="1" max="5" required value="${g.priority ?? 3}"></label>
  <label>科目・単元<input name="unit" maxlength="200" value="${esc(g.unit)}"></label><label>教材・範囲<input name="range" maxlength="200" value="${esc(g.range)}"></label>
  <div class="two"><label>残りページ・問題数<input name="remaining" type="number" min="1" max="10000" value="${g.remaining ?? ""}"></label><label>範囲全体の目安（分）<input name="minutes" type="number" min="1" max="10000" value="${g.minutes ?? ""}"></label></div><button class="primary" type="submit">目標を保存</button><p role="alert" class="error"></p></form></section></div>`;
}

export function paperView(state, { esc, head }) {
  const rows = active(state.store, "paper");
  const grouped = paperSummary(state.store.data.study_records);
  const item = state.paperItem;
  const related = Map.groupBy(rows, ({ payload }) =>
    JSON.stringify([payload.material, payload.page, payload.number]),
  );
  const p = state.paperEdit
    ? (find(state.store, "paper", state.paperEdit)?.payload ?? {})
    : (state.paperSeed ?? {});
  return `${head("正誤記録シート", "紙で解いた大問・小問を記録する")}
  <div class="desk-columns"><section class="panel"><h2>${state.paperEdit ? "正誤を訂正" : "正誤を入力"}</h2><form id="paper-form" data-work="paper" data-key="${esc(state.paperEdit)}" data-plan="${esc(p.plan ?? item?.id)}" class="stack">
    <div class="form-grid"><label>教材名<input name="material" required maxlength="160" value="${esc(p.material ?? item?.title)}" ${state.paperEdit ? "readonly" : ""}></label><label>科目・単元<input name="unit" maxlength="200" value="${esc(p.unit)}"></label>
    <label>最初のページ<input name="first" type="number" min="1" value="${p.first ?? ""}"></label><label>最後のページ<input name="last" type="number" min="1" value="${p.last ?? ""}"></label><label>再開ページ<input name="restart" type="number" min="1" value="${p.restart ?? ""}"></label>
    <label>設問ページ<input name="page" type="number" min="1" required value="${p.page ?? ""}" ${state.paperEdit ? "readonly" : ""}></label><label>大問番号<input name="number" required maxlength="60" value="${esc(p.number)}" ${state.paperEdit ? "readonly" : ""}></label><label>小問番号（任意）<input name="sub" maxlength="60" value="${esc(p.sub)}" ${state.paperEdit ? "readonly" : ""}></label>
    <label>全小問数（分かる場合）<input name="subCount" type="number" min="1" max="100" value="${p.subCount ?? ""}"></label><label>結果<select name="result">${Object.entries(
      outcomes,
    )
      .map(([key, label]) => option(key, label, p.result, esc))
      .join(
        "",
      )}</select></label><label>得点<input name="score" type="number" min="0" step="any" value="${p.score ?? ""}"></label><label>配点<input name="max" type="number" min="0.01" step="any" value="${p.max ?? ""}"></label></div>
    <label>メモ<textarea name="memo" maxlength="2000">${esc(p.memo)}</textarea></label><button class="primary" type="submit">正誤を保存</button><p role="alert" class="error"></p>
    </form></section><section class="panel"><h2>教材の記録</h2><p class="meta">採点済みの大問 ${grouped.reduce((sum, g) => sum + g.count, 0)}件</p>${[
      ...related.values(),
    ].map((entries) => {
      const info = entries[0].payload;
      const main = entries.find(({ payload }) => !payload.sub);
      const results = (row) => {
        const value = row.payload;
        return `<p>${value.sub ? `小問${esc(value.sub)} · ` : ""}${outcomes[value.result]}${value.score != null ? ` · ${value.score}/${value.max}点` : value.result !== "unanswered" ? " · 配点なし" : ""}${value.restart ? ` · 再開 p.${value.restart}` : ""} ${actionButton("paper-edit", "訂正", `data-id="${esc(row.record_key)}"`)}</p>`;
      };
      const parts = entries.filter(({ payload }) => payload.sub);
      return `<article class="history-item"><h3>${esc(info.material)} · p.${info.page} 大問${esc(info.number)}</h3>${main ? results(main) : ""}
        <details><summary>小問 ${parts.length}件</summary>${parts.map(results).join("")}${actionButton("paper-sub", "小問を追加", `data-id="${esc(entries[0].record_key)}"`)}</details></article>`;
    })})
        .join("") || '<p class="empty">紙の演習記録はありません。</p>'
    }</section></div>`;
}

export function authorView({ esc, head }, brief) {
  return `${head("教材を作る", "資料と範囲を指定し、確認済みの教材を登録する")}
  <div class="desk-columns"><section class="panel"><h2>教材の依頼を準備</h2><form id="brief-form" data-work="brief" class="stack"><label>資料名・原本ID<input name="source" maxlength="200" required></label><label>対象ページ・単元<input name="range" maxlength="200" required></label><label>教材の種類<select name="kind"><option>暗記シート</option><option>演習問題</option></select></label><button type="submit">依頼文を確認</button><p role="alert" class="error"></p></form><details><summary>問題データの形式</summary><pre class="prose">${esc(brief)}</pre></details></section>
  <section class="panel"><h2>内容確認と登録</h2><p>原本の本文、数値、解答、途中式、図表、出典ページを照合してください。</p><label>演習問題JSON<input id="question-file" type="file" accept="application/json,.json"></label><div id="import-preview"></div>
  <label>暗記シートJSON<input id="sheet-file" type="file" accept="application/json,.json"></label><div id="sheet-preview"></div><details><summary>暗記シートの形式</summary><pre class="prose">${esc(JSON.stringify({ id: "sheet-01", title: "教材名", source_id: "original-01", sections: [{ title: "第1節", page: "2", items: [{ number: 1, question: "question-id@1", blank: "blank-id" }] }] }, null, 2))}</pre><p>各項目は登録済みの問題と空欄を参照します。図では x・y で中心の位置を、width・height で付箋の幅と高さを、図に対する百分率で指定できます。</p></details></section></div>`;
}

export function validateSheet(input, questions) {
  if (
    !/^[A-Za-z0-9_-]{1,100}$/.test(input?.id ?? "") ||
    typeof input.title !== "string" ||
    !input.title.trim() ||
    input.title.length > 200 ||
    typeof input.source_id !== "string" ||
    !input.source_id ||
    input.source_id.length > 200 ||
    !Array.isArray(input.sections) ||
    !input.sections.length ||
    input.sections.length > 100
  )
    throw new Error("シートID、タイトル、出典、範囲を確認してください。");
  const used = new Set();
  const references = new Set();
  const verified = new Map(
    questions.filter((q) => q.status === "verified").map((q) => [keyOf(q), q]),
  );
  const sections = input.sections.map(
    ({ title, page, figure, alt, figures, items, practice }) => {
      const images = figures ?? (figure ? [{ src: figure, alt }] : []);
      if (
        typeof title !== "string" ||
        !title.trim() ||
        title.length > 200 ||
        !String(page ?? "").trim() ||
        String(page).length > 50 ||
        !Array.isArray(items) ||
        !items.length ||
        items.length > 1000 ||
        !Array.isArray(images) ||
        images.length > 12 ||
        images.some(
          (image) =>
            !image ||
            !validWorksheetFigure(image.src) ||
            image.src.length > 750000 ||
            (image.alt != null &&
              (typeof image.alt !== "string" || image.alt.length > 200)) ||
            (image.title != null &&
              (typeof image.title !== "string" || image.title.length > 200)) ||
            ((image.width != null || image.height != null) &&
              !hasFigureSize(image)),
        ) ||
        (practice != null &&
          [practice.prompt, practice.answer].some(
            (value) =>
              typeof value !== "string" || !value.trim() || value.length > 2000,
          ))
      )
        throw new Error(
          "範囲、出典ページ、図（PNG・JPEG・WebP）を確認してください。",
        );
      return {
        title,
        page: String(page),
        figures: images.map(({ src, alt, title, width, height }) => ({
          src,
          alt: alt || "",
          ...(title ? { title } : {}),
          ...(width != null ? { width, height } : {}),
        })),
        ...(practice
          ? { practice: { prompt: practice.prompt, answer: practice.answer } }
          : {}),
        items: items.map(
          ({
            number,
            question,
            blank,
            x,
            y,
            figureIndex,
            line,
            width,
            height,
          }) => {
            const q = verified.get(question);
            const ref = `${question}:${blank}`;
            const diagram = x != null || y != null;
            const imageIndex = figureIndex ?? 0;
            const box = figureFootprint({ x, y, width, height });
            if (
              !Number.isInteger(number) ||
              number < 1 ||
              number > 999999 ||
              used.has(number) ||
              !q ||
              !recallBlanks(q).some((b) => b.id === blank) ||
              references.has(ref) ||
              (line != null && (!Number.isSafeInteger(line) || line < 0)) ||
              ((width != null || height != null) && (!diagram || !box)) ||
              (diagram &&
                (!Number.isInteger(imageIndex) ||
                  !images[imageIndex] ||
                  [x, y].some((v) => !Number.isFinite(v) || v < 0 || v > 100)))
            )
              throw new Error(
                `番号 ${number} の重複、問題版、空欄ID、図の座標を確認してください。`,
              );
            used.add(number);
            references.add(ref);
            return {
              number,
              question,
              blank,
              x: x ?? null,
              y: y ?? null,
              figureIndex: diagram ? imageIndex : null,
              line: line ?? null,
              ...box,
            };
          },
        ),
      };
    },
  );
  const normalized = {
    id: input.id,
    title: input.title,
    source_id: input.source_id,
    sections,
  };
  if (new TextEncoder().encode(JSON.stringify(normalized)).length > 850000)
    throw new Error("図を含むシート全体を850 KB以内にしてください。");
  return normalized;
}

export async function applyWorkbench(
  form,
  data,
  state,
  { render, notice, consultation },
) {
  const store = state.store;
  const str = (name) => String(data.get(name) ?? "").trim();
  const key = form.dataset.key;
  switch (form.dataset.work) {
    case "task-capture": {
      const raw = str("raw");
      if (!raw) throw new Error("課題の内容を入力してください。");
      await store.saveStudy("task", crypto.randomUUID(), {
        raw,
        title: raw,
        proposed: dateCandidate(raw),
      });
      break;
    }
    case "task-edit": {
      const old = find(store, "task", key);
      if (!str("title")) throw new Error("タイトルを入力してください。");
      await store.saveStudy(
        "task",
        key,
        {
          ...old.payload,
          title: str("title"),
          due: str("due"),
          proposed: "",
          minutes: number(data, "minutes"),
          range: str("range"),
          unit: str("unit"),
          memo: str("memo"),
        },
        old.revision,
      );
      break;
    }
    case "classroom-paste": {
      if (str("link") && !safeLink(str("link")))
        throw new Error("HTTPSの投稿リンクを入力してください。");
      await store.saveStudy("task", crypto.randomUUID(), {
        raw: str("title"),
        title: str("title"),
        link: str("link"),
        due: str("due"),
        memo: str("summary"),
      });
      break;
    }
    case "classroom-edit": {
      const row = find(store, "classroom", key);
      await store.saveStudy(
        "classroom",
        key,
        {
          ...row.payload,
          summary: str("summary"),
          range: str("range"),
          corrected: true,
        },
        row.revision,
      );
      break;
    }
    case "goal": {
      const parent = str("parent");
      const due = str("due");
      if (!str("title") || !str("measure"))
        throw new Error("目標と確認方法を入力してください。");
      if (
        parent &&
        (due > find(store, "goal", parent)?.payload.due ||
          active(store, "goal").some((r) => r.payload.parent === key) ||
          find(store, "goal", parent)?.payload.parent)
      )
        throw new Error("長期目標の期限と親子関係を確認してください。");
      await store.saveStudy("goal", key || crypto.randomUUID(), {
        parent,
        due,
        title: str("title"),
        measure: str("measure"),
        unit: str("unit"),
        range: str("range"),
        priority: number(data, "priority"),
        remaining: number(data, "remaining"),
        minutes: number(data, "minutes"),
      });
      state.goalEdit = state.goalParent = "";
      break;
    }
    case "availability": {
      const day = str("day");
      const from = str("from"),
        to = str("to");
      if (from >= to && number(data, "override") === null)
        throw new Error("終了は開始より後にしてください。");
      const busy = str("busy")
        .split("\n")
        .filter((line) => line.trim())
        .map((line) => {
          const match = line
            .trim()
            .match(
              /^([01]\d|2[0-3]):([0-5]\d)\s*[-–〜]\s*([01]\d|2[0-3]):([0-5]\d)$/,
            );
          if (!match)
            throw new Error(
              "予定を1行ずつ「18:00-19:00」の形式で入力してください。",
            );
          const start = `${day}T${match[1]}:${match[2]}:00+09:00`;
          const end = `${day}T${match[3]}:${match[4]}:00+09:00`;
          if (end <= start)
            throw new Error("予定の終了時刻を確認してください。");
          return { start, end };
        });
      await store.saveStudy("calendar", day, {
        from,
        to,
        busy,
        override: number(data, "override"),
      });
      const context = planContext(state);
      state.planDraft = {
        key: context.key,
        base: context.saved?.revision ?? 0,
        value: proposePlan(store.data, context),
      };
      break;
    }
    case "plan-confirm": {
      const context = planContext(state);
      if (key !== context.key)
        throw new Error("日付が変わりました。案を表示し直してください。");
      const draft = state.planDraft ?? {
        key,
        base: 0,
        value: proposePlan(store.data, context),
      };
      const items = draft.value.items.flatMap((item, i) =>
        item.locked
          ? [{ ...item, order: 0 }]
          : data.has(`choose-${i}`)
            ? [
                {
                  ...item,
                  day: str(`day-${i}`) || item.day,
                  minutes: number(data, `time-${i}`),
                  order: number(data, `order-${i}`),
                },
              ]
            : [],
      );
      if (
        items.some(
          (i) =>
            !Object.hasOwn(context.budgets, i.day) ||
            (i.due && i.day > i.due && !i.locked),
        ) ||
        Object.entries(context.budgets).some(
          ([day, budget]) =>
            items
              .filter((i) => i.day === day && !i.locked)
              .reduce((n, i) => n + i.minutes, 0) >
            Math.max(
              0,
              budget -
                items
                  .filter((i) => i.day === day && i.locked)
                  .reduce((n, i) => n + i.minutes, 0),
            ),
        )
      )
        throw new Error("項目の日付、締切、合計時間を確認してください。");
      await store.saveStudy(
        "plan",
        key,
        {
          ...draft.value,
          items: items.sort(
            (a, b) => a.day.localeCompare(b.day) || a.order - b.order,
          ),
        },
        draft.base,
      );
      state.planDraft = null;
      break;
    }
    case "progress": {
      const status = str("status");
      await store.saveStudy("progress", key, {
        status,
        day: form.dataset.day,
        task: form.dataset.task,
        spent: number(data, "spent"),
        remainingMinutes: number(data, "remainingMinutes"),
        finished: str("finished"),
        remaining: str("remaining"),
        resume: str("resume"),
      });
      break;
    }
    case "paper": {
      const material = str("material");
      const page = number(data, "page"),
        score = number(data, "score"),
        max = number(data, "max");
      const first = number(data, "first"),
        last = number(data, "last"),
        restart = number(data, "restart");
      const result = str("result");
      if (
        !material ||
        !str("number") ||
        (score === null) !== (max === null) ||
        (score !== null &&
          (score > max ||
            result === "unanswered" ||
            (result === "correct" && score !== max) ||
            (result === "incorrect" && score !== 0) ||
            (result === "partial" && (score <= 0 || score >= max))))
      )
        throw new Error("教材、大問番号、結果、得点と配点を確認してください。");
      if (
        (first !== null || last !== null || restart !== null) &&
        (first === null ||
          last === null ||
          last < first ||
          page < first ||
          page > last)
      )
        throw new Error("最初・最後のページと設問ページを確認してください。");
      const remaining =
        restart == null ? null : remainingPages(first, last, restart);
      const plan = form.dataset.plan;
      const id = JSON.stringify([material, page, str("number"), str("sub")]);
      if (id.length > 500)
        throw new Error("教材名と設問番号を短くしてください。");
      await store.saveStudy("paper", id, {
        material,
        page,
        number: str("number"),
        sub: str("sub"),
        subCount: number(data, "subCount"),
        unit: str("unit"),
        result,
        score,
        max,
        first,
        last,
        restart,
        remaining,
        memo: str("memo"),
        day: jstDay(),
        plan,
      });
      if (plan && restart !== null)
        await store.saveStudy("progress", plan, {
          ...find(store, "progress", plan)?.payload,
          day: jstDay(),
          status: remaining ? "partial" : "done",
          remaining: `${remaining}ページ`,
          finished: restart > first ? `p.${first}–${restart - 1}` : "",
          resume: remaining ? `p.${restart}` : "",
        });
      state.paperEdit = "";
      state.paperItem = null;
      state.paperSeed = null;
      break;
    }
    case "brief":
      consultation(
        "教材を作る",
        `資料 ${str("source")}\n範囲 ${str("range")}\n種類 ${str("kind")}\n原本・解答・出典ページを照合できる下書きを作成してください。数学は途中式と理由を含めてください。`,
      );
      return;
    default:
      return;
  }
  await render();
  notice(
    store.pending.length
      ? "端末に保存しました。接続後に同期できます。"
      : "記録を保存しました。",
  );
}

export async function classroomAction(action, id, store) {
  const row = find(store, "classroom", id);
  const p = row.payload;
  if (action === "classroom-adopt") {
    const old = find(store, "task", `classroom:${id}`);
    if (!old)
      await store.saveStudy("task", `classroom:${id}`, {
        raw: p.title,
        title: p.title,
        link: p.link,
        due: p.due || "",
        range: p.range || "",
        unit: p.course || "",
        memo: "",
        classroom: id,
      });
  } else {
    await store.saveStudy(
      "classroom",
      id,
      {
        ...p,
        status: action === "classroom-exclude" ? "excluded" : "review",
        user_excluded: action === "classroom-exclude",
      },
      row.revision,
    );
  }
}
