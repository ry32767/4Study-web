globalThis.atlasRanks = [
  {
    min: 0,
    name: "コンパス見習い級",
    comment: "探検の第一歩！ お手本がどの陸地を通るか見つけよう。",
    metal: "#edba91",
    night: "#44314b",
    clip: "apprentice",
  },
  {
    min: 40,
    name: "島の探検家級",
    comment: "航路が見えてきた！ 両端の位置を確かめて、もう一筆。",
    metal: "#96e0cd",
    night: "#174b52",
    clip: "explorer",
  },
  {
    min: 60,
    name: "大陸横断級",
    comment: "大陸を渡る腕前！ 自分の線とお手本を重ねて見てみよう。",
    metal: "#a9cfff",
    night: "#213c72",
    clip: "traveler",
  },
  {
    min: 75,
    name: "一等航海士級",
    comment: "見事な航路！ 目印をもうひとつ覚えたら、さらに上を狙える。",
    metal: "#dbc3ff",
    night: "#40306e",
    clip: "navigator",
  },
  {
    min: 90,
    name: "世界地図職人級",
    comment: "なんという精度！ 地図を読み切った、職人の一筆。",
    metal: "#ffe689",
    night: "#493551",
    clip: "cartographer",
  },
  {
    min: 100,
    name: "伝説の測量王級",
    comment: "精度100%！ この一筆に、満点の花火を打ち上げよう。",
    metal: "#efff8a",
    night: "#302377",
    clip: "perfect",
  },
];
globalThis.atlasRankFor = (value) =>
  atlasRanks.findLast((rank) => value >= rank.min);
