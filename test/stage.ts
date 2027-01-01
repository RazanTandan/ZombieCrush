// A small server that only shows a scene, and a hidden Chrome that looks at it. Used by shots.ts and timings.ts.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { WebSocketServer } from "ws";
import type { GunView } from "../shared/protocol";

const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The page from dist/, and a server that sends the given scene 10 times a second to whoever creates a room. left: seconds until the round ends. mode: without it, Normal. */
export async function stage(o: { players: { name: string; color: number; car: string; kills: number }[]; left: number; mode?: string; scene: () => { cars: [number, number[], GunView?, number?][]; z: number[]; mine?: number } }) {
  let socket: any;
  const http = createServer((q, res) => {
    const js = q.url!.startsWith("/game.js"), sound = /^\/sounds\/\w+\.mp3/.exec(q.url!); if (sound) return void res.writeHead(200, { "content-type": "audio/mpeg" }).end(readFileSync("dist/public" + sound[0]));
    res.writeHead(200, { "content-type": js ? "text/javascript" : "text/html" }).end(readFileSync(js ? "dist/public/game.js" : "dist/public/index.html"));
  });
  await new Promise<void>((ok) => http.listen(0, ok));
  new WebSocketServer({ server: http, path: "/ws" }).on("connection", (ws: any) => {
    socket = ws;
    const send = (m: object) => ws.send(JSON.stringify(m));
    ws.on("message", (raw: Buffer) => {
      if (JSON.parse(raw.toString()).t !== "create") return;
      send({ t: "welcome", id: 1, code: "SHOT", players: o.players.map((p, i) => ({ id: i + 1, slot: i, assists: 0, deaths: 0, ...p })) });
      send({ t: "round", at: Date.now(), round: { phase: "play", until: Date.now() + o.left * 1000, mode: o.mode ?? "normal", mins: 5, frenzy: 6e4, host: 1 } });
    });
    const timer = setInterval(() => send({ t: "snap", at: Date.now(), ...o.scene() }), 100);
    ws.on("close", () => clearInterval(timer));
  });
  return { url: `http://localhost:${(http.address() as any).port}`, send: (m: object) => socket.send(JSON.stringify(m)), close: () => http.close() };
}

/** A hidden Chrome with its own empty profile, without a limit on the frames per second. slow: use the laptop's built-in graphics chip. */
export async function browser(width: number, height: number, slow: boolean) {
  const profile = mkdtempSync(`${tmpdir()}/zc-shots-`), chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", `--window-size=${width},${height}`,
    "--disable-frame-rate-limit", "--disable-gpu-vsync", slow ? "--force_low_power_gpu" : "--force_high_performance_gpu", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const close = async () => {
    chrome.kill(); await wait(500);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still in use: it is only a temporary folder */ }
  };
  try {
    const port = await new Promise<string>((ok, no) => { let s = ""; chrome.stderr!.on("data", (d) => { s += d; const m = /127\.0\.0\.1:(\d+)/.exec(s); if (m) ok(m[1]); }); setTimeout(() => no(new Error("Chrome did not start")), 15000); });
    const list: any[] = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
    let id = 0, said = 0; const pending = new Map<number, (v: any) => void>();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data as string);
      if (m.id) { if (m.error && !/capture screenshot/.test(m.error.message)) console.log("CHROME ERROR", JSON.stringify(m.error)); pending.get(m.id)?.(m.result); }
      else if (["Runtime.exceptionThrown", "Runtime.consoleAPICalled", "Log.entryAdded"].includes(m.method) && said++ < 5) console.log("PAGE", JSON.stringify(m.params).slice(0, 900));
    };
    const cmd = (method: string, params = {}) => new Promise<any>((ok) => { pending.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
    const run = async (expression: string) => {
      const r = await cmd("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }); // like a real click: otherwise Chrome allows no sound, and waiting sounds make the page slow
      if (r?.exceptionDetails) console.log("PAGE ERROR", r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r?.result?.value;
    };
    const shot = async (file: string) => { // hidden Chrome sometimes refuses a picture on the built-in graphics chip: try again
      for (let i = 0; i < 8; i++) {
        const png = (await cmd("Page.captureScreenshot", { format: "png" }))?.data;
        if (png) return writeFileSync(file, Buffer.from(png, "base64"));
        await wait(400);
      }
      throw new Error("no picture: " + file);
    };
    await cmd("Runtime.enable"); await cmd("Log.enable"); await cmd("Page.enable");
    await cmd("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await cmd("Page.addScriptToEvaluateOnNewDocument", { source: `const G=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(...a){const c=G.apply(this,a);if(a[0]==="webgl2"&&this.id==="view")window.__gl=c,this.addEventListener("webglcontextlost",()=>console.error("GRAPHICS LOST"));return c}` });
    /** Opens the game at a graphics level. */
    const open = async (url: string, level: string) => { await cmd("Page.navigate", { url }); await wait(1500); await run(`localStorage.setItem("zc-graphics", ${JSON.stringify(level)})`); await cmd("Page.navigate", { url }); await wait(2000); };
    const chip = () => run(`(()=>{const e=__gl.getExtension("WEBGL_debug_renderer_info");return __gl.getParameter(e.UNMASKED_RENDERER_WEBGL)})()`) as Promise<string>;
    const join = async () => { await run(`document.getElementById("name").value="You";document.getElementById("create").click()`); await wait(700); };
    return { cmd, run, shot, open, chip, join, close: async () => { await Promise.race([cmd("Browser.close"), wait(2000)]); await close(); } };
  } catch (e) { await close(); throw e; }
}
