// Runs the built server and connects like real players do. Run "npm run build" first.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { CARS } from "../cars/list";
const PORT = 3377, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let srv: ChildProcess;
const boot = async () => { srv = spawn("node", ["dist/server.mjs"], { env: { ...process.env, PORT: String(PORT) } }); await new Promise((r) => srv.stdout!.once("data", r)); };
before(boot); after(() => { srv.kill(); });

async function client(first: object) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`), got: any[] = [];
  ws.onmessage = (e) => got.push(JSON.parse(e.data as string));
  await new Promise((r) => { ws.onopen = r; });
  const send = (o: unknown) => ws.send(JSON.stringify(o)); send(first);
  const next = async (t: string) => { for (let i = 0; i < 100; i++) { const m = got.findLast((x) => x.t === t); if (m) return m; await wait(20); } throw new Error("no " + t); };
  return { ws, got, send, next };
}
const car = (x: number) => [x, 5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];

test("six players fit, each with their own colour, and a seventh is refused", async () => {
  const host = await client({ t: "create", name: "A", color: 2 }), { code } = await host.next("welcome");
  const rest = []; for (let i = 0; i < 5; i++) { const c = await client({ t: "join", code: code.toLowerCase(), name: "P" + i, color: 2 }); await c.next("welcome"); rest.push(c); }
  const { players } = await rest[4].next("welcome");
  assert.equal(new Set(players.map((p: any) => p.color)).size, 6); assert.equal(new Set(players.map((p: any) => p.slot)).size, 6);
  const extra = await client({ t: "join", code, name: "X", color: 0 }); assert.match((await extra.next("error")).msg, /full/);
  [host, ...rest].forEach((c, i) => c.send({ t: "s", s: car(i) })); await wait(200);
  assert.equal((await host.next("snap")).cars.length, 6);
  [host, extra, ...rest].forEach((c) => c.ws.close());
});

test("everyone sees which car each player chose, and a wrong choice becomes the first car", async () => {
  const a = await client({ t: "create", name: "A", color: 6, car: "sanku" }), { code } = await a.next("welcome"), b = await client({ t: "join", code, name: "B", color: 1, car: "dusti" }), c = await client({ t: "join", code, name: "C", color: 0, car: "spaceship" }), d = await client({ t: "join", code, name: "D", color: 2, car: 2 }); // 2: how a browser with an old version of the game says it
  const { players } = await d.next("welcome"); assert.deepEqual(players.map((p: any) => p.car), ["sanku", "dusti", CARS[0].id, CARS[0].id]); assert.equal(players[0].color, 6);
  [a, b, c, d].forEach((x) => x.ws.close());
});

test("teleporting and broken data are rejected", async () => {
  const a = await client({ t: "create", name: "A", color: 0 }), { code } = await a.next("welcome"), b = await client({ t: "join", code, name: "B", color: 1 });
  await b.next("welcome"); a.send({ t: "s", s: car(0) }); await wait(50);
  a.send({ t: "s", s: car(200) }); assert.equal((await a.next("fix")).s[0], 0);
  for (const bad of [null, 5, { t: "s", s: [1] }, { t: "s", s: car(0).map(() => null) }, { t: "s", s: car(9999) }, { t: "join" }]) a.send(bad);
  a.ws.send("not json"); await wait(200);
  assert.deepEqual((await b.next("snap")).cars[0][1], car(0)); a.ws.close(); b.ws.close();
});

test("a room comes back after the server restarts", async () => {
  const a = await client({ t: "create", name: "A", color: 0 }), { code } = await a.next("welcome");
  srv.kill(); await wait(300); await boot();
  const b = await client({ t: "join", code, name: "A", color: 0, rejoin: true }); assert.equal((await b.next("welcome")).code, code); b.ws.close();
});
