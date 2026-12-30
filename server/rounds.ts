// Rounds: the countdown, the timer, how many zombies there are, the kills and the winner. What zombies do is in horde.ts.
import { LENGTHS } from "../shared/protocol";
import type { Vec3 } from "../shared/math";
import { hidingSpots, Horde } from "./horde";
import { all, list, tellRound, world, type Conn, type Room } from "./rooms";

const COUNTDOWN = 3500, TEST_SECONDS = Number(process.env.ZC_ROUND_SECONDS) || 0, TEST_ZOMBIES = Number(process.env.ZC_ZOMBIES) || 1; // short, crowded rounds for the tests
const spots = hidingSpots(world);

/** The host wants to start, or wants a rematch. */
export function start(room: Room, by: Conn, mins: number) {
  if (by.id !== room.round.host || !LENGTHS.includes(mins) || (room.round.phase !== "lobby" && room.round.phase !== "over")) return;
  const now = Date.now();
  room.round = { ...room.round, phase: "countdown", until: now + COUNTDOWN, mins, frenzy: 0, results: undefined };
  room.kept.clear(); room.horde = undefined;
  for (const c of room.conns.values()) { c.kills = 0; c.freeReset = true; }
  all(room, { t: "players", players: list(room) }); tellRound(room);
}
/** Moves the round on when its time is up. */
export function advance(room: Room, now: number) {
  const r = room.round;
  if (r.phase === "countdown" && now >= r.until) {
    const length = TEST_SECONDS ? TEST_SECONDS * 1000 : r.mins * 60000;
    room.round = { ...r, phase: "play", until: now + length, frenzy: Math.min(60000, length / 3) };
    room.horde = new Horde(world, spots, now);
    for (const c of room.conns.values()) c.safeUntil = now + 3000;
    tellRound(room);
  } else if (r.phase === "play" && now >= r.until) {
    const results = list(room).sort((a, b) => b.kills - a.kills).map(({ id, name, color, kills }) => ({ id, name, color, kills }));
    room.round = { ...r, phase: "over", results }; room.horde = undefined; room.kept.clear();
    tellRound(room);
  }
}
/** Moves the zombies on by dt seconds. More players get more zombies, and in the wild last part there are half as many again. */
export function hunt(room: Room, drivers: Conn[], now: number, dt: number) {
  const { horde, round } = room; if (!horde || !drivers.length) return;
  const frenzy = round.until - now < round.frenzy, target = (34 + 6 * drivers.length) * (frenzy ? 1.5 : 1) * TEST_ZOMBIES;
  horde.tick(now, dt, drivers, target, frenzy);
  for (const kind of horde.arrived) all(room, { t: "rare", kind: kind.id });
}
/** Counts the zombies that a car has run over on its way from the last position. seen: the moment that was on the player's screen. */
export function score(room: Room, c: Conn, from: Vec3, seen: unknown, now: number) {
  if (room.round.phase !== "play" || !room.horde) return;
  const at = typeof seen === "number" && Number.isFinite(seen) ? Math.min(now, Math.max(now - 700, seen)) : now;
  for (const h of room.horde.strike(c, from, at, now)) {
    c.kills += h.worth;
    all(room, { t: "hit", z: h.z, kind: h.kind.id, by: c.id, kills: c.kills });
  }
}
