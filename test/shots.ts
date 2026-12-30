// Pictures and frame times from the same 4 places, to compare the graphics before and after a change.
// Usage, after "npm run build":  npx tsx test/shots.ts <folder> <label> [low,medium,high] [fast|slow]
// "slow" uses the laptop's built-in graphics chip. Runs its own small server and its own hidden Chrome.
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { WebSocketServer } from "ws";
import { fromYaw } from "../shared/math";
import { World } from "../shared/world";
import { CHASE, DOWN, GIANT, RUNNER, WALKER, WANDER } from "../shared/zombies";

const [dir = "shots", label = "now", levels = "low", gpu = "fast"] = process.argv.slice(2);
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), world = new World();

// ---------- the 4 places: searched on the fixed island, so they are the same every time ----------
interface Place { x: number; z: number; yaw: number }
const trees = world.props.filter((p) => p.type === "pine" || p.type === "dead"), houses = world.props.filter((p) => p.type === "house");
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

// ---------- a server that only shows a fixed scene ----------
let here = PLACES.road, socket: any;
const cast: [number, number, number, number][] = [[WALKER, CHASE, 10, 3], [RUNNER, CHASE, 12, -2.5], [WALKER, DOWN, 8, 4.5], [WALKER, WANDER, 24, 5], [WALKER, WANDER, 38, -9], [RUNNER, WANDER, 55, 6], [GIANT, CHASE, 21, -1]];
const http = createServer((q, res) => {
  const js = q.url!.startsWith("/game.js");
  res.writeHead(200, { "content-type": js ? "text/javascript" : "text/html" }).end(readFileSync(js ? "dist/public/game.js" : "dist/public/index.html"));
});
await new Promise<void>((ok) => http.listen(0, ok));
const url = `http://localhost:${(http.address() as any).port}`;
const carAt = (x: number, z: number, yaw: number) => [x, h([x, z]) + 0.85, z, ...fromYaw(yaw), 0, 0, 0, 0, 0];
new WebSocketServer({ server: http, path: "/ws" }).on("connection", (ws: any) => {
  socket = ws;
  const send = (o: object) => ws.send(JSON.stringify(o));
  ws.on("message", (raw: Buffer) => {
    const m = JSON.parse(raw.toString());
    if (m.t !== "create") return;
    send({ t: "welcome", id: 1, code: "SHOT", players: [{ id: 1, name: "You", color: 0, car: 0, slot: 0, kills: 3 }, { id: 2, name: "Friend", color: 1, car: 2, slot: 1, kills: 8 }] });
    send({ t: "round", at: Date.now(), round: { phase: "play", until: Date.now() + 3e5, mins: 5, frenzy: 6e4, host: 1 } });
  });
  const timer = setInterval(() => {
    const z = cast.flatMap(([kind, st, f, l], i) => { const [x, y] = ahead(here, f, l); return [i + 1, kind * 8 + st, Math.round(x * 10), Math.round(y * 10), Math.round(((here.yaw + Math.PI) / 6.2832) * 64) & 63, 0, 0]; });
    send({ t: "snap", at: Date.now(), cars: [[2, carAt(...ahead(here, 9, -5), here.yaw + 2.5)]], z });
  }, 100);
  ws.on("close", () => clearInterval(timer));
});

// ---------- Chrome: a new one for each level, because one that runs for long stops making pictures ----------
for (const level of levels.split(",")) {
const profile = mkdtempSync(`${tmpdir()}/zc-shots-`), chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--window-size=1600,900",
  "--disable-frame-rate-limit", "--disable-gpu-vsync", gpu === "slow" ? "--force_low_power_gpu" : "--force_high_performance_gpu", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
try {
  const port = await new Promise<string>((ok, no) => { let s = ""; chrome.stderr!.on("data", (d) => { s += d; const m = /127\.0\.0\.1:(\d+)/.exec(s); if (m) ok(m[1]); }); setTimeout(() => no(new Error("Chrome did not start")), 15000); });
  const list: any[] = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
  let id = 0; const pending = new Map<number, (v: any) => void>();
  ws.onmessage = (e) => { const m = JSON.parse(e.data as string); if (m.id) { if (m.error && !/capture screenshot/.test(m.error.message)) console.log("CHROME ERROR", JSON.stringify(m.error)); pending.get(m.id)?.(m.result); } else if (["Runtime.exceptionThrown", "Runtime.consoleAPICalled", "Inspector.targetCrashed"].includes(m.method) || (m.method === "Log.entryAdded" && m.params.entry.level === "error")) console.log("PAGE ERROR", JSON.stringify(m.params).slice(0, 600)); };
  const cmd = (method: string, params = {}) => new Promise<any>((ok) => { pending.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression: string) => (await cmd("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;
  const shot = async (name: string) => { // hidden Chrome sometimes refuses a picture on the built-in graphics chip: try again
    for (let i = 0; i < 8; i++) {
      const png = (await cmd("Page.captureScreenshot", { format: "png" }))?.data;
      if (png) return writeFileSync(`${dir}/${name}.png`, Buffer.from(png, "base64"));
      await wait(400);
    }
    throw new Error("no picture of " + name);
  };
  mkdirSync(dir, { recursive: true });
  await cmd("Runtime.enable"); await cmd("Log.enable"); await cmd("Page.enable");
  await cmd("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await cmd("Page.addScriptToEvaluateOnNewDocument", { source: `const G=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(...a){const c=G.apply(this,a);if(a[0]==="webgl2"&&this.id==="view")window.__gl=c,this.addEventListener("webglcontextlost",()=>console.error("GRAPHICS LOST"));return c}` });
  await cmd("Page.navigate", { url }); await wait(1500);
  {
    await run(`localStorage.setItem("zc-graphics", ${JSON.stringify(level)})`); await cmd("Page.navigate", { url }); await wait(2000);
    if (level === levels.split(",")[0]) console.log(await run(`(()=>{const e=__gl.getExtension("WEBGL_debug_renderer_info");return __gl.getParameter(e.UNMASKED_RENDERER_WEBGL)})()`));
    await shot(`${label}-${level}-menu`);
    await run(`document.getElementById("name").value="You";document.getElementById("create").click()`); await wait(700);
    await run(`document.head.append(Object.assign(document.createElement("style"),{textContent:"#hud{visibility:hidden}"}))`);
    const times: string[] = [];
    for (const [name, place] of Object.entries(PLACES)) {
      here = place; socket.send(JSON.stringify({ t: "fix", s: carAt(place.x, place.z, place.yaw) })); await wait(1700);
      await shot(`${label}-${level}-${name}`);
      // One pixel is read back every frame, so the graphics card has really finished before the clock stops.
      const ms = await run(`new Promise(ok=>{const t=[],px=new Uint8Array(4);let l=0;const f=()=>{__gl.readPixels(0,0,1,1,__gl.RGBA,__gl.UNSIGNED_BYTE,px);const n=performance.now();if(l)t.push(n-l);l=n;if(t.length<240)requestAnimationFrame(f);else{t.sort((a,b)=>a-b);ok([t[120],t[228]])}};requestAnimationFrame(f)})`);
      times.push(`${name} ${ms[0].toFixed(1)} (slowest 5%: ${ms[1].toFixed(1)})`);
    }
    console.log(`${label} ${level}, ms per frame at 1600x900: ${times.join(", ")}; sharpness ${await run("__zc().scale")}`);
  }
  await cmd("Browser.close");
} catch (e) { console.error(e); process.exitCode = 1; } finally {
  chrome.kill(); await wait(500);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still in use: it is only a temporary folder */ }
}
}
http.close();
process.exit();
