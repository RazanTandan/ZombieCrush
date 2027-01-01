// The guns of the players: every shot, what it hits, and the ammo crates. The browser only says where the player aims, and that the button is held down.
// Everything else is decided here: how fast the gun fires, the magazine, reloading, what a bullet hits, the damage and the kill.
import { carInfo } from "../cars/list";
import { modeInfo, MODES } from "../modes/list";
import { stop } from "../shared/bullets";
import { damageAt, flight, Gun, joint, shaking, spread } from "../shared/gun";
import type { GunView, Wire } from "../shared/protocol";
import { weaponInfo } from "../weapons/list";
import { crateAt, cratePlaces } from "./crates";
import { patch, wrecked } from "./damage";
import { all, send, world, type Conn, type Room } from "./rooms";
import { kill, moment, spots } from "./rounds";

/** Where the crates of each mode stand, the same in every round. Worked out when the server starts: on a slow one the first round would stand still for a moment. */
const places = new Map(MODES.flatMap(({ id, gun }) => (gun ? [[id, cratePlaces(world, spots, gun.crates)] as const] : [])));
/** Puts out the crates of a new round, and gives everyone a full gun. */
export function arm(room: Room) {
  for (const c of room.conns.values()) c.gun = c.aim = undefined;
  const found = places.get(room.round.mode); if (!found) return;
  room.crates = found.map(([x, z]) => ({ x, z, back: 0 })); all(room, crates(room));
}
export const crates = (room: Room) => ({ t: "crates" as const, list: room.crates.map(({ x, z, back }): [number, number, 0 | 1] => [x, z, back ? 0 : 1]) });
/** Crates that were taken come back. */
export function restock(room: Room, now: number) {
  const due = room.crates.filter((c) => c.back && now >= c.back); if (!due.length) return;
  for (const c of due) c.back = 0; all(room, crates(room));
}

/** What friends see of a player's gun, together with the car. Nothing in modes without guns, and between rounds. */
export function shown(room: Room, { gun, aim }: Conn): GunView | undefined {
  if (gun && aim && room.round.phase === "play") return [Math.round(aim[0] * 1000), Math.round(aim[1] * 1000), gun.shots, gun.full ? 1 : 0];
}

/**
 * One step of a player's gun, together with a position that checks.ts has accepted. was: the position before. seen: the moment that was on the player's screen.
 * m: [which way the player aims, how high, fires, wants to reload, and how many bullets the player's screen shows: loaded and spare].
 */
export function shoot(room: Room, c: Conn, was: Wire | undefined, m: unknown, seen: unknown, now: number) {
  const rules = modeInfo(room.round.mode).gun; if (!rules || room.round.phase !== "play" || !room.horde || wrecked(c)) return;
  if (!Array.isArray(m) || m.length !== 6 || !m.every((v) => typeof v === "number" && Number.isFinite(v))) return;
  const info = weaponInfo(rules.weapon), gun = (c.gun ??= new Gun(info)), [yaw, pitch, fire, reload, loaded, spare] = m as number[], at = moment(seen, now), box = crateAt(room.crates, c.p, now);
  const up = Math.max(-1.5, Math.min(1.5, pitch)); c.aim = [Math.atan2(Math.sin(yaw), Math.cos(yaw)), up];
  if (gun.step(at, fire === 1, reload === 1)) {
    const o = joint(c.state!, carInfo(c.car), info), d = flight(yaw, up, spread(info, gun.heat, shaking(info, was, c.state!)), gun.shots);
    const hit = room.horde.target(o, d, stop(world, o, d, info.range), at, c.id);
    if (hit) { hit.z.prey ||= c.id; if (room.horde.wound(hit.z, damageAt(info, hit.t), hit.part, now, c.id)) { const { id, kind, hurt } = hit.z; room.horde.remove(hit.z); kill(room, c, { z: id, kind, worth: kind.worth, hurt }, Math.round(c.aim[0] * 100) / 100); } } // whoever is shot at comes to the shooter
  }
  const wrong = gun.loaded !== loaded || gun.spare !== spare, full = !!box && gun.refill(), better = !!box && patch(room, c); // wrong: the screen shows something else, for example after coming back into the round
  if (box && (full || better)) { box.back = now + rules.back * 1000; all(room, crates(room)); }
  if (wrong || full) send(c.ws, { t: "gun", ...gun.state(), at: Number(seen) || 0 });
}
