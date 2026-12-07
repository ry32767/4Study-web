import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { validateQuestions } from "../src/core.js";
import { practiceChoices } from "../src/practice.js";

const id = "HEALTH-TEST-MEMORY-20261208";
const read = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const catalog = read("../src/worksheet-catalog.json").find(
  (entry) => entry.id === id,
);
const layout = read("../src/worksheet-layouts.json")[id];
const pack = read(
  `../public/study/worksheets/${id.toLowerCase()}-${catalog.version}.json`,
);

test("health questions match the recall items and unit drills", () => {
  const questions = validateQuestions(pack.questions);
  const { sheet } = pack;
  const byKey = new Map(questions.map((q) => [`${q.id}@${q.version}`, q]));
  expect(sheet.sections).toHaveLength(8);
  expect(sheet.sections.flatMap((section) => section.items)).toHaveLength(
    catalog.blanks,
  );
  const correctPositions = new Set();
  for (const [index, unit] of layout.units.entries()) {
    const { items } = sheet.sections[index];
    expect(unit.blocks.map(({ parts }) => parts[0])).toEqual(
      items.map(({ number }) => number),
    );
    expect(unit.drills).toHaveLength(items.length);
    for (const [position, drillKey] of unit.drills.entries()) {
      const recall = byKey.get(items[position].question);
      const drill = byKey.get(drillKey.replace(/@1$/, `@${catalog.version}`));
      expect(drill.id).toBe(`${recall.id}-DRILL`);
      expect(drill.answer).toBe(recall.answer);
      expect(practiceChoices(drill)).toHaveLength(4);
      correctPositions.add(drill.choices.indexOf(drill.answer));
      expect(drill.source_fidelity).toBe("adapted");
    }
  }
  expect(correctPositions.size).toBe(4);
});

for (const width of [390, 1440]) {
  test(`health recall and practice work at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/?worksheet=${id}`);
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    const first = page.locator("#recall-q-1");
    const second = page.locator("#recall-q-2");
    await expect(first.getByRole("group").getByRole("button")).toHaveCount(4);
    await expect(second.getByRole("group").getByRole("button")).toHaveCount(4);
    await first.getByRole("button", { name: "健康診断", exact: true }).click();
    await expect(first.getByRole("status")).toContainText("不正解　答え 加齢");
    await expect(first.getByText("間違い 1回")).toBeVisible();
    await second.getByRole("button", { name: "老化", exact: true }).click();
    await expect(second.getByRole("status")).toContainText("正解　答え 老化");
    await first.getByRole("button", { name: "もう一度解く" }).click();
    await expect(
      first.getByRole("group").getByRole("button").first(),
    ).toBeFocused();
    await first.getByRole("button", { name: "加齢", exact: true }).click();
    await expect(first.getByText("間違い 1回")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.reload();
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await page.getByRole("button", { name: "間違えた箇所のある範囲" }).click();
    await expect(first.getByText("間違い 1回")).toBeVisible();
    await expect(second).toHaveCount(0);
    await page.getByRole("button", { name: "シート全体" }).click();
    await page.getByRole("button", { name: /この単元の演習を解く/ }).click();
    await page.getByRole("radio", { name: /加齢$/ }).check();
    await page.getByRole("button", { name: "回答する" }).click();
    await expect(page.locator(".practice-verdict")).toContainText("正解");
  });
}
