// Rounds: the choice of the host, the countdown, the timer, the kills and the winner. The rules of each mode are in modes/. What zombies do is in horde.ts.
import { modeInfo, MODES } from "../modes/list";
import { LENGTHS } from "../shared/protocol";
import type { Vec3 } from "../shared/math";
import { suffer, wrecked } from "./damage";
import { hidingSpots, Horde, type Hit } from "./horde";
import { all, list, tellRound, world, type Conn, type Room } from "./rooms";

const COUNTDOWN = 3500, TEST_SECONDS = Number(process.env.ZC_ROUND_SECONDS) || 0, TEST_ZOMBIES = Number(process.env.ZC_ZOMBIES) || 1; // short, crowded rounds for the tests
export const spots = hidingSpots(world);

/** What the next round will be. Only the host decides, and only between rounds. Says no by returning false. */
export function choose(room: Room, by: Conn, mode: unknown, mins: number) {
  const { round } = room, known = mode === undefined || MODES.some((m) => m.id === mode); // no mode: it stays as it is
  if (by.id !== round.host || !known || !LENGTHS.includes(mins) || (round.phase !== "lobby" && round.phase !== "over")) return false;
  room.round = { ...round, mode: (mode as string) ?? round.mode, mins }; return true;
}
/** The host wants to start, or wants a rematch. */
export function start(room: Room, by: Conn, mode: unknown, mins: number) {
  if (!choose(room, by, mode, mins)) return;
  const now = Date.now();
  room.round = { ...room.round, phase: "countdown", until: now + COUNTDOWN, frenzy: 0, results: undefined };
  room.kept.clear(); room.horde = undefined; room.crates = [];
  for (const c of room.conns.values()) { c.kills = c.assists = c.deaths = 0; c.freeReset = true; c.body = undefined; }
  all(room, { t: "players", players: list(room) }); tellRound(room);
}
/** Moves the round on when its time is up. True in the moment when everyone starts to play. */
export function advance(room: Room, now: number) {
  const r = room.round;
  if (r.phase === "countdown" && now >= r.until) {
    const length = TEST_SECONDS ? TEST_SECONDS * 1000 : r.mins * 60000;
    room.round = { ...r, phase: "play", until: now + length, frenzy: Math.min(60000, length / 3) };
    room.horde = new Horde(world, spots, now, Math.random, modeInfo(r.mode));
    for (const c of room.conns.values()) c.safeUntil = c.shield = now + 3000;
    tellRound(room); return true;
  } else if (r.phase === "play" && now >= r.until) {
    const results = list(room).sort((a, b) => b.kills - a.kills || b.assists - a.assists).map(({ id, name, color, kills, assists, deaths }) => ({ id, name, color, kills, assists, deaths }));
    room.round = { ...r, phase: "over", results }; room.horde = undefined; room.crates = []; room.kept.clear(); for (const c of room.conns.values()) c.body = undefined;
    tellRound(room);
  }
  return false;
}
/** Moves the zombies on by dt seconds. How many there are is up to the mode. */
export function hunt(room: Room, drivers: Conn[], now: number, dt: number) {
  const { horde, round } = room, mode = modeInfo(round.mode); if (!horde || !drivers.length) return;
  if (mode.huge) { if (room.tick % 2) return; dt = Math.min(0.2, (now - room.hunted) / 1000); room.hunted = now; } // in the same ticks in which players hear about them
  const frenzy = round.until - now < round.frenzy, target = mode.zombies(drivers.length, frenzy) * TEST_ZOMBIES;
  horde.tick(now, dt, drivers.filter((c) => !wrecked(c)), target, frenzy); if (mode.car) suffer(room, horde.taken(), now);
  for (const kind of horde.arrived) all(room, { t: "rare", kind: kind.id });
}
/** The moment that was on a player's screen, but not longer ago than a slow connection explains. */
export const moment = (seen: unknown, now: number) => (typeof seen === "number" && Number.isFinite(seen) ? Math.min(now, Math.max(now - 700, seen)) : now);
/** A zombie is dead. last: whose car or bullet it was in the end. way: which way the bullet flew, if it was one. In modes with assists the kill goes to whoever did the most damage, and the others who helped get an assist. */
export function kill(room: Room, last: Conn, { z, kind, hurt }: Hit, way?: number) {
  const team = modeInfo(room.round.mode).assists && hurt ? [...hurt].flatMap(([id, much]) => { const c = room.conns.get(id); return c && much > 0 ? [{ c, much }] : []; }) : []; // whoever has left gets nothing
  const c = team.reduce((a, b) => (b.much > a.much ? b : a), { c: last, much: hurt?.get(last.id) ?? 0 }).c, help = team.filter((h) => h.c !== c).map((h): [number, number] => [h.c.id, ++h.c.assists]); // just as much: the last one gets it
  c.kills += kind.worth; all(room, { t: "hit", z, kind: kind.id, by: c.id, kills: c.kills, way, ...(c !== last ? { last: last.id } : {}), ...(help.length ? { help } : {}) });
}
/** Counts the zombies that a car has run over on its way from the last position. seen: the moment that was on the player's screen. */
export function score(room: Room, c: Conn, from: Vec3, seen: unknown, now: number) {
  if (room.round.phase !== "play" || !room.horde || wrecked(c)) return;
  for (const h of room.horde.strike(c, from, moment(seen, now), now)) kill(room, c, h);
  if (modeInfo(room.round.mode).car) suffer(room, room.horde.taken(), now); // ramming something heavy costs health
}
