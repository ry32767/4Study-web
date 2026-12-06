import { navigate } from "./navigation.js";
import { test, expect } from "@playwright/test";
test("import unknown-date test, show all-time chart, and reimport without duplication", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "サンプルで試す" }).click();
  await navigate(page, "設定とデータ");
  const file = {
    name: "tests.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        schema_version: 1,
        test_results: [
          {
            id: "12345678-1234-4234-8234-123456789012",
            exam_title: "合成の受験日不明テスト",
            exam_kind: "quiz",
            taken_on: null,
            subject: "英語",
            course: "EC II",
            score: 30,
            max_points: 50,
            average: null,
            rank: null,
            participants: null,
            source_id: "SYNTHETIC",
            analysis_id: "SYNTHETIC",
            memo: "",
            supersedes: null,
          },
        ],
      }),
    ),
  };
  await page.locator("#test-record-file").setInputFiles(file);
  await expect(page.locator("#test-import-preview")).toContainText(
    "1件追加 / 日付不明 1件",
  );
  await page.locator("#test-import-consent").check();
  await page
    .getByRole("button", { name: "テスト記録を取り込む", exact: true })
    .click();
  await expect(page.locator("#notice")).toContainText(
    "1件のテスト記録を追加しました",
  );
  await page.locator("#test-record-file").setInputFiles(file);
  await expect(page.locator("#test-import-preview")).toContainText("0件追加");
  await navigate(page, "テストの記録");
  await expect(page.getByText("受験日不明 ·", { exact: false })).toBeVisible();
  await navigate(page, "学習の見取り図");
  await page.locator("#analysis-source").selectOption("tests");
  await page.locator("#days").selectOption("0");
  await expect(page.getByRole("img").first()).toHaveAttribute(
    "aria-label",
    /EC 60パーセント/,
  );
});

for (const width of [1440, 390]) {
  test(
    "compare same-report deviations at " + width + "px",
    async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await page.getByRole("button", { name: "サンプルで試す" }).click();
      await navigate(page, "設定とデータ");
      const example = {
        exam_title: "中間考査",
        exam_kind: "midterm",
        taken_on: null,
        subject: "数学",
        score: 80,
        max_points: null,
        average: null,
        rank: null,
        participants: null,
        source_id: "",
        analysis_id: "",
        memo: "",
        supersedes: null,
        series: "合成の成績票",
        deviation_source: "成績票 p.1",
        grading_source_id: "SYNTHETIC-REPORT",
      };
      const rows = [
        { course: "数学B", deviation: 48.4 },
        { course: "数学Ⅱ", deviation: 67.4 },
        { subject: "英語", course: "英語", deviation: 59.1 },
        { subject: "国語", course: "国語", deviation: 56.2 },
        {
          course: "数学Ⅲ",
          deviation: 85,
          grading_source_id: "UNRELATED-REPORT",
        },
      ].map((row, index) => ({
        ...example,
        ...row,
        id: "12345678-1234-4234-8234-12345678901" + index,
      }));
      await page.locator("#test-record-file").setInputFiles({
        name: "reports.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify({ schema_version: 1, test_results: rows }),
        ),
      });
      await page.locator("#test-import-consent").check();
      await page
        .getByRole("button", { name: "テスト記録を取り込む", exact: true })
        .click();
      await navigate(page, "学習の見取り図");
      await page.locator("#analysis-source").selectOption("tests");
      const panel = page
        .locator("section")
        .filter({
          has: page.getByRole("heading", { name: "偏差値で科目を比較" }),
        })
        .last();
      await expect(panel.getByRole("table")).toHaveCount(0);
      await page.locator("#days").selectOption("0");
      await expect(panel.getByRole("rowheader")).toHaveText([
        "数学Ⅱ",
        "英語",
        "国語",
        "数学B",
      ]);
      await expect(panel.getByRole("cell")).toHaveText([
        "67.4",
        "59.1",
        "56.2",
        "48.4",
      ]);
      await panel.getByRole("button", { name: "3科目" }).click();
      await expect(panel.getByRole("img")).toHaveAttribute(
        "aria-label",
        /(?=.*数学)(?=.*英語)(?=.*国語)/,
      );
      await expect(panel.getByRole("rowheader")).toHaveCount(3);
      await panel.getByRole("button", { name: "全科目" }).click();
      await expect(panel.getByRole("rowheader")).toHaveCount(4);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
      ).toBe(false);
      await panel.screenshot({ path: testInfo.outputPath("deviation.png") });
    },
  );
}
