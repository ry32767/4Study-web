// The celebration is bounded to a single short animation per stroke.
globalThis.showAtlasAward = (() => {
  const $ = (id) => document.getElementById(id);
  const dialog = $("award");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = $("award-fx");
  let frameId = 0;
  let advance = null;

  function stop() {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  function animate(value, rank, tier) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(w * dpr);
    canvas.height = Math.ceil(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const pieces = [];
    const colours = [rank.metal, "#ffffff", "#ff9ab7", "#72dcca"];
    const rand = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < 26 + tier * 9; i++) {
      const left = i % 2 === 0;
      pieces.push({
        x: left ? 0 : w,
        y: h * 0.5,
        dx: (left ? 1 : -1) * rand(25, 260),
        dy: rand(-310, -145),
        delay: rand(0, 0.28),
        gravity: 225,
        duration: rand(1.1, 1.9),
        spin: rand(-7, 7),
        size: rand(2, 5),
        colour: colours[i % colours.length],
        star: i % 5 === 0,
      });
    }
    if (tier >= 4) {
      const launches =
        tier === 5
          ? [
              [0.2, 0.26, 0.22],
              [0.82, 0.34, 0.5],
              [0.68, 0.18, 0.86],
            ]
          : [[0.78, 0.29, 0.42]];
      for (const [x, y, delay] of launches) {
        for (let i = 0; i < 19; i++) {
          const angle = (i * 2 * Math.PI) / 19;
          pieces.push({
            x: x * w,
            y: y * h,
            dx: Math.cos(angle) * rand(52, 105),
            dy: Math.sin(angle) * rand(52, 105),
            delay,
            gravity: 32,
            duration: 1.05,
            spin: angle,
            size: 2.8,
            colour: colours[i % 4],
            trail: true,
          });
        }
      }
    }
    const start = performance.now();
    const counter = $("award-count");
    function tick(now) {
      if (!dialog.open || reduce.matches || document.hidden) {
        ctx.clearRect(0, 0, w, h);
        counter.textContent = value;
        stop();
        return;
      }
      const t = (now - start) / 1000;
      counter.textContent = Math.min(
        value,
        Math.round(value * (1 - Math.pow(1 - Math.min(1, t / 0.68), 3))),
      );
      ctx.clearRect(0, 0, w, h);
      for (const p of pieces) {
        const age = t - p.delay;
        if (age < 0 || age > p.duration) continue;
        const x = p.x + p.dx * age,
          y = p.y + p.dy * age + 0.5 * p.gravity * age * age;
        ctx.save();
        ctx.translate(x, y);
        ctx.globalAlpha = Math.min(1, (p.duration - age) * 2.8);
        ctx.fillStyle = p.colour;
        ctx.strokeStyle = p.colour;
        if (p.trail) {
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-p.dx * 0.065, -(p.dy + p.gravity * age) * 0.065);
          ctx.lineTo(0, 0);
          ctx.stroke();
          ctx.fillRect(-1.5, -1.5, 3, 3);
        } else {
          ctx.rotate(p.spin * age);
          if (p.star) {
            ctx.beginPath();
            for (let i = 0; i < 8; i++) {
              const a = (i * Math.PI) / 4,
                r = i % 2 ? p.size * 0.38 : p.size * 1.7;
              if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
              else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            ctx.closePath();
            ctx.fill();
          } else ctx.fillRect(-p.size, -p.size / 2, p.size * 2, p.size);
        }
        ctx.restore();
      }
      if (t < 2.3) frameId = requestAnimationFrame(tick);
      else {
        ctx.clearRect(0, 0, w, h);
        frameId = 0;
      }
    }
    frameId = requestAnimationFrame(tick);
  }

  $("award-review").onclick = () => dialog.close();
  $("award-close").onclick = () => dialog.close();
  $("award-next").onclick = () => {
    const action = advance;
    dialog.close();
    action?.();
  };
  dialog.addEventListener("close", () => {
    stop();
    advance = null;
  });
  dialog.addEventListener("click", (e) => {
    if (e.target !== dialog) return;
    const b = dialog.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      dialog.close();
  });
  return function show({ value, subject, nextLabel, onNext }) {
    stop();
    const rank = atlasRankFor(value),
      tier = atlasRanks.indexOf(rank);
    dialog.style.setProperty("--medal", rank.metal);
    dialog.style.setProperty("--award-night", rank.night);
    dialog.dataset.tier = tier;
    $("award-subject").textContent = subject;
    $("award-name").textContent = rank.name + "！！";
    $("award-comment").textContent = rank.comment;
    $("award-count").textContent = value;
    $("award-accessible").textContent = "精度" + value + "パーセント。";
    $("award-stars").textContent = "★".repeat(tier + 1);
    $("award-next").textContent = nextLabel + " →";
    advance = onNext;
    dialog.showModal();
    $("award-review").focus({ preventScroll: true });
    if (!reduce.matches) animate(value, rank, tier);
  };
})();
