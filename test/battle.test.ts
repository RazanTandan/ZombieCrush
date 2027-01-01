// One full Battlefield round on the built server: four simulated players who drive, aim, shoot, reload and get ammo crates.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { modeInfo } from "../modes/list";
import { weaponInfo } from "../weapons/list";
import { zombieInfo } from "../zombies/list";
import { Bot } from "./bot";
const PORT = 3379, SECONDS = 34, rules = modeInfo("battlefield").gun!, weapon = weaponInfo(rules.weapon), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let srv: ChildProcess; const bots: Bot[] = [];
before(async () => { srv = spawn("node", ["dist/server.mjs"], { env: { ...process.env, PORT: String(PORT), ZC_ROUND_SECONDS: String(SECONDS) } }); await new Promise((r) => srv.stdout!.once("data", r)); });
after(() => { bots.forEach((b) => b.leave()); srv.kill(); });
const until = async (what: string, ok: () => boolean, ms: number) => { for (let t = 0; t < ms; t += 25) { if (ok()) return; await wait(25); } throw new Error("never happened: " + what); };

test("a full Battlefield round: aiming, shooting, reloading, kills by gun and by car, and the same bullets on both sides", async () => {
  for (const n of ["Ann", "Bob", "Cat", "Dan"]) bots.push(await new Bot(`ws://localhost:${PORT}/ws`, n).join(bots[0]?.code));
  const [ann, bob, cat, dan] = bots; cat.parked = true; // three hunt, one only stands and shoots
  ann.send({ t: "start", mode: "battlefield", mins: 5 }); await until("play", () => bots.every((b) => b.round.phase === "play"), 5000);
  await until("the crates", () => bots.every((b) => b.crates.length === rules.crates && b.crates.every((c) => c[2] === 1)), 500);
  await until("everyone has fired 30 bullets", () => bots.every((b) => b.fired > 30), 26000);

  // Someone who drops out comes back with the bullets they had, and doesn't get a full gun for it.
  const { loaded, spare } = dan.gun!, had = loaded + spare; assert.ok(had < weapon.magazine + weapon.spare); dan.leave(); await wait(300); dan.gunFixes = 0; await dan.join(ann.code);
  await until("the server tells how many bullets are left", () => dan.gunFixes > 0, 1500); assert.ok(dan.gun!.loaded + dan.gun!.spare <= had, "no new bullets for coming back"); assert.equal(dan.crates.length, rules.crates, "whoever comes later sees the crates, too");

  await until("the end", () => bots.every((b) => b.round.phase === "over"), SECONDS * 1000);
  const data = ann.bytes / 1024 / SECONDS; console.log({ KBaSecond: +data.toFixed(1) }); assert.ok(data > 1 && data < 15, "more data than this and the month's share at Render ends early");
  const res = ann.round.results, shot = ann.hits.filter((h) => h.way !== undefined).length;
  console.log(res.map((r: any) => `${r.name} ${r.kills}`).join(", "), { fired: bots.map((b) => b.fired), reloads: bots.map((b) => b.reloads), byGun: shot, byCar: ann.hits.length - shot, corrections: bots.map((b) => b.fixes), otherBullets: bots.map((b) => b.gunFixes) });
  const assists = (b: Bot) => res.find((r: any) => r.id === b.id).assists; console.log({ assists: bots.map(assists) }); assert.ok(bots.some((b) => assists(b) > 0), "helping counts"); for (const b of bots) assert.equal(b.assists, assists(b), "everyone knows about their assists at once");
  assert.equal(ann.hits.reduce((n, h) => n + (h.help?.length ?? 0), 0), res.reduce((n: number, r: any) => n + r.assists, 0), "assists match the hits");
  for (const b of [bob, cat]) assert.ok(Math.abs(ann.heard.get(b.id)! - b.fired) <= 3, "friends see every shot"); // the news is always one or two shots behind, so the last ones before the end never come
  console.log({ wrecks: bots.map((b) => b.wrecks), lasted: bots.map((b) => b.lives.map((s) => Math.round(s)).join(" ") || "all the time") }); for (const b of bots.slice(0, 3)) assert.equal(res.find((r: any) => r.id === b.id).deaths, b.wrecks, "every wreck counts once");
  assert.ok(shot >= 10, "guns kill"); assert.ok(bots.some((b) => b.reloads > 0), "someone had to reload");
  assert.equal(ann.hits.reduce((n, h) => n + zombieInfo(h.kind).worth, 0), res.reduce((n: number, r: any) => n + r.kills, 0), "scores match the hits");
  assert.equal(bots.reduce((n, b) => n + b.fixes, 0), 0, "honest driving is never corrected");
  for (const b of [ann, bob, cat]) assert.equal(b.gunFixes, b.gunNews, "the server and the player always count the same bullets. It only speaks up for a crate or a new car");
});
