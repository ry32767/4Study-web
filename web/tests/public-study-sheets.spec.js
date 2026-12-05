import { expect, test } from "@playwright/test";
import { navigate } from "./navigation.js";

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
    .getByRole("button", { name: "この単元の演習を解く（51問）" })
    .click();
  const navigation = page.getByRole("navigation", { name: "問題番号" });
  await expect(navigation.getByRole("button")).toHaveCount(51);
  await expect(page.getByRole("radio")).toHaveCount(4);
  await page.screenshot({ path: testInfo.outputPath("info-desktop.png") });
  await page.setViewportSize({ width: 390, height: 940 });
  expect(
    await navigation.evaluate((nav) => nav.scrollWidth > nav.clientWidth),
  ).toBe(true);
  await navigation.getByRole("button", { name: "51", exact: true }).click();
  await expect(navigation.locator('[aria-current="step"]')).toHaveText("51");
  await expect(page.locator(".practice-sheet > .problem")).toContainText(
    "【1か所穴埋め】",
  );
  await navigation.getByRole("button", { name: "1", exact: true }).click();
  await page.getByRole("radio", { name: /残存性/ }).check();
  await page.getByRole("button", { name: "回答する" }).click();
  await expect(navigation.locator('[aria-current="step"]')).toHaveText("2");
  await expect(page.locator(".practice-feedback summary")).toContainText(
    "正解 · 1/1点",
  );
  await page.getByRole("button", { name: "一覧に戻る" }).click();
  await expect(
    page.getByRole("heading", { name: "情報Ⅰの暗記シート" }),
  ).toBeVisible();

  await page.setViewportSize({ width: 390, height: 940 });
  await page.locator('[data-library-group="subjects"] summary').click();
  await page.getByRole("checkbox", { name: "論理表現", exact: true }).check();
  await expect(
    page.locator('#memory-sheet option[value="INFO1-LESSON-MEMORY-20261205"]'),
  ).toHaveCount(0);
  await page
    .locator("#memory-sheet")
    .selectOption("catalog:LE2-ACTIVE-WRITING-MEMORY-20261205");
  await expect(
    page.getByRole("heading", { name: "Active Writingの暗記シート" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "この単元の演習を解く（11問）" })
    .click();
  await expect(navigation.getByRole("button")).toHaveCount(11);
  await expect(page.locator(".practice-sheet > .problem")).toContainText(
    "【穴埋め】",
  );
  await page.getByLabel("答え", { exact: true }).fill("It");
  await page.getByLabel("答え", { exact: true }).press("Enter");
  await expect(navigation.locator('[aria-current="step"]')).toHaveText("2");
  await expect(page.locator(".practice-feedback summary")).toContainText(
    "正解 · 1/1点",
  );
  await navigation.getByRole("button", { name: "11", exact: true }).click();
  await expect(page.locator(".practice-sheet > .problem")).toContainText(
    "【1か所穴埋め】",
  );
  await navigation.getByRole("button", { name: "3", exact: true }).click();
  await expect(page.locator(".practice-sheet > .problem")).toContainText(
    "【並べ替え】",
  );
  await expect(page.locator(".practice-sheet > .problem")).toContainText(
    "語句（すべて使用）",
  );
  await page.screenshot({ path: testInfo.outputPath("active-mobile.png") });
  await page
    .getByLabel("答え", { exact: true })
    .fill("Music brings people together.");
  await page.getByRole("button", { name: "回答する" }).click();
  await expect(navigation.locator('[aria-current="step"]')).toHaveText("4");
  await expect(page.locator(".practice-feedback summary")).toContainText(
    "正解 · 1/1点",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});

test("教材を教科、分野、教材の順で複数選択できる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await navigate(page, "教科別の演習");
  const filters = page.getByRole("region", { name: "教材の絞り込み" });
  const results = page
    .locator("section.panel")
    .filter({ has: page.getByRole("heading", { name: "演習問題" }) });

  await filters.getByRole("checkbox", { name: "数II", exact: true }).check();
  await filters.getByRole("checkbox", { name: "情報", exact: true }).check();
  await expect(results.locator(".section-title")).toContainText("184問");

  await filters.getByText("分野・単元", { exact: true }).click();
  await expect(
    filters.getByRole("checkbox", { name: "運動", exact: true }),
  ).toHaveCount(0);
  await filters
    .getByRole("checkbox", { name: "二次関数", exact: true })
    .check();
  await filters
    .getByRole("checkbox", { name: /第1章.*情報社会と問題解決/ })
    .check();
  await expect(results.locator(".section-title")).toContainText("52問");

  await filters.getByText("教材", { exact: true }).click();
  await filters
    .getByRole("checkbox", { name: "4Study 動作確認用の合成教材" })
    .check();
  await expect(results.locator(".section-title .muted")).toHaveText("1問");
  await expect(
    results.getByText("情報Ⅰの授業プリント", { exact: true }),
  ).toHaveCount(0);

  await filters.getByRole("button", { name: "絞り込みを解除" }).click();
  await filters
    .getByRole("checkbox", { name: "論理表現", exact: true })
    .check();
  await expect(results.locator(".section-title")).toContainText("106問");
  await results.getByRole("button", { name: "このセットを解く" }).click();
  await expect(
    page.getByRole("navigation", { name: "問題番号" }).getByRole("button"),
  ).toHaveCount(106);

  await navigate(page, "暗記シート");
  await expect(page.getByLabel("元テストの結果")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "論理表現", exact: true }).check();
  await expect(
    page.getByLabel("暗記ワークシート").locator('option[value^="catalog:"]'),
  ).toHaveCount(1);
  await expect(
    page.getByLabel("暗記ワークシート").locator('option[value^="catalog:"]'),
  ).toHaveText(/Active Writing/);
});
