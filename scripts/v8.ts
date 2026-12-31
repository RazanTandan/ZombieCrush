// Makes the raw loops of Ghost's V8 engine with Engine Sound Synth (MIT licence, see CREDITS.md). Only needed after changing the numbers below.
// 1. npx tsx scripts/v8.ts   plays the synth in a hidden Chrome and writes sounds-raw/v8/.   2. node scripts/sounds.mjs v8   makes sounds/v8.mp3 from that.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { browser } from "../test/stage";

/** The engine: our own, not one of the real cars that come with the synth. Its uneven beat comes from the order in which the eight cylinders fire, and from pipes that are not equally long. */
const GHOST = {
  "engine.layout": "V8cross", "engine.idle": 720, "engine.redline": 5600, "engine.limiter": 5900, "engine.firingOrder": "1-8-4-3-6-5-7-2", "engine.bankA": "1,3,5,7",
  "engine.basePitch": 37, "engine.sweepStart": 2.7, "engine.sweepTime": 34, "engine.decay": 30, "engine.pitchRise": 6, "engine.body": 0.55, "engine.bankInterval": 1.6, "engine.headerSpread": 2.4, "engine.cylVariance": 0.24, "engine.cylPitch": 0.7,
  "engine.click": 0.3, "engine.harmonics": 0.2, "engine.pressure": 0.9, "engine.jitterTime": 2.6, "engine.jitterAmp": 7, "engine.cycleVar": 0.7, "engine.idleRough": 3.5, "engine.idleWobble": 22,
  "exhaust.length": 1.9, "exhaust.diameter": 70, "exhaust.feedback": 0.42, "exhaust.muffler": 0.2, "exhaust.bankDelay": 0.5, "exhaust.crossover": 0.05, "exhaust.noise": 0.3, "exhaust.scream": 0.2, "exhaust.resonatorFreq": 120, "exhaust.resonatorGain": 3,
  "dist.drive": 2.4, "dist.rpmDrive": 2.6, "dist.loadDrive": 3.4, "dist.asym": 0.2, "eq.gainHi": 4, "eq.loadLow": 6, "intake.level": 0.6,
  "acc.belt": 0, "acc.alternator": 0, "acc.injectors": 0, "acc.fuelPump": 0, "vib.panels": 0, "vib.exhaust": 0, "vib.lash": 0, "trans.whine": 0,
};
/** Explosions a second (turns a minute divided by 15, because eight cylinders fire four times in every turn), and how many seconds. */
export const SPEEDS: [string, number, number, number][] = [["idle", 48, 0.06, 6], ...[78, 128, 210, 340].flatMap((hz): [string, number, number, number][] => [["on", hz, 1, 4.5], ["off", hz, 0, 3.5]])];

const ROOT = "sounds-raw/engine-sound-synth", http = createServer((q, res) => { const f = q.url!.split("?")[0]; if (f === "/") return void res.writeHead(200, { "content-type": "text/html" }).end("<title>v8</title>"); if (!/^\/js\/[\w/-]+\.js$/.test(f)) return void res.writeHead(404).end(); res.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(ROOT + f)); });
await new Promise<void>((ok) => http.listen(0, "127.0.0.1", ok)); const page = await browser(400, 300, false); mkdirSync("sounds-raw/v8", { recursive: true });
try {
  await page.cmd("Page.navigate", { url: `http://127.0.0.1:${(http.address() as any).port}/` }); await new Promise((r) => setTimeout(r, 800));
  for (const [name, hz, gas, seconds] of SPEEDS) {
    // One second to settle first, and half a second more at the end, which sounds.mjs blends into the beginning.
    const raw = await page.run(`(async()=>{const{renderStems,mixStems}=await import("/js/export.js"),{DEFAULTS}=await import("/js/presets.js"),params={...DEFAULTS,...${JSON.stringify(GHOST)}},ch=await renderStems({params,sr:32000,seconds:${seconds + 1.5 + 1},rpm:${hz * 15},thr:${gas},seed:${Math.round(hz) + gas * 7 + 1}}),[l,r]=mixStems(ch,params,{mute:{pops:true,transmission:true,chassis:true}}),m=l.map((v,i)=>(v+r[i])/2),b=new Uint8Array(m.buffer);let s="";for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s)})()`) as string;
    const x = Buffer.from(raw, "base64"); writeFileSync(`sounds-raw/v8/${name}-${hz}.f32`, x); const f = new Float32Array(x.buffer.slice(x.byteOffset, x.byteOffset + x.length)); let peak = 0, sum = 0; for (const v of f) { peak = Math.max(peak, Math.abs(v)); sum += v * v; } console.log(name, hz, `${(f.length / 32000).toFixed(1)} s, highest ${peak.toFixed(2)}, average ${Math.sqrt(sum / f.length).toFixed(3)}`);
  }
} finally { await page.close(); http.close(); }
process.exit();
