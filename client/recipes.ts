// Every sound of the game, made from the toolbox in tone.ts. Nothing is downloaded.
import { FIRE } from "./rates";
import { between, burst, cycle, dice, even, filter, finish, hiss, hit, path, RATE, ring, samples, thud, type Rnd } from "./tone";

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

// ---------- things that hit each other ----------
/** Sheet metal: many parts that do not fit together, so it never sounds like a bell. */
const sheet = (r: Rnd, many: number, from: number, to: number, decay: number): [number, number, number][] => Array.from({ length: many }, () => { const k = r(), hz = from * (to / from) ** k; return [hz, between(r, 0.3, 1) / (1 + k * 2), decay * between(r, 0.4, 1.3) * (1 - k * 0.6)]; });

export const RECIPES = {
  buggy0: { many: 1, loop: true, make: (r) => motor(r, { ...BUGGY, fire: FIRE.buggy[0], count: 32, rough: 0.8, clatter: 0.75 }) },
  buggy1: { many: 1, loop: true, make: (r) => motor(r, { ...BUGGY, fire: FIRE.buggy[1], count: 72 }) },
  buggy2: { many: 1, loop: true, make: (r) => motor(r, { ...BUGGY, fire: FIRE.buggy[2], count: 128, beat: 0.0015, clatter: 0.4, air: 0.5, drive: 2 }) },
  /** Loose bits all over the old buggy. */
  rattle: { many: 1, loop: true, make: (r) => {
    const n = RATE * 2, one = new Float32Array(n * 2); for (let i = 0; i < 46; i++) ring(one, (i + r() * 0.8) * (2 / 46), sheet(r, 4, 1500, 6200, 0.018).map(([h, l, d]) => [h, l * between(r, 0.15, 1) ** 2, d]));
    const f = filter("high"); return cycle(n, (i) => f(one[i] + one[i + n], 900), 0.8);
  } },
  diesel0: { many: 1, loop: true, make: (r) => motor(r, { ...DIESEL, fire: FIRE.diesel[0], count: 36, clatter: 1.3, rough: 0.5 }) },
  diesel1: { many: 1, loop: true, make: (r) => motor(r, { ...DIESEL, fire: FIRE.diesel[1], count: 60 }) },
  diesel2: { many: 1, loop: true, make: (r) => motor(r, { ...DIESEL, fire: FIRE.diesel[2], count: 96, beat: 0.003, clatter: 0.6, air: 0.35 }) },
  /** Dusti's turbo lets off air when it changes gear. */
  valve: { many: 3, make: (r) => { const w = samples(0.42), f = filter("band"), hz = path([0, between(r, 2600, 3300)], [1, 1100]); for (let i = 0; i < w.length; i++) { const k = i / w.length; w[i] = f(r() * 2 - 1, hz(k), 1.1) * hit(k * 0.42, 0.012, 0.1) * (1 + 0.3 * Math.sin(k * 210)); } return finish(w); } },
  /** Sanku ko Gadi: no explosions, only a soft whine. All parts fit a whole number of times into the loop. */
  electric: { many: 1, loop: true, make: (r) => {
    const n = RATE, parts: [number, number][] = [[220, 1], [440, 0.42], [663, 0.1], [1320, 0.16], [1326, 0.12], [2640, 0.05]], turn = parts.map(() => r() * TAU), noise = hiss(r, n), f = filter("band");
    return cycle(n, (i) => { let y = f(noise[i], 1320, 3) * 0.05; parts.forEach(([hz, loud], j) => { y += Math.sin((i / n) * hz * TAU + turn[j]) * loud * (1 + 0.12 * Math.sin((i / n) * TAU * (2 + j))); }); return y; }, 0.8);
  } },
  /** Its cooling fan, for when it stands still. */
  fan: { many: 1, loop: true, make: (r) => { const n = RATE * 1.5, noise = hiss(r, n), a = filter("band"), b = filter("low"); return cycle(n, (i) => a(noise[i], 520, 0.8) * 0.5 + b(noise[i], 160) * 0.8 + Math.sin((i / n) * 150 * TAU) * 0.12, 0.7); } },

  // ---------- driving ----------
  /** Tyres on dirt: a dull rumble with small stones in it. */
  dirt: { many: 1, loop: true, make: (r) => {
    const n = RATE * 2.5, noise = hiss(r, n), grit = new Float32Array(n); for (let i = 0; i < 420; i++) { const at = Math.floor(r() * n), loud = between(r, 0.1, 1) ** 3 * 3; for (let j = 0; j < 90; j++) grit[(at + j) % n] += (r() * 2 - 1) * loud * Math.exp(-j / 22); }
    const a = filter("low"), b = filter("band"), c = filter("band"); return cycle(n, (i) => a(noise[i], 150, 0.9) * 2.2 + b(noise[i], 420, 0.6) * 0.5 + c(grit[i], 2300, 0.8) * 0.9);
  } },
  /** Tyres that slide sideways: the ground tears. */
  skid: { many: 1, loop: true, make: (r) => {
    const n = RATE * 2, noise = hiss(r, n), a = filter("band"), b = filter("band"), c = filter("low"); let grit = 0;
    return cycle(n, (i) => { if (i === 0) grit = 0; grit += (Math.abs(noise[(i * 7) % n]) ** 6 - grit) * 0.02; const k = 0.7 + 0.3 * Math.sin((i / n) * TAU * 9) * Math.sin((i / n) * TAU * 5 + 1); return a(noise[i], 780, 0.9) * k + b(noise[i], 2100, 0.8) * (0.25 + grit * 1.4) + c(noise[i], 190, 0.8) * 0.9; });
  } },
  /** Air around the car at speed. */
  rush: { many: 1, loop: true, make: (r) => { const n = RATE * 4, noise = hiss(r, n), a = filter("band"), b = filter("low"); return cycle(n, (i) => { const t = (i / n) * TAU; return a(noise[i], 620 + 180 * Math.sin(t * 2) + 90 * Math.sin(t * 5 + 1), 0.7) * (0.8 + 0.2 * Math.sin(t * 3 + 2)) + b(noise[i], 260) * 0.7; }); } },
  /** A wheel that hits a bump. */
  knock: { many: 5, make: (r) => { const w = samples(0.24); thud(w, 0, between(r, 150, 190), between(r, 62, 80), 0.045, 1); ring(w, 0.002, sheet(r, 5, 240, 1300, 0.035).map(([h, l, d]) => [h, l * 0.22, d])); burst(w, r, 0, 420, 0.8, 0.002, 0.02, 0.5); return finish(w); } },
  /** The whole car comes down. */
  land: { many: 4, make: (r) => {
    const w = samples(0.75); thud(w, 0, 130, between(r, 40, 48), 0.13, 1.2); burst(w, r, 0, 260, 0.7, 0.003, 0.07, 2.2, "low"); burst(w, r, 0, 620, 0.8, 0.002, 0.05, 1); burst(w, r, 0.02, 1500, 0.7, 0.01, 0.12, 0.3);
    ring(w, 0.004, sheet(r, 9, 160, 1900, 0.09).map(([h, l, d]) => [h, l * 0.16, d])); for (let i = 0; i < 6; i++) ring(w, 0.05 + r() * 0.3, sheet(r, 3, 900, 4200, 0.02).map(([h, l, d]) => [h, l * 0.1, d])); return finish(w);
  } },
  /** Metal against something hard. */
  crash: { many: 5, make: (r) => {
    const w = samples(1.15); thud(w, 0, 170, between(r, 48, 60), 0.1, 1.1); burst(w, r, 0, 1700, 0.5, 0.001, 0.045, 1.5); burst(w, r, 0.004, 420, 0.6, 0.002, 0.11, 1.5);
    ring(w, 0, sheet(r, 22, 170, 3900, 0.17).map(([h, l, d]) => [h, l * 0.24, d])); ring(w, between(r, 0.05, 0.09), sheet(r, 12, 260, 3000, 0.12).map(([h, l, d]) => [h, l * 0.17, d]));
    for (let i = 0; i < 16; i++) { const at = 0.1 + r() ** 1.6 * 0.8; ring(w, at, sheet(r, 3, 1300, 6500, 0.03).map(([h, l, d]) => [h, l * 0.16 * (1.1 - at), d])); } // bits that fall off
    for (let i = 0; i < w.length; i++) w[i] = Math.tanh(w[i] * 1.3); return finish(w, 0.9, 0.0008, 0.08);
  } },
} satisfies Record<string, Recipe>;

export type SoundName = keyof typeof RECIPES;
export const NAMES = /* @__PURE__ */ Object.keys(RECIPES) as SoundName[];
/** Makes one version of a sound. Always the same numbers for the same name and version. */
export const make = (name: SoundName, version: number) => { const r: Recipe = RECIPES[name]; return even(r.make(dice(([...name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 1e9) + version * 977), version), r.loop); };
