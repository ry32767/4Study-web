import assert from "node:assert/strict";
import test from "node:test";
import {
  calendarSettings,
  readCalendarBusy,
  studyCalendarEvents,
  studyCalendarFile,
  writeStudyCalendarEvents,
} from "../src/google-calendar.js";

const week = "2026-12-06";
const owner = "synthetic-user";
const title = "国語、文学;復習".repeat(9);
const slot = { id: "test-1", title, day: week, start: 30, end: 75 };

test("Calendar settings accept a public web client ID, selected calendar IDs and a separate write destination", () => {
  assert.deepEqual(calendarSettings("", "", ""), {
    clientId: "",
    calendars: ["primary"],
    target: "",
  });
  const id = "123456-test.apps.googleusercontent.com";
  assert.deepEqual(
    calendarSettings(
      id,
      "primary\nprimary, other@example.com",
      "study@example.com",
    ),
    {
      clientId: id,
      calendars: ["primary", "other@example.com"],
      target: "study@example.com",
    },
  );
  assert.throws(() => calendarSettings("client-secret-do-not-use", "", ""));
  assert.throws(() => calendarSettings(id, "https://example.com/calendar", ""));
  assert.equal(calendarSettings(id, "", "primary").target, "primary");
  assert.throws(() => calendarSettings(id, "", "calendar with spaces"));
});

test("FreeBusy uses the Japanese week, joins selected intervals and rejects partial results", async () => {
  const reply = await readCalendarBusy(
    "synthetic-token",
    ["primary", "another@example.com"],
    week,
    async (url, options) => {
      assert.equal(url, "https://www.googleapis.com/calendar/v3/freeBusy");
      assert.equal(options.headers.Authorization, "Bearer synthetic-token");
      assert.deepEqual(JSON.parse(options.body), {
        timeMin: "2026-12-05T15:00:00.000Z",
        timeMax: "2026-12-12T15:00:00.000Z",
        timeZone: "Asia/Tokyo",
        items: [{ id: "primary" }, { id: "another@example.com" }],
      });
      return Response.json({
        calendars: {
          primary: {
            busy: [
              {
                start: "2026-12-05T23:55:00+09:00",
                end: "2026-12-06T01:00:00+09:00",
              },
            ],
          },
          "another@example.com": {
            busy: [
              {
                start: "2026-12-06T00:45:00+09:00",
                end: "2026-12-06T02:00:00+09:00",
              },
            ],
          },
        },
      });
    },
  );
  assert.deepEqual(reply.busy, [
    { start: "2026-12-05T15:00:00.000Z", end: "2026-12-05T17:00:00.000Z" },
  ]);
  await assert.rejects(
    readCalendarBusy("synthetic-token", ["primary"], week, async () =>
      Response.json({
        calendars: { primary: { errors: [{ reason: "notFound" }] } },
      }),
    ),
    /一部のカレンダー/,
  );
});

test("Retry confirms an existing 4Study event and reports calendar-side edits", async () => {
  const [event] = await studyCalendarEvents([slot], owner);
  const [edited] = await studyCalendarEvents([{ ...slot, start: 45 }], owner);
  assert.match(event.id, /^[0-9a-v]{5,1024}$/);
  assert.equal(edited.id, event.id);
  assert.equal(event.start.dateTime, "2026-12-05T15:30:00.000Z");
  assert.deepEqual(event.reminders, { useDefault: false });
  assert.equal(event.transparency, "transparent");
  const recorded = new Map();
  const fetcher = async (url, options) => {
    assert.match(url, /\/calendars\/study%40example\.com\/events/);
    if (options.method === "POST") {
      const data = JSON.parse(options.body);
      if (recorded.has(data.id)) return Response.json({}, { status: 409 });
      recorded.set(data.id, data);
      return Response.json({ id: data.id });
    }
    assert.equal(options.method, "GET");
    return Response.json(recorded.get(event.id));
  };
  const send = (entry) =>
    writeStudyCalendarEvents(
      "synthetic-token",
      "study@example.com",
      [entry],
      fetcher,
    );
  assert.equal((await send(event))[0].status, "created");
  assert.equal((await send(event))[0].status, "already");
  const conflict = (await send(edited))[0];
  assert.equal(conflict.status, "failed");
  assert.match(conflict.message, /日時または名前が異なります/);
  assert.equal(recorded.size, 1);
  assert.equal(recorded.get(event.id).start.dateTime, event.start.dateTime);

  const [second] = await studyCalendarEvents(
    [{ ...slot, id: "test-2" }],
    owner,
  );
  const partial = await writeStudyCalendarEvents(
    "synthetic-token",
    "study@example.com",
    [event, second],
    async () => Response.json({}, { status: 401 }),
  );
  assert.deepEqual(
    partial.map(({ status, code }) => [status, code]),
    [["failed", 401]],
  );
});

test("Calendar file exports UTC times and folds UTF-8 schedule titles with stable UIDs", async () => {
  const events = await studyCalendarEvents([slot], owner);
  const ical = studyCalendarFile(events, new Date("2026-12-04T00:00:00Z"));
  assert.match(ical, /DTSTART:20261205T153000Z/);
  assert.match(ical, /DTEND:20261205T161500Z/);
  assert.match(ical, /TRANSP:TRANSPARENT/);
  const unfolded = ical.replaceAll("\r\n ", "");
  assert.match(unfolded, new RegExp(`UID:${events[0].id}@4study.local`));
  assert.match(unfolded, /SUMMARY:国語、文学\\;復習/);
  assert.ok(ical.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  await assert.rejects(studyCalendarEvents([{ ...slot, end: 1441 }], owner));
  await assert.rejects(studyCalendarEvents([slot, slot], owner));
});
