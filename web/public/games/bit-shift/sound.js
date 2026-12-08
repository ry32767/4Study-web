// An original three-voice score, synthesized locally after a user gesture.
(() => {
  const bars = [
    [76, 0, 79, 83, 0, 79, 78, 74],
    [72, 76, 0, 79, 81, 0, 79, 76],
    [74, 78, 81, 0, 83, 81, 78, 0],
    [71, 0, 74, 78, 0, 74, 69, 71],
    [76, 79, 83, 0, 86, 83, 79, 78],
    [81, 0, 79, 76, 72, 0, 76, 79],
    [78, 81, 0, 86, 83, 0, 81, 78],
    [74, 71, 74, 78, 76, 0, 71, 0],
  ];
  const bass = [52, 48, 50, 47, 52, 48, 50, 47];
  let ctx,
    bus,
    interval,
    beat = 0,
    nextAt = 0;
  function unlock() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      if (!ctx) {
        ctx = new Context();
        bus = ctx.createGain();
        bus.gain.value = 0.23;
        bus.connect(ctx.destination);
      }
      if (ctx.state !== "running") ctx.resume().catch(() => {});
    } catch {
      /* Silent play remains available on audio-limited devices. */
    }
  }
  function note(midi, t, length, wave, volume) {
    if (!midi || !ctx || !bus) return;
    const osc = ctx.createOscillator(),
      env = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(volume, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env);
    env.connect(bus);
    osc.start(t);
    osc.stop(t + length + 0.01);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }
  function tick() {
    if (!ctx || ctx.state !== "running") return;
    nextAt = Math.max(ctx.currentTime, nextAt);
    while (nextAt < ctx.currentTime + 0.16) {
      const bar = Math.floor(beat / 8) % bars.length,
        step = beat % 8;
      note(bars[bar][step], nextAt, 0.16, "square", 0.12);
      if (step % 2 === 0)
        note(bass[bar] + (step === 4 ? 7 : 0), nextAt, 0.2, "triangle", 0.48);
      if (step % 2 === 1)
        note(
          step === 3 || step === 7 ? 54 : 87,
          nextAt,
          0.035,
          "triangle",
          0.14,
        );
      nextAt += 0.173;
      beat++;
    }
  }
  function play() {
    if (!ctx || interval) return;
    nextAt = ctx.currentTime;
    tick();
    interval = setInterval(tick, 80);
  }
  function pause() {
    clearInterval(interval);
    interval = null;
  }
  function silence() {
    pause();
    if (ctx && ctx.state === "running") ctx.suspend().catch(() => {});
  }
  function fx(kind) {
    if (!ctx || !bus) return;
    if (kind === "click") {
      note(91, ctx.currentTime, 0.018, "square", 0.22);
      note(51, ctx.currentTime + 0.007, 0.032, "triangle", 0.48);
      return;
    }
    if (kind === "miss") {
      note(49, ctx.currentTime, 0.14, "sawtooth", 0.3);
      note(42, ctx.currentTime + 0.12, 0.22, "sawtooth", 0.26);
      return;
    }
    const notes = {
      start: [55, 62, 67],
      hit: [79, 83, 88],
      combo: [79, 83, 86, 91],
      award: [67, 71, 74, 79, 83, 86],
      on: [72, 79],
    }[kind];
    notes.forEach((m, i) =>
      note(
        m,
        ctx.currentTime + i * 0.08,
        i === notes.length - 1 ? 0.23 : 0.11,
        "triangle",
        0.55,
      ),
    );
  }
  globalThis.BitSound = { unlock, play, pause, silence, fx };
})();
