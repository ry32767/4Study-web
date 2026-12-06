import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { validateQuestions } from "../src/core.js";
import { objectiveAnswer, practiceChoices } from "../src/practice.js";
import { navigate } from "./navigation.js";

const id = "GEO-WINNING-COMPASS-MEMORY-20261206";
const pack = JSON.parse(
  readFileSync(
    new URL(
      `../public/study/worksheets/${id.toLowerCase()}-5.json`,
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

test("Winning version 6 keeps questions and connects each blank to its original unit", () => {
  const nextPack = JSON.parse(
    readFileSync(
      new URL(
        `../public/study/worksheets/${id.toLowerCase()}-6.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const layout = JSON.parse(
    readFileSync(
      new URL("../src/winning-recall-layout.json", import.meta.url),
      "utf8",
    ),
  );
  expect(nextPack.questions).toEqual(pack.questions);
  expect(layout.version).toBe(6);
  expect(layout.units.map((unit) => unit.drills)).toEqual(
    layouts[id].units.map((unit) => unit.drills),
  );
  for (const unit of layout.units) {
    const expected = unit.sections.flatMap((index) =>
      nextPack.sheet.sections[index].items.map((item) => item.number),
    );
    const references = unit.blocks
      .flatMap((block) =>
        block.rows
          ? block.rows.flatMap((row) => row.flatMap((cell) => cell.parts))
          : (block.parts ?? []),
      )
      .filter((part) => typeof part === "number");
    expect(new Set(references)).toEqual(new Set(expected));
  }
});

test("Winning worksheet contains every verified blank and readable exercise", () => {
  const items = pack.sheet.sections.flatMap((section) => section.items);
  expect(items.map((item) => item.number).sort((a, b) => a - b)).toEqual(
    Array.from({ length: 60 }, (_, i) => i + 1),
  );
  expect(layouts[id].version).toBe(5);
  expect(layouts[id].units).toHaveLength(8);
  expect(layouts[id].units.flatMap((unit) => unit.lines)).not.toHaveLength(0);
  expect(
    layouts[id].units
      .flatMap((unit) => unit.lines)
      .some((line) => line.figures.length),
  ).toBe(true);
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
    expect(q.version).toBe(5);
    expect(q.explanation).toContain("解説の出典");
    expect(q.explanation.split("\n")[0]).toContain("。");
    expect(q.choices).toHaveLength(0);
    expect(practiceChoices(q)).toHaveLength(q.shared_context.option_count);
    expect(objectiveAnswer(q).matches(q.answer)).toBe(true);
    expect(objectiveAnswer(q).matches(q.answer === "①" ? "②" : "①")).toBe(
      false,
    );
  }
  expect(exercises[4].prompt).toContain(
    "これらを見て話し合った二人の生徒の会話文中",
  );
  expect(exercises[4].shared_context.text).toContain(
    "マリナ「バナナの生産量上位5か国には",
  );
  expect(exercises[4].shared_context.text).toContain(
    "トオル「生産量と輸出量が両方とも多い国は",
  );
  expect(exercises[20].shared_context.text).toContain(
    "多国籍アグリビジネスの存在がある。",
  );
  expect(exercises[9].shared_context.figure).toBeUndefined();
  expect(exercises[9].shared_context.text).toContain("①");
  expect(exercises[2].shared_context.crops).toHaveLength(2);
  expect(() =>
    validateQuestions([
      {
        ...exercises[0],
        shared_context: {
          ...exercises[0].shared_context,
          crops: [{ x: 90, y: 0, width: 20, height: 20, aspect: 1 }],
        },
      },
    ]),
  ).toThrow();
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
          `${q.id}@${q.version}` === key &&
          q.prompt &&
          q.answer &&
          (q.shared_context.figure || q.shared_context.text),
      ),
    ).toBe(true);
});

for (const width of [390, 1440]) {
  test(`Winning worksheet shows the reason and source figures at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/?worksheet=${id}`);
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await expect(
      page.getByRole("heading", { name: "Winning COM.-PASS 農林水産業" }),
    ).toBeVisible();
    await expect(
      page
        .locator("#memory-sheet option")
        .filter({ hasText: /Winning COM\.-PASS/ }),
    ).toHaveCount(1);
    const ranges = page.getByRole("navigation", { name: "前後の範囲" });
    const previous = ranges.getByRole("button", { name: "前の範囲" });
    const next = ranges.getByRole("button", { name: "次の範囲" });
    await expect(previous).toHaveCount(0);
    await next.click();
    await expect(page.locator(".recall-unit-head h3")).toHaveText(
      "主要な穀物と家畜",
    );
    await expect(page.locator(".recall-unit-head h3")).toBeFocused();
    await previous.click();
    await expect(page.locator(".recall-unit-head h3")).toHaveText(
      "立地条件と生産性",
    );
    await expect(previous).toHaveCount(0);
    await expect(page.getByText("追加の暗記項目", { exact: true })).toHaveCount(
      0,
    );
    const first = page.locator('[data-action="flip-blank"][data-number="1"]');
    await expect(first).toHaveCount(1);
    await first.click();
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("cell", { name: /農耕不適/ })).toBeVisible();
    await page.getByRole("button", { name: "間違えた ＋1" }).click();
    await page.getByRole("button", { name: "間違えた箇所のある範囲" }).click();
    const climate = page
      .locator(".recall-block")
      .filter({ has: page.getByRole("columnheader", { name: "条件" }) });
    await expect(climate).toContainText("耕地の限界はほぼ");
    await expect(climate.locator(".sticky-answer")).toHaveCount(7);
    await expect(climate.locator(".memory-count")).toHaveText("1");
    await page.getByRole("button", { name: "付箋をすべてはがす" }).click();
    await expect(
      climate.locator('.sticky-answer[aria-expanded="true"]'),
    ).toHaveCount(7);
    await page.getByRole("button", { name: "付箋をすべて戻す" }).click();
    await expect(
      climate.locator('.sticky-answer[aria-expanded="false"]'),
    ).toHaveCount(7);
    await climate.locator('[data-number="2"]').click();
    await page.getByRole("button", { name: "間違えた ＋1" }).click();
    await expect(climate.locator(".memory-count")).toHaveCount(2);
    await page
      .getByRole("button", { name: "紙の結果を記録", exact: true })
      .click();
    await page.getByLabel(/シート番号/).fill("06");
    await page.getByRole("button", { name: "まとめて記録" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "閉じる" })
      .click();
    await expect(climate.locator(".memory-count")).toHaveCount(3);
    const productivity = page.getByRole("img", {
      name: "各国の労働生産性と土地生産性",
    });
    await expect(productivity).toBeVisible();
    const zoom = page.getByRole("link", { name: "図を拡大", exact: true });
    await expect(productivity).toHaveAttribute(
      "src",
      await zoom.getAttribute("href"),
    );
    await page.getByRole("button", { name: "復習を終える" }).click();
    await page.getByRole("button", { name: "新しい復習を始める" }).click();
    await climate.locator('[data-number="1"]').click();
    await page.getByRole("button", { name: "間違えた ＋1" }).click();
    await expect(climate.locator('[data-number="1"] .memory-count')).toHaveText(
      "2",
    );
    const minimum = page.getByRole("spinbutton", { name: "間違い回数" });
    await minimum.fill("2");
    await page.getByRole("button", { name: "絞り込む" }).click();
    await expect(climate.locator(".sticky-answer")).toHaveCount(7);
    await expect(productivity).toHaveCount(0);
    await minimum.fill("3");
    await minimum.press("Enter");
    await expect(
      page.getByText("3回以上間違えた箇所はありません。"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "付箋をすべてはがす" }),
    ).toBeDisabled();
    await minimum.fill("1");
    await minimum.press("Enter");
    await expect(productivity).toBeVisible();
    await page.getByRole("button", { name: "シート全体" }).click();
    await page.getByRole("button", { name: /この単元の演習を解く/ }).click();
    await expect(
      page.getByRole("navigation", { name: "問題番号" }).getByRole("button"),
    ).toHaveCount(3);
    await expect(page.getByText(/作物の起源地と伝播/)).toBeVisible();
    await expect(page.getByText(/地図の凡例を見ると/)).toHaveCount(0);
    await expect(page.locator(".shared-context .study-crop")).toHaveCount(2);
    const image = page.locator(".shared-context .study-crop img").first();
    await expect(image).toBeVisible();
    await expect(
      page.getByRole("link", { name: "図を拡大", exact: true }),
    ).toHaveCount(2);
    expect(
      await image.evaluate((img) => img.getBoundingClientRect().width),
    ).toBeLessThan(width);
    const cropSrc = await image.getAttribute("src");
    const original = await page
      .getByRole("link", { name: "原本画像を拡大して開く" })
      .getAttribute("href");
    expect(cropSrc).not.toBe(`/${original}`);
    await expect
      .poll(() => image.evaluate((el) => el.naturalWidth))
      .toBeGreaterThan(0);
    await expect(
      page.getByRole("link", { name: "原本画像を拡大して開く" }),
    ).toHaveAttribute("href", /study\/worksheets\//);
    await expect(page.getByRole("radio")).toHaveCount(6);
    await page.getByRole("radio").nth(5).check();
    await page.getByRole("button", { name: "回答する" }).click();
    await expect(page.locator(".practice-verdict")).toContainText("正解");
    await expect(page.getByText(/地図の凡例を見ると/)).toBeVisible();
    const context = page.locator(".practice-feedback");
    await context.locator(":scope > summary").click();
    await expect(context.locator(".study-crop img")).toHaveCount(2);
    await expect(context.locator(".study-crop img").first()).toBeVisible();
    await expect(
      page.locator(".answer-pair").getByText("⑥", { exact: true }).last(),
    ).toBeVisible();
    await page.getByRole("button", { name: "次の問題へ" }).click();
    await expect(page.getByRole("radio")).toHaveCount(4);
    const missedPrompt = await page
      .locator(".practice-sheet .problem")
      .last()
      .innerText();
    await page.getByRole("radio").first().check();
    await page.getByRole("button", { name: "回答する" }).click();
    await expect(page.locator(".practice-verdict")).toContainText("不正解");
    await expect(page.getByText(/雨季に入る前に収穫する/)).toBeVisible();
    await page.getByRole("button", { name: "次の問題へ" }).click();
    await expect(page.getByRole("radio")).toHaveCount(9);
    await page.getByRole("radio").nth(5).check();
    await page.getByRole("button", { name: "回答する" }).click();
    await expect(
      page.getByText(/青森のリンゴや山形のサクランボ/),
    ).toBeVisible();
    await page.getByRole("button", { name: "演習結果へ" }).click();
    await expect(
      page.getByRole("heading", { name: "今回の結果" }),
    ).toBeVisible();
    const third = page.locator(".practice-feedback").nth(2);
    await third.locator(":scope > summary").click();
    await expect(
      third.getByText(/青森のリンゴや山形のサクランボ/),
    ).toBeVisible();
    await expect(third.locator(".study-crop img")).toHaveCount(2);
    await page.getByRole("button", { name: "1 記録済み", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "この問題を覚える" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "演習結果へ" }).click();
    await page
      .getByRole("button", { name: "間違えた問題を解き直す（1問）" })
      .click();
    await expect(
      page.getByRole("navigation", { name: "問題番号" }).getByRole("button"),
    ).toHaveCount(1);
    await expect(page.locator(".practice-sheet .problem").last()).toHaveText(
      missedPrompt,
    );
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
    await page.getByRole("radio").first().check();
    await page.getByRole("button", { name: "回答する" }).click();
    await expect(page.locator(".practice-verdict")).toContainText("不正解");
    await page.getByRole("button", { name: "一覧に戻る" }).click();
    await expect(page.locator("#memory-sheet")).toHaveValue(id);
    await expect(page.locator(".recall-unit-head h3")).toHaveText(
      "立地条件と生産性",
    );
    await expect(
      page.locator('.memory-card [data-memory-key*="-E"]'),
    ).toHaveCount(0);
    await navigate(page, "教科別の演習");
    await page
      .getByRole("button", { name: "間違えた問題", exact: true })
      .click();
    await expect(page.locator(".question-row")).toHaveCount(1);
    await expect(page.locator(".question-row")).toContainText(
      "誤答・部分点 2回",
    );
    const practiceMinimum = page.getByRole("spinbutton", {
      name: "間違い回数",
    });
    await practiceMinimum.fill("3");
    await practiceMinimum.press("Enter");
    await expect(page.locator(".question-row")).toHaveCount(0);
    await practiceMinimum.fill("2");
    await practiceMinimum.press("Enter");
    await expect(page.locator(".question-row")).toHaveCount(1);
    await page.getByRole("button", { name: "このセットを解き直す" }).click();
    await expect(page.locator(".practice-sheet .problem").last()).toHaveText(
      missedPrompt,
    );
  });
}

test("a resumed version 3 exercise keeps its answer and displays the original problem and explanation", async ({
  page,
}) => {
  const previousPack = JSON.parse(
    readFileSync(
      new URL(
        `../public/study/worksheets/${id.toLowerCase()}-3.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const questions = previousPack.questions.filter(
    (q) => q.answer_format === "short",
  );
  await page.addInitScript(
    ({ questions }) => {
      const prefix = "four-study:v1:local:00000000-0000-4000-8000-000000000000";
      const [first] = questions;
      const attempt = {
        id: "winning-v3-attempt",
        question_id: first.id,
        question_version: first.version,
        response: first.answer,
        score: 1,
        max_points: 1,
        attempted_at: "2026-12-06T02:00:00.000Z",
      };
      const queue = questions.map((q) => `${q.id}@${q.version}`);
      localStorage.setItem(
        `${prefix}:demo`,
        JSON.stringify({ questions, attempts: [attempt] }),
      );
      localStorage.setItem(
        `${prefix}:practice`,
        JSON.stringify({
          key: queue[1],
          from: "subjects",
          queue,
          drafts: [],
          results: [[queue[0], attempt.id]],
          last: queue[0],
        }),
      );
    },
    { questions },
  );

  await page.goto("/?view=practice");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await expect(page.getByText(/2 \/ 29問/)).toBeVisible();
  await expect(page.getByRole("button", { name: "1 記録済み" })).toBeVisible();
  await page.getByRole("button", { name: "1 記録済み" }).click();
  await expect(page.getByText(/地図の凡例を見ると/)).toBeVisible();
  await expect(page.getByText(/チャパティ/)).toBeVisible();
});

test("Winning exercises show complete original dialogue and underlined text at phone width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/?worksheet=${id}`);
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await page.getByRole("button", { name: "次の範囲" }).click();
  await page.getByRole("button", { name: /この単元の演習を解く/ }).click();
  const prompt = page.locator(".practice-sheet .problem");
  await expect(prompt).toContainText("下線部が最も適当なものを");
  await expect(prompt).toHaveCSS("font-size", "16px");
  await expect(page.locator(".shared-context u")).toContainText([
    "気候変動によって栽培適地が拡大したことが主な要因",
    "他の作物と比べて",
    "3倍以上となった",
    "十分な小麦の供給が行われたことが主な要因",
  ]);
  await page
    .getByRole("navigation", { name: "問題番号" })
    .getByRole("button", { name: "2", exact: true })
    .click();
  await expect(prompt).toContainText("＊調理用のバナナを含む。");
  const context = page.locator(".shared-context");
  await expect(context).toContainText("マリナ「バナナの生産量上位5か国には");
  await expect(context).toContainText(
    "トオル「生産量と輸出量が両方とも多い国は",
  );
  await expect(context).toContainText("商品作物");
  await expect(context.locator(".study-crop-file img")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(4);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
});

test("underlines survive a newer question version in answers and results", async ({
  page,
}) => {
  const original = pack.questions.find((q) => q.id.endsWith("-E04"));
  const question = { ...original, version: 6 };
  await page.addInitScript(
    ({ question }) => {
      const prefix = "four-study:v1:local:00000000-0000-4000-8000-000000000000";
      const key = `${question.id}@${question.version}`;
      localStorage.setItem(
        `${prefix}:demo`,
        JSON.stringify({ questions: [question], attempts: [] }),
      );
      localStorage.setItem(
        `${prefix}:practice`,
        JSON.stringify({
          key,
          from: "subjects",
          queue: [key],
          drafts: [],
          results: [],
          last: null,
        }),
      );
    },
    { question },
  );
  await page.goto("/?view=practice");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await expect(page.locator(".shared-context u")).toHaveCount(4);
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "回答する" }).click();
  await expect(page.locator(".shared-context u")).toHaveCount(4);
  await page.getByRole("button", { name: "演習結果へ" }).click();
  await page.locator(".practice-feedback > summary").first().click();
  await expect(
    page.locator(".practice-feedback .shared-context u"),
  ).toHaveCount(4);
});
