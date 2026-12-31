// The rules of Battlefield mode, tested without a network.
import { test } from "node:test";
import assert from "node:assert/strict";
import battlefield from "../modes/battlefield";
import { hidingSpots, Horde, type CarView } from "../server/horde";
import { fromYaw, rng, type Vec3 } from "../shared/math";
import { packCrowd, unpackCrowd } from "../shared/protocol";
import { World } from "../shared/world";
import { CHASE, HOLD } from "../shared/zombies";
import { zombieInfo } from "../zombies/list";

const world = new World(), spots = hidingSpots(world), rules = battlefield.attacks, MINUTE = 60000;
/** Six cars on the main road. speed: in m/s. */
const parked = (gap = 90, speed = 0): CarView[] => Array.from({ length: 6 }, (_, i) => { const r = world.roads[20 + i * gap]; return { id: i + 1, p: [r.x, world.ground(r.x, r.z).h + 0.9, r.z] as Vec3, q: fromYaw(0), v: [0, 0, speed] as Vec3, speed, swerve: 0, safeUntil: 1e12 }; });
/** Plays minutes of a round. The last one is the wild one. each: after every tick. */
function play(minutes: number, cars: CarView[], each: (h: Horde, now: number, frenzy: boolean) => void, seed = 3) {
  const h = new Horde(world, spots, 0, rng(seed), rules);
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
