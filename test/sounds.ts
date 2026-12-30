// Plays every scene of the hidden sound page silently in a hidden Chrome and measures it: errors, clipping, loudness, and how many sounds at once.
// npx tsx test/sounds.ts [folder for WAV files] [only scenes with this in their name], after npm run build
import { mkdirSync, writeFileSync } from "node:fs";
import { browser, stage, wait } from "./stage";
const [folder, only = ""] = process.argv.slice(2), S = await stage({ players: [], left: 60, scene: () => ({ cars: [], z: [] }) }), B = await browser(1200, 900, false); let bad = 0;
if (folder) mkdirSync(folder, { recursive: true });
await B.cmd("Page.navigate", { url: S.url + "/?sounds" }); for (let i = 0; i < 80 && !(await B.run("window.__sounds?.made()")); i++) await wait(250);
const names: string[] = await B.run("__sounds.scenes"), most: number = await B.run("__sounds.most");
for (const [i, name] of names.entries()) {
  if (!name.includes(only)) continue; const t = performance.now(), r = await B.run(`__sounds.check(${i}, ${!!folder})`), wrong = !r || r.bad || r.peak >= 0.99 || r.sounds > most; if (wrong) bad++;
  console.log(`${wrong ? "WRONG " : ""}${name.padEnd(34)} peak ${r.peak.toFixed(2)} (before the limiter ${r.raw.toFixed(2)}, it takes away up to ${r.pressed.toFixed(1)} dB)  loudest ${r.loud.toFixed(1)} dB, average ${r.mean.toFixed(1)} dB  left ${Math.round(r.left * 100)}%  at most ${r.sounds} sounds  ${((performance.now() - t) / 1000).toFixed(1)} s`);
  if (folder) { const d = Buffer.from(r.wav, "base64"), h = Buffer.alloc(44); h.write("RIFF"); h.writeUInt32LE(36 + d.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(32000, 24); h.writeUInt32LE(128000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(d.length, 40); writeFileSync(`${folder}/${String(i + 1).padStart(2, "0")} ${name.replace(/[^\w ]/g, "")}.wav`, Buffer.concat([h, d])); }
}
await B.close(); S.close(); console.log(bad ? `${bad} scenes are wrong` : "No errors and no clipping"); process.exit(bad ? 1 : 0);
