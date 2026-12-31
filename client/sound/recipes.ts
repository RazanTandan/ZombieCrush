// The sounds of the island: wind, waves and birds, made in code with the toolbox in tone.ts. Cars and zombies come from the files in sounds/ (see files.ts).
import { between, cycle, dice, even, filter, finish, hiss, path, RATE, samples, throat, type Rnd } from "./tone";

/** many: how many versions there are. loop: repeats without a seam. */
export interface Recipe { many: number; loop?: boolean; make: (r: Rnd, version: number) => Float32Array }
const TAU = 6.28319;

/** Adds one sound to another, at seconds after its start. */
const mix = (into: Float32Array, w: Float32Array, at: number, loud: number) => { const o = Math.round(at * RATE); for (let i = 0; i < w.length && i + o < into.length; i++) into[i + o] += w[i] * loud; return into; };

export const RECIPES = {
  // ---------- the island ----------
  /** Wind over dry grass. It swells and dies down within its 9 seconds. */
  wind: { many: 1, loop: true, make: (r) => { const n = RATE * 9, noise = hiss(r, n), a = filter("band"), b = filter("low"), c = filter("band"); return cycle(n, (i) => { const t = (i / n) * TAU, g = 0.55 + 0.25 * Math.sin(t) + 0.2 * Math.sin(t * 3 + 1.3); return a(noise[i], 330 + 210 * g, 1.6) * g + b(noise[i], 190) * 0.5 + c(noise[i], 3100, 0.7) * 0.1 * g * g; }); } },
  /** Waves on the beach: three in 13 seconds, never evenly. */
  sea: { many: 1, loop: true, make: (r) => {
    const n = RATE * 13, noise = hiss(r, n), a = filter("low"), b = filter("band"), c = filter("band"), waves = [[0.04, 1], [0.37, 0.75], [0.69, 0.9]];
    return cycle(n, (i) => { let roll = 0.12, foam = 0.05; for (const [at, big] of waves) { const t = (((i / n - at) % 1) + 1) % 1; const s = t * 13; roll += big * Math.min(1, s / 1.3) * Math.exp(-Math.max(0, s - 1.3) / 0.9); foam += big * (s < 1 ? 0 : Math.min(1, (s - 1) / 0.5) * Math.exp(-(s - 1) / 1.7)); } return a(noise[i], 260 + 500 * roll, 0.7) * roll * 1.2 + b(noise[i], 900 + 700 * roll, 0.6) * roll * 0.8 + c(noise[i], 3600, 0.6) * foam * 0.75; });
  } },
  /** Small birds: a few whistled notes, a different little tune each. Every note glides and none comes exactly on time: even, straight ones sound like a computer game. */
  bird: { many: 10, make: (r, v) => {
    const notes = 2 + Math.floor(r() * 5), w = samples(0.25 + notes * 0.2), base = between(r, 2300, 4000), same = r() < 0.45, step = between(r, 0.1, 0.16), glide = () => (r() < 0.6 ? between(r, 0.58, 0.8) : between(r, 1.22, 1.5)); let from = base, to = base * glide(), late = 0;
    for (let j = 0; j < notes; j++) { if (!same && j) { from = base * between(r, 0.8, 1.3); to = from * glide(); } late += r() * 0.035; const long = between(r, 0.05, 0.11), o = Math.round((0.01 + j * step + late) * RATE), n = Math.round(long * RATE), trill = v % 3 === 2 ? between(r, 40, 70) : 0; let turn = 0;
      for (let i = 0; i < n && i + o < w.length; i++) { const k = i / n, hz = (from + (to - from) * k) * (1 + (trill ? 0.06 * Math.sin((i / RATE) * trill * TAU) : 0)); turn += hz / RATE; w[i + o] += (Math.sin(turn * TAU) + 0.12 * Math.sin(turn * 2 * TAU)) * Math.sin(k * Math.PI) ** 1.3 * between(r, 0.97, 1); } }
    return finish(w, 0.8);
  } },
  /** A crow: hoarse. */
  crow: { many: 4, make: (r) => { const n = 1 + Math.floor(r() * 3), w = samples(0.12 + n * 0.42), p = between(r, 420, 520); for (let i = 0; i < n; i++) mix(w, throat(r, { seconds: between(r, 0.24, 0.32), pitch: path([0, p], [0.3, p * 1.12], [1, p * 0.8]), loud: path([0, 0], [0.12, 1], [0.7, 0.8], [1, 0]), mouth: () => [1150, 1750, 2900, 4200], rough: 0.9, breath: 0.5, wet: 0, drive: 3 }), 0.02 + i * 0.4, 1); return finish(w); } },
  /** Gulls near the sea. */
  gull: { many: 5, make: (r) => { const n = 2 + Math.floor(r() * 3), w = samples(0.15 + n * 0.34), p = between(r, 900, 1150); for (let i = 0; i < n; i++) mix(w, throat(r, { seconds: between(r, 0.2, 0.3), pitch: path([0, p * 0.8], [0.25, p * 1.25], [1, p * 0.85]), loud: path([0, 0], [0.15, 1], [0.6, 0.7], [1, 0]), mouth: () => [1500, 2400, 3500, 5000], rough: 0.35, breath: 0.25, wet: 0, drive: 2 }), 0.02 + i * 0.32, 1 - i * 0.12); return finish(w, 0.8); } },

} satisfies Record<string, Recipe>;

export type SoundName = keyof typeof RECIPES;
export const NAMES = /* @__PURE__ */ Object.keys(RECIPES) as SoundName[];
/** Makes one version of a sound. Always the same numbers for the same name and version. */
export const make = (name: SoundName, version: number) => { const r: Recipe = RECIPES[name]; return even(r.make(dice(([...name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 1e9) + version * 977), version), r.loop); };
