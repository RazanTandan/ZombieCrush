// How damaged cars look, in modes in which cars have health: dents and loose parts on every car, smoke, sparks, lamps, wrecks, and the blows of the zombies. Only the picture, without a browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CARS, carInfo } from "../cars/list";
import type { CarModel } from "../cars/parts";
import { Dust } from "../client/graphics/dust";
import { battered, bent, breakable, charred, FRONT, lampsOf, LEFT, loose, REAR, RIGHT, smokeOf, STEPS, stepOf, WRECK } from "../client/graphics/harm";
import type { Mesh } from "../client/graphics/mesh";
import { Shape } from "../client/graphics/shape";
import { FIRE, FLARE, SMOKE, SPECK, ZAP } from "../client/graphics/trail";
import { blow, lands } from "../client/pound";
import { SINK, STAYS, Wrecks } from "../client/wrecks";
import type { Quat, Vec3 } from "../shared/math";
import { World } from "../shared/world";

let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same "random" numbers in every run, so a test never fails by chance

const models: [string, CarModel][] = await Promise.all(CARS.map(async ({ id }) => [id, (await import(`../cars/${id}/model.ts`)).default] as [string, CarModel]));
const world = new World(), flat: Quat = [0, 0, 0, 1], span = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

// ---------- dents and loose parts ----------
test("damage comes in steps: scratches, dents, glass, a headlight, a bumper", () => {
  assert.deepEqual(Object.keys(STEPS), ["scratches", "dents", "glass", "lamp", "bumper"]); const at = Object.values(STEPS); assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.deepEqual([0, 0.05, 0.1, 0.3, 0.45, 0.6, 0.75, 1].map(stepOf), [0, 0, 1, 2, 3, 4, 5, 5]);
});
test("the body bends slowly and never suddenly, only loose parts drop, a repaired car is as straight as before, and no dent is deeper than 20 cm", () => {
  const points: Vec3[] = []; for (const x of span(-0.95, 0.95, 0.19)) for (const y of span(-0.3, 1, 0.13)) for (const z of span(-2.2, 2.2, 0.22)) points.push([x, y, z]);
  for (const side of [1, -1]) for (const part of [0, FRONT, REAR, LEFT, RIGHT]) for (const p of points) {
    if (part >= LEFT && Math.abs(p[2]) > 1.1) continue; // no step is that long
    let last = p; bent(p, part, { harm: 0, side, swing: 0 }).forEach((v, i) => assert.ok(Math.abs(v - p[i]) < 1e-9));
    for (const harm of span(0.02, 1, 0.02)) { const q = bent(p, part, { harm, side, swing: 0 }), step = Math.hypot(q[0] - last[0], q[1] - last[1], q[2] - last[2]); assert.ok(step < (part ? 0.35 : 0.05), `${p} moves ${step} m at ${harm}`); last = q; }
    if (!part) assert.ok(Math.hypot(last[0] - p[0], last[1] - p[1], last[2] - p[2]) < 0.2);
  }
  for (const v of loose({ harm: 0.6, swing: 1 })) assert.equal(v, 0); for (const v of loose({ harm: 1, swing: 1 })) assert.ok(v > 0.1 && v < 0.4);
});
/** The surface of a model, and how long all edges are that belong to only one triangle: the rims of its holes. */
function measure(m: Shape) {
  const g = m as unknown as { f: Float32Array; idx: Uint32Array; count: number }, edges = new Map<string, number>(), p = (i: number) => [0, 1, 2].map((k) => g.f[i * 7 + k]), name = (v: number[]) => v.map((x) => Math.round(x * 2e4)).join(); let area = 0, rim = 0;
  for (let t = 0; t < g.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => p(g.idx[t + k])), u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]); area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    for (const [q, r] of [[a, b], [b, c], [c, a]]) { const l = Math.hypot(...q.map((w, i) => w - r[i])); if (l < 1e-4) continue; const key = [name(q), name(r)].sort().join("|"), old = edges.get(key); if (old === undefined) { edges.set(key, l); rim += l; } else if (old) { edges.set(key, 0); rim -= old; } }
  }
  return { area, rim };
}
/** These five have bumpers and side steps. A new car doesn't need any. */
const FULL = ["buggy", "sanku", "dusti", "hilux", "ghost"];
for (const [id, model] of models) test(`${id}: bumpers and steps come loose, and the finer model for dents has the same surface without gaps`, () => {
  const m = new Shape(); (model.bare?.body ?? model.body)(m); const before = measure(m), points = m.verts, part = breakable(m), after = measure(m);
  assert.equal(part.length, m.verts); assert.ok(m.verts > points && m.verts < 9e4, `${points} points, then ${m.verts}`);
  if (FULL.includes(id)) for (const n of [FRONT, REAR, LEFT, RIGHT]) { const many = part.filter((v) => v === n).length; assert.ok(many > 50 && many < m.verts * 0.2, `part ${n} has ${many} points`); }
  assert.ok(Math.abs(after.area / before.area - 1) < 1e-3, `surface ${before.area} and ${after.area}`); assert.ok(Math.abs(after.rim - before.rim) < before.rim * 0.01 + 0.05, `open edges ${before.rim} and ${after.rim} m`);
});
const box = (m: Mesh) => { const low = [9, 9, 9], high = [-9, -9, -9]; m.pos.forEach((v, i) => { low[i % 3] = Math.min(low[i % 3], v); high[i % 3] = Math.max(high[i % 3], v); }); return { low, high }; };
const lit = (m: Mesh, side: number) => { let n = 0; for (let i = 0; i < m.col.length / 4; i++) { const [r, g, b, paint] = m.col.slice(i * 4, i * 4 + 4); if (!paint && r > 235 && g > 228 && b > 175 && m.pos[i * 3 + 2] > 1.5 && m.pos[i * 3] * side > 0.36) n++; } return n; };
for (const [id, model] of models) test(`${id} on Low: every step looks different, one headlight breaks, and a wreck is black`, () => {
  const whole = (model.bare?.plainBody ?? model.plainBody)(), size = box(whole), copy = [...whole.pos]; assert.equal(battered(whole, 0, 1), whole);
  for (const side of [1, -1]) {
    let last = whole;
    for (let step = 1; step <= WRECK; step++) {
      const m = battered(whole, step, side), now = box(m); assert.equal(m.pos.length % 9, 0); assert.equal(m.col.length, (m.pos.length / 3) * 4); assert.ok(m.pos.every(Number.isFinite)); assert.notDeepEqual(m.pos, last.pos); assert.ok(m.pos.length / 9 < 8000, `${m.pos.length / 9} triangles`);
      for (let k = 0; k < 3; k++) { assert.ok(now.low[k] > size.low[k] - (k === 1 ? 0.6 : 0.3), `${step}: ${now.low}`); assert.ok(now.high[k] < size.high[k] + 0.3, `${step}: ${now.high}`); } last = m;
      if (step === 3) assert.ok(lit(m, side) && lit(m, -side)); if (step === 4 || step === 5) { assert.equal(lit(m, side), 0, "the broken headlight"); assert.ok(lit(m, -side), "the other one"); }
    }
    assert.ok(Math.max(...last.col) < 60, "burnt");
  }
  assert.deepEqual(whole.pos, copy, "the whole car stays whole"); assert.ok(Math.max(...charred(model.plainWheel()).col) < 60);
});

// ---------- smoke, sparks and lamps ----------
test("engine smoke: light grey below 60%, black below 30%, fire below 12%, and none in a mode without car health", () => {
  assert.deepEqual([1, 0.6, 0.599, 0.3, 0.299, 0.12, 0.119, 0.01].map(smokeOf), [0, 0, 1, 1, 2, 2, 3, 3]); assert.equal(smokeOf(null), 0); assert.equal(smokeOf(undefined), 0);
});
test("one headlight breaks. Only the lamps of an electric car go up and down, softly, and less than three times a second", () => {
  for (let now = 0; now < 2e4; now += 50) { assert.deepEqual(lampsOf(0.3, 1, false, 1, now), [1, 1, 1]); assert.deepEqual(lampsOf(0.9, 1, false, 1, now), [0, 1, 1]); assert.deepEqual(lampsOf(0.9, -1, false, 2, now), [1, 0, 1]); assert.deepEqual(lampsOf(0.3, 1, true, 1, now), [1, 1, 1]); }
  for (const id of [1, 2, 3, 4, 5, 6]) {
    let dips = 0, down = false, least = 1, last = lampsOf(0.9, 1, true, id, 0)[1]; const seconds = 60;
    for (let t = 1; t < seconds * 60; t++) { const v = lampsOf(0.9, 1, true, id, (t * 1000) / 60)[1]; assert.ok(Math.abs(v - last) < 0.2, `${v - last} from one picture to the next`); last = v; least = Math.min(least, v); if (!down && v < 0.6) { down = true; dips++; } else if (v > 0.8) down = false; }
    assert.ok(dips / seconds > 0.3 && dips / seconds < 3, `${dips / seconds} times a second`); assert.ok(least > 0.2, "never quite dark");
  }
});
const p: Vec3 = [97.7, world.ground(97.7, -116.1).h + 0.9, -116.1];
/** Lets something happen for a while and counts what flies around, in every second. */
function watch(seconds: number, what: (d: Dust, t: number, dt: number) => void, rich = true) {
  const d = new Dust(), out: { smoke: number; fire: number; sparks: number; flashes: number }[] = []; d.rich = rich; let glows = 0;
  for (let i = 0; i < seconds * 60; i++) {
    what(d, i / 60, 1 / 60); d.step(1 / 60, [p[0], p[1] + 5, p[2] - 10], [], 0); if (i % 60 === 0) out.push({ smoke: 0, fire: 0, sparks: 0, flashes: 0 }); const o = out[out.length - 1]; let g = 0;
    for (let k = 0; k < d.count; k++) { const kind = d.data[k * SPECK + 9]; o.smoke += +(kind === SMOKE); o.fire += +(kind === FIRE); o.sparks += +(kind === ZAP); g += +(kind === FLARE); } if (g && !glows) o.flashes++; glows = g;
  }
  return out;
}
for (const rich of [true, false]) test(`a wreck burns, smokes, and is out after 20 seconds${rich ? "" : " (Low)"}`, () => {
  const s = watch(24, (d, t, dt) => { if (!t) d.blast(world, p, false); if (t < STAYS) d.burn(world, p, flat, t, false, dt); }, rich), sum = (a: number, b: number, k: "smoke" | "fire") => s.slice(a, b).reduce((n, v) => n + v[k], 0);
  assert.ok(sum(0, 5, "fire") > 100 && sum(0, 5, "smoke") > 100); assert.ok(sum(8, 12, "fire") < sum(0, 4, "fire")); assert.equal(sum(14, 24, "fire"), 0); assert.ok(sum(12, 18, "smoke") > 0); assert.equal(sum(22, 24, "smoke"), 0); assert.ok(s.every((v) => !v.sparks));
});
test("the electric Sanku ko Gadi: blue sparks, more when it is damaged more, never smoke or fire, and at most three flashes a second", () => {
  assert.ok(!carInfo("sanku").engine); const car = (hurt: number, many = 1) => watch(30, (d, _, dt) => { for (let id = 0; id < many; id++) d.car(world, { id, type: "sanku", p, q: flat, v: [0, 0, 0], slide: 0, feet: [], down: true, hurt }, dt); });
  const many = (s: ReturnType<typeof watch>) => s.reduce((n, v) => n + v.sparks, 0), [none, some, more, most] = [0, 1, 2, 3].map((h) => car(h)); assert.equal(many(none), 0); assert.ok(many(some) > 50 && many(more) > many(some) * 1.3 && many(most) > many(more) * 1.2, `${many(some)}, ${many(more)}, ${many(most)}`);
  const wreck = watch(20, (d, t, dt) => { if (!t) d.blast(world, p, true); d.burn(world, p, flat, t, true, dt); }); assert.ok(wreck[0].sparks > 100);
  for (const s of [some, more, most, wreck, car(3, 6)]) for (const v of s) { assert.equal(v.smoke, 0); assert.equal(v.fire, 0); assert.ok(v.flashes <= 3, `${v.flashes} flashes`); }
});

// ---------- wrecks ----------
const body = (id: number, x = 0) => ({ id, type: "buggy", p: [x, 1, 0] as Vec3, q: flat, steer: 0, roll: 0 });
test("a wreck stays for 20 seconds, also when its player has a new car, then it sinks and is gone", () => {
  const w = new Wrecks(); let fresh = 0; for (let t = 0; t <= 5000; t += 16) assert.ok(w.hold(body(1), t, () => fresh++)); assert.equal(fresh, 1, "it is destroyed once");
  assert.equal(w.hold(body(1, 80), 5016, () => fresh++), false, "the new car, before the news about its health is here"); assert.equal(fresh, 1); w.leave(1, 5050);
  const at = (t: number) => [...w.all(t)]; assert.equal(at(6000).length, 1); assert.deepEqual(at(6000)[0].w.p, [0, 1, 0], "it stays where it was"); assert.equal(at((STAYS - SINK) * 1000 - 10)[0].sunk, 0); assert.ok(at(STAYS * 1000 - 50)[0].sunk > 1.5); assert.equal(at(STAYS * 1000 + 1).length, 0);
});
test("somebody who is destroyed twice leaves two wrecks, and a new round has none", () => {
  const w = new Wrecks(), none = () => {}; w.hold(body(1), 0, none); w.leave(1, 5000); assert.ok(w.hold(body(1, 50), 9000, none)); assert.equal([...w.all(9100)].length, 2); w.hold(body(2, 20), 9100, none); w.drop(1); assert.deepEqual([...w.all(9200)].map((x) => x.w.id), [2]);
});

// ---------- the blows of the zombies ----------
test("zombies hit again and again, each at its own pace, and the arm is up before every blow", () => {
  const first = new Set<number>();
  for (let id = 1; id <= 40; id++) for (const rear of [false, true]) {
    let n = 0, up = 0, last = 0; const from = 5e6 + id; for (let t = from; t < from + 30000; t += 1000 / 60) { const b = blow(id, false, rear, t); assert.ok(b.up >= 0 && b.up <= 1 && b.hit >= 0 && b.hit <= 1); up = Math.max(up, b.up); if (lands(id, false, rear, t - 1000 / 60, t)) { if (n) { assert.ok(up > 0.9, `zombie ${id} hit with ${up}`); assert.ok(t - last > 700); } else first.add(Math.round((t - from) / 50)); n++; up = 0; last = t; } }
    assert.ok(n >= 14 && n <= 38, `${n} blows in 30 seconds`);
  }
  assert.ok(first.size > 12, "not all at the same time");
});
