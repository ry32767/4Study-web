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
const layout = read("../src/health-recall-layout.json");
const pack = read(
  `../public/study/worksheets/${id.toLowerCase()}-${catalog.version}.json`,
);

test("health opens from the public list before and after adding it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await page.getByRole("button", { name: "メニュー", exact: true }).click();
  await page.getByRole("link", { name: "教科別の演習", exact: true }).click();
  await page.getByRole("link", { name: "暗記シート", exact: true }).click();
  const picker = page.getByLabel("暗記ワークシート");
  const publicSheets = picker.locator('optgroup[label="公開ワークシート"]');
  const health = publicSheets
    .locator("option")
    .filter({ hasText: catalog.title });
  const filter = page.getByRole("region", { name: "教材の絞り込み" });
  await filter.getByRole("checkbox", { name: "保健", exact: true }).check();
  await expect(health).toHaveAttribute("value", `catalog:${id}`);
  await picker.selectOption(`catalog:${id}`);
  await expect(health).toHaveAttribute("value", id);
  await expect(picker).toHaveValue(id);
  await expect(
    page.getByRole("heading", { name: catalog.title }),
  ).toBeVisible();
  await expect(page.locator("#recall-q-1")).toBeVisible();
  await page.goto("/?view=memory");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await filter.getByRole("checkbox", { name: "保健", exact: true }).check();
  await expect(health).toHaveAttribute("value", id);
  await expect(picker).toHaveValue(id);
});

test("health questions match the recall items and unit drills", () => {
  const questions = validateQuestions(pack.questions);
  const { sheet } = pack;
  const byKey = new Map(questions.map((q) => [`${q.id}@${q.version}`, q]));
  expect(sheet.sections).toHaveLength(8);
  expect(sheet.sections.flatMap((section) => section.items)).toHaveLength(
    catalog.blanks,
  );
  for (const [index, unit] of layout.units.entries()) {
    const { items } = sheet.sections[index];
    expect([
      ...new Set(
        unit.blocks.flatMap(({ parts }) =>
          parts.filter((part) => typeof part === "number"),
        ),
      ),
    ]).toEqual(items.map(({ number }) => number));
    expect(unit.drills).toHaveLength(items.length);
    for (const [position, drillKey] of unit.drills.entries()) {
      const recall = byKey.get(items[position].question);
      const drill = byKey.get(drillKey);
      expect(drill.id).toBe(`${recall.id}-DRILL`);
      expect(drill.answer).toBe(recall.answer);
      expect(practiceChoices(drill).map((choice) => choice.text)).toEqual(
        drill.shared_context.choice_texts,
      );
      expect(drill.source_fidelity).toBe("adapted");
    }
  }
  expect(layout.units[0].blocks[0].parts).toEqual([
    "中高年期になると，",
    1,
    "とともに心身の機能に",
    2,
    "が生じるようになる。",
  ]);
});

for (const width of [390, 1440]) {
  test(`health recall and practice work at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/?worksheet=${id}`);
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    const first = page.locator("#recall-q-1");
    const second = page.locator("#recall-q-2");
    const firstOptions = page.getByRole("group", { name: "1番の選択肢" });
    const secondOptions = page.getByRole("group", { name: "2番の選択肢" });
    await first.click();
    await expect(firstOptions.getByRole("button")).toHaveText([
      "体調",
      "加齢",
      "季節",
    ]);
    await firstOptions
      .getByRole("button", { name: "体調", exact: true })
      .click();
    await expect(page.locator(".recall-choice-feedback")).toContainText(
      "不正解　答え 加齢",
    );
    await expect(first.locator(".memory-count")).toHaveText("1");
    await second.click();
    await expect(secondOptions.getByRole("button")).toHaveText([
      "病気",
      "老化",
      "好循環",
    ]);
    await secondOptions
      .getByRole("button", { name: "老化", exact: true })
      .click();
    await expect(page.locator(".recall-choice-feedback")).toContainText(
      "正解　答え 老化",
    );
    await first.click();
    await first.click();
    await expect(firstOptions.getByRole("button").first()).toBeFocused();
    await firstOptions
      .getByRole("button", { name: "加齢", exact: true })
      .click();
    await expect(first.locator(".memory-count")).toHaveText("1");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.reload();
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await page.getByRole("button", { name: "間違えた箇所のある範囲" }).click();
    await expect(first.locator(".memory-count")).toHaveText("1");
    await expect(second).toHaveCount(1);
    await expect(page.locator("#recall-q-3")).toHaveCount(0);
    await page.getByRole("button", { name: "シート全体" }).click();
    await page.getByRole("button", { name: /この単元の演習を解く/ }).click();
    await page.getByRole("radio", { name: /加齢$/ }).check();
    await page.getByRole("button", { name: "回答する" }).click();
    await expect(page.locator(".practice-verdict")).toContainText("正解");
  });
}

test("health recall keeps a full word bank and standalone question wording", async ({
  page,
}) => {
  const drill = pack.questions.find((q) => q.id.endsWith("-403-10-01-DRILL"));
  const item = pack.sheet.sections
    .flatMap(({ items }) => items)
    .find(({ question }) => question === drill.id.replace("-DRILL", "@3"));
  await page.goto(`/?worksheet=${id}`);
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await page.getByRole("button", { name: /環境と健康にかかわる対策/ }).click();
  await page.locator(`#recall-q-${item.number}`).click();
  const options = page.getByRole("group", { name: `${item.number}番の選択肢` });
  await expect(options.getByRole("button")).toHaveText(
    drill.shared_context.choice_texts,
  );
  await options.getByRole("button", { name: "環境汚染", exact: true }).click();
  await expect(page.locator(".recall-choice-feedback")).toContainText(
    "正解　答え 環境汚染",
  );

  await page.getByRole("button", { name: /健康的な職業生活/ }).click();
  const standalone = page.locator(".recall-block").filter({
    hasText: "働く人の安全や健康の確保は，企業の社会的な責任ではない。",
  });
  await expect(standalone.getByRole("button")).toHaveText([
    "正しい",
    "間違っている",
  ]);
  await standalone
    .getByRole("button", { name: "間違っている", exact: true })
    .click();
  await expect(standalone.getByRole("status")).toContainText("正解");
});
