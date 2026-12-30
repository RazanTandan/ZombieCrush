// The zombie rules, tested without a network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newCar, forwardSpeed, stepCar, STEP } from "../shared/car";
import { fromYaw, rng, rotate, type Vec3 } from "../shared/math";
import { World } from "../shared/world";
import { CHASE, DOWN, HOLD } from "../shared/zombies";
import { zombieInfo, type ZombieInfo } from "../zombies/list";
import { hidingSpots, Horde, type CarView } from "../server/horde";

const world = new World(), spots = hidingSpots(world);
const road = world.roads[40], here = (x = road.x, z = road.z): Vec3 => [x, world.ground(x, z).h + 0.9, z];
const view = (o: Partial<CarView> = {}): CarView => ({ id: 1, p: here(), q: fromYaw(0), v: [0, 0, 0], speed: 0, swerve: 0, safeUntil: 0, ...o });
const empty = () => new Horde(world, spots, 0, rng(5));
/** Runs the horde without adding new zombies. */
const run = (h: Horde, from: number, sec: number, cars: CarView[], each?: () => void) => { let t = from; for (; t < from + sec * 1000; t += 50) { h.tick(t, 0.05, cars, 0, false); each?.(); } return t; };
/** Drives a car over one zombie at a speed, and returns the zombie and what was crushed. */
const [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo);
function hit(kind: ZombieInfo, speed: number, down = false) {
  const h = empty(), p = here(), z = h.add(kind, p[0], p[2] + 6);
  z.until = 1e9; h.tick(1000, 0.001, [], 0, false);
  if (down) { z.st = DOWN; z.until = 1e9; }
  return { h, z, hits: h.strike(view({ p: [p[0], world.ground(p[0], p[2] + 5).h + 0.9, p[2] + 5], v: [0, 0, speed], speed }), p, 1000, 1000) };
}

test("hiding places are off the road and all over the island", () => {
  console.log({ hidingPlaces: spots.length });
  assert.ok(spots.length > 300);
  for (const [x, z] of spots) assert.ok(world.roadDist(x, z) >= 13 && world.ground(x, z).h > 1);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) assert.ok(spots.filter(([x, z]) => x * sx > 0 && z * sz > 0).length > 40);
});

test("zombies appear far from players and the island fills up", () => {
  const h = empty(), cars = [view(), view({ id: 2, p: here(world.roads[300].x, world.roads[300].z) })], known = new Set<number>();
  for (let t = 0; t < 60000; t += 50) {
    h.tick(t, 0.05, cars, 46, false);
    for (const z of h.list) if (!known.has(z.id)) { known.add(z.id); for (const c of cars) assert.ok(Math.hypot(z.x - c.p[0], z.z - c.p[2]) > 45, "too close"); assert.ok(world.roadDist(z.x, z.z) > 8, "on the road"); }
  }
  assert.equal(h.list.length, 46);
});

test("fast hits crush, slow hits knock over, a crawl does nothing", () => {
  assert.equal(hit(WALKER, 14).hits.length, 1);
  const slow = hit(WALKER, 6); assert.equal(slow.hits.length, 0); assert.equal(slow.z.st, DOWN);
  run(slow.h, 1000, 3, []); assert.notEqual(slow.z.st, DOWN); // gets up again
  assert.notEqual(hit(WALKER, 2).z.st, DOWN);
  const push = hit(WALKER, 9.5), p = here(); // knocked over, then the car speeds up while still on top of it
  assert.equal(push.h.strike(view({ p: [p[0], world.ground(p[0], p[2] + 5.4).h + 0.9, p[2] + 5.4], v: [0, 0, 10.5], speed: 10.5 }), [p[0], p[1], p[2] + 5], 1000, 1050).length, 1);
});

test("a giant needs real speed, is worth 20, and is easier once it is down", () => {
  const slow = hit(GIANT, 12); assert.equal(slow.hits.length, 0); assert.equal(slow.z.st, DOWN);
  assert.equal(hit(GIANT, 20).hits[0].worth, 20); assert.equal(hit(GIANT, 12, true).hits[0].worth, 20); assert.equal(hit(WALKER, 20).hits[0].worth, 1);
});

test("a hit counts where the player saw the zombie, not where it is now", () => {
  const h = empty(), p = here(), z = h.add(WALKER, p[0], p[2] + 6);
  z.trail = [[1000, p[0], p[2] + 6], [1300, p[0] + 9, p[2] + 6]]; z.x += 9;
  const c = view({ p: [p[0], p[1], p[2] + 5], v: [0, 0, 15], speed: 15 });
  assert.equal(h.strike(c, p, 1300, 1300).length, 0); assert.equal(h.strike(c, p, 1000, 1300).length, 1);
});

test("zombies chase and grab a stopped car, four at most, and never a fast one", () => {
  const h = empty(), c = view();
  for (let i = 0; i < 9; i++) h.add(WALKER, c.p[0] + 9 + i, c.p[2] + i - 4);
  run(h, 0, 1, [c]); assert.ok(h.list.some((z) => z.st === CHASE));
  const t = run(h, 1000, 9, [c]); assert.equal(h.weight(1), 4);
  h.release(1, t); assert.equal(h.weight(1), 0);
  const fast = view({ speed: 15, v: [0, 0, 15] }); run(h, t, 8, [fast]); assert.equal(h.weight(1), 0);
});

test("speed or swerving shakes them off, driving slowly does not", () => {
  const held = () => { const h = empty(), c = view(); for (let i = 0; i < 4; i++) h.add(WALKER, c.p[0] + 3, c.p[2] + i - 2); const t = run(h, 0, 4, [c]); assert.equal(h.weight(1), 4); return { h, t }; };
  const after = (o: Partial<CarView>, sec: number) => { const { h, t } = held(); run(h, t, sec, [view(o)]); return h.weight(1); };
  assert.equal(after({ speed: 16, v: [0, 0, 16] }, 1.5), 0); assert.equal(after({ speed: 7.5, swerve: 11, v: [0, 0, 7.5] }, 2.5), 0); assert.equal(after({ speed: 7, v: [0, 0, 7] }, 5), 4);
});

test("a full load slows the car but swerving is still possible", () => {
  const top = (load: number) => { const s = world.spawn(0), c = newCar(s.p, s.yaw); let v = 0; for (let t = 0; t < 4; t += STEP) { stepCar(c, { throttle: 1, steer: 0, handbrake: false, load }, world); v = Math.max(v, forwardSpeed(c)); } return v; };
  const free = top(0), full = top(4); console.log({ freeKmh: free * 3.6 | 0, fullLoadKmh: full * 3.6 | 0 });
  assert.ok(full < free * 0.65 && full > 6.5);
});

test("runners dodge some fast cars", () => {
  let moved = 0;
  for (let k = 0; k < 40; k++) {
    const h = new Horde(world, spots, 0, rng(k)), p = here(), z = h.add(RUNNER, p[0] + 0.3, p[2] + 9), c = view({ speed: 18, v: [0, 0, 18] });
    run(h, 0, 0.45, [c]); if (Math.abs(z.x - p[0]) > 1.3) moved++;
  }
  console.log({ dodgedOf40: moved }); assert.ok(moved > 10 && moved < 36);
});

test("one giant at a time, first after about a minute or two", () => {
  const h = empty(), c = view({ safeUntil: 1e12 }); let first = 0;
  for (let t = 0; t < 300000; t += 50) { h.tick(t, 0.05, [c], 40, false); const n = h.list.filter((z) => z.kind === GIANT).length; assert.ok(n <= 1); if (n && !first) { first = t; assert.deepEqual(h.arrived, [GIANT]); } }
  assert.ok(first >= 60000 && first <= 110000, `first at ${first}`);
});

test("zombies stay on land, out of houses, and the horde is quick to run", () => {
  const h = empty(), cars = Array.from({ length: 6 }, (_, i) => view({ id: i + 1, p: here(world.roads[i * 130].x, world.roads[i * 130].z) })), t0 = performance.now();
  for (let t = 0; t < 60000; t += 50) h.tick(t, 0.05, cars, 105, true);
  console.log({ msPerTick: +((performance.now() - t0) / 1200).toFixed(3) });
  for (const z of h.list) {
    assert.ok(Number.isFinite(z.x + z.z)); if (z.st === HOLD) continue;
    assert.ok(world.ground(z.x, z.z).h > 0, "in the sea");
    for (const q of world.props) if (q.type === "house") { const o = rotate(fromYaw(-q.yaw), [z.x - q.x, 0, z.z - q.z]); assert.ok(Math.abs(o[0]) < 3.6 * q.s - 0.4 ? Math.abs(o[2]) > 2.8 * q.s - 0.4 : true, "inside a house"); }
  }
});
