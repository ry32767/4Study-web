import {
  calendarStep,
  latestRecords,
  minuteLabel,
  minuteRanges,
  minutesPerDay,
  paintRange,
  studySlots,
} from "./planner.js";

const painted = (ranges, start) =>
  ranges.some(
    (range) => range.start < start + calendarStep && start < range.end,
  );
const timeRange = ({ start, end }) =>
  `${minuteLabel(start)}–${minuteLabel(end)}`;
const pos = ({ start, end }) =>
  `--time-start:${(100 * start) / minutesPerDay}%;--time-height:${(100 * (end - start)) / minutesPerDay}%`;
const steps = Array.from(
  { length: minutesPerDay / calendarStep },
  (_, index) => index * calendarStep,
);

export function calendarDays(plan, context, store, { draft } = {}) {
  const daily = new Map(
    latestRecords(store.data.study_records, "plan")
      .filter((row) => row.payload.period === "day")
      .map((row) => [row.payload.start, row.payload]),
  );
  return context.days.map((day) => {
    const confirmed = draft ? null : daily.get(day);
    const items =
      confirmed?.items ?? plan.items.filter((item) => item.day === day);
    const slots = studySlots(items, context.windows[day]);
    return {
      day,
      confirmed: Boolean(confirmed || (context.saved && !draft)),
      availability: context.availability[day],
      busy: context.occupied[day],
      items: items.map((item, index) => ({
        ...item,
        slot: slots[index] ? minuteRanges([slots[index]], day)[0] : null,
      })),
    };
  });
}

export function renderWeekCalendar(
  plan,
  context,
  state,
  { esc, dateText },
  options,
) {
  const days = calendarDays(plan, context, state.store, options);
  const firstBlock = days.find(
    ({ availability, items }) =>
      availability.length || items.some(({ slot }) => slot),
  );
  const firstSlot = firstBlock
    ? Math.min(
        ...firstBlock.availability.map(({ start }) => start),
        ...firstBlock.items.flatMap(({ slot }) => (slot ? [slot.start] : [])),
      )
    : Infinity;
  const scrollStart = Number.isFinite(firstSlot)
    ? Math.max(0, firstSlot - 60)
    : 0;
  const selected = days.find(({ day }) => day >= context.today)?.day;
  const hasChanges = days.some(({ day }) => state.weekPaint?.has(day));
  const editable = Boolean(selected);
  const bar = (range, type, name) =>
    `<span class="calendar-block calendar-${type}" style="${pos(range)}" aria-hidden="true" ${name ? `title="${esc(name)}"` : ""}>${name && range.end - range.start >= 30 ? esc(name) : ""}</span>`;
  const entryId = (day, index) => `calendar-entry-${day}-${index}`;
  const studyBar = (day, { title, minutes, slot }, index) => {
    if (!slot) return "";
    const label = `${timeRange(slot)} ${title} ${minutes}分`;
    return `<a class="calendar-block calendar-study" style="${pos(slot)}" href="#${entryId(day, index)}" aria-label="${esc(label)}" title="${esc(label)}">${slot.end - slot.start >= 30 ? `<span>${timeRange(slot)}</span><strong>${esc(title)}</strong>` : ""}</a>`;
  };
  const header = days
    .map(
      ({ day }) =>
        `<div class="calendar-date" ${day === context.today ? 'aria-current="date"' : ""}>${dateText(day)}<small>${day >= context.today ? `${context.configured[day] ? "枠" : "仮"} ${context.budgets[day]}分` : ""}</small></div>`,
    )
    .join("");
  const axis = `<div class="calendar-hours" aria-hidden="true">${steps
    .filter((min) => min % 60 === 0)
    .map((min) => `<span>${minuteLabel(min)}</span>`)
    .join("")}<span class="calendar-midnight">24:00</span></div>`;
  const columns = days
    .map(({ day, busy, availability, items }) => {
      const ranges = state.weekPaint?.get(day)?.ranges ?? availability;
      const cells =
        day < context.today
          ? ""
          : steps
              .map(
                (min) =>
                  `<button type="button" tabindex="${day === selected && min === 17 * 60 ? "0" : "-1"}" class="calendar-cell" data-minute="${min}" aria-label="${dateText(day)} ${minuteLabel(min)}–${minuteLabel(min + calendarStep)}" aria-pressed="${painted(ranges, min)}"></button>`,
              )
              .join("");
      return `<div class="calendar-lane" data-day="${day}" data-initial="${esc(JSON.stringify(availability))}">${cells}<div class="calendar-availability">${ranges.map((range) => bar(range, "available")).join("")}</div>${busy.map((range) => bar(range, "busy", `${timeRange(range)} 予定あり`)).join("")}${items
        .map((item, index) => studyBar(day, item, index))
        .join("")}</div>`;
    })
    .join("");
  const listed = days.filter(({ items, busy }) => items.length || busy.length);
  return `<div class="week-calendar" data-week-calendar>
    <div class="calendar-controls"><div class="actions"><button data-action="calendar-jump" data-direction="prev" data-offset="${context.offset - 1}">前の週</button><button data-action="calendar-jump" data-direction="current" data-offset="0">今週へ</button><button data-action="calendar-jump" data-direction="next" data-offset="${context.offset + 1}">次の週</button></div>
    ${editable ? `<button type="button" data-calendar-edit aria-pressed="false">学習枠を塗る</button>` : ""}</div><p class="meta" data-calendar-unsaved ${hasChanges ? "" : "hidden"}>保存前の変更があります。</p>
    <div class="calendar-legend"><span class="calendar-available">学習できる時間</span><span class="calendar-busy">予定あり</span><span class="calendar-study">学習計画</span></div>
    <form class="calendar-paint-tools" data-work="week-availability" data-key="${context.start}" hidden>
      <p class="meta">日付の列をドラッグして30分単位で塗ります。キーボードでは矢印キーで移動し、Enterかスペースで塗れます。</p><div class="actions"><label><input type="radio" name="brush" value="paint" checked>塗る</label><label><input type="radio" name="brush" value="erase">消す</label><button type="submit" class="primary" ${hasChanges ? "" : "disabled"}>学習枠を保存</button><button type="button" data-calendar-reset ${hasChanges ? "" : "disabled"}>変更を戻す</button></div><output aria-live="polite"></output><p class="error" role="alert"></p>
    </form>
    <p class="calendar-scroll-hint meta">横にスクロールするとほかの曜日が見えます。</p>
    <div class="calendar-scroll" role="region" aria-label="週間時間割。横と縦にスクロールできます" tabindex="0" data-start-minute="${scrollStart}" data-start-day="${firstBlock?.day ?? selected ?? context.start}"><div class="calendar-grid"><div class="calendar-corner">時刻</div>${header}${axis}${columns}</div></div>
    ${listed.length ? `<details class="calendar-event-list"><summary>予定と学習計画の一覧</summary>${listed.map(({ day, busy, items }) => `<section class="calendar-event-day"><h3>${dateText(day)}</h3><ul>${busy.map((range) => `<li>${timeRange(range)} · 予定あり</li>`).join("")}${items.map(({ slot, title, minutes }, index) => `<li id="${entryId(day, index)}">${slot ? timeRange(slot) : "時刻未割当"} · ${esc(title)} ${esc(minutes)}分</li>`).join("")}</ul></section>`).join("")}</details>` : ""}
  </div>`;
}

export function bindWeekCalendar(root, state) {
  const calendar = root.querySelector("[data-week-calendar]");
  if (!calendar) return;
  const lanes = [...calendar.querySelectorAll(".calendar-lane")];
  const scroll = calendar.querySelector(".calendar-scroll");
  const scrollState = (state.calendarScroll ??= new Map());
  const scrollKey = `${state.tab}:${lanes[0].dataset.day}`;
  const last = scrollState.get(scrollKey);
  const height = lanes[0].offsetHeight;
  scroll.scrollTop =
    last?.top ?? (Number(scroll.dataset.startMinute) / minutesPerDay) * height;
  const firstLane = lanes.find(
    (lane) => lane.dataset.day === scroll.dataset.startDay,
  );
  const left =
    firstLane.getBoundingClientRect().left -
    scroll.getBoundingClientRect().left -
    calendar.querySelector(".calendar-hours").offsetWidth;
  scroll.scrollLeft = last?.left ?? Math.max(0, left);
  const form = calendar.querySelector("[data-work=week-availability]");
  scroll.addEventListener("scroll", () =>
    scrollState.set(scrollKey, {
      top: scroll.scrollTop,
      left: scroll.scrollLeft,
    }),
  );
  const edit = calendar.querySelector("[data-calendar-edit]");
  if (!edit) return;
  const drafts = (state.weekPaint ??= new Map());
  let drag;
  const paint = (ranges, from, to = from) =>
    paintRange(
      ranges,
      Math.min(from, to),
      Math.max(from, to) + calendarStep,
      form.elements.brush.value === "erase",
    );
  const initial = (lane) => JSON.parse(lane.dataset.initial);
  const current = (lane) =>
    drafts.get(lane.dataset.day)?.ranges ?? initial(lane);
  function show(lane, ranges) {
    lane
      .querySelectorAll(".calendar-cell")
      .forEach((cell) =>
        cell.setAttribute(
          "aria-pressed",
          painted(ranges, Number(cell.dataset.minute)),
        ),
      );
    lane.querySelector(".calendar-availability").replaceChildren(
      ...ranges.map((range) => {
        const element = document.createElement("span");
        element.className = "calendar-block calendar-available";
        element.style.cssText = pos(range);
        return element;
      }),
    );
  }

  function updateControls(message) {
    const changed = lanes.filter((lane) => drafts.has(lane.dataset.day));
    form.querySelector("button[type=submit]").disabled = changed.length === 0;
    form.querySelector("[data-calendar-reset]").disabled = changed.length === 0;
    calendar.querySelector("[data-calendar-unsaved]").hidden =
      changed.length === 0;
    form.querySelector("output").textContent =
      message || (changed.length ? `未保存 ${changed.length}日分` : "");
  }

  function commit(lane, ranges) {
    const day = lane.dataset.day;
    const saved = initial(lane);
    if (JSON.stringify(saved) === JSON.stringify(ranges)) drafts.delete(day);
    else
      drafts.set(day, {
        ranges,
        base:
          drafts.get(day)?.base ??
          latestRecords(state.store.data.study_records, "calendar").find(
            (row) => row.record_key === day,
          )?.revision ??
          0,
      });
    show(lane, ranges);
    updateControls(
      `${day.slice(5).replace("-", "/")} ${ranges.reduce((sum, range) => sum + range.end - range.start, 0)}分。${drafts.has(day) ? "保存前の変更があります。" : "変更なし。"}`,
    );
  }

  function focus(cell, preventScroll = false) {
    calendar
      .querySelector('.calendar-cell[tabindex="0"]')
      ?.setAttribute("tabindex", "-1");
    cell.tabIndex = 0;
    cell.focus({ preventScroll });
  }

  edit.addEventListener("click", () => {
    const editing = edit.getAttribute("aria-pressed") === "false";
    edit.setAttribute("aria-pressed", String(editing));
    calendar.classList.toggle("is-editing", editing);
    form.hidden = !editing;
    calendar
      .querySelectorAll("a.calendar-study")
      .forEach((anchor) => (anchor.tabIndex = editing ? -1 : 0));
    const target = calendar.querySelector('.calendar-cell[tabindex="0"]');
    if (editing && target) {
      const left =
        scroll.getBoundingClientRect().left +
        calendar.querySelector(".calendar-hours").offsetWidth;
      const lane =
        lanes.find(
          (lane) =>
            lane.querySelector(".calendar-cell") &&
            lane.getBoundingClientRect().right > left + 20,
        ) ?? target.closest(".calendar-lane");
      const closeToViewport = Math.min(
        1410,
        (Math.floor((scroll.scrollTop / height) * steps.length) + 2) *
          calendarStep,
      );
      const cell = lane.querySelector(
        `[data-minute="${scroll.scrollTop ? closeToViewport : 1020}"]`,
      );
      if (!scroll.scrollTop)
        scroll.scrollTop = Math.max(
          0,
          target.offsetTop - scroll.clientHeight / 2,
        );
      focus(cell ?? target, true);
    }
  });
  calendar
    .querySelector("[data-calendar-reset]")
    .addEventListener("click", () => {
      for (const lane of lanes) {
        drafts.delete(lane.dataset.day);
        show(lane, initial(lane));
      }
      updateControls("保存済みの学習枠に戻しました。");
      edit.focus();
    });
  calendar.addEventListener("keydown", (event) => {
    const cell = event.target.closest(".calendar-cell");
    if (
      !cell ||
      !Object.hasOwn(
        { ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1 },
        event.key,
      )
    )
      return;
    event.preventDefault();
    const lane = cell.closest(".calendar-lane");
    const col =
      lanes.indexOf(lane) + ({ ArrowLeft: -1, ArrowRight: 1 }[event.key] || 0);
    const minute =
      Number(cell.dataset.minute) +
      ({ ArrowUp: -calendarStep, ArrowDown: calendarStep }[event.key] || 0);
    const next = lanes[col]?.querySelector(`[data-minute="${minute}"]`);
    if (next) focus(next);
  });
  calendar.addEventListener("click", (event) => {
    const cell = event.target.closest(".calendar-cell");
    if (!cell || event.detail || form.hidden) return;
    const lane = cell.closest(".calendar-lane");
    commit(lane, paint(current(lane), Number(cell.dataset.minute)));
  });
  scroll.addEventListener("pointerdown", (event) => {
    const cell = event.target.closest(".calendar-cell");
    if (!cell || event.button !== 0 || form.hidden || drag) return;
    const lane = cell.closest(".calendar-lane");
    const anchor = Number(cell.dataset.minute);
    drag = {
      id: event.pointerId,
      lane,
      anchor,
      ranges: current(lane),
      next: anchor,
    };
    event.preventDefault();
    cell.setPointerCapture(event.pointerId);
    show(lane, paint(drag.ranges, anchor));
  });
  scroll.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    const { top, height } = drag.lane.getBoundingClientRect();
    const offset = Math.floor(((event.clientY - top) * steps.length) / height);
    drag.next = steps[Math.min(steps.length - 1, Math.max(0, offset))];
    show(drag.lane, paint(drag.ranges, drag.anchor, drag.next));
  });
  scroll.addEventListener("pointerup", (event) => {
    if (drag?.id !== event.pointerId) return;
    commit(drag.lane, paint(drag.ranges, drag.anchor, drag.next));
    drag = null;
  });
  scroll.addEventListener("pointercancel", (event) => {
    if (drag?.id !== event.pointerId) return;
    show(drag.lane, drag.ranges);
    drag = null;
  });
  updateControls();
}
