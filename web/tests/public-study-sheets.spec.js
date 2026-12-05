import { expect, test } from "@playwright/test";

test("public worksheets open their own unit exercises", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto("/?worksheet=INFO1-LESSON-MEMORY-20261205");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await expect(
    page.getByRole("heading", { name: "情報Ⅰの暗記シート" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "この単元の演習を解く（7問）" })
    .click();
  const navigation = page.getByRole("navigation", { name: "問題番号" });
  await expect(navigation.getByRole("button")).toHaveCount(7);
  await expect(page.getByRole("radio")).toHaveCount(4);
  await page.screenshot({ path: testInfo.outputPath("info-desktop.png") });
  await page.getByRole("radio", { name: /残存性/ }).check();
  await page.getByRole("button", { name: "解答・解説を確認する" }).click();
  await expect(page.getByLabel("獲得点")).toHaveValue("1");
  await page.getByRole("button", { name: "結果を記録する" }).click();
  await expect(
    page.getByRole("heading", { name: "結果を記録しました" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "一覧に戻る" }).click();
  await expect(
    page.getByRole("heading", { name: "情報Ⅰの暗記シート" }),
  ).toBeVisible();

  await page.setViewportSize({ width: 390, height: 940 });
  await page
    .locator("#memory-sheet")
    .selectOption("catalog:LE2-ACTIVE-WRITING-MEMORY-20261205");
  await expect(
    page.getByRole("heading", { name: "Active Writingの暗記シート" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "この単元の演習を解く（4問）" })
    .click();
  await expect(navigation.getByRole("button")).toHaveCount(4);
  await expect(page.locator(".problem")).toContainText("【穴埋め】");
  await page.getByLabel("答え", { exact: true }).fill("It");
  await page.getByRole("button", { name: "解答・解説を確認する" }).click();
  await expect(page.getByLabel("獲得点")).toHaveValue("1");
  await navigation.getByRole("button", { name: "3", exact: true }).click();
  await expect(page.locator(".problem")).toContainText("【並べ替え】");
  await expect(page.locator(".problem")).toContainText("語句（すべて使用）");
  await page.screenshot({ path: testInfo.outputPath("active-mobile.png") });
  await page
    .getByLabel("答え", { exact: true })
    .fill("Music brings people together.");
  await page.getByRole("button", { name: "解答・解説を確認する" }).click();
  await expect(page.getByLabel("獲得点")).toHaveValue("1");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});
