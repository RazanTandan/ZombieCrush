// Every sound of the game, made from the toolbox in tone.ts. Nothing is downloaded.
import { FIRE } from "./rates";
import { between, burst, cycle, dice, even, filter, finish, hiss, hit, path, RATE, ring, samples, throat, thud, type Rnd } from "./tone";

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

// ---------- zombies ----------
type Mouth = [number, number, number, number];
const say = (a: Mouth, b: Mouth) => (k: number): Mouth => [0, 1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * k) as Mouth;
const UH: Mouth = [560, 980, 2350, 3300], OH: Mouth = [420, 760, 2250, 3200], AH: Mouth = [780, 1250, 2500, 3500], EH: Mouth = [620, 1750, 2600, 3600], NN: Mouth = [300, 1150, 2200, 3100];
const mix = (into: Float32Array, w: Float32Array, at: number, loud: number) => { const o = Math.round(at * RATE); for (let i = 0; i < w.length && i + o < into.length; i++) into[i + o] += w[i] * loud; return into; };
/** A dry crack: a few very short snaps, one after the other. */
function crack(w: Float32Array, r: Rnd, at: number, loud: number) { const n = 3 + Math.floor(r() * 4); for (let i = 0; i < n; i++) { const t = at + r() ** 1.5 * 0.075, l = loud * between(r, 0.4, 1); burst(w, r, t, between(r, 1100, 3400), 1.6, 0.0004, between(r, 0.003, 0.009), l * 2.4); ring(w, t, [[between(r, 700, 1900), l * 0.22, 0.006]]); } }
/** Something soft and wet that is pressed flat. */
function squash(w: Float32Array, r: Rnd, at: number, seconds: number, loud: number) {
  const a = filter("band"), b = filter("low"), o = Math.round(at * RATE), n = Math.round(seconds * RATE), from = between(r, 1100, 1700), beat = between(r, 34, 60); let turn = r() * 6;
  for (let i = 0; i < n && i + o < w.length; i++) { const k = i / n, x = r() * 2 - 1; turn += (beat * (1 - k * 0.5) * TAU) / RATE; w[i + o] += (a(x, from * (1 - k) ** 1.6 + 260, 2.2) * 1.5 + b(x, 420) * 0.7) * hit(k * seconds, 0.012, seconds * 0.4) * (0.45 + 0.55 * Math.sin(turn) ** 2) * loud; }
}

// ---------- music ----------
/** A note of a battered brass band. */
function horn(w: Float32Array, r: Rnd, at: number, hz: number, seconds: number, loud: number, bright = 1) {
  const o = Math.round(at * RATE), n = Math.round(seconds * RATE), low = filter("low"), detune = [0.996, 1, 1.0045].map((d) => ({ d, t: r() }));
  for (let i = 0; i < n && i + o < w.length; i++) { const t = i / RATE, e = Math.min(1, t / 0.035) * Math.min(1, (n - i) / (RATE * 0.09)) * (0.75 + 0.25 * Math.exp(-t * 6)); let x = 0; for (const q of detune) { q.t = (q.t + (hz * q.d * (1 + 0.004 * Math.sin(t * 33) * Math.min(1, t * 3))) / RATE) % 1; x += q.t * 2 - 1; } w[i + o] += low(x / 3, hz * (1.5 + 5.5 * e * bright), 0.9) * e * loud; }
}
/** A low drum. */
const drum = (w: Float32Array, r: Rnd, at: number, loud: number) => { thud(w, at, 165, 62, 0.13, loud); burst(w, r, at, 420, 0.7, 0.001, 0.05, loud * 1.4, "low"); burst(w, r, at, 1800, 0.8, 0.001, 0.02, loud * 0.35); };
const NOTE = (n: number) => 220 * 2 ** (n / 12); // half steps above a low A

export const RECIPES = {
  buggy0: { many: 1, loop: true, make: (r) => motor(r, { ...BUGGY, fire: FIRE.buggy[0], count: 32, rough: 0.8, clatter: 0.75 }) },
  buggy1: { many: 1, loop: true, make: (r) => motor(r, { ...BUGGY, fire: FIRE.buggy[1], count: 72 }) },
  buggy2: { many: 1, loop: true, make: (r) => motor(r, { ...BUGGY, fire: FIRE.buggy[2], count: 128, beat: 0.0015, clatter: 0.4, air: 0.5, drive: 2 }) },
  /** Loose bits all over the old buggy: a dull clatter. Ringing metal here sounds like a tin full of coins. */
  rattle: { many: 1, loop: true, make: (r) => {
    const n = RATE * 2, one = new Float32Array(n * 2); for (let i = 0; i < 46; i++) { const at = (i + r() * 0.8) * (2 / 46), loud = between(r, 0.4, 1) ** 1.5; burst(one, r, at, between(r, 600, 2000), 1, 0.003, between(r, 0.014, 0.03), loud); ring(one, at + 0.001, sheet(r, 3, 260, 800, 0.008).map(([h, l, d]) => [h, l * loud * 0.25, d])); }
    const f = filter("high"); return cycle(n, (i) => Math.tanh(f(one[i] + one[i + n], 350) * 5), 0.8);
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
    ring(w, 0.004, sheet(r, 9, 160, 1900, 0.09).map(([h, l, d]) => [h, l * 0.16, d])); for (let i = 0; i < 4; i++) burst(w, r, 0.06 + r() * 0.25, between(r, 350, 1100), 1.2, 0.001, 0.014, between(r, 0.15, 0.4)); return finish(w);
  } },
  /** Metal against something hard. */
  crash: { many: 5, make: (r) => {
    const w = samples(1.15); thud(w, 0, 170, between(r, 48, 60), 0.1, 1.1); burst(w, r, 0, 1200, 0.5, 0.0015, 0.04, 1.2); burst(w, r, 0.004, 420, 0.6, 0.002, 0.11, 1.7);
    ring(w, 0, sheet(r, 20, 150, 2100, 0.1).map(([h, l, d]) => [h, l * 0.24, d])); ring(w, between(r, 0.05, 0.09), sheet(r, 10, 200, 1500, 0.07).map(([h, l, d]) => [h, l * 0.17, d]));
    for (let i = 0; i < 7; i++) { const at = 0.1 + r() ** 1.6 * 0.5; burst(w, r, at, between(r, 400, 1300), 1.4, 0.001, 0.016, between(r, 0.15, 0.45) * (1.1 - at)); } // bits that fall off: dull, never clinking
    for (let i = 0; i < w.length; i++) w[i] = Math.tanh(w[i] * 1.3); return finish(w, 0.9, 0.0008, 0.08);
  } },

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
  /** Fingernails on the bodywork. */
  scratch: { many: 7, make: (r) => {
    const s = between(r, 0.45, 0.75), w = samples(s), strokes = 2 + Math.floor(r() * 3);
    for (let j = 0; j < strokes; j++) { const at = (j + r() * 0.35) * (s / strokes) * 0.92, long = (s / strokes) * between(r, 0.55, 0.9), nails = [0, 1, 2].map(() => ({ hz: between(r, 700, 1900), f: filter("band"), g: filter("band"), l: between(r, 0.3, 1) })), o = Math.round(at * RATE), n = Math.round(long * RATE), up = between(r, 0.85, 1.25); let stick = 0;
      for (let i = 0; i < n && i + o < w.length; i++) { const k = i / n, x = r() * 2 - 1; if (r() < 0.012) stick = between(r, 0.3, 1); stick *= 0.9965; const e = Math.min(1, k * 12) * (1 - k) ** 0.7 * (0.35 + stick); let y = 0; for (const q of nails) y += q.f(x, q.hz * (1 + (up - 1) * k), 5) * q.l * 1.2 + q.g(x, q.hz * 0.31, 3) * q.l * 0.8; w[i + o] += y * e; } }
    return finish(w);
  } },

  // ---------- hits and deaths ----------
  /** Layer 1: a body against the car's metal. */
  impact: { many: 6, make: (r) => { const w = samples(0.42); thud(w, 0, between(r, 175, 210), between(r, 54, 66), 0.075, 1.1); burst(w, r, 0, 380, 0.7, 0.001, 0.035, 2.4, "low"); burst(w, r, 0, 900, 0.8, 0.001, 0.014, 0.9); ring(w, 0.001, sheet(r, 11, 190, 1500, 0.075).map(([h, l, d]) => [h, l * 0.2, d])); for (let i = 0; i < w.length; i++) w[i] = Math.tanh(w[i] * 1.5); return finish(w, 0.9, 0.0006); } },
  /** Layer 2: bones and what is around them. */
  crunch: { many: 8, make: (r) => { const w = samples(0.36); crack(w, r, 0.002, 1); if (r() < 0.6) crack(w, r, between(r, 0.05, 0.11), 0.6); squash(w, r, 0.015, between(r, 0.2, 0.3), 1.1); return finish(w, 0.9, 0.0004); } },
  /** Many at once. */
  mash: { many: 4, make: (r) => { const w = samples(0.85); for (let i = 0; i < 7; i++) crack(w, r, r() * 0.3, between(r, 0.5, 1)); for (let i = 0; i < 4; i++) squash(w, r, r() * 0.25, between(r, 0.25, 0.45), 0.9); thud(w, 0, 150, 48, 0.13, 1.3); thud(w, 0.09, 140, 52, 0.09, 0.9); burst(w, r, 0, 320, 0.7, 0.002, 0.09, 2, "low"); for (let i = 0; i < w.length; i++) w[i] = Math.tanh(w[i] * 1.2); return finish(w); } },
  /** Layer 3: the voice, which breaks off. Walker: low and tired. */
  walker: { many: 7, make: (r, v) => { const p = between(r, 92, 124), s = between(r, 0.34, 0.6), wet = v % 3 === 1; return finish(throat(r, { seconds: s, pitch: path([0, p * 1.12], [0.2, p * between(r, 1.15, 1.35)], [1, p * between(r, 0.62, 0.8)]), loud: path([0, 0], [0.06, 1], [0.7, 0.85], [1, 0.75]), mouth: say(v % 2 ? AH : UH, OH), size: between(r, 0.88, 1), rough: 0.6, breath: 0.35, wet: wet ? 0.75 : 0.2, drive: 2.8 }), 0.9, 0.004, 0.012); } },
  /** Runner: a sharp screech. */
  runner: { many: 7, make: (r, v) => { const p = between(r, 320, 420), s = between(r, 0.2, 0.32); return finish(throat(r, { seconds: s, pitch: path([0, p * 0.8], [0.3, p * between(r, 1.25, 1.5)], [1, p * between(r, 0.85, 1.15)]), loud: path([0, 0], [0.07, 1], [1, 0.75]), mouth: say(v % 2 ? EH : AH, EH), size: 1.15, rough: 0.6, breath: 0.75, wet: 0, drive: 2.2 }), 0.9, 0.004, 0.012); } },
  /** Giant: falls in pitch for two seconds, then the ground shakes. */
  giant: { many: 5, make: (r) => {
    const p = between(r, 82, 98), s = between(r, 1.75, 2.15), w = samples(s + 1.5); mix(w, throat(r, { seconds: s, pitch: path([0, p * 0.9], [0.1, p * 1.5], [0.45, p], [1, p * 0.36]), loud: path([0, 0], [0.05, 1], [0.7, 0.95], [1, 0.25]), mouth: say(AH, OH), size: 0.66, rough: 0.9, breath: 0.5, wet: 0.25, drive: 3.6 }), 0, 0.85);
    const at = s - 0.06; thud(w, at, 125, 36, 0.4, 0.95); thud(w, at + 0.02, 260, 92, 0.16, 0.8); burst(w, r, at, 280, 0.7, 0.004, 0.3, 3.4, "low"); burst(w, r, at, 700, 0.6, 0.002, 0.09, 2); for (let i = 0; i < 14; i++) burst(w, r, at + 0.06 + r() * 0.7, between(r, 500, 2200), 1.4, 0.001, 0.012, between(r, 0.1, 0.45)); // stones that fall back
    for (let i = 0; i < w.length; i++) w[i] = Math.tanh(w[i] * 1.2); return finish(w, 0.9, 0.004, 0.2);
  } },
  /** Knocked down but alive: only dull, */
  topple: { many: 5, make: (r) => { const w = samples(0.36); thud(w, 0, between(r, 105, 130), between(r, 46, 56), 0.06, 0.75); burst(w, r, 0, 380, 0.7, 0.004, 0.05, 3.2, "low"); burst(w, r, 0.13 + r() * 0.05, 340, 0.7, 0.006, 0.045, 1.8, "low"); return finish(w, 0.9, 0.002); } },
  /** and annoyed. */
  grunt: { many: 7, make: (r) => { const p = between(r, 100, 132), s = between(r, 0.2, 0.33); return finish(throat(r, { seconds: s, pitch: path([0, p * 1.1], [0.4, p * between(r, 1.2, 1.45)], [1, p * 0.9]), loud: path([0, 0], [0.12, 1], [0.5, 0.8], [1, 0]), mouth: say(NN, UH), size: 0.95, rough: 0.8, breath: 0.3, wet: 0, drive: 2.6 })); } },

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

  // ---------- the round ----------
  /** 3, 2, 1 */
  beep: { many: 1, make: (r) => { const w = samples(0.34); horn(w, r, 0, NOTE(12), 0.22, 1, 0.8); drum(w, r, 0, 0.8); return finish(w); } },
  /** Crush them! */
  go: { many: 1, make: (r) => { const w = samples(1.3); for (const n of [12, 19, 24, 28]) horn(w, r, 0, NOTE(n), 0.95, 0.6, 1.2); drum(w, r, 0, 1.4); drum(w, r, 0.16, 0.8); drum(w, r, 0.32, 1.1); return finish(w, 0.9, 0.0015, 0.1); } },
  /** The last minute begins: an old air-raid siren far away, short and soft. */
  siren: { many: 1, make: (r) => { const w = samples(3.4), a = filter("low"), b = filter("band"); let t1 = 0, t2 = 0; for (let i = 0; i < w.length; i++) { const k = i / w.length, hz = 140 + 220 * Math.sin(Math.min(1, k * 1.05) * Math.PI) ** 0.7; t1 = (t1 + hz / RATE) % 1; t2 = (t2 + (hz * 1.189) / RATE) % 1; const x = (t1 < 0.5 ? 1 : -1) + (t2 < 0.5 ? 1 : -1); w[i] = (a(x, hz * 2, 0.7) * 0.6 + b(x, 800, 1) * 0.15 + (r() * 2 - 1) * 0.015) * path([0, 0], [0.25, 1], [0.6, 0.9], [1, 0])(k); } return finish(w, 0.8, 0.02, 0.4); } },
  /** Under the last minute: two strings that rub against each other. */
  dread: { many: 1, loop: true, make: (r) => { const n = RATE * 8, parts = [[55, 0.5], [110, 0.8], [116.5, 0.7], [220, 0.35], [233, 0.35], [349.5, 0.16]].map(([hz, l]) => ({ hz, l, t: r() })), noise = hiss(r, n), f = filter("band"); return cycle(n, (i) => { const t = i / n; let y = f(noise[i], 480, 2) * 0.25 * (0.6 + 0.4 * Math.sin(t * TAU * 2)); for (const p of parts) { const x = t * p.hz * 8 + p.t, s = Math.sin(x * TAU); y += (s + 0.45 * Math.sin(x * 2 * TAU) + 0.25 * Math.sin(x * 3 * TAU)) * p.l * (0.75 + 0.25 * Math.sin(t * TAU * (p.hz % 5 | 0) + p.t * 9)); } return y; }, 0.8); } },
  /** and a heartbeat, which gets faster. */
  heart: { many: 1, make: (r) => { const w = samples(0.5); thud(w, 0, 130, 58, 0.06, 1); burst(w, r, 0, 260, 0.8, 0.004, 0.035, 2, "low"); thud(w, 0.17, 115, 52, 0.055, 0.7); burst(w, r, 0.17, 230, 0.8, 0.004, 0.03, 1.4, "low"); return finish(w, 0.9, 0.002); } },
  /** The winner's music, */
  win: { many: 1, make: (r) => { const w = samples(3.4), tune: [number, number, number[]][] = [[0, 0.17, [12, 16]], [0.2, 0.17, [12, 16]], [0.4, 0.17, [12, 19]], [0.6, 0.42, [19, 24]], [1.08, 0.17, [16, 21]], [1.28, 1.7, [12, 19, 24, 28, 31]]]; for (const [at, long, notes] of tune) for (const n of notes) horn(w, r, at, NOTE(n), long, 1 / Math.sqrt(notes.length), 1.1); for (const t of [0, 0.2, 0.4, 0.6, 1.08, 1.28, 1.48, 1.58, 1.68, 1.78, 1.88]) drum(w, r, t, t > 1.4 && t < 1.88 ? 0.55 : 1); return finish(w, 0.9, 0.002, 0.3); } },
  /** and for everyone else. */
  over: { many: 1, make: (r) => { const w = samples(2.6); for (const [at, long, notes] of [[0, 0.4, [15, 12]], [0.48, 0.4, [14, 11]], [0.96, 1.4, [12, 7, 3]]] as [number, number, number[]][]) for (const n of notes) horn(w, r, at, NOTE(n), long, 0.6, 0.6); drum(w, r, 0.96, 1.2); return finish(w, 0.9, 0.002, 0.3); } },
} satisfies Record<string, Recipe>;

export type SoundName = keyof typeof RECIPES;
export const NAMES = /* @__PURE__ */ Object.keys(RECIPES) as SoundName[];
/** Makes one version of a sound. Always the same numbers for the same name and version. */
export const make = (name: SoundName, version: number) => { const r: Recipe = RECIPES[name]; return even(r.make(dice(([...name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 1e9) + version * 977), version), r.loop); };
