import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { navigate } from "./navigation.js";
import { objectiveAnswer } from "../src/practice.js";

const read = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const catalog = read("../src/worksheet-catalog.json");
const layouts = read("../src/worksheet-layouts.json");
const revisedLayouts = {
  "GEO-AGRI-MEMORY-20261205": read("../src/agri-recall-layout.json"),
  "INFO1-LESSON-MEMORY-20261205": read("../src/info-recall-layout.json"),
  "LE2-ACTIVE-WRITING-MEMORY-20261205": read(
    "../src/active-writing-recall-layout.json",
  ),
};

function packageAt(id, version) {
  return read(`../public/study/worksheets/${id.toLowerCase()}-${version}.json`);
}

function publishedExercises(id) {
  const entry = catalog.find((worksheet) => worksheet.id === id);
  const layout = revisedLayouts[id] ?? layouts[id];
  if (entry.version !== layout.version)
    throw new Error(`The layout version does not match the catalog for ${id}`);
  return {
    ...entry,
    firstUnit: layout.units[0].drills.length,
    total: layout.units.flatMap((unit) => unit.drills).length,
  };
}

const information = publishedExercises("INFO1-LESSON-MEMORY-20261205");
const activeWriting = publishedExercises("LE2-ACTIVE-WRITING-MEMORY-20261205");

for (const [id, layout] of Object.entries(revisedLayouts)) {
  test(`${id} keeps its registered blanks and unit exercises`, () => {
    const previous = layouts[id];
    const pack = packageAt(id, layout.version);
    expect(layout.version).toBe(
      catalog.find((entry) => entry.id === id).version,
    );
    if (id === information.id && layout.version === 4) {
      const oldPack = packageAt(id, 3);
      const byId = new Map(pack.questions.map((q) => [q.id, q]));
      const keys = new Set(pack.questions.map((q) => `${q.id}@${q.version}`));
      expect(byId.size).toBe(oldPack.questions.length);
      for (const old of oldPack.questions) {
        const current = byId.get(old.id);
        const { version, ...content } = current;
        const { version: oldVersion, ...oldContent } = old;
        expect(version).toBe(
          isDeepStrictEqual(content, oldContent) ? oldVersion : oldVersion + 1,
        );
        expect(current.blanks.map(({ id }) => id)).toEqual(
          old.blanks.map(({ id }) => id),
        );
      }
      const blanks = (sheet) =>
        sheet.sections.map(({ items }) =>
          items.map(({ number, blank, question }) => [
            number,
            blank,
            question.split("@")[0],
          ]),
        );
      expect(blanks(pack.sheet)).toEqual(blanks(oldPack.sheet));
      const drills = (source) =>
        source.units.map((unit) => unit.drills.map((key) => key.split("@")[0]));
      expect(drills(layout)).toEqual(drills(previous));
      for (const unit of layout.units)
        expect(unit.drills.every((key) => keys.has(key))).toBe(true);
      for (const q of pack.questions.filter(({ id }) => id.includes("-GAP-")))
        expect(q.prompt).not.toBe("【1か所穴埋め】（　）");
    } else {
      expect(pack).toEqual(packageAt(id, previous.version));
      expect(layout.units.map((unit) => unit.drills)).toEqual(
        previous.units.map((unit) => unit.drills),
      );
    }
    for (const unit of layout.units) {
      const expected = unit.sections.flatMap((index) =>
        pack.sheet.sections[index].items.map((item) => item.number),
      );
      const content = (unit.blocks ?? unit.lines)
        .flatMap((block) =>
          block.rows
            ? block.rows.flatMap((row) => row.flatMap((cell) => cell.parts))
            : (block.parts ?? []),
        )
        .filter((part) => typeof part === "number");
      const reading = (unit.reading ?? [])
        .filter(Boolean)
        .flatMap((entry) => [
          ...entry.numbers,
          ...entry.rows.map(([, number]) => number),
          ...(entry.followup?.blanks ?? []),
        ]);
      expect(new Set([...content, ...reading]), unit.name).toEqual(
        new Set(expected),
      );
    }
  });
}

for (const entry of [information, activeWriting]) {
  test(`${entry.title} displays source structure and keeps recall history at phone width`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`/?worksheet=${entry.id}`);
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await expect(
      page.getByRole("heading", { name: entry.title }),
    ).toBeVisible();
    await expect(page.locator(".recall-table th").first()).toBeVisible();
    const pin = page.locator(".memory-card .sticky-answer").first();
    await pin.click();
    await expect(pin).toHaveAttribute("aria-expanded", "true");
    await page.getByRole("button", { name: "間違えた ＋1" }).click();
    await expect(pin.locator(".memory-count")).toHaveText("1");
    await page.evaluate(({ id, version }) => {
      const key = Object.keys(localStorage).find((name) =>
        name.endsWith(":demo"),
      );
      const data = JSON.parse(localStorage.getItem(key));
      const record = data.study_records.find((row) => row.record_key === id);
      record.payload.catalogVersion = version - 1;
      localStorage.setItem(key, JSON.stringify(data));
    }, entry);
    await page.reload();
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await expect(pin.locator(".memory-count")).toHaveText("1");
    await page.getByRole("button", { name: "間違えた箇所のある範囲" }).click();
    await expect(page.locator(".memory-card .memory-count").first()).toHaveText(
      "1",
    );
    await expect(page.locator(".recall-answer-key summary")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await page.screenshot({ path: testInfo.outputPath("updated-recall.png") });
  });
}

test("the Information I update retains recall counts when the answer is unchanged", async ({
  page,
}) => {
  const before = packageAt(information.id, 3);
  const after = packageAt(information.id, information.version);
  const oldQuestions = new Map(
    before.questions.map((q) => [`${q.id}@${q.version}`, q]),
  );
  const newQuestions = new Map(
    after.questions.map((q) => [`${q.id}@${q.version}`, q]),
  );
  const number = after.sheet.sections[0].items.find((item, index) => {
    const old = before.sheet.sections[0].items[index];
    return (
      old.question !== item.question &&
      oldQuestions.get(old.question).blanks.find(({ id }) => id === old.blank)
        .answer ===
        newQuestions
          .get(item.question)
          .blanks.find(({ id }) => id === item.blank).answer
    );
  }).number;
  const packageUrl = `**/${information.id.toLowerCase()}-${information.version}.json`;
  await page.route(packageUrl, (route) => route.fulfill({ json: before }), {
    times: 1,
  });
  await page.goto(`/?worksheet=${information.id}`);
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  const pin = page.locator(`#recall-q-${number}`);
  await pin.click();
  await page.getByRole("button", { name: "間違えた ＋1" }).click();
  await expect(pin.locator(".memory-count")).toHaveText("1");
  await page.evaluate((id) => {
    const key = Object.keys(localStorage).find((name) =>
      name.endsWith(":demo"),
    );
    const data = JSON.parse(localStorage.getItem(key));
    data.study_records.find(
      (row) => row.record_key === id,
    ).payload.catalogVersion = 3;
    localStorage.setItem(key, JSON.stringify(data));
  }, information.id);

  await page.reload();
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await expect(pin).toHaveAttribute("data-memory-key", /@2$/);
  await expect(pin.locator(".memory-count")).toHaveText("1");
  await pin.click();
  await page.getByRole("button", { name: "間違えた ＋1" }).click();
  await expect(pin.locator(".memory-count")).toHaveText("2");
});

test("all published Active Writing ordering exercises grade the given words in order", () => {
  const { questions } = read(
    `../public/study/worksheets/${activeWriting.id.toLowerCase()}-${activeWriting.version}.json`,
  );
  const ordering = questions.filter((q) => q.prompt.startsWith("【並べ替え】"));
  expect(ordering).toHaveLength(16);
  for (const q of ordering) {
    const { words, matches } = objectiveAnswer(q);
    const answer = q.answer.toLowerCase().replace(/[,.]/g, "");
    expect(words.slice().sort()).toEqual(answer.split(" ").sort());
    expect(matches(answer)).toBe(true);
    expect(matches(answer.split(" ").reverse().join(" "))).toBe(false);
  }
});

test("public worksheets open their own unit exercises", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto(`/?worksheet=${information.id}`);
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await expect(
    page.getByRole("heading", { name: "情報Ⅰの暗記シート" }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: `この単元の演習を解く（${information.firstUnit}問）`,
    })
    .click();
  const navigation = page.getByRole("navigation", { name: "問題番号" });
  await expect(navigation.getByRole("button")).toHaveCount(
    information.firstUnit,
  );
  await expect(page.getByRole("radio")).toHaveCount(4);
  await page.screenshot({ path: testInfo.outputPath("info-desktop.png") });
  await page.setViewportSize({ width: 390, height: 940 });
  expect(
    await navigation.evaluate((nav) => nav.scrollWidth > nav.clientWidth),
  ).toBe(true);
  await navigation
    .getByRole("button", { name: String(information.firstUnit), exact: true })
    .click();
  await expect(navigation.locator('[aria-current="step"]')).toHaveText(
    String(information.firstUnit),
  );
  if (information.version >= 2) {
    await expect(page.locator(".practice-sheet > .problem")).toContainText(
      "【1か所穴埋め】",
    );
  }
  await navigation.getByRole("button", { name: "1", exact: true }).click();
  await page.getByRole("radio", { name: /残存性/ }).check();
  await page.getByRole("button", { name: "回答する" }).click();
  await expect(page.locator(".practice-verdict")).toContainText("正解 · 1/1点");
  await page.getByRole("button", { name: "次の問題へ" }).click();
  await expect(navigation.locator('[aria-current="step"]')).toHaveText("2");
  await page.getByRole("button", { name: "一覧に戻る" }).click();
  await expect(
    page.getByRole("heading", { name: "情報Ⅰの暗記シート" }),
  ).toBeVisible();

  await page.setViewportSize({ width: 390, height: 940 });
  const filters = page.getByRole("region", { name: "教材の絞り込み" });
  const disclosure = filters.locator("summary");
  await disclosure.click();
  await page.getByRole("checkbox", { name: "論理表現", exact: true }).check();
  await expect(
    page.locator('#memory-sheet option[value="INFO1-LESSON-MEMORY-20261205"]'),
  ).toHaveCount(0);
  await page
    .locator("#memory-sheet")
    .selectOption(`catalog:${activeWriting.id}`);
  await expect(
    page.getByRole("heading", { name: "Active Writingの暗記シート" }),
  ).toBeVisible();
  await disclosure.click();
  const materials = filters.getByRole("group", { name: "教材", exact: true });
  await expect(
    materials.getByRole("checkbox", { name: /Active Writing/ }),
  ).toHaveCount(1);
  await expect(
    materials.getByRole("checkbox", {
      name: "Active Writing Complete Course",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    filters
      .getByRole("group", { name: "分野・単元" })
      .getByRole("checkbox", { name: /^Lesson 2\s/ }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: `この単元の演習を解く（${activeWriting.firstUnit}問）`,
    })
    .click();
  await expect(navigation.getByRole("button")).toHaveCount(
    activeWriting.firstUnit,
  );
  await expect(page.locator(".practice-sheet > .problem")).toContainText(
    "【穴埋め】",
  );
  await page.getByLabel("答え", { exact: true }).fill("It");
  await page.getByLabel("答え", { exact: true }).press("Enter");
  await expect(page.locator(".practice-verdict")).toContainText("正解 · 1/1点");
  await page.getByRole("button", { name: "次の問題へ" }).click();
  await expect(navigation.locator('[aria-current="step"]')).toHaveText("2");
  if (activeWriting.version >= 2) {
    await navigation
      .getByRole("button", {
        name: String(activeWriting.firstUnit),
        exact: true,
      })
      .click();
    await expect(page.locator(".practice-sheet > .problem")).toContainText(
      "【1か所穴埋め】",
    );
  }
  await navigation.getByRole("button", { name: "3", exact: true }).click();
  await expect(page.locator(".practice-sheet > .problem")).toContainText(
    "【並べ替え】",
  );
  await expect(page.locator(".practice-sheet > .problem")).toContainText(
    "語句（すべて使用）",
  );
  await page.screenshot({ path: testInfo.outputPath("active-mobile.png") });
  const bank = page.getByRole("group", { name: "選べる語句" });
  const ordered = page.getByRole("group", { name: "並べた語句" });
  const submit = page.getByRole("button", { name: "回答する" });
  await expect(submit).toBeDisabled();
  await bank.getByRole("button", { name: "people", exact: true }).click();
  await ordered.getByRole("button", { name: "people を戻す" }).click();
  await expect(
    bank.getByRole("button", { name: "people", exact: true }),
  ).toBeEnabled();
  await bank.getByRole("button", { name: "music", exact: true }).press("Enter");
  await navigation.getByRole("button", { name: "4", exact: true }).click();
  await navigation.getByRole("button", { name: "3", exact: true }).click();
  await expect(
    ordered.getByRole("button", { name: "music を戻す" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "やり直す" }).click();
  await expect(ordered.getByRole("button")).toHaveCount(0);
  for (const word of ["music", "people", "brings", "together"])
    await bank.getByRole("button", { name: word, exact: true }).click();
  await submit.click();
  await expect(page.locator(".practice-verdict h2")).toHaveText(
    "不正解 · 0/1点",
  );
  await page.getByRole("button", { name: "この問題をもう一度" }).click();
  await expect(ordered.getByRole("button")).toHaveCount(0);
  for (const word of ["music", "brings", "people", "together"])
    await bank.getByRole("button", { name: word, exact: true }).click();
  await submit.click();
  await expect(page.locator(".practice-verdict")).toContainText("正解 · 1/1点");
  await page.getByRole("button", { name: "次の問題へ" }).click();
  await expect(navigation.locator('[aria-current="step"]')).toHaveText("4");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});

test("教材を教科、教材、分野の順で選び、まとめて開閉できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await navigate(page, "教科別の演習");
  const filters = page.getByRole("region", { name: "教材の絞り込み" });
  const results = page
    .locator("section.panel")
    .filter({ has: page.getByRole("heading", { name: "演習問題" }) });
  const groups = filters.getByRole("group", {
    name: /^(教科|教材|分野・単元)$/,
  });
  await expect(groups).toHaveCount(3);
  await expect(groups.nth(0)).toHaveAccessibleName("教科");
  await expect(groups.nth(1)).toHaveAccessibleName("教材");
  await expect(groups.nth(2)).toHaveAccessibleName("分野・単元");
  await filters.locator("summary").click();
  await expect(groups).toHaveCount(0);
  await filters.locator("summary").click();

  await filters.getByRole("checkbox", { name: "数II", exact: true }).check();
  await filters.getByRole("checkbox", { name: "情報", exact: true }).check();
  await expect(results.locator(".section-title .muted")).toHaveText(
    `${information.total + 2}問`,
  );

  const materials = filters.getByRole("group", { name: "教材", exact: true });
  const info = materials.getByRole("checkbox", { name: "情報Ⅰの授業プリント" });
  await materials.getByRole("button", { name: "すべて選択" }).click();
  await expect(materials.getByRole("checkbox", { checked: true })).toHaveCount(
    2,
  );
  await info.uncheck();
  await expect(results.locator(".section-title .muted")).toHaveText("2問");
  await expect(
    filters.getByRole("checkbox", { name: /第1章.*情報社会と問題解決/ }),
  ).toHaveCount(0);
  await info.check();
  await expect(
    filters.getByRole("checkbox", { name: "運動", exact: true }),
  ).toHaveCount(0);
  await filters
    .getByRole("checkbox", { name: "二次関数", exact: true })
    .check();
  await filters
    .getByRole("checkbox", { name: /第1章.*情報社会と問題解決/ })
    .check();
  await expect(results.locator(".section-title .muted")).toHaveText(
    `${information.firstUnit + 1}問`,
  );

  await info.uncheck();
  await expect(results.locator(".section-title .muted")).toHaveText("1問");
  await expect(
    results.getByText("情報Ⅰの授業プリント", { exact: true }),
  ).toHaveCount(0);

  await filters.getByRole("button", { name: "絞り込みを解除" }).click();
  await filters
    .getByRole("checkbox", { name: "論理表現", exact: true })
    .check();
  await materials
    .getByRole("checkbox", {
      name: "Active Writing Complete Course",
      exact: true,
    })
    .check();
  await expect(results.locator(".section-title .muted")).toHaveText(
    `${activeWriting.total}問`,
  );
  await results.getByRole("button", { name: "このセットを解く" }).click();
  await expect(
    page.getByRole("navigation", { name: "問題番号" }).getByRole("button"),
  ).toHaveCount(activeWriting.total);

  await navigate(page, "暗記シート");
  await expect(page.getByLabel("元テストの結果")).toHaveCount(0);
  await filters
    .getByRole("checkbox", { name: "論理表現", exact: true })
    .check();
  const picker = page.getByLabel("暗記ワークシート");
  const activeOptions = picker
    .locator("option")
    .filter({ hasText: /Active Writing/ });
  await expect(activeOptions).toHaveCount(1);
  await picker.selectOption(`catalog:${activeWriting.id}`);
  await expect(picker).toHaveValue(activeWriting.id);
  await expect(activeOptions).toHaveCount(1);
});
