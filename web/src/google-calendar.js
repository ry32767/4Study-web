import { shiftDay } from "./planner.js";

const api = "https://www.googleapis.com/calendar/v3";
export const GOOGLE_TIME_ZONE = "Asia/Tokyo";
export const FREE_BUSY_SCOPE =
  "https://www.googleapis.com/auth/calendar.freebusy";
export const STUDY_EVENTS_SCOPE =
  "https://www.googleapis.com/auth/calendar.events.owned";

class CalendarRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function calendarSettings(clientId, readCalendars, writeCalendar) {
  const id = clientId.trim();
  if (id && !/^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(id))
    throw new Error(
      "ウェブアプリ用の OAuth クライアント ID を入力してください。",
    );
  const calendars = [
    ...new Set(
      readCalendars
        .trim()
        .split(/[\s,、]+/u)
        .filter(Boolean),
    ),
  ];
  const target = writeCalendar.trim();
  const valid = (value) =>
    /^(primary|[^\s/@]+@[^\s/@]+)$/u.test(value) && value.length <= 254;
  if (calendars.length > 50 || calendars.some((entry) => !valid(entry)))
    throw new Error("読み取るカレンダー ID を50件以内で入力してください。");
  if (target && !valid(target))
    throw new Error(
      "登録先には primary またはカレンダー ID を入力してください。",
    );
  return {
    clientId: id,
    calendars: calendars.length ? calendars : ["primary"],
    target,
  };
}

function calendarDate(day) {
  const midnight = new Date(`${day}T00:00:00Z`);
  if (
    !Number.isFinite(+midnight) ||
    midnight.toISOString().slice(0, 10) !== day
  )
    throw new Error("予定の日付を確認してください。");
  return day;
}

function calendarTime(day, minutes = 0) {
  return new Date(
    Date.parse(`${calendarDate(day)}T00:00:00+09:00`) + minutes * 60000,
  ).toISOString();
}

async function request(
  path,
  token,
  { method = "GET", body, fetcher = fetch } = {},
) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetcher(api + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    });
  } catch {
    throw new CalendarRequestError(
      0,
      "Google カレンダーに接続できません。通信を確認して再試行してください。",
    );
  }
  if (!response.ok) {
    const messages = {
      401: "Google の許可が切れました。もう一度接続してください。",
      403: "Google の許可とカレンダーの共有設定を確認してください。",
      404: "指定したカレンダーが見つかりません。",
      429: "Google の利用上限に達しました。時間をおいて再試行してください。",
    };
    throw new CalendarRequestError(
      response.status,
      messages[response.status] ||
        "Google カレンダーの処理に失敗しました。時間をおいて再試行してください。",
    );
  }
  try {
    return await response.json();
  } catch {
    throw new CalendarRequestError(
      0,
      "Google カレンダーの応答を読み取れませんでした。",
    );
  }
}

export function mergeCalendarBusy(intervals, timeMin, timeMax) {
  const start = timeMin ? Date.parse(timeMin) : -Infinity;
  const end = timeMax ? Date.parse(timeMax) : Infinity;
  const blocks = intervals
    .map((interval) => [
      Math.max(start, Date.parse(interval?.start)),
      Math.min(end, Date.parse(interval?.end)),
    ])
    .filter(
      ([from, to]) => Number.isFinite(from) && Number.isFinite(to) && from < to,
    )
    .sort(([a], [b]) => a - b);
  const merged = [];
  for (const [from, to] of blocks) {
    const prior = merged.at(-1);
    if (prior && from <= prior[1]) prior[1] = Math.max(prior[1], to);
    else merged.push([from, to]);
  }
  return merged.map(([from, to]) => ({
    start: new Date(from).toISOString(),
    end: new Date(to).toISOString(),
  }));
}

export async function readCalendarBusy(token, calendars, start, fetcher) {
  const timeMin = calendarTime(start);
  const timeMax = calendarTime(shiftDay(start, 7));
  const payload = await request("/freeBusy", token, {
    method: "POST",
    body: {
      timeMin,
      timeMax,
      timeZone: GOOGLE_TIME_ZONE,
      items: calendars.map((id) => ({ id })),
    },
    fetcher,
  });
  const intervals = calendars.map((id) => payload?.calendars?.[id]);
  if (
    intervals.some(
      (entry) => entry?.errors?.length || !Array.isArray(entry?.busy),
    )
  )
    throw new Error(
      "一部のカレンダーを取得できませんでした。ID と閲覧権限を確認してください。",
    );
  return {
    timeMin,
    timeMax,
    fetchedAt: new Date().toISOString(),
    busy: mergeCalendarBusy(
      intervals.flatMap((entry) => entry.busy),
      timeMin,
      timeMax,
    ),
  };
}

export async function studyCalendarEvents(items, owner) {
  const events = [];
  const unique = new Set();
  for (const { id, title, day, start, end } of items) {
    if (
      typeof id !== "string" ||
      !id.trim() ||
      typeof title !== "string" ||
      !title.trim() ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end > 1440 ||
      start >= end
    )
      throw new Error("登録する学習枠の日時を確認してください。");
    const key = JSON.stringify([owner, id, day]);
    if (unique.has(key)) throw new Error("同じ学習枠を複数選択しています。");
    unique.add(key);
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(key),
    );
    const eventId =
      "4st" +
      [...new Uint8Array(digest)]
        .map((n) => n.toString(16).padStart(2, "0"))
        .join("");
    events.push({
      id: eventId,
      summary: title.trim(),
      start: { dateTime: calendarTime(day, start), timeZone: GOOGLE_TIME_ZONE },
      end: { dateTime: calendarTime(day, end), timeZone: GOOGLE_TIME_ZONE },
      visibility: "private",
      transparency: "transparent",
      reminders: { useDefault: false },
      extendedProperties: { private: { fourStudyId: eventId } },
    });
  }
  return events;
}

async function writeEvent(path, token, event, fetcher) {
  try {
    await request(path + "?fields=id", token, {
      method: "POST",
      body: event,
      fetcher,
    });
    return "created";
  } catch (error) {
    if (error.status !== 409) throw error;
    let existing;
    try {
      existing = await request(
        `${path}/${event.id}?fields=id,status,summary,start,end,extendedProperties`,
        token,
        { fetcher },
      );
    } catch (lookup) {
      if (lookup.status !== 404) throw lookup;
      throw new Error(
        "同じ ID の予定が Google にあります。時間をおいて再送するか、登録先のカレンダーを確認してください。",
      );
    }
    if (
      existing?.extendedProperties?.private?.fourStudyId !== event.id ||
      existing.status === "cancelled"
    )
      throw new Error(
        "同じ ID の予定が Google にあります。新しい予定を作成する前に、登録先のカレンダーを確認してください。",
      );
    if (
      existing.summary === event.summary &&
      Date.parse(existing.start?.dateTime) ===
        Date.parse(event.start.dateTime) &&
      Date.parse(existing.end?.dateTime) === Date.parse(event.end.dateTime)
    )
      return "already";
    throw new Error(
      "Google カレンダーにあるこの学習枠の日時または名前が異なります。変更するときは Google カレンダーで予定を編集してください。",
    );
  }
}

export async function writeStudyCalendarEvents(
  token,
  target,
  events,
  fetcher,
  shouldContinue = () => true,
) {
  const path = `/calendars/${encodeURIComponent(target)}/events`;
  const results = [];
  for (const event of events) {
    if (!shouldContinue()) break;
    try {
      const status = await writeEvent(path, token, event, fetcher);
      results.push({ event, status });
    } catch (error) {
      results.push({
        event,
        status: "failed",
        message: error.message,
        code: error.status,
      });
      if (error instanceof CalendarRequestError) break;
    }
  }
  return results;
}

const icsTime = (value) => value.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
const icsText = (value) =>
  value
    .replaceAll("\\", "\\\\")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/[,;]/g, "\\$&");

function foldLine(line) {
  const encoder = new TextEncoder();
  let size = 0;
  let output = "";
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      output += "\r\n ";
      size = 1;
    }
    output += char;
    size += bytes;
  }
  return output;
}

export function studyCalendarFile(events, now = new Date()) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//4Study//Study plans//JA",
    ...events.flatMap((event) => [
      "BEGIN:VEVENT",
      `UID:${event.id}@4study.local`,
      `DTSTAMP:${icsTime(now.toISOString())}`,
      `DTSTART:${icsTime(event.start.dateTime)}`,
      `DTEND:${icsTime(event.end.dateTime)}`,
      `SUMMARY:${icsText(event.summary)}`,
      "CLASS:PRIVATE",
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ]
    .map(foldLine)
    .join("\r\n");
}
