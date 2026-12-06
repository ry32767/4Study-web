import entries from "./worksheet-catalog.json";
import { validateQuestions } from "./core.js";
import { latestRecords } from "./planner.js";
import { validateSheet } from "./workbench.js";

export { entries as worksheetCatalog };

export async function loadCatalogWorksheet(id) {
  const entry = entries.find((candidate) => candidate.id === id);
  if (!entry) throw new Error("公開ワークシートが見つかりません。");
  const path = `study/worksheets/${id.toLowerCase()}-${entry.version}.json`;
  const reply = await fetch(import.meta.env.BASE_URL + path, {
    signal: AbortSignal.timeout(15000),
  }).catch(() => {
    throw new Error("公開ワークシートを取得できませんでした。");
  });
  if (!reply.ok) throw new Error("公開ワークシートを取得できませんでした。");
  const pack = await reply.json();
  const questions = validateQuestions(pack.questions);
  const sheet = validateSheet(pack.sheet, questions);
  if (
    sheet.id !== entry.id ||
    sheet.title !== entry.title ||
    sheet.sections.reduce((sum, section) => sum + section.items.length, 0) !==
      entry.blanks
  )
    throw new Error("公開ワークシートの版または空欄数を確認できませんでした。");
  return { entry, questions, sheet };
}

// Version 4 changes only explanations. Earlier attempts keep their original question keys.
const winningSheetId = "GEO-WINNING-COMPASS-MEMORY-20261206";
const winningExplanations = new Map();
let winningRequest;

export async function preparePracticeExplanation(question) {
  if (
    question.version !== 3 ||
    !/^GEO-WINNING-20261206-E\d{2}$/.test(question.id)
  )
    return;
  winningRequest ??= loadCatalogWorksheet(winningSheetId)
    .then(({ questions }) => {
      for (const candidate of questions)
        if (candidate.version === 4 && candidate.status === "verified")
          winningExplanations.set(candidate.id, candidate);
    })
    .catch(() => {
      winningRequest = undefined;
    });
  await winningRequest;
}

export function practiceExplanationText(question) {
  const revision = winningExplanations.get(question.id);
  if (
    question.version === 3 &&
    revision?.prompt === question.prompt &&
    revision.answer === question.answer &&
    revision.source_id === question.source_id &&
    revision.source_question === question.source_question
  )
    return revision.explanation;
  return question.explanation;
}

export async function openCatalogWorksheet(store, id) {
  const entry = entries.find((candidate) => candidate.id === id);
  if (!entry) throw new Error("公開ワークシートが見つかりません。");
  const current = () =>
    latestRecords(store.data.study_records, "sheet").find(
      (row) => row.record_key === id,
    );
  if ((current()?.payload.catalogVersion ?? 0) >= entry.version) return;
  const { questions, sheet } = await loadCatalogWorksheet(id);
  await store.importQuestions(questions);
  const previous = current();
  if ((previous?.payload.catalogVersion ?? 0) >= entry.version) return;
  const { id: key, ...payload } = sheet;
  await store.saveStudy(
    "sheet",
    key,
    { ...payload, catalogVersion: entry.version },
    previous?.revision ?? 0,
  );
}
