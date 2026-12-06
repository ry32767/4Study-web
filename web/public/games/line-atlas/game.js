(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { width, height, target, score } = atlasGeometry;
  const questions = atlasQuestions;
  const ink = $("ink"),
    dialog = $("dialog");
  const key = "4study.arcade.line-atlas.v1";
  const byId = new Map(questions.map((q) => [q.id, q]));
  let records = {};
  try {
    records = JSON.parse(localStorage.getItem(key)) || {};
  } catch {}
  if (typeof records !== "object" || Array.isArray(records)) records = {};
  if (
    !records.lines ||
    typeof records.lines !== "object" ||
    Array.isArray(records.lines)
  )
    records.lines = {};
  const validScore = (n) => Number.isInteger(n) && n >= 0 && n <= 100;
  const save = () => {
    try {
      localStorage.setItem(key, JSON.stringify(records));
    } catch {}
  };
  let sound = records.sound === true;
  let context;
  let tour = [],
    position = 0,
    practice = null;
  let pointer = null,
    raf = 0,
    livePath = "";
  const active = () => practice || tour[position];
  const pathOf = (points) =>
    points
      .map(([x, y], i) => (i ? "L" : "M") + x.toFixed(2) + " " + y.toFixed(2))
      .join(" ");

  function shuffle(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function round(q, previousFrame) {
    const frame = [...(previousFrame || q.frame)];
    // Vary the framing so the middle of the board is not a memorized answer.
    if (q.axis && !previousFrame) {
      const offset = (Math.random() - 0.5) * 0.39 * frame[2];
      if (q.axis === "lon") frame[0] += offset;
      else frame[1] += offset * 0.6 * Math.cos((frame[1] * Math.PI) / 180);
    }
    return {
      q,
      frame,
      reference: target(q, frame),
      stroke: [],
      hint: false,
      result: null,
    };
  }

  function newTour() {
    const first = shuffle(
      questions.filter((q) =>
        [
          "equator",
          "equator-africa",
          "japan-standard",
          "hundredth-meridian",
          "tropic-capricorn",
        ].includes(q.id),
      ),
    )[0];
    const selected = [first];
    for (const q of shuffle(questions)) {
      if (selected.every((other) => other.category !== q.category))
        selected.push(q);
      if (selected.length === 5) break;
    }
    for (const q of shuffle(questions)) {
      if (selected.length === 5) break;
      if (!selected.includes(q)) selected.push(q);
    }
    tour = selected.map((q) => round(q));
    position = 0;
    practice = null;
  }

  function playTone(value) {
    if (!sound || !context || context.state !== "running") return;
    const start = context.currentTime;
    const notes = atlasRankFor(value).notes;
    notes.forEach((hz, i) => {
      const osc = context.createOscillator(),
        gain = context.createGain();
      const time =
        start + i * 0.1 + (value === 100 && i === notes.length - 1 ? 0.12 : 0);
      osc.type = "triangle";
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.065, time + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
      osc.connect(gain).connect(context.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(time);
      osc.stop(time + 0.19);
    });
  }

  function unlockSound() {
    if (!sound) return;
    try {
      context ||= new AudioContext();
      if (context.state === "suspended") context.resume().catch(() => {});
    } catch {}
  }

  function updateSound() {
    $("sound").setAttribute("aria-pressed", String(sound));
    $("sound").querySelector("i").innerHTML = arcadeIcon(
      sound ? "sound" : "mute",
    );
    $("sound").title = "効果音 " + (sound ? "オン" : "オフ");
  }

  function pins() {
    const r = active();
    $("pins").replaceChildren();
    if (!r.hint || r.result !== null) return;
    for (const [x, y] of [r.reference[0], r.reference.at(-1)]) {
      const dot = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "circle",
      );
      // Rings at a map edge remain visible as semicircles.
      for (const [attr, value] of Object.entries({
        cx: x,
        cy: y,
        r: 9,
        fill: "#fffefa",
        stroke: "#4437a0",
        "stroke-width": 4,
      }))
        dot.setAttribute(attr, value);
      $("pins").append(dot);
    }
  }

  function render() {
    const r = active(),
      q = r.q,
      done = r.result !== null;
    $("mode").textContent = practice ? "フリー練習" : "5問チャレンジ";
    $("counter").textContent = practice
      ? "PRACTICE"
      : String(position + 1).padStart(2, "0") + " / 05";
    const suffix = document.createElement("small");
    suffix.textContent = "を引け！";
    $("question").replaceChildren(q.name, suffix);
    $("task").textContent = q.task + (q.axis ? "。地図の端から端まで。" : "。");
    $("region").textContent = q.region;
    $("map-type").textContent =
      q.category + (q.kind === "guide" ? " · 概略線" : "");
    drawAtlasMap($("basemap"), r.frame);
    $("stroke").setAttribute("d", pathOf(r.stroke));
    $("answer").setAttribute("d", done ? pathOf(r.reference) : "");
    $("guide-band").setAttribute(
      "d",
      done && q.kind === "guide" ? pathOf(r.reference) : "",
    );
    // Draw the dashed reference on top: even a perfect stroke shows both colours.
    ink.classList.toggle("finished", done);
    $("key-answer").hidden = !done;
    $("hint").hidden = done;
    $("hint").setAttribute("aria-pressed", String(r.hint));
    $("hint").textContent = r.hint ? "ヒントを隠す" : "両端のヒント";
    pins();
    $("score").textContent = done ? r.result : "––";
    $("meter-fill").style.width = (done ? r.result : 0) + "%";
    $("verdict").textContent = done
      ? atlasRankFor(r.result).name + "！！"
      : "地図に線を引こう";
    $("status").textContent = done
      ? "精度 " +
        r.result +
        "%。" +
        atlasGeometry.feedback(r.stroke, r.reference, q.axis)
      : "指かマウスで一筆。離した瞬間に採点！";
    $("debrief").hidden = !done;
    $("note").textContent = q.note;
    $("source").textContent = "出典  " + q.source + " ↗";
    $("source").href = q.url;
    $("round-actions").hidden = !done;
    $("retry").className = practice ? "primary-btn" : "retry";
    $("next").className = practice ? "retry" : "primary-btn";
    $("round-actions").prepend($(practice ? "retry" : "next"));
    $("next").innerHTML =
      (practice
        ? "5問チャレンジに戻る"
        : position === tour.length - 1
          ? "5問の結果を見る"
          : "次の問題へ") + arcadeIcon("next");
    $("tour-strip").hidden = Boolean(practice);
    $("round-label").textContent = position + 1 + " / " + tour.length;
    $("stamps").replaceChildren(
      ...tour.map((item, i) => {
        const s = document.createElement("span");
        s.className =
          "stamp " +
          (item.result !== null ? "done" : i === position ? "active" : "");
        s.textContent =
          item.result === null
            ? String(i + 1).padStart(2, "0")
            : item.result + "%";
        s.setAttribute(
          "aria-label",
          i +
            1 +
            "問目 " +
            (item.result === null
              ? i === position
                ? "挑戦中"
                : "未挑戦"
              : item.result + "%"),
        );
        return s;
      }),
    );
    $("best").textContent = validScore(records.best)
      ? records.best + "%"
      : "未挑戦";
    $("library-count").textContent =
      "全" + questions.length + "問から選んで練習";
  }

  function releasePointer() {
    const id = pointer;
    pointer = null;
    if (id !== null && ink.hasPointerCapture(id)) ink.releasePointerCapture(id);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function cancelStroke() {
    if (pointer === null) return;
    releasePointer();
    active().stroke = [];
    livePath = "";
    $("stroke").setAttribute("d", "");
    $("status").textContent = "線が途切れました。もう一度、地図に一筆。";
  }

  function appendPoint(ev, box) {
    const x = Math.max(
      0,
      Math.min(width, ((ev.clientX - box.left) * width) / box.width),
    );
    const y = Math.max(
      0,
      Math.min(height, ((ev.clientY - box.top) * height) / box.height),
    );
    const points = active().stroke,
      last = points.at(-1);
    if (last && Math.hypot(last[0] - x, last[1] - y) < 0.8) return;
    livePath +=
      (points.length ? " L" : "M") + x.toFixed(2) + " " + y.toFixed(2);
    points.push([x, y]);
  }

  function readMoves(ev) {
    const box = ink.getBoundingClientRect();
    for (const e of ev.getCoalescedEvents?.() || []) appendPoint(e, box);
    appendPoint(ev, box);
  }

  ink.addEventListener("pointerdown", (ev) => {
    if (
      !ev.isPrimary ||
      ev.button !== 0 ||
      pointer !== null ||
      active().result !== null
    )
      return;
    ev.preventDefault();
    pointer = ev.pointerId;
    ink.setPointerCapture(pointer);
    unlockSound();
    active().stroke = [];
    livePath = "";
    readMoves(ev);
    $("stroke").setAttribute("d", livePath);
    $("status").textContent = "そのまま一筆。離すと採点！";
  });
  ink.addEventListener("pointermove", (ev) => {
    if (ev.pointerId !== pointer) return;
    readMoves(ev);
    if (!raf)
      raf = requestAnimationFrame(() => {
        $("stroke").setAttribute("d", livePath);
        raf = 0;
      });
  });
  ink.addEventListener("pointerup", (ev) => {
    if (ev.pointerId !== pointer) return;
    readMoves(ev);
    releasePointer();
    const r = active();
    if (
      !r.stroke.some(
        (p) => Math.hypot(p[0] - r.stroke[0][0], p[1] - r.stroke[0][1]) >= 8,
      )
    ) {
      r.stroke = [];
      $("stroke").setAttribute("d", "");
      $("status").textContent = "地図を押したまま動かして、線を引こう。";
      return;
    }
    r.result = score(r.stroke, r.reference, r.q.kind);
    const previous = records.lines[r.q.id];
    records.lines[r.q.id] = Math.max(
      validScore(previous) ? previous : 0,
      r.result,
    );
    if (!practice && tour.every((item) => item.result !== null))
      records.best = Math.max(
        validScore(records.best) ? records.best : 0,
        average(),
      );
    save();
    render();
    playTone(r.result);
    showAtlasAward({
      value: r.result,
      subject: r.q.name,
      nextLabel: practice
        ? "もう一度引く"
        : position === tour.length - 1
          ? "5問の結果"
          : "次の問題へ",
      onNext: () => $(practice ? "retry" : "next").click(),
    });
  });
  for (const type of ["pointercancel", "lostpointercapture"])
    ink.addEventListener(type, (ev) => {
      if (ev.pointerId === pointer) cancelStroke();
    });
  window.addEventListener("blur", cancelStroke);
  ink.addEventListener("contextmenu", (ev) => ev.preventDefault());

  const average = () =>
    Math.round(tour.reduce((sum, r) => sum + r.result, 0) / tour.length);
  const setFocus = () => $("challenge").focus({ preventScroll: true });
  function startView() {
    render();
    setFocus();
    if ($("challenge").getBoundingClientRect().top < 0)
      $("challenge").scrollIntoView({ block: "start" });
  }
  function show(title, html) {
    cancelStroke();
    $("dialog-title").textContent = title;
    $("dialog-body").innerHTML = html;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function showResults() {
    const summary = tour
      .map(
        (r) =>
          '<div class="summary-line"><span>' +
          r.q.name +
          "</span><b>" +
          r.result +
          "%</b></div>",
      )
      .join("");
    show(
      "5問チャレンジの結果",
      '<p>5本の平均精度</p><strong class="summary-score">' +
        average() +
        "%</strong><p><b>" +
        atlasRankFor(average()).name +
        '！！</b></p><div class="summary-list">' +
        summary +
        '</div><button class="primary-btn modal-primary" id="again">もう5問遊ぶ ' +
        arcadeIcon("next") +
        "</button>",
    );
    $("again").onclick = () => {
      dialog.close();
      newTour();
      startView();
    };
  }
  function train(q, frame) {
    practice = round(q, frame);
    if (dialog.open) dialog.close();
    startView();
  }
  function showLibrary() {
    const categories = [...new Set(questions.map((q) => q.category))];
    show(
      "ライン図鑑",
      '<div class="filters"><input id="search" type="search" aria-label="線や地域を検索" placeholder="線や地域を検索" autocomplete="off"><select id="category" aria-label="分野"><option value="">すべての分野</option></select></div><div id="line-list"></div><button id="resume-tour" class="primary-btn modal-primary">5問チャレンジに戻る</button>',
    );
    for (const name of categories) $("category").add(new Option(name, name));
    const filter = () => {
      const query = $("search").value.trim().toLowerCase();
      const list = $("line-list");
      list.replaceChildren();
      for (const category of categories) {
        if ($("category").value && category !== $("category").value) continue;
        const items = questions.filter(
          (q) =>
            q.category === category &&
            (q.name + q.region + q.category + q.note + q.task)
              .toLowerCase()
              .includes(query),
        );
        if (!items.length) continue;
        const h = document.createElement("h3");
        h.className = "group";
        h.textContent = category;
        list.append(h);
        for (const q of items) {
          const button = document.createElement("button");
          button.className = "line-option";
          const best = records.lines[q.id];
          button.innerHTML =
            "<span><strong>" +
            q.name +
            "</strong><small>" +
            q.region +
            '</small></span><span class="best-score">' +
            (validScore(best) ? best + "%" : "") +
            "</span>" +
            arcadeIcon("next");
          button.onclick = () => train(q);
          list.append(button);
        }
      }
      if (!list.childElementCount)
        list.textContent = "該当する線がありません。別の言葉で探してみよう。";
    };
    $("search").oninput = filter;
    $("category").onchange = filter;
    filter();
    $("resume-tour").onclick = () => {
      practice = null;
      dialog.close();
      startView();
    };
  }

  $("help").onclick = () =>
    show(
      "遊び方",
      '<ol class="help-steps"><li>お題の地域を見て、線が通る場所を予想しよう。</li><li>白地図を押したまま、端から端まで一筆。どちら向きでも同じ点数になるよ。</li><li>指を離すと採点。ピンクの実線と紫の破線を見比べよう。</li></ol><p>5問チャレンジでは最初の一筆を記録するよ。ライン図鑑では好きな問題を何度でも練習できる。</p>' +
        "<details><summary>称号と精度</summary>" +
        atlasRanks
          .map(
            (rank, i) =>
              '<div class="summary-line"><span>' +
              rank.name +
              "</span><b>" +
              rank.min +
              (i === atlasRanks.length - 1
                ? "%"
                : "〜" + (atlasRanks[i + 1].min - 1) + "%") +
              "</b></div>",
          )
          .join("") +
        "</details>",
    );
  $("credits").onclick = () =>
    show(
      "地図と採点について",
      '<p>自分の線とお手本を、それぞれ長さに沿って96点に分け、対応する点のずれから精度を求めます。描く速さや方向は自由。途中で終わったり余分に往復したりすると、その分だけずれが大きくなります。</p><p>経緯線は指定の緯度・経度と比較します。概略線では地図幅の1.5%以内のずれを許容し、採点後に帯で表示します。帯はゲームの許容幅です。</p><p>白地図と日付変更線の区間は <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth 1:50m</a> を使用。南オーストラリア州のゴイダー線は <a href="https://location.sa.gov.au/LMS/Reports/ReportMetadata.aspx?p_no=1614" target="_blank" rel="noopener">州政府のGIS資料</a>（<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>）の東部を簡略化しました。</p><p>等降水量線は <a href="https://doi.org/10.5676/DWD_GPCC/CLIM_M_V2022_050" target="_blank" rel="noopener">GPCC Climatology Version 2022（ドイツ気象局、0.5度格子）</a>の1991～2020年月降水量平年値を合計し、地域ごとの連続した区間を抽出・簡略化しました。</p><p>自己ベストと効果音の設定はこのブラウザに保存します。</p>',
    );
  $("library-open").onclick = showLibrary;
  $("close-dialog").onclick = () => dialog.close();
  dialog.setAttribute("aria-labelledby", "dialog-title");
  $("hint").onclick = () => {
    active().hint = !active().hint;
    render();
  };
  $("retry").onclick = () => train(active().q, active().frame);
  $("next").onclick = () => {
    if (practice) {
      practice = null;
      startView();
    } else if (position === tour.length - 1) showResults();
    else {
      position++;
      startView();
    }
  };
  $("sound").onclick = () => {
    sound = !sound;
    records.sound = sound;
    save();
    updateSound();
    unlockSound();
  };
  newTour();
  const direct = byId.get(new URLSearchParams(location.search).get("line"));
  if (direct) practice = round(direct);
  updateSound();
  render();
  new ResizeObserver(() => drawAtlasMap($("basemap"), active().frame)).observe(
    $("field"),
  );
})();
