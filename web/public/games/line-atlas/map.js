// Keep geographic paths on the background canvas. Pointer moves only repaint ink.
globalThis.drawAtlasMap = (() => {
  const { projection, width, height } = atlasGeometry;
  const land = atlasMapData.polygons.map(
    ([west, south, east, north, path]) => ({
      west,
      south,
      east,
      north,
      path: new Path2D(path),
    }),
  );
  // Orientation landmarks. Small islands are marked even at regional map scales.
  const places = [
    ["キト", -78.47, -0.18],
    ["マナウス", -60.02, -3.1],
    ["リマ", -77.04, -12.05],
    ["サンパウロ", -46.63, -23.55],
    ["ブエノスアイレス", -58.38, -34.6],
    ["ナイロビ", 36.82, -1.29],
    ["キンシャサ", 15.31, -4.33],
    ["カイロ", 31.24, 30.04],
    ["ダカール", -17.45, 14.69],
    ["ケープタウン", 18.42, -33.93],
    ["アルジェ", 3.05, 36.75],
    ["ロンドン", -0.13, 51.51],
    ["パリ", 2.35, 48.86],
    ["ローマ", 12.5, 41.9],
    ["ベルリン", 13.4, 52.52],
    ["オスロ", 10.75, 59.91],
    ["ヘルシンキ", 24.94, 60.17],
    ["トロムソ", 18.96, 69.65],
    ["デンバー", -104.99, 39.74],
    ["ダラス", -96.8, 32.78],
    ["シカゴ", -87.63, 41.88],
    ["ワシントンD.C.", -77.04, 38.91],
    ["アトランタ", -84.39, 33.75],
    ["モントリオール", -73.57, 45.5],
    ["ロサンゼルス", -118.24, 34.05],
    ["サンフランシスコ", -122.42, 37.77],
    ["バンクーバー", -123.12, 49.28],
    ["東京", 139.69, 35.69],
    ["札幌", 141.35, 43.06],
    ["大阪", 135.5, 34.69],
    ["福岡", 130.4, 33.59],
    ["松本", 137.97, 36.24],
    ["高知", 133.53, 33.56],
    ["函館", 140.73, 41.77],
    ["悪石島", 129.6, 29.46],
    ["小宝島", 129.33, 29.22],
    ["那覇", 127.68, 26.21],
    ["ソウル", 126.98, 37.57],
    ["北京", 116.41, 39.9],
    ["上海", 121.47, 31.23],
    ["西安", 108.94, 34.34],
    ["成都", 104.07, 30.57],
    ["昆明", 102.83, 24.88],
    ["ハノイ", 105.85, 21.03],
    ["デリー", 77.21, 28.61],
    ["ムンバイ", 72.88, 19.08],
    ["ジャカルタ", 106.85, -6.21],
    ["マカッサル", 119.43, -5.15],
    ["アデレード", 138.6, -34.93],
    ["ポートオーガスタ", 137.77, -32.49],
    ["シドニー", 151.21, -33.87],
    ["ノーム", -165.41, 64.5],
    ["アンカレジ", -149.9, 61.22],
    ["ホノルル", -157.86, 21.31],
    ["マイアミ", -80.19, 25.76],
    ["ハバナ", -82.37, 23.11],
  ];

  function paint(canvas, frame) {
    const scale =
      (Math.min(3, window.devicePixelRatio || 1) * canvas.clientWidth) / width;
    if (!scale) return;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(canvas.width / width, canvas.height / height);
    ctx.fillStyle = "#eeeFEB";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#cfd1ca";
    for (let y = 5; y < height; y += 10)
      for (let x = 5; x < width; x += 10) ctx.fillRect(x, y, 1.3, 1.3);
    const { point, centerLon, centerLat, lonScale, latScale } =
      projection(frame);
    const halfLat = height / (2 * latScale);
    // Draw complete copies to either side of ±180 so coastlines remain continuous.
    for (const shift of [-360, 0, 360]) {
      ctx.save();
      ctx.translate(
        width / 2 - (centerLon - shift) * lonScale,
        height / 2 + centerLat * latScale,
      );
      ctx.scale(lonScale, -latScale);
      ctx.fillStyle = "#fffefa";
      ctx.strokeStyle = "#94978e";
      ctx.lineJoin = "round";
      ctx.lineWidth = 0.9 / Math.sqrt(lonScale * latScale);
      for (const polygon of land) {
        if (
          polygon.east + shift < centerLon - frame[2] / 2 ||
          polygon.west + shift > centerLon + frame[2] / 2 ||
          polygon.north < centerLat - halfLat ||
          polygon.south > centerLat + halfLat
        )
          continue;
        ctx.fill(polygon.path, "evenodd");
        ctx.stroke(polygon.path);
      }
      ctx.restore();
    }
    const occupied = [];
    const fontSize = Math.max(14, (12 * width) / canvas.clientWidth);
    ctx.font = "500 " + fontSize + 'px "Yu Gothic UI", sans-serif';
    for (const [name, lon, lat] of places) {
      const [x, y] = point([lon, lat]);
      const right = x + 7 + ctx.measureText(name).width;
      if (
        x < 12 ||
        right > width - 10 ||
        y < 32 ||
        y > height - 14 ||
        occupied.some(
          ([a, b, c]) =>
            y > b - fontSize * 1.6 &&
            y < b + fontSize * 1.6 &&
            x < c + 15 &&
            right > a - 15,
        )
      )
        continue;
      occupied.push([x, y, right]);
      ctx.fillStyle = "#5c625a";
      ctx.beginPath();
      ctx.arc(x, y, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = "#fffefa";
      ctx.strokeText(name, x + 7, y + 4);
      ctx.fillText(name, x + 7, y + 4);
    }
  }
  return paint;
})();
