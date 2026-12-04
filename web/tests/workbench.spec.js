import { expect, test } from "@playwright/test";
import { samples } from "../src/sample.js";

for (const width of [320, 390, 1440]) {
  test(`capture, confirm tomorrow, resume after reload and preserve plan at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.clock.install({ time: new Date("2026-12-04T03:00:00Z") });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "端末内で使う" }).click();
    await page.getByRole("button", { name: "受信箱", exact: true }).click();
    const input = page.getByLabel("課題の内容");
    await input.fill("数学 p.42–45、金曜まで");
    await expect(page.locator("#deadline-candidate")).toContainText(
      "2026-12-04",
    );
    await input.fill("数学 p.42–45");
    await page.getByRole("button", { name: "追加", exact: true }).click();
    await page.getByText("詳細を編集", { exact: true }).click();
    await page.getByLabel("所要時間（分）").fill("25");
    await page
      .locator('[data-work="task-edit"]')
      .getByLabel("期限", { exact: true })
      .fill("2026-12-05");
    await page.getByRole("button", { name: "課題の詳細を保存" }).click();
    await expect(
      page
        .locator(".plan-row")
        .filter({ has: page.getByRole("heading", { name: "数学 p.42–45" }) }),
    ).toContainText("25分");
    await input.fill("英語の復習");
    await page.getByRole("button", { name: "追加", exact: true }).click();
    const english = page
      .locator(".plan-row")
      .filter({ has: page.getByRole("heading", { name: "英語の復習" }) });
    await english.getByText("詳細を編集", { exact: true }).click();
    await english.getByLabel("所要時間（分）").fill("15");
    await english.getByRole("button", { name: "課題の詳細を保存" }).click();
    await expect(english).toContainText("15分");
    await page.getByRole("button", { name: "今日の学習", exact: true }).click();
    await page.getByRole("button", { name: "明日", exact: true }).click();
    await page.getByText("予定と学習時間を入力").click();
    await page.getByLabel("上書き（使える分数）").fill("40");
    await page.getByRole("button", { name: "時間を保存して案を更新" }).click();
    await expect(
      page.getByRole("heading", { name: "40 分の学習" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "この計画を確定" }).click();
    await expect(page.locator(".date-chip")).toHaveText("確定 · 第1版");
    await page.clock.setSystemTime(new Date("2026-12-05T03:00:00Z"));
    await page.reload();
    await page.getByRole("button", { name: "端末内で使う" }).click();
    await expect(page.locator(".date-chip")).toHaveText("確定 · 第1版");
    await expect(
      page.getByRole("heading", { name: "数学 p.42–45" }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`plan-${width}.png`),
      fullPage: true,
    });
    const math = page
      .locator(".plan-row")
      .filter({ has: page.getByRole("heading", { name: "数学 p.42–45" }) });
    await math.getByText("進捗を記録").click();
    await math.getByLabel("状態").selectOption("done");
    await math.getByRole("button", { name: "進捗を保存" }).click();
    await expect(math.locator(".badge")).toHaveText("完了");
    await page.getByText("予定と学習時間を入力").click();
    await page.getByLabel("上書き（使える分数）").fill("20");
    await page.getByRole("button", { name: "時間を保存して案を更新" }).click();
    await expect(page.locator(".date-chip")).toHaveText("見直し案");
    await expect(page.locator(".plan-wait")).toContainText("英語の復習");
    await page.getByRole("button", { name: "確定版に戻る" }).click();
    await expect(page.locator(".date-chip")).toHaveText("確定 · 第1版");
    await expect(math.locator(".badge")).toHaveText("完了");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  });
}

test("the paper recall list validates the entire input before saving", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await page
    .getByRole("button", { name: "覚える", exact: true })
    .first()
    .click();
  await page
    .getByLabel("暗記ワークシート")
    .selectOption("source:" + samples[4].source_id);
  await page.getByText("紙の結果を記録", { exact: true }).click();
  const numbers = page.getByLabel(/シート番号/);
  await numbers.fill("１、99");
  await page.getByRole("button", { name: "まとめて記録" }).click();
  await expect(page.locator(".memory-count")).toHaveCount(0);
  await numbers.fill("０１、02〜02、01");
  await page.getByRole("button", { name: "まとめて記録" }).click();
  await expect(page.locator(".memory-count")).toHaveText(["1", "1"]);
});
