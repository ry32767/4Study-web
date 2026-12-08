(() => {
  const ranks = [
    {
      min: 0,
      title: "ブートルーキー",
      story: "カーソルがひとつ点灯。ここから最初のプログラムが走り出す。",
    },
    {
      min: 350,
      title: "フロッピー整備士",
      story: "夕焼け色のディスクに、今日の航路を書き込んだ。",
    },
    {
      min: 600,
      title: "レジスタ職人",
      story: "金色のピンを渡って、ビットがきれいに整列する。",
    },
    {
      min: 790,
      title: "クロック使い",
      story: "水晶の刻む拍子に合わせて、次のパルスを送り出す。",
    },
    {
      min: 900,
      title: "シリコンの達人",
      story: "虹色のウェハーに、小さな回路の街が広がる。",
    },
    {
      min: 975,
      title: "電脳航宙士",
      story: "最後の演算を終え、宇宙船は環のある惑星へ向かう。",
    },
  ];
  const roundMs = { easy: 60000, normal: 90000, hard: 120000 };
  const streakBonus = (streak) => (streak > 0 && streak % 3 === 0 ? 3000 : 0);
  function summarize(entries) {
    const correct = entries.filter((e) => e.hit);
    const fraction = entries.length ? correct.length / entries.length : 0;
    const score = Math.round(correct.length * (75 + 25 * fraction));
    const rank = ranks.filter((r) => score >= r.min).at(-1);
    return {
      correct: correct.length,
      accuracy: Math.round(100 * fraction),
      score,
      rank: entries.length ? rank : null,
    };
  }
  function coaching(entries, guide) {
    if (!entries.length)
      return "今回は未回答。計算図を見てから、もう一度挑戦してみよう。";
    const skills = new Map();
    for (const e of entries) {
      const s = skills.get(e.skill) || { count: 0, misses: 0 };
      s.count++;
      if (!e.hit) s.misses++;
      skills.set(e.skill, s);
    }
    const missed = [...skills]
      .filter(([, s]) => s.misses)
      .sort(
        (a, b) =>
          b[1].misses / b[1].count - a[1].misses / a[1].count ||
          b[1].misses - a[1].misses,
      );
    if (!missed.length)
      return "全問正解！ 今回の計算はすべて正確に読み解けました。";
    const [id, stats] = missed[0];
    return `今回は「${guide.find((g) => g.id === id).title}」で${stats.count}問中${stats.misses}問ミス、ヘルプの図で手順を確かめてみよう。`;
  }
  globalThis.BitRound = { ranks, summarize, coaching, roundMs, streakBonus };
})();
