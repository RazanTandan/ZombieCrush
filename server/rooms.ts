// Rooms: their codes, who is in them, joining and leaving. All rooms are on the same island.
import { randomInt } from "node:crypto";
import type { WebSocket } from "ws";
import { carInfo } from "../cars/list";
import { MODES } from "../modes/list";
import { COLORS, LENGTHS, MAX_PLAYERS, NAME_MAX, type Player, type Round, type ToClient, VERSION, type Wire } from "../shared/protocol";
import { World } from "../shared/world";
import type { Gun } from "../shared/gun";
import type { Crate } from "./crates";
import type { Body } from "./damage";
import type { CarView, Horde } from "./horde";

export const world = new World();
const MOST = 50; // rooms at the same time

/** One player with their connection. state: the newest position. aim: where their gun points, to the left or right and up, in radians. body: the health of their car, see damage.ts. budget, lastReset, freeReset, steps: only for checks.ts. */
export interface Conn extends Player, CarView { ws: WebSocket; key: string; state?: Wire; seen: number; budget: number; lastReset: number; freeReset: boolean; steps: number[]; gun?: Gun; aim?: [number, number]; body?: Body }
/** kept: the kills, assists, deaths, guns and cars of players who dropped out, and the id they had, by the key of their browser tab. last, hunted: when the room and its zombies last moved on. */
export interface Room { code: string; conns: Map<number, Conn>; emptySince: number; round: Round; horde?: Horde; kept: Map<string, { id: number; kills: number; assists: number; deaths: number; gun?: Gun; body?: Body }>; crates: Crate[]; tick: number; last: number; hunted: number }
export const rooms = new Map<string, Room>();
let nextId = 1;

// ---------- talking to the players ----------
export const send = (ws: WebSocket, m: ToClient) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
export const all = (r: Room, m: ToClient) => { for (const c of r.conns.values()) send(c.ws, m); };
export const list = (r: Room): Player[] => [...r.conns.values()].map(({ id, name, color, car, slot, kills, assists, deaths }) => ({ id, name, color, car, slot, kills, assists, deaths }));
export const tellRound = (r: Room) => all(r, { t: "round", at: Date.now(), round: r.round });

// ---------- opening and closing ----------
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O: easy to misread
function newCode() {
  let c: string;
  do c = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(""); while (rooms.has(c));
  return c;
}
function newRoom(code: string) {
  const room: Room = { code, conns: new Map(), emptySince: 0, round: { phase: "lobby", until: 0, mode: MODES[0].id, mins: LENGTHS[0], frenzy: 0, host: 0 }, kept: new Map(), crates: [], tick: 0, last: Date.now(), hunted: 0 };
  rooms.set(code, room); return room;
}
/** Closes a room when nobody has been in it for two minutes. */
export function sweep(room: Room, now: number) { if (now - room.emptySince > 120000) rooms.delete(room.code); }

// ---------- joining and leaving ----------
/** What a player's first message asks for: a new room, or a place in a friend's room. Nothing if that doesn't work: then the player gets an answer that says why. */
export function join(ws: WebSocket, m: any): { room: Room; me: Conn } | undefined {
  if ((m.t === "create" || m.t === "join") && m.v !== VERSION) { send(ws, { t: "error", msg: "The game has been updated. Please reload the page." }); return; }
  if (m.t === "create") {
    if (rooms.size >= MOST) { send(ws, { t: "error", msg: "The server is full. Try again in a few minutes." }); return; }
    const room = newRoom(newCode()); return { room, me: enter(ws, room, m) };
  }
  if (m.t !== "join") return;
  const code = String(m.code ?? "").toUpperCase();
  let room = rooms.get(code);
  // After a server restart, reconnecting players rebuild their room.
  if (!room && m.rejoin === true && /^[A-Z]{4}$/.test(code) && rooms.size < MOST) room = newRoom(code);
  if (!room) { send(ws, { t: "error", msg: `Room ${code.slice(0, 4)} doesn't exist. Check the code with your friend.` }); return; }
  if (room.conns.size >= MAX_PLAYERS && !ghost(room, m)) { send(ws, { t: "error", msg: `That room is full (${MAX_PLAYERS} players).` }); return; }
  return { room, me: enter(ws, room, m) };
}

/** The same browser tab is back before we noticed that its old connection died. */
const ghost = (room: Room, m: any) => typeof m.key === "string" && m.key ? [...room.conns.values()].find((c) => c.key === m.key) : undefined;

function enter(ws: WebSocket, room: Room, m: any): Conn {
  const key = typeof m.key === "string" && /^[\w-]{8,40}$/.test(m.key) ? m.key : "", old = ghost(room, m);
  if (old) drop(room, old);
  const used = new Set([...room.conns.values()].map((c) => c.slot));
  const colors = new Set([...room.conns.values()].map((c) => c.color));
  let slot = 0; while (used.has(slot)) slot++;
  let color = Number.isInteger(m.color) && m.color >= 0 && m.color < COLORS.length ? m.color : 0;
  while (colors.has(color)) color = (color + 1) % COLORS.length; // everyone gets their own colour
  const name = String(m.name ?? "").replace(/[\p{C}<>]/gu, "").trim().slice(0, NAME_MAX) || `Driver ${slot + 1}`, had = room.kept.get(key);
  const c: Conn = { id: nextId++, name, color, car: carInfo(m.car).id, slot, kills: had?.kills ?? 0, assists: had?.assists ?? 0, deaths: had?.deaths ?? 0, gun: had?.gun, body: had?.body, ws, key, seen: Date.now(), budget: 60, lastReset: 0, freeReset: room.round.phase === "countdown", steps: [],
    p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0], speed: 0, swerve: 0, safeUntil: Date.now() + 4000, shield: had ? 0 : Date.now() + 4000 };
  room.kept.delete(key); room.conns.set(c.id, c); if (had) room.horde?.rename(had.id, c.id);
  if (!room.conns.has(room.round.host)) room.round.host = c.id;
  send(ws, { t: "welcome", id: c.id, code: room.code, players: list(room) });
  for (const o of room.conns.values()) if (o !== c) send(o.ws, { t: "players", players: list(room) });
  tellRound(room); if (c.body?.back) send(ws, { t: "wreck", id: c.id, deaths: c.deaths, back: c.body.back }); // leaving doesn't make the wait shorter
  return c;
}
/** Takes a player out of the room, but remembers their kills until the round is over. */
export function drop(room: Room, c: Conn) {
  if (!room.conns.delete(c.id)) return;
  if (c.key && (room.round.phase === "play" || room.round.phase === "over")) room.kept.set(c.key, { id: c.id, kills: c.kills, assists: c.assists, deaths: c.deaths, gun: c.gun, body: c.body && { ...c.body, to: undefined } });
  room.horde?.release(c.id, Date.now());
  if (!room.conns.size) room.emptySince = Date.now();
  if (room.round.host === c.id && room.conns.size) { room.round.host = [...room.conns.keys()][0]; tellRound(room); }
  all(room, { t: "players", players: list(room) });
  c.ws.terminate();
}
