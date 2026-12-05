import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("weekly calendar reads only busy blocks and sends selected study slots with duplicate protection", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-06T01:00:00Z") });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.addInitScript(() => {
    const key = "four-study:v1:local:00000000-0000-4000-8000-000000000001:demo";
    if (localStorage.getItem(key)) return;
    const day = "2026-12-06";
    localStorage.setItem(
      key,
      JSON.stringify({
        study_records: [
          {
            kind: "calendar",
            record_key: day,
            revision: 1,
            payload: { from: "17:00", to: "19:30", busy: [] },
          },
          {
            kind: "plan",
            record_key: "day:" + day,
            revision: 1,
            payload: {
              period: "day",
              start: day,
              end: day,
              waiting: [],
              items: [
                {
                  id: "calendar-fixture",
                  title: "物理の復習",
                  day,
                  minutes: 30,
                },
              ],
            },
          },
        ],
      }),
    );
  });
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.google = { accounts: { oauth2: {
        initTokenClient(settings) {
          return { requestAccessToken() {
            settings.callback({ access_token: 'mock-token', expires_in: 3600, scope: settings.scope });
          }};
        },
        hasGrantedAllScopes(response, scope) { return response.scope === scope; }
      }} };`,
    }),
  );
  const events = new Map();
  const reads = [];
  await page.route(
    "https://www.googleapis.com/calendar/v3/**",
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "authorization,content-type",
        "access-control-allow-methods": "GET,POST,OPTIONS",
      };
      const send = (json, status = 200) =>
        route.fulfill({ status, headers, json });
      if (request.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith("/freeBusy")) {
        reads.push(request.postDataJSON());
        return send({
          calendars: {
            primary: {
              busy: [
                {
                  start: "2026-12-06T18:00:00+09:00",
                  end: "2026-12-06T18:30:00+09:00",
                },
              ],
            },
          },
        });
      }
      if (request.method() === "POST") {
        expect(url.pathname).toBe("/calendar/v3/calendars/primary/events");
        const event = request.postDataJSON();
        if (events.has(event.id)) return send({}, 409);
        events.set(event.id, event);
        return send({ id: event.id });
      }
      return send(events.get(url.pathname.split("/").at(-1)) ?? {});
    },
  );
  await page.goto("/");
  await page.getByRole("button", { name: "端末内で使う" }).click();
  const panel = page.locator("[data-google-calendar]");
  await panel.locator(":scope > summary").click();
  const selected = panel.getByRole("checkbox", { name: /物理の復習/ });
  await selected.check();
  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: "選んだ予定の .ics を保存" }).click();
  const file = await download;
  expect(await readFile(await file.path(), "utf8")).toContain(
    "DTSTART:20261206T080000Z",
  );
  expect(reads).toHaveLength(0);

  await panel
    .getByLabel("ウェブ用 OAuth クライアント ID")
    .fill("123456-test.apps.googleusercontent.com");
  await panel.getByLabel("登録先のカレンダー ID").fill("primary");
  await panel.getByRole("button", { name: "カレンダー設定を保存" }).click();
  await panel.getByRole("button", { name: "Google 接続を準備" }).click();
  await panel
    .getByRole("button", { name: "この週の予定の時間帯を取得" })
    .click();
  await expect(panel.getByText(/時間を取得済み/)).toBeVisible();
  expect(reads).toHaveLength(1);
  expect(reads[0].items).toEqual([{ id: "primary" }]);
  await expect(
    page.locator('.calendar-busy[title="18:00–18:30 予定あり"]'),
  ).toHaveCount(1);

  await selected.check();
  await expect(panel.getByText(/登録先は.+メインカレンダーです/)).toBeVisible();
  const send = panel.getByRole("button", {
    name: "選んだ予定を Google に登録",
  });
  await send.click();
  await expect(panel.locator("output")).toContainText("新規登録 1件");
  await send.click();
  await expect(panel.locator("output")).toContainText("登録済み 1件");
  expect(events.size).toBe(1);
  expect([...events.values()][0]).toMatchObject({
    summary: "物理の復習",
    transparency: "transparent",
    start: { dateTime: "2026-12-06T08:00:00.000Z", timeZone: "Asia/Tokyo" },
  });
});
