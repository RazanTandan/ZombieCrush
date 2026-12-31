// The sounds that are still made in code, from the toolbox in tone.ts. Sound files take their place one by one.
import { FIRE } from "./rates";
import { between, cycle, dice, even, filter, finish, hiss, path, RATE, samples, throat, type Rnd } from "./tone";

/** many: how many versions there are. loop: repeats without a seam. */
export interface Recipe { many: number; loop?: boolean; make: (r: Rnd, version: number) => Float32Array }
const TAU = 6.28319;

// ---------- engines ----------
interface Motor { fire: number; count: number; uneven: number[]; body: [hz: number, q: number, loud: number][]; beat: number; low: number; clatter: number; clatterHz: number; rough: number; air: number; drive: number }
/** A piston engine at one speed. fire: explosions a second. Every one gives the exhaust and the metal around it a kick. */
function motor(r: Rnd, o: Motor) {
  const n = Math.round((RATE * o.count) / o.fire), gap = n / o.count, noise = hiss(r, n), kick = new Float32Array(n), tick = new Float32Array(n);
  for (let k = 0; k < o.count; k++) {
    const loud = o.uneven[k % o.uneven.length] * (1 + (r() - 0.5) * o.rough), at = Math.round((k + (r() - 0.5) * 0.1 * o.rough) * gap), knock = 0.5 + r() * 0.8;
    for (let i = 0; i < gap * 2.5; i++) { const t = i / RATE, j = (at + i + n) % n; kick[j] += loud * (t / o.beat) * Math.exp(1 - t / o.beat); tick[j] += knock * Math.exp(-t / 0.0028); }
  }
  let mean = 0; for (const x of kick) mean += x; mean /= n;
  const body = o.body.map(() => filter("band")), low = filter("low"), top = filter("band"), hum = filter("high");
  return cycle(n, (i) => {
    const x = kick[i] - mean + noise[i] * o.air * kick[i]; let y = low(x, 110) * o.low; o.body.forEach(([hz, q, loud], j) => { y += body[j](x, hz, q) * loud; });
    return hum(Math.tanh((y + top(noise[i] * tick[i], o.clatterHz, 1.4) * o.clatter) * o.drive), 24);
  });
}
/** Old Buggy: four tired cylinders and a leaking exhaust. */
const BUGGY: Omit<Motor, "fire" | "count"> = { uneven: [1, 0.72, 0.94, 0.6], body: [[92, 2.5, 0.8], [185, 3, 0.95], [310, 3.5, 0.9], [560, 3, 0.7], [1150, 2, 0.4]], beat: 0.0022, low: 0.4, clatter: 0.5, clatterHz: 2600, rough: 0.5, air: 0.35, drive: 1.5 };
/** Dusti: a big, slow diesel. Deep, with the hard knock of diesel fuel. */
const DIESEL: Omit<Motor, "fire" | "count"> = { uneven: [1, 0.8, 0.95, 0.74, 1, 0.84], body: [[52, 2, 0.8], [88, 2.5, 0.9], [150, 3, 1.1], [245, 3, 1.1], [430, 2.5, 0.75], [760, 2, 0.35]], beat: 0.0034, low: 0.5, clatter: 0.95, clatterHz: 1750, rough: 0.35, air: 0.25, drive: 1.9 };

// ---------- zombies ----------
type Mouth = [number, number, number, number];
const say = (a: Mouth, b: Mouth) => (k: number): Mouth => [0, 1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * k) as Mouth;
const UH: Mouth = [560, 980, 2350, 3300], OH: Mouth = [420, 760, 2250, 3200], AH: Mouth = [780, 1250, 2500, 3500], EH: Mouth = [620, 1750, 2600, 3600], NN: Mouth = [300, 1150, 2200, 3100];
const mix = (into: Float32Array, w: Float32Array, at: number, loud: number) => { const o = Math.round(at * RATE); for (let i = 0; i < w.length && i + o < into.length; i++) into[i + o] += w[i] * loud; return into; };

export const RECIPES = {
  buggy0: { many: 1, loop: true, make: (r) => motor(r, { ...BUGGY, fire: FIRE.buggy[0], count: 32, rough: 0.8, clatter: 0.75 }) },
  buggy1: { many: 1, loop: true, make: (r) => motor(r, { ...BUGGY, fire: FIRE.buggy[1], count: 72 }) },
  buggy2: { many: 1, loop: true, make: (r) => motor(r, { ...BUGGY, fire: FIRE.buggy[2], count: 128, beat: 0.0015, clatter: 0.4, air: 0.5, drive: 2 }) },
  diesel0: { many: 1, loop: true, make: (r) => motor(r, { ...DIESEL, fire: FIRE.diesel[0], count: 36, clatter: 1.3, rough: 0.5 }) },
  diesel1: { many: 1, loop: true, make: (r) => motor(r, { ...DIESEL, fire: FIRE.diesel[1], count: 60 }) },
  diesel2: { many: 1, loop: true, make: (r) => motor(r, { ...DIESEL, fire: FIRE.diesel[2], count: 96, beat: 0.003, clatter: 0.6, air: 0.35 }) },
  /** Sanku ko Gadi: no explosions, only a soft whine. All parts fit a whole number of times into the loop. */
  electric: { many: 1, loop: true, make: (r) => {
    const n = RATE, parts: [number, number][] = [[220, 1], [440, 0.42], [663, 0.1], [1320, 0.16], [1326, 0.12], [2640, 0.05]], turn = parts.map(() => r() * TAU), noise = hiss(r, n), f = filter("band");
    return cycle(n, (i) => { let y = f(noise[i], 1320, 3) * 0.05; parts.forEach(([hz, loud], j) => { y += Math.sin((i / n) * hz * TAU + turn[j]) * loud * (1 + 0.12 * Math.sin((i / n) * TAU * (2 + j))); }); return y; }, 0.8);
  } },
  /** Its cooling fan, for when it stands still. */
  fan: { many: 1, loop: true, make: (r) => { const n = RATE * 1.5, noise = hiss(r, n), a = filter("band"), b = filter("low"); return cycle(n, (i) => a(noise[i], 520, 0.8) * 0.5 + b(noise[i], 160) * 0.8 + Math.sin((i / n) * 150 * TAU) * 0.12, 0.7); } },

  // ---------- zombies that are alive ----------
  /** Far away, wandering: long, tired, breathy. */
  growl: { many: 7, make: (r) => { const p = between(r, 74, 98), s = between(r, 0.9, 1.5); return finish(throat(r, { seconds: s, pitch: path([0, p], [0.35, p * between(r, 1.08, 1.3)], [1, p * 0.78]), loud: path([0, 0], [0.22, 0.8], [0.45, 1], [0.8, 0.6], [1, 0]), mouth: say(r() < 0.5 ? OH : NN, UH), size: between(r, 0.86, 1), rough: 0.75, breath: 0.4, wet: 0.2, drive: 2.2 })); } },
  hiss: { many: 6, make: (r) => { const p = between(r, 170, 230), s = between(r, 0.45, 0.8); return finish(throat(r, { seconds: s, pitch: path([0, p], [0.5, p * between(r, 1.15, 1.4)], [1, p * 0.85]), loud: path([0, 0], [0.12, 1], [0.6, 0.8], [1, 0]), mouth: say(NN, EH), size: 1.15, rough: 0.9, breath: 0.95, wet: 0.1, drive: 2.4 })); } },
  /** Chasing: louder, angrier, from the throat. */
  snarl: { many: 7, make: (r) => { const p = between(r, 105, 140), s = between(r, 0.5, 0.95); return finish(throat(r, { seconds: s, pitch: path([0, p * 0.85], [0.3, p * between(r, 1.25, 1.5)], [0.7, p * 1.15], [1, p * 0.8]), loud: path([0, 0], [0.08, 1], [0.65, 0.9], [1, 0]), mouth: say(UH, r() < 0.5 ? AH : OH), size: between(r, 0.9, 1), rough: 0.8, breath: 0.5, wet: 0.15, drive: 2.6 })); } },
  shriek: { many: 6, make: (r) => { const p = between(r, 230, 290), s = between(r, 0.4, 0.65); return finish(throat(r, { seconds: s, pitch: path([0, p * 0.85], [0.25, p * between(r, 1.2, 1.4)], [0.75, p * 1.1], [1, p * 0.8]), loud: path([0, 0], [0.12, 1], [0.6, 0.75], [1, 0]), mouth: say(EH, AH), size: 1.08, rough: 0.7, breath: 0.8, wet: 0, drive: 2 })); } },
  /** The giant: a chest as big as a car. */
  rumble: { many: 4, make: (r) => { const p = between(r, 44, 54), s = between(r, 1.7, 2.3); return finish(throat(r, { seconds: s, pitch: path([0, p], [0.4, p * 1.2], [1, p * 0.75]), loud: path([0, 0], [0.2, 0.9], [0.5, 1], [1, 0]), mouth: say(OH, UH), size: 0.62, rough: 0.85, breath: 0.45, wet: 0.25, drive: 3 })); } },
  roar: { many: 4, make: (r) => { const p = between(r, 62, 74), s = between(r, 1.6, 2.1); return finish(throat(r, { seconds: s, pitch: path([0, p * 0.8], [0.18, p * 1.45], [0.6, p * 1.25], [1, p * 0.7]), loud: path([0, 0], [0.09, 1], [0.7, 0.9], [1, 0]), mouth: say(UH, AH), size: 0.68, rough: 0.9, breath: 0.55, wet: 0.1, drive: 3.4 })); } },

  // ---------- hits and deaths ----------
  /** Layer 3: the voice, which breaks off. Walker: low and tired. */
  walker: { many: 7, make: (r, v) => { const p = between(r, 92, 124), s = between(r, 0.34, 0.6), wet = v % 3 === 1; return finish(throat(r, { seconds: s, pitch: path([0, p * 1.12], [0.2, p * between(r, 1.15, 1.35)], [1, p * between(r, 0.62, 0.8)]), loud: path([0, 0], [0.06, 1], [0.7, 0.85], [1, 0.75]), mouth: say(v % 2 ? AH : UH, OH), size: between(r, 0.88, 1), rough: 0.6, breath: 0.35, wet: wet ? 0.75 : 0.2, drive: 2.8 }), 0.9, 0.004, 0.012); } },
  /** Runner: a sharp screech. */
  runner: { many: 7, make: (r, v) => { const p = between(r, 320, 420), s = between(r, 0.2, 0.32); return finish(throat(r, { seconds: s, pitch: path([0, p * 0.8], [0.3, p * between(r, 1.25, 1.5)], [1, p * between(r, 0.85, 1.15)]), loud: path([0, 0], [0.07, 1], [1, 0.75]), mouth: say(v % 2 ? EH : AH, EH), size: 1.15, rough: 0.6, breath: 0.75, wet: 0, drive: 2.2 }), 0.9, 0.004, 0.012); } },
  /** Giant: falls in pitch for two seconds. */
  giant: { many: 5, make: (r) => {
    const p = between(r, 82, 98), s = between(r, 1.75, 2.15), w = samples(s + 0.2); mix(w, throat(r, { seconds: s, pitch: path([0, p * 0.9], [0.1, p * 1.5], [0.45, p], [1, p * 0.36]), loud: path([0, 0], [0.05, 1], [0.7, 0.95], [1, 0.25]), mouth: say(AH, OH), size: 0.66, rough: 0.9, breath: 0.5, wet: 0.25, drive: 3.6 }), 0, 0.85);
    for (let i = 0; i < w.length; i++) w[i] = Math.tanh(w[i] * 1.2); return finish(w, 0.9, 0.004, 0.2);
  } },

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
