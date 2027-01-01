// How long cars last in Battlefield: full rounds of 5 minutes on the built server, all at the same time, with simulated players.
// Usage, after "npm run build":  npx tsx test/balance.ts [players] [players] ...    One word for each round, one letter for each player. Without words: five rounds of gggggr.
//   g drives and shoots, and gets crates. r only rams. s is careless: it stops near zombies and shoots from there.
// SECONDS=60 makes it shorter, for trying things out. PORT=3500 takes other ports than 3411 and up.
// What the owner wants: 1 to 3 deaths for each player in 5 minutes, and 2 to 3 minutes for a car that moves and fights well. Real people play differently, so this is only a guide.
import { spawn } from "node:child_process";
import { Bot } from "./bot";

const words = process.argv.slice(2), rounds = words.length ? words : Array(5).fill("gggggr") as string[], seconds = process.env.SECONDS ?? "300", first = Number(process.env.PORT ?? 3411), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** driven: how long it had a car that was not a wreck. weak: how much of that time below 60% health. */
interface Result { round: number; style: string; kills: number; deaths: number; lives: number[]; driven: number; weak: number; fixes: number; late: number }

async function play(styles: string, n: number): Promise<Result[]> {
  const port = String(first + n), srv = spawn("node", ["dist/server.mjs"], { env: { ...process.env, PORT: port, ZC_ROUND_SECONDS: seconds } }); srv.stderr.on("data", (d) => console.error(String(d)));
  for (let i = 0; i < 100; i++) { if (await fetch(`http://localhost:${port}/healthz`).then((r) => r.ok, () => false)) break; await wait(100); }
  const bots = [...styles].map((style, i) => ({ style, b: new Bot(`ws://localhost:${port}/ws`, style + (i + 1)), driven: 0, weak: 0 })), host = bots[0].b;
  for (const { b, style } of bots) { await b.join(b === host ? undefined : host.code); b.quiet = style === "r"; b.bait = style === "s"; }
  host.send({ t: "start", mode: "battlefield", mins: 5 }); while (host.round.phase !== "play") await wait(20); bots.forEach((x) => { x.b.late = []; });
  while (host.round.phase === "play") { await wait(250); for (const x of bots) if (x.b.left) { x.driven += 0.25; if (x.b.left < 0.6) x.weak += 0.25; } }
  const out = bots.map(({ b, style, driven, weak }) => ({ round: n + 1, style, kills: b.kills, deaths: b.wrecks, lives: b.lives, driven, weak, fixes: b.fixes, late: b.late.sort((x, y) => x - y)[Math.floor(b.late.length * 0.999)] }));
  bots.forEach((x) => x.b.leave()); srv.kill(); return out;
}

const all = (await Promise.all(rounds.map(play))).flat(), sum = (a: number[]) => a.reduce((x, y) => x + y, 0), mean = (a: number[]) => sum(a) / (a.length || 1);
rounds.forEach((styles, i) => { const r = all.filter((x) => x.round === i + 1); console.log(`round ${i + 1}, ${styles}: deaths ${r.map((x) => x.deaths).join(" ")}, kills ${r.map((x) => x.kills).join(" ")}`); });
const NAMES: Record<string, string> = { g: "drive and shoot", r: "only ram", s: "stop and shoot" };
console.log(`\n${"".padEnd(18)}players  deaths each  with 1 to 3  driven per death, s  destroyed cars lasted, s  below 60% health  kills`);
for (const s of ["", ...new Set(all.map((x) => x.style))]) {
  const r = all.filter((x) => !s || x.style === s), lives = r.flatMap((x) => x.lives);
  console.log((s ? NAMES[s] : "everybody").padEnd(18) + [[String(r.length), 7], [mean(r.map((x) => x.deaths)).toFixed(2), 13], [String(r.filter((x) => x.deaths > 0 && x.deaths < 4).length), 13], [lives.length ? (sum(r.map((x) => x.driven)) / lives.length).toFixed(0) : "-", 21], [lives.length ? mean(lives).toFixed(0) : "-", 26], [`${((100 * sum(r.map((x) => x.weak))) / sum(r.map((x) => x.driven))).toFixed(0)}%`, 18], [mean(r.map((x) => x.kills)).toFixed(0), 7]].map(([v, w]) => String(v).padStart(Number(w))).join(""));
}
console.log(`\ncorrections of a position: ${sum(all.map((x) => x.fixes))}. Slowest 1 in 1000 ticks: ${Math.max(...all.map((x) => x.late)).toFixed(0)} ms late`); // far above 60 ms this PC was too busy, and the numbers don't count
process.exit();
