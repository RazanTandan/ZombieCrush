// Braking and drifting. Most of it on an endless flat ground or an even slope, so that every run is exactly the same.
import assert from "node:assert/strict";
import { test } from "node:test";
import { driftAngle, forwardSpeed, newCar, stepCar, STEP, TOP_SPEED, type Car, type Input } from "../shared/car";
import battlefield from "../modes/battlefield";
import { rotate, type Vec3 } from "../shared/math";
import { World } from "../shared/world";

const DEG = Math.PI / 180, KMH = 3.6, island = new World();
type Ground = Pick<World, "ground" | "collidersNear">;
/** Ground that climbs by so many degrees, with waves on it if you like. */
const slope = (deg: number, wave = 0): World => {
  const h = (x: number, z: number) => 500 + z * Math.tan(deg * DEG) + wave * Math.sin(z * 0.5) * Math.cos(x * 0.35);
  const g: Ground = { ground: (x, z) => { const a = h(x - 0.1, z) - h(x + 0.1, z), b = h(x, z - 0.1) - h(x, z + 0.1), l = Math.hypot(a, 0.2, b); return { h: h(x, z), n: [a / l, 0.2 / l, b / l] as Vec3 }; }, collidersNear: () => [] };
  return g as World;
};
/** What damage does to the car of this test (shared/weak.ts). Nothing for a whole one. */
let worn: Partial<Input> = {};
const flat = slope(0), key = (throttle = 0, steer = 0, handbrake = false): Input => ({ throttle, steer, handbrake, ...worn });
/** Drifting has to work with every car: a whole one, and a badly damaged one that pulls to the left or to the right. */
const every = (name: string, run: () => void) => { const { power, pull } = battlefield.car.weak.at(-1)!; for (const [car, what] of [["", {}], [" (damaged, pulls left)", { power, pull }], [" (damaged, pulls right)", { power, pull: -pull }]] as const) test(name + car, () => { worn = what; try { run(); } finally { worn = {}; } }); };
/** A car that stands on the ground and points uphill, then gets this speed (m/s). */
function car(speed = 0, world = flat, deg = 0): Car {
  const c = newCar([0, world.ground(0, 0).h + 1, 0], 0); c.q = [Math.sin((-deg * DEG) / 2), 0, 0, Math.cos((-deg * DEG) / 2)];
  for (let t = 0; t < 1; t += STEP) stepCar(c, key(0, 0, true), world);
  const f = rotate(c.q, [0, 0, 1]); if (speed) c.v = [f[0] * speed, f[1] * speed, f[2] * speed]; return c;
}
const drive = (c: Car, seconds: number, input: Input | ((t: number) => Input), world = flat, each?: (t: number) => void) => { for (let t = 0; t < seconds; t += STEP) { stepCar(c, typeof input === "function" ? input(t) : input, world); each?.(t); } };
const angle = (c: Car) => driftAngle(c) / DEG, speed = (c: Car) => Math.hypot(...c.v) * KMH;
/** The keys of a normal drift: steer and tap Space, W all the time. way: 1 left, -1 right. */
const drift = (way: number) => (t: number) => key(1, way, t < 0.2);

test("Space, straight on: the car slows down gradually and stays straight", () => {
  for (const v of [12, 20, 30]) { const c = car(v); drive(c, 1, key(0, 0, true)); const lost = v * KMH - speed(c); assert.ok(lost > 9.5 && lost < 12.5, `lost ${lost} km/h in a second`); assert.ok(Math.abs(angle(c)) < 0.5); }
});
test("Space: a parked car doesn't move, not even on the steepest road", () => {
  for (const deg of [0, 10, 20, 30]) { const w = slope(deg), c = car(0, w, deg), p = [...c.p]; drive(c, 10, key(0, 0, true), w); assert.ok(Math.hypot(c.p[0] - p[0], c.p[1] - p[1], c.p[2] - p[2]) < 0.02, `moved on ${deg} degrees`); }
});
test("Space stops a car that rolls downhill, too", () => { const w = slope(-15), c = car(12, w, -15); drive(c, 6, key(0, 0, true), w); assert.ok(speed(c) < 0.5, `still ${speed(c)} km/h`); });
test("Space never holds the front wheels: the car still turns", () => { const c = car(9); drive(c, 1.2, key(0, 1, true)); assert.ok(rotate(c.q, [0, 0, 1])[0] > 0.3 && Math.abs(c.steer) > 0.1); });
test("while Space is held, the engine doesn't push", () => { const a = car(15), b = car(15); drive(a, 1, key(1, 0, true)); drive(b, 1, key(0, 0, true)); assert.ok(Math.abs(speed(a) - speed(b)) < 0.1); });

test("S: strong, straight, never starts a drift, then reverses", () => {
  for (const v of [15, 25, 33]) {
    const c = car(v); let stop = 0; drive(c, 3, key(-1), flat, (t) => { if (!stop && forwardSpeed(c) < 0.5) stop = t; assert.ok(Math.abs(c.p[0]) < 0.1 && c.drift === 0); });
    assert.ok(v / stop > 13, `${v / stop} m/s²`); assert.ok(forwardSpeed(c) < -2);
    const turn = car(v); let most = 0; drive(turn, 1.5, key(-1, 1), flat, () => { if (forwardSpeed(turn) > 8) most = Math.max(most, Math.abs(angle(turn))); }); assert.ok(most < 12, `slid ${most} degrees while braking in a turn`);
  }
});
test("braking moves the weight forward, gas moves it back", () => {
  const nose = (k: Input) => { const c = car(15); drive(c, 0.4, k); return rotate(c.q, [0, 0, 1])[1]; }; assert.ok(nose(key(-1)) < nose(key()) - 0.003); assert.ok(nose(key(1)) > nose(key()) + 0.003);
});
every("without Space, W and full steering never slide, at any speed, and not over bumps either", () => {
  for (const wave of [0, 0.25]) for (const v of [5, 10, 15, 20, 25, 30, 33]) for (const way of [1, -1, 0]) {
    const w = slope(0, wave), c = car(v, w); let most = 0; drive(c, 4, (t) => key(1, way && (t % 1.4 < 0.7 ? way : -way)), w, () => { most = Math.max(most, Math.abs(angle(c))); }); assert.ok(most < 20 && c.drift === 0, `${most} degrees at ${v * KMH} km/h, waves ${wave}`);
  }
});
test("a small jump out of a bend doesn't end in a spin", () => {
  for (const v of [15, 22, 30]) for (const way of [1, -1]) { const c = car(v); drive(c, 0.6, key(1, way)); c.v[1] += 5; let most = 0; drive(c, 2.5, key(1, 0), flat, () => { most = Math.max(most, Math.abs(angle(c))); }); assert.ok(most < 30, `${most} degrees`); assert.ok(Math.abs(angle(c)) < 3); }
});

every("a drift starts in both directions, and the back slides within 0.2 seconds", () => {
  for (const way of [1, -1]) for (const v of [10, 14, 20, 28]) {
    const c = car(v); drive(c, 0.3, key(1, way)); let slides = 0, wide = 0; drive(c, 1, drift(way), flat, (t) => { if (!slides && c.slide > 0.2) slides = t; if (!wide && angle(c) * way > 20) wide = t; });
    assert.ok(slides && slides <= 0.2, `slides after ${slides} s at ${v * KMH} km/h`); assert.ok(wide && wide < 0.75, `20 degrees after ${wide} s at ${v * KMH} km/h`);
  }
});
every("below 30 km/h, Space and steering start no drift", () => { const c = car(6); drive(c, 0.3, key(0, 1, true)); assert.equal(c.drift, 0); });
every("W holds the drift for 3 seconds: 25 to 45 degrees, no spin, most of the speed is left", () => {
  for (const way of [1, -1]) for (const v of [14, 20, 28]) for (const steering of [true, false]) {
    const c = car(v); let least = 99, most = 0; drive(c, 4, (t) => key(1, t < 0.5 || steering ? way : 0, t < 0.2), flat, (t) => { if (t > 1) { least = Math.min(least, angle(c) * way); most = Math.max(most, angle(c) * way); } });
    assert.ok(least > 25 && most < 45, `${least} to ${most} degrees at ${v * KMH} km/h`); assert.ok(speed(c) > v * KMH * 0.8, `${speed(c)} km/h left of ${v * KMH}`);
  }
});
every("more gas gives a wider slide, less gas a tighter one", () => {
  const held = (tap: boolean) => { const c = car(20); let sum = 0, n = 0; drive(c, 2.6, (t) => key(!tap || t < 0.8 || t % 0.3 < 0.15 ? 1 : 0, 1, t < 0.2), flat, (t) => { if (t > 1.2) { sum += angle(c); n++; } }); return sum / n; };
  const full = held(false), half = held(true); assert.ok(half > 15 && full > half + 3, `${full} and ${half} degrees`);
});
every("letting go of everything brings the car back in line in about half a second, without wobbling", () => {
  for (const way of [1, -1]) for (const v of [14, 20, 28]) {
    const c = car(v); drive(c, 1.6, drift(way)); let back = 0, over = 0; drive(c, 2, key(), flat, (t) => { if (!back && angle(c) * way < 6) back = t; over = Math.max(over, -angle(c) * way); });
    assert.ok(back && back < 0.65, `took ${back} s at ${v * KMH} km/h`); assert.ok(over < 6, `swung ${over} degrees to the other side`); assert.ok(Math.abs(angle(c)) < 1 && c.drift === 0);
  }
});
every("steering against the slide catches it, with W pressed too", () => {
  for (const v of [14, 20, 28]) { const c = car(v); drive(c, 1.4, drift(1)); let back = 0; drive(c, 1, key(1, -1), flat, (t) => { if (!back && angle(c) < 6) back = t; }); assert.ok(back && back < 0.65, `took ${back} s at ${v * KMH} km/h`); }
});
every("a drift that has become too narrow gets wide again with W and steering", () => {
  for (const v of [14, 20, 26]) { const c = car(v); c.drift = c.gas = 1; let wide = 0; drive(c, 2, key(1, 1), flat, (t) => { if (!wide && angle(c) > 25) wide = t; }); assert.ok(wide && wide < 1, `took ${wide} s at ${v * KMH} km/h`); }
});
every("drifts hold on the bumpy real roads too, where the ground is fairly level", () => {
  let good = 0, all = 0, spins = 0; const R = island.roads;
  for (let i = 0; i < R.length; i += 3) for (const way of [1, -1]) {
    const r = R[i], c = newCar([r.x, r.h + 1.1, r.z], Math.atan2(r.dx, r.dz)); drive(c, 0.4, key(1), island); const f = rotate(c.q, [0, 0, 1]); c.v = [f[0] * 17, f[1] * 17, f[2] * 17]; let off = false, thin = 0, spun = false;
    for (let t = 0; t < 3 && !off; t += STEP) { const was = speed(c); stepCar(c, drift(way)(t), island); off = was - speed(c) > 3.6 || island.ground(c.p[0], c.p[2]).n[1] < Math.cos(14 * DEG); if (t > 0.8 && angle(c) * way < 8) thin += STEP; spun ||= angle(c) * way > 75; } // a crash or a hillside doesn't count
    if (!off) { all++; if (spun) spins++; else if (thin < 0.4) good++; }
  }
  console.log({ driftsOnRealRoads: all, held: good, spins }); assert.ok(all > 30 && good / all > 0.9 && spins / all < 0.03);
});
every("steering the other way links into the opposite drift", () => {
  for (const way of [1, -1]) for (const v of [14, 20, 26]) {
    const c = car(v); drive(c, 1.4, drift(way)); let turned = 0, most = 0; drive(c, 3, key(1, -way), flat, (t) => { const a = -angle(c) * way; if (!turned && a > 25) turned = t; most = Math.max(most, a); });
    assert.ok(turned && turned < 1.2, `took ${turned} s`); assert.ok(most < 65, `${most} degrees`); assert.ok(-angle(c) * way > 25 && -angle(c) * way < 45, `${angle(c)} degrees at the end`);
  }
});
every("the front wheels turn up to 35 degrees in a slide, at high speed too", () => { const c = car(28); let most = 0; drive(c, 1.4, drift(1), flat, () => { most = Math.max(most, Math.abs(c.steer)); }); assert.ok(most > 33 * DEG && most < 35.1 * DEG, `${most / DEG}`); });

test("rear-wheel drive starts well, climbs every road and keeps its top speed", () => {
  const c = car(); let hundred = 0; drive(c, 25, key(1), flat, (t) => { if (!hundred && speed(c) > 100) hundred = t; }); console.log({ from0to100: +hundred.toFixed(1), topKmh: Math.round(speed(c)) });
  assert.ok(hundred < 5); assert.ok(speed(c) > TOP_SPEED * KMH * 0.95);
  for (const deg of [10, 20, 30]) { const w = slope(deg), up = car(0, w, deg); drive(up, 6, key(1), w); assert.ok(speed(up) > 40, `${speed(up)} km/h on ${deg} degrees`); }
});
test("the steepest places of the real roads: starts uphill from standing still", () => {
  const steep = island.roads.map((r) => ({ r, up: island.ground(r.x + r.dx, r.z + r.dz).h - island.ground(r.x - r.dx, r.z - r.dz).h })).sort((a, b) => Math.abs(b.up) - Math.abs(a.up)).slice(0, 12);
  for (const { r, up } of steep) { const s = Math.sign(up), c = newCar([r.x, r.h + 1, r.z], Math.atan2(r.dx * s, r.dz * s)); drive(c, 1, key(0, 0, true), island); const y = c.p[1]; drive(c, 1.5, key(1), island); assert.ok(c.p[1] > y + 0.5 && forwardSpeed(c) > 4, `${forwardSpeed(c)} m/s at ${r.x}, ${r.z}`); }
});

test("one full drift, to read and to tune", () => {
  const c = car(18), rows: string[] = []; let n = 0; const steps: [number, string, Input][] = [[0.2, "W + A + Space", key(1, 1, true)], [1.8, "W + A", key(1, 1)], [1.6, "W + D", key(1, -1)], [1.2, "nothing", key()]]; let time = 0;
  for (const [seconds, keys, input] of steps) drive(c, seconds, input, flat, () => { time += STEP; if (++n % 24 === 0) rows.push(`${time.toFixed(1).padStart(4)} s  ${speed(c).toFixed(0).padStart(3)} km/h  ${angle(c).toFixed(0).padStart(4)}°  wheels ${(c.steer / DEG).toFixed(0).padStart(4)}°  ${keys}`); });
  console.log("+ = nose to the left\n" + rows.join("\n")); assert.ok(Math.abs(angle(c)) < 2);
});
