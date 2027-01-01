// A car is destroyed on the built server, and its player gets a new one: two simulated players, one of them stops next to zombies and doesn't shoot.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { World } from "../shared/world";
import { Bot } from "./bot";
const PORT = 3380, wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), world = new World();
let srv: ChildProcess; const bots: Bot[] = [];
// ZC_DAMAGE: cars break 15 times as fast, so that it doesn't take half a minute.
before(async () => { srv = spawn("node", ["dist/server.mjs"], { env: { ...process.env, PORT: String(PORT), ZC_ROUND_SECONDS: "60", ZC_ZOMBIES: "2", ZC_DAMAGE: "15" } }); await new Promise((r) => srv.stdout!.once("data", r)); });
after(() => { bots.forEach((b) => b.leave()); srv.kill(); });
const until = async (what: string, ok: () => boolean, ms: number) => { for (let t = 0; t < ms; t += 10) { if (ok()) return performance.now(); await wait(10); } throw new Error("never happened: " + what); };

test("a stopped car is destroyed by zombies, everyone hears it once, and the new one comes after 5 seconds with full health, somewhere else", async () => {
  for (const n of ["Ann", "Bob"]) bots.push(await new Bot(`ws://localhost:${PORT}/ws`, n).join(bots[0]?.code)); const [ann, bob] = bots; ann.bait = ann.quiet = true;
  const deaths = (b: Bot) => b.players.find((p) => p.id === ann.id).deaths; ann.send({ t: "start", mode: "battlefield", mins: 5 }); await until("play", () => bots.every((b) => b.round.phase === "play"), 5000);
  await until("somebody hurts the car", () => ann.left < 1, 40000); const from = await until("the wreck", () => ann.wrecks === 1, 20000); await until("the other one knows it", () => deaths(bob) === 1 && deaths(ann) === 1, 300); await until("the health is gone", () => ann.left === 0, 300);
  const { p } = ann.car, kills = ann.kills; await wait(3000); assert.equal(ann.left, 0); const { zombies: Z } = ann; for (let i = 0; i < Z.length; i += 7) assert.notEqual(Z[i + 5], ann.id, "nobody hangs on a wreck");
  // Whoever leaves now has to wait for the rest of the time, and not less.
  ann.leave(); await wait(200); await ann.join(bob.code); assert.equal(deaths(bob), 1); await until("the new car", () => ann.left === 1, 4000); const took = (performance.now() - from) / 1000, q = ann.car.p;
  console.log({ secondsUntilTheNewCar: +took.toFixed(2), metresAway: Math.round(Math.hypot(q[0] - p[0], q[2] - p[2])), corrections: ann.fixes }); assert.ok(took > 4.9 && took < 6, `${took} seconds`);
  assert.ok(world.roadDist(q[0], q[2]) < 8, "on a road"); assert.ok(ann.kills >= kills); assert.equal(ann.fixes, 0); assert.equal(deaths(ann), 1); await wait(1500); assert.equal(ann.left, 1, "protected");
});
