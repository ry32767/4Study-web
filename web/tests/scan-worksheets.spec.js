import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { validateQuestions } from "../src/core.js";
import { objectiveAnswer } from "../src/practice.js";

const read = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const catalog = read("../src/worksheet-catalog.json");
const layouts = read("../src/worksheet-layouts.json");
const scramble = "LE2-SCRAMBLE-MEMORY-20261206";
const koumon = "KOBUN-KOUMON-MEMORY-20261206";

for (const { id, blanks, drills, units } of [
  { id: scramble, blanks: 140, drills: 140, units: 7 },
  { id: koumon, blanks: 72, drills: 0, units: 3 },
]) {
  test(`${id} connects every scanned item to the published sheet`, () => {
    const entry = catalog.find((row) => row.id === id);
    const pack = read(
      `../public/study/worksheets/${id.toLowerCase()}-${entry.version}.json`,
    );
    const questions = validateQuestions(pack.questions);
    const { sheet } = pack;
    const layout = layouts[id];
    expect(sheet.title).toBe(entry.title);
    expect(entry.blanks).toBe(blanks);
    expect(layout.version).toBe(1);
    expect(layout.units).toHaveLength(units);
    const keys = new Map(questions.map((q) => [`${q.id}@${q.version}`, q]));
    const publishedBlanks = [];
    const publishedDrills = [];
    for (const unit of layout.units) {
      const numbers = unit.sections.flatMap((index) =>
        sheet.sections[index].items.map((item) => item.number),
      );
      const rendered = unit.lines
        .flatMap((line) => line.parts)
        .filter((part) => typeof part === "number");
      expect(rendered).toEqual(numbers);
      publishedBlanks.push(...numbers);
      for (const oldKey of unit.drills ?? []) {
        const key = oldKey.replace(/@1$/, `@${entry.version}`);
        const question = keys.get(key);
        expect(question).toMatchObject({
          status: "verified",
          source_fidelity: "adapted",
          answer_format: "short",
          source_question: expect.any(String),
          explanation: expect.any(String),
        });
        expect(question.version).toBe(2);
        expect(question.choices).toHaveLength(4);
        expect(
          question.choices.filter(objectiveAnswer(question).matches),
        ).toEqual([question.answer]);
        publishedDrills.push(key);
      }
    }
    expect(publishedBlanks).toEqual(
      Array.from({ length: blanks }, (_, index) => index + 1),
    );
    expect(new Set(publishedDrills).size).toBe(drills);
    expect(publishedDrills).toHaveLength(drills);
  });
}

test("Scramble keeps the original recall sheet and stable question IDs", () => {
  const packageAt = (version) =>
    read(
      `../public/study/worksheets/${scramble.toLowerCase()}-${version}.json`,
    );
  const original = packageAt(1);
  const current = packageAt(2);
  expect(current.sheet).toEqual(original.sheet);
  expect(current.questions.map((q) => q.id)).toEqual(
    original.questions.map((q) => q.id),
  );
  const memory = (pack) =>
    pack.questions.filter((question) => question.answer_format === "memory");
  expect(memory(current)).toEqual(memory(original));
});

for (const width of [390, 1440]) {
  test(`new scan worksheets support recall and Scramble practice at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/?worksheet=${scramble}`);
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    const pin = page.locator(".memory-card .sticky-answer").first();
    await expect(pin).toHaveAttribute("aria-expanded", "false");
    await pin.click();
    await expect(pin).toHaveAttribute("aria-expanded", "true");
    await expect(pin.locator(".recall-slot")).toHaveText("to");
    await page.getByRole("button", { name: "間違えた ＋1" }).click();
    await expect(pin.locator(".memory-count")).toHaveText("1");
    await page.reload();
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await expect(pin.locator(".memory-count")).toHaveText("1");

    await page.getByRole("button", { name: /この単元の演習を解く/ }).click();
    await expect(
      page.getByRole("navigation", { name: "問題番号" }).getByRole("button"),
    ).toHaveCount(20);
    await expect(page.getByRole("radio")).toHaveCount(4);
    await expect(
      page.getByText("for 人 to do で不定詞の意味上の主語を表す。"),
    ).toHaveCount(0);
    await page
      .locator('input[type="radio"][name="response"][value="to"]')
      .check();
    await page.getByRole("button", { name: "回答する" }).click();
    await expect(page.locator(".practice-verdict")).toContainText("正解");
    await expect(
      page.getByText("for 人 to do で不定詞の意味上の主語を表す。"),
    ).toBeVisible();

    await page.goto(`/?worksheet=${koumon}`);
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await expect(page.getByLabel("暗記ワークシート")).toHaveValue(koumon);
    const next = page.getByRole("button", { name: "次の範囲" });
    await next.click();
    await next.click();
    await expect(
      page.getByRole("button", { name: /この単元の演習を解く/ }),
    ).toHaveCount(0);
    await page.getByText("解答一覧", { exact: true }).click();
    await expect(page.locator(".recall-answer-key")).toContainText(
      "小人の言有りて",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  });
}
