// Whole rounds on the built server, played by simulated players.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { zombieInfo } from "../zombies/list";
import { Bot } from "./bot";
const PORT = Number(process.env.TEST_PORT) || 3378, URL = `ws://localhost:${PORT}/ws`, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let srv: ChildProcess; const everyone: Bot[] = [], player = (name: string, key?: string) => { const b = new Bot(URL, name, key); everyone.push(b); return b; };
before(async () => { srv = spawn("node", ["dist/server.mjs"], { env: { ...process.env, PORT: String(PORT), ZC_ROUND_SECONDS: "25", ZC_ZOMBIES: "3" } }); await new Promise((r) => srv.stdout!.once("data", r)); });
after(() => { everyone.forEach((b) => b.leave()); srv.kill(); });
const until = async (what: string, ok: () => boolean, ms: number) => { for (let t = 0; t < ms; t += 25) { if (ok()) return; await wait(25); } throw new Error("never happened: " + what); };

describe("rounds", { concurrency: true }, () => { // separate rooms, so they can run at the same time
test("start, hunt, drop out, come back, finish, rematch", async () => {
  const host = await player("Host").join(), bots = [host];
  for (const n of ["Ann", "Bob", "Cat"]) bots.push(await player(n).join(host.code));
  const [, ann, , cat] = bots; cat.bait = true;
  assert.equal(host.round.phase, "lobby"); assert.equal(ann.round.host, host.id);
  ann.send({ t: "start", mins: 5 }); host.send({ t: "start", mins: 7 }); await wait(200);
  assert.equal(host.round.phase, "lobby", "only the host can start, and only with 5 or 10 minutes");
  host.send({ t: "start", mins: 5 });
  await until("countdown", () => bots.every((b) => b.round.phase === "countdown"), 500);
  await until("play", () => bots.every((b) => b.round.phase === "play"), 4500);
  await until("a kill", () => bots.some((b) => b.kills > 0), 18000);

  // Whoever scored first drops out, even if it is the host. `watch` stays the whole time.
  const one = bots.find((b) => b.kills > 0)!, watch = bots.find((b) => b !== one)!, boss = () => bots.find((b) => b.id === watch.round.host)!, kills = one.kills; one.leave(); await wait(200);
  assert.equal(watch.players.length, 3); await one.join(watch.code); assert.ok(one.kills >= kills, "kills kept after coming back");
  boss().send({ t: "start", mins: 5 }); await wait(100); assert.equal(watch.round.phase, "play", "no restart in the middle");
  bots.forEach((b) => { b.bait = true; }); // now they all stop next to zombies: with only one of them, sometimes nobody was grabbed

  await until("the end", () => bots.every((b) => b.round.phase === "over"), 27000);
  const res = watch.round.results; console.log(res.map((r: any) => `${r.name} ${r.kills}`).join(", "), { mostHeld: Math.max(...bots.map((b) => b.held)), fixes: bots.reduce((n, b) => n + b.fixes, 0), kBps: +(watch.bytes / 1024 / 28).toFixed(1) });
  assert.equal(res.length, 4); assert.deepEqual(res.map((r: any) => r.kills), res.map((r: any) => r.kills).sort((a: number, b: number) => b - a));
  for (const b of bots) assert.equal(res.find((r: any) => r.id === b.id).kills, b.kills);
  assert.equal(watch.hits.reduce((n, h) => n + zombieInfo(h.kind).worth, 0), res.reduce((n: number, r: any) => n + r.kills, 0), "scores match the hits");
  assert.equal(bots.reduce((n, b) => n + b.fixes, 0), 0, "honest driving is never corrected");

  assert.ok(Math.max(...bots.map((b) => b.held)) > 0, "zombies grab a player who stops next to them");
  const old = boss(), left = bots.filter((b) => b !== old); old.leave();
  await until("the same new host for everyone", () => left.some((b) => left.every((o) => o.round.host === b.id && o.players.length === 3)), 1000);
  const next = left.find((b) => b.id === b.round.host)!; assert.notEqual(next, old);
  next.send({ t: "start", mins: 10 }); await until("the rematch", () => next.round.phase === "countdown" && next.players.every((p) => p.kills === 0), 1000);
  bots.forEach((b) => b.leave());
});

test("the host chooses the mode, everyone sees it, and nobody else can change it", async () => {
  const host = await player("Host").join(), ann = await player("Ann").join(host.code), all = [host, ann], sees = (mode: string, mins: number) => () => all.every((b) => b.round.mode === mode && b.round.mins === mins);
  assert.ok(sees("normal", 5)(), "a new room starts with Normal, 5 minutes");
  host.send({ t: "choose", mode: "battlefield", mins: 10 }); await until("everyone sees the choice", sees("battlefield", 10), 500); assert.equal(host.round.phase, "lobby");
  ann.send({ t: "choose", mode: "normal", mins: 5 }); ann.send({ t: "start", mode: "normal", mins: 5 }); host.send({ t: "choose", mode: "chess", mins: 5 }); host.send({ t: "start", mode: "chess", mins: 5 }); host.send({ t: "choose", mode: 0, mins: 5 }); host.send({ t: "choose", mode: "normal", mins: 7 }); await wait(200);
  assert.ok(sees("battlefield", 10)() && host.round.phase === "lobby", "not by a guest, and nothing that doesn't exist");
  const bob = await player("Bob").join(host.code); all.push(bob); assert.ok(sees("battlefield", 10)(), "someone who joins later sees it, too");
  host.send({ t: "start", mode: "battlefield", mins: 10 }); await until("play", () => all.every((b) => b.round.phase === "play"), 5000); assert.ok(sees("battlefield", 10)());
  host.send({ t: "choose", mode: "normal", mins: 5 }); await wait(200); assert.ok(sees("battlefield", 10)(), "not in the middle of a round");
  await until("the end", () => all.every((b) => b.round.phase === "over"), 27000);
  host.send({ t: "choose", mode: "normal", mins: 5 }); await until("a new choice after the round", sees("normal", 5), 500); assert.equal(ann.round.results.length, 3, "the winner screen stays");
  host.send({ t: "start", mins: 5 }); await until("a rematch that doesn't say a mode keeps the chosen one", () => ann.round.phase === "countdown" && ann.round.mode === "normal", 500);
  all.forEach((b) => b.leave());
});

test("a fake speed or an old connection wins nothing", async () => {
  const a = await player("A").join(); a.parked = true; a.send({ t: "start", mins: 5 });
  await until("play", () => a.round.phase === "play", 5000);
  const cheat = setInterval(() => { const p = a.car.p; for (let k = 0; k < 2; k++) a.send({ t: "s", s: [...p, 0, 0, 0, 1, 0, 0, 60, 0, 0], seen: 0 }); }, 50);
  await wait(4000); clearInterval(cheat); assert.equal(a.kills, 0);
  // The same tab connects again while its old connection still looks alive: it takes over the same place.
  const twin = await player("A", a.key).join(a.code); await wait(200);
  assert.equal(twin.players.length, 1); assert.equal(twin.round.host, twin.id); twin.leave(); a.leave();
});
});
