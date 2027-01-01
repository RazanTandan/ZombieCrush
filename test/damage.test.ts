// The health of the cars in Battlefield: what each zombie does to them, repair, crates, wrecks and new cars. Without a network.
import { test } from "node:test";
import assert from "node:assert/strict";
import battlefield from "../modes/battlefield";
import normal from "../modes/normal";
import { move } from "../server/checks";
import { health, mend, place, suffer, wrecked } from "../server/damage";
import { shoot } from "../server/guns";
import { hidingSpots, Horde, type Zombie } from "../server/horde";
import { advance, score, start } from "../server/rounds";
import { fromYaw, rng, type Vec3 } from "../shared/math";
import { pack, packSnap, unpackSnap, VERSION, type Snap } from "../shared/protocol";
import { World } from "../shared/world";
import { CHASE, DOWN, HOLD, LIFT } from "../shared/zombies";
import { zombieInfo, type ZombieInfo } from "../zombies/list";

const world = new World(), spots = hidingSpots(world), rules = battlefield.car, [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo);
const road = world.roads[120], P: Vec3 = [road.x, world.ground(road.x, road.z).h + 0.9, road.z], FAR: Vec3 = [P[0] + 120, 5, P[2]];

/** A round of Battlefield with two players: the first one stands on a road, the second one far away. Zombies only come when a test puts them there. */
function round(mode = "battlefield") {
  const said: any[] = [], info = mode === "battlefield" ? { health: battlefield.health, car: rules } : {}, horde = new Horde(world, [[-200, -200]], 0, rng(5), info);
  const player = (id: number, p: Vec3): any => ({ id, name: "P" + id, color: id, car: "buggy", slot: id, key: "key-of-player-" + id, kills: 0, assists: 0, deaths: 0, p, q: fromYaw(0), v: [0, 0, 0], speed: 0, swerve: 0, safeUntil: 0, state: pack(p, fromYaw(0), [0, 0, 0], 0, 0), seen: 0, budget: 60, lastReset: -1e9, freeReset: false, steps: [],
    ws: { OPEN: 1, readyState: 1, terminate() {}, send: (m: string) => said.push({ to: id, ...JSON.parse(m) }) } });
  const r: any = { code: "", round: { phase: "play", mode, until: 1e15, mins: 5, frenzy: 0, host: 1 }, conns: new Map([[1, player(1, P)], [2, player(2, FAR)]]), horde, crates: [], kept: new Map(), last: 0, tick: 0 }, me = r.conns.get(1);
  const g = { r, me, horde, said, now: 0, of: (t: string) => said.filter((m) => m.t === t && m.to === 1),
    /** Puts somebody next to my car: dx metres to the side of its middle, dz to the front. */
    add: (k: ZombieInfo, dx = 1.9, dz = 0): Zombie => { const z = horde.add(k, P[0] + dx, P[2] + dz); z.until = 1e9; return z; },
    /** Plays on for some seconds. each: after every tick. */
    go(seconds: number, each?: () => void) { for (let i = 0; i < Math.round(seconds * 20); i++) { g.now += 50; mend(r, g.now, 0.05); if (r.tick++ % 2) { horde.tick(g.now, 0.1, [...r.conns.values()].filter((c) => !wrecked(c)), 0, false); suffer(r, horde.taken(), g.now); } each?.(); } return g; },
    left: () => me.body?.left ?? rules.health,
    /** My browser says where my car is. */
    say: (p: Vec3, reset = false) => move(r, me, pack(p, fromYaw(0), [0, 0, 0], 0, 0), reset, g.now),
  };
  mend(r, 0, 0); return g;
}
const near = (v: number, want: number, off: number, what = "") => assert.ok(Math.abs(v - want) <= off, `${what} ${v.toFixed(1)}, not ${want}`);

test("the numbers are the ones the owner asked for", () => {
  assert.deepEqual(rules, { health: 1000, most: 40, weak: [{ below: 0.6, power: 0.9, pull: 0 }, { below: 0.3, power: 0.75, pull: 0.04 }], repair: { wait: 10, speed: 10, to: 0.5 }, crate: 300, back: { wait: 5, safe: 4 } });
  assert.deepEqual([WALKER.hurts, RUNNER.hurts, GIANT.hurts], [10, 8, undefined]); assert.deepEqual(GIANT.punch, { damage: 120, lift: 0.8, every: 2.5, charge: 150, shove: 6, rammed: 60 });
  assert.equal((normal as any).car, undefined);
});

// ---------- what zombies do ----------
test("a walker on the car takes 10 a second, a runner 8", () => {
  for (const [k, n] of [[WALKER, 10], [RUNNER, 8]] as const) { const g = round(), z = g.add(k); g.go(1); assert.equal(z.st, HOLD); const was = g.left(); g.go(5); near(was - g.left(), n * 5, 0.5, k.id); }
});
test("somebody who finds no place to hang on to hits the car too, but only while it is slow", () => {
  const g = round(), z = g.add(WALKER); z.noGrab = 1e12; g.go(1); assert.equal(z.st, CHASE); const was = g.left(); g.go(3); near(was - g.left(), 30, 0.5);
  g.me.speed = 9; const then = g.left(); g.go(1); assert.equal(g.left(), then, "driving past costs nothing");
});
test("walkers and runners together take at most 40 a second, however many there are: a car that stands still lasts 25 seconds", () => {
  const g = round(); for (let i = 0; i < 14; i++) g.add(i % 3 ? WALKER : RUNNER, i % 2 ? 1.9 : -1.9, -2.1 + i * 0.3); g.go(1); assert.ok(g.horde.list.filter((z) => z.hits === 1).length > 5); const was = g.left(); g.go(5); near(was - g.left(), 200, 1);
  let t = 6; while (!g.me.deaths && t < 60) { g.go(0.05); t += 0.05; } console.log({ secondsUntilTheWreck: +t.toFixed(1) }); near(t, 25, 1.5);
});
test("driving over walkers and runners costs nothing", () => {
  for (const k of [WALKER, RUNNER]) for (const kmh of [15, 36, 90]) { const g = round(), z = g.add(k, 0, 6); g.horde.tick(1, 0.001, [], 0, false); g.me.v = [0, 0, kmh / 3.6]; g.me.speed = kmh / 3.6; const from = g.me.p; g.me.p = [P[0], P[1], P[2] + 5]; score(g.r, g.me, from, 1, 1); assert.ok(z.st === DOWN || !g.horde.list.length); assert.equal(g.left(), 1000); }
});

test("a giant lifts its arm for 0.8 seconds, then takes 120, and not more often than every 2.5 seconds", () => {
  const g = round(), z = g.add(GIANT, 2.4), log: { t: number; st: number; left: number }[] = []; g.go(8, () => log.push({ t: g.now / 1000, st: z.st, left: g.left() }));
  const lifts = log.filter((v, i) => v.st === LIFT && log[i - 1]?.st !== LIFT).map((v) => v.t), hits = log.filter((v, i) => i && v.left < log[i - 1].left).map((v) => v.t); console.log({ lifts, hits });
  assert.ok(lifts.length >= 3); hits.forEach((t, i) => near(t - lifts[i], 0.8, 0.101, "warning")); for (let i = 1; i < hits.length; i++) assert.ok(hits[i] - hits[i - 1] >= 2.45);
  assert.equal(g.left(), 1000 - 120 * hits.length); assert.ok(log.every((v) => v.st !== HOLD), "it doesn't hang on");
});
test("whoever drives away while the arm is up gets nothing", () => {
  const g = round(), z = g.add(GIANT, 2.4); for (let i = 0; i < 100 && z.st !== LIFT; i++) g.go(0.05); assert.equal(z.st, LIFT); g.go(0.4); g.me.p = [P[0] - 4, P[1], P[2]]; g.me.speed = 9; g.go(1); assert.equal(g.left(), 1000);
});
test("an angry giant runs into the car: 150, and the car flies away from it", () => {
  const g = round(), z = g.add(GIANT, 14); z.health = 0.2 * 3000; let t = 0; while (g.left() === 1000 && t++ < 200) { g.go(0.05); assert.notEqual(z.st, LIFT); }
  assert.equal(g.left(), 850); const [s] = g.of("shove"); assert.ok(s.v[0] < -5 && Math.abs(s.v[1]) < 2, `away from it: ${s.v}`); near(Math.hypot(...(s.v as [number, number])), 6, 0.1);
  g.go(1.5); assert.equal(g.left(), 850, "not again at once"); g.go(3); assert.ok(g.left() <= 730, "then it punches");
});
test("ramming a giant costs 60 from 61 km/h, and nothing below", () => {
  for (const [kmh, cost] of [[40, 0], [60, 0], [62, 60], [110, 60]]) {
    const g = round(), z = g.add(GIANT, 0, 6); g.horde.tick(1, 0.001, [], 0, false); g.me.v = [0, 0, kmh / 3.6]; g.me.speed = kmh / 3.6; const from = g.me.p; g.me.p = [P[0], P[1], P[2] + 5]; score(g.r, g.me, from, 1, 1); assert.equal(1000 - g.left(), cost, `${kmh} km/h`);
    z.trail = [[200, z.x, z.z, 0]]; score(g.r, g.me, from, 200, 200); assert.equal(1000 - g.left(), cost, "one pass is one hit");
  }
});

// ---------- repair ----------
test("after 10 seconds without damage the car repairs itself, but only up to half", () => {
  const g = round(); g.me.body.left = 200; g.me.body.hitAt = 0; g.go(9.9); assert.equal(g.left(), 200); g.go(10.1); near(g.left(), 300, 1.5); g.go(60); assert.equal(g.left(), 500);
  g.me.body.left = 800; g.go(20); assert.equal(g.left(), 800, "more than half stays as it is");
  const h = round(); h.me.body.left = 300; h.add(WALKER); h.go(15); assert.ok(h.left() < 300, "not while somebody hits it");
});
test("a crate gives back 300 health, also to a player whose gun is full, but not to a new car", () => {
  const g = round(), aim = () => shoot(g.r, g.me, g.me.state, [0, 0, 0, 0, g.me.gun?.loaded ?? 100, g.me.gun?.spare ?? 400], g.now, g.now), box = { x: P[0], z: P[2], back: 0 }; g.r.crates = [box];
  aim(); assert.equal(box.back, 0, "full gun and new car: it stays"); g.me.body.left = 500; aim(); assert.equal(g.left(), 800); assert.ok(box.back > 0); aim(); assert.equal(g.left(), 800, "only once");
  box.back = 0; aim(); assert.equal(g.left(), 1000, "never more than full"); g.me.gun.spare = 10; box.back = 0; aim(); assert.equal(g.me.gun.spare, 400, "ammo as before");
});

// ---------- wrecks ----------
/** Destroys my car. */
const destroy = (g: ReturnType<typeof round>) => { suffer(g.r, [{ car: 1, damage: 5000, x: P[0] + 3, z: P[2] }], g.now); return g; };
test("at 0 the car is a wreck, once: zombies let go, everyone is told, and kills stay", () => {
  const g = round(), held = [g.add(WALKER), g.add(WALKER, -1.9)], chasing = g.add(WALKER, 30); chasing.prey = 1; g.go(1); g.me.kills = 7; g.me.assists = 3; assert.ok(held.every((z) => z.st === HOLD)); destroy(g); destroy(g); destroy(g);
  assert.ok(held.every((z) => z.st === DOWN)); assert.equal(chasing.prey, 0); assert.deepEqual([g.me.kills, g.me.assists, g.me.deaths], [7, 3, 1]); assert.equal(g.said.filter((m) => m.t === "wreck").length, 2, "one message for each player");
  assert.deepEqual(g.of("wreck")[0], { to: 1, t: "wreck", id: 1, deaths: 1, back: g.now + 5000 }); assert.equal(health(g.r, g.me), 0); g.go(4); assert.equal(g.me.deaths, 1); assert.ok(g.horde.list.every((z) => z.st !== HOLD && z.hits !== 1), "nobody hits a wreck");
});
test("a wreck can't shoot, crush, take a crate or go back to the road", () => {
  const g = destroy(round()), z = g.add(WALKER, 0, 6), box = { x: P[0], z: P[2], back: 0 }; g.r.crates = [box]; g.horde.tick(1, 0.001, [], 0, false);
  for (let t = 1; t < 900; t += 50) shoot(g.r, g.me, g.me.state, [0, 0, 1, 0, 100, 400], t, t); assert.equal(z.health, 200); assert.equal(box.back, 0);
  g.me.speed = 25; g.me.v = [0, 0, 25]; score(g.r, g.me, [P[0], P[1], P[2] + 4], 1, 1); assert.equal(g.horde.list.length, 1); g.say([P[0] + 50, P[1], P[2]], true); assert.ok(Math.hypot(g.me.p[0] - P[0], g.me.p[2] - P[2]) < 1);
});
test("after 5 seconds the new car comes: full health, a full magazine, 4 seconds of protection, and only where the server wants it", () => {
  const g = round(), full = { loaded: 12, spare: 150 }; shoot(g.r, g.me, g.me.state, [0, 0, 0, 0, 100, 400], 1, 1); Object.assign(g.me.gun, full); destroy(g); g.go(4.9); assert.equal(g.of("born").length, 0); g.go(0.2); const [b] = g.of("born"); assert.ok(b);
  g.say([b.p[0] + 30, b.p[1], b.p[2]], true); assert.ok(wrecked(g.me), "not somewhere else"); g.say(b.p, true); assert.ok(!wrecked(g.me)); assert.equal(g.left(), 1000); assert.equal(health(g.r, g.me), 255);
  assert.deepEqual([g.me.gun.loaded, g.me.gun.spare], [100, 150]); assert.equal(g.of("gun").at(-1).loaded, 100); assert.equal(g.me.deaths, 1); g.go(1); assert.equal(g.of("born").length, 1);
  const from = g.now, at: Vec3 = g.me.p; for (const s of [1, -1]) { const z = g.horde.add(WALKER, at[0] + s * 1.9, at[2]); z.until = 1e9; } g.go(2.8); assert.equal(g.left(), 1000, "protected"); g.go(2.5); assert.ok(g.left() < 1000, `and then not any more (${(g.now - from) / 1000} s)`);
});
test("the new car stands on a road, away from zombies and other players", () => {
  const h = new Horde(world, spots, 0, rng(9), battlefield), cars: any[] = [0, 1, 2, 3, 4].map((i) => { const r = world.roads[20 + i * 90]; return { id: i + 1, p: [r.x, world.ground(r.x, r.z).h + 0.9, r.z], q: fromYaw(0), v: [0, 0, 9], speed: 9, swerve: 0, safeUntil: 1e12, shield: 1e12 }; });
  for (let now = 0; now < 90000; now += 100) h.tick(now, 0.1, cars, now > 40000 ? 315 : 210, now > 40000); const R = rng(4), far: number[] = [], apart: number[] = []; let t = performance.now();
  for (let i = 0; i < 200; i++) { const { p } = place(world, h.list, cars.map((c) => c.p), R); assert.ok(world.roadDist(p[0], p[2]) < 0.1 && p[1] > 1.5); far.push(Math.min(...h.list.map((z) => Math.hypot(z.x - p[0], z.z - p[2])))); apart.push(Math.min(...cars.map((c) => Math.hypot(c.p[0] - p[0], c.p[2] - p[2])))); }
  t = (performance.now() - t) / 200; console.log({ zombies: h.list.length, closestZombie: Math.round(Math.min(...far)), closestPlayer: Math.round(Math.min(...apart)), ms: +t.toFixed(2) }); assert.ok(Math.min(...far) > 25 && Math.min(...apart) > 25);
});

// ---------- which side ----------
test("the server knows which side was hit most, wherever the car points", () => {
  for (const yaw of [0, 2, -1.3]) for (const way of [1, -1]) { const g = round(); g.me.q = fromYaw(yaw); g.add(WALKER, Math.cos(yaw) * 1.9 * way, -Math.sin(yaw) * 1.9 * way); g.go(3); assert.ok(g.left() < 1000); assert.equal(g.me.body.side, way, `yaw ${yaw}`); }
});
test("the side only changes when the other one was hit clearly more, and a new car has none", () => {
  const g = round(), hit = (dx: number, damage: number) => suffer(g.r, [{ car: 1, damage, x: P[0] + dx, z: P[2] }], g.now), side = () => g.me.body.side; assert.equal(side(), 0);
  hit(2, 50); assert.equal(side(), 1); hit(-2, 70); assert.equal(side(), 1, "20 more on the right is not enough"); hit(-2, 20); assert.equal(side(), -1); hit(2, 60); assert.equal(side(), -1); hit(2, 20); assert.equal(side(), 1);
  destroy(g); g.go(5.1); const [b] = g.of("born"); g.say(b.p, true); assert.equal(g.left(), 1000); assert.equal(side(), 0);
});

// ---------- no way to cheat ----------
test("T doesn't heal and is no death, and zombies can hurt the car right after it", () => {
  const g = round(); g.me.body.left = 400; g.me.body.hitAt = 0; g.now = 3000; g.say([P[0], P[1], P[2] + 20], true); assert.equal(g.left(), 400); assert.equal(g.me.deaths, 0); const z = g.horde.add(WALKER, g.me.p[0] + 1.9, g.me.p[2]); z.until = 1e9; g.go(1); assert.ok(g.left() < 400, "the moment in which nobody can grab it is no protection");
});
test("leaving and coming back keeps health, deaths and the time until the new car", async () => {
  const { drop, join, rooms } = await import("../server/rooms"), g = round(), said: any[] = [], ws: any = { OPEN: 1, readyState: 1, send: (m: string) => said.push(JSON.parse(m)), terminate() {} }; for (let i = 0; i < 3; i++) join(ws, { t: "create", v: VERSION }); rooms.set("TEST", Object.assign(g.r, { code: "TEST" }));
  const back = (): any => { said.length = 0; return join(ws, { t: "join", v: VERSION, code: "TEST", name: "P1", key: "key-of-player-1" })!.me; };
  Object.assign(g.me.body, { left: 370, side: -1, sides: -50 }); g.me.deaths = 2; g.me.kills = 5; drop(g.r, g.me); let me = back(); assert.deepEqual([me.body.left, me.body.side, me.deaths, me.kills], [370, -1, 2, 5]); assert.ok(!said.some((m) => m.t === "wreck")); assert.ok(!me.shield, "and no protection for it");
  suffer(g.r, [{ car: me.id, damage: 999, x: 0, z: 0 }], 0); drop(g.r, me); me = back(); assert.ok(wrecked(me)); assert.equal(me.deaths, 3); assert.deepEqual(said.find((m) => m.t === "wreck"), { t: "wreck", id: me.id, deaths: 3, back: 5000 });
  mend(g.r, 4900, 0.05); assert.ok(!said.some((m) => m.t === "born")); mend(g.r, 5000, 0.05); assert.ok(said.some((m) => m.t === "born")); drop(g.r, me); me = back(); mend(g.r, 5050, 0.05); assert.equal(said.filter((m) => m.t === "born").length, 1, "asked again after leaving"); assert.equal(me.deaths, 3); rooms.delete("TEST");
});

// ---------- rounds and messages ----------
test("the winner screen gets the deaths, the most kills still win, and the next round starts from zero", () => {
  const g = round(); Object.assign(g.me, { kills: 9, deaths: 4 }); Object.assign(g.r.conns.get(2), { kills: 8, deaths: 0 }); destroy(g); g.r.round.until = 0; advance(g.r, 1); assert.deepEqual(g.r.round.results.map((p: any) => [p.id, p.kills, p.deaths]), [[1, 9, 5], [2, 8, 0]]); assert.ok(!wrecked(g.me), "after the round everyone drives again");
  assert.equal(health(g.r, g.me), undefined); start(g.r, g.me, "battlefield", 5); assert.equal(g.me.deaths, 0); assert.equal(g.me.body, undefined);
});
test("health is one more byte for each car, and nothing at all in Normal", () => {
  const s = pack([1, 2, 3], fromYaw(1), [4, 5, 6], 0, 0), base: Snap = { t: "snap", at: 5, cars: [[1, s, [1, 2, 3, 0]], [2, s, [4, 5, 6, 1]], [3, s]], z: [] }, trip = (m: Snap) => unpackSnap(packSnap(m).slice().buffer as ArrayBuffer), size = (m: Snap) => packSnap(m).length;
  const hurt: Snap = { ...base, mine: 77, cars: [[1, s, [1, 2, 3, 0], 0], [2, s, [4, 5, 6, 1], 255], [3, s, undefined, 128]] }; assert.deepEqual(trip(hurt), hurt); assert.deepEqual(trip({ ...hurt, z: undefined }).cars, hurt.cars); assert.equal(size(hurt), size(base) + 4); assert.deepEqual(trip(base), base);
  for (const side of [1, -1]) { const m = { ...hurt, side }; assert.deepEqual(trip(m), m); assert.equal(size(m), size(hurt), "the side costs nothing"); } assert.deepEqual(trip({ ...hurt, side: 0 }), hurt);
  const g = round("normal"); assert.equal(health(g.r, g.me), undefined); assert.equal(g.me.body, undefined);
});
test("nothing hurts a car in Normal: zombies grab it, a giant too, and that is all", () => {
  const g = round("normal"); g.add(WALKER); g.add(GIANT, -2.4); g.go(20); assert.ok(g.horde.list.every((z) => z.st === HOLD)); assert.equal(g.horde.taken().length, 0); assert.equal(g.me.body, undefined); assert.equal(g.me.deaths, 0);
});
