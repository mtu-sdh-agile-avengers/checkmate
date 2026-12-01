/**
 * Round numbers for a chart's value axis: 4-6 ticks with a "nice" step (1, 2 or 5 times a power
 * of ten: 10, 20, 50, 100…) that cover `low`..`high`. Lowest first.
 *
 * niceTicks(1398, 1512) -> [1350, 1400, 1450, 1500, 1550]
 */
export function niceTicks(low: number, high: number, target = 4): number[] {
  const rough = Math.max(high - low, 1) / target;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 5, 10].map((m) => m * power).find((candidate) => candidate >= rough) ?? 10 * power;
  const first = Math.floor(low / step) * step;
  const last = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let value = first; value <= last + step / 2; value += step) ticks.push(Math.round(value));
  return ticks;
}

/**
 * Which of `count` points get a label on the time axis: up to `labels` of them, spread evenly,
 * always the first and the last. pickLabelIndices(30, 5) -> [0, 7, 15, 22, 29]
 */
export function pickLabelIndices(count: number, labels = 5): number[] {
  if (count <= 0) return [];
  const shown = Math.min(labels, count);
  if (shown === 1) return [0];
  const indices = Array.from({ length: shown }, (_, k) =>
    Math.round((k * (count - 1)) / (shown - 1)),
  );
  return [...new Set(indices)];
}
