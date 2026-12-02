export function getChartTickIndexes(points, minGap, maxLabels) {
  if (points.length === 0) return new Set();

  const last = points.length - 1;
  const span = points[last].x - points[0].x;
  if (span < minGap) return new Set([last]);

  const gap = Math.max(minGap, span / maxLabels);
  const ticks = new Set([0]);
  let previousX = points[0].x;
  for (let i = 1; i < last && ticks.size < maxLabels - 1; i++) {
    const { x } = points[i];
    if (x - previousX < gap) continue;
    if (points[last].x - x < minGap) break;
    ticks.add(i);
    previousX = x;
  }

  ticks.add(last);
  return ticks;
}
