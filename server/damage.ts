// What happens to the cars in modes in which they have health: damage, repair, wrecks and new cars. The numbers are in modes/ and zombies/, what the zombies do is in horde.ts.
// The browser only shows it. Nobody can heal by pressing T, or by leaving and coming back: only time, a crate or a new car does that.
import { modeInfo } from "../modes/list";
import { HX } from "../shared/car";
import { clamp, unrotate, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import type { Blow } from "./horde";
import { all, send, world, type Conn, type Room } from "./rooms";

/** left: how much health a car has. hitAt: when it last lost some. back: when its player gets a new one, or 0 while it drives. to: where the new one stands. The browser has been told, but has not put it there yet.
 *  sides: how much more the left side has lost than the right one. side: the one that was hit most, 1 left and -1 right, or 0. A badly damaged car pulls to it. */
export interface Body { left: number; hitAt: number; back: number; to?: { p: Vec3; yaw: number }; sides: number; side: number }

const TEST_DAMAGE = Number(process.env.ZC_DAMAGE) || 1; // cars break faster, for the tests
/** The rules for cars, but only while a round is played. */
const rules = (room: Room) => (room.round.phase === "play" ? modeInfo(room.round.mode).car : undefined);
const fresh = (health: number): Body => ({ left: health, hitAt: -1e12, back: 0, sides: 0, side: 0 });
const SWAP = 30; // the other side must have lost this much more before the car pulls to that one, so that it doesn't change all the time
/** This car is destroyed: it can't shoot, hit, take or lose anything. */
export const wrecked = (c: Conn) => !!c.body?.back;

/** What players see of a car's health: 0 for a wreck, otherwise 1 to 255. Nothing in modes without it, and between rounds. */
export function health(room: Room, { body }: Conn): number | undefined {
  const R = rules(room); if (R) return !body ? 255 : body.back ? 0 : Math.max(1, Math.min(255, Math.ceil((body.left / R.health) * 255)));
}

/** Everything that hurt cars a moment ago. */
export function suffer(room: Room, blows: Blow[], now: number) {
  const R = rules(room); if (!R) return;
  for (const { car, damage, x, z, shove } of blows) {
    const c = room.conns.get(car); if (!c || wrecked(c)) continue;
    const b = (c.body ??= fresh(R.health)); b.left -= damage * TEST_DAMAGE; b.hitAt = now;
    b.sides += damage * clamp(unrotate(c.q, [x - c.p[0], 0, z - c.p[2]])[0] / HX, -1, 1); if (Math.abs(b.sides) > (b.side ? SWAP : 0)) b.side = Math.sign(b.sides);
    if (shove) { const dx = c.p[0] - x, dz = c.p[2] - z, l = Math.hypot(dx, dz) || 1; send(c.ws, { t: "shove", v: [+((dx / l) * shove).toFixed(2), +((dz / l) * shove).toFixed(2)] }); }
    if (b.left > 0) continue;
    b.left = 0; b.back = now + R.back.wait * 1000; c.deaths++; room.horde?.forget(c.id, now);
    all(room, { t: "wreck", id: c.id, deaths: c.deaths, back: b.back });
  }
}

/** 20 times a second: cars repair themselves slowly, and whoever has waited long enough gets a new one. */
export function mend(room: Room, now: number, dt: number) {
  const R = rules(room); if (!R) return; const most = R.health * R.repair.to;
  for (const c of room.conns.values()) {
    const b = (c.body ??= fresh(R.health));
    if (b.back) { if (now >= b.back && !b.to) { b.to = place(world, room.horde?.list ?? [], [...room.conns.values()].filter((o) => o !== c && o.state && !wrecked(o)).map((o) => o.p)); send(c.ws, { t: "born", ...b.to }); } }
    else if (b.left < most && now - b.hitAt >= R.repair.wait * 1000) b.left = Math.min(most, b.left + R.repair.speed * dt);
  }
}
/** A crate. False if the car needs nothing. */
export function patch(room: Room, { body: b }: Conn) {
  const R = rules(room); if (!R || !b || b.back || b.left >= R.health) return false;
  b.left = Math.min(R.health, b.left + R.crate); return true;
}

/** Where a destroyed player may put the new car: only there. Undefined while there is none yet. */
export const newPlace = (c: Conn) => (wrecked(c) ? c.body!.to?.p : undefined);
/** The new car stands there: full health, a full magazine, and a moment in which nothing can hurt it. */
export function revive(room: Room, c: Conn, now: number) {
  const R = rules(room); if (!R) return;
  c.body = fresh(R.health); c.shield = c.safeUntil = now + R.back.safe * 1000;
  if (c.gun) { c.gun.fill(); send(c.ws, { t: "gun", ...c.gun.state() }); }
}

const FREE = 55, APART = 45, TRIES = 90; // metres to the next zombie and to the next player, and how many places are looked at
/** A place on a road, away from zombies and other players. If there is none that is far enough from both, the best one. */
export function place(world: World, zombies: { x: number; z: number }[], cars: Vec3[], rand: () => number = Math.random): { p: Vec3; yaw: number } {
  let best = world.roads[0], most = -1;
  for (let i = 0; i < TRIES && most < 2; i++) {
    const r = world.roads[Math.floor(rand() * world.roads.length)], g = world.ground(r.x, r.z); if (g.h < 1 || g.n[1] < 0.95) continue;
    let near = FREE, next = APART; for (const z of zombies) near = Math.min(near, Math.hypot(z.x - r.x, z.z - r.z)); for (const c of cars) next = Math.min(next, Math.hypot(c[0] - r.x, c[2] - r.z));
    const good = near / FREE + next / APART; if (good > most) { most = good; best = r; }
  }
  const s = rand() < 0.5 ? -1 : 1; return { p: [best.x, world.ground(best.x, best.z).h + 1.1, best.z], yaw: Math.atan2(best.dx * s, best.dz * s) };
}
