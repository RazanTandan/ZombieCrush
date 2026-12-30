// The hidden page to judge the sounds by ear, only on the computer where the game is built: http://localhost:5757/?sounds
// The same scenes can be played silently and very fast, to look for errors and clipping (test/sounds.ts).
import { fromYaw, lerp, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import { Ears } from "./ears";
import { NAMES, RECIPES, type Recipe, type SoundName } from "./recipes";
import { MOST, type Sound } from "./sound";
import { loudness, path } from "./tone";

/** A short piece of the game, played with the real code. step is called for every picture. */
interface Scene { name: string; hint: string; seconds: number; step: (t: number, dt: number, ears: Ears, at: Vec3, sound: Sound) => void }
const once = (t: number, dt: number, when: number) => t > when - 1e-6 && t - dt <= when - 1e-6;
/** A drive straight ahead with the camera behind the car. speed, pedal, slide: over the time 0 to 1. */
function ride(name: string, hint: string, type: number, seconds: number, speed: (k: number) => number, pedal: (k: number) => number, slide: (k: number) => number, more?: Scene["step"]): Scene {
  let last = 0; return { name, hint, seconds, step: (t, dt, ears, at, sound) => {
    const k = t / seconds, v = speed(k), push = dt ? (v - last) / dt : 0; last = v; ears.me = 1; ears.pedal = pedal(k); if (Math.random() < dt * v * 0.045) ears.bump(7 + Math.random() ** 2 * 32);
    ears.car({ id: 1, type, p: at, q: fromYaw(0), v: [0, 0, v], slide: slide(k), push, down: true }); more?.(t, dt, ears, at, sound); ears.frame([at[0], at[1] + 2.5, at[2] - 6.6], at, dt);
  } };
}
const trip = (type: number, name: string) => ride(name, "stands still, drives off, all gears, top speed, brakes, slides", type, 20, path([0, 0], [0.1, 0], [0.24, 13], [0.4, 22], [0.68, 32], [0.78, 9], [0.86, 14], [0.95, 3], [1, 0]), path([0, 0], [0.099, 0], [0.1, 1], [0.68, 1], [0.681, -1], [0.78, -1], [0.781, 1], [0.86, 1], [0.861, 0], [1, 0]), path([0, 0], [0.77, 0], [0.79, 0.9], [0.9, 0.8], [0.95, 0], [1, 0]));
const still = (name: string, hint: string, seconds: number, more: Scene["step"]) => ride(name, hint, 0, seconds, () => 9, () => 0.3, () => 0, more);

const scenes = (): Scene[] => [
  trip(0, "Old Buggy"), trip(1, "Sanku ko Gadi"), trip(2, "Dusti"),
  ...["Old Buggy", "Sanku ko Gadi", "Dusti"].map((n, type): Scene => ({ name: `A friend's ${n} drives past`, hint: "from the left to the right, 4 metres in front of you", seconds: 6, step: (t, dt, ears, at) => { ears.me = 1; ears.car({ id: 2, type, p: [at[0] + (3 - t) * 20, at[1], at[2] + 4], q: fromYaw(-Math.PI / 2), v: [-20, 0, 0], slide: 0, push: 0.5, down: true }); ears.frame(at, [at[0], at[1], at[2] + 5], dt); } })),
  still("Landings", "three jumps, each one higher", 6, (t, dt, ears, at) => { [3, 6, 11].forEach((h, i) => { if (once(t, dt, 0.6 + i * 1.8)) ears.land(1, at, h); }); }),
  still("Crashes", "four crashes, each one harder, then a friend's crash on the right", 9, (t, dt, ears, at) => { [2, 5, 10, 18].forEach((h, i) => { if (once(t, dt, 0.6 + i * 1.7)) ears.crash(1, at, h); }); if (once(t, dt, 7.4)) ears.crash(2, [at[0] - 22, at[1], at[2] + 10], 12); }),
  { name: "Six cars crash together", hint: "the loudest moment there can be: it may not crackle", seconds: 5, step: (t, dt, ears, at) => {
    ears.me = 1; ears.pedal = 1; for (let i = 1; i < 7; i++) { ears.car({ id: i, type: i % 3, p: i === 1 ? at : [at[0] + Math.sin(i) * 9, at[1], at[2] + Math.cos(i) * 9], q: fromYaw(0), v: [0, 0, 30], slide: 1, push: 3, down: true }); for (let j = 0; j < 4; j++) if (once(t, dt, 0.5 + j * 0.9 + i * 0.15)) { ears.crash(i, i === 1 ? at : [at[0] + Math.sin(i) * 9, at[1], at[2] + Math.cos(i) * 9], 20); ears.land(i, at, 12); } }
    ears.frame([at[0], at[1] + 2.5, at[2] - 6.6], at, dt); } },
];
const PLACE: Vec3 = [0, 12, 0];

export interface Report { name: string; /** the highest value, 1 = the speaker's limit */ peak: number; /** before the limiter */ raw: number; /** loudest and average half second, in decibels */ loud: number; mean: number; /** the most the limiter took away, in decibels */ pressed: number; sounds: number; left: number; bad: boolean }
/** Plays a scene without a speaker, as fast as the computer can, and measures it. */
export async function check(sound: Sound, world: World, scene: Scene): Promise<Report & { pcm: Float32Array[] }> {
  const rate = 32000, ctx = new OfflineAudioContext(4, scene.seconds * rate, rate), mix = sound.copy(), ears = new Ears(mix, world), join = ctx.createChannelMerger(4), a = ctx.createChannelSplitter(2), b = ctx.createChannelSplitter(2); let sounds = 0;
  mix.start(ctx); mix.out!.disconnect(); mix.out!.connect(a); mix.master!.connect(b); [0, 1].forEach((i) => { a.connect(join, i, i); b.connect(join, i, i + 2); }); join.connect(ctx.destination); mix.master!.gain.cancelScheduledValues(0); mix.master!.gain.value = 1;
  const dt = 1 / 60; for (let i = 1; i < scene.seconds * 60 - 1; i++) ctx.suspend(i * dt).then(() => { scene.step(i * dt, dt, ears, PLACE, mix); sounds = Math.max(sounds, mix.playing); ctx.resume(); });
  scene.step(0, 0, ears, PLACE, mix); const out = await ctx.startRendering(), [L, R, l, r] = [0, 1, 2, 3].map((i) => out.getChannelData(i)); let peak = 0, raw = 0, bad = false, el = 0, er = 0, pressed = 0; const n = rate / 2, halves: number[] = [];
  for (let i = 0; i < L.length; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); raw = Math.max(raw, Math.abs(l[i]), Math.abs(r[i])); bad ||= !Number.isFinite(L[i] + R[i]); el += L[i] ** 2; er += R[i] ** 2; }
  for (let i = 0; i + n <= L.length; i += n) halves.push(10 * Math.log10((10 ** (loudness(L.slice(i, i + n), true) / 10) + 10 ** (loudness(R.slice(i, i + n), true) / 10)) + 1e-9));
  for (let i = 0; i + 1600 <= L.length; i += 1600) { let x = 0, y = 0; for (let j = i; j < i + 1600; j++) { x += L[Math.min(L.length - 1, j + 192)] ** 2 + R[Math.min(L.length - 1, j + 192)] ** 2; y += l[j] ** 2 + r[j] ** 2; } if (y > 1) pressed = Math.max(pressed, 10 * Math.log10(y / (x + 1e-9))); }
  return { name: scene.name, peak, raw, loud: Math.max(...halves), mean: 10 * Math.log10(halves.reduce((s, h) => s + 10 ** (h / 10), 0) / halves.length), pressed, sounds, left: el / (el + er), bad, pcm: [L, R] };
}

export function soundTest(sound: Sound, world: World) {
  const page = document.createElement("div"), el = (tag: string, text = "", to: HTMLElement = page) => { const e = document.createElement(tag); e.textContent = text; to.append(e); return e; };
  page.style.cssText = "position:fixed;inset:0;overflow:auto;padding:28px clamp(20px,6vw,96px) 60px;background:#1c1511;z-index:9"; document.getElementById("menu")!.hidden = true; document.body.append(page);
  const button = (text: string, to: HTMLElement, go: () => void) => { const b = el("button", text, to) as HTMLButtonElement; b.className = "btn"; b.style.cssText = "padding:6px 12px;font-size:14px;margin:0 6px 6px 0"; b.onclick = go; return b; };
  let run = 0, ears = new Ears(sound, world), scene: Scene | undefined, from = 0, last = 0, now = el("p"); const play = (n: SoundName, version: number, wait = 0) => { const r: Recipe = RECIPES[n]; if (r.loop) { held = { n, until: performance.now() + 3000 }; } else sound.play(n, { bus: "effects", loud: -14, version, vary: 0, wait }); };
  let held: { n: SoundName; until: number } | undefined; const quiet: Ears["frame"] = (e, l, d) => ears.frame(e, l, d);
  const loop = (t: number) => { requestAnimationFrame(loop); const dt = Math.min(0.1, (t - last) / 1000); last = t; if (held && t < held.until) sound.hold("test", held.n, { bus: "effects", loud: -18 }); if (scene) { const s = (t - from) / 1000; if (s < scene.seconds) return scene.step(s, dt, ears, PLACE, sound); scene = undefined; now.textContent = "Ready"; } quiet([0, 0, 0], [0, 0, 1], dt); };
  el("h1", "Sounds"); page.append(now); now.textContent = "Making the sounds…"; sound.onMade = () => { now.textContent = "Ready"; }; if (sound.made) sound.onMade(); now.style.cssText = "margin:12px 0;color:#ffc27a;position:sticky;top:-28px;background:#1c1511;padding:8px 0";
  page.append(document.getElementById("mix")!); document.getElementById("mix")!.style.cssText = "max-width:420px;margin-bottom:18px";
  const SCENES = scenes(); el("h2", "Short scenes"); for (const s of SCENES) { const p = el("p"); button("Play", p, () => { sound.start(); ears = new Ears(sound, world); scene = s; from = last = performance.now(); run++; now.textContent = `Playing: ${s.name}`; }); el("b", s.name + ": ", p); el("span", s.hint, p); }
  el("h2", "Every sound").style.marginTop = "18px"; for (const n of NAMES) { const p = el("p"); el("b", n + "  ", p); for (let v = 0; v < (RECIPES[n] as Recipe).many; v++) button(String(v + 1), p, () => { sound.start(); scene = undefined; now.textContent = `Playing: ${n} ${v + 1}`; play(n, v); }); }
  requestAnimationFrame(loop);
  (window as any).__sounds = { made: () => sound.made, most: MOST, scenes: SCENES.map((s) => s.name), check: async (i: number, wav = false) => { const { pcm, ...r } = await check(sound, world, SCENES[i]); if (!wav) return r; const d = new Int16Array(pcm[0].length * 2); pcm[0].forEach((x, j) => { d[j * 2] = x * 32767; d[j * 2 + 1] = pcm[1][j] * 32767; }); let s = ""; const b = new Uint8Array(d.buffer); for (let j = 0; j < b.length; j += 8192) s += String.fromCharCode(...b.subarray(j, j + 8192)); return { ...r, wav: btoa(s) }; } };
}
