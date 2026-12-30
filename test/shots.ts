// Pictures and frame times from the same 4 places, to compare the graphics before and after a change.
// Usage, after "npm run build":  npx tsx test/shots.ts <folder> <label> [low,medium,high] [fast|slow]
// "slow" uses the laptop's built-in graphics chip. Runs its own small server and its own hidden Chrome.
import { mkdirSync } from "node:fs";
import { fromYaw } from "../shared/math";
import { World } from "../shared/world";
import { CHASE, DOWN, WANDER } from "../shared/zombies";
import { ZOMBIES, zombieInfo, type ZombieInfo } from "../zombies/list";
import { browser, stage, wait } from "./stage";

const [dir = "shots", label = "now", levels = "low", gpu = "fast"] = process.argv.slice(2);
const world = new World();

// ---------- the 4 places: searched on the fixed island, so they are the same every time ----------
interface Place { x: number; z: number; yaw: number }
const trees = world.props.filter((p) => p.type === "pine" || p.type === "deadtree"), houses = world.props.filter((p) => p.type === "house");
const ahead = (s: Place, f: number, left: number): [number, number] => [s.x + Math.sin(s.yaw) * f + Math.cos(s.yaw) * left, s.z + Math.cos(s.yaw) * f - Math.sin(s.yaw) * left];
const clear = (x: number, z: number, r: number) => world.props.every((p) => Math.hypot(p.x - x, p.z - z) > r + (p.type === "house" ? 4 : 0));
const inView = (list: typeof trees, s: Place, from: number, to: number) => list.filter((p) => {
  const dx = p.x - s.x, dz = p.z - s.z, f = dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw), l = dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw);
  return f > from && f < to && Math.abs(l) < f * 0.75;
}).length;
const h = (at: [number, number]) => world.ground(...at).h;
function best(score: (s: Place) => number): Place {
  let top = -1, out: Place = { x: 0, z: 0, yaw: 0 };
  for (let x = -200; x <= 200; x += 5) for (let z = -200; z <= 200; z += 5) {
    const g = world.ground(x, z);
    if (g.h < 1.3 || g.n[1] < 0.975 || !clear(x, z, 3.5)) continue;
    for (let k = 0; k < 16; k++) {
      const s = { x, z, yaw: (k / 16) * Math.PI * 2 };
      // Nothing between the camera and the car, or right in front of it.
      if (![-7, -4, 5, 9].every((f) => clear(...ahead(s, f, 0), 2.6)) || Math.abs(h(ahead(s, -7, 0)) - g.h) > 1.2) continue;
      const v = score(s); if (v > top) { top = v; out = s; }
    }
  }
  return out;
}
const r = world.roads[52];
const PLACES: Record<string, Place> = {
  road: { x: r.x, z: r.z, yaw: Math.atan2(r.dx, r.dz) },
  forest: best((s) => (world.roadDist(s.x, s.z) > 14 ? inView(trees, s, 8, 45) : 0)),
  village: best((s) => (Math.hypot(s.x + 6, s.z - 6) < 65 ? inView(houses, s, 14, 60) * 10 + inView(trees, s, 8, 40) * 0.1 : 0)),
  beach: best((s) => { const g = world.ground(s.x, s.z).h; return g < 2.4 && [15, 30, 50].every((f) => h(ahead(s, f, f * 0.7)) < -0.5 && h(ahead(s, f, -f * 0.4)) > 0.8) ? 10 + inView(world.props, s, 8, 50) : 0; }),
};

// ---------- the scene ----------
let here = PLACES.road;
const [WALKER, RUNNER, GIANT] = ["walker", "runner", "giant"].map(zombieInfo);
const cast: [ZombieInfo, number, number, number][] = [[WALKER, CHASE, 10, 3], [RUNNER, CHASE, 12, -2.5], [WALKER, DOWN, 8, 4.5], [WALKER, WANDER, 24, 5], [WALKER, WANDER, 38, -9], [RUNNER, WANDER, 55, 6], [GIANT, CHASE, 21, -1]];
const carAt = (x: number, z: number, yaw: number) => [x, h([x, z]) + 0.85, z, ...fromYaw(yaw), 0, 0, 0, 0, 0];
const server = await stage({
  players: [{ name: "You", color: 0, car: "buggy", kills: 3 }, { name: "Friend", color: 1, car: "dusti", kills: 8 }], left: 300,
  scene: () => ({
    cars: [[2, carAt(...ahead(here, 9, -5), here.yaw + 2.5)]],
    z: cast.flatMap(([kind, st, f, l], i) => { const [x, y] = ahead(here, f, l); return [i + 1, ZOMBIES.indexOf(kind) * 8 + st, Math.round(x * 10), Math.round(y * 10), Math.round(((here.yaw + Math.PI) / 6.2832) * 64) & 63, 0, 0]; }),
  }),
});

mkdirSync(dir, { recursive: true });
for (const level of levels.split(",")) { // a new Chrome for each level, because one that runs for long stops making pictures
  const page = await browser(1600, 900, gpu === "slow");
  try {
    await page.open(server.url, level); if (level === levels.split(",")[0]) console.log(await page.chip());
    await page.shot(`${dir}/${label}-${level}-menu.png`); await page.join();
    await page.run(`document.head.append(Object.assign(document.createElement("style"),{textContent:"#hud{visibility:hidden}"}))`);
    const times: string[] = [];
    for (const [name, place] of Object.entries(PLACES)) {
      here = place; server.send({ t: "fix", s: carAt(place.x, place.z, place.yaw) }); await wait(1700);
      await page.shot(`${dir}/${label}-${level}-${name}.png`);
      // One pixel is read back every frame, so the graphics card has really finished before the clock stops.
      const ms = await page.run(`new Promise(ok=>{const t=[],px=new Uint8Array(4);let l=0;const f=()=>{__gl.readPixels(0,0,1,1,__gl.RGBA,__gl.UNSIGNED_BYTE,px);const n=performance.now();if(l)t.push(n-l);l=n;if(t.length<240)requestAnimationFrame(f);else{t.sort((a,b)=>a-b);ok([t[120],t[228]])}};requestAnimationFrame(f)})`);
      times.push(`${name} ${ms[0].toFixed(1)} (slowest 5%: ${ms[1].toFixed(1)})`);
    }
    console.log(`${label} ${level}, ms per frame at 1600x900: ${times.join(", ")}; sharpness ${await page.run("__zc().scale")}`);
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await page.close(); }
}
server.close();
process.exit();
