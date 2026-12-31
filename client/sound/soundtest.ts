// The hidden page to judge the sounds by ear, only on the computer where the game is built: http://localhost:5757/?sounds
// The same scenes can be played silently and very fast, to look for errors and clipping (test/sounds.ts).
import { CARS, carInfo, type CarInfo } from "../../cars/list";
import { fromYaw, type Vec3 } from "../../shared/math";
import type { World } from "../../shared/world";
import { CHASE, HOLD, WANDER } from "../../shared/zombies";
import { zombieInfo, type ZombieInfo } from "../../zombies/list";
import { weaponInfo } from "../../weapons/list";
import type { Seen } from "../crowd";
import { Ears } from "./ears";
import { GUN, type VoiceName } from "./files";
import { MOST, type Sound } from "./mixer";
import { loudness, path } from "./tone";

const [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo), PLACE: Vec3 = [0, 12, 0], EYE: Vec3 = [0, 14.5, -6.6];
const MG = weaponInfo("machinegun"), HOLDS = MG.magazine / MG.rate; // how long a full magazine lasts, in seconds
interface Game { ears: Ears; world: World }
/** A short piece of the game, played with the real code. step is called for every picture. */
interface Scene { name: string; hint: string; seconds: number; step: (t: number, dt: number, g: Game) => void }
const once = (t: number, dt: number, when: number) => t > when - 1e-6 && t - dt <= when - 1e-6;
/** The own car, seen from behind. v: m/s. */
const own = (ears: Ears, type: string, v: number, pedal: number, push = 0) => { ears.me = 1; ears.pedal = pedal; ears.car({ id: 1, type, p: PLACE, q: fromYaw(0), v: [0, 0, v], slide: 0, push, down: true }); };
const zombie = (id: number, kind: ZombieInfo, st: number, x: number, z: number): Seen => ({ id, kind, st, x, z, yaw: 0, car: 1, spot: id % 4, speed: 2, health: 1, limp: false });
const ring = (n: number, near: number, far: number, st: number) => Array.from({ length: n }, (_, i) => { const a = i * 2.4, d = near + ((far - near) * ((i * 7) % n)) / n; return zombie(10 + i, i % 5 === 4 ? RUNNER : WALKER, st, Math.sin(a) * d, Math.cos(a) * d); });
/** A gun that fires from one moment to another. */
const fire = (ears: Ears, t: number, dt: number, from: number, to: number, at: Vec3 = PLACE, own = true) => { const n = (x: number) => Math.floor((Math.max(from, Math.min(to, x)) - from) * MG.rate + 1e-6); for (let i = n(t - dt); i < n(t); i++) ears.shot(MG, at, own); };
/** A gun that is reloaded from one moment on. */
const load = (ears: Ears, t: number, from: number, id = 1, at: Vec3 = PLACE, own = true) => { const k = (t - from) / MG.reload; ears.reload(id, MG, at, own, k >= 0 && k <= 1 ? k : -1); };
const trip = (c: CarInfo): Scene => {
  const speed = path([0, 0], [0.12, 0], [0.25, 13], [0.4, 22], [0.62, 32], [0.75, 24], [0.86, 8], [0.95, 0], [1, 0]), pedal = path([0, 0], [0.119, 0], [0.12, 1], [0.62, 1], [0.621, 0], [1, 0]);
  return { name: c.name, hint: `stands still, drives off with full gas${c.engine ? " through all gears" : ""}, lets go of the gas, and stops`, seconds: 20, step: (t, dt, { ears }) => { own(ears, c.id, speed(t / 20), pedal(t / 20)); ears.frame(EYE, PLACE, dt); } };
};
/** Standing still somewhere on the island, without a car. */
const stand = (name: string, hint: string, seconds: number, where: (w: World) => [number, number]): Scene => { let p: Vec3 | undefined; return { name, hint, seconds, step: (_, dt, { ears, world }) => { if (!p) { const [x, z] = where(world); p = [x, world.ground(x, z).h + 2.5, z]; } ears.frame(p, [p[0], p[1], p[2] + 10], dt); } }; };
const beach = (w: World): [number, number] => { let x = 0; while (w.ground(x, 0).h > 0.8) x += 1; return [x, 0]; };
const forest = (w: World): [number, number] => { const pines = w.props.filter((p) => p.type === "pine"), many = (a: { x: number; z: number }) => pines.filter((b) => Math.hypot(a.x - b.x, a.z - b.z) < 40).length, best = pines.reduce((a, b) => (many(b) > many(a) ? b : a)); return [best.x, best.z]; };

const scenes = (): Scene[] => [
  ...CARS.map(trip),
  ...CARS.map((c): Scene => ({ name: `A friend's ${c.name} drives past`, hint: "from the left to the right, 4 metres in front of you", seconds: 6, step: (t, dt, { ears }) => { ears.me = 1; ears.car({ id: 2, type: c.id, p: [(3 - t) * 20, PLACE[1], 4], q: fromYaw(-Math.PI / 2), v: [-20, 0, 0], slide: 0, push: 0.5, down: true }); ears.frame(PLACE, [0, PLACE[1], 5], dt); } })),
  { name: "Walkers and runners die", hint: "twelve, one a second", seconds: 13, step: (t, dt, { ears }) => { own(ears, "buggy", 15, 0.4); for (let i = 0; i < 12; i++) if (once(t, dt, 0.7 + i)) ears.crushed([0, 12, 2.6], i % 3 === 2 ? RUNNER : WALKER, true); ears.frame(EYE, PLACE, dt); } },
  { name: "Zombies far away", hint: "you stand still, 14 zombies wander between 30 and 140 metres away", seconds: 20, step: (_, dt, { ears }) => { own(ears, "buggy", 0, 0); ears.frame(EYE, PLACE, dt, ring(14, 30, 140, WANDER)); } },
  { name: "Zombies chase you", hint: "ten of them, two are runners, while you drive slowly", seconds: 12, step: (_, dt, { ears }) => { own(ears, "buggy", 6, 0.3); ears.frame(EYE, PLACE, dt, ring(10, 14, 40, CHASE)); } },
  { name: "The giant", hint: "wanders 60 metres away, then chases you, and dies", seconds: 24, step: (t, dt, { ears }) => { own(ears, "buggy", 0, 0); if (once(t, dt, 20)) ears.crushed([0, 12, 2.6], GIANT, true); ears.frame(EYE, PLACE, dt, t < 20 ? [zombie(10, GIANT, t < 9 ? WANDER : CHASE, 12, t < 9 ? 60 : Math.max(8, 60 - (t - 9) * 5))] : []); } },
  stand("Forest", "wind and birds", 24, forest),
  stand("Beach", "waves in front of you on the left, gulls", 24, beach),
  { name: "Your gun: short bursts", hint: "while you drive", seconds: 9, step: (t, dt, { ears }) => { own(ears, "buggy", 14, 0.5); for (const [a, b] of [[0.6, 0.9], [1.6, 2.1], [3, 4], [5, 7.5]]) fire(ears, t, dt, a, b); ears.frame(EYE, PLACE, dt); } },
  { name: "Your gun: a whole magazine", hint: "100 shots, two clicks without bullets, and reloading", seconds: 18, step: (t, dt, { ears }) => { own(ears, "buggy", 0, 0); fire(ears, t, dt, 0.5, 0.5 + HOLDS); for (const a of [0.9, 1.3]) if (once(t, dt, a + HOLDS)) ears.empty(MG); load(ears, t, 2 + HOLDS); ears.frame(EYE, PLACE, dt); } },
  { name: "A friend's gun", hint: "three bursts: 8, 40 and 110 metres away. Then the friend reloads next to you", seconds: 14, step: (t, dt, { ears }) => { own(ears, "buggy", 0, 0); [8, 40, 110].forEach((d, i) => fire(ears, t, dt, 0.5 + i * 2.5, 2 + i * 2.5, [-d * 0.6, 12, d * 0.8], false)); load(ears, t, 8.5, 2, [-4, 12, 5], false); ears.frame(EYE, PLACE, dt); } },
  { name: "Crowded final minute", hint: "the loudest moment there can be: 6 cars with full gas, 105 zombies, a giant, and kills all the time. It may not crackle", seconds: 12, step: (t, dt, { ears }) => {
    own(ears, CARS[0].id, 24, 1); for (let i = 2; i < 7; i++) ears.car({ id: i, type: CARS[i % CARS.length].id, p: [Math.sin(i + t) * 9, 12, Math.cos(i + t) * 9], q: fromYaw(0), v: [0, 0, 24], slide: 0, push: 3, down: true });
    if (Math.random() < dt * 4) ears.crushed([Math.random() * 20 - 10, 12, 2.6], Math.random() < 0.3 ? RUNNER : WALKER, Math.random() < 0.5); if (once(t, dt, 5)) ears.crushed([0, 12, 2.6], GIANT, true);
    ears.frame(EYE, PLACE, dt, [...ring(60, 15, 140, CHASE), ...ring(44, 15, 140, WANDER).map((z) => ({ ...z, id: z.id + 100 })), zombie(300, GIANT, CHASE, 20, 20), zombie(301, WALKER, HOLD, 0, 0)]); } },
  { name: "Battlefield, final minute", hint: "six cars whose guns fire nearly all the time, 300 zombies, and kills all the time. It may not crackle", seconds: 12, step: (t, dt, { ears }) => {
    own(ears, CARS[0].id, 12, 0.6); fire(ears, t, dt, 0.3, 7.5); load(ears, t, 7.6); for (let i = 2; i < 7; i++) { const p: Vec3 = [Math.sin(i * 1.3) * (6 + i * 5), 12, Math.cos(i * 1.3) * (6 + i * 5)]; ears.car({ id: i, type: CARS[i % CARS.length].id, p, q: fromYaw(0), v: [0, 0, 12], slide: 0, push: 1, down: true }); fire(ears, t, dt, 0.2 + i * 0.13, i % 2 ? 12 : 6, p, false); load(ears, t, i % 2 ? 99 : 6.2, i, p, false); }
    if (Math.random() < dt * 8) ears.crushed([Math.random() * 40 - 20, 12, 5 + Math.random() * 30], Math.random() < 0.3 ? RUNNER : WALKER, Math.random() < 0.3); ears.frame(EYE, PLACE, dt, [...ring(180, 15, 140, CHASE), ...ring(120, 30, 140, WANDER).map((z) => ({ ...z, id: z.id + 200 })), zombie(600, GIANT, CHASE, 20, 20)]); } },
];
export interface Report { name: string; /** the highest value, 1 = the speaker's limit */ peak: number; /** before the limiter */ raw: number; /** loudest and average half second, in decibels */ loud: number; mean: number; /** the most the limiter took away, in decibels */ pressed: number; sounds: number; left: number; bad: boolean }
/** Plays a scene without a speaker, as fast as the computer can, and measures it. */
export async function check(sound: Sound, world: World, scene: Scene): Promise<Report & { pcm: Float32Array[] }> {
  const rate = 32000, ctx = new OfflineAudioContext(4, scene.seconds * rate, rate), mix = sound.copy(), ears = new Ears(mix, world), join = ctx.createChannelMerger(4), a = ctx.createChannelSplitter(2), b = ctx.createChannelSplitter(2); let sounds = 0;
  mix.start(ctx); mix.out!.disconnect(); mix.out!.connect(a); mix.master!.connect(b); [0, 1].forEach((i) => { a.connect(join, i, i); b.connect(join, i, i + 2); }); join.connect(ctx.destination); mix.master!.gain.cancelScheduledValues(0); mix.master!.gain.value = 1;
  const dt = 1 / 60; for (let i = 1; i < scene.seconds * 60 - 1; i++) ctx.suspend(i * dt).then(() => { scene.step(i * dt, dt, { ears, world }); sounds = Math.max(sounds, mix.playing); ctx.resume(); });
  scene.step(0, 0, { ears, world }); const out = await ctx.startRendering(), [L, R, l, r] = [0, 1, 2, 3].map((i) => out.getChannelData(i)); let peak = 0, raw = 0, bad = false, el = 0, er = 0, pressed = 0; const n = rate / 2, halves: number[] = [];
  for (let i = 0; i < L.length; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); raw = Math.max(raw, Math.abs(l[i]), Math.abs(r[i])); bad ||= !Number.isFinite(L[i] + R[i]); el += L[i] ** 2; er += R[i] ** 2; }
  for (let i = 0; i + n <= L.length; i += n) halves.push(10 * Math.log10((10 ** (loudness(L.slice(i, i + n), true) / 10) + 10 ** (loudness(R.slice(i, i + n), true) / 10)) + 1e-9));
  for (let i = 0; i + 1600 <= L.length; i += 1600) { let x = 0, y = 0; for (let j = i; j < i + 1600; j++) { x += L[Math.min(L.length - 1, j + 192)] ** 2 + R[Math.min(L.length - 1, j + 192)] ** 2; y += l[j] ** 2 + r[j] ** 2; } if (y > 1) pressed = Math.max(pressed, 10 * Math.log10(y / (x + 1e-9))); }
  return { name: scene.name, peak, raw, loud: Math.max(...halves), mean: 10 * Math.log10(halves.reduce((s, h) => s + 10 ** (h / 10), 0) / halves.length), pressed, sounds, left: el / (el + er), bad, pcm: [L, R] };
}

export function soundTest(sound: Sound, world: World) {
  const page = document.createElement("div"), el = (tag: string, text = "", to: HTMLElement = page) => { const e = document.createElement(tag); e.textContent = text; to.append(e); return e; };
  page.style.cssText = "position:fixed;inset:0;overflow:auto;padding:28px clamp(20px,6vw,96px) 60px;background:#1c1511;z-index:9"; document.getElementById("menu")!.hidden = true; document.body.append(page);
  const button = (text: string, to: HTMLElement, go: () => void) => { const b = el("button", text, to) as HTMLButtonElement; b.className = "btn"; b.type = "button"; b.style.cssText = "padding:8px 14px;font-size:15px;margin:0 6px 6px 0"; b.onclick = go; return b; };
  const slider = (text: string, max: number, to: HTMLElement) => { const l = el("label", text, to), s = document.createElement("input"); s.type = "range"; s.min = "0"; s.max = String(max); s.step = "0.5"; s.value = "0"; s.style.cssText = "display:block;width:100%;padding:0;border:0;background:none;height:26px;accent-color:#e0b27a"; l.style.cssText = "max-width:560px;margin:10px 0"; l.append(s); return s; };
  let ears = new Ears(sound, world), scene: Scene | undefined, from = 0, last = 0, car = "", held = false, v = 0;
  el("h1", "Sounds"); const now = el("p", "Loading the sounds…"); now.style.cssText = "margin:12px 0;color:#ffc27a;position:sticky;top:-28px;background:#1c1511;padding:8px 0"; sound.onMade = () => { now.textContent = "Ready"; fill(); gunButtons(); };
  page.append(document.getElementById("mix")!); document.getElementById("mix")!.style.cssText = "max-width:560px;margin-bottom:22px";

  // An engine to play with
  el("h2", "Try an engine"); el("p", "Choose a car, then move the sliders, or hold the pedal (or the space bar) and let go again."); const row = el("div"), buttons = CARS.map((c) => { const b = button(c.name, row, () => { sound.start(); scene = undefined; car = car === c.id ? "" : c.id; v = 0; speed.value = gas.value = "0"; ears = new Ears(sound, world); show(); }); return [c.id, b] as const; });
  const show = () => { for (const [id, b] of buttons) b.setAttribute("aria-pressed", String(id === car)); for (const [id, b] of buttons) b.style.outline = id === car ? "3px solid #ffc27a" : ""; };
  const speed = slider("Speed (0 to 120 km/h)", 120, page), gas = slider("Gas (left: foot off the pedal, right: full gas)", 100, page), pedal = button("Hold the gas pedal", page, () => {}), what = el("p", ""); speed.oninput = () => { v = +speed.value / 3.6; };
  const press = (down: boolean) => { held = down; gas.value = down ? "100" : "0"; }; pedal.onpointerdown = () => press(true); addEventListener("pointerup", () => { if (held) press(false); });
  addEventListener("keydown", (e) => { if (e.code === "Space" && car) { e.preventDefault(); if (!e.repeat) { press(true); coasts = true; } } }); addEventListener("keyup", (e) => { if (e.code === "Space" && car) { e.preventDefault(); press(false); } });
  let coasts = false; pedal.addEventListener("pointerdown", () => { coasts = true; }); for (const s of [speed, gas]) s.addEventListener("input", () => { coasts = false; });
  const tryOut = (dt: number) => {
    if (coasts) { v = Math.max(0, held ? v + (34 - v) * 0.3 * dt : v - (1.2 + v * 0.13) * dt); speed.value = String(v * 3.6); }
    own(ears, car, v, +gas.value / 100); ears.frame(EYE, PLACE, dt); const m = ears.motor(1), e = carInfo(car).engine; what.textContent = `${Math.round(v * 3.6)} km/h` + (e && m ? `, gear ${m.gear + 1}, about ${(Math.round((m.fire * 30) / 50) * 50).toLocaleString("en")} turns a minute` : "");
  };

  // The gun
  el("h2", "The gun").style.marginTop = "26px"; el("p", "In the game it is only heard in Battlefield. Its slider is called Gun, at the top. You can start an engine above and fire while it runs."); const none = el("p"), arms = el("div"), away = slider("How far away (left: your own gun, right: a friend 150 metres away)", 150, page), single = el("p"); let firing = false, next = 0, filling = -1;
  const trigger = button("Hold to fire", arms, () => {}); trigger.onpointerdown = () => { sound.start(); scene = undefined; firing = true; next = 0; }; for (const e of ["pointerup", "pointercancel", "blur"]) addEventListener(e, () => { firing = false; });
  button("Reload", arms, () => { sound.start(); scene = undefined; filling = 0; }); button("No bullets left", arms, () => { sound.start(); ears.empty(MG); });
  const gun = (dt: number) => {
    const d = +away.value, at: Vec3 = [PLACE[0], PLACE[1], PLACE[2] + d]; if (firing && (next -= dt) <= 0) { ears.shot(MG, at, !d); next = Math.max(0, next + 1 / MG.rate); }
    ears.reload(1, MG, at, !d, filling); if (filling >= 0) filling = filling >= 1 ? -1 : Math.min(1, filling + dt / MG.reload);
  };
  const gunButtons = () => { single.textContent = ""; none.textContent = sound.versions(`${MG.sound} shot`) ? "" : "The recordings of the gun are not here yet."; for (const n of GUN) { const p = el("span", " " + { shot: "One shot", off: "Old box off", on: "New box on", belt: "Belt", bolt: "Bolt", empty: "No bullets" }[n] + ": ", single); for (let i = 0; i < sound.versions(`${MG.sound} ${n}`); i++) button(String(i + 1), p, () => { sound.start(); sound.play(`${MG.sound} ${n}`, { bus: "gun", loud: -16, vary: 0, version: i, keep: true }); }); } };

  // Every voice by itself, so the owner can say which one has to go
  el("h2", "Zombie voices, one by one").style.marginTop = "26px"; el("p", "As loud as a zombie close to you. Tell me the number of any you don't like."); const TITLES: [VoiceName, string][] = [["groan", "Walker"], ["walker", "Walker dies"], ["screech", "Runner"], ["runner", "Runner dies"], ["roar", "Giant"], ["giant", "Giant dies"]];
  const shelf = el("div"), fill = () => { shelf.textContent = ""; for (const [name, title] of TITLES) { const p = el("p", "", shelf); el("b", title + ": ", p); for (let i = 0; i < sound.versions(name); i++) button(String(i + 1), p, () => { sound.start(); sound.play(name, { bus: "zombie", loud: -15, vary: 0, version: i, keep: true }); }); } };

  // Scenes
  const SCENES = scenes(); el("h2", "Short scenes").style.marginTop = "26px"; for (const s of SCENES) { const p = el("p"); button("Play", p, () => { sound.start(); car = ""; show(); ears = new Ears(sound, world); scene = s; from = last = performance.now(); now.textContent = `Playing: ${s.name}`; }); el("b", s.name + ": ", p); el("span", s.hint, p); }
  const loop = (t: number) => {
    requestAnimationFrame(loop); const dt = Math.min(0.1, (t - last) / 1000); last = t; if (!scene) gun(dt); if (car) return tryOut(dt);
    if (scene) { const s = (t - from) / 1000; if (s < scene.seconds) return scene.step(s, dt, { ears, world }); scene = undefined; now.textContent = "Ready"; } sound.frame({ p: PLACE, right: [-1, 0], ahead: [0, 1] });
  };
  requestAnimationFrame(loop); if (sound.made) sound.onMade();
  (window as any).__sounds = { made: () => sound.made, most: MOST, scenes: SCENES.map((s) => s.name), check: async (i: number, wav = false) => { const { pcm, ...r } = await check(sound, world, SCENES[i]); if (!wav) return r; const d = new Int16Array(pcm[0].length * 2); pcm[0].forEach((x, j) => { d[j * 2] = x * 32767; d[j * 2 + 1] = pcm[1][j] * 32767; }); let s = ""; const b = new Uint8Array(d.buffer); for (let j = 0; j < b.length; j += 8192) s += String.fromCharCode(...b.subarray(j, j + 8192)); return { ...r, wav: btoa(s) }; } };
}
