import { expect, test } from "@playwright/test";
import { navigate } from "./navigation.js";

for (const width of [646, 941]) {
  test(`browser history, menu and exercise drafts at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 893 });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/");
    await page.getByRole("button", { name: "サンプルで試す" }).click();
    await expect(page.locator("h1")).toHaveText("ダッシュボード");
    if (width === 646) {
      const menu = page.getByRole("button", { name: "メニュー" });
      await expect(menu).toHaveAttribute("aria-expanded", "false");
      await menu.click();
      await expect(menu).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator("#main-navigation")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("menu-646.png") });
    }
    await navigate(page, "今日の学習");
    await page.getByRole("button", { name: /続きからはじめる/ }).click();
    await page.getByLabel("自分の回答・途中式").fill("途中式の下書き");
    await page.goBack();
    await expect(page.locator("h1")).toHaveText("今日の学習");
    await page.goForward();
    await expect(page.getByLabel("自分の回答・途中式")).toHaveValue(
      "途中式の下書き",
    );
    await navigate(page, "暗記シート");
    await expect(page.locator("h1")).toHaveText("暗記シート");
    await page.goBack();
    await expect(page.locator("h1")).toHaveText("教科別の演習");
    await page.goForward();
    await expect(page.locator("h1")).toHaveText("暗記シート");
    await navigate(page, "ダッシュボード");
    await page.screenshot({
      path: testInfo.outputPath(`dashboard-${width}.png`),
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}
