import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
import path from "node:path";

async function fits(page) {
  const bad = await page.evaluate(() => {
    const surface = document.querySelector("dialog[open]") || document;
    const elements = [
      ...surface.querySelectorAll(
        "button,input,a:not(.skip),select,h1,h2,h3,#reason,#guide-example,#signal,#coach,#diagram,#guide-text,#guide-cells",
      ),
    ];
    const issues = elements
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width &&
          (r.right > innerWidth + 1 ||
            r.bottom > innerHeight + 1 ||
            r.left < -1 ||
            r.top < -1 ||
            el.scrollWidth > el.clientWidth + 2)
        );
      })
      .map((el) => el.id || el.textContent);
    if (
      document.documentElement.scrollHeight > innerHeight + 1 ||
      document.documentElement.scrollWidth > innerWidth + 1
    )
      issues.push("document");
    if (
      surface instanceof HTMLDialogElement &&
      surface.scrollHeight > surface.clientHeight + 1
    )
      issues.push("dialog");
    return issues;
  });
  expect(bad).toEqual([]);
}
test("typed answers, sounds, time bonus and collectible cards", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => {
    Math.random = () => 0.42;
    window.sfx = [];
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor() {
        super();
        window.testAudio = this;
      }
      createOscillator() {
        const osc = super.createOscillator(),
          start = osc.start.bind(osc);
        osc.start = (...args) => {
          window.sfx.push([osc.type, Math.round(osc.frequency.value)]);
          return start(...args);
        };
        return osc;
      }
    };
  });
  await page.clock.install();
  await page.goto("/games/index.html");
  await page.getByRole("link", { name: /BIT SHIFT/ }).click();
  await page.waitForURL("**/games/bit-shift/index.html", { waitUntil: "load" });
  await page.keyboard.press("c");
  await expect(page.locator("#rank-list button")).toHaveCount(6);
  await expect(page.locator("#album-art")).toHaveClass(/card-back/);
  await expect(page.locator("#card-name")).toHaveText("未発見");
  await page.keyboard.press("Escape");
  await page.locator("[data-topic=ip]").click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        sfx.some(([wave, hz]) => wave === "square" && hz === 1568),
      ),
    )
    .toBe(true);
  await page.locator("[data-level=hard]").click();
  await page.screenshot({ path: info.outputPath("setup.png") });
  await page.locator("#start").click();
  await expect(page.locator("#counter")).toHaveText("第1問");
  await expect
    .poll(() =>
      page.evaluate(() =>
        sfx.some(([wave, hz]) => wave === "sawtooth" && hz === 659),
      ),
    )
    .toBe(true);
  await page.keyboard.press("m");
  await expect
    .poll(() => page.evaluate(() => testAudio.state))
    .toBe("suspended");
  await page.keyboard.press("m");
  await expect.poll(() => page.evaluate(() => testAudio.state)).toBe("running");
  const deck = await page.evaluate(() => {
    const draw = BitQuestions.createDeck("ip", "hard", () => 0.42);
    return Array.from({ length: 12 }, draw);
  });
  await page.keyboard.press("h");
  const paused = await page.locator("#timer").textContent();
  await page.clock.fastForward(65000);
  await expect(page.locator("#timer")).toHaveText(paused);
  await page.keyboard.press("Escape");
  await page.locator("#answer").press("Enter");
  await expect(page.locator("#counter")).toHaveText("第1問");
  for (let i = 0; i < 12; i++) {
    await expect(page.locator("#counter")).toHaveText("第" + (i + 1) + "問");
    await page.locator("#answer").fill(i === 3 ? "99999" : deck[i].answer);
    await page.locator("#answer").press("Enter");
    await expect(page.locator("#verdict")).toHaveText(
      i === 3 ? "× 不正解" : "◎ 正解！",
    );
    if (i === 2) await expect(page.locator("#bonus")).toContainText("＋3秒");
    if (i === 3) {
      await expect(page.locator("#streak")).toHaveText("0連続");
      await expect(page.locator("#display")).toHaveClass(/miss-screen/);
      await expect(page.locator("#comparison")).toContainText("99999");
      const pausedTime = await page.locator("#timer").textContent();
      await page.clock.fastForward(180000);
      await expect(page.locator("#timer")).toHaveText(pausedTime);
      await expect(page.locator("#comparison")).toContainText(deck[i].answer);
      await expect(page.locator("#reason")).toBeVisible();
      expect(
        await page
          .locator("#display")
          .evaluate((el) => getComputedStyle(el).animationName),
      ).toBe("shake");
      await expect
        .poll(() =>
          page.evaluate(() => sfx.some(([wave]) => wave === "sawtooth")),
        )
        .toBe(true);
    }
    if (i === 0)
      await expect(page.locator("#display")).toHaveClass(/hit-screen/);
    if (i === 4) {
      await page.clock.fastForward(2000);
    } else await page.keyboard.press("Enter");
  }
  await expect(page.locator("#counter")).toHaveText("第13問");
  await page.clock.fastForward(135000);
  await expect(page.locator("#result")).toBeVisible();
  await expect(page.locator("#solved")).toHaveText("11問");
  await expect(page.locator("#max-streak")).toHaveText("8問");
  await expect(page.locator("#accuracy")).toHaveText("92%");
  await expect(page.locator("#earned")).toContainText("新しい称号カード");
  await page.keyboard.press("c");
  await expect(page.locator("#card-name")).toHaveText("電脳航宙士");
  await expect(page.locator("#album-art")).not.toHaveClass(/card-back/);
  await page.screenshot({ path: info.outputPath("earned-card.png") });
  await page.reload();
  await page.locator("#collection").click();
  await expect(page.locator("#rank-count")).toContainText("1 / 6");
  await page.locator("#rank-list button").last().click();
  await expect(page.locator("#card-name")).toHaveText("電脳航宙士");
});
test("standalone touch keypad, editing, help, cards and expiry fit short viewports", async ({
  browser,
}, info) => {
  const ctx = await browser.newContext({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    offline: true,
    reducedMotion: "reduce",
  });
  try {
    const page = await ctx.newPage(),
      errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    await page.clock.install();
    await page.goto(
      pathToFileURL(path.resolve("public/games/bit-shift/index.html")).href,
    );
    await page.evaluate(() =>
      localStorage.setItem(
        "4study.bit-shift.v1",
        JSON.stringify({
          titles: [350],
          bests: { "ip/hard/5": 1000 },
          sound: false,
        }),
      ),
    );
    await page.reload();
    await expect(page.locator("#sound")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await fits(page);
    await page.locator("#collection").tap();
    await page.locator("#rank-list button").nth(1).tap();
    await expect(page.locator("#card-name")).toHaveText("フロッピー整備士");
    await fits(page);
    await page.setViewportSize({ width: 568, height: 320 });
    await fits(page);
    await page.locator("#close").tap();
    await page.locator("#help").tap();
    for (const size of [
      { width: 320, height: 568 },
      { width: 568, height: 320 },
    ]) {
      await page.setViewportSize(size);
      for (
        let i = 0;
        i < (await page.locator("#guide-select option").count());
        i++
      ) {
        await page.locator("#guide-select").selectOption(String(i));
        await fits(page);
        await page.locator("#method-tab").tap();
        await fits(page);
        await page.locator("#diagram-tab").tap();
      }
    }
    await page.locator("#close").tap();
    await page.setViewportSize({ width: 320, height: 480 });
    await page.locator("[data-topic=ip]").tap();
    await page.locator("[data-level=hard]").tap();
    await page.locator("#start").tap();
    await fits(page);
    for (const key of ["9", "9", "erase", "9", "9", "9"])
      await page.locator('[data-key="' + key + '"]').tap();
    await expect(page.locator("#answer")).toHaveValue("9999");
    await page.locator('[data-key="submit"]').tap();
    await expect(page.locator("#verdict")).toHaveText("× 不正解");
    expect(
      await page
        .locator("#display")
        .evaluate((el) => getComputedStyle(el).animationName),
    ).toBe("none");
    await fits(page);
    await page.locator("#next").tap();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: info.outputPath("mobile-keypad.png") });
    await page.setViewportSize({ width: 568, height: 320 });
    await fits(page);
    await page.clock.fastForward(121000);
    await expect(page.locator("#score")).toHaveText("0");
    await fits(page);
    await page.setViewportSize({ width: 320, height: 480 });
    await fits(page);
    await page.locator("#again").tap();
    await page.clock.fastForward(121000);
    await expect(page.locator("#rank")).toHaveText("タイムアップ");
    expect(errors).toEqual([]);
    expect(requests).toEqual([]);
  } finally {
    await ctx.close();
  }
});
