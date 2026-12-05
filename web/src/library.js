import { keyOf } from "./core.js";
import { schoolGroup } from "./school.js";

const filterGroups = [
  ["subjects", "教科"],
  ["fields", "分野・単元"],
  ["materials", "教材"],
];

export function librarySelection() {
  return { subjects: new Set(), fields: new Set(), materials: new Set() };
}

const fieldId = (subject, unit) =>
  JSON.stringify([subject, unit.normalize("NFKC")]);
const subjectName = (subject, course) =>
  schoolGroup(subject, course) || subject;

export function libraryItem(q, material = q.source_id, label = q.source_label) {
  return {
    subjects: subjectName(q.subject, q.course),
    fields: fieldId(subjectName(q.subject, q.course), q.unit),
    fieldLabel: q.unit,
    materials: material,
    materialLabel: label,
  };
}

export function publicLibrary(catalog, layouts, mode) {
  return catalog.flatMap((entry) => {
    const layout = layouts[entry.id];
    const units =
      layout?.version === entry.version
        ? layout.units
        : [{ name: "単元未分類" }];
    const subject = subjectName(entry.subject, entry.subject);
    return units.flatMap((unit) => {
      if (mode === "exercise" && !unit.drills?.length) return [];
      return [
        {
          subjects: subject,
          fields: fieldId(subject, unit.name),
          fieldLabel: unit.name,
          materials: entry.id,
          materialLabel:
            mode === "exercise"
              ? (entry.exerciseTitle ?? entry.title)
              : entry.title,
          public: entry,
          keys: unit.drills ?? [],
        },
      ];
    });
  });
}

export function questionLibrary(questions, publicItems) {
  const publicById = new Map(
    publicItems.flatMap((item) =>
      item.keys.map((key) => [key.split("@")[0], item]),
    ),
  );
  return questions.map((q) => {
    const item = publicById.get(q.id);
    return { ...(item ?? libraryItem(q)), q, key: keyOf(q) };
  });
}

export function matchesLibrary(item, selection) {
  return filterGroups.every(
    ([group]) => !selection[group].size || selection[group].has(item[group]),
  );
}

function* groupOptions(entries, selection) {
  let available = entries;
  for (const [group, title] of filterGroups) {
    const labelField =
      { fields: "fieldLabel", materials: "materialLabel" }[group] ?? group;
    const values = new Map(
      available.map((item) => [item[group], item[labelField]]),
    );
    yield { group, title, values };
    if (selection[group].size)
      available = available.filter((item) => selection[group].has(item[group]));
  }
}

export function updateLibrarySelection(
  entries,
  selection,
  group,
  value,
  checked,
) {
  if (checked) selection[group].add(value);
  else selection[group].delete(value);
  for (const { group: key, values } of groupOptions(entries, selection))
    for (const selected of selection[key])
      if (!values.has(selected)) selection[key].delete(selected);
}

export function chooseExamScope(entries, scope) {
  const selection = librarySelection();
  for (const item of entries.filter(
    (item) =>
      item.materials === scope.id &&
      scope.examScope.units.includes(item.fieldLabel),
  )) {
    selection.subjects.add(item.subjects);
    selection.fields.add(item.fields);
    selection.materials.add(item.materials);
  }
  return selection;
}

export function libraryFilters(entries, selection, { esc, open, scopes }) {
  const anySelected = filterGroups.some(([group]) => selection[group].size);
  return `<section class="library-filters" aria-label="教材の絞り込み">
    <div class="library-filter-title"><h2>絞り込み</h2>${anySelected ? '<button type="button" class="link" data-action="library-clear">絞り込みを解除</button>' : ""}</div>
    ${scopes.length ? `<div class="library-exam-scopes"><span>確認済みの考査範囲</span>${scopes.map((scope) => `<button type="button" data-action="library-scope" data-scope="${esc(scope.id)}">${esc(scope.examScope.title)}</button>`).join("")}</div>` : ""}
    <div class="library-filter-groups">${[...groupOptions(entries, selection)]
      .map(({ group, title, values }) => {
        const count = selection[group].size;
        const labels = [...values.values()];
        return `<details data-library-group="${group}" ${open.has(group) ? "open" : ""}>
        <summary><span>${title}</span><small>${count ? `${count}件選択` : "すべて"}</small></summary>
        <div class="library-options" role="group" aria-label="${title}">${
          [...values]
            .map(([id, label]) => {
              const context =
                labels.indexOf(label) !== labels.lastIndexOf(label)
                  ? entries.find((item) => item[group] === id)?.subjects
                  : "";
              return `<label class="library-option"><input type="checkbox" data-library="${group}" value="${esc(id)}" ${selection[group].has(id) ? "checked" : ""}><span>${esc(label)}${context ? ` <small>（${esc(context)}）</small>` : ""}</span></label>`;
            })
            .join("") || '<p class="meta">選べる項目がありません。</p>'
        }</div>
      </details>`;
      })
      .join("")}</div>
  </section>`;
}
