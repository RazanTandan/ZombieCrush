// The toolbox for making sounds in code: noise, filters, ringing metal, thuds and throats. Everything is plain numbers, so it also runs in tests and in a worker.

export const RATE = 32000; // samples a second
export type Rnd = () => number;
/** The same "random" numbers for the same seed, so every computer gets the same sounds. */
export function dice(seed: number): Rnd {
  let a = Math.imul(seed + 1, 0x9e3779b1);
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const between = (r: Rnd, a: number, b: number) => a + (b - a) * r();
export const samples = (seconds: number) => new Float32Array(Math.round(seconds * RATE));
export const hiss = (r: Rnd, n: number) => Float32Array.from({ length: n }, () => r() * 2 - 1);

/** A filter whose frequency may change with every sample. */
export function filter(kind: "low" | "band" | "high") {
  let a = 0, b = 0, last = -1, g = 0;
  return (x: number, hz: number, q = 0.7) => {
    if (hz !== last) { last = hz; g = Math.tan(Math.PI * Math.min(0.48, Math.max(5, hz) / RATE)); }
    const k = 1 / q, v1 = (a + g * (x - b)) / (1 + g * (g + k)), v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b;
    return kind === "low" ? v2 : kind === "band" ? v1 * k : x - k * v1 - v2;
  };
}
/** Loudness of something that is hit: quickly up, then dying away. */
export const hit = (t: number, attack: number, decay: number) => (t < 0 ? 0 : t < attack ? t / attack : Math.exp(-(t - attack) / decay));
/** Goes through points [time 0..1, value] in straight lines. */
export const path = (...p: [number, number][]) => (k: number) => { for (let i = 1; i < p.length; i++) if (k <= p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (k - p[i - 1][0])) / (p[i][0] - p[i - 1][0]); return p[p.length - 1][1]; };

/** Something that rings when it is hit: every part has its own pitch, loudness and time to die away. */
export function ring(w: Float32Array, at: number, parts: [hz: number, loud: number, decay: number][]) {
  for (const [hz, loud, decay] of parts) {
    const from = Math.round(at * RATE), c = 2 * Math.cos((2 * Math.PI * hz) / RATE), fall = Math.exp(-1 / (decay * RATE)); let y1 = 0, y2 = -Math.sin((2 * Math.PI * hz) / RATE), e = loud;
    for (let i = from; i < w.length && e > loud * 0.001; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; w[i] += y * e; e *= fall; }
  }
}
/** A dull blow: a deep tone that drops in pitch. */
export function thud(w: Float32Array, at: number, from: number, to: number, decay: number, loud: number) {
  let turn = 0; const start = Math.round(at * RATE);
  for (let i = start; i < w.length; i++) { const t = (i - start) / RATE, e = hit(t, 0.002, decay); if (t > 0.01 && e < 0.001) break; turn += (to + (from - to) * Math.exp(-t / 0.028)) / RATE; w[i] += Math.sin(turn * 6.28319) * e * loud; }
}
/** A short burst of filtered noise. */
export function burst(w: Float32Array, r: Rnd, at: number, hz: number, q: number, attack: number, decay: number, loud: number, kind: "low" | "band" | "high" = "band") {
  const f = filter(kind), start = Math.round(at * RATE);
  for (let i = Math.max(0, start); i < w.length; i++) { const t = (i - start) / RATE, e = hit(t, attack, decay); if (t > attack && e < 0.0008) break; w[i] += f(r() * 2 - 1, hz, q) * e * loud; }
}

export interface Throat {
  seconds: number;
  /** Everything below runs from k = 0 at the start to 1 at the end. */
  pitch: (k: number) => number; loud: (k: number) => number;
  /** The shape of the mouth: how high its resonances are. 1 = a grown man, lower = a bigger body. */
  mouth: (k: number) => [number, number, number, number]; size?: number;
  /** 0 to 1. rough: torn vocal cords. breath: air. wet: bubbles. drive: how hard it is pushed. */
  rough: number; breath: number; wet: number; drive: number;
}
/** A voice: vocal cords that open and close, shaped by a throat and a mouth. */
export function throat(r: Rnd, o: Throat): Float32Array {
  const w = samples(o.seconds), n = w.length, mouth = [0, 1, 2, 3].map(() => filter("band")), soft = filter("low"), size = o.size ?? 1, LOUD = [1, 0.7, 0.4, 0.22];
  let turn = 0, tear = 1, slip = 1, even = false, bubble = 0, bubbleAt = 0, bubbleHz = 400, bubbleTurn = 0;
  for (let i = 0; i < n; i++) {
    const k = i / n; turn += (o.pitch(k) * slip) / RATE;
    if (turn >= 1) { turn -= 1; even = !even; tear = 1 - o.rough * ((even ? 0.55 : 0) + r() * 0.45); slip = 1 + (r() - 0.5) * 0.16 * o.rough; } // every beat of the cords is a little different
    const open = turn < 0.62 ? Math.sin((turn / 0.62) * Math.PI) ** 2 : 0, cords = (turn < 0.62 ? open : -0.75 * Math.exp(-(turn - 0.62) * 14)) - 0.2, air = (r() * 2 - 1) * (0.25 + 0.75 * open) * o.breath;
    let x = soft(cords * tear, 5200) + air; const m = o.mouth(k); let y = x * 0.06;
    for (let j = 0; j < 4; j++) y += mouth[j](x, m[j] * size, j ? 9 : 6) * LOUD[j];
    if (o.wet) { // bubbles in the throat: short tones that rise in pitch
      if (--bubbleAt <= 0) { bubbleAt = RATE * between(r, 0.025, 0.075); bubble = between(r, 0.4, 1) * o.wet; bubbleHz = between(r, 260, 780) * size; }
      bubbleHz *= 1.00022; bubble *= 0.9988; bubbleTurn += bubbleHz / RATE; y = y * (1 - o.wet * 0.45 + bubble * 0.8) + Math.sin(bubbleTurn * 6.28319) * bubble * 0.22;
    }
    w[i] = Math.tanh(y * o.drive) * o.loud(k);
  }
  return w;
}

/** The last touch: no hidden offset, the wanted peak, and soft edges so nothing clicks. */
export function finish(w: Float32Array, peak = 0.9, fadeIn = 0.0015, fadeOut = 0.02) {
  let sum = 0, top = 1e-9; for (const x of w) sum += x; sum /= w.length; const a = fadeIn * RATE, b = fadeOut * RATE;
  for (let i = 0; i < w.length; i++) { w[i] = (w[i] - sum) * Math.min(1, i / a, (w.length - 1 - i) / b); top = Math.max(top, Math.abs(w[i])); }
  for (let i = 0; i < w.length; i++) w[i] *= peak / top; return w;
}
/** A sound that repeats without a seam: it is run twice, and only the second time is kept, when all filters have settled. step(i) must only depend on i, 0 to n - 1. */
export function cycle(n: number, step: (i: number) => number, peak = 0.9) {
  const w = new Float32Array(n); for (let i = 0; i < n * 2; i++) { const x = step(i % n); if (i >= n) w[i - n] = x; }
  let sum = 0, top = 1e-9; for (const x of w) sum += x; sum /= n; for (const x of w) top = Math.max(top, Math.abs(x - sum)); for (let i = 0; i < n; i++) w[i] = ((w[i] - sum) * peak) / top; return w;
}

export const LEVEL = -20; // every sound is made equally loud, in decibels; the mixer decides how loud it is played
/** How loud a sound is to the ear, in decibels. laptop: on small speakers, which hardly play anything below 200 Hz. Of a short sound the loudest 0.15 seconds count. */
export function loudness(w: Float32Array, loop = false, laptop = false) {
  const deep = filter("high"), top = filter("high"), step = Math.round(RATE * 0.05), parts: number[] = []; let sum = 0;
  for (let i = 0; i < w.length; i++) { const x = deep(w[i], laptop ? 200 : 40, 0.7), y = x + 0.58 * top(x, 1700, 0.7); sum += y * y; if ((i + 1) % step === 0) { parts.push(sum); sum = 0; } }
  if (sum) parts.push(sum); let best = 0;
  if (loop) best = parts.reduce((a, b) => a + b, 0) / w.length; else for (let i = 0; i < parts.length; i++) best = Math.max(best, (parts[i] + (parts[i + 1] ?? 0) + (parts[i + 2] ?? 0)) / (step * 3));
  return 10 * Math.log10(best + 1e-12);
}
/** Makes a sound as loud as all others, for headphones and laptop speakers together. */
export function even(w: Float32Array, loop = false) { const g = 10 ** ((LEVEL - (loudness(w, loop) + loudness(w, loop, true)) / 2) / 20); for (let i = 0; i < w.length; i++) w[i] *= g; return w; }
