// Measures how loud a sound is, in plain numbers, so it also runs in tests.

export const RATE = 32000; // samples a second

/** A filter whose frequency may change with every sample. */
function filter(kind: "low" | "band" | "high") {
  let a = 0, b = 0, last = -1, g = 0;
  return (x: number, hz: number, q = 0.7) => {
    if (hz !== last) { last = hz; g = Math.tan(Math.PI * Math.min(0.48, Math.max(5, hz) / RATE)); }
    const k = 1 / q, v1 = (a + g * (x - b)) / (1 + g * (g + k)), v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b;
    return kind === "low" ? v2 : kind === "band" ? v1 * k : x - k * v1 - v2;
  };
}
/** Goes through points [time 0..1, value] in straight lines. */
export const path = (...p: [number, number][]) => (k: number) => { for (let i = 1; i < p.length; i++) if (k <= p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (k - p[i - 1][0])) / (p[i][0] - p[i - 1][0]); return p[p.length - 1][1]; };

export const LEVEL = -20; // in decibels: a sound played at this loudness stays as it is in its file
/** How loud a sound is to the ear, in decibels. laptop: on small speakers, which hardly play anything below 200 Hz. Of a short sound the loudest 0.15 seconds count. */
export function loudness(w: Float32Array, loop = false, laptop = false) {
  const deep = filter("high"), top = filter("high"), step = Math.round(RATE * 0.05), parts: number[] = []; let sum = 0;
  for (let i = 0; i < w.length; i++) { const x = deep(w[i], laptop ? 200 : 40, 0.7), y = x + 0.58 * top(x, 1700, 0.7); sum += y * y; if ((i + 1) % step === 0) { parts.push(sum); sum = 0; } }
  if (sum) parts.push(sum); let best = 0;
  if (loop) best = parts.reduce((a, b) => a + b, 0) / w.length; else for (let i = 0; i < parts.length; i++) best = Math.max(best, (parts[i] + (parts[i + 1] ?? 0) + (parts[i + 2] ?? 0)) / (step * 3));
  return 10 * Math.log10(best + 1e-12);
}
