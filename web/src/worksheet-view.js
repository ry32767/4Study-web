import layouts from "./worksheet-layouts.json";
import winningRecallLayout from "./winning-recall-layout.json";
import agriRecallLayout from "./agri-recall-layout.json";
import infoRecallLayout from "./info-recall-layout.json";
import infoRecallThirdEdition from "./info-recall-layout-v3.json";
import activeWritingRecallLayout from "./active-writing-recall-layout.json";
import healthRecallLayout from "./health-recall-layout.json";
import { keyOf } from "./core.js";
import { cropFigure } from "./study-figures.js";
import { latestRecords } from "./planner.js";
import {
  activeSessionEvent,
  figureFootprint,
  hasFigureSize,
  mistakeCount,
  practiceChoices,
} from "./practice.js";

const scrambleSheetId = "LE2-SCRAMBLE-MEMORY-20261206";
const healthSheetId = "HEALTH-TEST-MEMORY-20261208";
const scrambleFirstEdition = layouts[scrambleSheetId];
const withSecondEditionDrills = (layout) => ({
  ...layout,
  version: 2,
  units: layout.units.map((unit) => ({
    ...unit,
    drills: unit.drills.map((key) => key.replace(/@1$/, "@2")),
  })),
});
const scrambleSecondEdition = withSecondEditionDrills(scrambleFirstEdition);
const healthSecondEdition = {
  ...withSecondEditionDrills(layouts[healthSheetId]),
  recallChoiceVersion: 2,
};

export const worksheetLayouts = {
  ...layouts,
  "GEO-WINNING-COMPASS-MEMORY-20261206": winningRecallLayout,
  "GEO-AGRI-MEMORY-20261205": agriRecallLayout,
  "INFO1-LESSON-MEMORY-20261205": infoRecallLayout,
  "LE2-ACTIVE-WRITING-MEMORY-20261205": activeWritingRecallLayout,
  [healthSheetId]: healthRecallLayout,
  [scrambleSheetId]: {
    ...scrambleSecondEdition,
    version: 3,
    recallChoiceVersion: 2,
    scopeNote:
      "空欄をタップして4択で答えます。 " + scrambleFirstEdition.scopeNote,
  },
};

function worksheetLayout(key, version) {
  const latest = worksheetLayouts[key];
  const previous = layouts[key];
  if (latest?.version === version) return latest;
  if (key === "INFO1-LESSON-MEMORY-20261205" && version === 3)
    return infoRecallThirdEdition;
  if (key === scrambleSheetId && version === 2) return scrambleSecondEdition;
  if (key === healthSheetId && version === 2) return healthSecondEdition;
  return previous?.version === version ? previous : null;
}

const worksheetCountLabel = (layout) =>
  layout?.countLabel ?? (layout?.directChoices ? "問" : "空欄");

export function recallChoices(sheetView, item, questions) {
  if (!item) return [];
  const version = worksheetLayout(
    sheetView.key,
    sheetView.sheet?.catalogVersion,
  )?.recallChoiceVersion;
  if (!version) return [];
  const id = `${item.q.id}-DRILL`;
  const drill = questions.find(
    (q) => q.id === id && q.version === version && q.status === "verified",
  );
  return drill?.answer === item.b.answer ? practiceChoices(drill) : [];
}

function blockNumbers(block) {
  const parts = block.rows
    ? block.rows.flatMap((row) => row.flatMap((cell) => cell.parts))
    : (block.parts ?? []);
  return [
    ...parts.filter((part) => typeof part === "number"),
    ...(block.numbers ?? []),
  ];
}

export function memoryUnits(sheetView) {
  const { key, sheet, visible } = sheetView;
  if (!sheet) return [];
  const layout = worksheetLayout(key, sheet.catalogVersion);
  if (layout) {
    const authored = layout.units
      .map((unit, index) => ({
        ...unit,
        index,
        panes: unit.sections.map((i) => sheet.sections[i]),
      }))
      .filter((unit) => unit.panes.some((pane) => visible.includes(pane)));
    const supplemental = visible
      .filter((pane) => pane.supplemental)
      .map((pane) => ({
        name: pane.title,
        index: layout.units.length + sheet.sections.indexOf(pane),
        panes: [pane],
        supplemental: true,
      }));
    return [...authored, ...supplemental];
  }
  return visible.map((pane) => ({
    name: pane.title,
    index: sheet.sections.indexOf(pane),
    panes: [pane],
    supplemental: pane.supplemental,
  }));
}

export function memoryScope(units, index) {
  return units.find((unit) => unit.index === index) ?? units[0];
}

export function memoryUnitItems(unit) {
  return unit?.reviewItems ?? unit?.panes.flatMap((pane) => pane.items) ?? [];
}

export function markedMemoryUnits(units, isMarked) {
  return units.flatMap((unit) => {
    const items = memoryUnitItems(unit);
    const missed = new Set(items.filter(isMarked).map((item) => item.number));
    if (!missed.size) return [];
    const property = unit.blocks ? "blocks" : "lines";
    if (!unit[property]) return [unit];

    const numbers = new Set();
    const includesMistake = (parts) => {
      if (!parts.some((number) => missed.has(number))) return false;
      for (const part of parts) if (typeof part === "number") numbers.add(part);
      return true;
    };
    // Keep the original indexes so reading figures and disclosure keys still match.
    const blocks = unit[property].map((block) =>
      includesMistake(blockNumbers(block)) ? block : null,
    );
    const reading = (unit.reading ?? []).map((exercise) =>
      exercise &&
      includesMistake([
        ...exercise.numbers,
        ...exercise.rows.map(([, number]) => number),
        ...(exercise.followup?.blanks ?? []),
      ])
        ? exercise
        : null,
    );
    return [
      {
        ...unit,
        [property]: blocks,
        reading,
        reviewItems: items.filter((item) => numbers.has(item.number)),
      },
    ];
  });
}

export function unitPracticeKeys(unit, questions) {
  if (!unit?.drills?.length) return [];
  const available = new Set(
    questions
      .filter((q) => q.status === "verified" && q.answer_format !== "memory")
      .map(keyOf),
  );
  return unit.drills.filter((key) => available.has(key));
}

export function memoryView(data, state, sheetView, { esc, catalog }) {
  const { key, sheet, sheets } = sheetView;
  const layout = worksheetLayout(key, sheet?.catalogVersion);
  const scopeNote = layout?.scopeNote;
  const directChoices = layout?.directChoices;
  const countLabel = worksheetCountLabel(layout);
  const versions = new Map(
    latestRecords(data.study_records ?? [], "sheet").map(
      ({ record_key, payload }) => [record_key, payload.catalogVersion ?? 0],
    ),
  );
  const installed = new Map(sheets);
  const publicKeys = new Set();
  const update = catalog.find(
    ({ id, version }) => id === key && version > (versions.get(id) ?? 0),
  );
  const add = catalog.find(({ id }) => key === `source:${id}`);
  const catalogAction = update
    ? `<button data-action="worksheet-update" data-key="${esc(update.id)}">第${update.version}版に更新</button>`
    : add
      ? `<button data-action="worksheet-update" data-key="${esc(add.id)}">公開ワークシートを追加</button>`
      : "";
  const option = (id, label) =>
    `<option value="${esc(id)}" ${id === key ? "selected" : ""}>${esc(label)}</option>`;
  const publicOptions = catalog
    .map(({ id, title, version, blanks }) => {
      const current = installed.has(id) ? id : `source:${id}`;
      if (installed.has(current)) {
        publicKeys.add(current);
        return option(current, installed.get(current).label);
      }
      const count = worksheetCountLabel(worksheetLayout(id, version));
      const update = versions.has(id) ? "・更新あり" : "";
      return option(`catalog:${id}`, `${title}（${blanks}${count}）${update}`);
    })
    .join("");
  const privateOptions = sheets
    .filter(([id]) => !publicKeys.has(id))
    .map(([id, entry]) => option(id, entry.label))
    .join("");
  const picker = `<label class="recall-picker">暗記ワークシート<select id="memory-sheet" ${sheets.length || publicOptions ? "" : "disabled"}>${sheets.length ? "" : `<option value="" selected disabled>${publicOptions ? "暗記ワークシートを選ぶ" : "条件に合うワークシートがありません"}</option>`}${privateOptions}${publicOptions ? `<optgroup label="公開ワークシート">${publicOptions}</optgroup>` : ""}</select></label>${catalogAction}`;
  if (!sheet) return picker;

  const ordered = (items) => [...items].sort((a, b) => a.number - b.number);
  const full = sheet.sections.flatMap((s) => s.items);
  const worksheetBlanks = sheet.sections.reduce(
    (sum, section) => sum + (section.supplemental ? 0 : section.items.length),
    0,
  );
  const items = new Map(full.map((item) => [item.number, item]));
  const marked = new Map(
    full.map((item) => [
      item.number,
      mistakeCount(data.recall_events, item.q, item.b.id),
    ]),
  );
  const incorrect = full.filter((item) => marked.get(item.number) > 0).length;
  const checked = full.filter((item) =>
    state.memorySeen.has(`${key}:${item.number}`),
  ).length;
  const units = memoryUnits(sheetView);
  const selected = memoryScope(units, state.memoryUnit);
  const reviewUnits = state.onlyMarked
    ? markedMemoryUnits(
        units,
        (item) => marked.get(item.number) >= state.minimumMistakes,
      )
    : [];
  const scope = state.onlyMarked
    ? reviewUnits.flatMap(memoryUnitItems)
    : memoryUnitItems(selected);
  const markedThisSession = full.filter((item) =>
    activeSessionEvent(
      data.recall_events,
      state.recallSession,
      item.q,
      item.b.id,
    ),
  ).length;
  const active = scope.find(
    (item) => item.number === Number(state.memoryActive),
  );
  const choices = recallChoices(sheetView, active, data.questions);
  const recorded =
    active &&
    activeSessionEvent(
      data.recall_events,
      state.recallSession,
      active.q,
      active.b.id,
    );
  const numberText = (number) => String(number).padStart(2, "0");
  const stickerIds = new Set();

  function sticker(item, onFigure = false, duplicate = false) {
    if (!item) return "";
    const { b, q, number, x, y } = item;
    const anchor =
      !duplicate && !stickerIds.has(number) ? `id="recall-q-${number}"` : "";
    if (anchor) stickerIds.add(number);
    const count = marked.get(number);
    const box = onFigure && figureFootprint(item);
    const open = state.memoryOpen.has(String(number));
    const choiceMode = Boolean(layout?.recallChoiceVersion);
    const choosing = choiceMode && active?.number === number && !open;
    const actionLabel = open
      ? "答えを隠す"
      : choosing
        ? "選択肢を閉じる"
        : choiceMode
          ? "選択肢を表示"
          : "答えを表示";
    const label = `${number}番、${count}回。${actionLabel}${box ? "。" + b.before + b.after : ""}`;
    const style = onFigure
      ? `style="--x:${x}%;--y:${y}%${box ? `;--pin-width:${box.width}%;--pin-height:${box.height}%` : ""}"`
      : "";
    const text = onFigure
      ? esc(box && open ? b.answer : numberText(number))
      : `<span class="recall-number">${numberText(number)}</span><span class="recall-slot">${open ? esc(b.answer) : '<span aria-hidden="true">＿＿</span>'}</span>`;
    return `<button type="button" ${anchor} class="sticky-answer ${onFigure ? "diagram-pin" : "recall-inline"} ${box ? "diagram-pin-box" : ""}" data-action="flip-blank" data-number="${number}" data-memory-key="${esc(keyOf(q))}" data-level="${Math.min(count, 5)}" ${style} aria-expanded="${open || choosing}" aria-label="${esc(label)}"><span class="sticky-content">${text}</span>${count ? `<span class="memory-count" aria-hidden="true">${count}</span>` : ""}</button>`;
  }

  function choiceButtons(item, options, direct = false) {
    return `<div class="recall-options${direct ? " recall-options-direct" : ""}" role="group" aria-label="${item.number}番の選択肢">${options.map((choice, index) => `<button type="button" data-action="memory-choice" data-option="${index}"${direct ? ` data-question-number="${item.number}"` : ""}>${esc(choice.text)}</button>`).join("")}</div>`;
  }

  function choiceFeedback() {
    const verdict = state.memoryChoice ? "正解" : "不正解";
    return `<div class="recall-choice-feedback"><p role="status" tabindex="-1"><strong>${verdict}　答え ${esc(active.b.answer)}</strong></p>${active.q.explanation ? `<p>${esc(active.q.explanation)}</p>` : ""}${!state.memoryChoice && recorded ? '<button type="button" data-action="memory-minus">間違いの記録を取り消す</button>' : ""}</div>`;
  }

  function choicePanel(parts) {
    if (!choices.length || !parts.includes(active.number)) return "";
    return state.memoryOpen.has(String(active.number))
      ? choiceFeedback()
      : choiceButtons(active, choices);
  }

  function directQuestion(item, title) {
    if (!item) return "";
    const { number, q, b } = item;
    const opened = state.memoryOpen.has(String(number));
    const answer =
      active?.number === number
        ? choiceFeedback()
        : `<div class="recall-choice-feedback"><p><strong>答え ${esc(b.answer)}</strong></p><p>${esc(q.explanation)}</p></div>`;
    const options = opened
      ? `${answer}<button type="button" data-action="flip-blank" data-number="${number}">もう一度解く</button>`
      : choiceButtons(
          item,
          recallChoices(sheetView, item, data.questions),
          true,
        );
    const count = marked.get(number);
    const heading = title
      ? `<h4>${esc(title)}</h4><p class="recall-prose">${esc(q.prompt)}</p>`
      : `<h4>${numberText(number)}　${esc(q.prompt)}</h4>`;
    return `<section class="recall-block" id="recall-q-${number}">${heading}${count ? `<p>間違い ${count}回</p>` : ""}${options}</section>`;
  }

  function image(figure) {
    if (figure.crop)
      return cropFigure(figure.src, figure.crop, figure.alt || "図表", esc);
    const size = hasFigureSize(figure)
      ? ` width="${figure.width}" height="${figure.height}"`
      : "";
    return `<img loading="lazy" src="${esc(figure.src)}" alt="${esc(figure.alt || "")}"${size}>`;
  }

  function artwork(figure, pins, name, isReading = false, extraPins = []) {
    const boxed = pins.some(figureFootprint);
    const drawing = `<div class="memory-figure">${image(figure)}${pins.map((item) => sticker(item, true)).join("")}${extraPins.map(({ number, x, y }) => sticker({ ...items.get(number), x, y }, true, true)).join("")}</div>`;
    const scroller = boxed
      ? `<div class="memory-figure-scroll ${isReading ? "recall-fit" : ""}" id="recall-figure-${name}" data-picture="${name}" tabindex="0" aria-label="${esc(figure.alt || "図表")}">${drawing}</div>`
      : drawing;
    const keyItems = pins.filter(
      (item) =>
        !figureFootprint(item) && state.memoryOpen.has(String(item.number)),
    );
    return `<figure class="recall-artwork">${scroller}${boxed ? `<p class="recall-figure-tools"><button type="button" data-action="memory-zoom" data-picture-id="${name}" aria-controls="recall-figure-${name}" aria-pressed="false">穴埋め図を拡大</button></p>` : ""}${keyItems.length ? `<figcaption>${keyItems.map((item) => `<span>${numberText(item.number)} ${esc(item.b.answer)}</span>`).join(" ")}</figcaption>` : ""}</figure>`;
  }

  function answerKey(unit) {
    return `<details class="recall-answer-key" data-disclosure="answers-${unit.index}"><summary>解答一覧</summary><ul>${ordered(
      memoryUnitItems(unit),
    )
      .map(
        (item) =>
          `<li><strong>${numberText(item.number)}</strong> ${esc(item.b.answer)}</li>`,
      )
      .join("")}</ul></details>`;
  }

  function authoredBlocks(unit) {
    const renderParts = (parts) =>
      parts
        .map((part) => {
          if (typeof part === "string") return esc(part);
          if (typeof part === "number") return sticker(items.get(part));
          return `<strong>${esc(part.strong)}</strong>`;
        })
        .join("");
    return (unit.blocks ?? unit.lines)
      .map((block, index) => {
        if (!block) return "";
        if (directChoices) return directQuestion(items.get(block.parts[0]));
        if (block.standalone)
          return directQuestion(items.get(block.parts.at(-1)), block.title);
        const title = block.title ? `<h4>${esc(block.title)}</h4>` : "";
        if (block.rows) {
          const rows = block.rows.map(
            (row) =>
              `<tr>${row
                .map((cell) => {
                  const tag = cell.header ? "th" : "td";
                  const scope = cell.header === "row" ? "row" : "col";
                  return `<${tag}${cell.header ? ` scope="${scope}"` : ""}${cell.rowspan ? ` rowspan="${esc(cell.rowspan)}"` : ""}${cell.colspan ? ` colspan="${esc(cell.colspan)}"` : ""}>${renderParts(cell.parts)}</${tag}>`;
                })
                .join("")}</tr>`,
          );
          const headerRows =
            block.headerRows ??
            (block.rows[0].every(
              (cell) => cell.header === true || cell.header === "col",
            )
              ? 1
              : 0);
          const caption = block.caption
            ? `<caption>${esc(block.caption)}</caption>`
            : "";
          return `<section class="recall-block">${title}<div class="recall-table-scroll" data-recall-scroll="${unit.index}-${index}" tabindex="0" role="region" aria-label="${esc(block.caption || block.title || unit.name)}"><table class="recall-table">${caption}${headerRows ? `<thead>${rows.slice(0, headerRows).join("")}</thead>` : ""}<tbody>${rows.slice(headerRows).join("")}</tbody></table></div></section>`;
        }
        if (block.figure) {
          return `<div class="recall-schematics"><figure>${image(block.figure)}${block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : ""}</figure></div>`;
        }
        const pictures = block.figures?.length
          ? `<div class="recall-schematics">${block.figures.map((figure) => `<figure>${image(figure)}</figure>`).join("")}</div>`
          : "";
        const figures =
          pictures && !state.onlyMarked
            ? `<details class="recall-disclosure" data-disclosure="figures-${unit.index}-${index}"><summary>図を見る</summary>${pictures}</details>`
            : pictures;
        return `<section class="recall-block">${title}<p class="recall-prose">${renderParts(block.parts)}</p>${choicePanel(block.parts)}${figures}</section>`;
      })
      .join("");
  }

  function authored(unit) {
    const readingPane = unit.panes.at(-1);
    const images = readingPane.figures;
    const lines = authoredBlocks(unit);
    const reading = (unit.reading ?? [])
      .map((exercise, index) => {
        if (!exercise) return "";
        const figure = images[index];
        const pins = exercise.numbers.map((n) => items.get(n));
        const prompts = exercise.rows
          .map(
            ([before, n, after]) =>
              `<p class="recall-prose">${esc(before)}${exercise.numbers.includes(n) ? `<a href="#recall-q-${n}" class="recall-number-link">${numberText(n)}</a>` : sticker(items.get(n))}${esc(after)}</p>`,
          )
          .join("");
        const suffix = `${unit.index}-${index}`;
        const key = `<details class="recall-disclosure" data-disclosure="key-${suffix}"><summary>答え入りの図を見る</summary><figure class="recall-artwork"><div class="memory-figure recall-image-key">${image(figure)}${pins.map((item) => `<span class="recall-picture-answer" style="--x:${item.x}%;--y:${item.y}%;--pin-width:${item.width}%;--pin-height:${item.height}%">${esc(item.b.answer)}</span>`).join("")}</div></figure></details>`;
        return `<article class="recall-block recall-reading-item"><h5>${esc(figure.title)}</h5><p class="recall-instruction">${esc(exercise.instruction || "図の手がかりから、番号の語句を答える。")}</p>${artwork(figure, pins, suffix, true)}${exercise.followup ? `<p class="recall-instruction">${esc(exercise.followup.instruction)}</p><p class="recall-prose">${exercise.followup.blanks.map((n, i) => `<span class="recall-climate">${i + 1}番目 ${sticker(items.get(n))}</span>`).join("")}</p>` : ""}${key}${exercise.fold_rows && !state.onlyMarked ? `<details class="recall-disclosure" data-disclosure="read-${suffix}"><summary>${esc(exercise.fold_rows)}</summary>${prompts}</details>` : prompts}</article>`;
      })
      .join("");
    const practice = !state.onlyMarked && readingPane.practice;
    return `${lines}${reading ? `<section id="memory-reading" class="recall-reading"><h4>図表の読み取り</h4>${reading}</section>` : ""}${practice ? `<section class="recall-block"><h4>${esc(unit.practiceTitle || "1文で説明")}</h4><p class="recall-prose">${esc(practice.prompt)}</p><details class="recall-disclosure" data-disclosure="explain-${unit.index}"><summary>解答例</summary><p>${esc(practice.answer)}</p></details></section>` : ""}${answerKey(unit)}`;
  }

  function regular(unit) {
    const figures = unit.panes[0].figures ?? [];
    const source = memoryUnitItems(unit);
    const onFigure = (item) =>
      item.x != null &&
      item.y != null &&
      Boolean(figures[item.figureIndex ?? 0]);
    const lines = Map.groupBy(
      source.filter((item) => !onFigure(item)),
      (item) =>
        item.line != null ? `line:${item.line}` : `number:${item.number}`,
    );
    return `${figures
      .map((figure, index) => {
        const pins = source.filter(
          (item) => onFigure(item) && (item.figureIndex ?? 0) === index,
        );
        return figure && (pins.length || state.onlyMarked)
          ? artwork(
              figure,
              pins,
              `${unit.index}-${index}`,
              false,
              index === 0 ? (unit.extraPins ?? []) : [],
            )
          : "";
      })
      .join(
        "",
      )}${Array.from(lines.values(), (line) => `<div class="recall-line"><p class="recall-prose">${line.map((item) => `${esc(item.b.before)}${sticker(item)}${esc(item.b.after)}`).join("")}</p></div>`).join("")}${answerKey(unit)}`;
  }

  function unitContent(unit) {
    return unit.blocks || unit.lines ? authored(unit) : regular(unit);
  }

  const authorUnits = units.filter((unit) => !unit.supplemental);
  const extraUnits = units.filter((unit) => unit.supplemental);
  const unitButton = (unit) =>
    `<button type="button" data-action="memory-unit" data-unit="${unit.index}" ${unit === selected ? 'aria-current="true"' : ""}><span>${esc(unit.name)}</span><small>${memoryUnitItems(unit).length}${countLabel}</small></button>`;
  const unitOption = (unit) =>
    `<option value="${unit.index}" ${unit === selected ? "selected" : ""}>${esc(unit.name)}</option>`;
  const coverage =
    selected?.coverage && !state.onlyMarked
      ? `<details class="recall-coverage" data-disclosure="coverage-${selected.index}"><summary>この単元の${esc(selected.coverageLabel || "スライド")}対応表</summary><table><thead><tr><th>${esc(selected.coverageLabel || "スライド")}</th><th>関連する問題</th></tr></thead><tbody>${selected.coverage.map(([page, numbers]) => `<tr><th scope="row">${page}</th><td>${numbers.length ? numbers.map((n) => `<a href="#recall-q-${n}">${numberText(n)}</a>`).join("　") : "目次・進行"}</td></tr>`).join("")}</tbody></table></details>`
      : "";
  const unitHeading = (unit) =>
    `<div class="recall-unit-head"><h3 tabindex="-1">${esc(unit.name)}</h3><span>${memoryUnitItems(unit).length}${countLabel}</span></div>`;
  const sequence = selected?.supplemental ? extraUnits : authorUnits;
  const unitPosition = sequence.indexOf(selected);
  const previous = sequence[unitPosition - 1];
  const next = sequence[unitPosition + 1];
  const rangeButton = (unit, label, direction) =>
    unit
      ? `<button class="recall-range-${direction}" type="button" data-action="memory-unit" data-unit="${unit.index}">${label}</button>`
      : "";
  const rangeNavigation =
    previous || next
      ? `<nav class="recall-range-navigation" aria-label="前後の範囲">${rangeButton(previous, "前の範囲", "previous")}${rangeButton(next, "次の範囲", "next")}</nav>`
      : "";
  const practiceKeys = unitPracticeKeys(selected, data.questions);
  const practiceButton = practiceKeys.length
    ? `<p class="recall-jump"><button type="button" data-action="memory-practice">この単元の演習を解く（${practiceKeys.length}問）</button></p>`
    : "";
  const content = state.onlyMarked
    ? reviewUnits
        .map(
          (unit) =>
            `<section class="memory-card" id="memory-range-${unit.index}">${unitHeading(unit)}${unitContent(unit)}</section>`,
        )
        .join("") ||
      (state.minimumMistakes === 1
        ? "<p>間違いを記録した箇所はありません。</p>"
        : `<p>${state.minimumMistakes}回以上間違えた箇所はありません。</p>`)
    : selected
      ? `<section class="memory-card" id="memory-range-${selected.index}">${unitHeading(selected)}${practiceButton}${selected.reading?.some(Boolean) ? '<p class="recall-jump"><a href="#memory-reading">図表の読み取りへ</a></p>' : ""}${unitContent(selected)}${rangeNavigation}</section>`
      : "";
  const shown =
    scope.length > 0 &&
    scope.every((item) => state.memoryOpen.has(String(item.number)));
  return `${picker}<div class="recall-layout" data-worksheet="${esc(key)}">
    <article class="recall-sheet">
      <h2 class="recall-sheet-title">${esc(sheet.label)}</h2>
      <p class="recall-subtitle">${worksheetBlanks}${countLabel}</p>
      ${scopeNote ? `<p class="recall-subtitle">${esc(scopeNote)}</p>` : ""}
      ${units.length && !state.onlyMarked ? `<div class="recall-index"><h3>目次</h3><nav aria-label="暗記範囲">${authorUnits.map(unitButton).join("")}</nav>${extraUnits.length ? `<details class="recall-disclosure" data-disclosure="extra-recall" ${selected?.supplemental ? "open" : ""}><summary>追加の暗記項目</summary><nav aria-label="追加の暗記項目">${extraUnits.map(unitButton).join("")}</nav></details>` : ""}</div><label class="recall-unit-picker">範囲<select id="memory-jump">${authorUnits.map(unitOption).join("")}${extraUnits.length ? `<optgroup label="追加の暗記項目">${extraUnits.map(unitOption).join("")}</optgroup>` : ""}</select></label>` : ""}
      <div class="recall-toolbar">
        <div class="recall-modes" role="group" aria-label="復習モード">
          <button type="button" data-action="memory-mode" data-marked="false" aria-pressed="${!state.onlyMarked}">シート全体</button>
          <button type="button" data-action="memory-mode" data-marked="true" aria-pressed="${state.onlyMarked}" aria-label="間違えた箇所のある範囲">間違えた箇所 ${incorrect}</button>
        </div>
        ${state.onlyMarked ? `<form id="memory-threshold" class="recall-threshold"><label for="memory-minimum">間違い回数</label><input type="number" name="minimum" id="memory-minimum" min="1" step="1" value="${state.minimumMistakes}" aria-describedby="memory-minimum-unit" required><span id="memory-minimum-unit">回以上</span><button type="submit">絞り込む</button></form>` : ""}
        <div class="recall-tools">
          <button type="button" data-action="${shown ? "hide-answers" : "memory-show"}" ${scope.length ? "" : "disabled"}>${directChoices ? (shown ? "答えをすべて隠す" : "答えをすべて見る") : shown ? "付箋をすべて戻す" : "付箋をすべてはがす"}</button>
          <button type="button" data-action="memory-paper-dialog">紙の結果を記録</button>
        </div>
      </div>
      ${coverage}
      <div class="memory-list">${content}</div>
      <footer class="recall-footer"><span>今回 ${checked}箇所確認・${markedThisSession}箇所記録</span><button class="primary" type="button" data-action="memory-finish">復習を終える</button></footer>
    </article>
  </div>
  <dialog id="recall-paper-dialog" aria-labelledby="recall-paper-title"><form id="memory-paper" class="stack" aria-describedby="recall-paper-error"><h2 id="recall-paper-title">紙の結果を記録</h2><p>間違えた問題番号をまとめて入力します。</p><label>シート番号（${sheet.version ? `第${sheet.version}版` : "表示中のシート"}）<input name="numbers" maxlength="2000" placeholder="03, 12, 27〜29" required></label><p id="recall-paper-error" class="error" role="alert"></p><div class="actions"><button class="primary" type="submit">まとめて記録</button><button type="button" data-action="close">閉じる</button></div></form></dialog>
  <dialog id="recall-finish-dialog" aria-labelledby="recall-finish-title"><h2 id="recall-finish-title">今回の復習</h2><p>今回 ${checked}箇所の答えを確認しました。</p><div class="actions"><button class="primary" type="button" data-action="memory-new">新しい復習を始める</button><button type="button" data-action="close">復習に戻る</button></div></dialog>
  ${active && !choices.length ? `<section class="memory-record" aria-label="暗記の記録"><div aria-live="polite"><strong>${active.number}番${active.x == null ? "" : "　" + esc(active.b.answer)} · 累計 ${marked.get(active.number)}回</strong>${active.q.explanation ? `<p>${esc(active.q.explanation)}</p>` : ""}</div><div class="actions"><button data-action="memory-minus" ${recorded ? "" : "disabled"}>−1</button><button class="primary" data-action="memory-plus" ${recorded ? "disabled" : ""} aria-label="間違えた ＋1">＋1</button><button data-action="memory-close">閉じる</button></div></section>` : ""}`;
}
