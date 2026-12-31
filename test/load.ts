// How much work a round is for the server, and how much data every player gets: a real round on the built server with 6 simulated players.
// Usage, after "npm run build":  npx tsx test/load.ts [mode] [seconds]    The last third of the round is the wild part.
// STILL=1: all six stand still next to each other, so the whole horde comes to all of them. The worst case, and the same every time.
// QUIET=1: nobody shoots, to see what the guns cost.
// AT=https://zombie-crush.onrender.com measures a server that is already running, from outside: only the data, and how late its ticks come. The round then takes 5 minutes, and the last one is the wild part. Only while nobody plays, because it needs a place for a room and some of the month's data.
// PORT=3397 takes another port than 3396, for two rounds at once. START="a command" starts the server in another way, for example with less of the processor.
import { spawn } from "node:child_process";
import { MODES } from "../modes/list";
import { MAX_PLAYERS } from "../shared/protocol";
import { Bot } from "./bot";

const [mode = "battlefield", seconds = "45"] = process.argv.slice(2), PORT = process.env.PORT ?? "3396", STILL = !!process.env.STILL, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
if (!MODES.some((m) => m.id === mode)) throw new Error("no mode " + mode);
const { AT } = process.env, env = { ...process.env, PORT, ZC_ROUND_SECONDS: seconds }, srv = AT ? undefined : process.env.START ? spawn(process.env.START, { shell: true, env }) : spawn("node", ["--import", "./test/meter.mjs", "dist/server.mjs"], { env });
interface Second { took: number[]; late: number[]; cpu: number; mb: number }
const seen: { wild: boolean; meter: Second; data: number[]; near: number[]; known: number }[] = []; let part: "" | "calm" | "wild" = "", rest = "";
/** Notes one second of the round. */
const note = (meter: Second) => { if (part) { const known = new Set(bots.flatMap((b) => b.zombies.filter((_, i) => i % 7 === 0))); seen.push({ wild: part === "wild", meter, data: bots.map((b) => { const n = b.bytes; b.bytes = 0; return n / 1024; }), near: bots.map((b) => b.zombies.length / 7), known: known.size }); } };
if (srv) await new Promise<void>((ready, no) => {
  setTimeout(() => no(new Error("the server did not start")), 60000).unref(); srv.stderr.on("data", (d) => console.error(String(d)));
  srv.stdout.on("data", (d) => {
    rest += d; const lines = rest.split("\n"); rest = lines.pop()!;
    for (const l of lines) if (l.startsWith("METER ")) note(JSON.parse(l.slice(6))); else ready();
  });
});
const web = (AT ?? `http://localhost:${PORT}`).replace(/\/$/, "");
for (let i = 0; i < 100; i++) { if (await fetch(web + "/healthz").then((r) => r.ok, () => false)) break; await wait(100); } // a server in Linux can be reached a moment later
const bots = Array.from({ length: MAX_PLAYERS }, (_, i) => new Bot(web.replace("http", "ws") + "/ws", "Bot " + (i + 1)));
for (const b of bots) { await b.join(b === bots[0] ? undefined : bots[0].code); b.parked = STILL; b.quiet = !!process.env.QUIET; }
bots[0].send({ t: "start", mode, mins: 5 });
while (bots[0].round.phase !== "play") await wait(20);
await wait(1500); bots.forEach((b) => { b.bytes = 0; b.late = []; }); part = "calm"; if (AT) setInterval(() => note({ took: [], late: bots[0].late.splice(0), cpu: NaN, mb: NaN }), 1000);
while (bots[0].round.phase === "play") { if (part === "calm" && bots[0].round.until - Date.now() < bots[0].round.frenzy) part = "wild"; await wait(50); }
part = "";

// Friends are shown 110 ms and zombies 180 ms late, so a tick may come about 60 ms late before anybody can see it.
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, high = (a: number[], share = 1) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * share))] ?? NaN;
const rows: [string, (s: typeof seen) => number][] = [
  ["ms per tick, average", (s) => mean(s.flatMap((x) => x.meter.took))], ["ms per tick, slowest 1 in 100", (s) => high(s.flatMap((x) => x.meter.took), 0.99)], ["ms per tick, slowest", (s) => high(s.flatMap((x) => x.meter.took))],
  ["ticks late by, slowest 1 in 100", (s) => high(s.flatMap((x) => x.meter.late), 0.99)], ["% of ticks late enough to see", (s) => mean(s.flatMap((x) => x.meter.late.map((l) => (l > 60 ? 100 : 0))))], ["% of one processor, everything", (s) => mean(s.map((x) => x.meter.cpu))], ["memory, MB", (s) => high(s.map((x) => x.meter.mb))],
  ["KB a second per player, average", (s) => mean(s.flatMap((x) => x.data))], ["KB a second per player, most", (s) => high(s.flatMap((x) => x.data))],
  ["zombies near a player, average", (s) => mean(s.flatMap((x) => x.near))], ["zombies near a player, most", (s) => high(s.flatMap((x) => x.near))], ["zombies known to anyone, most", (s) => high(s.map((x) => x.known))],
];
const show = (v: number, w: number) => (Number.isNaN(v) ? "-" : v.toFixed(2)).padStart(w);
console.log(`${mode}, ${AT ? "on " + AT : seconds + " seconds"}, 6 players${STILL ? " standing still" : ""}. Kills: ${bots.map((b) => b.kills).join(" ")}. Shots: ${bots.map((b) => b.fired).join(" ")}. Corrections: ${bots.reduce((n, b) => n + b.fixes, 0)}\n${"".padEnd(34)}${"before".padStart(9)}${"wild part".padStart(11)}`);
for (const [name, f] of rows) console.log(name.padEnd(34) + show(f(seen.filter((x) => !x.wild)), 9) + show(f(seen.filter((x) => x.wild)), 11));
bots.forEach((b) => b.leave()); srv?.kill(); process.exit();
