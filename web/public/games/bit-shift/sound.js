// An original three-voice score, synthesized locally after a user gesture.
(() => {
  // Each bar has eight eighth-note positions. Zero is a rest.
  const tracks = {
    easy: {
      title: "Morning Boot",
      bpm: 104,
      wave: "triangle",
      roots: [48, 53, 50, 55, 48, 45, 53, 55],
      bassSteps: [0, 3, 4, 7],
      bassIntervals: [0, 7, 12, 7],
      bars: [
        [76, 0, 0, 79, 0, 76, 74, 0],
        [72, 0, 77, 0, 81, 0, 79, 77],
        [77, 0, 0, 74, 0, 77, 81, 0],
        [79, 0, 74, 0, 71, 0, 74, 0],
        [76, 0, 79, 0, 84, 0, 83, 79],
        [81, 0, 0, 76, 0, 72, 76, 0],
        [77, 81, 0, 79, 77, 0, 72, 0],
        [74, 0, 71, 0, 67, 0, 74, 0],
      ],
    },
    normal: {
      title: "Packet Express",
      bpm: 132,
      wave: "square",
      roots: [50, 46, 53, 48, 50, 43, 46, 45],
      bassSteps: [0, 2, 3, 5, 6],
      bassIntervals: [0, 12, 7, 0, 7],
      bars: [
        [74, 0, 77, 81, 0, 77, 84, 81],
        [82, 0, 77, 0, 74, 77, 0, 72],
        [77, 0, 81, 84, 0, 81, 88, 84],
        [79, 0, 76, 0, 72, 74, 76, 0],
        [81, 77, 74, 0, 77, 81, 86, 0],
        [82, 0, 79, 74, 0, 79, 77, 74],
        [77, 82, 0, 86, 84, 82, 77, 0],
        [76, 0, 73, 76, 81, 0, 73, 0],
      ],
    },
    hard: {
      title: "Overclock Run",
      bpm: 158,
      wave: "sawtooth",
      roots: [40, 40, 48, 47, 40, 43, 45, 47],
      bassSteps: [0, 1, 3, 4, 6, 7],
      bassIntervals: [0, 12, 7, 0, 7, 12],
      bars: [
        [76, 71, 76, 79, 0, 83, 79, 78],
        [76, 0, 71, 74, 76, 78, 79, 83],
        [84, 79, 76, 79, 84, 0, 83, 79],
        [78, 75, 71, 0, 78, 81, 83, 0],
        [88, 83, 79, 83, 88, 0, 86, 83],
        [86, 83, 79, 0, 74, 79, 83, 86],
        [84, 81, 76, 81, 84, 86, 88, 0],
        [87, 83, 81, 78, 75, 0, 71, 75],
      ],
    },
  };
  let track;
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
      const bar = Math.floor(beat / 8) % track.bars.length,
        step = beat % 8;
      const eighth = 30 / track.bpm;
      note(
        track.bars[bar][step],
        nextAt,
        eighth * 1.25,
        track.wave,
        track.wave === "triangle" ? 0.36 : 0.12,
      );
      const bassIndex = track.bassSteps.indexOf(step);
      if (bassIndex >= 0)
        note(
          track.roots[bar] + track.bassIntervals[bassIndex],
          nextAt,
          eighth,
          "triangle",
          0.48,
        );
      if (step % 2 === 1)
        note(
          step === 3 || step === 7 ? 54 : 87,
          nextAt,
          0.035,
          "triangle",
          0.14,
        );
      nextAt += eighth;
      beat++;
    }
  }
  function play(level) {
    if (track !== tracks[level]) {
      pause();
      track = tracks[level];
      beat = 0;
    }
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
