// Starts the server and connects its parts: what a message from a player does, and what happens 20 times a second.
import { WebSocketServer, type WebSocket } from "ws";
import { modeInfo } from "../modes/list";
import { packSnap, SEND_HZ, type GunView, type Snap, type Wire } from "../shared/protocol";
import { move } from "./checks";
import { arm, crates, restock, shoot, shown } from "./guns";
import { drop, join, rooms, send, sweep, tellRound } from "./rooms";
import { advance, choose, hunt, score, start } from "./rounds";
import { http, open } from "./web";

// ---------- every player ----------
const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: 2048, perMessageDeflate: false });
wss.on("connection", (ws: WebSocket) => {
  let my: ReturnType<typeof join>, count = 0, since = Date.now(), alive = true; // my: my room and me, once I am in one
  ws.on("pong", () => { alive = true; });
  const beat = setInterval(() => { if (!alive) return ws.terminate(); alive = false; ws.ping(); }, 15000);
  ws.on("error", () => ws.terminate());
  ws.on("message", (raw: Buffer) => {
    const now = Date.now();
    if (now - since > 5000) { count = 0; since = now; }
    if (++count > 500) return ws.terminate(); // about 100 messages a second: not a real player
    let m: any;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (m.t === "ping") return send(ws, { t: "pong", at: Number(m.at) || 0 });
    if (!my) { my = join(ws, m); if (my?.room.crates.length) send(ws, crates(my.room)); return; }
    const { room, me } = my;
    if (m.t === "s") { const was = me.state, from = move(room, me, m.s, m.reset === true, now); if (from) { score(room, me, from, m.seen, now); shoot(room, me, was, m.gun, m.seen, now); } }
    else if (m.t === "choose") { if (choose(room, me, m.mode, m.mins)) tellRound(room); }
    else if (m.t === "start") start(room, me, m.mode, m.mins);
  });
  ws.on("close", () => { clearInterval(beat); if (my) drop(my.room, my.me); });
});

// ---------- every room, 20 times a second ----------
setInterval(() => {
  const at = Date.now();
  for (const room of rooms.values()) {
    if (!room.conns.size) { sweep(room, at); continue; }
    if (advance(room, at)) arm(room);
    restock(room, at);
    const dt = Math.min(0.2, (at - room.last) / 1000), drivers = [...room.conns.values()].filter((c) => c.state);
    room.last = at; room.tick++;
    hunt(room, drivers, at, dt);
    const cars = drivers.map((c): [number, Wire, GunView?] => { const gun = shown(room, c); return gun ? [c.id, c.state!, gun] : [c.id, c.state!]; });
    const { huge } = modeInfo(room.round.mode), plain = JSON.stringify({ t: "snap", at, cars } satisfies Snap);
    // Skip anyone whose connection is backed up, instead of queueing old positions.
    for (const c of room.conns.values()) {
      if (c.ws.readyState !== c.ws.OPEN || c.ws.bufferedAmount > 20000) continue;
      const z = room.tick % 2 || !c.state ? undefined : room.horde?.wire(c.p) ?? [];
      if (huge) c.ws.send(packSnap({ t: "snap", at, cars: cars.filter(([id]) => id !== c.id), z })); // everyone knows their own car
      else c.ws.send(z ? JSON.stringify({ t: "snap", at, cars, z } satisfies Snap) : plain);
    }
  }
}, 1000 / SEND_HZ);

await open();
