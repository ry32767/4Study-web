(() => {
  const { TOPICS, GUIDE, createDeck, checkAnswer } = globalThis.BitQuestions;
  const { ranks, summarize, coaching, roundMs, streakBonus } =
    globalThis.BitRound;
  const audio = globalThis.BitSound;
  const $ = (id) => document.getElementById(id);
  const levels = { easy: "初級", normal: "中級", hard: "上級" };
  const storeKey = "4study.bit-shift.v1";
  const pages = [
    ...GUIDE,
    {
      id: "score",
      topic: "game",
      title: "スコアと操作",
      diagram: [
        "初級60秒・中級90秒・上級120秒 → 3連続正解で＋3秒",
        "得点 ＝ 正解数 ×（75 ＋ 25 × 正答率）",
      ],
      text: "得点計算の正答率は全問正解で1。誤答で連続記録が切れます。誤答後は時計が止まり、「次の問題へ」で再開します。ヘルプを開いたりタブを離れたりすると一時停止します。",
      example:
        "画面のキーかキーボードで答えを入力し、確定を押します。Enterは確定・次の問題、Hは計算方法、Mは音の切替です。",
    },
  ];
  function readRecords() {
    try {
      return JSON.parse(localStorage.getItem(storeKey)) || {};
    } catch {
      return {};
    }
  }
  const saved = readRecords();
  let sound = saved.sound !== false,
    audioStarted = false;
  let collected = new Set(Array.isArray(saved.titles) ? saved.titles : []);
  let bests = typeof saved.bests === "object" && saved.bests ? saved.bests : {};
  function save() {
    try {
      localStorage.setItem(
        storeKey,
        JSON.stringify({ sound, titles: [...collected], bests }),
      );
    } catch {
      /* Storage is optional for play. */
    }
  }
  const config = { topic: "mix", level: "easy" };
  let scene = "setup",
    draw,
    current,
    answers = [],
    answered = false,
    modal = "",
    exitWhere = "setup",
    guideIndex = 0,
    cardIndex = Math.max(
      0,
      ranks.findLastIndex((r) => collected.has(r.min)),
    );
  let streak = 0,
    longest = 0,
    remaining = roundMs[config.level],
    feedbackLeft = 0,
    lastTick = null,
    ticker = null;
  const formula = (s) =>
    String(s).replace(/\^(-?\d+)/g, (_, n) =>
      [...n].map((c) => (c === "-" ? "⁻" : "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)])).join(""),
    );
  function stopClock() {
    clearInterval(ticker);
    ticker = null;
    lastTick = null;
  }
  function paintTime() {
    const seconds = Math.ceil(remaining / 1000);
    $("timer").textContent = "残り " + seconds + "秒";
    $("timer").classList.toggle("low", seconds <= 10);
  }
  function advanceClock() {
    if (lastTick === null || scene !== "play") return;
    const now = performance.now(),
      delta = Math.max(0, now - lastTick);
    lastTick = now;
    remaining = Math.max(0, remaining - delta);
    paintTime();
    if (!remaining) {
      finish();
      return;
    }
    if (answered) {
      feedbackLeft -= delta;
      if (feedbackLeft <= 0) question();
    }
  }
  function syncClock() {
    const reviewingMiss = answered && feedbackLeft === null;
    if (scene === "play" && !modal && !document.hidden && !reviewingMiss) {
      if (lastTick === null) {
        lastTick = performance.now();
        ticker = setInterval(advanceClock, 100);
      }
    } else {
      stopClock();
    }
  }
  function syncMusic() {
    if (!audioStarted) return;
    if (!sound || document.hidden) {
      audio.silence();
      return;
    }
    if (scene === "play" && !modal) {
      audio.unlock();
      audio.play(config.level);
    } else audio.pause();
  }
  function effect(name) {
    if (sound && !document.hidden) {
      audioStarted = true;
      audio.unlock();
      audio.fx(name);
    }
  }
  function soundButton() {
    $("sound").setAttribute("aria-pressed", String(sound));
    $("sound").querySelector("i").innerHTML = arcadeIcon(
      sound ? "sound" : "mute",
    );
    $("sound").querySelector("span").textContent = sound ? "音 ON" : "音 OFF";
    $("sound").setAttribute(
      "aria-label",
      sound ? "音をオフにする" : "音をオンにする",
    );
  }
  function toggleSound() {
    sound = !sound;
    if (sound) effect("on");
    syncMusic();
    soundButton();
    save();
  }
  function show(name) {
    scene = name;
    for (const id of ["setup", "play", "result"]) $(id).hidden = id !== name;
  }
  for (const [id, key] of [
    ["topics", "topic"],
    ["levels", "level"],
  ]) {
    $(id).addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (!button) return;
      config[key] = button.dataset[key];
      $("round-label").textContent =
        `${roundMs[config.level] / 1000}秒タイムアタック`;
      for (const b of $(id).children)
        b.setAttribute("aria-pressed", String(b === button));
    });
  }
  const padKeys = [
    "7",
    "8",
    "9",
    "-",
    "erase",
    "4",
    "5",
    "6",
    ".",
    "submit",
    "1",
    "2",
    "3",
    "0",
  ];
  const labels = { "-": "−", erase: "⌫", submit: "確定" };
  function buildPad() {
    const binary = current.entryKind.startsWith("binary");
    const keys = binary
      ? [
          "0",
          "1",
          ...(current.entryKind === "binaryFraction" ? ["."] : []),
          "erase",
          "submit",
        ]
      : padKeys;
    $("keypad").classList.toggle("binary-pad", binary);
    $("keypad").replaceChildren(
      ...keys.map((key) => {
        const button = document.createElement("button");
        button.type = key === "submit" ? "submit" : "button";
        button.dataset.key = key;
        button.textContent = labels[key] || key;
        if (key === "erase") button.setAttribute("aria-label", "1文字消す");
        if (key === "." && current.entryKind === "integer")
          button.disabled = true;
        return button;
      }),
    );
  }
  function question() {
    current = draw();
    answered = false;
    const g = GUIDE.find((g) => g.id === current.skill);
    $("counter").textContent = "第" + (answers.length + 1) + "問";
    $("streak").textContent = streak + "連続";
    $("skill-label").textContent = TOPICS[g.topic] + " / " + g.title;
    $("prompt").textContent = formula(current.prompt);
    $("signal").classList.toggle("bit-fields", current.skill === "ieee");
    $("signal").textContent = formula(current.signal);
    $("entry-hint").textContent = current.hint;
    $("entry").hidden = false;
    $("feedback").hidden = true;
    $("display").classList.remove("hit-screen", "miss-screen");
    $("answer").value = "";
    buildPad();
    $("answer").focus({ preventScroll: true });
  }
  function start() {
    draw = createDeck(config.topic, config.level);
    answers = [];
    remaining = roundMs[config.level];
    streak = 0;
    longest = 0;
    $("disk-label").textContent =
      (TOPICS[config.topic] || "ミックス") +
      " ／ " +
      levels[config.level] +
      ` ／ ${roundMs[config.level] / 1000}秒`;
    show("play");
    question();
    paintTime();
    effect("start");
    syncClock();
    syncMusic();
  }
  function submit() {
    if (scene !== "play" || answered || modal || document.hidden) return;
    advanceClock();
    if (scene !== "play") return;
    const value = $("answer").value.trim();
    if (!value) {
      $("answer").focus();
      return;
    }
    const hit = checkAnswer(current, value);
    answered = true;
    answers.push({ hit, skill: current.skill });
    streak = hit ? streak + 1 : 0;
    longest = Math.max(longest, streak);
    const extra = streakBonus(streak);
    remaining += extra;
    paintTime();
    feedbackLeft = hit ? 1300 : null;
    syncClock();
    effect(hit ? (extra ? "combo" : "hit") : "miss");
    $("display").classList.add(hit ? "hit-screen" : "miss-screen");
    $("feedback").dataset.outcome = hit ? "hit" : "miss";
    $("verdict").textContent = hit ? "◎ 正解！" : "× 不正解";
    $("bonus").textContent = extra
      ? streak + "連続　＋3秒"
      : hit
        ? ""
        : "時計停止中";
    $("streak").textContent = streak + "連続";
    $("comparison").textContent = hit
      ? "答え　" + current.answer
      : "入力 " + value + "　／　正答 " + current.answer;
    $("reason").textContent = formula(current.explanation);
    $("entry").hidden = true;
    $("feedback").hidden = false;
    $("next").textContent = "次の問題へ ▶";
    $("feedback-copy").focus({ preventScroll: true });
  }
  function finish() {
    if (scene !== "play") return;
    stopClock();
    show("result");
    const result = summarize(answers),
      tag = [
        `time${roundMs[config.level] / 1000}-v1`,
        config.topic,
        config.level,
      ].join("/");
    const fresh = result.rank && !collected.has(result.rank.min);
    if (result.rank) {
      collected.add(result.rank.min);
      cardIndex = ranks.indexOf(result.rank);
    }
    bests[tag] = Math.max(Number(bests[tag]) || 0, result.score);
    save();
    $("rank").textContent = result.rank?.title || "タイムアップ";
    $("earned").textContent = fresh
      ? "新しい称号カードを獲得！"
      : result.rank
        ? "今回の称号カード"
        : "1問答えると称号カードを獲得できます";
    $("result-art").hidden = !result.rank;
    if (result.rank) cardArt($("result-art"), cardIndex, true);
    $("solved").textContent = result.correct + "問";
    $("accuracy").textContent = result.accuracy + "%";
    $("max-streak").textContent = longest + "問";
    $("best").textContent = bests[tag] + "点";
    $("score").textContent = result.score;
    $("coach").textContent = coaching(answers, GUIDE);
    syncMusic();
    effect("award");
    $("rank").focus({ preventScroll: true });
  }
  function next() {
    if (scene !== "play" || !answered || modal) return;
    advanceClock();
    if (scene === "play" && answered) {
      question();
      syncClock();
    }
  }
  function menu() {
    show("setup");
    syncClock();
    syncMusic();
    $("start").focus({ preventScroll: true });
  }
  function openModal(id, title) {
    if (modal) return;
    advanceClock();
    if (id === "leave" && scene !== "play") return;
    modal = id;
    for (const name of ["manual", "ranks", "leave"])
      $(name).hidden = id !== name;
    $("overlay-title").textContent = title;
    $("overlay").showModal();
    syncClock();
    syncMusic();
  }
  function closeModal() {
    if (!$("overlay").open) return;
    $("overlay").close();
    modal = "";
    syncClock();
    syncMusic();
  }
  $("overlay").addEventListener("cancel", (e) => {
    e.preventDefault();
    closeModal();
  });
  const pageGroups = { ...TOPICS, game: "遊び方" };
  for (const [key, title] of Object.entries(pageGroups)) {
    const group = document.createElement("optgroup");
    group.label = title;
    pages.forEach((p, i) => {
      if (p.topic === key) group.append(new Option(p.title, String(i)));
    });
    $("guide-select").append(group);
  }
  function guidePage(i) {
    guideIndex = (i + pages.length) % pages.length;
    const g = pages[guideIndex];
    $("guide-select").value = String(guideIndex);
    $("guide-title").textContent = pageGroups[g.topic] + " ／ " + g.title;
    $("guide-cells").replaceChildren(
      ...(g.visual || []).map(([name, value]) => {
        const cell = document.createElement("div"),
          label = document.createElement("small"),
          bits = document.createElement("b");
        label.textContent = name;
        bits.textContent = formula(value);
        cell.append(label, bits);
        return cell;
      }),
    );
    $("diagram").replaceChildren(
      ...g.diagram.map((line) => {
        const row = document.createElement("div");
        row.textContent = formula(line);
        return row;
      }),
    );
    $("guide-text").textContent = g.text;
    $("guide-example").textContent =
      (g.id === "score" ? "" : "例　") + formula(g.example);
    $("page-counter").textContent = `${guideIndex + 1} / ${pages.length}`;
  }
  function help() {
    guideTab(false);
    guidePage(
      scene === "play"
        ? pages.findIndex((p) => p.id === current.skill)
        : guideIndex,
    );
    openModal("manual", "計算ヘルプ");
  }
  function guideTab(method) {
    $("manual").classList.toggle("method", method);
    $("method-tab").setAttribute("aria-pressed", String(method));
    $("diagram-tab").setAttribute("aria-pressed", String(!method));
  }
  $("method-tab").onclick = () => guideTab(true);
  $("diagram-tab").onclick = () => guideTab(false);
  function cardArt(el, index, open) {
    el.classList.toggle("card-back", !open);
    el.style.backgroundPosition = open
      ? (index % 3) * 50 + "% " + Math.floor(index / 3) * 100 + "%"
      : "";
  }
  function paintAlbum() {
    const rank = ranks[cardIndex],
      open = collected.has(rank.min);
    cardArt($("album-art"), cardIndex, open);
    $("card-number").textContent =
      "BIT SHIFT　/　" + String(cardIndex + 1).padStart(2, "0");
    $("card-name").textContent = open ? rank.title : "未発見";
    $("card-story").textContent = open
      ? rank.story
      : "称号を獲得すると絵柄が開きます。";
    $("rank-count").textContent =
      "獲得 " +
      ranks.filter((r) => collected.has(r.min)).length +
      " / " +
      ranks.length;
    [...$("rank-list").children].forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === cardIndex)),
    );
  }
  function collection() {
    $("rank-list").replaceChildren(
      ...ranks.map((r, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = String(i + 1).padStart(2, "0");
        b.setAttribute(
          "aria-label",
          "カード" + (i + 1) + (collected.has(r.min) ? " 獲得済み" : " 未発見"),
        );
        b.onclick = () => {
          cardIndex = i;
          paintAlbum();
        };
        return b;
      }),
    );
    paintAlbum();
    openModal("ranks", "称号カード");
  }
  function quit(where = "setup") {
    exitWhere = where;
    openModal("leave", "ゲームを終了しますか？");
  }
  $("arcade-link").addEventListener("click", (e) => {
    if (scene === "play" && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      quit("arcade");
    }
  });
  $("leave-yes").onclick = () => {
    closeModal();
    menu();
    if (exitWhere === "arcade") location.href = $("arcade-link").href;
  };
  $("sound").onclick = toggleSound;
  $("help").onclick = help;
  $("collection").onclick = collection;
  $("close").onclick = closeModal;
  $("resume").onclick = closeModal;
  $("quit").onclick = () => quit();
  $("guide-select").onchange = (e) => guidePage(Number(e.target.value));
  $("prev-page").onclick = () => guidePage(guideIndex - 1);
  $("next-page").onclick = () => guidePage(guideIndex + 1);
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("button");
      if (b && !b.disabled && b.id !== "sound") effect("click");
    },
    true,
  );
  $("entry").onsubmit = (e) => {
    e.preventDefault();
    submit();
  };
  $("answer").addEventListener("input", () => effect("click"));
  $("keypad").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.type === "submit") return;
    editAnswer(b.dataset.key);
  });
  function editAnswer(key) {
    const field = $("answer");
    let start = field.selectionStart,
      end = field.selectionEnd,
      insert = key;
    if (key === "erase") {
      if (start === end) start = Math.max(0, start - 1);
      insert = "";
    }
    if (field.value.length - (end - start) + insert.length > field.maxLength)
      return;
    field.setRangeText(insert, start, end, "end");
    field.focus({ preventScroll: true });
  }
  $("start").onclick = start;
  $("next").onclick = next;
  $("again").onclick = start;
  $("menu").onclick = menu;
  document.addEventListener("keydown", (e) => {
    if (
      e.defaultPrevented ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.isComposing ||
      e.repeat
    )
      return;
    const k = e.key.toLowerCase();
    if (modal) {
      if (e.target.tagName === "SELECT") return;
      if (modal === "manual" && ["arrowleft", "arrowright", "h"].includes(k)) {
        e.preventDefault();
        if (k === "h") closeModal();
        else guidePage(guideIndex + (k === "arrowleft" ? -1 : 1));
      }
      return;
    }
    if (k === "h") {
      e.preventDefault();
      help();
    } else if (k === "m") {
      e.preventDefault();
      toggleSound();
    } else if (k === "escape" && scene === "play") {
      e.preventDefault();
      quit();
    } else if (k === "c") {
      e.preventDefault();
      collection();
    } else if (
      scene === "play" &&
      !answered &&
      e.target !== $("answer") &&
      (/^[0-9.-]$/.test(k) || k === "backspace")
    ) {
      e.preventDefault();
      effect("click");
      editAnswer(k === "backspace" ? "erase" : k);
    } else if (k === "enter" && !e.target.closest("button,a,select")) {
      if (e.repeat) return;
      e.preventDefault();
      effect("click");
      if (scene === "play") {
        if (answered) next();
        else submit();
      } else start();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) advanceClock();
    syncClock();
    syncMusic();
  });
  window.addEventListener("pagehide", () => {
    advanceClock();
    stopClock();
    audio.silence();
  });
  window.addEventListener("pageshow", () => {
    syncClock();
    syncMusic();
  });
  soundButton();
})();
