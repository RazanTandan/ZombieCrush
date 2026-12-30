// The hidden page to judge the sounds by ear, only on the computer where the game is built: http://localhost:5757/?sounds
// The same scenes can be played silently and very fast, to look for errors and clipping (test/sounds.ts).
import { CARS, type CarInfo } from "../../cars/list";
import { fromYaw, lerp, type Vec3 } from "../../shared/math";
import type { Round } from "../../shared/protocol";
import type { World } from "../../shared/world";
import { CHASE, DOWN, HOLD, WANDER } from "../../shared/zombies";
import { zombieInfo, type ZombieInfo } from "../../zombies/list";
import type { Seen } from "../crowd";
import { Ears } from "./ears";
import { NAMES, RECIPES, type Recipe, type SoundName } from "./recipes";
import { MOST, START, type Bus, type Sound } from "./mixer";
import { loudness, path } from "./tone";

const [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo);
/** say: shows what is played now */
interface Game { ears: Ears; at: Vec3; world: World; say: (text: string) => void }
/** A short piece of the game, played with the real code. step is called for every picture. */
interface Scene { name: string; hint: string; seconds: number; step: (t: number, dt: number, g: Game) => void }
const once = (t: number, dt: number, when: number) => t > when - 1e-6 && t - dt <= when - 1e-6;
/** A drive straight ahead with the camera behind the car. speed, pedal, slide: over the time 0 to 1. */
function ride(name: string, hint: string, type: string, seconds: number, speed: (k: number) => number, pedal: (k: number) => number, slide: (k: number) => number, more?: Scene["step"]): Scene {
  let last = 0; return { name, hint, seconds, step: (t, dt, g) => {
    const { ears, at } = g, k = t / seconds, v = speed(k), push = dt ? (v - last) / dt : 0; last = v; ears.me = 1; ears.pedal = pedal(k); if (Math.random() < dt * v * 0.045) ears.bump(7 + Math.random() ** 2 * 32);
    ears.car({ id: 1, type, p: at, q: fromYaw(0), v: [0, 0, v], slide: slide(k), push, down: true }); more?.(t, dt, g); ears.frame([at[0], at[1] + 2.5, at[2] - 6.6], at, dt);
  } };
}
const trip = (c: CarInfo) => ride(c.name, `stands still, drives off, ${c.engine ? "all gears" : "one gear"}, top speed, brakes, slides`, c.id, 20, path([0, 0], [0.1, 0], [0.24, 13], [0.4, 22], [0.68, 32], [0.78, 9], [0.86, 14], [0.95, 3], [1, 0]), path([0, 0], [0.099, 0], [0.1, 1], [0.68, 1], [0.681, -1], [0.78, -1], [0.781, 1], [0.86, 1], [0.861, 0], [1, 0]), path([0, 0], [0.77, 0], [0.79, 0.9], [0.9, 0.8], [0.95, 0], [1, 0]));
const still = (name: string, hint: string, seconds: number, more: Scene["step"]) => ride(name, hint, "buggy", seconds, () => 9, () => 0.3, () => 0, more);

/** Hits, one after the other, at the front of the moving car. */
const hits = (name: string, hint: string, seconds: number, every: number, many: number, hit: (i: number, g: Game, p: Vec3) => void): Scene => still(name, hint, seconds, (t, dt, g) => { for (let i = 0; i < many; i++) if (once(t, dt, 0.7 + i * every)) hit(i, g, [g.at[0], g.at[1] - 0.8, g.at[2] + 2.6]); });
const zombie = (id: number, kind: ZombieInfo, st: number, x: number, z: number): Seen => ({ id, kind, st, x, z, yaw: 0, car: st === HOLD ? 1 : 0, spot: id % 4, speed: 2 });
/** Standing still among zombies. */
const among = (name: string, hint: string, seconds: number, zombies: (t: number) => Seen[], v = 0): Scene => ({ name, hint, seconds, step: (t, dt, { ears, at }) => { ears.me = 1; ears.pedal = v ? 1 : 0; ears.car({ id: 1, type: "buggy", p: at, q: fromYaw(0), v: [0, 0, v], slide: 0, push: 0, down: true }); ears.frame([at[0], at[1] + 2.5, at[2] - 6.6], at, dt, zombies(t)); } });
const ring = (n: number, near: number, far: number, st: number, kind = (i: number) => (i % 5 === 4 ? RUNNER : WALKER)) => Array.from({ length: n }, (_, i) => { const a = i * 2.4, d = near + ((far - near) * ((i * 7) % n)) / n; return zombie(10 + i, kind(i), st, PLACE[0] + Math.sin(a) * d, PLACE[2] + Math.cos(a) * d); });
const PLACE: Vec3 = [0, 12, 0];
/** Standing still somewhere on the island, engine off. */
const stand = (name: string, hint: string, seconds: number, where: (w: World) => [number, number], more: (t: number, dt: number, g: Game, p: Vec3) => Seen[] = () => []): Scene => { let p: Vec3 | undefined; return { name, hint, seconds, step: (t, dt, g) => { if (!p) { const [x, z] = where(g.world); p = [x, g.world.ground(x, z).h + 2.5, z]; } const z = more(t, dt, g, p); g.ears.frame(p, [p[0], p[1], p[2] + 10], dt, z); } }; };
const beach = (w: World): [number, number] => { let x = 0; while (w.ground(x, 0).h > 0.8) x += 1; return [x, 0]; };
const forest = (w: World): [number, number] => { const pines = w.props.filter((p) => p.type === "pine"), many = (a: { x: number; z: number }) => pines.filter((b) => Math.hypot(a.x - b.x, a.z - b.z) < 40).length, best = pines.reduce((a, b) => (many(b) > many(a) ? b : a)); return [best.x, best.z]; };
const round = (phase: Round["phase"], left: number, frenzy: number, results?: Round["results"]): Round => ({ phase, until: left * 1000, mins: 5, frenzy: frenzy * 1000, host: 1, results });
const ended = (win: boolean) => [{ id: win ? 1 : 2, name: "", color: 0, kills: 9 }, { id: win ? 2 : 1, name: "", color: 1, kills: 4 }];

const scenes = (): Scene[] => [
  hits("Deaths one by one: walker", "7 voices, low and tired", 11, 1.4, 7, (i, g, p) => { g.say(`Walker ${i + 1}`); g.ears.crushed(p, WALKER, 20, true, i); }),
  hits("Deaths one by one: runner", "7 voices, a sharp screech", 11, 1.4, 7, (i, g, p) => { g.say(`Runner ${i + 1}`); g.ears.crushed(p, RUNNER, 20, true, i); }),
  hits("Deaths one by one: giant", "5 voices, a long roar and then the boom", 22, 4.2, 5, (i, g, p) => { g.say(`Giant ${i + 1}`); g.ears.crushed(p, GIANT, 22, true, i); }),
  hits("Knocked down, not dead", "7 times: walkers, then runners, then a giant", 11, 1.4, 7, (i, g, p) => { const kind = i < 4 ? WALKER : i < 6 ? RUNNER : GIANT; g.say(`Knocked down ${i + 1}`); g.ears.toppled(100 + i, p, kind, 8, true); }),
  hits("Slow and fast", "the same walker at 36, 60, 90 and 120 km/h: the thud gets louder and deeper", 7, 1.5, 4, (i, g, p) => { g.say(`${[36, 60, 90, 120][i]} km/h`); g.ears.crushed(p, WALKER, [10, 16.7, 25, 33][i], true, 0); }),
  hits("A group of ten", "at most 4 complete death sounds, the rest is one bigger crunch", 5, 0.05, 10, (i, g, p) => { g.ears.crushed([p[0] + (i % 3) - 1, p[1], p[2]], i % 4 ? WALKER : RUNNER, 25, true); }),
  hits("Twelve kills in a row", "walkers and runners at different speeds: soft, never the same, and nothing that rings", 14, 1, 12, (i, g, p) => { g.ears.crushed(p, i % 3 === 2 ? RUNNER : WALKER, 12 + ((i * 5) % 20), true); }),
  hits("Friends' kills", "left near, right near, right far, then a giant 90 metres ahead", 10, 1.5, 4, (i, g, p) => { g.say(["left, 15 metres", "right, 15 metres", "right, 50 metres", "a giant, 90 metres ahead"][i]); g.ears.crushed([p[0] + [15, -15, -50, 0][i], p[1], p[2] + [3, 3, 10, 90][i]], i === 3 ? GIANT : WALKER, 20, false); }),
  among("Growls in the distance", "you stand still, 14 zombies wander between 30 and 140 metres away", 20, () => ring(14, 30, 140, WANDER)),
  among("Chased", "ten zombies come after you, two of them runners, while you drive slowly", 10, (t) => ring(10, 14, 40, t < 1 ? WANDER : CHASE), 6),
  among("Grabbed", "one zombie hangs on your car, then four", 10, (t) => [0, 1, 2, 3].map((i) => zombie(10 + i, i === 3 ? RUNNER : WALKER, t > 1 + (i ? 4 : 0) ? HOLD : CHASE, i * 3, 9))),
  among("The giant", "wanders 60 metres away, then comes closer and chases you", 22, (t) => [zombie(10, GIANT, t < 9 ? WANDER : CHASE, 12, t < 9 ? 60 : Math.max(8, 60 - (t - 9) * 5))]),
  stand("Countdown and start", "3, 2, 1, crush them!", 6, forest, (t, _, { ears }) => { ears.clock(t < 3.5 ? round("countdown", 3.5 - t, 60) : round("play", 300 - t, 60), 0, 1); return []; }),
  stand("The last minute, made shorter", "28 seconds: siren, heartbeat that gets faster, the last ten seconds, and you win", 34, forest, (t, _, { ears }) => { ears.clock(t < 28 ? round("play", 28 - t, 26) : round("over", 0, 26, ended(true)), 0, 1); return []; }),
  stand("A friend wins", "the end when you did not win", 4, forest, (t, _, { ears }) => { ears.clock(t < 0.5 ? round("play", 100, 60) : round("over", 0, 60, ended(false)), 0, 1); return []; }),
  stand("Forest", "wind and birds; after 14 seconds a zombie is near, and the birds go quiet", 26, forest, (t, _, __, p) => (t < 14 ? [] : [zombie(5, WALKER, DOWN, p[0] + 25, p[2])])),
  stand("Beach", "waves in front of you on the left, gulls", 24, beach),
  ...CARS.map(trip),
  ...CARS.map((c): Scene => ({ name: `A friend's ${c.name} drives past`, hint: "from the left to the right, 4 metres in front of you", seconds: 6, step: (t, dt, { ears, at }) => { ears.me = 1; ears.car({ id: 2, type: c.id, p: [at[0] + (3 - t) * 20, at[1], at[2] + 4], q: fromYaw(-Math.PI / 2), v: [-20, 0, 0], slide: 0, push: 0.5, down: true }); ears.frame(at, [at[0], at[1], at[2] + 5], dt); } })),
  still("Landings", "three jumps, each one higher", 6, (t, dt, { ears, at }) => { [3, 6, 11].forEach((h, i) => { if (once(t, dt, 0.6 + i * 1.8)) ears.land(1, at, h); }); }),
  still("Crashes", "four crashes, each one harder, then a friend's crash on the right", 9, (t, dt, { ears, at }) => { [2, 5, 10, 18].forEach((h, i) => { if (once(t, dt, 0.6 + i * 1.7)) ears.crash(1, at, h); }); if (once(t, dt, 7.4)) ears.crash(2, [at[0] - 22, at[1], at[2] + 10], 12); }),
  { name: "Six cars crash together", hint: "the loudest moment there can be: it may not crackle", seconds: 5, step: (t, dt, { ears, at }) => {
    ears.me = 1; ears.pedal = 1; for (let i = 1; i < 7; i++) { ears.car({ id: i, type: CARS[i % CARS.length].id, p: i === 1 ? at : [at[0] + Math.sin(i) * 9, at[1], at[2] + Math.cos(i) * 9], q: fromYaw(0), v: [0, 0, 30], slide: 1, push: 3, down: true }); for (let j = 0; j < 4; j++) if (once(t, dt, 0.5 + j * 0.9 + i * 0.15)) { ears.crash(i, i === 1 ? at : [at[0] + Math.sin(i) * 9, at[1], at[2] + Math.cos(i) * 9], 20); ears.land(i, at, 12); } }
    ears.frame([at[0], at[1] + 2.5, at[2] - 6.6], at, dt); } },
  { name: "Crowded final minute", hint: "6 cars, 105 zombies, a giant, and kills all the time", seconds: 12, step: (t, dt, { ears, at }) => {
    ears.me = 1; ears.pedal = 1; for (let i = 1; i < 7; i++) ears.car({ id: i, type: CARS[i % CARS.length].id, p: i === 1 ? at : [at[0] + Math.sin(i + t) * 16, at[1], at[2] + Math.cos(i + t) * 16], q: fromYaw(0), v: [0, 0, 24], slide: Math.max(0, Math.sin(t * 2 + i)), push: 2, down: true });
    if (Math.random() < dt * 1.5) { ears.crushed([at[0], at[1], at[2] + 2.6], WALKER, 24, true); } if (Math.random() < dt * 2) ears.crushed([at[0] + Math.random() * 40 - 20, at[1], at[2] + 20], RUNNER, 24, false); if (once(t, dt, 5)) ears.crushed([at[0], at[1], at[2] + 2.6], GIANT, 24, true); if (Math.random() < dt * 0.25) ears.crash(1, at, 12);
    ears.frame([at[0], at[1] + 2.5, at[2] - 6.6], at, dt, [...ring(60, 15, 140, CHASE), ...ring(44, 15, 140, WANDER).map((z) => ({ ...z, id: z.id + 100 })), zombie(300, GIANT, CHASE, 20, 20), zombie(301, WALKER, HOLD, 0, 0)]); } },
];
export interface Report { name: string; /** the highest value, 1 = the speaker's limit */ peak: number; /** before the limiter */ raw: number; /** loudest and average half second, in decibels */ loud: number; mean: number; /** the most the limiter took away, in decibels */ pressed: number; sounds: number; left: number; bad: boolean }
/** Plays a scene without a speaker, as fast as the computer can, and measures it. */
export async function check(sound: Sound, world: World, scene: Scene): Promise<Report & { pcm: Float32Array[] }> {
  const rate = 32000, ctx = new OfflineAudioContext(4, scene.seconds * rate, rate), mix = sound.copy(), ears = new Ears(mix, world), game: Game = { ears, world, at: PLACE, say: () => {} }, join = ctx.createChannelMerger(4), a = ctx.createChannelSplitter(2), b = ctx.createChannelSplitter(2); let sounds = 0;
  mix.start(ctx); mix.out!.disconnect(); mix.out!.connect(a); mix.master!.connect(b); [0, 1].forEach((i) => { a.connect(join, i, i); b.connect(join, i, i + 2); }); join.connect(ctx.destination); mix.master!.gain.cancelScheduledValues(0); mix.master!.gain.value = 1;
  const dt = 1 / 60; for (let i = 1; i < scene.seconds * 60 - 1; i++) ctx.suspend(i * dt).then(() => { scene.step(i * dt, dt, game); sounds = Math.max(sounds, mix.playing); ctx.resume(); });
  scene.step(0, 0, game); const out = await ctx.startRendering(), [L, R, l, r] = [0, 1, 2, 3].map((i) => out.getChannelData(i)); let peak = 0, raw = 0, bad = false, el = 0, er = 0, pressed = 0; const n = rate / 2, halves: number[] = [];
  for (let i = 0; i < L.length; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); raw = Math.max(raw, Math.abs(l[i]), Math.abs(r[i])); bad ||= !Number.isFinite(L[i] + R[i]); el += L[i] ** 2; er += R[i] ** 2; }
  for (let i = 0; i + n <= L.length; i += n) halves.push(10 * Math.log10((10 ** (loudness(L.slice(i, i + n), true) / 10) + 10 ** (loudness(R.slice(i, i + n), true) / 10)) + 1e-9));
  for (let i = 0; i + 1600 <= L.length; i += 1600) { let x = 0, y = 0; for (let j = i; j < i + 1600; j++) { x += L[Math.min(L.length - 1, j + 192)] ** 2 + R[Math.min(L.length - 1, j + 192)] ** 2; y += l[j] ** 2 + r[j] ** 2; } if (y > 1) pressed = Math.max(pressed, 10 * Math.log10(y / (x + 1e-9))); }
  return { name: scene.name, peak, raw, loud: Math.max(...halves), mean: 10 * Math.log10(halves.reduce((s, h) => s + 10 ** (h / 10), 0) / halves.length), pressed, sounds, left: el / (el + er), bad, pcm: [L, R] };
}

const LABELS: Record<SoundName, string> = {
  buggy0: "Old Buggy, slow", buggy1: "Old Buggy, middle", buggy2: "Old Buggy, fast", rattle: "Old Buggy, loose parts", diesel0: "Dusti, slow", diesel1: "Dusti, middle", diesel2: "Dusti, fast", valve: "Dusti, air when it changes gear", electric: "Sanku ko Gadi, whine", fan: "Sanku ko Gadi, fan",
  dirt: "Tyres on dirt", skid: "Tyres that slide", rush: "Wind at high speed", knock: "Suspension", land: "Landing", crash: "Crash", growl: "Walker, far away", hiss: "Runner, far away", snarl: "Walker, chasing", shriek: "Runner, chasing", rumble: "Giant, far away", roar: "Giant, chasing", scratch: "Scratching on metal",
  impact: "Death, layer 1: metal", crunch: "Death, layer 2: crunch", walker: "Death, layer 3: walker's voice", runner: "Death, layer 3: runner's voice", giant: "Death, layer 3: giant's roar and boom", mash: "The bigger crunch for a group", topple: "Knocked down: thud", grunt: "Knocked down: grunt",
  wind: "Wind", sea: "Sea", bird: "Birds", crow: "Crow", gull: "Gull", beep: "Countdown", go: "Start", siren: "The last minute begins", dread: "Last minute, low chord", heart: "Last minute, heartbeat", win: "You win", over: "A friend wins",
};

/** For judging one sound alone: all of them come out as loud as the engine is in the game. */
const alone = (n: SoundName) => { const bus: Bus = /^(buggy|diesel|rattle|valve|electric|fan)/.test(n) ? "engine" : /^(wind|sea|bird|crow|gull)$/.test(n) ? "island" : "effects"; return { bus, loud: -32 - 20 * Math.log10(START[bus].gain) }; };
export function soundTest(sound: Sound, world: World) {
  const page = document.createElement("div"), el = (tag: string, text = "", to: HTMLElement = page) => { const e = document.createElement(tag); e.textContent = text; to.append(e); return e; };
  page.style.cssText = "position:fixed;inset:0;overflow:auto;padding:28px clamp(20px,6vw,96px) 60px;background:#1c1511;z-index:9"; document.getElementById("menu")!.hidden = true; document.body.append(page);
  const button = (text: string, to: HTMLElement, go: () => void) => { const b = el("button", text, to) as HTMLButtonElement; b.className = "btn"; b.style.cssText = "padding:6px 12px;font-size:14px;margin:0 6px 6px 0"; b.onclick = go; return b; };
  let run = 0, ears = new Ears(sound, world), scene: Scene | undefined, from = 0, last = 0, now = el("p"); const play = (n: SoundName, version: number, wait = 0) => { const r: Recipe = RECIPES[n]; if (r.loop) { held = { n, until: performance.now() + 3000 }; } else sound.play(n, { ...alone(n), version, vary: 0, wait }); };
  let held: { n: SoundName; until: number } | undefined; const quiet: Ears["frame"] = (e, l, d) => ears.frame(e, l, d);
  const loop = (t: number) => { requestAnimationFrame(loop); const dt = Math.min(0.1, (t - last) / 1000); last = t; if (held && t < held.until) sound.hold("test", held.n, alone(held.n)); if (scene) { const s = (t - from) / 1000; if (s < scene.seconds) return scene.step(s, dt, { ears, world, at: PLACE, say: (x) => { now.textContent = x; } }); scene = undefined; now.textContent = "Ready"; } quiet([0, 0, 0], [0, 0, 1], dt); };
  el("h1", "Sounds"); page.append(now); now.textContent = "Making the sounds…"; sound.onMade = () => { now.textContent = "Ready"; }; if (sound.made) sound.onMade(); now.style.cssText = "margin:12px 0;color:#ffc27a;position:sticky;top:-28px;background:#1c1511;padding:8px 0";
  page.append(document.getElementById("mix")!); document.getElementById("mix")!.style.cssText = "max-width:420px;margin-bottom:18px";
  const SCENES = scenes(); el("h2", "Short scenes"); for (const s of SCENES) { const p = el("p"); button("Play", p, () => { sound.start(); ears = new Ears(sound, world); scene = s; from = last = performance.now(); run++; now.textContent = `Playing: ${s.name}`; }); el("b", s.name + ": ", p); el("span", s.hint, p); }
  el("h2", "Every sound").style.marginTop = "18px"; el("p", "Each one alone, as loud as the engine. In the game most of them are much quieter. The scenes above have the real loudness."); for (const n of NAMES) { const p = el("p"); el("b", LABELS[n] + "  ", p); for (let v = 0; v < (RECIPES[n] as Recipe).many; v++) button(String(v + 1), p, () => { sound.start(); scene = undefined; now.textContent = `Playing: ${LABELS[n]} ${v + 1}`; play(n, v); }); }
  requestAnimationFrame(loop);
  (window as any).__sounds = { made: () => sound.made, most: MOST, scenes: SCENES.map((s) => s.name), check: async (i: number, wav = false) => { const { pcm, ...r } = await check(sound, world, SCENES[i]); if (!wav) return r; const d = new Int16Array(pcm[0].length * 2); pcm[0].forEach((x, j) => { d[j * 2] = x * 32767; d[j * 2 + 1] = pcm[1][j] * 32767; }); let s = ""; const b = new Uint8Array(d.buffer); for (let j = 0; j < b.length; j += 8192) s += String.fromCharCode(...b.subarray(j, j + 8192)); return { ...r, wav: btoa(s) }; } };
}
