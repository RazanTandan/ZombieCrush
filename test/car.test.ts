import { test } from "node:test";
import assert from "node:assert/strict";
import { fastest, forwardSpeed, newCar, stepCar, STEP, type Input } from "../shared/car";
import { rotate } from "../shared/math";
import { World } from "../shared/world";

const world = new World();
const run = (car: ReturnType<typeof newCar>, sec: number, inp: Partial<Input>, each?: () => void) => {
  for (let t = 0; t < sec; t += STEP) { stepCar(car, { throttle: 0, steer: 0, handbrake: false, ...inp }, world); each?.(); }
};
const at = (slot = 0) => { const s = world.spawn(slot); return newCar(s.p, s.yaw); };
const run2 = (car: ReturnType<typeof newCar>, inp: Partial<Input>, each: () => void) => { for (let t = 0; t < 25; t += STEP) { stepCar(car, { throttle: 0, steer: 0, handbrake: false, ...inp }, world); each(); } };

test("the island is the same every time", () => assert.deepEqual(new World().height, world.height));

test("a parked car settles and stays still", () => {
  const c = at(); run(c, 3, {}); const p = [...c.p]; run(c, 4, {});
  assert.ok(Math.hypot(c.p[0] - p[0], c.p[2] - p[2]) < 0.5, "drifted");
  assert.ok(rotate(c.q, [0, 1, 0])[1] > 0.9, "tilted");
});

test("following the whole main loop stays fast and upright", () => {
  const loop = world.roads.filter((r) => r.road === 0), c = at();
  let flips = 0, top = 0, air = 0, dist = 0, sum = 0, n = 0, visited = new Set<number>();
  for (let t = 0; t < 90; t += STEP) {
    let k = 0, b = 1e9; loop.forEach((r, i) => { const d = (r.x - c.p[0]) ** 2 + (r.z - c.p[2]) ** 2; if (d < b) { b = d; k = i; } });
    visited.add(k);
    const v = forwardSpeed(c), aim = loop[(k + 5 + Math.floor(v / 4)) % loop.length], f = rotate(c.q, [0, 0, 1]);
    const e = Math.atan2(aim.x - c.p[0], aim.z - c.p[2]) - Math.atan2(f[0], f[2]), err = Math.atan2(Math.sin(e), Math.cos(e));
    stepCar(c, { throttle: Math.abs(err) > 0.5 && v > 12 ? -1 : 1, steer: Math.max(-1, Math.min(1, err * 3)), handbrake: false }, world);
    if (c.flipped > 1) flips++; if (!c.grounded) air += STEP;
    top = Math.max(top, v); dist = Math.max(dist, Math.sqrt(b)); sum += v; n++;
    assert.ok(c.p.every(Number.isFinite));
  }
  console.log({ topKmh: top * 3.6 | 0, avgKmh: sum / n * 3.6 | 0, airSeconds: +air.toFixed(1), farthestFromRoad: +dist.toFixed(1), flips, loopDone: +(visited.size / loop.length).toFixed(2) });
  assert.equal(flips, 0); assert.ok(sum / n > 12); assert.ok(visited.size / loop.length > 0.9);
});

test("braking stops the car, reverse works", () => {
  const c = at(); run(c, 4, { throttle: 1 }); assert.ok(forwardSpeed(c) > 12);
  run(c, 5, { throttle: -1 }); assert.ok(forwardSpeed(c) < -2, `speed ${forwardSpeed(c)}`);
});

test("steering left turns left", () => {
  const c = at(); run(c, 2, { throttle: 1 }); const a = rotate(c.q, [0, 0, 1]); run(c, 0.6, { throttle: 1, steer: 1 }); const b = rotate(c.q, [0, 0, 1]);
  assert.ok(a[2] * b[0] - a[0] * b[2] > 0.1); // +x is to the left when facing +z
});

test("random driving never breaks the physics", () => {
  let flipped = 0;
  for (let k = 0; k < 12; k++) {
    const c = at(k % 6); let inp: Partial<Input> = {}, t = 0;
    run2(c, inp, () => {
      if (t++ % 90 === 0) Object.assign(inp, { throttle: Math.random() < 0.85 ? 1 : -1, steer: Math.floor(Math.random() * 3) - 1, handbrake: Math.random() < 0.15 });
      assert.ok(c.p.every(Number.isFinite) && Math.hypot(...c.v) < 75, `speed ${Math.hypot(...c.v)}`);
      if (c.flipped > 1.6) { flipped++; const r = world.nearestRoad(c.p[0], c.p[2]); Object.assign(c, newCar([r.x, r.h + 2, r.z], 0)); }
    });
  }
  console.log({ flipsIn5Minutes: flipped });
});

test("two cars bump apart and don't overlap", () => {
  const a = at(0), b = at(0), f = rotate(a.q, [0, 0, 1]);
  b.p = [a.p[0] + f[0] * 5, a.p[1], a.p[2] + f[2] * 5]; a.v = [f[0] * 15, 0, f[2] * 15];
  // Each side sees the other a little late, as it does over the internet.
  const past: [any, any][] = [], snap = (c: typeof a) => ({ p: [...c.p] as any, q: c.q, v: [...c.v] as any }), none = { throttle: 0, steer: 0, handbrake: false };
  let pushed = 0;
  for (let t = 0; t < 2; t += STEP) {
    past.push([snap(a), snap(b)]); const seen = (k: 0 | 1) => { const i = Math.max(0, past.length - 18); return { ...past[i][k], hitV: fastest(past.slice(Math.max(0, i - 26), i + 1).map((x) => x[k].v)) }; }, A = seen(0), B = seen(1);
    stepCar(a, none, world, [B]); stepCar(b, none, world, [A]); pushed = Math.max(pushed, Math.hypot(b.v[0], b.v[2]));
  }
  console.log({ pushedMps: +pushed.toFixed(1) });
  assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) > 2.5); assert.ok(pushed > 5 && pushed < 16, `pushed at ${pushed}`);
});
