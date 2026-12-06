// Coordinates on the board stay independent of window size and device pixel ratio.
globalThis.atlasGeometry = (() => {
  const width = 900;
  const height = 540;
  const length = ([x, y], [u, v]) => Math.hypot(u - x, v - y);

  function projection([centerLon, centerLat, span]) {
    const lonScale = width / span;
    const latScale = lonScale / Math.cos((centerLat * Math.PI) / 180);
    // Longitudes may exceed 180 in a viewport that crosses the date line.
    function point([lon, lat]) {
      const delta = lon - centerLon - 360 * Math.round((lon - centerLon) / 360);
      return [
        width / 2 + delta * lonScale,
        height / 2 - (lat - centerLat) * latScale,
      ];
    }
    return { point, lonScale, latScale, centerLon, centerLat };
  }

  function target(question, frame) {
    const { point } = projection(frame);
    if (question.axis === "lat") {
      const y = point([frame[0], question.value])[1];
      return [
        [0, y],
        [width, y],
      ];
    }
    if (question.axis === "lon") {
      const x = point([question.value, frame[1]])[0];
      return [
        [x, 0],
        [x, height],
      ];
    }
    return (question.path ?? globalThis.atlasMapData.paths[question.id]).map(
      point,
    );
  }

  function sample(points, n = 96) {
    if (!points.length) return [];
    const distances = [0];
    for (let i = 1; i < points.length; i++)
      distances.push(distances[i - 1] + length(points[i - 1], points[i]));
    const total = distances.at(-1);
    if (!total) return [];
    let right = 1;
    return Array.from({ length: n }, (_, index) => {
      const at = (total * index) / (n - 1);
      while (right < points.length - 1 && distances[right] <= at) right++;
      const t =
        (at - distances[right - 1]) /
        (distances[right] - distances[right - 1] || 1);
      const a = points[right - 1],
        b = points[right];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    });
  }

  function score(stroke, reference, kind) {
    const a = sample(stroke),
      b = sample(reference);
    if (!a.length || !b.length) return 0;
    // Equal arc-length samples compare the whole route, including its ends.
    // Trying both orders allows left-handed play and reverse traversal.
    const tolerance = kind === "guide" ? 13.5 : 0;
    function rms(reverse) {
      let sum = 0;
      for (let i = 0; i < a.length; i++) {
        const distance = length(a[i], b[reverse ? b.length - 1 - i : i]);
        sum += Math.max(0, distance - tolerance) ** 2;
      }
      return Math.sqrt(sum / a.length);
    }
    const error = Math.min(rms(false), rms(true));
    // Scale to the shorter of board height and target length so a tiny fragment
    // of a short, curved feature cannot earn a high score by proximity alone.
    const routeLength = reference
      .slice(1)
      .reduce((sum, p, i) => sum + length(p, reference[i]), 0);
    const scale = Math.min(height, routeLength) * 0.46;
    return Math.max(0, Math.min(100, Math.round(100 * (1 - error / scale))));
  }

  function feedback(stroke, reference, axis) {
    if (!axis) return "曲がる場所と両端を、破線のお手本と見比べよう。";
    const across = axis === "lat" ? 0 : 1;
    const along = stroke.map((p) => p[across]);
    let low = Infinity,
      high = -Infinity;
    for (const v of along) {
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
    if (high - low < (axis === "lat" ? width : height) * 0.8)
      return "もう少し長く。次は地図の端から端まで引いてみよう。";
    const points = sample(stroke);
    const offset =
      points.reduce(
        (sum, p) => sum + p[1 - across] - reference[0][1 - across],
        0,
      ) / points.length;
    if (Math.abs(offset) < 12)
      return "お手本とほぼ同じ位置。両端や線の揺れも見比べよう。";
    const side =
      axis === "lat" ? (offset > 0 ? "南" : "北") : offset > 0 ? "東" : "西";
    return "描いた線は、平均するとお手本より" + side + "寄り。";
  }
  return { width, height, projection, target, score, feedback };
})();
