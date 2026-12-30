// The sounds themselves (no broken numbers, no clicks, equally loud) and the rules for playing them. What they sound like can only be judged by ear: http://localhost:5757/?sounds
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHASE, DOWN, HOLD, WANDER } from "../shared/zombies";
import { zombieInfo, type ZombieInfo } from "../zombies/list";
import { CARS } from "../cars/list";
import type { Seen } from "../client/crowd";
import { Ears, vague } from "../client/sound/ears";
import { blend, Drive } from "../client/sound/gears";
import { FIRE } from "../client/sound/rates";
import { make, NAMES, RECIPES, type Recipe } from "../client/sound/recipes";
import { arrive, BUSES, share, Shuffle, START, type Play } from "../client/sound/mixer";
import { LEVEL, loudness } from "../client/sound/tone";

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
  for (const f of [20, 27, 40, 70, 100, 180]) { const b = blend(FIRE.buggy, f); assert.ok(Math.abs(b.reduce((s, x) => s + x[1] ** 2, 0) - 1) < 1e-6); for (const [i, , rate] of b) assert.ok(Math.abs(rate * FIRE.buggy[i] - f) < 1e-6); }
});
test("sounds come from the right side, get quieter and duller far away, and end", () => {
  const ear = { p: [0, 0, 0] as [number, number, number], ahead: [0, 1] as [number, number], right: [-1, 0] as [number, number] }, at = (x: number, z: number) => arrive(ear, [x, 0, z], 8, 150);
  assert.ok(at(-20, 0).side > 0.7 && at(20, 0).side < -0.7 && Math.abs(at(0, 20).side) < 1e-6); // looking to +z, the right hand is at -x
  assert.equal(at(0, 5).loud, 1); assert.ok(at(0, 30).loud < 0.3 && at(0, 30).loud > at(0, 90).loud); assert.equal(at(0, 151).loud, 0); assert.ok(at(0, 90).cut < at(0, 20).cut && at(0, -20).cut < at(0, 20).cut);
});

// ---------- zombies: a pretend mixer writes down what is played ----------
type Call = { name: string; o: Play };
function listen() {
  const calls: Call[] = [], ducks: number[] = [], mixer = { play: (name: string, o: Play) => { calls.push({ name, o }); return true; }, hold: () => {}, frame: () => {}, duck: (db: number) => ducks.push(db) };
  const ears = new Ears(mixer as any, { ground: () => ({ h: 0, n: [0, 1, 0] }), height: new Float32Array(257 * 257).fill(5), props: [[30, 10], [-20, 40], [50, -30]].map(([x, z]) => ({ type: "pine", x, y: 5, z })) } as any); ears.me = 1; const go = (seconds: number, zombies: Seen[] = []) => { for (let i = 0; i < seconds * 60; i++) ears.frame([0, 2, 0], [0, 2, 10], 1 / 60, zombies); };
  return { ears, calls, ducks, go, names: () => calls.map((c) => c.name) };
}
const [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo);
const zombie = (id: number, kind: ZombieInfo, st: number, x: number, z: number): Seen => ({ id, kind, st, x, z, yaw: 0, car: 1, spot: 0, speed: 0 });
const count = (names: string[], n: string) => names.filter((x) => x === n).length;

test("a crush has three layers at once, louder and deeper at speed, and the engine steps back", () => {
  const slow = listen(), fast = listen(); slow.ears.crushed([0, 0, 5], WALKER, 10, true); fast.ears.crushed([0, 0, 5], WALKER, 33, true);
  assert.deepEqual(slow.names().sort(), ["crunch", "impact", "walker"]); for (const c of slow.calls) assert.ok((c.o.wait ?? 0) < 0.1); assert.equal(slow.ducks.length, 1);
  const a = slow.calls.find((c) => c.name === "impact")!.o, b = fast.calls.find((c) => c.name === "impact")!.o; assert.ok(b.loud > a.loud && b.rate! < a.rate!);
  const r = listen(); r.ears.crushed([0, 0, 5], RUNNER, 20, true); assert.ok(r.names().includes("runner")); const g = listen(); g.ears.crushed([0, 0, 5], GIANT, 20, false); assert.ok(g.calls.find((c) => c.name === "giant")!.o.far! > 200);
});
test("a friend's kill is quieter and leaves the player's engine alone", () => {
  const own = listen(), friend = listen(); own.ears.crushed([0, 0, 5], WALKER, 20, true); friend.ears.crushed([0, 0, 5], WALKER, 20, false);
  own.calls.forEach((c, i) => assert.ok(friend.calls[i].o.loud < c.o.loud)); assert.equal(friend.ducks.length, 0);
});
test("in a group at most 4 complete deaths, and one bigger crunch for the rest", () => {
  const t = listen(); for (let i = 0; i < 12; i++) t.ears.crushed([0, 0, 5], WALKER, 25, true); t.go(0.1); assert.equal(count(t.names(), "walker"), 4); assert.equal(count(t.names(), "mash"), 1);
  t.go(1); t.ears.crushed([0, 0, 5], WALKER, 25, true); assert.equal(count(t.names(), "walker"), 5);
});
test("the volume starts where the owner put it, and a slider all the way up is not much louder than that", () => {
  assert.deepEqual(BUSES.map((b) => START[b].at), [0.09, 0.59, 0.28]);
  for (const b of BUSES) { const db = (v: number) => 20 * Math.log10(share(b, v)); assert.equal(share(b, 0), 0); assert.ok(Math.abs(share(b, START[b].at) - START[b].gain) < 1e-9); for (let v = 0.01; v < 1; v += 0.01) assert.ok(share(b, v + 0.01) > share(b, v)); assert.ok(db(1) - db(START[b].at) < 16, b); }
});
test("effects stay few: a crowd that chases or wanders does not chatter all the time", () => {
  const crowd = (st: number) => Array.from({ length: 60 }, (_, i) => zombie(i + 1, i % 5 ? WALKER : RUNNER, st, Math.sin(i) * (12 + i * 2), Math.cos(i) * (12 + i * 2))), t = listen(); t.go(60, crowd(CHASE)); const chase = t.calls.length; assert.ok(chase > 15 && chase < 45, `${chase} sounds a minute from a crowd that chases`);
  t.calls.length = 0; t.go(60, crowd(WANDER)); assert.ok(t.calls.length > 5 && t.calls.length < 25, `${t.calls.length} from a crowd that wanders`);
});
test("knocked down: a thud and a grunt, once, and no death", () => {
  const t = listen(); t.go(0.1, [zombie(5, WALKER, CHASE, 0, 4)]); t.calls.length = 0; t.ears.toppled(5, [0, 0, 4], WALKER, 6, true); t.go(1, [zombie(5, WALKER, DOWN, 0, 4)]);
  assert.equal(count(t.names(), "topple"), 1); assert.equal(count(t.names(), "grunt"), 1); assert.equal(count(t.names(), "walker"), 0);
  const f = listen(); f.go(0.1, [zombie(5, WALKER, CHASE, 0, 40)]); f.go(1, [zombie(5, WALKER, DOWN, 0, 40)]); assert.equal(count(f.names(), "topple"), 1); // by a friend
});
test("growls only from known zombies, never from the exact place, and listening longer does not help", () => {
  const t = listen(); t.go(30); assert.ok(!t.names().some((n) => ["growl", "hiss", "rumble"].includes(n))); t.calls.length = 0; // no zombies, no growls
  const z = [zombie(3, WALKER, WANDER, 60, 80), zombie(4, RUNNER, WANDER, -50, 20)]; t.go(240, z); const growls = (count(t.names(), "growl") + count(t.names(), "hiss")) / 4; assert.ok(growls > 6 && growls < 16, `${growls} growls a minute`); // long enough for both of them to growl
  for (const n of ["growl", "hiss"]) { const places = new Set(t.calls.filter((c) => c.name === n).map((c) => `${c.o.at![0].toFixed(3)} ${c.o.at![2].toFixed(3)}`)); assert.equal(places.size, 1); }
  for (let id = 0; id < 200; id++) for (const d of [30, 70, 140]) { const [x, y] = vague(id, d, 0, [0, 0, 0], 0.4), off = Math.hypot(x - d, y); assert.ok(off > d * 0.1 && off <= 25, `${off} metres`); }
});
test("round: three beeps, a start, one siren, a faster heart, and the right ending", () => {
  const t = listen(), r = (phase: string, left: number, results?: any) => ({ phase, until: left * 1000, mins: 5, frenzy: 60000, host: 1, results }) as any, run = (phase: string, from: number, to: number) => { for (let x = from; x > to; x -= 0.05) { t.ears.clock(r(phase, x), 0, 1); t.ears.frame([0, 2, 0], [0, 2, 10], 0.05); } };
  run("countdown", 3, 0); assert.equal(count(t.names(), "beep"), 3); run("play", 70, 50); assert.equal(count(t.names(), "go"), 1); assert.equal(count(t.names(), "siren"), 1); const slow = count(t.names(), "heart"); run("play", 50, 30); run("play", 30, 10.1); const before = count(t.names(), "heart"); run("play", 10.1, 0.05); const fast = count(t.names(), "heart") - before; assert.ok(slow >= 8 && fast > slow, `${slow} ${fast}`);
  assert.equal(count(t.names(), "beep"), 13); t.ears.clock(r("over", 0, [{ id: 1, kills: 3 }, { id: 2, kills: 3 }]), 0, 1); assert.equal(count(t.names(), "win"), 1); // a tie counts as winning
  const u = listen(); u.ears.clock(r("play", 100), 0, 1); u.ears.clock(r("over", 0, [{ id: 2, kills: 3 }, { id: 1, kills: 1 }]), 0, 1); assert.deepEqual(u.names(), ["over"]); // came in during the round: no start sound
  const n = listen(); n.ears.clock(r("play", 100), 0, 1); n.ears.clock(r("over", 0, [{ id: 1, kills: 0 }]), 0, 1); assert.deepEqual(n.names(), ["over"]);
});
test("birds sing in the trees and are quiet with a zombie around", () => {
  const birds = (z: Seen[]) => { const t = listen(); t.go(120, z); return t.names().filter((x) => ["bird", "crow", "gull"].includes(x)).length; };
  assert.ok(birds([]) > 10); assert.equal(birds([zombie(1, WALKER, DOWN, 20, 20)]), 0); assert.ok(birds([zombie(1, WALKER, DOWN, 130, 0)]) > 10);
});
test("zombies on the car scratch it", () => { const t = listen(); t.go(10, [zombie(8, WALKER, HOLD, 0, 1)]); const n = count(t.names(), "scratch"); assert.ok(n >= 3 && n < 10, `${n}`); });
