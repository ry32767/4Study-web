import {
  FREE_BUSY_SCOPE,
  STUDY_EVENTS_SCOPE,
  calendarSettings,
  mergeCalendarBusy,
  readCalendarBusy,
  studyCalendarEvents,
  studyCalendarFile,
  writeStudyCalendarEvents,
} from "./google-calendar.js";
import { latestRecords } from "./planner.js";

const profileKey = "google-calendar";
const busyKey = "google-calendar-busy";
const browserClientId = import.meta.env?.VITE_GOOGLE_CALENDAR_CLIENT_ID || "";
const connections = new WeakMap();
const oauth = () => globalThis.google?.accounts?.oauth2;
let scriptTask;

function getConnection(store) {
  let connection = connections.get(store);
  if (!connection) {
    connection = {
      settings: store.privateValue(profileKey, null) ?? {
        clientId: browserClientId,
        calendars: ["primary"],
        target: "",
      },
      tokens: new Map(),
      expanded: false,
    };
    connections.set(store, connection);
  }
  return connection;
}

function loadGoogleAuthorization() {
  if (oauth()) return Promise.resolve();
  scriptTask ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    const unavailable = () => {
      script.remove();
      reject(
        new Error(
          "Google の接続画面を準備できませんでした。通信を確認してください。",
        ),
      );
    };
    const timer = setTimeout(unavailable, 12000);
    script.onload = () => {
      clearTimeout(timer);
      if (oauth()) resolve();
      else unavailable();
    };
    script.onerror = () => {
      clearTimeout(timer);
      unavailable();
    };
    document.head.append(script);
  }).catch((error) => {
    scriptTask = null;
    throw error;
  });
  return scriptTask;
}

function calendarToken(connection, scope) {
  const prior = connection.tokens.get(scope);
  if (prior && prior.expires - Date.now() > 30000)
    return Promise.resolve(prior.token);
  const auth = oauth();
  if (!auth) throw new Error("先に Google 接続を準備してください。");
  return new Promise((resolve, reject) => {
    let finished = false;
    const timeout = setTimeout(
      () =>
        fail("Google の許可を確認できませんでした。もう一度接続してください。"),
      120000,
    );
    const finish = () => {
      if (finished) return false;
      finished = true;
      clearTimeout(timeout);
      return true;
    };
    const fail = (message) => {
      if (finish()) reject(new Error(message));
    };
    try {
      const client = auth.initTokenClient({
        client_id: connection.settings.clientId,
        scope,
        include_granted_scopes: false,
        callback: (response) => {
          if (
            !response.access_token ||
            !auth.hasGrantedAllScopes(response, scope)
          ) {
            fail(
              "Google カレンダーへの許可が必要です。接続設定とアカウントの許可を確認してください。",
            );
            return;
          }
          if (!finish()) return;
          const expires = Date.now() + Number(response.expires_in) * 1000;
          connection.tokens.set(scope, {
            token: response.access_token,
            expires,
          });
          resolve(response.access_token);
        },
        error_callback: () =>
          fail(
            "Google の許可画面が開けなかったか閉じられました。ポップアップを許可して再試行してください。",
          ),
      });
      client.requestAccessToken({ prompt: "select_account" });
    } catch {
      fail("Google の接続設定を確認してください。");
    }
  });
}

function calendarData(store) {
  const rows = latestRecords(store.data.study_records, "calendar");
  return {
    desktop: rows.find((row) => row.record_key === "busy"),
    browser: rows.filter((row) => row.record_key.startsWith(busyKey + ":")),
  };
}

export function googleCalendarBusy(store) {
  const { desktop, browser } = calendarData(store);
  return mergeCalendarBusy([
    ...(desktop?.payload.busy ?? []),
    ...browser.flatMap((row) => row.payload.busy ?? []),
  ]);
}

const clock = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function googleCalendarPanel(state, { esc, start, items }) {
  const connection = getConnection(state.store);
  connection.week = start;
  connection.items = items;
  const { clientId, calendars, target } = connection.settings;
  const { desktop, browser } = calendarData(state.store);
  const acquired = browser.find((row) => row.payload.week === start)?.payload
    .fetchedAt;
  const browserStatus = acquired
    ? `Google の予定に重なる時間を取得済み（${new Date(acquired).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}）`
    : clientId
      ? "ブラウザからこの週の時間帯を取得できます。"
      : "Google と直接連携するにはウェブ用クライアント ID を設定します。";
  const providerReady = Boolean(clientId && oauth());
  const controls = clientId
    ? providerReady
      ? '<form data-calendar="read"><button type="submit">この週の予定の時間帯を取得</button><p class="error" role="alert"></p></form>'
      : '<form data-calendar="prepare"><button type="submit">Google 接続を準備</button><p class="error" role="alert"></p></form>'
    : "";
  const destination =
    target === "primary"
      ? "登録先は Google の登録許可で選んだアカウントのメインカレンダーです。"
      : target
        ? `登録先のカレンダー ID ${esc(target)}`
        : "直接登録する場合は接続設定で登録先のカレンダーを指定してください。";
  return `<details class="panel" data-google-calendar ${connection.expanded ? "open" : ""}>
    <summary>Google カレンダー</summary>
    <div class="stack">
      <p class="muted">${esc(browserStatus)} 予定の名前や本文は取得しません。${desktop ? " Windows で取得済みの時間帯も使用しています。" : ""}</p>
      ${controls}
      <details class="stack" ${clientId ? "" : "open"}><summary>接続設定</summary>
        <form class="stack" data-calendar="settings">
          <label>ウェブ用 OAuth クライアント ID<input name="clientId" value="${esc(clientId)}" autocomplete="off" maxlength="254" placeholder="…apps.googleusercontent.com"></label>
          <label>読み取るカレンダー ID（1行に1つ）<textarea name="readCalendars" rows="2" maxlength="13000" spellcheck="false">${esc(calendars.join("\n"))}</textarea></label>
          <label>登録先のカレンダー ID<input name="writeCalendar" value="${esc(target)}" autocomplete="off" maxlength="254" spellcheck="false" placeholder="primary またはカレンダー ID"></label>
          <p class="muted">自分のメインカレンダーは primary を指定します。別のカレンダーは Google カレンダーの「設定と共有 → カレンダーの統合」で ID を確認できます。端末内に設定を保存します。</p>
          <button type="submit">カレンダー設定を保存</button><p class="error" role="alert"></p>
        </form>
        <p><a href="https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid?hl=ja" target="_blank" rel="noopener noreferrer">Google の接続設定手順</a></p>
        ${connection.tokens.size ? '<form data-calendar="clear"><button type="submit">この画面の Google 接続を解除</button><p class="error" role="alert"></p></form>' : ""}
      </details>
      <section class="stack">
        <h3>学習枠をカレンダーに登録</h3>
        ${
          items.length
            ? `<form class="stack" data-calendar="export" data-week="${esc(start)}">
          <p class="muted">登録する学習枠を選んでください。Google に送る内容は学習名と開始・終了日時です。<br>${destination}</p>
          ${items.map((item, index) => `<label class="check"><input type="checkbox" name="slot" value="${index}">${esc(item.day)} ${clock(item.start)}–${clock(item.end)}　${esc(item.title)}</label>`).join("")}
          <div class="actions">${providerReady && target ? '<button class="primary" type="submit" name="format" value="google">選んだ予定を Google に登録</button>' : ""}
            <button type="submit" name="format" value="ical">選んだ予定の .ics を保存</button>
          </div>
          <p class="muted">ファイルは Google カレンダーの「設定 → インポート/エクスポート」から取り込み先のカレンダーを選べます。</p>
          <p class="error" role="alert"></p><output role="status"></output>
        </form>`
            : '<p class="muted">開始時刻と終了時刻が決まった学習枠をここから登録できます。</p>'
        }
      </section>
    </div>
  </details>`;
}

function downloadCalendar(text, week) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([text], { type: "text/calendar;charset=utf-8" }),
  );
  link.download = `4Study-${week}.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export async function applyGoogleCalendar(
  form,
  data,
  submitter,
  state,
  { render, notice },
) {
  const store = state.store;
  const connection = getConnection(store);
  const active = () => state.store === store;
  connection.expanded = true;
  form.querySelector("[role=alert]").textContent = "";
  switch (form.dataset.calendar) {
    case "settings": {
      const settings = calendarSettings(
        data.get("clientId"),
        data.get("readCalendars"),
        data.get("writeCalendar"),
      );
      store.write(profileKey, settings);
      connection.settings = settings;
      connection.tokens.clear();
      await render();
      notice("カレンダー設定を保存しました。");
      break;
    }
    case "prepare":
      await loadGoogleAuthorization();
      if (active()) await render();
      break;
    case "clear":
      connection.tokens.clear();
      await render();
      notice("ブラウザでの Google 接続を終了しました。");
      break;
    case "read": {
      const week = connection.week;
      try {
        const token = await calendarToken(connection, FREE_BUSY_SCOPE);
        if (!active()) return;
        const payload = await readCalendarBusy(
          token,
          connection.settings.calendars,
          week,
        );
        if (!active()) return;
        await store.saveStudy("calendar", `${busyKey}:${week}`, {
          week,
          ...payload,
        });
        if (!active()) return;
        await render();
        notice("Google カレンダーの時間帯を取得しました。");
      } catch (error) {
        if (error.status === 401) connection.tokens.delete(FREE_BUSY_SCOPE);
        throw error;
      }
      break;
    }
    case "export": {
      if (form.dataset.week !== connection.week)
        throw new Error("表示中の週を確認して選び直してください。");
      const items = [...new Set(data.getAll("slot"))].map(
        (index) => connection.items[Number(index)],
      );
      if (!items.length || items.some((item) => !item))
        throw new Error("登録する学習枠を選んでください。");
      if (submitter?.value === "google") {
        const { target } = connection.settings;
        if (!target) throw new Error("登録先のカレンダーを設定してください。");
        // The OAuth popup must start before work that could consume the user gesture.
        const token = await calendarToken(connection, STUDY_EVENTS_SCOPE);
        if (!active()) return;
        const events = await studyCalendarEvents(items, store.owner);
        const results = await writeStudyCalendarEvents(
          token,
          target,
          events,
          undefined,
          active,
        );
        if (!active()) return;
        const created = results.filter(
          ({ status }) => status === "created",
        ).length;
        const already = results.filter(
          ({ status }) => status === "already",
        ).length;
        const failed = results.filter(({ status }) => status === "failed");
        form.querySelector("output").textContent =
          `新規登録 ${created}件 ・ 登録済み ${already}件 ・ 登録を確認できていない予定 ${events.length - created - already}件`;
        if (failed.some(({ code }) => code === 401))
          connection.tokens.delete(STUDY_EVENTS_SCOPE);
        if (failed.length)
          throw new Error(
            failed
              .map(({ event, message }) => `${event.summary} — ${message}`)
              .join("\n"),
          );
      } else {
        const events = await studyCalendarEvents(items, store.owner);
        if (active())
          downloadCalendar(studyCalendarFile(events), connection.week);
      }
      break;
    }
  }
}
