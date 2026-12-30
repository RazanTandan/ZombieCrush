// Serves the game page and runs the rooms. Works the same on Render and on your own PC.
import { createServer } from "node:http";
import { connect } from "node:net";
import { readFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { CARS, COLORS, LENGTHS, MAX_PLAYERS, NAME_MAX, SEND_HZ, unpack, type Player, type Round, type ToClient, type Wire } from "../shared/protocol";
import type { Quat, Vec3 } from "../shared/math";
import { World } from "../shared/world";
import { hidingSpots, Horde, type CarView } from "./horde";

const world = new World(), spots = hidingSpots(world);
const COUNTDOWN = 3500, TEST_SECONDS = Number(process.env.ZC_ROUND_SECONDS) || 0, TEST_ZOMBIES = Number(process.env.ZC_ZOMBIES) || 1; // short, crowded rounds for the tests

const file = (n: string) => readFileSync(fileURLToPath(new URL(`./public/${n}`, import.meta.url)));
const FILES: Record<string, [Buffer, string]> = {
  "/": [file("index.html"), "text/html; charset=utf-8"],
  "/game.js": [file("game.js"), "text/javascript; charset=utf-8"],
};

const http = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  if (path === "/healthz") return void res.writeHead(200).end("ok");
  const f = FILES[path];
  if (!f) return void res.writeHead(404).end("Not found");
  res.writeHead(200, { "content-type": f[1], "cache-control": "no-cache", "x-content-type-options": "nosniff" }).end(f[0]);
});

interface Conn extends Player, CarView { ws: WebSocket; key: string; state?: Wire; seen: number; budget: number; lastReset: number; freeReset: boolean; steps: number[] }
interface Room { code: string; conns: Map<number, Conn>; emptySince: number; round: Round; horde?: Horde; kept: Map<string, number>; tick: number; last: number }
const newRoom = (code: string): Room => ({ code, conns: new Map(), emptySince: 0, round: { phase: "lobby", until: 0, mins: LENGTHS[0], frenzy: 0, host: 0 }, kept: new Map(), tick: 0, last: Date.now() });
const rooms = new Map<string, Room>();
let nextId = 1;

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O: easy to misread
function newCode() {
  let c: string;
  do c = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(""); while (rooms.has(c));
  return c;
}
const send = (ws: WebSocket, m: ToClient) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
const list = (r: Room): Player[] => [...r.conns.values()].map(({ id, name, color, car, slot, kills }) => ({ id, name, color, car, slot, kills }));
const all = (r: Room, m: ToClient) => { for (const c of r.conns.values()) send(c.ws, m); };
const tellRound = (r: Room) => all(r, { t: "round", at: Date.now(), round: r.round });

function start(room: Room, mins: number) {
  const now = Date.now();
  room.round = { ...room.round, phase: "countdown", until: now + COUNTDOWN, mins, frenzy: 0, results: undefined };
  room.kept.clear(); room.horde = undefined;
  for (const c of room.conns.values()) { c.kills = 0; c.freeReset = true; }
  all(room, { t: "players", players: list(room) }); tellRound(room);
}
/** Moves the round on when its time is up. */
function advance(room: Room, now: number) {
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
  const car = Number.isInteger(m.car) && m.car >= 0 && m.car < CARS.length ? m.car : 0;
  const name = String(m.name ?? "").replace(/[\p{C}<>]/gu, "").trim().slice(0, NAME_MAX) || `Driver ${slot + 1}`;
  const c: Conn = { id: nextId++, name, color, car, slot, kills: room.kept.get(key) ?? 0, ws, key, seen: Date.now(), budget: 60, lastReset: 0, freeReset: room.round.phase === "countdown", steps: [],
    p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0], speed: 0, swerve: 0, safeUntil: Date.now() + 4000 };
  room.kept.delete(key); room.conns.set(c.id, c);
  if (!room.conns.has(room.round.host)) room.round.host = c.id;
  send(ws, { t: "welcome", id: c.id, code: room.code, players: list(room) });
  for (const o of room.conns.values()) if (o !== c) send(o.ws, { t: "players", players: list(room) });
  tellRound(room);
  return c;
}
/** Takes a player out of the room, but remembers their kills until the round is over. */
function drop(room: Room, c: Conn) {
  if (!room.conns.delete(c.id)) return;
  if (c.key && (room.round.phase === "play" || room.round.phase === "over")) room.kept.set(c.key, c.kills);
  room.horde?.release(c.id, Date.now());
  if (!room.conns.size) room.emptySince = Date.now();
  if (room.round.host === c.id && room.conns.size) { room.round.host = [...room.conns.keys()][0]; tellRound(room); }
  all(room, { t: "players", players: list(room) });
  c.ws.terminate();
}

/** Accept a car position only if it is a real, reachable one. */
function move(room: Room, c: Conn, s: unknown, seen: unknown, reset: boolean) {
  if (!Array.isArray(s) || s.length !== 12 || !s.every((v) => typeof v === "number" && Number.isFinite(v))) return;
  if (Math.abs(s[0]) > 300 || Math.abs(s[2]) > 300 || Math.abs(s[1]) > 100 || Math.hypot(s[7], s[8], s[9]) > 75) return;
  if (Math.abs(Math.hypot(s[3], s[4], s[5], s[6]) - 1) > 0.05) return;
  const now = Date.now();
  c.budget = Math.min(150, c.budget + ((now - c.seen) / 1000) * 60);
  c.seen = now;
  const from = c.p; let jumped = !c.state, d = 0;
  if (c.state) {
    d = Math.hypot(s[0] - c.state[0], s[1] - c.state[1], s[2] - c.state[2]);
    const home = world.spawn(c.slot).p, sane = d < 130 || Math.hypot(s[0] - home[0], s[2] - home[2]) < 5;
    if (reset && sane && (c.freeReset || now - c.lastReset > 1500)) { c.lastReset = now; c.freeReset = false; jumped = true; }
    else if (d > c.budget) return send(c.ws, { t: "fix", s: c.state });
    else c.budget -= d;
  }
  c.state = s as Wire;
  const u = unpack(c.state), was = c.v;
  c.p = u.p; c.q = u.q; c.v = u.v;
  if (jumped) {
    c.steps = []; c.speed = c.swerve = 0; c.safeUntil = Math.max(c.safeUntil, now + 2500);
    room.horde?.release(c.id, now);
    return;
  }
  // The speed must match the distance really driven, so a fake speed can't crush anything.
  c.steps.push(d); if (c.steps.length > 4) c.steps.shift();
  const driven = c.steps.reduce((a, b) => a + b, 0) / c.steps.length * SEND_HZ, v = Math.hypot(...c.v);
  c.speed = Math.min(v, driven * 1.3 + 3);
  const old = Math.hypot(was[0], was[2]), turn = old > 4 && v > 4 ? Math.abs(Math.atan2(was[0] * c.v[2] - was[2] * c.v[0], was[0] * c.v[0] + was[2] * c.v[2])) : 0;
  c.swerve += (turn * SEND_HZ * c.speed - c.swerve) * 0.35; // sideways pull, in m/s²
  if (room.round.phase !== "play" || !room.horde) return;
  const at = typeof seen === "number" && Number.isFinite(seen) ? Math.min(now, Math.max(now - 700, seen)) : now;
  for (const h of room.horde.strike(c, from, at, now)) {
    c.kills += h.worth;
    all(room, { t: "hit", z: h.z, kind: h.kind, by: c.id, kills: c.kills });
  }
}

const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: 2048, perMessageDeflate: false });
wss.on("connection", (ws: WebSocket) => {
  let room: Room | undefined, me: Conn | undefined, count = 0, since = Date.now(), alive = true;
  ws.on("pong", () => { alive = true; });
  const beat = setInterval(() => { if (!alive) return ws.terminate(); alive = false; ws.ping(); }, 15000);
  ws.on("error", () => ws.terminate());
  ws.on("message", (raw: Buffer) => {
    if (Date.now() - since > 5000) { count = 0; since = Date.now(); }
    if (++count > 500) return ws.terminate(); // about 100 messages a second: not a real player
    let m: any;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (m.t === "ping") return send(ws, { t: "pong", at: Number(m.at) || 0 });
    if (me && room) {
      if (m.t === "s") move(room, me, m.s, m.seen, m.reset === true);
      else if (m.t === "start" && me.id === room.round.host && LENGTHS.includes(m.mins) && (room.round.phase === "lobby" || room.round.phase === "over")) start(room, m.mins);
      return;
    }
    if (m.t === "create") {
      if (rooms.size >= 50) return send(ws, { t: "error", msg: "The server is full. Try again in a few minutes." });
      room = newRoom(newCode());
      rooms.set(room.code, room);
      me = enter(ws, room, m);
    } else if (m.t === "join") {
      const code = String(m.code ?? "").toUpperCase();
      let r = rooms.get(code);
      // After a server restart, reconnecting players rebuild their room.
      if (!r && m.rejoin === true && /^[A-Z]{4}$/.test(code) && rooms.size < 50) rooms.set(code, r = newRoom(code));
      if (!r) return send(ws, { t: "error", msg: `Room ${code.slice(0, 4)} doesn't exist. Check the code with your friend.` });
      if (r.conns.size >= MAX_PLAYERS && !ghost(r, m)) return send(ws, { t: "error", msg: `That room is full (${MAX_PLAYERS} players).` });
      room = r; me = enter(ws, r, m);
    }
  });
  ws.on("close", () => {
    clearInterval(beat);
    if (room && me) drop(room, me);
  });
});

setInterval(() => {
  const at = Date.now();
  for (const room of rooms.values()) {
    if (!room.conns.size) { if (at - room.emptySince > 120000) rooms.delete(room.code); continue; }
    advance(room, at);
    const dt = Math.min(0.2, (at - room.last) / 1000), active = [...room.conns.values()].filter((c) => c.state);
    room.last = at; room.tick++;
    const { horde, round } = room;
    if (horde && active.length) {
      const frenzy = round.until - at < round.frenzy, target = (34 + 6 * active.length) * (frenzy ? 1.5 : 1) * TEST_ZOMBIES;
      horde.tick(at, dt, active, target, frenzy);
      if (horde.giantSpawned) all(room, { t: "giant" });
    }
    const cars = active.map((c): [number, Wire] => [c.id, c.state!]), plain = JSON.stringify({ t: "snap", at, cars } satisfies ToClient);
    // Skip anyone whose connection is backed up, instead of queueing old positions.
    for (const c of room.conns.values()) {
      if (c.ws.readyState !== c.ws.OPEN || c.ws.bufferedAmount > 20000) continue;
      c.ws.send(room.tick % 2 || !c.state ? plain : JSON.stringify({ t: "snap", at, cars, z: horde?.wire(c.p) ?? [] } satisfies ToClient));
    }
  }
}, 1000 / SEND_HZ);

/** True if another program already answers on this port, on either of localhost's two addresses. */
const taken = async (port: number) => (await Promise.all(["127.0.0.1", "::1"].map((host) => new Promise<boolean>((done) => {
  const s = connect({ port, host }), end = (v: boolean) => { s.destroy(); done(v); };
  s.once("connect", () => end(true)).once("error", () => end(false)).setTimeout(500, () => end(false));
})))).includes(true);

// Render chooses the port itself. On your own PC, use the first free one from 5757 up.
let port = Number(process.env.PORT) || 0;
if (!port) { port = 5757; while (port < 5777 && await taken(port)) port++; }
http.on("error", (e) => { console.error(`Could not start on port ${port}: ${e.message}`); process.exit(1); });
http.listen(port, () => console.log(`\n  Zombie Crush is running. Open this in your browser:\n\n  http://localhost:${port}\n`));
