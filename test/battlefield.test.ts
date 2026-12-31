// The rules of Battlefield mode, tested without a network.
import { test } from "node:test";
import assert from "node:assert/strict";
import battlefield from "../modes/battlefield";
import { hidingSpots, Horde, type CarView } from "../server/horde";
import { fromYaw, rng, type Vec3 } from "../shared/math";
import { packCrowd, unpackCrowd } from "../shared/protocol";
import { World } from "../shared/world";
import { CHASE, DOWN, HOLD, mood, ram } from "../shared/zombies";
import { zombieInfo, type ZombieInfo } from "../zombies/list";

const world = new World(), spots = hidingSpots(world), rules = battlefield.attacks, MINUTE = 60000;
/** Six cars on the main road. speed: in m/s. */
const parked = (gap = 90, speed = 0): CarView[] => Array.from({ length: 6 }, (_, i) => { const r = world.roads[20 + i * gap]; return { id: i + 1, p: [r.x, world.ground(r.x, r.z).h + 0.9, r.z] as Vec3, q: fromYaw(0), v: [0, 0, speed] as Vec3, speed, swerve: 0, safeUntil: 1e12 }; });
/** Plays minutes of a round. The last one is the wild one. each: after every tick. */
function play(minutes: number, cars: CarView[], each: (h: Horde, now: number, frenzy: boolean) => void, seed = 3) {
  const h = new Horde(world, spots, 0, rng(seed), battlefield);
  for (let now = 0; now < minutes * MINUTE; now += 50) { const frenzy = now >= (minutes - 1) * MINUTE; h.tick(now, 0.05, cars, battlefield.zombies(cars.length, frenzy), frenzy); each(h, now, frenzy); }
  return h;
}

test("three times the zombies: 210 with six players, 315 in the final minute", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => [battlefield.zombies(n, false), battlefield.zombies(n, true)]), [[120, 180], [138, 207], [156, 234], [174, 261], [192, 288], [210, 315]]);
  let calm = 0, wild = 0; const small = (h: Horde) => h.list.filter((z) => !z.kind.rare).length;
  play(3, parked(), (h, _, frenzy) => { if (frenzy) wild = Math.max(wild, small(h)); else calm = Math.max(calm, small(h)); });
  assert.ok(calm > 200 && calm <= 210, `${calm} before the final minute`); assert.ok(wild > 305 && wild <= 315, `${wild} in the final minute`);
});

test("they come from hiding places, off the roads, and never right beside a player", () => {
  const cars = parked(25), known = new Set<number>(); let least = 1e9;
  play(3, cars, (h) => { for (const z of h.list) if (!known.has(z.id)) { known.add(z.id); least = Math.min(least, ...cars.map((c) => Math.hypot(c.p[0] - z.x, c.p[2] - z.z))); assert.ok(world.roadDist(z.x, z.z) > 8, "on the road"); } });
  console.log({ closest: Math.round(least) }); assert.ok(least > 55, `${least} metres`);
});

test("quiet moments and big attacks take turns, and an attack comes from several sides", () => {
  const cars = parked(), log: boolean[] = []; let sides = 0, coming = 0;
  play(4, cars, (h, now, frenzy) => {
    const on = h.list.some((z) => z.prey); if (now % 1000 === 0 && !frenzy) log.push(on);
    for (const c of cars) { const after = h.list.filter((z) => z.prey === c.id); coming = Math.max(coming, after.length); if (on) sides = Math.max(sides, new Set(after.map((z) => Math.floor((Math.atan2(z.x - c.p[0], z.z - c.p[2]) / 6.2832 + 1) * 6) % 6)).size); }
  });
  const turns = log.filter((v, i) => i && v !== log[i - 1]).length, quiet = log.filter((v) => !v).length; console.log({ turns, quietSeconds: quiet, attackSeconds: log.length - quiet, sides, coming });
  assert.ok(!log[0] && turns >= 4 && quiet > 40 && log.length - quiet > 40); assert.ok(sides >= 4); assert.ok(coming >= 20);
});

test("in an attack they reach a player who stands still, and lose one who drives away", () => {
  const cars = parked(), near = (h: Horde, i: number) => h.list.filter((z) => Math.hypot(z.x - cars[i].p[0], z.z - cars[i].p[2]) < 15).length; let most = 0;
  const h = play(2, cars, (h) => { most = Math.max(most, near(h, 0)); }); assert.ok(most > 15, `${most} around the car`);
  for (const z of h.list) z.prey = 99; h.tick(2 * MINUTE + 50, 0.05, [], 0, false); assert.ok(h.list.every((z) => z.st !== CHASE), "nobody follows a player who has left");
});

test("a crowd around a car doesn't melt together", () => {
  const cars = parked().slice(0, 1); let pairs = 0, inside = 0;
  const h = play(2, cars, () => {}), L = h.list.filter((z) => z.st !== HOLD && Math.hypot(z.x - cars[0].p[0], z.z - cars[0].p[2]) < 15);
  L.forEach((a, i) => { for (const b of L.slice(i + 1)) { pairs++; if (Math.hypot(a.x - b.x, a.z - b.z) < 0.5) inside++; } });
  console.log({ around: L.length, inside }); assert.ok(L.length > 60); assert.ok(inside < L.length * 0.03);
});

test("the message with the zombies arrives as it was sent, and is small", () => {
  const cars = parked(25).map((c) => ({ ...c, safeUntil: 0 })), h = play(2, cars, () => {}), list = h.wire(cars[0].p), held = h.list.filter((z) => z.st === HOLD).length;
  const bytes = packCrowd(1.7e12, list), back = unpackCrowd(bytes.slice().buffer as ArrayBuffer); assert.ok(held > 0 && list.length / 7 > 50);
  assert.deepEqual(back, { at: 1.7e12, list }); assert.deepEqual(unpackCrowd(packCrowd(5, []).slice().buffer as ArrayBuffer), { at: 5, list: [] });
  console.log({ zombies: list.length / 7, bytes: bytes.length, asText: JSON.stringify(list).length }); assert.ok(bytes.length < JSON.stringify(list).length * 0.5);
});

test("the giant comes here too, and the full horde is quick to run", () => {
  const cars = parked(90, 12); let giants = 0, spent = 0, n = 0, t = performance.now();
  play(3, cars, (h, now) => { spent += performance.now() - t; n++; for (const k of h.arrived) if (k === zombieInfo("giant")) giants++; t = performance.now(); });
  console.log({ msPerTick: +(spent / n).toFixed(3), giants }); assert.ok(giants >= 1); assert.ok(spent / n < 2);
});

// ---------- health ----------
const [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo), P = parked()[0].p, health = battlefield.health;
/** One zombie 6 metres in front of a car, on an island without others. */
const alone = (kind: ZombieInfo) => { const h = new Horde(world, [[P[0], P[2]]], 0, rng(5), { health }), z = h.add(kind, P[0], P[2] + 6); z.until = 1e9; h.tick(1000, 0.001, [], 0, false); return { h, z }; };
/** Drives over the place where it stands. kmh: the speed. */
const drive = (h: Horde, kmh: number, now = 1000, id = 1) => { const speed = kmh / 3.6; return h.strike({ id, p: [P[0], world.ground(P[0], P[2] + 5).h + 0.9, P[2] + 5], q: fromYaw(0), v: [0, 0, speed], speed, swerve: 0, safeUntil: 0 }, P, now, now); };

test("every type has twice its health here, also when it comes as a rare one", () => {
  assert.deepEqual([RUNNER, WALKER, GIANT].map((k) => [k.health, alone(k).z.health]), [[70, 140], [100, 200], [1500, 3000]]);
  let giants = 0; play(3, parked(90, 12), (h) => { for (const z of h.list) { if (z.kind === GIANT) giants++; assert.equal(z.health, h.full(z.kind)); } }); assert.ok(giants);
});

test("a car does damage by its speed: a bump knocks over, 36 km/h does 100, 70 km/h or more 200", () => {
  const at = (k: ZombieInfo, kmh: number) => { const r = ram(k, health, kmh / 3.6); return r && [Math.round(r.damage), r.falls]; };
  assert.deepEqual([10, 11, 36, 53, 70, 110].map((v) => at(WALKER, v)), [null, [11, true], [100, true], [150, true], [200, true], [200, true]]);
  assert.deepEqual([24, 36, 70].map((v) => at(GIANT, v)), [[14, false], [25, false], [50, true]], "a giant feels a quarter, and falls only at 61 km/h");
});

test("walkers need two hits at 36 km/h and one at 70, and one pass is one hit", () => {
  const { h, z } = alone(WALKER); assert.deepEqual(drive(h, 36), []); assert.equal(z.st, DOWN); assert.equal(Math.round(z.health), 100);
  assert.deepEqual(drive(h, 36, 1400), [], "still the same pass"); assert.equal(Math.round(z.health), 100);
  z.trail = [[2000, P[0], P[2] + 6]]; assert.deepEqual(drive(h, 36.1, 2000).map((x) => [x.z, x.worth]), [[z.id, 1]]); assert.equal(h.list.length, 0);
  const fast = alone(WALKER); assert.equal(drive(fast.h, 70).length, 1);
  const runner = alone(RUNNER); assert.equal(drive(runner.h, 36).length, 0); assert.equal(drive(alone(RUNNER).h, 51).length, 1);
  const bump = alone(WALKER); drive(bump.h, 12); assert.equal(bump.z.st, DOWN); assert.ok(bump.z.health > 180);
});

test("the next car can hit it at once: only the same car has to wait", () => {
  const { h, z } = alone(WALKER); drive(h, 36); z.trail = [[1200, P[0], P[2] + 6]]; assert.equal(drive(h, 36.1, 1200, 1).length, 0); assert.equal(drive(h, 36.1, 1200, 2).length, 1);
  const off = alone(WALKER); off.z.st = HOLD; off.z.car = 1; off.h.release(1, 1000); off.z.trail = [[1000, P[0], P[2] + 6]]; assert.equal(drive(off.h, 90, 1500, 2).length, 0, "shaken off a moment ago: nobody can hit it yet, as in Normal");
});

test("a hit counts with the speed just before it, because every hit slows the car down at once", () => {
  const { h } = alone(WALKER), c = { id: 1, p: [P[0], P[1], P[2] + 5] as Vec3, q: fromYaw(0), v: [0, 0, 17] as Vec3, speed: 17, swerve: 0, safeUntil: 0 };
  assert.equal(h.strike(c, P, 1000, 1000).length, 0); assert.equal(alone(WALKER).h.strike({ ...c, before: 20 }, P, 1000, 1000).length, 1);
});

test("ramming alone hardly hurts a giant", () => {
  const { h, z } = alone(GIANT); assert.equal(drive(h, 40).length, 0); assert.notEqual(z.st, DOWN, "it stays on its feet"); assert.ok(z.health > 2950);
  z.trail = [[2000, P[0], P[2] + 6]]; assert.equal(drive(h, 90, 2000).length, 0); assert.equal(z.st, DOWN); assert.ok(z.health > 2900);
});

test("a headshot does double damage, but not to a giant", () => {
  const left = (k: ZombieInfo, part: "body" | "head" | "leg") => { const { h, z } = alone(k); assert.equal(h.wound(z, 25, part, 1000), false); return z.health; };
  assert.deepEqual([left(WALKER, "body"), left(WALKER, "leg"), left(WALKER, "head"), left(RUNNER, "head"), left(GIANT, "head")], [175, 175, 150, 90, 2975]);
  const { h, z } = alone(WALKER); let shots = 1; while (!h.wound(z, 25, "head", 1000)) shots++; assert.equal(shots, 4);
  const big = alone(GIANT); shots = 1; while (!big.h.wound(big.z, 25, "head", 1000)) shots++; assert.equal(shots, 120, "more than one full magazine");
});

test("a hit in the leg slows a walker and a runner for two seconds, but not a giant", () => {
  const way = (k: ZombieInfo, part?: "leg", wait = 0) => { // how far it gets in 1.5 seconds towards a car 40 metres away
    const { h, z } = alone(k), car = { ...parked()[0], p: [P[0], P[1], P[2] + 46] as Vec3 }; z.prey = 1; if (part) h.wound(z, 1, part, 1000); let t = 1000 + wait; const from = [z.x, z.z];
    for (let i = 0; i < 30; i++) h.tick(t += 50, 0.05, [car], 0, false); return Math.hypot(z.x - from[0], z.z - from[1]);
  };
  for (const k of [WALKER, RUNNER]) { const free = way(k), lame = way(k, "leg"); console.log({ [k.id]: +free.toFixed(1), hitInTheLeg: +lame.toFixed(1) }); assert.ok(lame < free * 0.6); assert.ok(Math.abs(way(k, "leg", 2000) - free) < 0.1, "after two seconds it is as fast as before"); }
  assert.ok(Math.abs(way(GIANT, "leg") - way(GIANT)) < 0.1);
});

test("a giant gets slower below half of its health, and angry and fast below a quarter", () => {
  const pace = (left: number) => { const { h, z } = alone(GIANT), car = { ...parked()[0], p: [P[0], P[1], P[2] + 46] as Vec3 }; z.prey = 1; z.health = left * 3000; let t = 1000; for (let i = 0; i < 40; i++) h.tick(t += 50, 0.05, [car], 0, false); return Math.hypot(z.vx, z.vz); };
  const [well, half, angry] = [1, 0.4, 0.2].map(pace); console.log({ well: +well.toFixed(1), half: +half.toFixed(1), angry: +angry.toFixed(1) }); assert.ok(half < well * 0.7 && angry > well * 2);
  assert.deepEqual([1, 0.5, 0.49, 0.25, 0.24].map((v) => mood(GIANT, v)), [null, null, "slow", "slow", "angry"]); assert.equal(mood(WALKER, 0.1), null);
});

test("players see how much health is left, and only hurt zombies need more data", () => {
  const { h, z } = alone(WALKER), look = () => h.wire(P), at = () => unpackCrowd(packCrowd(1, look()).slice().buffer as ArrayBuffer).list, size = packCrowd(1, look()).length;
  assert.equal(look()[4] >> 6, 0); h.wound(z, 60, "leg", 1000); const w = at(); assert.deepEqual(w, look());
  assert.ok(Math.abs(1 - (w[4] >> 7) / 255 - 0.7) < 0.005); assert.equal(w[4] & 64, 64); assert.equal(w[4] & 63, look()[4] & 63); assert.equal(packCrowd(1, look()).length, size + 1);
  z.health = 0.01; z.st = HOLD; z.car = 7; z.spot = 2; const almost = at(); assert.deepEqual(almost, look()); assert.equal(almost[4] >> 7, 254, "alive is never shown as nothing"); assert.deepEqual(almost.slice(5), [7, 2]);
});
