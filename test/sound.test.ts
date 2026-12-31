// The sounds themselves (no broken numbers, no clicks, equally loud) and the rules for playing them. What they sound like can only be judged by ear: http://localhost:5757/?sounds
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHASE, DOWN, WANDER } from "../shared/zombies";
import { zombieInfo, ZOMBIES, type ZombieInfo } from "../zombies/list";
import { CARS } from "../cars/list";
import type { Seen } from "../client/crowd";
import { readFileSync, statSync } from "node:fs";
import { MyGun } from "../client/gun";
import { fromYaw } from "../shared/math";
import { pack } from "../shared/protocol";
import { layers } from "../client/sound/engine";
import { Ears, vague } from "../client/sound/ears";
import LIST from "../sounds/list.json";
import { Drive } from "../client/sound/gears";
import { GUN, VOICES } from "../client/sound/files";
import { make, NAMES, RECIPES, type Recipe } from "../client/sound/recipes";
import { arrive, BUSES, share, Shuffle, START, type Play } from "../client/sound/mixer";
import { LEVEL, loudness } from "../client/sound/tone";
import { CLICKS, DROPS, handling } from "../client/reload";
import { WEAPONS, weaponInfo } from "../weapons/list";

const MG = weaponInfo("machinegun"), PARTS = CLICKS.map(([, n]) => n);

test("every sound has clean numbers, soft ends and the same loudness", () => {
  for (const name of NAMES) for (let v = 0; v < (RECIPES[name] as Recipe).many; v++) {
    const w = make(name, v), loop = !!(RECIPES[name] as Recipe).loop; let top = 0, jump = 0; const at = `${name} ${v + 1}`;
    for (let i = 0; i < w.length; i++) { assert.ok(Number.isFinite(w[i]), at); top = Math.max(top, Math.abs(w[i])); if (i) jump = Math.max(jump, Math.abs(w[i] - w[i - 1])); }
    if (loop) assert.ok(Math.abs(w[0] - w[w.length - 1]) <= jump * 1.2, `${at}: a click where it starts again`);
    else assert.ok(Math.abs(w[0]) < top * 0.02 && Math.abs(w[w.length - 1]) < top * 0.02, `${at}: a click at an end`);
    assert.ok(Math.abs((loudness(w, loop) + loudness(w, loop, true)) / 2 - LEVEL) < 0.1, at); assert.ok(top < 2, `${at}: too spiky, ${top}`);
  }
});
test("the versions of a sound differ, and each is the same on every computer", () => {
  for (const name of NAMES) { const a = make(name, 0); assert.deepEqual(a, make(name, 0)); if ((RECIPES[name] as Recipe).many > 1) assert.notDeepEqual(a.slice(200, 400), make(name, 1).slice(200, 400), name); }
});
test("never the same version twice in a row, and all of them are used", () => {
  const s = new Shuffle(), used = new Set<number>(); let last = -1;
  for (let i = 0; i < 400; i++) { const v = s.pick("x", 5); assert.notEqual(v, last); assert.ok(v >= 0 && v < 5); used.add(v); last = v; } assert.equal(used.size, 5); assert.equal(s.pick("one", 1), 0); assert.equal(s.pick("one", 1), 0);
});
test("the engine goes through all gears and does not jump back and forth at a steady speed", () => {
  for (const { engine: m } of CARS) if (m) {
    const d = new Drive(); let ups = 0; for (let v = 0; v < 33; v += 0.08) if (d.step(m, v, 1, false, 1 / 60) > 0) ups++;
    assert.equal(ups, m.gears.length - 1); assert.ok(d.fire <= m.max * 1.05);
    for (let v = 1; v < 33; v += 0.7) for (const gas of [0.2, 1]) { let n = 0; for (let i = 0; i < 300; i++) if (d.step(m, v, gas, false, 1 / 60) && i > 120) n++; assert.equal(n, 0, `at ${v.toFixed(1)} m/s`); }
    for (let i = 0; i < 300; i++) d.step(m, 0, 0, false, 1 / 60); assert.equal(d.gear, 0); assert.ok(Math.abs(d.fire - m.idle) < 1);
  }
});
test("sounds come from the right side, get quieter and duller far away, and end", () => {
  const ear = { p: [0, 0, 0] as [number, number, number], ahead: [0, 1] as [number, number], right: [-1, 0] as [number, number] }, at = (x: number, z: number) => arrive(ear, [x, 0, z], 8, 150);
  assert.ok(at(-20, 0).side > 0.7 && at(20, 0).side < -0.7 && Math.abs(at(0, 20).side) < 1e-6); // looking to +z, the right hand is at -x
  assert.equal(at(0, 5).loud, 1); assert.ok(at(0, 30).loud < 0.3 && at(0, 30).loud > at(0, 90).loud); assert.equal(at(0, 151).loud, 0); assert.ok(at(0, 90).cut < at(0, 20).cut && at(0, -20).cut < at(0, 20).cut);
});

// ---------- zombies: a pretend mixer writes down what is played ----------
type Call = { name: string; o: Play };
function listen() {
  const calls: Call[] = [], mixer = { play: (name: string, o: Play) => { calls.push({ name, o }); return true; }, hold: () => {}, engine: () => {}, frame: () => {} };
  const ears = new Ears(mixer as any, { ground: () => ({ h: 0, n: [0, 1, 0] }), height: new Float32Array(257 * 257).fill(5), props: [[30, 10], [-20, 40], [50, -30]].map(([x, z]) => ({ type: "pine", x, y: 5, z })) } as any); ears.me = 1; const go = (seconds: number, zombies: Seen[] = []) => { for (let i = 0; i < seconds * 60; i++) ears.frame([0, 2, 0], [0, 2, 10], 1 / 60, zombies); };
  return { ears, calls, go, names: () => calls.map((c) => c.name) };
}
const [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo);
const zombie = (id: number, kind: ZombieInfo, st: number, x: number, z: number): Seen => ({ id, kind, st, x, z, yaw: 0, car: 1, spot: 0, speed: 0, health: 1, limp: false });
const count = (names: string[], n: string) => names.filter((x) => x === n).length;

test("growls only from known zombies, never from the exact place, and listening longer does not help", () => {
  const t = listen(); t.go(30); assert.ok(!t.names().some((n) => (VOICES as readonly string[]).includes(n))); t.calls.length = 0; // no zombies, no growls
  const z = [zombie(3, WALKER, WANDER, 60, 80), zombie(4, RUNNER, WANDER, -50, 20)]; t.go(240, z); const growls = (count(t.names(), "groan") + count(t.names(), "screech")) / 4; assert.ok(growls > 6 && growls < 16, `${growls} growls a minute`); // long enough for both of them to growl
  for (const n of ["groan", "screech"]) { const places = new Set(t.calls.filter((c) => c.name === n).map((c) => `${c.o.at![0].toFixed(3)} ${c.o.at![2].toFixed(3)}`)); assert.equal(places.size, 1); }
  for (let id = 0; id < 200; id++) for (const d of [30, 70, 140]) { const [x, y] = vague(id, d, 0, [0, 0, 0], 0.4), off = Math.hypot(x - d, y); assert.ok(off > d * 0.1 && off <= 25, `${off} metres`); }
});
test("birds sing in the trees and are quiet with a zombie around", () => {
  const birds = (z: Seen[]) => { const t = listen(); t.go(120, z); return t.names().filter((x) => ["bird", "crow", "gull"].includes(x)).length; };
  assert.ok(birds([]) > 10); assert.equal(birds([zombie(1, WALKER, DOWN, 20, 20)]), 0); assert.ok(birds([zombie(1, WALKER, DOWN, 130, 0)]) > 10);
});
test("a crush: one voice, at once, quieter for a friend's kill, and at most 4 together", () => {
  const own = listen(), friend = listen(); own.ears.crushed([0, 0, 5], WALKER, true); friend.ears.crushed([0, 0, 5], WALKER, false); assert.deepEqual(own.names(), ["walker"]); assert.equal(own.calls[0].o.wait ?? 0, 0); assert.ok(friend.calls[0].o.loud < own.calls[0].o.loud);
  const t = listen(); for (let i = 0; i < 12; i++) t.ears.crushed([0, 0, 5], RUNNER, true); assert.equal(t.calls.length, 4); t.ears.crushed([0, 0, 5], GIANT, false); assert.equal(count(t.names(), "giant"), 1); t.go(1); t.ears.crushed([0, 0, 5], RUNNER, true); assert.equal(count(t.names(), "runner"), 5);
});
test("a crowd does not chatter all the time", () => {
  const crowd = (st: number) => Array.from({ length: 60 }, (_, i) => zombie(i + 1, i % 5 ? WALKER : RUNNER, st, Math.sin(i) * (12 + i * 2), Math.cos(i) * (12 + i * 2))), t = listen(); t.go(60, crowd(CHASE)); const chase = t.calls.length; assert.ok(chase > 15 && chase < 45, `${chase} voices a minute from a crowd that chases`);
  t.calls.length = 0; t.go(60, crowd(WANDER)); assert.ok(t.calls.length > 5 && t.calls.length < 25, `${t.calls.length} from a crowd that wanders`);
});
test("the sliders: silent at 0, never quieter when pushed up, and the start is in between", () => {
  assert.deepEqual([...BUSES], ["car", "zombie", "island", "gun"]); for (const b of BUSES) { assert.equal(share(b, 0), 0); assert.ok(Math.abs(share(b, START[b].at) - START[b].gain) < 1e-9); for (let v = 0.01; v < 1; v += 0.01) assert.ok(share(b, v + 0.01) > share(b, v)); }
});

// ---------- guns ----------
test("my own gun is heard from the middle, a friend's from its place and quieter, and all of it belongs to the Gun slider", () => {
  const t = listen(); t.ears.shot(MG, [3, 0, 40], true); t.ears.shot(MG, [3, 0, 40], false); t.ears.empty(MG); assert.deepEqual(t.names(), ["heavy shot", "heavy shot", "heavy empty"]); const [mine, theirs] = t.calls; assert.ok(!mine.o.at && theirs.o.at && theirs.o.loud < mine.o.loud); assert.ok(t.calls.every((c) => c.o.bus === "gun"));
});
test("reloading: box off, box on, belt, bolt, each once and at the moment it can be seen, however fast the pictures come", () => {
  for (const fps of [15, 60, 240]) { const t = listen(), at: number[] = []; for (let round = 0; round < 2; round++) { for (let k = 0; k <= MG.reload; k += 1 / fps) { const n = t.calls.length; t.ears.reload(1, MG, [0, 0, 0], true, k / MG.reload); if (t.calls.length > n) at.push(k); } t.ears.reload(1, MG, [0, 0, 0], true, -1); } assert.deepEqual(t.names(), [...PARTS, ...PARTS].map((n) => `heavy ${n}`)); CLICKS.forEach(([k], i) => assert.ok(at[i] >= k * MG.reload && at[i] < k * MG.reload + 1 / fps + 1e-9)); }
  assert.ok(handling(0.151).at[0] >= 0 && handling(DROPS).box === "gone" && CLICKS[0][0] < DROPS); assert.ok(handling(CLICKS[1][0]).at[0] < 0.05, "the new box is almost in its place"); assert.ok(handling(CLICKS[2][0]).belt < 0.2 && handling(CLICKS[3][0]).belt === 1);
  const late = listen(); late.ears.reload(2, MG, [0, 0, 9], false, 0.8); assert.equal(late.calls.length, 0, "nothing at once for whoever comes later"); late.ears.reload(2, MG, [0, 0, 9], false, 0.9); assert.deepEqual(late.names(), ["heavy bolt"]);
});
test("reloading: nothing is heard twice when the clock goes back a little", () => { const t = listen(); for (let k = 0; k <= 1; k += 0.004) { t.ears.reload(1, MG, [0, 0, 0], true, k); t.ears.reload(1, MG, [0, 0, 0], true, Math.max(0, k - 0.01)); } assert.deepEqual(t.names(), PARTS.map((n) => `heavy ${n}`)); });
test("without any bullets: one click each time the button is pressed, none while it is held, and none while it reloads", () => {
  let clicks = 0, now = 0; const net: any = { id: 1, round: { mode: "battlefield", phase: "play" } }, mouse = { locked: true, fire: false, pressed: false }, mine = new MyGun({} as any, net, mouse as any, {} as any, { marks: () => [], show: () => null } as any, { empty: () => { clicks++; } });
  const s = pack([0, 5, 0], fromYaw(0), [0, 0, 0], 0, 0), go = (steps: number) => { for (let i = 0; i < steps; i++) mine.step(s, now += 50, false, "buggy", [], () => null); }, press = () => { mouse.fire = mouse.pressed = true; }, heard = () => { const n = clicks; clicks = 0; return n; };
  mine.fresh(0); go(5); mine.fix({ at: now, loaded: 3, spare: 0, ready: 0, full: 0, heat: 0, shots: 97 }); press(); go(6); assert.equal(mine.loaded, 0); assert.equal(heard(), 0, "first the last shot, then the click"); go(40); assert.equal(heard(), 1, "still held: only once"); mouse.fire = false; go(5); assert.equal(heard(), 0);
  for (let i = 0; i < 3; i++) { press(); go(1); mouse.fire = false; go(3); } assert.equal(heard(), 3); mine.fix({ at: now, loaded: 1, spare: 50, ready: 0, full: 0, heat: 0, shots: 99 }); press(); go(30); assert.ok(mine.reloading(now) >= 0); assert.equal(heard(), 0, "it reloads by itself"); net.round.mode = "normal"; assert.equal(mine.weapon, null, "Normal has no guns");
});

// ---------- the sound files ----------
test("every sound in the list lies inside its file, and all files together stay small", () => {
  let all = 0; for (const [g, { sounds }] of Object.entries(LIST)) { const size = statSync(`sounds/${g}.mp3`).size, seconds = size / 8000; all += size; for (const s of sounds) assert.ok(s.at >= 0.1 && s.long > 0.1 && s.at + s.long < seconds, `${g}: ${s.name} ends after the file`); }
  assert.ok(all < 4.5e6, `${(all / 1e6).toFixed(1)} MB`);
});
test("every sound file is named in CREDITS.md", () => { const text = readFileSync("CREDITS.md", "utf8"); for (const g of Object.keys(LIST)) assert.ok(text.includes(`sounds/${g}.mp3`), `CREDITS.md does not say where sounds/${g}.mp3 comes from`); });
test("an engine blends its loops without gaps or jumps, from idling to full speed", () => {
  for (const { engine: m } of CARS) if (m) {
    const { sounds } = LIST[m.sound]; let before: number[] | undefined;
    for (const gas of [0, 0.5, 1]) { before = undefined; for (let f: number = m.idle * 0.9; f < m.max * 1.1; f *= 1.01) { const now = layers(sounds, f, gas), sum = now.reduce((s, v) => s + v * v, 0); assert.ok(sum > 0.99 && sum < 1.6, `${sum} at ${f}`); before?.forEach((v, i) => assert.ok(Math.abs(v - now[i]) < 0.08)); before = now; } }
    const speeds = [...new Set(sounds.map((s) => s.hz))].sort((a, b) => a - b); speeds.slice(1).forEach((h, i) => assert.ok(h / speeds[i] < 1.7, "too far apart: it would sound like a tape that runs faster")); assert.ok(m.max / speeds.at(-1)! < 1.2);
    for (const h of speeds.slice(1)) for (const n of ["on", "off"]) assert.ok(sounds.some((s) => s.hz === h && s.name === n), `${n} at ${h} is missing`);
  }
});
test("every zombie voice has five versions or more, and dying takes less than a second", () => {
  const all: { name: string; long: number }[] = LIST.zombies.sounds; assert.deepEqual([...new Set(all.map((s) => s.name))].sort(), [...VOICES].sort());
  for (const n of VOICES) assert.ok(all.filter((s) => s.name === n).length >= 5, n); for (const z of ZOMBIES) for (const s of all) if (s.name === z.voice.death[0]) assert.ok(s.long < 1, `${s.name}: ${s.long} s`);
});
test("every gun has all its sounds, and several versions of the shot", () => {
  for (const w of WEAPONS) {
    const all: { name: string; long: number }[] = LIST[w.sound].sounds, of = (n: string) => all.filter((s) => s.name === `${w.sound} ${n}`); assert.deepEqual([...new Set(all.map((s) => s.name))].sort(), GUN.map((n) => `${w.sound} ${n}`).sort());
    assert.ok(of("shot").length >= 6, "the same shot again and again sounds like a toy");
  }
});
test("a zombie that nobody is near is not heard, and the electric car is silent when it stands", () => {
  const t = listen(); t.go(60, [zombie(1, WALKER, WANDER, 130, 0), zombie(2, RUNNER, WANDER, 0, 120)]); assert.ok(!t.names().some((n) => (VOICES as readonly string[]).includes(n)));
  const used: string[] = [], ears = new Ears({ play: () => true, hold: () => {}, engine: (_: string, g: string) => used.push(g), frame: () => {} } as any, { ground: () => ({ h: 0 }), height: new Float32Array(257 * 257).fill(5), props: [] } as any); ears.me = 1;
  const drive = (type: string, v: number) => { used.length = 0; for (let i = 0; i < 60; i++) { ears.car({ id: 1, type, p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, v], slide: 0, push: 0, down: true }); ears.frame([0, 2, -6], [0, 2, 10], 1 / 60); } return [...new Set(used)]; };
  assert.deepEqual(drive("sanku", 0), []); assert.deepEqual(drive("sanku", 15), ["electric"]); assert.deepEqual(drive("buggy", 0), ["buggy"]); assert.deepEqual(drive("dusti", 15), ["truck"]); assert.deepEqual(drive("hilux", 15), ["hilux"]); assert.deepEqual(drive("ghost", 0), ["v8"]);
});
