// Car smoke: worked out from how a car moves, the same for the player's own car and for a friend's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Dust } from "../client/graphics/dust";
import { FIRE, SMOKE, SPECK } from "../client/graphics/trail";
import { castWheel, newCar, stepCar, STEP, WHEELS, type Car, type Input } from "../shared/car";
import { fromYaw, lerp, nlerp, type Vec3 } from "../shared/math";
import { World } from "../shared/world";

let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same "random" smoke in every run, so a test never fails by chance

const world = new World(), road = { x: 97.7, z: -116.1, yaw: 0.925 }, still: Input = { throttle: 0, steer: 0, handbrake: true };
type Pose = Pick<Car, "p" | "q" | "v" | "slide">;
/** Drives and keeps every step. */
function drive(seconds: number, input: (t: number) => Input, up = 0.9, speed = 0): Pose[] {
  const car = newCar([road.x, world.ground(road.x, road.z).h + up, road.z], road.yaw), out: Pose[] = []; car.v = [Math.sin(road.yaw) * speed, 0, Math.cos(road.yaw) * speed];
  for (let i = 0; i < seconds / STEP; i++) { stepCar(car, input(i * STEP), world); out.push({ p: [...car.p], q: car.q, v: [...car.v], slide: car.slide }); } return out;
}
/** A friend's car: 20 messages a second, and smooth in between. */
const friend = (way: Pose[], t: number): Pose => { const n = t * 20, a = way[Math.min(way.length - 1, Math.floor(n) * 6)], b = way[Math.min(way.length - 1, Math.floor(n) * 6 + 6)], k = n % 1; return { p: a.p.map((v, i) => lerp(v, b.p[i], k)) as Vec3, q: nlerp(a.q, b.q, k), v: a.v.map((v, i) => lerp(v, b.v[i], k)) as Vec3, slide: lerp(a.slide, b.slide, k) }; };
/** Shows the car on a screen and counts the smoke in every picture. */
function show(way: Pose[], o: { type?: string; hurt?: number; rich?: boolean; fps?: number; far?: boolean; cars?: number } = {}) {
  const dust = new Dust(), fps = o.fps ?? 60, smoke: number[] = []; let fire = 0; dust.rich = o.rich ?? true;
  for (let t = 0; t < way.length * STEP - 0.1; t += 1 / fps) {
    const s = o.far ? friend(way, t) : way[Math.floor(t / STEP)], feet: Vec3[] = []; let down = false;
    WHEELS.forEach((_, i) => { const w = castWheel(world, s.p, s.q, i); down ||= w.hit; if (w.hit && i > 1) feet.push([w.mount[0], w.mount[1] - w.t, w.mount[2]]); });
    for (let id = 0; id < (o.cars ?? 1); id++) dust.car(world, { id, type: o.type ?? "buggy", ...s, feet, down, hurt: o.hurt ?? 0 }, 1 / fps);
    dust.step(1 / fps, [s.p[0], s.p[1] + 6, s.p[2] - 12], [], 0); let n = 0;
    for (let i = 0; i < dust.count; i++) { const kind = dust.data[i * SPECK + 9]; n += +(kind === SMOKE); fire += +(kind === FIRE); } smoke.push(n);
  }
  return { most: Math.max(...smoke), all: smoke.reduce((a, b) => a + b, 0) / smoke.length, fire };
}

test("engines that run slowly puff a little", () => { const way = drive(3, () => still); assert.ok(show(way, { type: "buggy" }).all > 3); assert.ok(show(way, { type: "dusti" }).all > 1); });
test("the electric Sanku ko Gadi never smokes: no exhaust, and no engine smoke or fire when it is damaged", () => {
  for (const way of [drive(3, () => still), drive(3, () => ({ throttle: 1, steer: 0, handbrake: false }))]) for (const hurt of [0, 1, 2, 3]) { const s = show(way, { type: "sanku", hurt }); assert.equal(s.most, 0); assert.equal(s.fire, 0); }
});
test("stepping on it makes a burst", () => { const slow = show(drive(3, () => still)), hard = show(drive(3, () => ({ throttle: 1, steer: 0, handbrake: false }))); assert.ok(hard.most > slow.most * 1.5, `${hard.most} against ${slow.most}`); });
test("sliding smokes, more sliding smokes more, and simply rolling does not", () => {
  const way = drive(1.2, () => ({ throttle: 0, steer: 0, handbrake: false }), 0.9, 14), at = (slide: number) => { let sum = 0; for (let i = 0; i < 5; i++) sum += show(way.map((s) => ({ ...s, slide })), { type: "sanku" }).all / 5; return sum; };
  assert.equal(at(0), 0); assert.ok(at(0.4) > 4); assert.ok(at(1) > at(0.4) * 1.5);
});
test("hard braking smokes", () => assert.ok(show(drive(2, () => ({ throttle: -1, steer: 0, handbrake: false }), 0.9, 25), { type: "sanku" }).most > 8));
test("a longer fall makes a bigger burst", () => {
  const from = (up: number) => show(drive(1.8, () => ({ throttle: 0, steer: 0, handbrake: false }), up), { type: "sanku" }).most; assert.equal(from(0.9), 0); const low = from(3), high = from(9); assert.ok(low > 5 && high > low, `${low} and ${high}`);
});
test("a friend's car smokes like the player's own, at 30 and at 144 pictures a second", () => {
  const way = drive(4, (t) => ({ throttle: 1, steer: t > 2 ? 1 : 0, handbrake: t > 2 && t < 2.8 }), 4, 12), own = show(way).all;
  for (const fps of [30, 144]) { const theirs = show(way, { far: true, fps }).all; assert.ok(Math.abs(theirs / own - 1) < 0.35, `${theirs} against ${own}`); }
});
test("a car that is put somewhere else makes no crash dust", () => {
  const way = drive(1, () => still), away = way.map((s) => ({ ...s, p: [s.p[0] + 30, s.p[1], s.p[2]] as Vec3, v: [0, 0, 0] as Vec3 })); assert.equal(show([...way.map((s) => ({ ...s, v: [0, 0, 20] as Vec3 })), ...away], { type: "sanku" }).most, 0);
});
test("never too much smoke, even with 6 broken cars that slide, and less on Low", () => {
  const way = Array.from({ length: 480 }, (_, i): Pose => ({ p: [road.x, world.ground(road.x, road.z).h + 0.85, road.z], q: fromYaw(i / 60), v: [12, 0, 0], slide: 1 })), high = show(way, { cars: 6, hurt: 3 }), low = show(way, { cars: 6, hurt: 3, rich: false });
  assert.ok(high.most <= 300 && high.most > 150, `${high.most}`); assert.ok(low.most <= 110, `${low.most}`);
});
test("fire only on a badly damaged car", () => { const way = drive(2, () => still); for (const type of ["buggy", "dusti"]) { assert.equal(show(way, { type, hurt: 2 }).fire, 0); assert.ok(show(way, { type, hurt: 3 }).fire > 0); } });
test("a drift smokes on a friend's screen too, and doesn't look like braking, but Space and S do", () => {
  const flat = { ground: () => ({ h: 5, n: [0, 1, 0] }), collidersNear: () => [], roadness: world.roadness } as unknown as World;
  /** What a friend's screen makes of it: how fast the car seems to gain speed, on average from second 1 to 2.5, and the smoke. */
  const seen = (input: (t: number) => Input) => {
    const car = newCar([road.x, 5.9, road.z], 0), way: Pose[] = [], dust = new Dust(); dust.rich = true; car.v = [0, 0, 20]; let sum = 0, n = 0, smoke = 0;
    for (let i = 0; i < 3 / STEP; i++) { stepCar(car, input(i * STEP), flat); way.push({ p: [...car.p], q: car.q, v: [...car.v], slide: Math.round(car.slide * 10) / 10 }); }
    for (let t = 0; t < 2.5; t += 1 / 60) { const s = friend(way, t); dust.car(flat, { id: 1, type: "sanku", ...s, feet: [s.p, s.p], down: true, hurt: 0 }, 1 / 60); dust.step(1 / 60, [s.p[0], s.p[1] + 6, s.p[2] - 12], [], 0); smoke = Math.max(smoke, dust.count); if (t > 1) { sum += dust.push(1); n++; } }
    return { push: sum / n, smoke };
  };
  const drift = seen((t) => ({ throttle: 1, steer: 1, handbrake: t < 0.2 })), space = seen(() => ({ throttle: 0, steer: 0, handbrake: true })), roll = seen(() => ({ throttle: 0, steer: 0, handbrake: false }));
  assert.ok(drift.push > 0, `seems to brake: ${drift.push}`); assert.ok(drift.smoke > 20, `${drift.smoke} puffs`); assert.ok(space.push < -2.5 && space.smoke === 0, `Space: ${space.push}`); assert.ok(roll.push > -2.5, `rolling: ${roll.push}`);
});
