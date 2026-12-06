import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
import path from "node:path";

async function observePlayback(page) {
  const audio = page.locator("#game-audio");
  await audio.evaluate((el) => {
    el.addEventListener("playing", () => {
      el.dataset.played = new URL(el.currentSrc).pathname.split("/").pop();
    });
  });
  return audio;
}

async function draw(page, reverse = false) {
  const box = await page.locator("#ink").boundingBox();
  const left = box.x + 1,
    right = box.x + box.width - 1,
    y = box.y + box.height * 0.52;
  await page.mouse.move(reverse ? right : left, y);
  await page.mouse.down();
  await page.mouse.move(reverse ? left : right, y, { steps: 17 });
  await page.mouse.up();
  await expect(page.locator("#round-actions")).toBeVisible();
  if (await page.locator("#award").isVisible())
    await page.locator("#award-review").click();
}

test("the real mouse can trace a referenced curve for full marks on a laptop", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/games/line-atlas/index.html?line=goyder");
  const audio = await observePlayback(page);
  const sound = page.getByRole("button", { name: "効果音" });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await expect(audio).not.toHaveAttribute("src", /./);
  await sound.click();
  await expect(audio).toHaveAttribute("data-played", "switch.wav");
  const board = await page.locator("#ink").boundingBox();
  expect(board.y + board.height).toBeLessThanOrEqual(768);
  const points = await page.evaluate(() => {
    const q = globalThis.atlasQuestions.find((item) => item.id === "goyder");
    return globalThis.atlasGeometry.target(q, q.frame).reverse();
  });
  for (const [i, [x, y]] of points.entries()) {
    await page.mouse.move(
      board.x + (x * board.width) / 900,
      board.y + (y * board.height) / 540,
    );
    if (i === 0) await page.mouse.down();
  }
  await page.mouse.up();
  await expect(page.locator("#score")).toHaveText("100");
  await expect(page.locator("#award-name")).toHaveText("伝説の測量王級！！");
  await expect(audio).toHaveAttribute("data-played", "perfect.wav");
  await expect(page.locator("#award-count")).toHaveText("100");
  await page.screenshot({ path: testInfo.outputPath("perfect-award.png") });
  await page.locator("#award-next").click();
  await expect(page.locator("#award")).not.toBeVisible();
  await sound.click();
  await expect(audio).toHaveJSProperty("paused", true);
  await draw(page);
  await expect(audio).toHaveAttribute("src", "audio/perfect.wav");
  await expect(audio).toHaveJSProperty("paused", true);
  await page.locator("#retry").click();
  await expect(page.locator("#status")).toContainText("一筆");
  await expect(page.locator("#source")).toHaveAttribute(
    "href",
    /location.sa.gov.au/,
  );
});

test("arcade entry, five single strokes, practice, summary and local records", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("link", { name: "ミニゲームで遊ぶ" }).click();
  await page.getByRole("link", { name: /LINE ATLAS/ }).click();
  await expect(page.locator("#mode")).toHaveText("5問チャレンジ");
  await page.screenshot({
    path: testInfo.outputPath("game-desktop.png"),
    fullPage: true,
  });
  await page.locator("#ink").click();
  await expect(page.locator("#round-actions")).toBeHidden();
  await draw(page);
  const first = await page.locator("#score").innerText();
  await draw(page, true);
  await expect(page.locator("#score")).toHaveText(first);
  await page.locator("#retry").click();
  await expect(page.locator("#mode")).toHaveText("フリー練習");
  await draw(page);
  await page.locator("#next").click();
  await expect(page.locator("#score")).toHaveText(first);
  for (let i = 1; i < 5; i++) {
    await page.locator("#next").click();
    await draw(page);
  }
  await page.locator("#next").click();
  await expect(page.locator(".summary-line")).toHaveCount(5);
  await expect(page.locator(".summary-score")).toHaveText(/\d+%/);
  const best = await page.locator("#best").innerText();
  await page.locator("#again").click();
  await expect(page.locator("#counter")).toHaveText("01 / 05");
  await page.reload();
  await expect(page.locator("#best")).toHaveText(best);
});

test("standalone files play offline and a touch stroke scores on the narrow board", async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  try {
    await context.setOffline(true);
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors = [];
    const requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    await page.goto(
      pathToFileURL(path.resolve("public/games/index.html")).href,
    );
    await page.screenshot({
      path: testInfo.outputPath("arcade-mobile.png"),
      fullPage: true,
    });
    await page.getByRole("link", { name: /LINE ATLAS/ }).click();
    await page.locator("#library-open").click();
    await page.getByRole("searchbox").fill("ゴイダー");
    await expect(page.locator(".line-option")).toHaveCount(1);
    await page.locator(".line-option").click();
    const audio = await observePlayback(page);
    await page.getByRole("button", { name: "効果音" }).tap();
    await expect(audio).toHaveAttribute("data-played", "switch.wav");
    await expect(page.locator("#question")).toContainText("ゴイダー");
    await page.locator("#hint").click();
    await expect(page.locator("#pins circle")).toHaveCount(2);
    const box = await page.locator("#ink").boundingBox();
    const client = await context.newCDPSession(page);
    const point = (fraction) => ({
      x: box.x + box.width * fraction,
      y: box.y + box.height * 0.5,
      id: 1,
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [point(0.1)],
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchCancel",
      touchPoints: [],
    });
    await expect(page.locator("#round-actions")).toBeHidden();
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [point(0.13)],
    });
    for (const f of [0.27, 0.39, 0.52, 0.67, 0.81, 0.89])
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [point(f)],
      });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page.locator("#debrief")).toBeVisible();
    const clip = await page.evaluate(
      () =>
        atlasRankFor(Number(document.getElementById("score").textContent)).clip,
    );
    await expect(audio).toHaveAttribute("data-played", clip + ".wav");
    await expect(audio).toHaveJSProperty("ended", true);
    await expect(page.locator("#award-name")).toContainText("級！！");
    await expect(page.locator("#award-count")).toHaveText(
      await page.locator("#score").innerText(),
    );
    await page.keyboard.press("Escape");
    await expect(page.locator("#answer")).toHaveAttribute("d", /^M/);
    await expect(page.locator("#guide-band")).toHaveAttribute("d", /^M/);
    await page.screenshot({
      path: testInfo.outputPath("game-mobile-scored.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 320, height: 760 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
    expect(requests).toEqual([]);
  } finally {
    await context.close();
  }
});
