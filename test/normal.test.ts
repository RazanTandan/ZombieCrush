// Normal mode has to stay exactly as it was before there were other modes. This test plays it with fixed random numbers and compares the result with
// one recorded on 31 December 2026 from the game as it was then: how many zombies, where each one goes, who grabs whom, every hit and every point.
// If it fails and you did not want to change Normal mode, your change reaches too far. If the owner wants the change, copy the new values it prints into this file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Controls } from "../client/controls";
import { hidingSpots, Horde } from "../server/horde";
import { hunt, score } from "../server/rounds";
import { fromYaw, rng, type Vec3 } from "../shared/math";
import { pack, packSnap, unpackSnap, type Snap } from "../shared/protocol";
import { World } from "../shared/world";
import { DOWN, HOLD, impact } from "../shared/zombies";
import { ZOMBIES } from "../zombies/list";

// Only the zombies and objects there were then, so that something new in zombies/ or objects/ changes nothing here.
ZOMBIES.splice(3);
const world = new World(), extra = world.props.splice(520), grid = (world as any).grid as Map<number, { x: number; z: number }[]>;
for (const [k, list] of grid) grid.set(k, list.filter((c) => !extra.some((p) => p.x === c.x && p.z === c.z)));

const round = (until: number) => ({ phase: "play", until, mins: 5, frenzy: 60000, host: 1, mode: "normal" });
/** A player with a car that a script drives, and a connection that writes down what the server says. */
const driver = (id: number, said: string[]) => ({ id, p: [0, 0, 0] as Vec3, q: fromYaw(0), v: [0, 0, 0] as Vec3, speed: 0, swerve: 0, safeUntil: 3000, kills: 0, state: [], ws: { OPEN: 1, readyState: 1, send: (m: string) => { if (id === 1) said.push(m); } } });

test("the number of zombies is the same as always", () => {
  const got = [1, 2, 3, 4, 5, 6].flatMap((n) => [100000, 59000].map((left) => {
    let seen = ""; const horde = { arrived: [], tick: (_now: number, _dt: number, _cars: object[], target: number, frenzy: boolean) => { seen = `${target}${frenzy ? " wild" : ""}`; } };
    hunt({ horde, round: round(left), conns: new Map() } as any, Array.from({ length: n }, (_, i) => driver(i + 1, [])) as any, 0, 0.05); return seen;
  }));
  assert.deepEqual(got, ["40", "60 wild", "46", "69 wild", "52", "78 wild", "58", "87 wild", "64", "96 wild", "70", "105 wild"]);
});

test("one hit still crushes at the same speeds", () => {
  const speeds = [2.9, 3, 6.9, 7, 9.9, 10, 16.9, 17], at = (down: boolean) => ZOMBIES.map((k) => `${k.id} ${k.worth}: ${speeds.map((v) => (impact(k, down, v) ?? "-")[0]).join("")}`);
  assert.deepEqual(at(false), ["walker 1: -kkkkccc", "runner 1: -kkkkccc", "giant 20: ---kkkkc"]);
  assert.deepEqual(at(true), ["walker 1: -kkkkccc", "runner 1: -kkkkccc", "giant 20: ---kkccc"]);
});

test("two minutes with six cars go exactly as before", () => {
  const LONG = 120000, said: string[] = [], cars = [15, 19, 12, 4, 5, 9].map((want, i) => ({ ...driver(i + 1, said), slow: want, want, yaw: 0, grabbed: 0 }));
  const horde = new Horde(world, hidingSpots(world), 0, rng(2026)), room = { horde, round: round(LONG), conns: new Map(cars.map((c) => [c.id, c])) } as any, all = createHash("sha1");
  cars.forEach((c, i) => { const r = world.roads[i * 90 + 20]; c.p = [r.x, world.ground(r.x, r.z).h + 0.9, r.z]; });
  let held = 0, down = 0, most = 0;
  for (let now = 50; now <= LONG; now += 50) {
    for (const c of cars) { // everyone drives straight at the nearest zombie that is not on a car, and faster for a while after being held for three seconds
      c.grabbed = horde.weight(c.id) ? c.grabbed + 1 : Math.max(0, c.grabbed - 1); c.want = c.grabbed > 60 ? 14 : c.slow;
      let best = 1e9, x = 0, z = 0; for (const o of horde.list) { const d = Math.hypot(o.x - c.p[0], o.z - c.p[2]); if (o.st !== HOLD && d < best && d > 3) { best = d; x = o.x; z = o.z; } }
      const e = Math.atan2(x - c.p[0], z - c.p[2]) - c.yaw, turn = Math.max(-0.12, Math.min(0.12, Math.atan2(Math.sin(e), Math.cos(e)))), from = c.p; c.yaw += turn;
      const nx = c.p[0] + Math.sin(c.yaw) * c.want * 0.05, nz = c.p[2] + Math.cos(c.yaw) * c.want * 0.05, dry = world.ground(nx, nz).h > 0.5;
      c.p = dry ? [nx, world.ground(nx, nz).h + 0.9, nz] : c.p; c.q = fromYaw(c.yaw); c.v = [Math.sin(c.yaw) * c.want, 0, Math.cos(c.yaw) * c.want]; c.speed = c.want; c.swerve = Math.abs(turn) * 20 * c.want;
      score(room, c as any, from, now - 260, now);
    }
    hunt(room, cars as any, now, 0.05);
    held = Math.max(held, horde.list.filter((o) => o.st === HOLD).length); down += horde.list.filter((o) => o.st === DOWN).length; most = Math.max(most, horde.list.length);
    all.update(JSON.stringify(horde.wire([0, 0, 0]))); if (now % 1000 === 0) all.update(JSON.stringify(horde.list.map((o) => [o.id, o.kind.id, o.x.toFixed(3), o.z.toFixed(3), o.grip.toFixed(3)])));
  }
  all.update(said.join("\n"));
  const got = { kills: cars.map((c) => c.kills).join(" "), said: said.length, held, down, most, all: all.digest("hex").slice(0, 16) };
  assert.deepEqual(got, { kills: "10 37 12 0 7 0", said: 67, held: 6, down: 4606, most: 106, all: "9e97f458c1112f45" });
});

test("the small messages say exactly what the text said before, in every moment of a round", () => {
  const horde = new Horde(world, hidingSpots(world), 0, rng(7)), R = rng(8); let text = 0, bytes = 0, held = 0, n = 0;
  const cars = Array.from({ length: 6 }, (_, i) => { const r = world.roads[i * 90 + 20]; return { ...driver(i + 1, []), p: [r.x, world.ground(r.x, r.z).h + 0.9, r.z] as Vec3, safeUntil: 0 }; }), room = { horde, round: round(60000), conns: new Map(cars.map((c) => [c.id, c])) } as any;
  for (let now = 50; now <= 60000; now += 50) {
    if (now % 5000 === 0) for (const c of cars) { const z = horde.list[Math.floor(R() * horde.list.length)]; c.p = [z.x + 2, world.ground(z.x, z.z).h + 0.9, z.z]; c.q = fromYaw(R() * 6); } // they stop next to somebody
    hunt(room, cars as any, now, 0.05); if (now % 500) continue;
    const all = cars.map((c): Snap["cars"][number] => [c.id, pack(c.p, c.q, [R() * 60 - 30, R() - 0.5, R() * 60 - 30], R() - 0.5, R())]);
    for (const c of cars) { const m: Snap = { t: "snap", at: 1.7e12 + now, cars: all, z: horde.wire(c.p) }, was = JSON.stringify(m), b = packSnap(m); assert.equal(JSON.stringify(unpackSnap(b.slice().buffer as ArrayBuffer)), was); text += was.length; bytes += b.length; n++; }
    held += horde.list.filter((z) => z.st === HOLD).length;
  }
  console.log({ messages: n, held, text: Math.round(text / n), bytes: Math.round(bytes / n) }); assert.ok(held > 50); assert.ok(bytes < text * 0.35);
});

test("the keys do the same as always", () => {
  const on: Record<string, (e: any) => void> = {}, real = globalThis.addEventListener, did: string[] = []; (globalThis as any).HTMLInputElement ??= class {};
  (globalThis as any).addEventListener = (type: string, f: (e: any) => void) => { on[type] = f; };
  const c = new Controls({ playing: () => true, pressed: () => {}, mute: () => did.push("mute"), respawn: () => did.push("respawn") }); (globalThis as any).addEventListener = real;
  const press = (code: string) => on.keydown({ code, preventDefault() {}, target: null });
  assert.deepEqual(["KeyW", "ArrowUp", "KeyS", "ArrowDown", "KeyA", "ArrowLeft", "KeyD", "ArrowRight", "Space", "KeyC", "KeyR", "KeyT", "KeyM"].map((k) => { press(k); const { throttle, steer, handbrake } = c.input(), s = `${k} ${throttle} ${steer} ${handbrake}${c.held("KeyC") ? " back" : ""}`; on.keyup({ code: k }); return s; }),
    ["KeyW 1 0 false", "ArrowUp 1 0 false", "KeyS -1 0 false", "ArrowDown -1 0 false", "KeyA 0 1 false", "ArrowLeft 0 1 false", "KeyD 0 -1 false", "ArrowRight 0 -1 false", "Space 0 0 true", "KeyC 0 0 false back", "KeyR 0 0 false", "KeyT 0 0 false", "KeyM 0 0 false"]);
  assert.deepEqual(did, ["respawn", "mute"]);
});
