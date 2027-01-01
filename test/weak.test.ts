// How a damaged car drives in Battlefield: less push and a slight pull to one side, but always fast enough to get away. Drifting with it is tested in drift.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import battlefield from "../modes/battlefield";
import normal from "../modes/normal";
import { Horde, type CarView } from "../server/horde";
import { forwardSpeed, newCar, stepCar, STEP, type Car, type Input } from "../shared/car";
import { clamp, rng, rotate, type Vec3 } from "../shared/math";
import { Weak } from "../shared/weak";
import { World } from "../shared/world";
import { zombieInfo } from "../zombies/list";

const KMH = 3.6, world = new World(), flat = { ground: () => ({ h: 500, n: [0, 1, 0] }), collidersNear: () => [] } as unknown as World, rules = battlefield.car;
/** What is left after driving with this much health for a while. */
const worn = (left: number | null, side = 1, seconds = 9, car: typeof rules | null = rules) => { const w = new Weak(); for (let t = 0; t < seconds; t += 1 / 60) w.step(car ?? undefined, left, side, 1 / 60); return w; };
const WHOLE = { power: 1, pull: 0 }, BAD = { power: worn(0.1).power, pull: worn(0.1).pull }, gas = (more: Partial<Input> = {}): Input => ({ throttle: 1, steer: 0, handbrake: false, ...more });
const stand = (w: World, p: Vec3, yaw = 0) => { const c = newCar(p, yaw); for (let t = 0; t < 1; t += STEP) stepCar(c, { throttle: 0, steer: 0, handbrake: true }, w); return c; };
const drive = (c: Car, seconds: number, inp: Input | (() => Input), w = flat) => { for (let t = 0; t < seconds; t += STEP) stepCar(c, typeof inp === "function" ? inp() : inp, w); return c; };
/** Seconds until it is this fast, or 99. */
const until = (c: Car, ms: number, inp: Input, w = flat) => { for (let t = 0; t < 12; t += STEP) { stepCar(c, inp, w); if (forwardSpeed(c) > ms) return t; } return 99; };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a}, not ${b}`);

test("above 60% of its health a car drives as always, then 10% less engine, below 30% 25% less and a pull", () => {
  for (const [left, power, pull] of [[1, 1, 0], [0.6, 1, 0], [0.59, 0.9, 0], [0.3, 0.9, 0], [0.29, 0.75, 0.04], [0.004, 0.75, 0.04]]) for (const side of [1, -1]) { const w = worn(left, side); near(w.power, power); near(w.pull, pull * side); }
  near(worn(0.1, 0).pull, 0); for (const w of [worn(null), worn(0.1, 1, 9, (normal as any).car ?? null)]) { assert.equal(w.power, 1); assert.equal(w.pull, 0); }
});
test("it changes smoothly: a heavy hit or a crate is never felt as a step", () => {
  const w = new Weak(); let t = 0, was = { ...w }; const go = (left: number, side: number) => { w.step(rules, left, side, 1 / 60); assert.ok(Math.abs(w.power - was.power) < 0.0017 && Math.abs(w.pull - was.pull) < 0.00051); was = { ...w }; t += 1 / 60; };
  while (w.power > 0.75) go(0.1, 1); console.log({ secondsToTheWorst: +t.toFixed(1) }); assert.ok(t > 2 && t < 3); for (let i = 0; i < 200; i++) go(0.1, -1); near(w.pull, -0.04); for (let i = 0; i < 200; i++) go(0.9, -1); assert.deepEqual([w.power, w.pull], [1, 0]);
});
test("Normal: a whole car drives exactly as it did before any of this existed", () => {
  const run = (more: Partial<Input>) => { const s = world.spawn(1), c = newCar(s.p, s.yaw), r = rng(3); let inp = gas(); for (let i = 0; i < 40 / STEP; i++) { if (i % 90 === 0) inp = { throttle: r() < 0.85 ? 1 : -1, steer: Math.floor(r() * 3) - 1, handbrake: r() < 0.2, load: Math.floor(r() * 5) }; stepCar(c, { ...inp, ...more }, world); } return c; };
  assert.deepEqual(run(WHOLE), run({}));
});

test("less push, but still a fast car: 0 to 100 km/h, top speed and steep hills", () => {
  const time = (w: object) => +until(stand(flat, [0, 501, 0]), 100 / KMH, gas(w)).toFixed(1), top = (w: object) => Math.round(forwardSpeed(drive(stand(flat, [0, 501, 0]), 20, gas(w))) * KMH); console.log({ to100: [time(WHOLE), time(worn(0.5)), time(BAD)], top: [top(WHOLE), top(worn(0.5)), top(BAD)] });
  assert.ok(time(worn(0.5)) > time(WHOLE) + 0.2 && time(BAD) > time(worn(0.5)) + 0.5 && time(BAD) < 5); assert.ok(top(BAD) > 110);
  const steep = world.roads.map((r) => ({ r, up: world.ground(r.x + r.dx, r.z + r.dz).h - world.ground(r.x - r.dx, r.z - r.dz).h })).sort((a, b) => Math.abs(b.up) - Math.abs(a.up)).slice(0, 12);
  for (const { r, up } of steep) { const s = Math.sign(up), c = stand(world, [r.x, r.h + 1, r.z], Math.atan2(r.dx * s, r.dz * s)), y = c.p[1]; drive(c, 1.5, gas(BAD), world); assert.ok(c.p[1] > y + 0.5 && forwardSpeed(c) > 4, `${forwardSpeed(c)} m/s uphill at ${r.x}, ${r.z}`); }
});
test("with four zombies on it, a badly damaged car gets away as fast as a whole one, on every road", () => {
  for (let i = 0; i < world.roads.length; i += 40) for (const way of [1, -1]) {
    const r = world.roads[i], [a, b] = [WHOLE, BAD].map((w) => until(stand(world, [r.x, r.h + 1, r.z], Math.atan2(r.dx * way, r.dz * way)), 8, gas({ ...w, pull: 0, load: 4 }), world)); assert.ok(Math.abs(a - b) < 0.05, `${a} and ${b} s`);
  }
  // and with only some of them the difference is small
  for (const load of [1, 2, 3]) { const [a, b] = [WHOLE, BAD].map((w) => until(stand(flat, [0, 501, 0]), 8, gas({ ...w, load }))); assert.ok(b - a < 0.25, `${load}: ${a} and ${b} s`); }
});
test("real zombies on a badly damaged car: driving off and swerving shakes them off as quickly as with a whole one", () => {
  const WALKER = zombieInfo("walker"), loop = world.roads.filter((r) => r.road === 0), times = (w: object) => [0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
    const at = Math.floor((n / 8) * loop.length), r = loop[at], c = stand(world, [r.x, r.h + 1, r.z], Math.atan2(r.dx, r.dz)), h = new Horde(world, [[-200, -200]], 0, rng(n)), view = (): CarView => ({ id: 1, p: c.p, q: c.q, v: c.v, speed: Math.hypot(...c.v), swerve: Math.abs(c.w[1]) * Math.hypot(...c.v), safeUntil: 0 });
    for (let i = 0; i < 4; i++) h.add(WALKER, c.p[0] + 2.5, c.p[2] + i - 2); let now = 0; while (h.weight(1) < 4 && now < 9000) { now += 50; h.tick(now, 0.05, [view()], 0, false); } assert.equal(h.weight(1), 4); const from = now;
    while (h.weight(1) && now - from < 20000) { // along the road, swerving from side to side
      now += 50; let k = 0, d = 1e9; loop.forEach((o, i) => { const e = Math.hypot(o.x - c.p[0], o.z - c.p[2]); if (e < d) { d = e; k = i; } });
      const aim = loop[(k + 6) % loop.length], f = rotate(c.q, [0, 0, 1]), e = Math.atan2(aim.x - c.p[0], aim.z - c.p[2]) - Math.atan2(f[0], f[2]), swerve = forwardSpeed(c) > 6 ? (Math.floor((now - from) / 600) % 2 ? 0.6 : -0.6) : 0;
      drive(c, 0.05, gas({ ...w, load: h.weight(1), steer: clamp(Math.atan2(Math.sin(e), Math.cos(e)) * 2 + swerve, -1, 1) }), world); h.tick(now, 0.05, [view()], 0, false); } return (now - from) / 1000;
  });
  const a = times(WHOLE), b = times(BAD); console.log({ secondsToGetFree: `whole ${a.join(" ")}, damaged ${b.join(" ")}` }); a.forEach((t, i) => assert.ok(t < 15 && b[i] < t + 0.5)); // the long ones are uphill
});

test("the pull is slight: to the side that was hit, and short taps against it keep the car on its way", () => {
  for (const way of [1, -1]) for (const v of [8, 15, 25]) { const c = stand(flat, [0, 501, 0]); c.v = [0, 0, v]; drive(c, 2, gas({ throttle: 0.5, power: 0.75, pull: BAD.pull * way })); const off = c.p[0] * way; assert.ok(off > 1 && off < 4, `${off} m after 2 s at ${v * KMH} km/h`); assert.equal(c.drift, 0); }
  // somebody with a keyboard: presses A or D for a moment whenever the car is no longer straight
  const c = stand(flat, [0, 501, 0]); let most = 0, keys = 0; drive(c, 12, () => { const f = rotate(c.q, [0, 0, 1]), to = Math.abs(f[0] + c.p[0] * 0.02) > 0.03 ? -Math.sign(f[0] + c.p[0] * 0.02) : 0; most = Math.max(most, Math.abs(c.p[0])); if (to) keys += STEP; return gas({ ...BAD, steer: to }); }); console.log({ metresBesideTheLine: +most.toFixed(1), shareOfTheTimeWithAKey: +(keys / 12).toFixed(2) }); assert.ok(most < 2 && keys / 12 < 0.3);
});
test("the pull moves no parked car", () => { const c = stand(flat, [0, 501, 0]), p = [...c.p]; drive(c, 5, { throttle: 0, steer: 0, handbrake: false, ...BAD }); assert.ok(Math.hypot(c.p[0] - p[0], c.p[2] - p[2]) < 0.02); });
