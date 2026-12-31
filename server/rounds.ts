// Rounds: the choice of the host, the countdown, the timer, the kills and the winner. The rules of each mode are in modes/. What zombies do is in horde.ts.
import { modeInfo, MODES } from "../modes/list";
import { LENGTHS } from "../shared/protocol";
import type { Vec3 } from "../shared/math";
import { hidingSpots, Horde } from "./horde";
import { all, list, tellRound, world, type Conn, type Room } from "./rooms";

const COUNTDOWN = 3500, TEST_SECONDS = Number(process.env.ZC_ROUND_SECONDS) || 0, TEST_ZOMBIES = Number(process.env.ZC_ZOMBIES) || 1; // short, crowded rounds for the tests
const spots = hidingSpots(world);

/** What the next round will be. Only the host decides, and only between rounds. Says no by returning false. */
export function choose(room: Room, by: Conn, mode: unknown, mins: number) {
  const { round } = room, known = mode === undefined || MODES.some((m) => m.id === mode); // no mode: a browser with an older version of the game
  if (by.id !== round.host || !known || !LENGTHS.includes(mins) || (round.phase !== "lobby" && round.phase !== "over")) return false;
  room.round = { ...round, mode: (mode as string) ?? round.mode, mins }; return true;
}
/** The host wants to start, or wants a rematch. */
export function start(room: Room, by: Conn, mode: unknown, mins: number) {
  if (!choose(room, by, mode, mins)) return;
  const now = Date.now();
  room.round = { ...room.round, phase: "countdown", until: now + COUNTDOWN, frenzy: 0, results: undefined };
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
    room.horde = new Horde(world, spots, now, Math.random, modeInfo(r.mode).attacks);
    for (const c of room.conns.values()) c.safeUntil = now + 3000;
    tellRound(room);
  } else if (r.phase === "play" && now >= r.until) {
    const results = list(room).sort((a, b) => b.kills - a.kills).map(({ id, name, color, kills }) => ({ id, name, color, kills }));
    room.round = { ...r, phase: "over", results }; room.horde = undefined; room.kept.clear();
    tellRound(room);
  }
}
/** Moves the zombies on by dt seconds. How many there are is up to the mode. */
export function hunt(room: Room, drivers: Conn[], now: number, dt: number) {
  const { horde, round } = room, mode = modeInfo(round.mode); if (!horde || !drivers.length) return;
  if (mode.huge) { if (room.tick % 2) return; dt = Math.min(0.2, (now - room.hunted) / 1000); room.hunted = now; } // in the same ticks in which players hear about them
  const frenzy = round.until - now < round.frenzy, target = mode.zombies(drivers.length, frenzy) * TEST_ZOMBIES;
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
