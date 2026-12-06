import { test, expect } from "@playwright/test";
import { samples } from "../src/sample.js";
import { navigate } from "./navigation.js";

for (const width of [1440, 390]) {
  test(`Winning COM.-PASS renders selectable text and table blanks at ${width}px`, async ({
    page,
  }, testInfo) => {
    const id = "GEO-WINNING-COMPASS-MEMORY-20261206";
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/?worksheet=${id}`);
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await expect(page.getByLabel("暗記ワークシート")).toHaveValue(id);
    const table = page.locator(".recall-table").first();
    await expect(table.getByRole("columnheader").first()).toBeVisible();
    await expect(table.locator("strong").first()).toBeVisible();
    const blank = table.locator('[data-number="1"]');
    await expect(blank).toHaveAttribute("aria-expanded", "false");
    await blank.click();
    await expect(blank).toHaveAttribute("aria-expanded", "true");
    await expect(blank.locator(".recall-slot")).toContainText("250");
    await page.getByRole("button", { name: "間違えた ＋1" }).click();
    await expect(blank.locator(".memory-count")).toHaveText("1");
    await page.evaluate((sheetId) => {
      const key = Object.keys(localStorage).find((k) => k.endsWith(":demo"));
      const data = JSON.parse(localStorage.getItem(key));
      const record = data.study_records.find(
        (row) => row.record_key === sheetId,
      );
      record.payload.catalogVersion = 5;
      localStorage.setItem(key, JSON.stringify(data));
    }, id);
    await page.reload();
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await page.getByRole("button", { name: "間違えた箇所のある範囲" }).click();
    await expect(blank.locator(".memory-count")).toHaveText("1");
    await expect(table.getByRole("columnheader").first()).toBeVisible();
    await page.getByRole("button", { name: "シート全体" }).click();
    await page.getByText("解答一覧", { exact: true }).click();
    await expect(page.locator(".recall-answer-key li").first()).toContainText(
      "250",
    );
    await page.screenshot({
      path: testInfo.outputPath(`winning-recall-${width}.png`),
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    expect(
      await table.evaluate(
        (el) => el.offsetWidth > el.parentElement.clientWidth + 1,
      ),
    ).toBe(false);
    await page.getByRole("button", { name: /この単元の演習を解く/ }).click();
    await expect(
      page.getByRole("heading", { name: "問題を解く" }),
    ).toBeVisible();
  });
}

test("a wide recall table keeps its scroll position when a blank is opened", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/?worksheet=GEO-WINNING-COMPASS-MEMORY-20261206");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await page.locator("#memory-jump").selectOption({ label: "水産業" });
  const scroller = page.locator(".recall-table-scroll").first();
  const blank = scroller.locator('[data-number="55"]');
  await blank.scrollIntoViewIfNeeded();
  const position = await scroller.evaluate((el) => el.scrollLeft);
  expect(position).toBeGreaterThan(0);
  await blank.click();
  await expect(blank).toHaveAttribute("aria-expanded", "true");
  expect(await scroller.evaluate((el) => el.scrollLeft)).toBeCloseTo(
    position,
    0,
  );
});

for (const width of [1440, 390]) {
  test(`dedicated practice, four choices and repeatable per-blank recall at ${width}px`, async ({
    page,
  }, testInfo) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/");
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await navigate(page, "教科別の演習");
    await page.getByRole("checkbox", { name: "数II", exact: true }).check();
    await page
      .getByRole("button", { name: "解く", exact: true })
      .first()
      .click();
    await expect(
      page.getByRole("heading", { name: "問題を解く", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByLabel("自分の回答・途中式").fill("平方完成して求める");
    await expect(page.locator("#grading")).toBeHidden();
    await page.getByRole("button", { name: "解答・解説を確認する" }).click();
    await expect(
      page.getByText(samples[0].explanation, { exact: true }),
    ).toBeVisible();
    await page.getByLabel("獲得点").fill("10");
    await page.screenshot({
      path: testInfo.outputPath(`practice-${width}.png`),
      fullPage: true,
    });
    await page.getByRole("button", { name: "結果を記録する" }).click();
    await expect(page.locator(".practice-verdict")).toContainText(
      "正解 · 10/10点",
    );
    await expect(
      page.getByText(samples[0].explanation, { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "次の問題へ" }).click();
    await expect(page.locator(".practice-sheet .problem").last()).toHaveText(
      samples[1].prompt,
    );
    await navigate(page, "教科別の演習");
    await page.getByRole("checkbox", { name: "数II", exact: true }).uncheck();
    await page.getByRole("checkbox", { name: "論理表現", exact: true }).check();
    await page.getByRole("checkbox", { name: samples[4].source_label }).check();
    await page.getByRole("button", { name: "解く", exact: true }).click();
    await expect(page.getByRole("radio")).toHaveCount(4);
    await page.getByRole("button", { name: "回答する" }).click();
    await expect(page.getByRole("radio")).toHaveCount(4);
    await page.getByRole("radio").nth(1).check();
    await page.getByRole("button", { name: "回答する" }).click();
    await expect(page.locator(".practice-verdict")).toContainText(
      "不正解 · 0/10点",
    );
    await expect(
      page.getByText(samples[4].explanation, { exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`feedback-${width}.png`),
      fullPage: true,
    });
    await page.getByRole("button", { name: "演習結果へ" }).click();
    await expect(page.getByRole("heading", { name: "演習結果" })).toBeVisible();
    await page.getByRole("button", { name: "1 記録済み", exact: true }).click();
    await page.getByRole("button", { name: "この問題を覚える" }).click();
    const card = page.locator(".memory-card").first();
    const flip = card.locator(".sticky-answer").first();
    const record = page.locator(".memory-record");
    const plus = record.getByRole("button", { name: "間違えた ＋1" });
    await expect(record).toHaveCount(0);
    const original = await flip.boundingBox();
    await flip.focus();
    await page.keyboard.press("Enter");
    await expect(flip).toHaveAttribute("aria-expanded", "true");
    await expect(record).toHaveCount(1);
    await plus.click();
    await expect(flip.locator(".memory-count")).toHaveText("1");
    await expect(plus).toBeDisabled();
    await flip.click();
    await flip.click();
    await expect(plus).toBeDisabled();
    await record.getByRole("button", { name: "−1" }).click();
    await expect(flip.locator(".memory-count")).toHaveCount(0);
    await plus.click();
    await page.getByRole("button", { name: "復習を終える" }).click();
    await page.getByRole("button", { name: "新しい復習を始める" }).click();
    await flip.click();
    await plus.click();
    await expect(flip.locator(".memory-count")).toHaveText("2");
    expect((await flip.boundingBox()).width).toBeGreaterThanOrEqual(
      original.width,
    );
    await expect(record).toHaveCount(1);
    await page.screenshot({
      path: testInfo.outputPath("memory-" + width + ".png"),
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    await page.reload();
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await navigate(page, "暗記シート");
    await page
      .getByLabel("暗記ワークシート")
      .selectOption("source:" + samples[4].source_id);
    await page.getByRole("button", { name: "間違えた箇所のある範囲" }).click();
    await expect(page.locator(".memory-count")).toHaveText("2");
    const data = await page.evaluate(() =>
      JSON.parse(
        localStorage.getItem(
          Object.keys(localStorage).find((k) => k.endsWith(":demo")),
        ),
      ),
    );
    expect(data.recall_events).toHaveLength(4);
    expect(data.attempts).toHaveLength(2);
    expect(data.attempts[1].response).toBe(samples[4].choices[1]);
    expect(data.attempts[1].grading).toBe("auto");
    expect(errors).toEqual([]);
  });
}

for (const width of [1440, 390]) {
  test(`question navigation retains drafts and worksheet switches at ${width}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await navigate(page, "教科別の演習");
    await page.getByRole("checkbox", { name: "数II", exact: true }).check();
    await page
      .getByRole("button", { name: "このセットを解く", exact: true })
      .click();
    const nav = page.getByRole("navigation", { name: "問題番号" });
    await page.getByLabel("自分の回答・途中式").fill("途中式を保持");
    await nav.getByRole("button").nth(1).click();
    await nav.getByRole("button").nth(0).click();
    await expect(page.getByLabel("自分の回答・途中式")).toHaveValue(
      "途中式を保持",
    );
    await page.getByRole("button", { name: "解答・解説を確認する" }).click();
    await page.getByLabel("獲得点").fill("2");
    await nav.getByRole("button").nth(1).click();
    await nav.getByRole("button").nth(0).click();
    await expect(page.getByLabel("獲得点")).toHaveValue("2");
    await expect(page.locator("#grading")).toBeVisible();
    await page.getByRole("button", { name: "結果を記録する" }).click();
    await expect(nav.locator('[aria-current="step"]')).toHaveText("1 記録済み");
    await expect(page.locator(".practice-verdict")).toContainText(
      "部分点 · 2/10点",
    );
    await page.reload();
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await expect(page.locator(".practice-verdict")).toContainText(
      "部分点 · 2/10点",
    );
    await page.getByRole("button", { name: "一覧に戻る" }).click();
    await page.getByRole("button", { name: "途中の演習を再開" }).click();
    await expect(nav.locator('[aria-current="step"]')).toHaveText("1 記録済み");
    await expect(page.locator(".practice-verdict")).toContainText(
      "部分点 · 2/10点",
    );
    await nav.getByRole("button", { name: "1 記録済み", exact: true }).click();
    await page.getByRole("button", { name: "この問題をもう一度" }).click();
    await expect(page.getByLabel("自分の回答・途中式")).toHaveValue("");
    await navigate(page, "暗記シート");
    await page.getByRole("checkbox", { name: "論理表現", exact: true }).check();
    await expect(page.locator(".recall-line")).toHaveCount(2);
    await page.locator(".sticky-answer").first().click();
    await expect(page.locator(".sticky-answer").first()).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await page.getByRole("button", { name: "付箋をすべてはがす" }).click();
    await page.getByRole("button", { name: "付箋をすべて戻す" }).click();
    await expect(page.locator(".sticky-answer").first()).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(page.locator(".memory-record")).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath(`worksheet-${width}.png`),
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
  });
}
