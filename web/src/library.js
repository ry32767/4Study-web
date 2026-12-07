import { keyOf } from "./core.js";
import { latestRecords } from "./planner.js";
import { schoolGroup } from "./school.js";

const filterGroups = [
  ["subjects", "教科"],
  ["materials", "教材"],
  ["fields", "分野・単元"],
];

const agricultureSources = [
  ["農業の条件", "DOC-4beb9be3b617d658fb14f2b3"],
  ["遊牧・焼畑・オアシス農業", "DOC-c0f9ed37a92161fffad72962"],
  ["集約的稲作・畑作農業", "DOC-6895b7ba0b430bed8d0f37ad"],
  ["ヨーロッパの商業的農業", "DOC-89f1f261e7c499d308901faa"],
  ["企業的穀物・畑作農業", "DOC-f61c4a3576ad1431d13e4ccd"],
  ["企業的牧畜とアメリカの農業", "DOC-51cd8ca79c2e71f927e981b8"],
  ["プランテーション農業", "DOC-e3ec3ad6461e20ed3d4dd84d"],
  ["日本の農業", "DOC-54c5c5a5ecd739515f9efc41"],
];

const knownMaterials = [
  {
    id: "HEALTH-TEST-MEMORY-20261208",
    title: "保健 テスト対策暗記シート",
    subject: "保健",
    source: /^保健テスト対策プリント$/,
  },
  {
    id: "GEO-WINNING-COMPASS-MEMORY-20261206",
    title: "Winning COM.-PASS 農林水産業",
    subject: "地理",
    source: /^winning com\.-pass 農林水産業$/i,
  },
  {
    id: "GEO-AGRI-MEMORY-20261205",
    title: "農業",
    subject: "地理",
    matches(q, source, unit) {
      const index = agricultureSources.findIndex(([name]) => name === unit);
      return (
        index >= 0 &&
        (source === `農業の${index + 1} ${unit}` ||
          (source === unit && q.source_id === agricultureSources[index][1]))
      );
    },
  },
  {
    id: "LE2-ACTIVE-WRITING-MEMORY-20261205",
    title: "Active Writing Complete Course",
    subject: "論理表現",
    source: /^active writing complete course(?: lesson\s*(\d+)(?=\s|$))?$/i,
    unit: /^lesson\s*(\d+)(?=\s|$)/i,
  },
  {
    id: "INFO1-LESSON-MEMORY-20261205",
    title: "情報Ⅰの授業プリント",
    subject: "情報",
    source: /^情報i(?:の授業プリント(?:3本)?|\s*第\s*(\d+)\s*章プリント)$/i,
    unit: /^第\s*(\d+)\s*章/,
  },
];

export function librarySelection() {
  return { subjects: new Set(), fields: new Set(), materials: new Set() };
}

const normalized = (value) =>
  value.normalize("NFKC").trim().replace(/\s+/g, " ");
const subjectName = (subject, course) =>
  subject === "保健体育" && course === "保健"
    ? course
    : schoolGroup(subject, course) || subject;

export function libraryItem(q, material = q.source_id, label = q.source_label) {
  const subject = subjectName(q.subject, q.course);
  const unit = normalized(q.unit ?? "");
  const source = normalized(q.source_label ?? label ?? "");
  const known = knownMaterials.find(
    (entry) =>
      entry.subject === subject &&
      (entry.id === material ||
        entry.source?.test(source) ||
        entry.matches?.(q, source, unit)),
  );
  const chapter =
    known && (known.unit?.exec(unit)?.[1] ?? known.source?.exec(source)?.[1]);
  return {
    subjects: subject,
    fields: JSON.stringify(
      chapter
        ? [subject, known.id, Number(chapter)]
        : [subject, known?.id ?? material, unit],
    ),
    fieldLabel: q.unit,
    materials: known?.id ?? material,
    materialLabel: known?.title ?? label,
  };
}

export function publicLibrary(catalog, layouts, mode) {
  return catalog.flatMap((entry) => {
    const layout = layouts[entry.id];
    const units =
      layout?.version === entry.version
        ? layout.units
        : [{ name: "単元未分類" }];
    return units.flatMap((unit) => {
      if (mode === "exercise" && !unit.drills?.length) return [];
      return [
        {
          ...libraryItem({
            subject: entry.subject,
            course: entry.subject,
            unit: unit.name,
            source_id: entry.id,
            source_label: entry.title,
          }),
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
  for (const { group: key, values } of groupOptions(entries, selection)) {
    if (key === group) {
      if (value === null)
        selection[group] =
          selection[group].size === values.size
            ? new Set()
            : new Set(values.keys());
      else if (checked) selection[group].add(value);
      else selection[group].delete(value);
    }
    for (const selected of selection[key])
      if (!values.has(selected)) selection[key].delete(selected);
  }
}

export function upcomingScopes(records, entries, today) {
  return latestRecords(records, "goal")
    .flatMap(({ record_key, payload }) => {
      const { examDate, examMaterial, examUnits } = payload;
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(examDate ?? "") ||
        examDate < today ||
        !examMaterial ||
        !Array.isArray(examUnits) ||
        !examUnits.length
      )
        return [];
      const matches = entries.filter(
        (item) =>
          item.materials === examMaterial &&
          examUnits.some(
            (name) => normalized(name) === normalized(item.fieldLabel),
          ),
      );
      if (!matches.length) return [];
      const units = [...new Set(matches.map((item) => item.fieldLabel))];
      return [
        {
          key: record_key,
          examDate,
          material: examMaterial,
          title: matches[0].materialLabel,
          range: payload.pages || payload.range,
          units,
        },
      ];
    })
    .sort((a, b) => a.examDate.localeCompare(b.examDate))
    .slice(0, 3);
}

export function chooseExamScope(entries, scope) {
  const selection = librarySelection();
  for (const item of entries.filter(
    (item) =>
      item.materials === scope.material &&
      scope.units.includes(item.fieldLabel),
  )) {
    selection.subjects.add(item.subjects);
    selection.fields.add(item.fields);
    selection.materials.add(item.materials);
  }
  return selection;
}

export function libraryFilters(
  entries,
  selection,
  { esc, open, scopes, mode },
) {
  const anySelected = filterGroups.some(([group]) => selection[group].size);
  return `${scopes.length ? `<section class="panel exam-recommendations"><h2>次のテストに向けて</h2><ul>${scopes.map((scope) => `<li><div><small>${esc(scope.examDate.slice(5).replace("-", "/"))}の考査</small><strong>${esc(scope.title)}</strong>${scope.range ? `<span>${esc(scope.range)}</span>` : ""}</div><button type="button" data-action="library-scope" data-scope="${esc(scope.key)}">${mode === "memory" ? "範囲を覚える" : "範囲を絞り込む"}</button></li>`).join("")}</ul></section>` : ""}
    <section class="library-filters" aria-label="教材の絞り込み">
    <details data-library-group="filters" ${open.has("filters") ? "open" : ""}>
    <summary>絞り込み${anySelected ? " <small>選択あり</small>" : ""}</summary>
    ${anySelected ? '<button type="button" class="link library-clear" data-action="library-clear">絞り込みを解除</button>' : ""}
    <div class="library-filter-groups">${[...groupOptions(entries, selection)]
      .map(({ group, title, values }) => {
        const count = selection[group].size;
        const labels = [...values.values()];
        return `<section class="library-group" data-library-facet="${group}" role="group" aria-label="${title}">
        <div class="library-filter-title"><h3>${title}</h3>${values.size ? `<button type="button" class="link" data-action="library-all" data-group="${group}">${count === values.size ? "選択を解除" : "すべて選択"}</button>` : ""}</div>
        <div class="library-options">${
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
      </section>`;
      })
      .join("")}</div></details>
  </section>`;
}
