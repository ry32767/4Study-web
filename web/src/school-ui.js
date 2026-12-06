import { SCHOOL, schoolSummary, schoolGroup } from "./school.js";
import { activeAttempts, jstDay } from "./core.js";

export const testKinds = {
  midterm: "中間考査",
  final: "期末考査",
  quiz: "小テスト",
  mock: "模試",
  other: "その他",
};
export function testTrend(data, state, esc) {
  const dated = activeAttempts(data.test_results)
    .filter(
      (t) =>
        t.taken_on &&
        (!state.schoolGroup ||
          schoolGroup(t.subject, t.course) === state.schoolGroup),
    )
    .sort((a, b) => a.taken_on.localeCompare(b.taken_on));
  const plot = (rows, title, value, max, group) => {
    if (!rows.length) return "";
    const dates = rows.map((t) => Date.parse(t.taken_on));
    const minDate = Math.min(...dates),
      maxDate = Math.max(...dates);
    const x = (t) =>
      minDate === maxDate
        ? 310
        : 50 + (510 * (Date.parse(t.taken_on) - minDate)) / (maxDate - minDate);
    const y = (t) => 145 - (112 * value(t)) / max;
    const colors = ["#3459cf", "#a03767", "#1b7460", "#996121"];
    const series = Object.entries(Object.groupBy(rows, group));
    return `<h3>${title}</h3><svg class="test-trend" viewBox="0 0 610 175" role="img" aria-label="${title}、横軸は受験日">
      <path d="M48 25V145H572" fill="none" stroke="#9caac6"/><text x="8" y="32">${max}</text><text x="22" y="146">0</text>
      ${series
        .map(([, points], i) => {
          const color = colors[i % colors.length];
          return `<polyline points="${points.map((t) => `${x(t)},${y(t)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="2"/>${points.map((t) => `<circle cx="${x(t)}" cy="${y(t)}" r="4" fill="${color}"><title>${esc(t.taken_on)} ${esc(group(t))} ${Math.round(value(t) * 10) / 10}</title></circle>`).join("")}`;
        })
        .join(
          "",
        )}<text x="50" y="168">${esc(rows[0].taken_on)}</text>${minDate !== maxDate ? `<text x="560" y="168" text-anchor="end">${esc(rows.at(-1).taken_on)}</text>` : ""}</svg>
      <ul class="trend-legend">${series.map(([label], i) => `<li><span style="background:${colors[i % colors.length]}"></span>${esc(label)}</li>`).join("")}</ul>`;
  };
  const graded = dated.filter((t) => t.score != null && t.max_points != null);
  const summary = dated
    .map(
      (t) =>
        `<tr><td>${esc(t.taken_on)}</td><td>${esc(t.exam_title)}</td><td>${t.score ?? "未採点"} / ${t.max_points ?? "不明"}</td><td>${t.score == null || t.max_points == null ? "—" : ((100 * t.score) / t.max_points).toFixed(1) + "%"}</td><td>${t.deviation == null ? "—" : `${t.deviation} · ${esc(t.series)} · ${esc(t.deviation_source)}`}</td></tr>`,
    )
    .join("");
  return `<section class="panel"><h2>テスト推移 · ${esc(state.schoolGroup)}</h2>
    ${plot(
      graded,
      "得点率（%）",
      (t) => (100 * t.score) / t.max_points,
      100,
      (t) => t.course,
    )}
    ${plot(
      dated.filter((t) => t.score != null),
      "得点（点）",
      (t) => t.score,
      Math.max(1, ...dated.map((t) => t.max_points ?? t.score ?? 0)),
      (t) => t.course,
    )}
    ${plot(
      dated.filter((t) => t.deviation != null),
      "偏差値",
      (t) => t.deviation,
      Math.max(100, ...dated.map((t) => t.deviation ?? 0)),
      (t) => `${t.series} / ${t.course}`,
    )}
    ${summary ? `<div class="table-wrap"><table class="chart-table"><thead><tr><th>受験日</th><th>テスト</th><th>得点 / 満点</th><th>得点率</th><th>偏差値と出典</th></tr></thead><tbody>${summary}</tbody></table></div>` : '<p class="empty">この教科に日付の分かる記録がありません。</p>'}
    <button data-action="test-new">テストを登録</button></section>`;
}
function examKey(test) {
  return JSON.stringify([
    test.exam_kind,
    test.exam_title,
    test.series ?? "",
    test.grading_source_id ||
      (test.taken_on ? [test.taken_on, test.deviation_source ?? ""] : test.id),
  ]);
}

function examGroups(rows) {
  return [...Map.groupBy(rows, examKey)]
    .map(([key, tests]) => {
      const dates = tests
        .map((t) => t.taken_on)
        .filter(Boolean)
        .sort();
      const label = dates.length
        ? [dates[0], dates.at(-1)]
            .filter((day, i, all) => all.indexOf(day) === i)
            .join(" 〜 ")
        : "受験日不明";
      const latest = tests
        .map((t) => t.created_at || "")
        .sort()
        .at(-1);
      return { key, tests, label, day: dates.at(-1) || "", latest };
    })
    .sort(
      (a, b) => b.day.localeCompare(a.day) || b.latest.localeCompare(a.latest),
    );
}

function threeSubjects(rows, classify) {
  const primary = [/英語|英コミ|EC|論理表現/i, /数学|^数/, /国語|古典/]
    .map((pattern) => rows.find((row) => pattern.test(classify(row))))
    .filter(Boolean);
  return [...new Set([...primary, ...rows])].slice(0, 3);
}

function radarToggle(state) {
  return `<div class="radar-switch" role="group" aria-label="レーダーの科目数"><button data-action="radar-mode" data-mode="three" aria-pressed="${state.radarMode === "three"}">3科目</button><button data-action="radar-mode" data-mode="all" aria-pressed="${state.radarMode !== "three"}">全科目</button></div>`;
}

function deviationComparison(tests, state, esc, chart) {
  const today = jstDay();
  const earliest = state.days
    ? jstDay(new Date(Date.now() - state.days * 86400000))
    : "";
  const eligible = activeAttempts(tests).filter(
    (test) =>
      Number.isFinite(test.deviation) &&
      test.series?.trim() &&
      (test.grading_source_id || test.deviation_source) &&
      (!test.taken_on || test.taken_on <= today) &&
      (!earliest || (test.taken_on && test.taken_on >= earliest)),
  );
  const batches = examGroups(eligible).filter(
    ({ tests }) => new Set(tests.map((test) => test.course)).size > 1,
  );
  const selected =
    batches.find(({ key }) => key === state.deviationReport) ?? batches[0];
  if (!selected) return "";
  const ordered = [
    ...new Map(
      selected.tests
        .toSorted((a, b) =>
          (a.created_at || "").localeCompare(b.created_at || ""),
        )
        .map((test) => [test.course, test]),
    ).values(),
  ];
  const displayed = (
    state.radarMode === "three"
      ? threeSubjects(ordered, (t) => t.course + " " + t.subject)
      : ordered
  ).sort(
    (a, b) =>
      b.deviation - a.deviation || a.course.localeCompare(b.course, "ja"),
  );
  const scale = Math.max(
    100,
    Math.ceil(Math.max(...ordered.map((t) => t.deviation)) / 50) * 50,
  );
  const data = displayed.map((t) => ({ label: t.course, rate: t.deviation }));
  return `<section class="panel report-comparison"><div class="section-title"><h2>偏差値で科目を比較</h2>${radarToggle(state)}</div>
    <label>成績票<select id="deviation-report">${batches.map(({ key, label, tests }) => `<option value="${esc(key)}" ${key === selected.key ? "selected" : ""}>${esc(tests[0].series)} · ${esc(label)}</option>`).join("")}</select></label>
    <div class="report-chart">${chart(data, { max: scale, unit: "", reference: 50 })}
    <div class="table-wrap"><table class="chart-table"><thead><tr><th scope="col">科目</th><th scope="col">偏差値</th></tr></thead><tbody>${displayed.map((test) => `<tr><th scope="row">${esc(test.course)}</th><td>${test.deviation.toFixed(1)}</td></tr>`).join("")}</tbody></table></div></div>
    ${data.length >= 3 ? '<p class="meta">点線は偏差値50</p>' : ""}
  </section>`;
}
export function analysisView(data, state, { esc, chart, head }) {
  const common = {
    source: state.analysisSource,
    days: state.days,
    kind: state.kind,
  };
  const overall = schoolSummary(data, common);
  const detail = schoolSummary(data, {
    ...common,
    group: state.schoolGroup,
    course: state.schoolCourse,
  });
  const tests = state.analysisSource === "tests";
  const assessed = overall.filter((row) => row.rate !== null);
  const shown =
    state.radarMode === "three"
      ? threeSubjects(assessed, (row) => row.label)
      : assessed;
  const comparison = tests
    ? deviationComparison(data.test_results, state, esc, chart)
    : "";
  const table = (rows, overallTable) =>
    rows.length
      ? `<div class="table-wrap"><table class="chart-table"><thead><tr><th>${overallTable ? "科目" : tests ? "テスト" : "分野"}</th><th>得点率</th><th></th></tr></thead><tbody>${rows.map((g) => `<tr><td>${esc(g.label)}</td><td>${g.rate === null ? "未評価" : `${g.rate.toFixed(1)}% / ${g.count}${tests ? "件" : "問"}`}</td><td>${overallTable || g.evidence.length ? `<button class="link" data-action="school-evidence" data-level="${overallTable ? "overall" : "detail"}" data-label="${esc(g.label)}">${overallTable ? "詳細" : "記録へ"}</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
      : '<p class="meta">この期間の採点記録はありません。</p>';
  return `${head("学習の見取り図", "")}<div class="filters"><label>記録<select id="analysis-source"><option value="practice" ${tests ? "" : "selected"}>日々の演習</option><option value="tests" ${tests ? "selected" : ""}>学校テスト・模試</option></select></label>${tests ? "" : `<label>演習の種類<select id="kind"><option value="" ${!state.kind ? "selected" : ""}>復習と類題</option><option value="review" ${state.kind === "review" ? "selected" : ""}>テストの復習</option><option value="variant" ${state.kind === "variant" ? "selected" : ""}>類題</option></select></label>`}<label>期間<select id="days"><option value="30" ${state.days === 30 ? "selected" : ""}>直近30日</option><option value="0" ${state.days === 0 ? "selected" : ""}>全期間</option></select></label></div>
    ${comparison}<div class="grid school-charts"><section class="panel"><div class="section-title"><h2>${tests ? "科目ごとの得点率" : "全教科のレーダーチャート"}</h2>${comparison ? "" : radarToggle(state)}</div>${shown.length ? chart(shown) : ""}${table(shown, true)}</section>
    <section class="panel"><h2>${tests ? "教科別のテスト" : "教科内のレーダーチャート"}</h2><div class="filters"><label>教科<select id="school-group">${overall.map((g) => `<option value="${esc(g.label)}" ${g.label === state.schoolGroup ? "selected" : ""}>${esc(g.label)}</option>`).join("")}</select></label></div>
    ${detail.some(({ rate }) => rate != null) ? chart(detail.filter(({ rate }) => rate != null)) : ""}${table(detail, false)}</section></div>
    <details class="analysis-method"><summary>集計方法</summary><p>得点率は演習では各問題の最新の採点、テストでは選んだ期間の得点合計 ÷ 満点合計です。受験日不明のテストは「全期間」に含めます。</p></details>`;
}
export function testsView(data, state, { esc, head }) {
  const active = activeAttempts(data.test_results);
  const prior = new Map(data.test_results.map((test) => [test.id, test]));
  const kind = state.testKind || "";
  const groups = examGroups(
    active.filter((test) => !kind || test.exam_kind === kind),
  );
  const limit = state.testLimit ?? 12;
  const points = (t) =>
    t.score == null
      ? "未採点"
      : t.max_points == null
        ? `${t.score}点`
        : `${t.score} / ${t.max_points}`;
  function subjectRow(t) {
    const corrections = [];
    const seen = new Set([t.id]);
    for (
      let old = prior.get(t.supersedes);
      old && !seen.has(old.id);
      old = prior.get(old.supersedes)
    ) {
      seen.add(old.id);
      corrections.push(old);
    }
    const sources = [
      [t.source_id, "原本"],
      [t.answer_source_id, "答案"],
      [t.solution_source_id, "学校解答"],
      [t.grading_source_id, "成績票"],
      [t.analysis_id, "分析"],
    ].filter(([id]) => id);
    const metadata = [
      t.average != null && `平均 ${t.average}点`,
      t.rank != null &&
        `順位 ${t.rank}${t.participants ? ` / ${t.participants}人` : "位"}`,
      t.deviation_source && `偏差値の出典 ${t.deviation_source}`,
    ].filter(Boolean);
    return `<details class="exam-subject"><summary><strong>${esc(t.course)}</strong><span>${points(t)}</span>${t.deviation == null ? "" : `<small>偏差値 ${t.deviation}</small>`}</summary><div class="review-body">${metadata.length ? `<p class="meta">${metadata.map(esc).join(" · ")}</p>` : ""}${t.memo ? `<p class="prose">${esc(t.memo)}</p>` : ""}${sources.length ? `<details><summary>出典</summary><ul>${sources.map(([id, label]) => `<li>${label} ${esc(id)}</li>`).join("")}</ul></details>` : ""}${corrections.length ? `<details><summary>訂正履歴（${corrections.length}件）</summary><ul>${corrections.map((old) => `<li>訂正前 · ${points(old)}${old.deviation == null ? "" : ` · 偏差値 ${old.deviation}`}</li>`).join("")}</ul></details>` : ""}<button class="quiet" data-action="test-correct" data-id="${esc(t.id)}">テスト記録を訂正</button></div></details>`;
  }
  return `${head("テストの記録", "")}<div class="filters test-toolbar"><label>種類<select id="test-kind"><option value="">すべて</option>${Object.entries(
    testKinds,
  )
    .map(
      ([key, label]) =>
        `<option value="${key}" ${key === kind ? "selected" : ""}>${label}</option>`,
    )
    .join(
      "",
    )}</select></label><button class="primary" data-action="test-new">テスト結果を記録する</button></div>
    <section class="panel"><h2>これまでのテスト</h2>${
      groups
        .slice(0, limit)
        .map(
          ({ key, tests, label }, i) =>
            `<details class="exam-group" data-exam-group="${esc(key)}" ${i === 0 ? "open" : ""}><summary><strong>${esc(tests[0].exam_title)}</strong><small>${esc(label)} · ${testKinds[tests[0].exam_kind]} · ${new Set(tests.map((t) => t.course)).size}科目</small></summary>${tests.map(subjectRow).join("")}</details>`,
        )
        .join("") || '<p class="meta">該当するテストはありません。</p>'
    }
    ${groups.length > limit ? '<button data-action="more-tests">前のテストをさらに表示</button>' : ""}</section>`;
}
export function testDialog(old, { esc }) {
  const group = old ? schoolGroup(old.subject, old.course) : "数II";
  const courses = [...new Set(SCHOOL.map((g) => g.label))];
  return `<h2 style="margin-top:20px">${old ? "テスト記録の訂正" : "テスト結果を記録"}</h2><form id="test-form" class="stack"><label>テスト名<input name="exam_title" maxlength="200" required value="${esc(old?.exam_title || "")}" ${old ? "readonly" : ""} placeholder="例：2年2学期中間考査"></label><div class="two"><label>受験日（不明なら空欄）<input type="date" name="taken_on" max="${jstDay()}" value="${old?.taken_on || ""}" ${old?.taken_on ? "readonly" : ""}></label><label>種類<select name="exam_kind">${Object.entries(
    testKinds,
  )
    .map(
      ([key, label]) =>
        `<option value="${key}" ${old?.exam_kind === key ? "selected" : ""}>${label}</option>`,
    )
    .join(
      "",
    )}</select></label></div><div class="two"><label>教科<select name="subject" ${old ? "disabled" : ""}>${SCHOOL.map((g) => `<option value="${g.label}" ${g.label === group ? "selected" : ""}>${g.label}</option>`).join("")}</select>${old ? `<input type="hidden" name="subject" value="${esc(old.subject)}">` : ""}</label><label>学校の科目名<input name="course" list="test-courses" maxlength="100" required value="${esc(old?.course || group)}" ${old ? "readonly" : ""} placeholder="例：数CIII、EC"><datalist id="test-courses">${courses.map((c) => `<option value="${esc(c)}">`).join("")}</datalist></label></div><div class="two"><label>得点（空欄は未採点）<input name="score" type="number" min="0" max="10000" step="any" value="${old?.score ?? ""}"></label><label>満点（任意）<input name="max_points" type="number" min="0.01" max="10000" step="any" value="${old?.max_points ?? ""}"></label><label>平均点（任意）<input name="average" type="number" min="0" max="10000" step="any" value="${old?.average ?? ""}"></label><label>順位（任意）<input name="rank" type="number" min="1" step="1" value="${old?.rank ?? ""}"></label><label>受験者数（任意）<input name="participants" type="number" min="1" step="1" value="${old?.participants ?? ""}"></label></div><div class="form-grid"><label>テスト系列・模試名<input name="series" maxlength="200" value="${esc(old?.series)}"></label><label>偏差値（提供値）<input name="deviation" type="number" min="0" max="150" step="any" value="${old?.deviation ?? ""}"></label></div><label>偏差値の出典<input name="deviation_source" maxlength="200" value="${esc(old?.deviation_source)}"></label><label>原本ID（任意）<input name="source_id" maxlength="200" value="${esc(old?.source_id || "")}"></label><details><summary>答案・学校解答・採点票を紐付ける</summary><p class="meta">取り込み済み資料の原本IDを記録してください。</p><div class="form-grid"><label>答案の原本ID<input name="answer_source_id" maxlength="200" value="${esc(old?.answer_source_id)}"></label><label>学校解答の原本ID<input name="solution_source_id" maxlength="200" value="${esc(old?.solution_source_id)}"></label><label>採点票の原本ID<input name="grading_source_id" maxlength="200" value="${esc(old?.grading_source_id)}"></label></div></details><label>弱点分析ID（任意）<input name="analysis_id" maxlength="200" value="${esc(old?.analysis_id || "")}"></label><label>振り返りメモ<textarea name="memo" maxlength="4000">${esc(old?.memo || "")}</textarea></label><p class="chart-legend">数CIIIの点数を、数学CとIIIへ自動配分しません。科目名は学校の表記を保存します。</p><button class="primary" type="submit">${old ? "訂正したテストを保存" : "テスト結果を保存"}</button><p class="error" role="alert"></p></form>`;
}
