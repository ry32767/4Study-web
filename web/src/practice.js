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
