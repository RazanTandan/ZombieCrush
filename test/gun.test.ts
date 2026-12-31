// The gun of Battlefield mode, tested without a network: its numbers, what a bullet hits, the ammo crates, and that nobody can cheat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARS } from "../cars/list";
import { Controls } from "../client/controls";
import battlefield from "../modes/battlefield";
import { objectInfo } from "../objects/list";
import { arm, restock, shoot } from "../server/guns";
import { hidingSpots, Horde } from "../server/horde";
import { meets, stop } from "../shared/bullets";
import { damageAt, flight, Gun, joint, shaking, spread } from "../shared/gun";
import { fromYaw, norm, rng, sub, type Vec3 } from "../shared/math";
import { pack } from "../shared/protocol";
import { World } from "../shared/world";
import { DOWN, HOLD } from "../shared/zombies";
import { weaponInfo } from "../weapons/list";
import { zombieInfo } from "../zombies/list";

const MG = weaponInfo("machinegun"), world = new World(), spots = hidingSpots(world), [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo), round1 = (v: number) => Math.round(v * 10) / 10;

// ---------- the gun ----------
/** Holds the button for so many ms, with 20 messages a second, a little irregular like in a real browser. Returns the time of every shot. */
function hold(gun: Gun, from: number, ms: number, every = 50) { const at: number[] = [], r = rng(4); for (let t = from; t < from + ms; t += every) { const now = t + Math.floor(r() * 16); if (gun.step(now, true, false)) at.push(now); } return at; }

test("10 shots a second, also on a slow computer", () => {
  for (const every of [50, 33, 67]) { const shots = hold(new Gun(MG), 1000, 8000, every).length; assert.ok(shots >= 78 && shots <= 81, `${shots} shots in 8 seconds with a message every ${every} ms`); }
});

test("a magazine has 100 bullets, reloading takes 4 seconds, and there are 400 spare ones", () => {
  const gun = new Gun(MG), shots = hold(gun, 0, 90000); assert.equal(shots.length, 500); assert.deepEqual([gun.loaded, gun.spare], [0, 0]);
  const pauses = shots.map((t, i) => t - (shots[i - 1] ?? t)).map((d, i) => [i, d]).filter(([, d]) => d > 500); assert.deepEqual(pauses.map(([i]) => i), [100, 200, 300, 400]); for (const [, d] of pauses) assert.ok(d >= 4000 && d < 4250, `${d} ms`);
  assert.equal(gun.step(200000, true, true), false, "nothing left to fire or to reload"); assert.equal(gun.full, 0);
});

test("R reloads a half full magazine, keeps the bullets in it, and nobody fires meanwhile", () => {
  const gun = new Gun(MG); hold(gun, 0, 2700); assert.equal(gun.loaded, 73); assert.equal(gun.step(3000, false, true), false); assert.equal(gun.full, 7000);
  assert.deepEqual(hold(gun, 3050, 3900), []); assert.equal(gun.loaded, 73); assert.equal(gun.step(7000, true, false), true); assert.deepEqual([gun.loaded, gun.spare], [99, 373]);
  const full = new Gun(MG); full.step(0, false, true); assert.equal(full.full, 0, "a full magazine needs no reload");
});

test("short bursts are accurate, long ones spread, and a pause calms the gun down", () => {
  const gun = new Gun(MG), now = () => round1(spread(MG, gun.heat, 0) * 10) / 10; hold(gun, 0, 700); const short = now(); hold(gun, 700, 1300); const middle = now(); hold(gun, 2000, 3000); const long = now(); gun.step(6000, false, false); const rested = now();
  console.log({ degreesAfter7Shots: short, after20: middle, after50: long, rested }); assert.equal(short, 0.25); assert.ok(middle > 0.6 && middle < 1.2); assert.equal(long, 1.8); assert.equal(rested, 0.25);
  let far = 0; for (let n = 0; n < 400; n++) { const d = flight(1, 0.1, 1.8, n), a = flight(1, 0.1, 0, n); far = Math.max(far, Math.acos(Math.min(1, d[0] * a[0] + d[1] * a[1] + d[2] * a[2])) * 57.3); } assert.ok(far < 1.81 && far > 1.6, `${far} degrees`);
});

test("bumps and drifting shake the aim a little", () => {
  const at = (up: number, slide: number) => pack([0, 0, 0], fromYaw(0), [10, up, 0], 0, slide), still = at(0, 0);
  assert.equal(shaking(MG, still, still), 0); assert.ok(shaking(MG, still, at(2, 0)) > 0.4); assert.equal(shaking(MG, at(0, 1), at(0, 1)), 0.7); assert.equal(shaking(MG, at(-9, 1), at(9, 1)), 1.2, "never more than that");
});

test("25 damage up to 70 metres, then less and less, 10 at 120", () => {
  assert.deepEqual([0, 40, 70, 95, 120].map((d) => round1(damageAt(MG, d))), [25, 25, 25, 17.5, 10]);
});

// ---------- what a bullet hits ----------
/** An open, dry place without anything solid within r metres. */
const meadow = (r: number, from = 0): Vec3 => { for (let i = from; i < spots.length; i++) { const [x, z] = spots[i]; if (world.props.every((p) => Math.hypot(p.x - x, p.z - z) > r)) return [x, world.ground(x, z).h, z]; } throw new Error("no such place"); };

test("head, body and legs, standing and lying, near and far", () => {
  const [x, h, z] = meadow(6), part = (y: number, kind = WALKER, side = 0, down = false, away = 3) => { const o: Vec3 = [x + side, h + y * kind.scale, z - away], hit = meets(world, o, [0, 0, 1], { kind, x, z, h, yaw: 0, down }); return hit && hit.part; };
  assert.deepEqual([0.3, 1.1, 1.65, 2.0].map((y) => part(y)), ["leg", "body", "head", null]); assert.deepEqual([0.3, 1.1, 1.65, 2.0].map((y) => part(y, GIANT)), ["leg", "body", "head", null]);
  assert.equal(part(1.1, WALKER, 0.5), null, "past the shoulder"); assert.equal(part(1.65, WALKER, 0.3), null, "past the head"); assert.equal(part(1.1, GIANT, 0.6), "body", "a giant is wider");
  const hit = meets(world, [x, h + 1.1, z - 50], [0, 0, 1], { kind: WALKER, x, z, h, yaw: 0, down: false })!; assert.ok(Math.abs(hit.t - 49.64) < 0.01); assert.equal(meets(world, [x, h + 1.1, z + 5], [0, 0, 1], { kind: WALKER, x, z, h, yaw: 0, down: false }), null, "behind the gun");
  const from: Vec3 = [x, h + 2, z - 5], low = (back: number) => { const at: Vec3 = [x, 0, z - back]; at[1] = world.ground(at[0], at[2]).h + 0.2; return meets(world, from, norm(sub(at, from)), { kind: WALKER, x, z, h, yaw: 0, down: true })?.part; };
  assert.deepEqual([low(0.3), low(1.05), low(1.75)], ["leg", "body", "head"], "on the ground its head lies behind its feet"); assert.equal(part(1.1, WALKER, 0, true), null, "and nothing is left where its chest was");
});

test("hills, houses, trees and rocks stop bullets, and they fly over what is low enough", () => {
  for (const type of ["house", "pine", "rock"]) {
    let tried = 0; for (const p of world.props.filter((q) => q.type === type)) { // from 9 metres away on any side where the way is free
      const solid = objectInfo(type).solid(p.s), top = p.y + solid.top, [wide, most] = "r" in solid ? [solid.r, solid.r] : [Math.min(...solid.box), Math.hypot(...solid.box)];
      for (let a = 0; a < 6.28 && tried < 40; a += 0.7) {
        const o: Vec3 = [p.x - Math.sin(a) * 9, 0, p.z - Math.cos(a) * 9]; if (world.props.some((q) => q !== p && Math.hypot(q.x - o[0], q.z - o[2]) < 12)) continue;
        o[1] = Math.max(world.ground(o[0], o[2]).h + 2, world.ground(p.x, p.z).h + 1); const y = Math.min(top - 0.3, p.y + 1.4), d = norm([p.x - o[0], y - o[1], p.z - o[2]]), t = stop(world, o, d, 60); tried++;
        assert.ok(t * Math.hypot(d[0], d[2]) < 9.1 - wide * 0.5, `${type}: a bullet flew ${t.toFixed(1)} metres`); const k = 9 / (9 - most), over = norm([p.x - o[0], Math.max(1, (top + 0.5 - o[1]) * k), p.z - o[2]]); assert.ok(stop(world, o, over, 12) > 9, `${type}: stopped above its top`);
      }
    }
    assert.ok(tried > 5, type);
  }
  let hills = 0; for (let i = 0; i < 3000; i++) { // over the open land, the same answer as the test for hills that the game already has
    const [a, b] = [spots[(i * 37) % spots.length], spots[(i * 91 + 5) % spots.length]], o: Vec3 = [a[0], world.ground(...a).h + 2, a[1]], e: Vec3 = [b[0], world.ground(...b).h + 1.2, b[1]], far = Math.hypot(...sub(e, o)); if (far > 120 || far < 10 || world.open(o, e)) continue;
    hills++; assert.ok(stop(world, o, norm(sub(e, o)), far) < far, "shot through a hill");
  }
  assert.ok(hills > 100);
});

// ---------- a player with a gun on the server ----------
const MEADOW = meadow(9), [X, H, Z] = MEADOW, P: Vec3 = [X, H + 0.9, Z];
/** A round with one player in a meadow. at: puts a zombie there, seen from the car. */
function range([X, H, Z] = MEADOW) {
  const yaw = 0, P: Vec3 = [X, H + 0.9, Z];
  const horde = new Horde(world, spots, 0, rng(5), { health: battlefield.health }), said: any[] = [], wire = pack(P, fromYaw(yaw), [0, 0, 0], 0, 0);
  const c: any = { id: 1, car: "buggy", kills: 0, p: P, q: fromYaw(yaw), v: [0, 0, 0], state: wire, ws: { OPEN: 1, readyState: 1, send: (m: string) => said.push(JSON.parse(m)) } };
  const room: any = { round: { phase: "play", mode: "battlefield", until: 1e9, mins: 5, frenzy: 0, host: 1 }, conns: new Map([[1, c]]), horde, crates: [], kept: new Map() }, o = joint(wire, CARS[0], MG);
  const put = (kind: typeof WALKER, x: number, z: number) => { const n = horde.add(kind, X + x, Z + z); n.until = 1e9; return n; };
  const aim = (n: { x: number; z: number; kind: typeof WALKER }, y = 1.15) => { const d = norm(sub([n.x, world.ground(n.x, n.z).h + y * n.kind.scale, n.z], o)); return [Math.atan2(d[0], d[2]), Math.asin(d[1])]; };
  let t = 1000; const fire = (at: number[], ms: number, more: { seen?: (now: number) => number; every?: number; loaded?: number } = {}) => { for (const end = t + ms; t < end; t += more.every ?? 50) shoot(room, c, wire, [...at, 1, 0, more.loaded ?? c.gun?.loaded ?? 100, c.gun?.spare ?? 400], more.seen?.(t) ?? t, t); };
  return { horde, said, c, room, put, aim, fire, now: () => t, wait: (ms: number) => { t += ms; }, o };
}
/** How many shots it takes to kill one. */
function shots(kind: typeof WALKER, y: number) { const g = range(), z = g.put(kind, 0, 12); for (let i = 0; i < 3000 && !g.c.kills; i++) g.fire(g.aim(z, y), 50); return { shots: g.c.gun.shots, kills: g.c.kills, hit: g.said.find((m) => m.t === "hit"), left: g.horde.list.length }; }

test("walkers need 8 bullets, 4 in the head, runners 6, and a giant more than one magazine", () => {
  const body = shots(WALKER, 1.15); assert.deepEqual([body.shots, body.kills, body.left], [8, 1, 0]); assert.ok(body.hit.kind === "walker" && body.hit.by === 1 && typeof body.hit.way === "number", "everyone hears about the kill, and which way the bullet flew");
  assert.equal(shots(WALKER, 1.66).shots, 4); assert.equal(shots(RUNNER, 1.15).shots, 6); const giant = shots(GIANT, 1.1); assert.equal(giant.shots, 120); assert.equal(giant.kills, 20);
});

test("a bullet stops at the first zombie, and does less damage from far away", () => {
  const g = range(), near = g.put(WALKER, 0, 10), far = g.put(WALKER, 0, 14); g.fire(g.aim(near), 50); assert.deepEqual([near.health, far.health], [175, 200]);
  for (let i = 0; i < 200000; i++) { // a free view of about 100 metres
    const at = spots[(i * 7) % spots.length], [x, z] = spots[(i * 13 + (i >> 9)) % spots.length], from: Vec3 = [at[0], world.ground(...at).h, at[1]]; let d = Math.hypot(x - at[0], z - at[1]); if (d < 92 || d > 105) continue;
    const e: Vec3 = [x, world.ground(x, z).h + 1.15, z], o: Vec3 = [from[0], from[1] + 2.3, from[2]]; if (stop(world, o, norm(sub(e, o)), d) < d - 0.1) continue;
    const r = range(from), n = r.put(WALKER, x - at[0], z - at[1]); d = Math.hypot(...sub(e, r.o)); r.fire(r.aim(n), 1500); if (n.health === 200) continue; const each = damageAt(MG, d); assert.ok(each < 22); assert.ok(Math.abs((200 - n.health) / each - Math.round((200 - n.health) / each)) < 0.12, `${200 - n.health} at ${d.toFixed(0)} metres`); return; }
  throw new Error("no free view of 90 metres");
});

test("a zombie on your own car can't be hit, one on a friend's car can", () => {
  const g = range(), z = g.put(WALKER, 0, 8); z.st = HOLD; z.car = 1; g.fire(g.aim(z, 1.5), 500); assert.equal(z.health, 200); z.car = 2; g.fire(g.aim(z, 1.5), 500); assert.ok(z.health < 100);
});

test("bullets hit where the player saw the zombie, and whoever is shot at comes to the shooter", () => {
  const g = range(), z = g.put(WALKER, 0, 15); z.trail = [[700, z.x, z.z, 0], [800, z.x, z.z, 0], [900, z.x + 3, z.z, 0], [1000, z.x + 6, z.z, DOWN]]; const seen = g.aim(z); z.x += 6;
  g.fire(seen, 50, { seen: () => 750 }); assert.equal(z.health, 175); assert.equal(z.prey, 1); const old = range(), y = old.put(WALKER, 0, 15); y.trail = [[900, y.x, y.z, 0], [1000, y.x + 6, y.z, 0]]; old.fire(seen, 50); assert.equal(y.health, 200, "not where it was long ago");
});

// ---------- cheating ----------
test("firing too fast, without bullets or while reloading does nothing", () => {
  const fast = range(), z = fast.put(GIANT, 0, 14); fast.fire(fast.aim(z), 3000, { every: 10 }); assert.ok(fast.c.gun.shots <= 31, `${fast.c.gun.shots} shots in 3 seconds with 100 messages a second`);
  const clock = range(); clock.fire([0, 0], 3000, { every: 10, seen: (now) => now + 5000 }); assert.ok(clock.c.gun.shots <= 31, "a clock that runs ahead doesn't help"); const back = range(); let k = 0; back.fire([0, 0], 3000, { every: 10, seen: () => 300 + k++ * 40 }); assert.ok(back.c.gun.shots <= 38, `${back.c.gun.shots}: one that starts late helps only once`);
  const empty = range(), w = empty.put(GIANT, 0, 14); empty.fire(empty.aim(w), 10100); const left = w.health; assert.equal(empty.c.gun.loaded, 0); empty.fire(empty.aim(w), 3800, { loaded: 100 }); assert.equal(w.health, left, "an empty magazine, whatever the browser says"); assert.equal(empty.c.gun.shots, 100);
  const last = empty.said.filter((m) => m.t === "gun").at(-1); assert.equal(last.loaded, 0, "and the browser hears the truth"); assert.ok(last.full > 0);
});

test("nobody can shoot through a hill or a house, whatever they claim", () => {
  let hills = 0; for (let i = 0; i < spots.length && hills < 12; i++) {
    const [x, z] = spots[i], d = Math.hypot(x - X, z - Z); if (d < 25 || d > 110) continue; const g = range(), n = g.put(GIANT, x - X, z - Z), way = g.aim(n, 1.1), open = (y: number, side: number) => stop(world, g.o, flight(g.aim(n, y)[0] + side, g.aim(n, y)[1], 0, 1), d) > d - 6; if ([0.2, 1.1, 2.1].some((y) => [-0.03, 0, 0.03].some((side) => open(y, side)))) continue; // not even past its edge
    hills++; g.fire(way, 1500); assert.equal(n.health, 3000, `through ${d.toFixed(0)} metres of island`);
  }
  assert.equal(hills, 12);
  const g = range(), z = g.put(WALKER, 0, 12); for (const bad of [undefined, null, 5, [], [0, 0, 1], [NaN, 0, 1, 0, 100, 400], ["0", 0, 1, 0, 100, 400], [0, 1e999, 1, 0, 100, 400]]) shoot(g.room, g.c, g.c.state, bad, 1000, 1000); assert.equal(g.c.gun, undefined, "nonsense is not even looked at"); assert.equal(z.health, 200);
  g.room.round.phase = "over"; g.fire(g.aim(z), 500); assert.equal(z.health, 200, "not after the round"); g.room.round = { ...g.room.round, phase: "play", mode: "normal" }; g.fire(g.aim(z), 500); assert.equal(z.health, 200, "and there are no guns in Normal");
});

// ---------- crates ----------
test("5 crates in risky places, far from each other, off the roads, where a car can get to", () => {
  const g = range(); arm(g.room); const list = g.room.crates as { x: number; z: number }[]; assert.equal(list.length, 5); assert.deepEqual(g.said.at(-1), { t: "crates", list: list.map(({ x, z }) => [x, z, 1]) });
  for (const c of list) {
    assert.ok(world.roadDist(c.x, c.z) > 17); assert.ok(world.ground(c.x, c.z).n[1] > 0.9); assert.ok(spots.filter(([x, z]) => Math.hypot(x - c.x, z - c.z) < 26).length > 40, "zombies hide all around");
    assert.ok(world.props.every((p) => Math.hypot(p.x - c.x, p.z - c.z) > 4)); for (const o of list) assert.ok(o === c || Math.hypot(o.x - c.x, o.z - c.z) > 80);
  }
});

test("a crate fills up the spare bullets, is gone for 45 seconds, and nobody wastes one", () => {
  const g = range(); arm(g.room); const [box] = g.room.crates, step = () => { shoot(g.room, g.c, g.c.state, [0, 0, 0, 0, g.c.gun?.loaded ?? 100, g.c.gun?.spare ?? 400], g.now(), g.now()); }; g.c.p = [box.x, world.ground(box.x, box.z).h + 0.9, box.z + 2];
  step(); assert.equal(box.back, 0, "a player with 400 spare bullets leaves it for the others"); g.c.gun.spare = 60; g.said.length = 0; step(); assert.equal(g.c.gun.spare, 400); assert.equal(g.c.gun.loaded, 100);
  assert.deepEqual(g.said.map((m) => m.t), ["crates", "gun"]); assert.equal(g.said[0].list[0][2], 0); assert.equal(g.said[1].spare, 400);
  g.c.gun.spare = 10; g.wait(44000); restock(g.room, g.now()); step(); assert.equal(g.c.gun.spare, 10); g.wait(1100); restock(g.room, g.now()); assert.equal(g.said.at(-1).list[0][2], 1); step(); assert.equal(g.c.gun.spare, 400);
  g.c.p = P; g.c.gun.spare = 0; g.wait(60000); restock(g.room, g.now()); step(); assert.equal(g.c.gun.spare, 0, "only for those who drive there");
});

// ---------- the keys ----------
test("with a gun R reloads and T brings the car back, in Normal R brings it back and T does nothing", () => {
  const press: Record<string, ((e: any) => void)[]> = {}, said: string[] = [], w = globalThis as any, before = w.addEventListener; let gun = false;
  w.addEventListener = (type: string, f: (e: any) => void) => (press[type] ??= []).push(f);
  try { new Controls({ playing: () => true, pressed: () => {}, mute: () => {}, respawn: () => said.push("back"), gun: () => gun, reload: () => said.push("reload") }); } finally { w.addEventListener = before; }
  const key = (code: string) => { said.length = 0; for (const type of ["keydown", "keyup"]) press[type].forEach((f) => f({ code, preventDefault() {} })); return said.join(); };
  assert.equal(key("KeyR"), "back"); assert.equal(key("KeyT"), ""); gun = true; assert.equal(key("KeyR"), "reload"); assert.equal(key("KeyT"), "back");
});
