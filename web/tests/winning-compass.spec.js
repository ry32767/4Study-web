import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { validateQuestions } from "../src/core.js";
import { objectiveAnswer, practiceChoices } from "../src/practice.js";

const id = "GEO-WINNING-COMPASS-MEMORY-20261206";
const pack = JSON.parse(
  readFileSync(
    new URL(
      `../public/study/worksheets/${id.toLowerCase()}-1.json`,
      import.meta.url,
    ),
    "utf8",
  ),
);
const layouts = JSON.parse(
  readFileSync(
    new URL("../src/worksheet-layouts.json", import.meta.url),
    "utf8",
  ),
);

test("Winning worksheet contains every verified blank, image location and exercise", () => {
  const items = pack.sheet.sections.flatMap((section) => section.items);
  expect(items.map((item) => item.number).sort((a, b) => a - b)).toEqual(
    Array.from({ length: 60 }, (_, i) => i + 1),
  );
  expect(layouts[id].units.flatMap((unit) => unit.extraPins)).toHaveLength(7);
  const drills = layouts[id].units.flatMap((unit) => unit.drills);
  expect(new Set(drills).size).toBe(29);
  const exercises = validateQuestions(pack.questions).filter(
    (q) => q.answer_format === "short",
  );
  expect(exercises.map((q) => q.shared_context.option_count)).toEqual([
    6, 4, 9, 4, 4, 4, 4, 6, 4, 4, 4, 6, 6, 6, 4, 6, 6, 4, 4, 4, 4, 6, 4, 4, 6,
    6, 6, 6, 4,
  ]);
  for (const q of exercises) {
    expect(q.choices).toHaveLength(0);
    expect(practiceChoices(q)).toHaveLength(q.shared_context.option_count);
    expect(objectiveAnswer(q).matches(q.answer)).toBe(true);
    expect(objectiveAnswer(q).matches(q.answer === "①" ? "②" : "①")).toBe(
      false,
    );
  }
  expect(() =>
    validateQuestions([
      {
        ...exercises[0],
        shared_context: { ...exercises[0].shared_context, option_count: 99 },
      },
    ]),
  ).toThrow();
  for (const key of drills)
    expect(
      pack.questions.some(
        (q) =>
          `${q.id}@${q.version}` === key && q.shared_context.figure && q.answer,
      ),
    ).toBe(true);
});

test("Winning worksheet recalls blanks and opens original-image exercises", async ({
  page,
}) => {
  await page.goto(`/?worksheet=${id}`);
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await expect(
    page.getByRole("heading", { name: "Winning COM.-PASS 農林水産業" }),
  ).toBeVisible();
  const first = page.locator('[data-action="flip-blank"][data-number="1"]');
  await expect(first).toHaveCount(1);
  await first.click();
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect
    .poll(() =>
      page
        .locator(".memory-figure img")
        .first()
        .evaluate((el) => el.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: /この単元の演習を解く/ }).click();
  await expect(
    page.getByRole("navigation", { name: "問題番号" }).getByRole("button"),
  ).toHaveCount(21);
  const image = page.locator(".shared-context img");
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((el) => el.naturalWidth))
    .toBeGreaterThan(0);
  await expect(
    page.getByRole("link", { name: "原本画像を拡大して開く" }),
  ).toHaveAttribute("href", /study\/worksheets\//);
  await expect(page.getByRole("radio")).toHaveCount(6);
  await page.getByRole("radio").nth(5).check();
  await page.getByRole("button", { name: "回答する" }).click();
  await expect(page.locator(".practice-feedback summary")).toContainText(
    "正解",
  );
  await expect(page.getByRole("radio")).toHaveCount(4);
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "回答する" }).click();
  await expect(page.locator(".practice-feedback summary")).toContainText(
    "不正解",
  );
  await expect(page.getByRole("radio")).toHaveCount(9);
});
