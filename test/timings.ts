// How long every effect takes in the busiest moment: the final minute, with 6 cars circling close together and 105 zombies and a giant around them.
// Usage, after "npm run build":  npx tsx test/timings.ts <label> [low,medium,high] [fast|slow] [picture folder]
// Everyone follows the same track every time, and all times are averages over a whole lap, so two runs can be compared.
// ONLY_PARTS=1 stops after the times per part, for trying things out quickly.
// HORDE=316 takes as many zombies as the final minute of Battlefield has, in its mode and half of them hurt.
// PROFILE=1 shows only where our own code on the processor spends its time: milliseconds for each picture, by function.
// SLIDE=1 lets all 6 cars slide sideways in a ring the whole time: the most smoke there can be.
// FIRE=1 with HORDE=316: all six guns fire all the time.
// HURT=1 with HORDE=316: all six cars are badly damaged and lose health all the time. WRECKS=1 with it: five burning wrecks as well.
// WEAK=4 makes the processor look 4 times slower to the game. Only that: the graphics chip stays as fast as it is, so with "slow" and Low this is a guess at a weak laptop, not a measurement of one.
// The graphics chip's own clock is read for every part of the picture. "slow" uses the laptop's built-in graphics chip.
import { mkdirSync } from "node:fs";
import { CARS } from "../cars/list";
import { forwardSpeed, newCar, STEP, stepCar } from "../shared/car";
import { fromYaw } from "../shared/math";
import { pack, type GunView } from "../shared/protocol";
import { World } from "../shared/world";
import { CHASE, WANDER } from "../shared/zombies";
import { ZOMBIES, zombieInfo, type ZombieInfo } from "../zombies/list";
import { browser, stage, wait } from "./stage";

const [label = "now", levels = "low,medium,high", gpu = "fast", dir] = process.argv.slice(2), world = new World(), W = 1920, H = 1080;

// ---------- the cars: full steering and about 35 km/h, in an open place between 76 trees ----------
const start = { x: 6, z: -66, yaw: 0 }, mid = { x: 14, z: -78 }, ride: number[][] = [], car = newCar([start.x, world.ground(start.x, start.z).h + 0.9, start.z], start.yaw);
for (let i = 0; i < 80 / STEP; i++) { if (i % 6 === 0) ride.push(pack(car.p, car.q, car.v, car.steer, car.slide) as number[]); stepCar(car, { throttle: forwardSpeed(car) < 10 ? 1 : 0, steer: 1, handbrake: false }, world); }

// ---------- the zombies: the most the server ever makes for 6 players. The same every time. ----------
const [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo);
const MANY = Number(process.env.HORDE) || 106, NEAR = Math.round(MANY * 30 / 106), MIDDLE = Math.round(MANY * 66 / 106); // how many close by, and at middle distance
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), horde: { a: number; r: number; kind: ZombieInfo }[] = [];
while (horde.length < MANY) {
  const n = horde.length, r = n < NEAR ? 14 + rnd() * 24 : n < MIDDLE ? 38 + rnd() * 35 : 73 + rnd() * 60, a = rnd() * 6.28;
  if (world.ground(mid.x + Math.sin(a) * r, mid.z + Math.cos(a) * r).h > 1) horde.push({ a, r, kind: n === 5 ? GIANT : rnd() < 0.22 ? RUNNER : WALKER });
}
const SLIDE = !!process.env.SLIDE, RING = 11, SPEED = 13;
const slid = (t: number, i: number) => { const a = (t * SPEED) / RING + i * 1.047, x = mid.x + Math.sin(a) * RING, z = mid.z + Math.cos(a) * RING; return pack([x, world.ground(x, z).h + 0.85, z], fromYaw(a + 2.4), [Math.cos(a) * SPEED, 0, -Math.sin(a) * SPEED], 0.3, 1) as number[]; };
const t0 = Date.now(), at = (t: number) => ride[Math.min(ride.length - 1, Math.floor(t * 20) + 80)], players = Array.from({ length: 6 }, (_, i) => ({ name: i ? "Friend " + i : "You", color: i, car: CARS[i % CARS.length].id, kills: i }));
const server = await stage({
  players, left: 75, mode: MANY > 106 ? "battlefield" : "normal",
  scene: () => {
    const t = (Date.now() - t0) / 1000;
    return {
      ...(process.env.HURT ? { mine: 30 + Math.round((1 - (t / 6) % 1) * 40) } : {}), cars: players.slice(1).map((_, i): [number, number[], GunView?, number?] => {
        const car = SLIDE ? slid(t, i + 1) : at(t + [0.75, 1.3, 1.9, -0.9, 3][i]);
        return [i + 2, car, process.env.FIRE ? [Math.round(Math.sin(t / 3 + i) * 3100), -30, Math.floor(t * 10), 0] : undefined, process.env.HURT ? (process.env.WRECKS && t % 15 < 0.5 ? 0 : 20 + i * 12) : undefined];
      }),
      z: horde.flatMap(({ a, r, kind }, i) => { // they walk in circles around the cars
        const speed = i < NEAR ? 4 : 1.2, b = a + (((i & 1) * 2 - 1) * t * speed) / r, x = mid.x + Math.sin(b) * r, z = mid.z + Math.cos(b) * r;
        return [i + 1, ZOMBIES.indexOf(kind) * 8 + (i < NEAR ? CHASE : WANDER), Math.round(x * 10), Math.round(z * 10), (Math.round(((b + ((i & 1) * 2 - 1) * 1.57) / 6.2832) * 64) & 63) + (MANY > 106 && i & 1 ? 128 * (30 + (i * 37) % 200) : 0), 0, 0];
      }),
    };
  },
});

const results: Record<string, Record<string, number>> = {};
for (const level of levels.split(",")) {
  const page = await browser(W, H, gpu === "slow");
  try {
    await page.open(server.url, level); if (level === levels.split(",")[0]) console.log(await page.chip()); await page.join();
    const lead = setInterval(() => server.send({ t: "fix", s: SLIDE ? slid((Date.now() - t0) / 1000, 0) : at((Date.now() - t0) / 1000) }), 50);
    await page.run(`for (const code of ["KeyW", "KeyA"]) dispatchEvent(new KeyboardEvent("keydown", { code }))`);
    if (process.env.WEAK) await page.cmd("Emulation.setCPUThrottlingRate", { rate: Number(process.env.WEAK) });
    if (process.env.FIRE) { // the first click locks the mouse, the second one fires. A full gun again every 3 seconds.
      await page.cmd("Emulation.setFocusEmulationEnabled", { enabled: true }); await page.cmd("Page.bringToFront"); const click = `document.getElementById("view").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }))`;
      await page.run(click); await wait(400); await page.run(click); setInterval(() => server.send({ t: "gun", at: 0, loaded: 100, spare: 400, ready: 0, full: 0, heat: 1, shots: Date.now() % 1000 }), 3000).unref();
    }
    await wait(process.env.FIRE ? 4600 : 5000);
    if (process.env.PROFILE) {
      await page.cmd("Profiler.enable"); await page.cmd("Profiler.setSamplingInterval", { interval: 200 }); await page.run("window.__n = 0; (function f() { __n++; requestAnimationFrame(f); })()");
      await page.cmd("Profiler.start"); const n0 = await page.run("__n"); await wait(5000); const n = (await page.run("__n")) - n0, { profile } = await page.cmd("Profiler.stop"); clearInterval(lead);
      const by = new Map<number, any>(profile.nodes.map((x: any) => [x.id, x])), sum = new Map<string, number>();
      profile.samples.forEach((id: number, i: number) => { const c = by.get(id).callFrame, k = `${c.functionName || "(no name)"} ${c.lineNumber + 1}:${c.columnNumber}`; sum.set(k, (sum.get(k) ?? 0) + profile.timeDeltas[i] / 1000 / n); });
      console.log(`${level}, ${MANY} zombies, ${n} pictures\n` + [...sum].filter(([k]) => !/^\((idle|program)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 22).map(([k, v]) => v.toFixed(3).padStart(8) + "  " + k).join("\n")); continue;
    }
    if (dir) { mkdirSync(dir, { recursive: true }); await page.shot(`${dir}/${label}-${level}-final-minute.png`); }
    results[level] = await page.run(`(async () => {
      const gl = __gl, R = __zc().R, X = gl.getExtension("EXT_disjoint_timer_query_webgl2"), out = {}, middle = (a) => a.sort((x, y) => x - y)[a.length >> 1], mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1), LAP = 6000;
      const each = (work, ms = LAP) => new Promise((ok) => { const end = performance.now() + ms, g = () => { work(); if (performance.now() < end) requestAnimationFrame(g); else ok(); }; requestAnimationFrame(g); });
      const draw = R.render.bind(R); R.render = (...a) => { const [eye, look,, car] = a, d = look.map((v, i) => v - eye[i]), l = Math.hypot(...d); a[12] = { v: d.map((v) => v / l * 32), car }; draw(...a); }; // as if at full speed, for the blur
      const sharp = R.scale; Object.defineProperty(R, "scale", { get: () => 1, set() {} }); // the game would lower it on a slow computer, and then two runs could not be compared
      if (X && "probe" in R) { // every part of the picture gets its own clock
        const open = [], sums = {}; let on = false, frames = 0;
        R.probe = (part) => { if (on) gl.endQuery(X.TIME_ELAPSED_EXT); on = !!part; if (!part) return void frames++; const q = gl.createQuery(); gl.beginQuery(X.TIME_ELAPSED_EXT, q); open.push([part, q]); };
        const read = () => { while (open.length && gl.getQueryParameter(open[0][1], gl.QUERY_RESULT_AVAILABLE)) { const [part, q] = open.shift(); if (!gl.getParameter(X.GPU_DISJOINT_EXT)) sums[part] = (sums[part] ?? 0) + gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); } };
        await each(read); R.probe = undefined; await each(read, 300); for (const k in sums) out[k] = sums[k] / frames; out["ALL PARTS"] = mean(Object.values(sums)) * Object.keys(sums).length / frames;
      }
      if (${!!process.env.ONLY_PARTS}) return out;
      // Our own code on the processor, without waiting for the graphics chip.
      const real = requestAnimationFrame, js = []; window.requestAnimationFrame = (fn) => real((t) => { const a = performance.now(); fn(t); js.push(performance.now() - a); });
      await new Promise((ok) => setTimeout(ok, LAP)); window.requestAnimationFrame = real; out["OUR CODE"] = middle(js);
      // Free running: how often a new picture really comes, without a limit from the screen.
      const t = []; let l = 0; await each(() => { const n = performance.now(); if (l) t.push(n - l); l = n; }); out["WHOLE FRAME"] = mean(t); out["pictures a second"] = 1000 / mean(t);
      // Once more, but waiting for the graphics chip after every picture: slower, but it shows how even the frames are.
      const e = [], px = new Uint8Array(4); l = 0; await each(() => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const n = performance.now(); if (l) e.push(n - l); l = n; }); out["one by one: middle"] = middle(e); out["one by one: slowest 5%"] = e[Math.floor(e.length * .95)];
      out["zombies near"] = __zc().zombies.length; out["sharpness it chose"] = sharp; return out;
    })()`); clearInterval(lead);
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await page.close(); }
}
const rows = [...new Set(Object.values(results).flatMap((r) => Object.keys(r ?? {})))];
console.log(`${label}: milliseconds per frame at ${W}x${H}\n${"".padEnd(26)}${levels.split(",").map((l) => l.padStart(9)).join("")}`);
for (const k of rows) console.log(k.padEnd(26) + levels.split(",").map((l) => (results[l]?.[k] === undefined ? "-" : results[l][k].toFixed(2)).padStart(9)).join(""));
server.close();
process.exit();
