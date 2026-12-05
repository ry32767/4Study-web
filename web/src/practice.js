import { activeAttempts, keyOf } from "./core.js";
import { schoolGroup } from "./school.js";
import { latestRecords, reviewCandidates } from "./planner.js";

export const originalLabels = {
  correct: "元テスト：正解",
  incorrect: "元テスト：誤答",
  partial: "元テスト：部分点",
  ungraded: "元テスト：未採点",
  unknown: "元テスト：未確認",
};
export function recallBlanks(q) {
  return q.blanks?.length
    ? q.blanks
    : [{ id: "answer", before: q.prompt, answer: q.answer, after: "" }];
}
export function mistakeCount(events, q, blankId) {
  const undone = new Set(events.map((e) => e.supersedes).filter(Boolean));
  return events.filter(
    (e) =>
      e.question_id === q.id &&
      e.question_version === q.version &&
      (!blankId || e.blank_id === blankId) &&
      e.result === "wrong" &&
      !undone.has(e.id),
  ).length;
}
export function practiceMistakes(attempts, q) {
  return activeAttempts(attempts).filter(
    (a) =>
      a.question_id === q.id &&
      a.question_version === q.version &&
      a.score !== null &&
      a.score < a.max_points,
  ).length;
}
export function figureFootprint({ x, y, width, height }) {
  const sizes = [width, height];
  const centers = [x, y];
  return sizes.every((size, dimension) => {
    const center = centers[dimension];
    const edge = Math.min(center, 100 - center);
    return (
      Number.isFinite(center) &&
      Number.isFinite(size) &&
      size > 0 &&
      size / 2 <= edge + 0.001
    );
  })
    ? { width, height }
    : null;
}

export function validWorksheetFigure(src) {
  return (
    typeof src === "string" &&
    (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(src) ||
      /^study\/worksheets\/[a-z0-9_-]{1,100}\/[0-9a-f]{20}\.(?:png|jpeg|webp)$/.test(
        src,
      ))
  );
}

export function hasFigureSize({ width, height }) {
  return [width, height].every(
    (v) => Number.isSafeInteger(v) && v > 0 && v <= 8192,
  );
}

export function questionList(data, state) {
  const latest = new Map();
  for (const q of data.questions.filter((q) => q.status === "verified"))
    if (!latest.has(q.id) || latest.get(q.id).version < q.version)
      latest.set(q.id, q);
  return [...latest.values()].filter(
    (q) =>
      (!state.subject || schoolGroup(q.subject, q.course) === state.subject) &&
      (!state.unit || q.unit === state.unit) &&
      (!state.source || q.source_id === state.source) &&
      (!state.exactOnly || q.source_fidelity === "exact") &&
      (!state.kind || q.kind === state.kind) &&
      (!state.reviewOnly || q.answer_format !== "memory") &&
      (!state.reviewOnly || state.includeVariants || q.kind !== "variant") &&
      (!state.originalResult ||
        (q.original_result ?? "unknown") === state.originalResult),
  );
}

export function activeSessionEvent(events, session, q, blankId) {
  const undone = new Set(events.map((e) => e.supersedes).filter(Boolean));
  return events.find(
    (e) =>
      e.result === "wrong" &&
      e.session_id === session &&
      e.question_id === q.id &&
      e.question_version === q.version &&
      e.blank_id === blankId &&
      !undone.has(e.id),
  );
}

export function paperNumbers(input, numbers) {
  const tokens = input
    .normalize("NFKC")
    .trim()
    .split(/\s*[,、;・]\s*|\s+/);
  const chosen = new Set();
  for (const token of tokens) {
    const match = token.match(/^(\d{1,6})(?:[-~〜～–—](\d{1,6}))?$/);
    if (!match)
      throw new Error("番号を「03, 12, 27〜29」の形式で入力してください。");
    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    if (last < first || last - first > 1000)
      throw new Error("番号の範囲を確認してください。");
    for (let n = first; n <= last; n++) {
      if (!numbers.has(n)) throw new Error(`番号 ${n} はこの版にありません。`);
      chosen.add(n);
    }
  }
  return [...chosen];
}

export function sheetData(data, state) {
  const all = questionList(data, {});
  const available = new Map();
  const registered = latestRecords(data.study_records ?? [], "sheet");
  for (const row of registered) {
    if (!Array.isArray(row.payload.sections)) continue;
    const sections = row.payload.sections
      .filter((section) => Array.isArray(section?.items))
      .map((section) => ({
        ...section,
        figures: (Array.isArray(section.figures)
          ? section.figures
          : section.figure
            ? [{ src: section.figure, alt: section.alt }]
            : []
        ).map((image) => (validWorksheetFigure(image?.src) ? image : null)),
        items: section.items.flatMap((item) => {
          if (!Number.isSafeInteger(item?.number) || item.number < 1) return [];
          const q = data.questions.find(
            (q) => keyOf(q) === item.question && q.status === "verified",
          );
          const b = q && recallBlanks(q).find((b) => b.id === item.blank);
          const coordinate = (v) =>
            Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
          return b
            ? [{ ...item, x: coordinate(item.x), y: coordinate(item.y), q, b }]
            : [];
        }),
      }));
    if (sections.some((s) => s.items.length))
      available.set(row.record_key, {
        label: row.payload.title,
        version: row.revision,
        catalogVersion: row.payload.catalogVersion,
        sections,
      });
  }
  for (const q of all.sort(
    (a, b) =>
      a.source_page - b.source_page ||
      (a.source_question || "").localeCompare(b.source_question || "", "ja", {
        numeric: true,
      }),
  )) {
    const key = `source:${q.source_id}`;
    if (!available.has(key))
      available.set(key, {
        label: q.source_label,
        version: null,
        sections: [],
        count: 0,
      });
    const sheet = available.get(key);
    let section = sheet.sections.find((s) => s.title === q.unit);
    if (!section) {
      section = { title: q.unit, items: [] };
      sheet.sections.push(section);
    }
    for (const b of recallBlanks(q))
      section.items.push({ number: ++sheet.count, q, b });
  }
  const matched = new Set(
    questionList(data, { ...state, reviewOnly: false }).map((q) => q.id),
  );
  const sheets = [...available].filter(([, sheet]) =>
    sheet.sections.some((s) => s.items.some(({ q }) => matched.has(q.id))),
  );
  const [key, sheet] =
    sheets.find(([k]) => k === state.memorySheet) ?? sheets[0] ?? [];
  const marked = (item) =>
    mistakeCount(data.recall_events, item.q, item.b.id) > 0;
  return {
    key,
    sheet,
    sheets,
    visible:
      sheet?.sections.filter(
        (s) =>
          s.items.some(({ q }) => matched.has(q.id)) &&
          (!state.onlyMarked || s.items.some(marked)),
      ) ?? [],
  };
}

export function recommended(data, state, day) {
  const allowed = new Set(questionList(data, state).map(keyOf));
  return reviewCandidates(data, day)
    .filter(({ q }) => allowed.has(keyOf(q)))
    .map(({ q, due, originalMiss }) => ({
      q,
      reason: originalMiss ? "元テストの誤答・部分点を解き直す" : due.reason,
    }));
}

export function memoryView(data, state, { esc, head, filters, catalog }) {
  const { key, sheet, sheets, visible } = sheetData(data, state);
  const versions = new Map(
    latestRecords(data.study_records ?? [], "sheet").map(
      ({ record_key, payload }) => [record_key, payload.catalogVersion ?? 0],
    ),
  );
  const offered = catalog.filter(
    ({ id, version }) => version > (versions.get(id) ?? 0),
  );
  const publicOptions = offered.length
    ? `<optgroup label="公開ワークシート">${offered.map((entry) => `<option value="catalog:${esc(entry.id)}">${esc(entry.subject)} ／ ${esc(entry.title)}（${entry.blanks}空欄）を${versions.has(entry.id) ? "更新" : "追加"}</option>`).join("")}</optgroup>`
    : "";
  const answer = (item) => {
    const { q, b, number, x, y } = item;
    const count = mistakeCount(data.recall_events, q, b.id);
    const isFigure = x != null && y != null;
    const box = isFigure && figureFootprint(item);
    const open = state.memoryOpen.has(String(number));
    const figureStyle = isFigure
      ? `style="--x:${x}%;--y:${y}%${box ? `;--pin-width:${box.width}%;--pin-height:${box.height}%` : ""}"`
      : "";
    const label = `${number}番、${count}回。${open ? "答えを隠す" : "答えを表示"}${box ? "。" + b.before + b.after : ""}`;
    return `<button class="sticky-answer ${isFigure ? "diagram-pin" : ""} ${box ? "diagram-pin-box" : ""}" data-action="flip-blank" data-number="${number}" data-level="${Math.min(count, 5)}" ${figureStyle} aria-expanded="${open}" aria-label="${esc(label)}"><span class="sticky-content">${esc(open && (!isFigure || box) ? b.answer : String(number).padStart(2, "0"))}</span>${count ? `<span class="memory-count" aria-hidden="true">${count}</span>` : ""}</button>`;
  };
  const active = visible
    .flatMap((s) => s.items)
    .find((i) => String(i.number) === state.memoryActive);
  const recorded =
    active &&
    activeSessionEvent(
      data.recall_events,
      state.recallSession,
      active.q,
      active.b.id,
    );
  const contents = visible
    .map((section, index) => {
      const figures = section.figures ?? [];
      const onFigure = (i) =>
        i.x != null && i.y != null && Boolean(figures[i.figureIndex ?? 0]);
      const within = section.items.filter((i) => !onFigure(i));
      const lines = Map.groupBy(within, (i) =>
        i.line != null ? `line:${i.line}` : `number:${i.number}`,
      );
      const practice = section.practice
        ? `<section class="memory-review"><h3>1文で説明</h3><p>${esc(section.practice.prompt)}</p><details><summary>解答例</summary><p>${esc(section.practice.answer)}</p></details></section>`
        : "";
      const answerKey = sheet.catalogVersion
        ? `<details class="memory-review"><summary>解答一覧</summary><ul>${[
            ...section.items,
          ]
            .sort((a, b) => a.number - b.number)
            .map(({ number, b }) => `<li>${number}　${esc(b.answer)}</li>`)
            .join("")}</ul></details>`
        : "";
      return `<section class="memory-card" id="memory-range-${index}"><h2>${esc(section.title)}</h2>
      ${figures
        .map((figure, idx) => {
          const pins = section.items.filter(
            (i) => onFigure(i) && (i.figureIndex ?? 0) === idx,
          );
          if (!figure || !pins.length) return "";
          const size = hasFigureSize(figure)
            ? ` width="${figure.width}" height="${figure.height}"`
            : "";
          const drawing = `<div class="memory-figure"><img loading="lazy" src="${esc(figure.src)}" alt="${esc(figure.alt || section.title)}"${size}>${pins.map(answer).join("")}</div>`;
          const boxed = pins.some(figureFootprint);
          return `<figure>${figure.title ? `<h3>${esc(figure.title)}</h3>` : ""}${boxed ? `<div class="memory-figure-scroll" data-picture="${index}-${idx}" tabindex="0" aria-label="${esc(figure.alt || section.title)}">${drawing}</div>` : drawing}
          ${
            state.memoryBulk
              ? `<figcaption>${pins
                  .filter(
                    (p) =>
                      !figureFootprint(p) &&
                      state.memoryOpen.has(String(p.number)),
                  )
                  .map((p) => `<span>${p.number} ${esc(p.b.answer)}</span>`)
                  .join(" ")}</figcaption>`
              : ""
          }</figure>`;
        })
        .join("")}
      ${[...lines.values()].map((entries) => `<div class="recall-line" data-memory-key="${esc(keyOf(entries[0].q))}"><p class="prose">${entries.map((i) => `${esc(i.b.before)} ${answer({ ...i, x: null, y: null })} ${esc(i.b.after)}`).join("")}</p></div>`).join("")}
      ${practice}${answerKey}</section>`;
    })
    .join("");
  return `${head("覚える", "暗記シートの付箋から答えを確認する")}
    <details class="memory-filters"><summary>教科・教材の絞り込み</summary>${filters}</details>
    <div class="worksheet-toolbar"><label>暗記ワークシート<select id="memory-sheet">${sheets.length ? "" : '<option value="" selected disabled>暗記ワークシートを選ぶ</option>'}${sheets.map(([id, entry]) => `<option value="${esc(id)}" ${id === key ? "selected" : ""}>${esc(entry.label)}${entry.version ? ` · 第${entry.version}版` : ""}</option>`).join("")}${publicOptions}</select></label>
      <div class="actions"><button data-action="memory-show">付箋をすべてはがす</button><button data-action="hide-answers">付箋をすべて戻す</button><button data-action="memory-new">新しい復習</button></div></div>
    <label class="check memory-filter"><input id="only-marked" type="checkbox" ${state.onlyMarked ? "checked" : ""}>間違えた箇所のある範囲</label>
    ${
      sheet
        ? `<div class="memory-layout"><nav class="memory-toc" aria-label="暗記範囲"><label class="memory-jump">範囲<select id="memory-jump"><option value="">範囲を選択</option>${visible.map((s, i) => `<option value="memory-range-${i}">${esc(s.title)}</option>`).join("")}</select></label><div class="memory-links">${visible.map((s, i) => `<a href="#memory-range-${i}">${esc(s.title)}</a>`).join("")}</div></nav><div class="memory-list worksheet">${contents || '<p class="panel empty">間違いを記録した範囲はありません。</p>'}</div></div>
    <details class="panel memory-paper"><summary>紙の結果を記録</summary><form id="memory-paper" class="stack"><label>シート番号（${sheet.version ? `第${sheet.version}版` : "表示中のシート"}）<input name="numbers" maxlength="2000" placeholder="03, 12, 27〜29" required></label><button class="primary" type="submit">まとめて記録</button></form></details>`
        : '<p class="panel empty">対象の確認済み問題はありません。</p>'
    }
    ${active ? `<section class="memory-record" aria-label="暗記の記録"><div aria-live="polite"><strong>${active.number}番 · 累計 ${mistakeCount(data.recall_events, active.q, active.b.id)}回</strong>${active.x != null ? `<p>${esc(active.b.answer)}</p>` : ""}${figureFootprint(active) && active.q.explanation ? `<p>${esc(active.q.explanation)}</p>` : ""}</div><div class="actions"><button data-action="memory-plus" ${recorded ? "disabled" : ""} aria-label="間違えた ＋1">＋1</button><button data-action="memory-minus" ${recorded ? "" : "disabled"}>−1</button><button data-action="memory-close">閉じる</button></div></section>` : ""}`;
}
