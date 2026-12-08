import { activeAttempts, keyOf, safeStudyImage } from "./core.js";
import { schoolGroup } from "./school.js";
import { latestRecords, reviewCandidates } from "./planner.js";
import { libraryItem, matchesLibrary } from "./library.js";
import { wordOrder } from "./word-order.js";

export const originalLabels = {
  correct: "元テスト：正解",
  incorrect: "元テスト：誤答",
  partial: "元テスト：部分点",
  ungraded: "元テスト：未採点",
  unknown: "元テスト：未確認",
};

export function practiceChoices(q) {
  // Printed option banks keep their own size and wording.
  if (q.shared_context?.choice_texts)
    return q.shared_context.choice_texts.map((text) => ({ id: text, text }));
  // Image-based questions can refer to the original numbered options while
  // retaining the short-answer storage format supported by the database.
  const count = q.shared_context?.option_count;
  if (
    q.answer_format === "short" &&
    !q.choices?.length &&
    (safeStudyImage(q.shared_context?.figure) ||
      q.shared_context?.text?.trim()) &&
    Number.isInteger(count) &&
    count >= 2 &&
    count <= 9 &&
    [..."①②③④⑤⑥⑦⑧⑨".slice(0, count)].includes(q.answer)
  )
    return [..."①②③④⑤⑥⑦⑧⑨".slice(0, count)].map((number) => ({
      id: number,
      text: number,
    }));
  if (!Array.isArray(q.choices) || q.choices.length !== 4) return [];
  const choices = q.choices.map((choice) =>
    typeof choice === "string" ? { id: choice, text: choice } : choice,
  );
  return choices.every(
    (choice) =>
      typeof choice?.id === "string" &&
      choice.id.trim() &&
      typeof choice.text === "string" &&
      choice.text.trim(),
  ) && new Set(choices.map((choice) => choice.id)).size === choices.length
    ? choices
    : [];
}

function normalizeShortAnswer(value) {
  return value
    .normalize("NFC")
    .replace(/[\uFF01-\uFF5E]/gu, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0xfee0),
    )
    .replaceAll("\u3000", " ")
    .trim();
}

export function objectiveAnswer(q) {
  if (q.status !== "verified") return null;
  const choices = practiceChoices(q);
  if (q.choices?.length && !choices.length) return null;
  if (choices.length) {
    const correct = choices.filter((choice) =>
      q.correct_choice_id != null
        ? choice.id === q.correct_choice_id
        : choice.text === q.answer,
    );
    return correct.length === 1
      ? { label: correct[0].text, matches: (value) => value === correct[0].id }
      : null;
  }
  if (q.answer_format !== "short" || !q.answer?.trim()) return null;
  const ordering = wordOrder(q);
  if (ordering) return { label: q.answer, ...ordering };
  const answer = normalizeShortAnswer(q.answer);
  return {
    label: q.answer,
    matches: (value) => normalizeShortAnswer(value) === answer,
  };
}

export function recallBlanks(q, registered = false) {
  if (q.blanks?.length) return q.blanks;
  if (!registered && q.answer_format !== "memory") return [];
  return [{ id: "answer", before: q.prompt, answer: q.answer, after: "" }];
}

export function recallableKeys(data) {
  return new Set(
    [...sheetData(data, {}).available.values()].flatMap((sheet) =>
      sheet.sections.flatMap((section) =>
        section.items.map(({ q }) => keyOf(q)),
      ),
    ),
  );
}
export function mistakeCount(events, q, blankId) {
  const undone = new Set(events.map((e) => e.supersedes).filter(Boolean));
  return events.filter(
    (e) =>
      e.question_id === q.id &&
      (e.question_version === q.version ||
        q.previousRecall?.[e.blank_id] === e.question_version) &&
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
      isPracticeMistake(a),
  ).length;
}

export function isPracticeMistake(attempt) {
  return attempt?.score != null && attempt.score < attempt.max_points;
}

export function practiceMistakeCounts(attempts) {
  const counts = new Map();
  for (const attempt of activeAttempts(attempts)) {
    if (!isPracticeMistake(attempt)) continue;
    const id = attempt.question_id;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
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
  return safeStudyImage(src);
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
  const verified = new Map(
    data.questions
      .filter((q) => q.status === "verified")
      .map((q) => [keyOf(q), q]),
  );
  const available = new Map();
  const coveredBlanks = new Map();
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
          const q = verified.get(item.question);
          const b = q && recallBlanks(q, true).find((b) => b.id === item.blank);
          if (!b) return [];
          // Revised descriptions can refer to the same recall item.
          const previous =
            row.record_key === "INFO1-LESSON-MEMORY-20261205" &&
            q.version === 2 &&
            verified.get(`${q.id}@1`);
          const sameAnswer = previous
            ? recallBlanks(previous, true).some(
                (blank) => blank.id === b.id && blank.answer === b.answer,
              )
            : false;
          if (!coveredBlanks.has(q.id)) coveredBlanks.set(q.id, new Set());
          coveredBlanks.get(q.id).add(b.id);
          const coordinate = (v) =>
            Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
          return [
            {
              ...item,
              x: coordinate(item.x),
              y: coordinate(item.y),
              q: sameAnswer ? { ...q, previousRecall: { [b.id]: 1 } } : q,
              b,
            },
          ];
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
  const sourceCounts = new Map();
  for (const q of all.sort(
    (a, b) =>
      a.source_page - b.source_page ||
      (a.source_question || "").localeCompare(b.source_question || "", "ja", {
        numeric: true,
      }),
  )) {
    const blanks = recallBlanks(q);
    if (!blanks.length) continue;
    const { materials, materialLabel } = libraryItem(q);
    const registered = available.get(materials);
    // The source-faithful health sheet supersedes the adapted draft items.
    if (
      registered?.catalogVersion >= 3 &&
      q.version < 3 &&
      q.id.startsWith("HEALTH-TEST-MEMORY-20261208-")
    )
      continue;
    const key = registered ? materials : `source:${materials}`;
    const covered = coveredBlanks.get(q.id);
    let number =
      sourceCounts.get(key) ??
      registered?.sections.reduce(
        (max, section) =>
          section.items.reduce(
            (largest, item) => Math.max(largest, item.number),
            max,
          ),
        0,
      ) ??
      0;
    const items = blanks
      .filter((b) => !covered?.has(b.id))
      .map((b) => ({ number: ++number, q, b }));
    sourceCounts.set(key, number);
    if (!items.length) continue;
    if (!available.has(key))
      available.set(key, {
        label: materialLabel,
        version: null,
        sections: [],
      });
    const sheet = available.get(key);
    let section = sheet.sections.find(
      (s) =>
        s.title === q.unit && Boolean(s.supplemental) === Boolean(registered),
    );
    if (!section) {
      section = { title: q.unit, items: [], supplemental: !!registered };
      sheet.sections.push(section);
    }
    section.items.push(...items);
  }
  const matched = state.memoryFilters
    ? null
    : new Set(
        questionList(data, { ...state, reviewOnly: false }).map((q) => q.id),
      );
  const matches = (q, key, label) =>
    matched
      ? matched.has(q.id)
      : matchesLibrary(libraryItem(q, key, label), state.memoryFilters);
  const sheets = [...available].filter(([key, sheet]) =>
    sheet.sections.some((s) =>
      s.items.some(({ q }) => matches(q, key, sheet.label)),
    ),
  );
  const [key, sheet] =
    sheets.find(([k]) => k === state.memorySheet) ?? sheets[0] ?? [];
  const marked = (item) =>
    mistakeCount(data.recall_events, item.q, item.b.id) > 0;
  return {
    key,
    sheet,
    sheets,
    available,
    visible:
      sheet?.sections.filter(
        (s) =>
          s.items.some(({ q }) => matches(q, key, sheet.label)) &&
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
