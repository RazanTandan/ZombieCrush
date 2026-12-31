// Playing together in Battlefield: who gets the kill, who gets an assist, and what friends see of a gun. Without a network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FriendGuns, type Friend } from "../client/friendguns";
import { Remote } from "../client/remote";
import { Shots } from "../client/shots";
import battlefield from "../modes/battlefield";
import { shoot, shown } from "../server/guns";
import { hidingSpots, Horde, type Zombie } from "../server/horde";
import { advance, kill, score } from "../server/rounds";
import { fromYaw, rng, type Vec3 } from "../shared/math";
import { pack, VERSION } from "../shared/protocol";
import { World } from "../shared/world";
import { HOLD } from "../shared/zombies";
import { weaponInfo } from "../weapons/list";
import { zombieInfo } from "../zombies/list";

const MG = weaponInfo("machinegun"), world = new World(), spots = hidingSpots(world), [WALKER, GIANT] = ["walker", "giant"].map(zombieInfo);

// ---------- kills and assists ----------
/** A round with three players who stand somewhere. fight: [player, damage] one after the other, until the zombie is dead. */
function room(mode = "battlefield") {
  const said: any[] = [], horde = new Horde(world, spots, 0, rng(5), mode === "battlefield" ? { health: battlefield.health } : {}), player = (id: number): any => ({ id, name: "P" + id, color: id, car: "buggy", slot: id, key: "key-of-player-" + id, kills: 0, assists: 0, p: [0, 5, 0], q: fromYaw(0), v: [0, 0, 0], speed: 0, state: pack([0, 5, 0], fromYaw(0), [0, 0, 0], 0, 0), ws: { OPEN: 1, readyState: 1, terminate() {}, send: (m: string) => { if (id === 1) said.push(JSON.parse(m)); } } });
  const r: any = { round: { phase: "play", mode, until: 1e15, mins: 5, frenzy: 0, host: 1 }, conns: new Map([1, 2, 3].map((id) => [id, player(id)])), horde, crates: [], kept: new Map(), last: 0, tick: 0 };
  const fight = (z: Zombie, hits: [number, number][]) => { for (const [id, n] of hits) if (horde.wound(z, n, "body", 1000, id)) { horde.remove(z); kill(r, r.conns.get(id), { z: z.id, kind: z.kind, worth: z.kind.worth, hurt: z.hurt }, 1); } };
  return { r, said, horde, fight, points: () => [1, 2, 3].map((id) => { const c = r.conns.get(id); return c ? `${c.kills}+${c.assists}` : "-"; }).join(" "), hit: () => said.filter((m) => m.t === "hit").at(-1) };
}

test("the most damage gets the kill, whoever fired the last bullet, and the others who helped get an assist", () => {
  const g = room(); g.fight(g.horde.add(WALKER, 0, 0), [[1, 120], [2, 50], [3, 30]]); assert.equal(g.points(), "1+0 0+1 0+1");
  assert.deepEqual(g.hit(), { t: "hit", z: 1, kind: "walker", by: 1, kills: 1, way: 1, last: 3, help: [[2, 1], [3, 1]] });
  g.fight(g.horde.add(WALKER, 0, 0), [[2, 200]]); assert.equal(g.points(), "1+0 1+1 0+1", "alone: no assists"); assert.deepEqual(Object.keys(g.hit()), ["t", "z", "kind", "by", "kills", "way"], "and nothing extra is sent");
  g.fight(g.horde.add(WALKER, 0, 0), [[1, 100], [2, 100]]); assert.equal(g.points(), "1+1 2+1 0+1", "just as much: the last one");
});
test("damage that a zombie doesn't have any more counts for nobody", () => {
  const g = room(); g.fight(g.horde.add(WALKER, 0, 0), [[1, 110], [2, 200]]); assert.equal(g.points(), "1+0 0+1 0+0", "200 for the last 90");
});
test("a giant is worth 20 for one player and an assist for everyone else, and head shots and ramming count as they hurt", () => {
  const g = room(), z = g.horde.add(GIANT, 0, 0); g.fight(z, [[1, 1400], [3, 1500], [2, 100]]); assert.equal(g.points(), "0+1 0+1 20+0");
  const w = g.horde.add(WALKER, 0, 0); g.horde.wound(w, 25, "head", 1000, 1); g.horde.wound(w, 45, "body", 1000, 2); g.fight(w, [[3, 105]]); assert.equal(g.points(), "0+2 0+2 21+0"); assert.deepEqual([...w.hurt!], [[1, 50], [2, 45], [3, 105]]);
});
test("the damage of a car counts too", () => {
  const g = room(), P: Vec3 = [spots[0][0], world.ground(...spots[0]).h + 0.9, spots[0][1]], z = g.horde.add(WALKER, P[0], P[2]), c = g.r.conns.get(2); z.trail = [[1000, z.x, z.z, 0]]; g.horde.wound(z, 150, "body", 900, 1);
  Object.assign(c, { p: P, v: [0, 0, 10], speed: 10 }); score(g.r, c, [P[0], P[1], P[2] - 1], 1000, 1000); assert.equal(g.points(), "1+0 0+1 0+0"); assert.equal(g.hit().last, 2); assert.equal(g.hit().way, undefined);
});
test("in Normal the hit gets the kill, and there are no assists", () => {
  const g = room("normal"), z = g.horde.add(WALKER, 0, 0); kill(g.r, g.r.conns.get(2), { z: z.id, kind: WALKER, worth: 1, hurt: new Map([[1, 500], [2, 1]]) }); assert.equal(g.points(), "0+0 1+0 0+0"); assert.deepEqual(g.hit(), { t: "hit", z: 1, kind: "walker", by: 2, kills: 1 });
});
test("whoever drops out gets nothing while away, and has their damage back after coming back", async () => {
  const { drop, join, rooms } = await import("../server/rooms"), g = room(), key = "key-of-player-1", ws: any = { OPEN: 1, readyState: 1, send() {}, terminate() {} }, back = (): any => join(ws, { t: "join", v: VERSION, code: "TEST", name: "P1", key })!.me; for (let i = 0; i < 3; i++) join(ws, { t: "create", v: VERSION }); rooms.set("TEST", Object.assign(g.r, { code: "TEST" }));
  const one = g.r.conns.get(1); one.kills = 7; one.assists = 4; const a = g.horde.add(WALKER, 0, 0), b = g.horde.add(WALKER, 9, 9); g.horde.wound(a, 150, "body", 1000, 1); g.horde.wound(b, 150, "body", 1000, 1); drop(g.r, one);
  g.fight(a, [[2, 50]]); assert.equal(g.points(), "- 1+0 0+0"); const again = back(); assert.notEqual(again.id, 1); assert.deepEqual([again.kills, again.assists], [7, 4]);
  g.fight(b, [[2, 50]]); assert.deepEqual([again.kills, again.assists], [8, 4]); assert.equal(g.points(), "- 1+1 0+0"); rooms.delete("TEST");
});
test("the winner screen gets kills and assists, the most kills first, and between equal ones the most assists", () => {
  const g = room(), set = (id: number, kills: number, assists: number) => Object.assign(g.r.conns.get(id), { kills, assists }); set(1, 5, 0); set(2, 9, 1); set(3, 5, 6); g.r.round.until = 0; advance(g.r, 1);
  assert.deepEqual(g.r.round.results.map((p: any) => [p.id, p.kills, p.assists]), [[2, 9, 1], [3, 5, 6], [1, 5, 0]]);
});

// ---------- friends' guns ----------
test("the server passes on where a gun aims, how many shots it has fired, and that it reloads", () => {
  const g = room(), c = g.r.conns.get(2), fire = (yaw: number, t: number, on = 1, reload = 0) => shoot(g.r, c, c.state, [yaw, -0.1, on, reload, c.gun?.loaded ?? 100, c.gun?.spare ?? 400], t, t); assert.equal(shown(g.r, c), undefined, "nothing before the first message");
  fire(1.2345, 1000); assert.deepEqual(shown(g.r, c), [1235, -100, 1, 0]); for (let t = 1050; t < 2000; t += 50) fire(1.2345, t); assert.equal(shown(g.r, c)![2], 10);
  fire(400 * Math.PI + 1, 2000, 0, 1); assert.deepEqual(shown(g.r, c), [1000, -100, 10, 1]); g.r.round.phase = "over"; assert.equal(shown(g.r, c), undefined, "nothing between rounds");
});
test("a friend's gun turns smoothly the short way round, together with the car", () => {
  const r = new Remote(), s = pack([0, 5, 0], fromYaw(0), [0, 0, 0], 0, 0), at = (t: number) => r.aim(t + 110)!; r.push(1000, s, [3100, 0, 4, 0]); r.push(1050, s, [-3100, 200, 5, 1]);
  assert.equal(at(1000).yaw, 3.1); assert.ok(Math.abs(Math.cos(at(1025).yaw) + 1) < 0.001, "past the back, not once around the front"); assert.ok(Math.abs(at(1025).pitch - 0.1) < 1e-9); assert.deepEqual([at(1049).shots, at(1050).shots, at(1049).reloading, at(1050).reloading], [4, 5, false, true]);
  const none = new Remote(); none.push(1000, s); assert.equal(none.aim(2000), null, "nothing in Normal");
});

/** A friend's gun on my screen, with everything that it shows written down. */
function screen() {
  const seen: { shots: any[]; bleeds: number; strikes: number; struck: any[]; ways: Vec3[]; reload: number[] } = { shots: [], bleeds: 0, strikes: 0, struck: [], ways: [], reload: [] }, dead = new Set<number>();
  const shots = new Shots(world, { shot: (...a: any[]) => { seen.shots.push(a); } } as any, { bleed: () => { seen.bleeds++; }, strike: () => { seen.strikes++; }, splash() {} } as any, { hidden: (id) => dead.has(id), struck: (...a: any[]) => { seen.struck.push(a); } });
  const guns = new FriendGuns(shots, { draw: (_list: any, _gun: any, a: any) => { seen.ways.push(a.way); seen.reload.push(a.reload ?? -1); } } as any), P: Vec3 = [spots[0][0], world.ground(...spots[0]).h + 0.9, spots[0][1]];
  const draw = (now: number, aim: Friend["aim"], zombies: any[] = [], eye = P) => guns.draw([], [{ id: 2, type: "buggy", p: P, q: fromYaw(0), v: [0, 0, 0], aim }], MG, zombies, (id) => (id === 3 ? { p: [P[0], P[1], P[2] + 8], q: fromYaw(0) } : null), eye, now, 0.016);
  return { seen, dead, P, draw };
}
test("every shot of a friend shows once, with a tracer for every fourth, and none from before I came", () => {
  const { seen, draw } = screen(), aim = (shots: number) => ({ yaw: 0, pitch: 0.3, shots, reloading: false }); draw(1000, aim(40)); assert.equal(seen.shots.length, 0);
  for (let n = 41, t = 1100; n <= 60; n++, t += 100) { draw(t, aim(n)); draw(t + 16, aim(n)); } assert.equal(seen.shots.length, 20); assert.equal(seen.shots.filter((a) => a[5]).length, 5);
  draw(9000, aim(90)); assert.equal(seen.shots.length, 23, "after a gap in the connection only the last few"); draw(9100, aim(2)); draw(9200, aim(3)); assert.equal(seen.shots.length, 24, "a new round starts to count again"); draw(9300, null); assert.ok(seen.ways.at(-1)![2] > 0.9, "looks ahead between rounds");
  const far = screen(); far.draw(1000, aim(1), [], [far.P[0] + 300, 5, far.P[2]]); far.draw(1100, aim(2), [], [far.P[0] + 300, 5, far.P[2]]); assert.equal(far.seen.shots.length, 0, "too far away to see");
});
test("a friend's bullets hit zombies on my screen, also those on somebody else's car, but not those on their own", () => {
  const { seen, dead, P, draw } = screen(), z = { id: 9, kind: WALKER, st: 0, x: P[0], z: P[2] + 8, yaw: 0, car: 0, spot: 0, speed: 0, health: 1, limp: false }, h = world.ground(z.x, z.z).h + 1.1 - (P[1] + 1.03 + MG.height); let n = 1, t = 1000;
  const fire = (o: object) => { const was = seen.bleeds; for (let i = 0; i < 4; i++) draw((t += 300), { yaw: 0, pitch: Math.atan2(h, 8.3), shots: n++, reloading: false }, [{ ...z, ...o }]); return seen.bleeds - was; };
  fire({}); assert.ok(fire({}) >= 3); assert.equal(fire({ st: HOLD, car: 2 }), 0); dead.add(9); assert.equal(fire({}), 0, "already dead on this screen");
});
test("a friend's gun shows how far the reloading is", () => {
  const { seen, draw } = screen(), aim = (reloading: boolean) => ({ yaw: 0, pitch: 0, shots: 5, reloading }); draw(1000, aim(false)); draw(2000, aim(true)); draw(4000, aim(true)); draw(5900, aim(true)); draw(6100, aim(false)); assert.deepEqual(seen.reload.map((v) => +v.toFixed(3)), [-1, 0, 0.5, 0.975, -1]);
});
