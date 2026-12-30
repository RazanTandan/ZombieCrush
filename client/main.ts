import { add, clamp, lerp, mul, nlerp, rotate, type Quat, type Vec3 } from "../shared/math";
import { HALF, N, World } from "../shared/world";
import { castWheel, forwardSpeed, newCar, stepCar, STEP, WHEEL_R, WHEELS, type Input, type Other } from "../shared/car";
import { carInfo, CARS } from "../cars/list";
import { COLOR_NAMES, COLORS, pack, SEND_HZ, unpack } from "../shared/protocol";
import { IDENT, LEVELS, model, Renderer, type Draw, type Level } from "./graphics/gl";
import { Dust, soil } from "./graphics/dust";
import { Ears } from "./sound/ears";
import { groundColor, terrainMesh, zombieMesh } from "./graphics/mesh";
import { CAR_MODELS } from "./graphics/models";
import { propsMesh } from "./graphics/nature";
import { Net } from "./net";
import { RoundUi } from "./round";
import { BUSES, Sound, START } from "./sound/mixer";
import { soundTest } from "./sound/soundtest";
import { Clock, Tuner, type Pick } from "./graphics/tune";
import { DOWN, HOLD, impact, touches, ZOMBIE_DELAY } from "../shared/zombies";
import { zombieInfo } from "../zombies/list";

declare const DEV: boolean; // false in the build for the public site
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const rgb = COLORS.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Vec3);
const world = new World(), net = new Net();
const canvas = $<HTMLCanvasElement>("view");
let R: Renderer;
try { R = new Renderer(canvas, world); } catch (e) {
  console.error(e);
  $("error").textContent = "Your browser can't show 3D graphics. Use an up-to-date Chrome or Edge, and turn on hardware acceleration in its settings.";
  throw e;
}
const T = terrainMesh(world), ground: Draw = { geo: { ...R.geo(T.pos, T.col, T.idx), blocks: T.blocks }, m: IDENT };
const props: Draw = { geo: R.fromMesh(propsMesh(world)), m: IDENT };
const models = Object.fromEntries(CARS.map(({ id }) => { const c = CAR_MODELS[id]; return [id, { body: R.fromMesh(c.plainBody()), wheel: R.fromMesh(c.plainWheel()), r: c.wheelRadius }]; }));
R.setCrowd(zombieMesh());

// ---------- menu ----------
let color = 0, carType = CARS[0].id, painted = false, playing = false, busy = false;
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
$<HTMLInputElement>("name").value = store.get("zc-name") ?? "";
color = clamp(Math.floor(Number(store.get("zc-color")) || 0), 0, COLORS.length - 1);
{ const kept = store.get("zc-car") ?? "", old: Record<string, string> = { 0: "buggy", 1: "sanku", 2: "dusti" }; carType = carInfo(old[kept] ?? kept).id; } // until the end of 2026 a number was kept
CARS.forEach((c) => {
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn"; b.textContent = c.name;
  b.onclick = () => { carType = c.id; if (!painted) color = COLOR_NAMES.indexOf(c.color); paintSwatches(); };
  $("cars").append(b);
});
COLORS.forEach((c, i) => {
  const b = document.createElement("button");
  b.type = "button"; b.style.background = c; b.setAttribute("aria-label", COLOR_NAMES[i]);
  b.onclick = () => { color = i; painted = true; paintSwatches(); };
  $("colors").append(b);
});
const levels = Object.keys(LEVELS) as Level[], saved = store.get("zc-graphics") as Level, clock = new Clock(R.gl);
/** Finds the best level for this computer as long as the player did not choose one. */
let tuner: Tuner | undefined;
let level: Level = levels.includes(saved) ? saved : "low", calm = 0, cost = 0;
/** calm: getting a level ready is slow, and says nothing about the speed of the game. cost: milliseconds the graphics chip needs for one picture. */
function useLevel(l: Level) { level = l; R.setLevel(l); calm = performance.now() + 4000; cost = 0; paintSwatches(); }
for (const l of levels) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn"; b.textContent = l[0].toUpperCase() + l.slice(1);
  b.onclick = () => { store.set("zc-graphics", l); tuner = undefined; useLevel(l); }; // from now on the player decides
  $("graphics").append(b);
}
// Two effects that not everyone likes. Off at first for people who asked their computer for less movement.
const still = matchMedia("(prefers-reduced-motion: reduce)").matches, wants = { blur: !still, shake: !still };
for (const [key, name] of [["blur", "Motion blur"], ["shake", "Camera shake"]] as const) {
  const kept = store.get("zc-" + key), b = document.createElement("button"); if (kept) wants[key] = kept === "on";
  b.type = "button"; b.className = "btn"; b.textContent = name; b.dataset.key = key;
  b.onclick = () => { wants[key] = !wants[key]; store.set("zc-" + key, wants[key] ? "on" : "off"); paintSwatches(); };
  $("effects").append(b);
}
// Sound: three sliders and a mute button. They move from the menu to the game and back. Only what the player has changed is kept, with a 2 at the end:
// the first version also kept its own start value, 0.70, which was much too loud, so without the 2 that number is forgotten.
const sound = new Sound(), ears = new Ears(sound, world), kept = (store.get("zc-sound") ?? "").split("|"); sound.make();
sound.muted = kept[3] === "off";
BUSES.forEach((bus, i) => {
  const l = document.createElement("label"), s = document.createElement("input"), v = kept[4] !== "2" && kept[i] === "0.70" ? NaN : Number(kept[i] || NaN); if (v >= 0 && v <= 1) sound.volume[bus] = v;
  s.type = "range"; s.min = "0"; s.max = "100"; s.value = String(Math.round(sound.volume[bus] * 100)); s.oninput = () => { sound.setVolume(bus, Number(s.value) / 100); keepSound(); }; s.onchange = () => { if (playing) s.blur(); };
  l.append(["Effects", "Engine", "Island"][i], s); $("mix").append(l);
});
const keepSound = () => { store.set("zc-sound", [...BUSES.map((b) => (sound.volume[b] === START[b].at ? "" : sound.volume[b].toFixed(2))), sound.muted ? "off" : "on", 2].join("|")); showSound(); };
const showSound = () => { $("mute").textContent = sound.muted ? "Sound off" : "Sound on"; $("mute").setAttribute("aria-pressed", String(sound.muted)); $("mixer").textContent = sound.muted ? "Sound: off" : "Sound"; };
const mute = () => { sound.mute(!sound.muted); keepSound(); if (playing) { $("mute").blur(); ui.note(sound.muted ? "Sound off. Press M to turn it on again." : "Sound on", 1800); } };
const showMix = (open: boolean) => { $("mixbox").hidden = !open; $("mixer").setAttribute("aria-expanded", String(open)); };
$("mute").onclick = mute; $("mixer").onclick = () => { showMix(!!$("mixbox").hidden); $("mixer").blur(); }; showSound();
document.addEventListener("visibilitychange", () => { if (document.hidden) sound.pause(); else if (playing) sound.start(); });
function paintSwatches() {
  for (const b of $("effects").children as Iterable<HTMLButtonElement>) { const key = b.dataset.key as "blur" | "shake"; b.setAttribute("aria-pressed", String(wants[key])); b.title = key === "blur" ? "Only on Medium and High" : ""; }
  $("gfxlab").textContent = tuner ? "Graphics (auto)" : "Graphics";
  [...$("graphics").children].forEach((b, i) => b.setAttribute("aria-pressed", String(levels[i] === level)));
  [...$("cars").children].forEach((b, i) => b.setAttribute("aria-pressed", String(CARS[i].id === carType)));
  [...$("colors").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === color)));
}
if (levels.includes(saved)) useLevel(saved); else {
  const [l, top, chip] = (store.get("zc-auto") ?? "").split("|"), known = chip === clock.chip && levels.includes(l as Level) && levels.includes(top as Level);
  tuner = new Tuner(clock.exact, known ? { level: l, top } as Pick : { level: "low", top: R.hdr ? "high" : "low" }, () => R.prepare(), useLevel, (p) => store.set("zc-auto", [p.level, p.top, clock.chip].join("|")));
}
paintSwatches();
const code = $<HTMLInputElement>("code"), invited = new URLSearchParams(location.search).get("room")?.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
if (invited) { code.value = invited; $("join").classList.add("primary"); $("create").classList.remove("primary"); }
code.oninput = () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); };
function begin(room?: string) {
  if (busy) return;
  const name = $<HTMLInputElement>("name").value.trim();
  if (!name) { $("error").textContent = "Enter your name so your friends know who you are."; $("name").focus(); return; }
  if (room !== undefined && room.length !== 4) { $("error").textContent = "Enter the 4-letter room code from your friend."; code.focus(); return; }
  store.set("zc-name", name); store.set("zc-color", String(color)); store.set("zc-car", carType);
  busy = true; $("error").textContent = "Connecting…"; sound.start(); // browsers allow sound only after a click
  net.start(name, color, carType, room);
}
$("create").onclick = () => begin();
$("form").onsubmit = (e) => { e.preventDefault(); begin(code.value ? code.value : undefined); };
$("join").onclick = (e) => { e.preventDefault(); begin(code.value); };
net.onError = (m) => { busy = false; playing = false; sound.pause(); $("mixhome").append($("mix")); document.body.classList.remove("playing"); $("error").textContent = m; };
net.onLink = (ok) => { $("lost").hidden = ok; };
net.onJoin = () => {
  busy = false; playing = true; $("error").textContent = ""; $("mixbox").append($("mix")); showMix(false);
  document.body.classList.add("playing"); (document.activeElement as HTMLElement)?.blur();
  history.replaceState(null, "", `?room=${net.code}`);
  toStart();
  $("help").hidden = false; setTimeout(() => { $("help").hidden = true; }, 12000);
};
const ui = new RoundUi(net), crowd = net.crowd;
function toStart() { const s = world.spawn(net.players.find((p) => p.id === net.id)?.slot ?? 0); place(s.p, s.yaw); }
net.onRound = (was) => {
  const { phase } = net.round;
  if (phase === was) return ui.players(); // only the host changed
  if (phase === "countdown") { toStart(); wear.clear(); R.tracks?.clear(); } // everyone starts with a clean car on clean ground
  if (phase !== "play") { crowd.clear(); escapeAt = 0; }
  ui.changed();
};
net.onRare = (id) => { const { name, worth, crush } = zombieInfo(id); ui.note(`A ${name.toLowerCase()} is somewhere on the island. Worth ${worth} kills, but hit it at ${Math.round(crush * 0.36) * 10} km/h or more.`, 5000); };
net.onHit = (h) => {
  const mine = h.by === net.id, kind = zombieInfo(h.kind), by = net.remotes.get(h.by)?.sample(net.now());
  const p = crowd.crush(h.z, performance.now(), mine ? car.v : by?.v ?? [0, 0, 0], world);
  if (p) { const v = mine ? car.v : by?.v ?? [0, 0, 0]; dust.splat(p, v, kind); ears.crushed(p, kind, Math.hypot(...v), mine); }
  if (mine) ui.pop(`+${kind.worth}${kind.rare ? ` ${kind.name.toUpperCase()}` : ""}`);
  ui.players();
};
net.onPlayers = () => {
  ui.players();
  for (const [id, el] of tags) if (!net.players.some((p) => p.id === id)) { el.remove(); tags.delete(id); }
};
$("invite").onclick = async () => {
  const link = `${location.origin}/?room=${net.code}`;
  try { await navigator.clipboard.writeText(link); $("invite").textContent = "Link copied"; } catch { $("invite").textContent = link; }
  setTimeout(() => { $("invite").textContent = "Copy invite link"; }, 2500);
  $("invite").blur();
};
net.onFix = (w) => { const s = unpack(w); car.p = s.p; car.q = s.q; car.v = [0, 0, 0]; car.w = [0, 0, 0]; prevP = [...car.p]; prevQ = car.q; };

// ---------- controls ----------
const keys = new Set<string>();
const GAME_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyR", "KeyC"]);
addEventListener("keydown", (e) => {
  if (e.code === "KeyM" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement && e.target.type !== "range")) mute();
  if (!playing || e.ctrlKey || e.metaKey || !GAME_KEYS.has(e.code)) return;
  e.preventDefault(); keys.add(e.code); if (!e.repeat) sound.wake();
  if (e.code === "KeyR" && !e.repeat) askRespawn();
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());
const held = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0);
const readInput = (): Input => ({
  throttle: held("KeyW", "ArrowUp") - held("KeyS", "ArrowDown"), steer: held("KeyA", "ArrowLeft") - held("KeyD", "ArrowRight"), handbrake: !!held("Space"),
});

// ---------- game state ----------
const start = world.spawn(0);
const SHOW_YAW = -2.5, parked = newCar(start.p, SHOW_YAW); // the chosen car, shown behind the menu with the sun on its front
for (let i = 0; i < 300; i++) stepCar(parked, { throttle: 0, steer: 0, handbrake: true }, world);
let car = newCar(start.p, start.yaw), prevP: Vec3 = [...car.p], prevQ: Quat = car.q;
let resetFlag = false, lastReset = -9999, camYaw = start.yaw, camPos: Vec3 | null = null;
function place(p: Vec3, yaw: number) {
  car = newCar(p, yaw); prevP = [...p]; prevQ = car.q; camYaw = yaw; camPos = null; resetFlag = true; falling = 0;
}
function respawn() {
  if (performance.now() - lastReset < 2000) return;
  lastReset = performance.now();
  const r = world.nearestRoad(car.p[0], car.p[2]), f = rotate(car.q, [0, 0, 1]), s = f[0] * r.dx + f[2] * r.dz < 0 ? -1 : 1;
  place([r.x, world.ground(r.x, r.z).h + 1.2, r.z], Math.atan2(r.dx * s, r.dz * s));
}

/** The car touches the ground again: a hard landing shakes the camera. The dust comes from dust.car, for all cars. */
function land() {
  const hard = -falling; falling = 0; if (hard < 4.5) return;
  jolt(Math.min(0.9, (hard - 3) / 11));
}

/** R: at once when free, but slow while zombies hold the car, so it is no easy way out. */
let escapeAt = 0;
function askRespawn() {
  if (net.round.phase === "countdown") return;
  if (!crowd.load(net.id)) respawn(); else if (!escapeAt) escapeAt = performance.now() + 4000;
}

const dust = new Dust(); dust.onBlow = (what, id, p, hard) => { if (playing) ears[what](id, p, hard); };
/** A small shake of the camera: 0 = still, 1 = the most. Fades within half a second. */
let shake = 0, falling = 0;
const jolt = (a: number) => { shake = Math.min(1, shake + a); };
/** Shows a hit the moment it happens on this screen. The server confirms the kill a little later. */
function hitZombies(seen: ReturnType<typeof crowd.sample>, now: number) {
  const speed = Math.hypot(...car.v);
  for (const s of seen) {
    const l = crowd.look(s.id);
    if (s.st === HOLD || now - l.held < 1100 || crowd.hidden(s.id, now) || !touches(car.p, car.q, s.x, s.z, world.ground(s.x, s.z).h, s.kind)) continue;
    const what = impact(s.kind, s.st === DOWN, speed);
    if (what === "crush") {
      const p = crowd.crush(s.id, now, car.v, world, s);
      if (p) { dust.splat(p, car.v, s.kind); ears.crushed(p, s.kind, speed, true); jolt(s.kind.big ? 0.8 : 0.32); const k = s.kind.big ? 0.62 : 0.96; car.v = [car.v[0] * k, car.v[1], car.v[2] * k]; }
    } else if (what === "knock" && s.st !== DOWN && now - l.bumped > 1500) {
      l.bumped = now; ears.toppled(s.id, [s.x, world.ground(s.x, s.z).h, s.z], s.kind, speed, true); const k = s.kind.big ? 0.4 : 0.9; car.v = [car.v[0] * k, car.v[1], car.v[2] * k];
    }
  }
}

/** Dirt and brake lights of a car. Only for the picture: every screen works them out for itself. */
interface Wear { dirt: number; brake: number; hurt: number }
const wear = new Map<number, Wear>();
/** pedal: the player's own brake; for other cars it is guessed from how fast they slow down. hurt: engine smoke (0 to 3, see Smoker). It stays off until stage 3 adds damage. */
function wearOf(id: number, c: { q: Quat; v: Vec3 }, dt: number, pedal?: boolean): Wear {
  let w = wear.get(id); if (!w) wear.set(id, w = { dirt: 0.12, brake: 0, hurt: 0 });
  const v = forwardSpeed(c), slowing = -dust.push(id) * Math.sign(v);
  w.dirt = Math.min(1, w.dirt + (Math.hypot(...c.v) * dt) / 4200); // fully dirty after about 4 km
  w.brake = lerp(w.brake, (pedal ?? (slowing > 3.5 && Math.abs(v) > 1)) ? 1 : 0, 1 - Math.exp(-14 * dt)); return w;
}

/** Adds one car and its wheels to the draw list. id: whose car, for its tyre marks (-1 = none). */
function drawCar(list: Draw[], id: number, type: string, p: Vec3, q: Quat, v: Vec3, steer: number, roll: number, slide: number, paint: Vec3, dt: number, look: Wear) {
  const { body, wheel, r } = models[carInfo(type).id];
  const part = { type, dirt: look.dirt, brake: look.brake };
  list.push({ geo: body, m: model(p, q), paint, car: { ...part, wheel: false, flip: false } });
  const feet: Vec3[] = []; let down = false;
  WHEELS.forEach((_, i) => {
    const c = castWheel(world, p, q, i), at = add(c.mount, mul(c.up, -(c.t - r)));
    let wq = q;
    if (i < 2 && steer) wq = spinBy(wq, c.up, steer);
    wq = spinBy(wq, rotate(wq, [1, 0, 0]), roll % (Math.PI * 2));
    list.push({ geo: wheel, m: model(at, wq), car: { ...part, wheel: true, flip: i % 2 === 1 } });
    down ||= c.hit; if (id < 0) return;
    const foot = add(at, mul(c.up, -r)), dry = c.hit && at[1] > 0.3; if (dry && i > 1) feet.push(foot);
    if (dry) dust.wheel(world, foot, v, slide, i > 1, dt, camPos ? Math.hypot(foot[0] - camPos[0], foot[2] - camPos[2]) : 0);
    // The front wheels run in the same line as the rear ones, so they only draw their own mark in a slide.
    if (R.tracks) R.tracks.roll(id * 4 + i, world, foot, v, dry && (i > 1 || slide > 0.25) ? Math.min(1, soil(world, foot[0], foot[2], foot[1]).mark + slide * 0.75) : 0, last / 1000);
  });
  dust.car(world, { id, type, p, q, v, slide, feet, down, hurt: look.hurt }, dt);
  if (id >= 0) ears.car({ id, type, p, q, v, slide, push: dust.push(id), down });
}
function spinBy(q: Quat, axis: Vec3, a: number): Quat { // exact turn: q' = turn * q
  const s = Math.sin(a / 2), [x, y, z] = mul(axis, s), w = Math.cos(a / 2), [X, Y, Z, W] = q;
  return [w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z];
}

// ---------- minimap and name tags ----------
const MAP = 180, mapBg = document.createElement("canvas"); mapBg.width = mapBg.height = N;
{
  const c = mapBg.getContext("2d")!, img = c.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * (N + 1) + i, h = world.height[k], g = groundColor(world, i, j), sh = clamp(1 + (h - world.height[Math.min(k + N + 2, world.height.length - 1)]) * 0.16, 0.7, 1.25);
    const road = world.roadness[k] > 0.5, o = (j * N + i) * 4;
    for (let q = 0; q < 3; q++) img.data[o + q] = h < 0 ? 0 : (road ? [232, 205, 160][q] : g[q] * 200 * sh);
    img.data[o + 3] = h < 0 ? 0 : 255;
  }
  c.putImageData(img, 0, 0);
}
const map = $<HTMLCanvasElement>("map"), mc = map.getContext("2d")!;
map.width = map.height = MAP * 2;
function mapCrown(x: number, y: number) {
  mc.fillStyle = "#ffd23e"; mc.strokeStyle = "#1c1511"; mc.lineWidth = 1; mc.beginPath(); mc.moveTo(x - 6, y - 7);
  for (const [a, b] of [[-7, -15], [-3, -11], [0, -17], [3, -11], [7, -15], [6, -7]]) mc.lineTo(x + a, y + b);
  mc.closePath(); mc.fill(); mc.stroke(); mc.lineWidth = 1.5;
}
function drawMap(others: { id: number; p: Vec3; color: number }[]) {
  const lead = ui.leaders();
  // North up. World +x is drawn to the right and +z downwards.
  mc.setTransform(2, 0, 0, 2, 0, 0); mc.clearRect(0, 0, MAP, MAP); mc.drawImage(mapBg, 0, 0, MAP, MAP);
  const to = (p: Vec3): [number, number] => [((p[0] + HALF) / (2 * HALF)) * MAP, ((p[2] + HALF) / (2 * HALF)) * MAP];
  const edge = (c: number) => (COLOR_NAMES[c] === "Black" ? "#f3e6cc" : "#1c1511"); // it needs a light edge
  mc.lineWidth = 1.5;
  for (const o of others) { mc.strokeStyle = edge(o.color); mc.fillStyle = COLORS[o.color]; mc.beginPath(); mc.arc(...to(o.p), 4.5, 0, 7); mc.fill(); mc.stroke(); }
  for (const o of others) if (lead.has(o.id)) mapCrown(...to(o.p));
  const me = net.players.find((p) => p.id === net.id), f = rotate(car.q, [0, 0, 1]);
  mc.save(); mc.translate(...to(car.p)); mc.rotate(Math.atan2(f[2], f[0])); mc.fillStyle = COLORS[me?.color ?? color]; mc.strokeStyle = edge(me?.color ?? color);
  mc.beginPath(); mc.moveTo(9, 0); mc.lineTo(-6, 5.5); mc.lineTo(-3, 0); mc.lineTo(-6, -5.5); mc.closePath(); mc.fill(); mc.stroke(); mc.restore();
  if (lead.has(net.id)) mapCrown(...to(car.p));
}
const tags = new Map<number, HTMLElement>(); let leaders = new Set<number>();
function drawTag(id: number, name: string, col: number, p: Vec3) {
  let el = tags.get(id);
  if (!el) { el = document.createElement("div"); el.className = "tag"; el.textContent = name; el.style.setProperty("--c", COLORS[col]); $("tags").append(el); tags.set(id, el); }
  el.classList.toggle("lead", leaders.has(id));
  const s = R.project([p[0], p[1] + 2, p[2]]);
  el.style.display = s && s[2] < 220 ? "" : "none";
  if (s) el.style.transform = `translate(-50%,-100%) translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px)`;
}

// ---------- main loop ----------
let last = performance.now(), acc = 0, sendAt = 0, slow = 0, hud = 0; // slow: seconds per picture
function frame(now: number) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000, dt = Math.min(0.1, raw); last = now;

  // Weak laptop: lower the picture sharpness a little rather than let the game stutter. Not when the graphics chip has time to spare: then something else holds the game up,
  // such as a browser that saves power. With the automatic choice, a lower level comes first.
  slow = raw < 0.25 && now > calm ? lerp(slow, raw, 0.03) : slow;
  if (slow > 0.026 && R.scale > 0.6 && (!cost || cost > 15) && (!tuner || level === "low")) { R.scale = Math.max(0.6, R.scale - 0.15); slow = 0.017; cost = 0; }

  const seen: (Other & { id: number; steer: number; slide: number })[] = [];
  if (playing) for (const [id, r] of net.remotes) { const s = r.sample(net.now()); if (s) seen.push({ id, ...s }); }

  const load = playing ? crowd.load(net.id) : 0, zombies = playing ? crowd.sample(net.now() - ZOMBIE_DELAY) : [];
  if (playing) {
    const waiting = net.round.phase === "countdown";
    const inp = waiting ? { throttle: 0, steer: 0, handbrake: true } : { ...readInput(), load };
    acc += dt;
    while (acc >= STEP) {
      prevP = [...car.p]; prevQ = car.q; const up = car.v[1];
      stepCar(car, inp, world, seen); acc -= STEP; ears.bump((car.v[1] - up) / STEP);
      if (!car.grounded) falling = Math.min(falling, car.v[1]); else if (falling) land();
    }
    ears.me = net.id; ears.pedal = inp.throttle;
    if (net.round.phase === "play") hitZombies(zombies, now);
    if (escapeAt) { if (!load) escapeAt = 0; else if (now >= escapeAt) { escapeAt = 0; respawn(); } }
    if (car.flipped > 1.6 || car.p[1] < -1.6) { lastReset = Math.min(lastReset, now - 2000); respawn(); }
    if (now >= sendAt) {
      sendAt = Math.max(now, sendAt + 1000 / SEND_HZ);
      net.send({ t: "s", s: pack(car.p, car.q, car.v, car.steer, car.slide), seen: Math.round(net.now() - ZOMBIE_DELAY), ...(resetFlag ? { reset: true } : {}) }); resetFlag = false;
    }
  }

  const k = acc / STEP, p = prevP.map((v, i) => lerp(v, car.p[i], k)) as Vec3, q = nlerp(prevQ, car.q, k);
  const me = net.players.find((x) => x.id === net.id), list: Draw[] = [props];
  if (!playing) drawCar(list, -1, carType, parked.p, parked.q, [0, 0, 0], 0.35, 0, 0, rgb[color], dt, { dirt: 0.2, brake: 0, hurt: 0 });
  if (playing) {
    const inp = readInput(), v = forwardSpeed(car), stop = inp.handbrake || (inp.throttle < 0 && v > 0.5) || (inp.throttle > 0 && v < -0.5) || net.round.phase === "countdown";
    drawCar(list, net.id, me?.car ?? carType, p, q, car.v, car.steer, car.roll, car.slide, rgb[me?.color ?? color], dt, wearOf(net.id, car, dt, stop));
  }
  for (const o of seen) {
    const pl = net.players.find((x) => x.id === o.id), r = net.remotes.get(o.id)!;
    r.roll += (forwardSpeed(o) / WHEEL_R) * dt;
    if (pl) drawCar(list, o.id, pl.car, o.p, o.q, o.v, o.steer, r.roll, o.slide, rgb[pl.color], dt, wearOf(o.id, o, dt));
  }

  crowd.animate(zombies, now, dt, world, (id) => (id === net.id ? { p, q } : seen.find((o) => o.id === id) ?? null));
  for (const f of crowd.puffs) dust.puff(f.p, f.v, f.size, 6);

  // Camera
  let eye: Vec3, look: Vec3, fov = 1.05;
  const speed = Math.hypot(...car.v);
  if (playing) {
    const f = rotate(q, [0, 0, 1]), back = held("KeyC") ? -1 : 1, yaw = Math.atan2(f[0], f[2]);
    const diff = Math.atan2(Math.sin(yaw - camYaw), Math.cos(yaw - camYaw));
    camYaw += diff * (1 - Math.exp(-5 * dt));
    const dist = 6.6 + speed * 0.05, cx = Math.sin(camYaw) * back, cz = Math.cos(camYaw) * back;
    const want: Vec3 = [p[0] - cx * dist, p[1] + 2.7, p[2] - cz * dist];
    const y = camPos ? lerp(camPos[1], want[1], 1 - Math.exp(-7 * dt)) : want[1]; // smooth height: hides the bumps
    eye = [want[0], Math.max(y, world.ground(want[0], want[2]).h + 0.9, 0.6), want[2]]; camPos = eye;
    look = [p[0] + cx * 4, lerp(p[1], y - 2.7, 0.5) + 1.0, p[2] + cz * 4];
    fov = 1.05 + clamp(speed / 33, 0, 1) * 0.22;
  } else {
    // Slowly around the chosen car, which stands right of the menu.
    const a = SHOW_YAW + 0.6 + Math.sin(now / 9000) * 0.55, s = innerWidth > 760 ? 1.9 : 0, c = parked.p, X = Math.sin(a), Z = Math.cos(a);
    eye = [c[0] + X * 6.6, 0, c[2] + Z * 6.6]; eye[1] = Math.max(c[1] + 1.5, world.ground(eye[0], eye[2]).h + 0.8);
    look = [c[0] - Z * s, c[1] + 0.35, c[2] + X * s]; eye = [eye[0] - Z * s, eye[1], eye[2] + X * s]; fov = 0.95;
  }

  shake *= Math.exp(-6.5 * dt); if (shake < 0.01) shake = 0;
  if (playing) ears.clock(net.round, net.now(), net.id);
  if (playing) ears.frame(eye, look, dt, net.round.phase === "play" ? zombies.filter((z) => !crowd.hidden(z.id, now)) : []);
  if (shake && wants.shake) { // a few centimetres, quick, in both directions
    const t = now / 1000, a = shake * 0.09, dy = (Math.sin(t * 61) + 0.5 * Math.sin(t * 97)) * a, dx = (Math.sin(t * 53 + 2) + 0.5 * Math.sin(t * 83)) * a * 0.6, sx = look[2] - eye[2], sz = eye[0] - look[0], l = Math.hypot(sx, sz) || 1;
    look = [look[0] + (sx / l) * dx * 1.6, look[1] + dy * 1.6, look[2] + (sz / l) * dx * 1.6]; eye = [eye[0], eye[1] - dy * 0.5, eye[2]];
  }
  // Smoke gets thinner in front of zombies up to 90 metres away, and in front of the road ahead.
  const keep: Vec3[] = []; for (const z of zombies) if (Math.hypot(z.x - eye[0], z.z - eye[2]) < 90) keep.push([z.x, world.ground(z.x, z.z).h + 0.9, z.z]);
  const near = keep.length; if (playing) { const x = look[0] - eye[0], z = look[2] - eye[2], l = 26 / Math.hypot(x, z), at: Vec3 = [eye[0] + x * l, 0, eye[2] + z * l]; at[1] = world.ground(at[0], at[2]).h + 1.2; keep.push(at); }
  dust.rich = R.detailed; dust.step(dt, eye, keep, near);
  const draw = () => R.render(eye, look, fov, playing ? p : parked.p, ground, list, dust.data, dust.count, now / 1000, crowd.data, crowd.count, crowd, playing && wants.blur ? { v: car.v, car: p } : undefined);
  const ms = R.probe ? (draw(), 0) : clock.time(draw, !!tuner?.busy); if (ms) cost = cost ? lerp(cost, ms, 0.05) : ms;
  tuner?.step(now, ms, raw * 1000, playing && (net.round.phase === "countdown" || net.round.phase === "play"));

  if (playing) {
    for (const o of seen) { const pl = net.players.find((x) => x.id === o.id); if (pl) drawTag(o.id, pl.name, pl.color, o.p); }
    if (now > hud) {
      hud = now + 66; leaders = ui.leaders(); ui.tick(net.now());
      $("grab").hidden = !load;
      if (load) $("grab").textContent = escapeAt ? `Back to the road in ${Math.ceil((escapeAt - now) / 1000)}…` : load > 2 ? "Swarmed! Swerve hard to shake them off" : "Grabbed! Drive fast or swerve";
      $("kmh").textContent = String(Math.round(Math.abs(forwardSpeed(car)) * 3.6));
      $("ping").textContent = net.ping ? `${net.ping} ms` : "";
      drawMap(seen.map((o) => ({ id: o.id, p: o.p, color: net.players.find((x) => x.id === o.id)?.color ?? 0 })));
    }
  }
}
// The hidden page to judge the sounds by ear, only on the computer where the game is built: http://localhost:5757/?sounds
if (DEV && /[?&]sounds\b/.test(location.search) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) soundTest(sound, world); else requestAnimationFrame(frame);
// Read-only peek at the game, used by the automatic tests.
(window as any).__zc = () => ({ R, sound, p: car.p, v: car.v, q: car.q, playing, scale: R.scale, level, cost, tuning: !!tuner?.busy, frame: slow, code: net.code, round: net.round, players: net.players, load: crowd.load(net.id), zombies: crowd.sample(net.now() - ZOMBIE_DELAY), others: [...net.remotes].map(([id, r]) => ({ id, s: r.sample(net.now()) })) });
