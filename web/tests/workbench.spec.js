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
  await page
    .getByRole("button", { name: "紙の結果を記録", exact: true })
    .click();
  const numbers = page.getByLabel(/シート番号/);
  await numbers.fill("１、99");
  await page.getByRole("button", { name: "まとめて記録" }).click();
  await expect(page.locator(".memory-count")).toHaveCount(0);
  await numbers.fill("０１、02〜02、01");
  await page.getByRole("button", { name: "まとめて記録" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "閉じる" })
    .click();
  await page.getByRole("button", { name: "間違えた箇所のある範囲" }).click();
  await expect(page.locator(".memory-count")).toHaveText(["1", "1"]);
});

test("a diagram label reveals its answer within the masked area", async ({
  page,
}) => {
  const question = {
    ...samples[0],
    id: "diagram-label-check",
    answer_format: "memory",
    choices: [],
    blanks: [{ id: "area", before: "斜線の区分", answer: "試験区", after: "" }],
    answer: "試験区",
  };
  const item = {
    number: 1,
    question: question.id + "@1",
    blank: "area",
    figureIndex: 0,
    x: 83,
    y: 50,
    width: 20,
    height: 15,
  };
  const sheet = {
    id: "diagram-label-check",
    title: "図の付箋テスト",
    source_id: "diagram-check",
    sections: [
      {
        title: "区分の凡例",
        page: "1",
        items: [item],
        figures: [
          {
            src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2KMIAAAAASUVORK5CYII=",
            alt: "区分の図",
          },
        ],
      },
    ],
  };
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/");
  await page.getByRole("button", { name: "端末内で使う" }).click();
  await page.getByRole("button", { name: "教材を作る", exact: true }).click();
  await page.getByLabel("暗記シートJSON").setInputFiles({
    name: "diagram.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ sheet, questions: [question] })),
  });
  await page.getByRole("checkbox", { name: /本文・答え・図/ }).check();
  await page.getByRole("button", { name: "暗記シートを登録" }).click();
  await page
    .getByRole("button", { name: "覚える", exact: true })
    .first()
    .click();
  await page.getByLabel("暗記ワークシート").selectOption(sheet.id);
  const pin = page.locator(".diagram-pin-box");
  const viewport = page.locator(".memory-figure-scroll");
  await expect(pin).toHaveText("01");
  const scrollLeft = await viewport.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
    return element.scrollLeft;
  });
  expect(scrollLeft).toBeGreaterThan(0);
  await pin.click();
  await expect(pin).toHaveText("試験区");
  expect(await viewport.evaluate((element) => element.scrollLeft)).toBe(
    scrollLeft,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await pin.click();
  await expect(pin).toHaveText("01");
});

test("a published worksheet can be added from Remember and keeps its recall history", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "端末内で使う" }).click();
  const mainNav = page.getByRole("navigation", { name: "主なメニュー" });
  const memoryTab = mainNav.getByRole("button", {
    name: "覚える",
    exact: true,
  });
  const todayTab = mainNav.getByRole("button", {
    name: "今日の学習",
    exact: true,
  });
  await expect(todayTab).toHaveAttribute("aria-current", "page");
  const navColor = await page
    .locator(".sidebar")
    .evaluate((node) => getComputedStyle(node).backgroundColor);
  await memoryTab.click();
  await expect(memoryTab).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".sidebar")).toHaveCSS(
    "background-color",
    navColor,
  );
  await expect(page.locator("header.top .breadcrumb")).toContainText("覚える");
  await expect(
    page.getByRole("heading", { name: "覚える", exact: true }),
  ).toBeVisible();
  const id = "GEO-AGRI-MEMORY-20261205";
  const picker = page.getByLabel("暗記ワークシート");
  await picker.selectOption("catalog:" + id);
  await expect(picker).toHaveValue(id);
  await expect(page.locator("#memory-sheet option").first()).toContainText(
    "農業の暗記シート",
  );
  const choose = page.getByLabel("範囲", { exact: true });
  const choices = await choose.locator("option").allTextContents();
  expect(choices).toHaveLength(8);
  await page.screenshot({
    path: testInfo.outputPath("agriculture-mobile.png"),
  });
  const numbers = [];
  let illustrations = 0;
  for (let i = 0; i < choices.length; i++) {
    await choose.selectOption(String(i));
    await expect(page.locator(".recall-unit-head h3")).toHaveText(choices[i]);
    await expect(
      page.getByRole("heading", { name: "1文で説明", exact: true }),
    ).toBeVisible();
    numbers.push(
      ...(await page
        .locator(".memory-list [data-number]")
        .evaluateAll((pins) => pins.map((pin) => Number(pin.dataset.number)))),
    );
    illustrations += await page.locator(".memory-list img").count();
  }
  expect([...numbers].sort((a, b) => a - b)).toEqual(
    Array.from({ length: 301 }, (_, index) => index + 1),
  );
  expect(illustrations).toBe(40);
  await choose.selectOption("5");
  await expect(
    page.getByText("図表の読み取りへ", { exact: true }),
  ).toBeVisible();
  const legend = page.locator('.diagram-pin[data-number="260"]');
  await expect(legend).not.toContainText("トウモロコシ");
  await legend.click();
  await expect(legend).toContainText("トウモロコシ・大豆");
  await page.getByRole("button", { name: "間違えた ＋1" }).click();
  await expect(legend.locator(".memory-count")).toHaveText("1");
  await choose.selectOption("6");
  const coffee = page.locator('.diagram-pin[data-number="300"]');
  const soy = page.locator('.diagram-pin[data-number="301"]');
  await expect(coffee).not.toContainText("コーヒー豆");
  await coffee.click();
  await expect(coffee).toContainText("コーヒー豆");
  await soy.click();
  await expect(soy).toContainText("大豆");
  const chart = soy.locator("..").locator("img");
  await expect
    .poll(() => chart.evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);

  await page.goto("/study/geography-agriculture.html");
  await expect(page).toHaveURL(/worksheet=GEO-AGRI-MEMORY-20261205/);
  await page.getByRole("button", { name: "端末内で使う" }).click();
  await expect(picker).toHaveValue(id);
  await expect(picker.locator(`option[value="${id}"]`)).toHaveText(
    "農業の暗記シート · 第1版",
  );
  await choose.selectOption("5");
  await expect(legend.locator(".memory-count")).toHaveText("1");
  await page.setViewportSize({ width: 1068, height: 893 });
  const units = page.getByRole("navigation", { name: "暗記範囲" });
  await expect(units.getByRole("button")).toHaveCount(8);
  await expect(units.getByRole("button").nth(5)).toHaveAttribute(
    "aria-current",
    "true",
  );
  await page.getByRole("link", { name: "図表の読み取りへ" }).click();
  await page.screenshot({
    path: testInfo.outputPath("agriculture-desktop.png"),
  });
  await expect(memoryTab).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".sidebar")).toHaveCSS(
    "background-color",
    navColor,
  );
  await todayTab.click();
  await expect(todayTab).toHaveAttribute("aria-current", "page");
  await expect(page.locator("header.top .breadcrumb")).toContainText(
    "今日の学習",
  );
  await memoryTab.click();
  await expect(picker).toHaveValue(id);
});
