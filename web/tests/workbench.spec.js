import { expect, test } from "@playwright/test";
import { samples } from "../src/sample.js";
import { navigate } from "./navigation.js";

for (const width of [320, 390, 1440]) {
  test(`capture, confirm tomorrow, resume after reload and preserve plan at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.clock.install({ time: new Date("2026-12-04T03:00:00Z") });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "端末内で使う" }).click();
    await navigate(page, "受信箱");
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
    await navigate(page, "今日の学習");
    await page.getByRole("button", { name: "明日", exact: true }).click();
    await page.getByText("予定と学習時間を入力").click();
    await page.getByLabel("上書き（使える分数）").fill("40");
    await page.getByRole("button", { name: "時間を保存して案を更新" }).click();
    await expect(
      page.getByRole("heading", { name: "40 分の学習" }),
    ).toBeVisible();
    const choice = page
      .locator(".plan-panel .plan-row")
      .filter({ hasText: "英語の復習" })
      .getByRole("checkbox", { name: "計画に入れる" });
    await choice.uncheck();
    await expect(page.locator(".plan-selection")).toHaveText(
      "1件を選択 · 合計25分",
    );
    await choice.check();
    await expect(page.getByRole("heading", { name: "時間配分" })).toBeVisible();
    await page.getByRole("button", { name: "この計画を確定" }).click();
    await expect(page.locator(".date-chip")).toHaveText("確定 · 第1版");
    await page.clock.setSystemTime(new Date("2026-12-05T03:00:00Z"));
    await page.goto("/");
    await page.getByRole("button", { name: "端末内で使う" }).click();
    await page.getByRole("button", { name: "今日の計画を開く" }).click();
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
    await expect(
      page.getByRole("button", { name: "紙の正誤を記録" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "確定版に戻る" }).click();
    await expect(page.locator(".date-chip")).toHaveText("確定 · 第1版");
    await expect(math.locator(".badge")).toHaveText("完了");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  });
}

test("dashboard opens time slots and objective timelines and remembers a selected ToDo", async ({
  page,
}, testInfo) => {
  await page.clock.install({ time: new Date("2026-12-04T03:00:00Z") });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "端末内で使う" }).click();
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "目標を開く" }).click();
  const goal = page.locator("#goal-form");
  await expect(goal).toBeHidden();
  await page.getByText("目標を手入力", { exact: true }).click();
  await goal.getByLabel("目標・到達点").fill("期末で物理80点");
  await goal.getByLabel("期限").fill("2027-02-13");
  await goal.getByLabel("達成の確認方法").fill("期末の得点で確認");
  await goal.getByText("テストの範囲・目標値", { exact: true }).click();
  await goal.getByLabel("考査日").fill("2027-02-13");
  await goal
    .getByLabel("おすすめに出す教材")
    .selectOption("INFO1-LESSON-MEMORY-20261205");
  await goal.getByRole("checkbox", { name: /第1章/ }).check();
  await goal.getByLabel("目標点").fill("80");
  await goal.getByLabel("満点").fill("100");
  await goal.getByLabel("目標偏差値").fill("55");
  await goal.getByRole("button", { name: "目標を保存" }).click();
  await page
    .locator(".goal-board summary")
    .filter({ hasText: "期末で物理80点" })
    .click();
  await page.getByRole("button", { name: "到達点を追加" }).click();
  await expect(goal.getByLabel("期間")).toHaveValue("mid");
  await goal.getByLabel("目標・到達点").fill("力学の範囲を復習する");
  await goal.getByLabel("期限").fill("2027-01-20");
  await goal.getByLabel("達成の確認方法").fill("問題演習を振り返る");
  await goal.getByRole("button", { name: "目標を保存" }).click();
  await page
    .locator(".goal-board summary")
    .filter({ hasText: "力学の範囲を復習する" })
    .click();
  await page.getByRole("button", { name: "到達点を追加" }).click();
  await expect(goal.getByLabel("期間")).toHaveValue("short");
  await goal.getByLabel("目標・到達点").fill("運動の式を確認する");
  await goal.getByLabel("期限").fill("2026-12-09");
  await goal.getByLabel("達成の確認方法").fill("式の意味を説明する");
  await goal.getByRole("button", { name: "目標を保存" }).click();
  await page
    .locator(".goal-board summary")
    .filter({ hasText: "運動の式を確認する" })
    .click();
  await page.getByRole("button", { name: "ToDoを追加", exact: true }).click();
  const todo = page.locator("#prep-form");
  await todo.getByLabel("内容").fill("加速度の定義を暗記");
  await todo.getByLabel("種類").selectOption("memorize");
  await todo.getByLabel("目安（分）").fill("15");
  await todo.getByLabel("教科", { exact: true }).fill("物理");
  await todo.getByLabel("教材名").fill("合成ワーク");
  await todo.getByLabel("分野・単元").fill("運動");
  await todo.getByLabel("ページ・問題番号").fill("p.3");
  await todo.getByRole("button", { name: "ToDoを保存" }).click();
  await expect(page.locator(".prep-subject > summary")).toContainText("物理");
  await expect(page.locator(".prep-material > summary")).toContainText(
    "合成ワーク",
  );
  await expect(page.locator(".prep-unit h3")).toHaveText("運動");
  await expect(page.locator(".prep-todo")).toContainText("p.3");
  await expect(page.locator(".goal-overview").first()).toContainText(
    "80 / 100点 · 偏差値 55",
  );
  await page.screenshot({
    path: testInfo.outputPath("goals-390.png"),
    fullPage: true,
  });
  await navigate(page, "暗記シート");
  const rec = page.locator(".exam-recommendations");
  await expect(rec).toContainText("情報Ⅰの授業プリント");
  await rec.getByRole("button", { name: "範囲を覚える" }).click();
  await expect(
    page.getByRole("heading", { name: "情報Ⅰの暗記シート" }),
  ).toBeVisible();
  await expect(
    page
      .getByLabel("暗記ワークシート")
      .locator("option")
      .filter({ hasText: /情報Ⅰの暗記シート/ }),
  ).toHaveCount(1);
  await navigate(page, "ダッシュボード");
  await page
    .locator(".timeline-month summary")
    .filter({ hasText: "2027年2月" })
    .click();
  await expect(page.locator(".timeline-month[open]")).toContainText(
    "期末で物理80点",
  );
  await page.getByRole("button", { name: "週間計画を開く" }).click();
  await page.getByText("予定と学習時間を入力", { exact: true }).click();
  const availability = page.locator("#availability-form");
  await expect(availability).toBeVisible();
  await expect(availability.getByLabel("日付")).toHaveValue("2026-12-04");
  await availability.getByLabel("開始").fill("17:00");
  await availability.getByLabel("終了").fill("18:00");
  await availability
    .getByLabel("予定で使えない時間", { exact: false })
    .fill("17:00-17:30");
  await availability
    .getByRole("button", { name: "時間を保存して案を更新" })
    .click();
  await navigate(page, "ダッシュボード");
  await page.locator(".calendar-event-list summary").click();
  await expect(page.locator(".calendar-event-list")).toContainText(
    "17:30–17:45",
  );
  await expect(page.locator(".daily-pie")).toContainText("24時間");
  await page
    .locator(".daily-breakdown summary")
    .filter({ hasText: "暗記" })
    .click();
  await expect(page.locator(".daily-breakdown details[open]")).toContainText(
    "加速度の定義を暗記",
  );
  await page.screenshot({
    path: testInfo.outputPath("dashboard-390.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({
    path: testInfo.outputPath("dashboard-1440.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "ToDoを開く" }).click();
  const checkbox = page.getByRole("checkbox", { name: "加速度の定義を暗記" });
  await page.screenshot({
    path: testInfo.outputPath("goals-1440.png"),
    fullPage: true,
  });
  await checkbox.click();
  await expect(checkbox).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await page.getByRole("button", { name: "端末内で使う" }).click();
  await expect(checkbox).toHaveAttribute("aria-checked", "true");
  await checkbox.click();
  await expect(checkbox).toHaveAttribute("aria-checked", "false");
});

test("weekly calendar paints availability and retains it across Sunday-first weeks", async ({
  page,
}, testInfo) => {
  await page.clock.install({ time: new Date("2026-12-06T03:00:00Z") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "端末内で使う" }).click();
  const week = page.locator("[data-week-calendar]");
  await expect(week.locator(".calendar-date").first()).toContainText(
    "12/6（日）",
  );
  await expect(week.locator(".calendar-date").last()).toContainText(
    "12/12（土）",
  );
  await expect(week.locator(".calendar-hours")).toContainText("24:00");
  await week.getByRole("button", { name: "学習枠を塗る" }).click();
  const column = week.locator('[data-day="2026-12-06"]');
  const cell = (minute) => column.locator(`[data-minute="${minute}"]`);
  await cell(1020).scrollIntoViewIfNeeded();
  await cell(1080).scrollIntoViewIfNeeded();
  const from = await cell(1020).boundingBox();
  const to = await cell(1080).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(cell(1050)).toHaveAttribute("aria-pressed", "true");
  await week.getByRole("radio", { name: "消す" }).check();
  await cell(1020).focus();
  await page.keyboard.press("ArrowDown");
  await expect(cell(1050)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(cell(1050)).toHaveAttribute("aria-pressed", "false");
  await week.getByRole("button", { name: "学習枠を保存" }).click();
  await expect(week.locator(".calendar-date").first()).toContainText("枠 60分");
  await expect(
    column.locator(".calendar-block.calendar-available"),
  ).toHaveCount(2);
  await week.getByRole("button", { name: "次の週" }).click();
  await expect(week.locator(".calendar-date").first()).toContainText(
    "12/13（日）",
  );
  await week.getByRole("button", { name: "前の週" }).click();
  await expect(
    column.locator(".calendar-block.calendar-available"),
  ).toHaveCount(2);
  await page.reload();
  await page.getByRole("button", { name: "端末内で使う" }).click();
  await expect(
    column.locator(".calendar-block.calendar-available"),
  ).toHaveCount(2);
  await page.screenshot({
    path: testInfo.outputPath("week-calendar-1440.png"),
    fullPage: true,
  });
});

test("availability forms preserve painted windows, midnight, and the confirmed plan", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-06T03:00:00Z") });
  await page.goto("/");
  await page.evaluate(() => {
    const row = (kind, record_key, payload) => ({
      id: crypto.randomUUID(),
      kind,
      record_key,
      payload,
      revision: 1,
      created_at: "2026-12-06T03:00:00Z",
    });
    localStorage.setItem(
      "four-study:v1:local:00000000-0000-4000-8000-000000000001:demo",
      JSON.stringify({
        study_records: [
          row("calendar", "2026-12-06", {
            intervals: [
              { start: 1080, end: 1140 },
              { start: 1380, end: 1440 },
            ],
            override: 5,
          }),
          row("calendar", "2026-12-07", { intervals: [] }),
          row("calendar", "2026-12-08", {
            from: "18:15",
            to: "19:45",
            override: 60,
          }),
          row("calendar", "google-calendar-busy:2026-12-06", { busy: [] }),
          row("plan", "week:2026-12-06", {
            period: "week",
            start: "2026-12-06",
            end: "2026-12-12",
            items: [],
            waiting: [],
          }),
        ],
      }),
    );
  });
  await page.getByRole("button", { name: "端末内で使う" }).click();
  await page.getByRole("button", { name: "週間計画を開く" }).click();
  await expect(page.locator(".date-chip")).toHaveText("確定 · 第1版");
  const week = page.locator("[data-week-calendar]");
  await week.getByRole("button", { name: "学習枠を塗る" }).click();
  await week
    .locator('[data-day="2026-12-06"] [data-minute="1020"]')
    .press("Space");
  await week.getByRole("button", { name: "学習枠を保存" }).click();
  await expect(page.locator(".date-chip")).toHaveText("確定 · 第1版");
  await expect(
    page.getByText("Googleカレンダーの取得済み時間帯を使用"),
  ).toBeVisible();
  const editor = page.locator("#availability-form");
  const edit = page.getByText("予定と学習時間を入力", { exact: true });
  const ranges = editor.locator("[data-painted-ranges]");
  const day = editor.getByLabel("日付");
  await edit.click();
  await expect(ranges).toHaveText("17:00–17:30、18:00–19:00、23:00–24:00");
  await expect(editor.getByLabel("上書き（使える分数）")).toBeDisabled();
  await day.selectOption("2026-12-07");
  await expect(ranges).toHaveText("なし（0分）");
  await day.selectOption("2026-12-08");
  await expect(editor.getByLabel("開始")).toHaveValue("18:15");
  await expect(editor.getByLabel("終了")).toHaveValue("19:45");
  await expect(editor.getByLabel("上書き（使える分数）")).toBeEnabled();
  await expect(editor.getByLabel("上書き（使える分数）")).toHaveValue("60");
  await day.selectOption("2026-12-06");
  const busy = editor.getByLabel("予定で使えない時間", { exact: false });
  await busy.fill("23:30-24:00");
  await editor.getByRole("button", { name: "時間を保存して案を更新" }).click();
  await expect(week.locator(".calendar-date").first()).toContainText(
    "枠 120分",
  );
  await edit.click();
  await expect(ranges).toHaveText("17:00–17:30、18:00–19:00、23:00–24:00");
  await expect(busy).toHaveValue("23:30-24:00");
});

test.describe("touch calendar", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 900 } });
  test("a touch drag paints consecutive half-hours", async ({
    page,
    context,
  }, testInfo) => {
    await page.clock.install({ time: new Date("2026-12-06T03:00:00Z") });
    await page.goto("/");
    await page.getByRole("button", { name: "端末内で使う" }).click();
    const week = page.locator("[data-week-calendar]");
    await week.getByRole("button", { name: "学習枠を塗る" }).click();
    const column = week.locator('[data-day="2026-12-06"]');
    const cell = (minute) => column.locator(`[data-minute="${minute}"]`);
    await cell(1020).scrollIntoViewIfNeeded();
    await cell(1050).scrollIntoViewIfNeeded();
    const from = await cell(1020).boundingBox();
    const to = await cell(1050).boundingBox();
    const touch = await context.newCDPSession(page);
    try {
      const point = ({ x, y, width, height }) => [
        { x: x + width / 2, y: y + height / 2 },
      ];
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: point(from),
      });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: point(to),
      });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    } finally {
      await touch.detach();
    }
    await expect(cell(1020)).toHaveAttribute("aria-pressed", "true");
    await expect(cell(1050)).toHaveAttribute("aria-pressed", "true");
    await week.getByRole("button", { name: "学習枠を保存" }).click();
    await expect(week.locator(".calendar-date").first()).toContainText(
      "枠 60分",
    );
    await expect(
      column.locator(".calendar-block.calendar-available"),
    ).toHaveCount(1);
    await week.screenshot({
      path: testInfo.outputPath("week-calendar-390.png"),
    });
  });
});

test("the paper recall list validates the entire input before saving", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await navigate(page, "暗記シート");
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
  await navigate(page, "教材を作る");
  await page.getByLabel("暗記シートJSON").setInputFiles({
    name: "diagram.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ sheet, questions: [question] })),
  });
  await page.getByRole("checkbox", { name: /本文・答え・図/ }).check();
  await page.getByRole("button", { name: "暗記シートを登録" }).click();
  await navigate(page, "暗記シート");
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
  const memoryTab = page
    .getByRole("navigation", { name: "学習方法" })
    .getByRole("link", {
      name: "暗記シート",
      exact: true,
    });
  const todayTab = mainNav.getByRole("link", {
    name: "今日の学習",
    exact: true,
  });
  await page.getByRole("button", { name: "メニュー", exact: true }).click();
  await expect(
    mainNav.getByRole("link", { name: "ダッシュボード" }),
  ).toHaveAttribute("aria-current", "page");
  const navColor = await page
    .locator(".sidebar")
    .evaluate((node) => getComputedStyle(node).backgroundColor);
  await navigate(page, "暗記シート");
  await expect(memoryTab).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".sidebar")).toHaveCSS(
    "background-color",
    navColor,
  );
  await expect(page.locator("header.top .breadcrumb")).toContainText(
    "暗記シート",
  );
  await expect(
    page.getByRole("heading", { name: "暗記シート", exact: true }),
  ).toBeVisible();
  const id = "GEO-AGRI-MEMORY-20261205";
  const picker = page.getByLabel("暗記ワークシート");
  await picker.selectOption("catalog:" + id);
  await expect(picker).toHaveValue(id);
  await expect(picker.locator('option[value^="source:"]')).toHaveCount(0);
  await expect(page.locator("#memory-sheet option").first()).toContainText(
    "農業の暗記シート",
  );
  const choose = page.getByRole("combobox", { name: "範囲", exact: true });
  await expect(choose.locator("option")).toHaveCount(8);
  await expect(
    page
      .getByRole("region", {
        name: "野生種と栽培種のちがい（一例）",
      })
      .getByRole("table"),
  ).toBeVisible();
  const choices = await choose.locator("option").allTextContents();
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
  expect(illustrations).toBeLessThan(40);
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
    "農業の暗記シート",
  );
  await choose.selectOption("5");
  await expect(legend.locator(".memory-count")).toHaveText("1");
  await page.setViewportSize({ width: 1068, height: 893 });
  const units = page
    .locator("article.recall-sheet")
    .getByRole("navigation", { name: "暗記範囲" });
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
  await navigate(page, "今日の学習");
  await expect(todayTab).toHaveAttribute("aria-current", "page");
  await expect(page.locator("header.top .breadcrumb")).toContainText(
    "今日の学習",
  );
  await navigate(page, "暗記シート");
  await expect(picker).toHaveValue(id);
});

test("reviewing a missed chart shows the matching figure and related prompts", async ({
  page,
}) => {
  await page.goto("/?worksheet=GEO-AGRI-MEMORY-20261205");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await page
    .getByRole("button", { name: "紙の結果を記録", exact: true })
    .click();
  await page.getByLabel(/シート番号/).fill("292");
  await page.getByRole("button", { name: "まとめて記録" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "閉じる" })
    .click();
  await page.getByRole("button", { name: "間違えた箇所のある範囲" }).click();
  await expect(
    page.getByRole("heading", { name: "4地点の雨温図" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "南アジアの1月と7月" }),
  ).toHaveCount(0);
  const chart = page.locator(".recall-reading-item");
  await expect(
    chart.getByRole("img", { name: /^4地点の雨温図/ }),
  ).toBeVisible();
  await expect(chart).toContainText("気候区分も左から順に答える");
  await expect(chart.getByText(/月降水量の棒に729.3 mm/)).toBeVisible();
  await expect(chart.locator('[data-number="293"]')).toBeVisible();
});
