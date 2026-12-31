// Seven equal steps, rounded up to 1, 2, 2.5 or 5 times a power of ten.
export function chartScale(values) {
  const raw = Math.max(...values, 7) / 7;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find(f => f * power >= raw) * power;
  const label = v => (v >= 1000 ? `${Number((v / 1000).toFixed(2))}K` : String(Number(v.toFixed(2))));
  return { max: step * 7, labels: [7, 6, 5, 4, 3, 2, 1, 0].map(i => label(step * i)) };
}
