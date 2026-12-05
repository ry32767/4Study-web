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
function deviationComparison(tests, days, esc) {
  const today = jstDay();
  const earliest = days ? jstDay(new Date(Date.now() - days * 86400000)) : "";
  const batches = new Map();
  for (const test of activeAttempts(tests)) {
    if (!Number.isFinite(test.deviation) || !test.series?.trim()) continue;
    if (test.taken_on && test.taken_on > today) continue;
    if (earliest && (!test.taken_on || test.taken_on < earliest)) continue;
    const source = test.grading_source_id || test.deviation_source;
    if (!source) continue;
    // A shared grading document can cover several subjects and exam dates.
    const date = test.grading_source_id ? null : test.taken_on || test.id;
    const key = JSON.stringify([
      test.series,
      test.exam_kind,
      test.exam_title,
      source,
      date,
    ]);
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(test);
  }

  const comparable = [...batches.values()].filter(
    (tests) => new Set(tests.map((test) => test.course)).size > 1,
  );
  if (!comparable.length) {
    return '<section class="panel"><h2>偏差値で科目を比較</h2><p class="empty">この期間に、同じ成績票または同一日の同じ考査で比較できる偏差値がありません。</p></section>';
  }
  const groups = comparable
    .sort((a, b) =>
      (b[0].created_at || "").localeCompare(a[0].created_at || ""),
    )
    .map((tests) => {
      const first = tests[0];
      tests.sort(
        (a, b) =>
          b.deviation - a.deviation || a.course.localeCompare(b.course, "ja"),
      );
      const sources = [
        ...new Set(tests.map((test) => test.deviation_source).filter(Boolean)),
      ];
      const rows = tests
        .map(
          (test) =>
            `<tr><th scope="row">${esc(test.course)}</th><td>${test.deviation.toFixed(1)}</td></tr>`,
        )
        .join("");
      return `<h3>${esc(first.series)}</h3><div class="table-wrap">
        <table class="chart-table"><thead><tr><th scope="col">科目</th><th scope="col">偏差値</th></tr></thead><tbody>${rows}</tbody></table>
        </div><p class="chart-legend">出典 ${sources.map(esc).join(" ・ ")}</p>`;
    });
  return `<section class="panel"><h2>偏差値で科目を比較</h2>${groups.join("")}</section>`;
}

export function analysisView(data, state, { esc, chart, head, options }) {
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
  const table = (rows, overallTable) =>
    `<div class="table-wrap"><table class="chart-table"><thead><tr><th>分野</th><th>得点率 / ${state.analysisSource === "tests" ? "テスト数" : "問題数"}</th><th>確認</th></tr></thead><tbody>${rows.map((g) => `<tr><td>${esc(g.label)}</td><td>${g.rate === null ? "未評価" : `${g.rate.toFixed(1)}% / ${g.count}${state.analysisSource === "tests" ? "件" : "問"}`}<br><small>${g.count && g.count < 5 ? "データ少 ・ " : ""}${g.eventCount}回の採点${g.max ? " · " + g.score + "/" + g.max + "点" : ""}${g.last ? " · 最終 " + g.last.slice(0, 10) : ""}</small></td><td><button class="link" data-action="school-evidence" data-level="${overallTable ? "overall" : "detail"}" data-label="${esc(g.label)}">${overallTable ? "教科内を見る" : "記録へ"}</button></td></tr>`).join("")}</tbody></table></div>`;
  return `${head("学習の見取り図", "授業ごとの教科から単元へ。テストと日々の演習を分けて振り返ります。")}<p class="callout">普通科・理系 / 物理選択・地理選択。歴史も基礎として学習中。保健体育・芸術・家庭科・公民・探究は今回の集計対象外です。</p><div class="filters"><label>記録の種類<select id="analysis-source"><option value="practice" ${state.analysisSource === "practice" ? "selected" : ""}>日々の演習</option><option value="tests" ${state.analysisSource === "tests" ? "selected" : ""}>学校テスト・模試</option></select></label>${state.analysisSource === "practice" ? `<label>演習の種類<select id="kind"><option value="" ${!state.kind ? "selected" : ""}>復習と類題</option><option value="review" ${state.kind === "review" ? "selected" : ""}>テストの復習</option><option value="variant" ${state.kind === "variant" ? "selected" : ""}>類題</option></select></label>` : ""}<label>集計期間<select id="days"><option value="30" ${state.days === 30 ? "selected" : ""}>直近30日</option><option value="0" ${state.days === 0 ? "selected" : ""}>全期間</option></select></label></div>${state.analysisSource === "tests" ? deviationComparison(data.test_results, state.days, esc) : ""}<div class="grid school-charts"><section class="panel"><h2>${state.analysisSource === "tests" ? "科目ごとの得点率" : "全教科のレーダーチャート"}</h2>${chart(overall)}<p class="chart-legend">未登録の教科も未評価で表示。受験日不明のテストは全期間のみ集計します。得点率は満点が分かる記録から計算します。</p>${table(overall, true)}</section><section class="panel"><h2>教科内のレーダーチャート</h2><div class="filters"><label>教科<select id="school-group">${overall.map((g) => `<option value="${esc(g.label)}" ${g.label === state.schoolGroup ? "selected" : ""}>${esc(g.label)}</option>`).join("")}</select></label></div><h3>${esc(state.schoolGroup)}${state.analysisSource === "tests" ? "のテスト別得点" : "の単元"}</h3>${chart(detail)}${detail.length < 3 ? '<p class="chart-legend">比較軸が2つ以下のため、棒グラフで表示します。</p>' : ""}${table(detail, false)}<p class="chart-legend">論理国語・古典探究、EC・論理表現、数II・数CIIIはそれぞれ独立した教科です。数CIIIの得点をCとIIIへ推定配分しません。既習の数学I・A・Bなどは記録がある場合に復習用の軸を追加します。</p>${state.analysisSource === "tests" ? '<p class="chart-legend">現在のテスト記録は科目合計です。単元内訳を推測で作りません。単元別の確認には日々の演習を使用します。</p>' : ""}</section></div><section class="panel"><h2>集計の根拠</h2><p class="muted">演習は各問題の最新の有効な採点、テストは訂正を反映した全受験結果から、得点合計 ÷ 満点合計で計算します。未採点・未学習は0点にしません。学習時間は得点に加算しません。</p></section>`;
}
export function testsView(data, state, { esc, head }) {
  const effective = new Set(activeAttempts(data.test_results).map((t) => t.id));
  const rows = data.test_results
    .slice()
    .sort(
      (a, b) =>
        (b.taken_on || "").localeCompare(a.taken_on || "") ||
        (b.created_at || "").localeCompare(a.created_at || ""),
    );
  return `${head("テストの記録", "定期考査・小テスト・模試を、学校の科目名とともに残します。")}<div class="actions" style="margin-bottom:24px"><button class="primary" data-action="test-new">テスト結果を記録する</button></div><section class="panel"><h2>これまでのテスト</h2>${
    rows
      .map(
        (t) =>
          `<article class="history-item"><small>${esc(t.taken_on || "受験日不明")} ・ ${testKinds[t.exam_kind]} ・ ${esc(t.subject)} / ${esc(t.course)}</small><h3>${esc(t.exam_title)}</h3><span class="score">${t.score === null ? "未採点" : `${t.score} / ${t.max_points ?? "満点不明"}`}</span> ${!effective.has(t.id) ? '<span class="badge warn">訂正前</span>' : ""}<p class="muted">平均点 ${t.average === null ? "未登録" : t.average} / 順位 ${t.rank ?? "未登録"}${t.participants ? ` / ${t.participants}人` : ""}</p><p class="prose">${esc(t.memo)}</p>${t.deviation == null ? "" : `<p>${esc(t.series)} · 偏差値 ${t.deviation} · 出典 ${esc(t.deviation_source)}</p>`}<p class="source">原本ID ${esc(t.source_id || "未登録")} ・ 分析ID ${esc(t.analysis_id || "未登録")}<br>記録ID ${esc(t.id)}${[
            [t.answer_source_id, "答案"],
            [t.solution_source_id, "学校解答"],
            [t.grading_source_id, "採点票"],
          ]
            .filter(([id]) => id)
            .map(([id, label]) => `<br>${label} ${esc(id)}`)
            .join(
              "",
            )}</p>${effective.has(t.id) ? `<button data-action="test-correct" data-id="${esc(t.id)}">テスト記録を訂正</button>` : ""}</article>`,
      )
      .join("") ||
    '<p class="empty">テストの記録はまだありません。答案が返ってきたら、得点と出典を記録しましょう。</p>'
  }</section>`;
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
