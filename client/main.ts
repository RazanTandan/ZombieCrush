import { add, clamp, lerp, mul, nlerp, rotate, type Quat, type Vec3 } from "../shared/math";
import { HALF, N, World } from "../shared/world";
import { castWheel, forwardSpeed, newCar, stepCar, STEP, WHEEL_R, WHEELS, type Input, type Other } from "../shared/car";
import { CARS, COLORS, pack, SEND_HZ, unpack } from "../shared/protocol";
import { IDENT, LEVELS, model, Renderer, type Draw, type Level } from "./gl";
import { MODELS } from "./cars";
import { groundColor, propsMesh, terrainMesh, zombieMesh } from "./mesh";
import { Net } from "./net";
import { RoundUi } from "./round";
import { DOWN, GIANT, HOLD, impact, touches, ZOMBIE_DELAY } from "../shared/zombies";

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
const T = terrainMesh(world), ground: Draw = { geo: R.geo(T.pos, T.col, T.idx), m: IDENT };
const props: Draw = { geo: R.fromMesh(propsMesh(world)), m: IDENT };
const models = MODELS.map((c) => ({ body: R.fromMesh(c.body()), wheel: R.fromMesh(c.wheel()), r: c.r }));
R.setCrowd(zombieMesh());

// ---------- menu ----------
let color = 0, carType = 0, painted = false, playing = false, busy = false;
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
$<HTMLInputElement>("name").value = store.get("zc-name") ?? "";
color = clamp(Math.floor(Number(store.get("zc-color")) || 0), 0, COLORS.length - 1);
carType = clamp(Math.floor(Number(store.get("zc-car")) || 0), 0, CARS.length - 1);
CARS.forEach((c, i) => {
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn"; b.textContent = c.name;
  b.onclick = () => { carType = i; if (!painted) color = c.color; paintSwatches(); };
  $("cars").append(b);
});
COLORS.forEach((c, i) => {
  const b = document.createElement("button");
  b.type = "button"; b.style.background = c; b.setAttribute("aria-label", ["Red", "Blue", "Yellow", "Green", "Purple", "White", "Black"][i]);
  b.onclick = () => { color = i; painted = true; paintSwatches(); };
  $("colors").append(b);
});
const levels = Object.keys(LEVELS) as Level[], saved = store.get("zc-graphics") as Level;
let level: Level = levels.includes(saved) ? saved : "medium";
for (const l of levels) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn"; b.textContent = l[0].toUpperCase() + l.slice(1);
  b.onclick = () => { level = l; store.set("zc-graphics", l); R.setLevel(l); calm = performance.now() + 4000; paintSwatches(); };
  $("graphics").append(b);
}
R.setLevel(level);
let calm = performance.now() + 4000; // getting a graphics level ready is slow, and says nothing about the speed of the game
function paintSwatches() {
  [...$("graphics").children].forEach((b, i) => b.setAttribute("aria-pressed", String(levels[i] === level)));
  [...$("cars").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === carType)));
  [...$("colors").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === color)));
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
  store.set("zc-name", name); store.set("zc-color", String(color)); store.set("zc-car", String(carType));
  busy = true; $("error").textContent = "Connecting…";
  net.start(name, color, carType, room);
}
$("create").onclick = () => begin();
$("form").onsubmit = (e) => { e.preventDefault(); begin(code.value ? code.value : undefined); };
$("join").onclick = (e) => { e.preventDefault(); begin(code.value); };
net.onError = (m) => { busy = false; playing = false; document.body.classList.remove("playing"); $("error").textContent = m; };
net.onLink = (ok) => { $("lost").hidden = ok; };
net.onJoin = () => {
  busy = false; playing = true; $("error").textContent = "";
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
  if (phase === "countdown") { toStart(); wear.clear(); } // everyone starts with a clean car
  if (phase !== "play") { crowd.clear(); escapeAt = 0; }
  ui.changed();
};
net.onGiant = () => ui.note("A giant is somewhere on the island. Worth 5 kills, but hit it at 60 km/h or more.", 5000);
net.onHit = (h) => {
  const mine = h.by === net.id, by = net.remotes.get(h.by)?.sample(net.now());
  const p = crowd.crush(h.z, performance.now(), mine ? car.v : by?.v ?? [0, 0, 0], world);
  if (p) splat(p, mine ? car.v : by?.v ?? [0, 0, 0], h.kind);
  if (mine) ui.pop(h.kind === GIANT ? "+5 GIANT" : "+1");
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
  if (!playing || e.ctrlKey || e.metaKey || !GAME_KEYS.has(e.code)) return;
  e.preventDefault(); keys.add(e.code);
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
  car = newCar(p, yaw); prevP = [...p]; prevQ = car.q; camYaw = yaw; camPos = null; resetFlag = true;
}
function respawn() {
  if (performance.now() - lastReset < 2000) return;
  lastReset = performance.now();
  const r = world.nearestRoad(car.p[0], car.p[2]), f = rotate(car.q, [0, 0, 1]), s = f[0] * r.dx + f[2] * r.dz < 0 ? -1 : 1;
  place([r.x, world.ground(r.x, r.z).h + 1.2, r.z], Math.atan2(r.dx * s, r.dz * s));
}

/** R: at once when free, but slow while zombies hold the car, so it is no easy way out. */
let escapeAt = 0;
function askRespawn() {
  if (net.round.phase === "countdown") return;
  if (!crowd.load(net.id)) respawn(); else if (!escapeAt) escapeAt = performance.now() + 4000;
}

// Dust kicked up by the wheels, and zombie goo.
const DUST: Vec3 = [0.66, 0.48, 0.35], GOO: Vec3 = [0.2, 0.3, 0.07], DARK: Vec3 = [0.13, 0.07, 0.05];
const MAXD = 420, dust = Array.from({ length: MAXD }, () => ({ p: [0, 0, 0] as Vec3, v: [0, 0, 0] as Vec3, age: 9, life: 1, size: 1, col: DUST, fall: 0 })), dustData = new Float32Array(MAXD * 8);
let nextDust = 0;
function kick(p: Vec3, v: Vec3, amount: number, dt: number) {
  if (Math.random() > amount * dt * 60) return;
  const d = dust[nextDust++ % MAXD], j = () => Math.random() - 0.5;
  d.p = [p[0] + j() * 0.4, p[1] + 0.1, p[2] + j() * 0.4]; d.v = [v[0] * 0.18 + j() * 1.4, 0.7 + Math.random(), v[2] * 0.18 + j() * 1.4];
  d.age = 0; d.life = 0.7 + Math.random() * 0.9; d.size = 0.5 + Math.random() * 0.5; d.col = DUST; d.fall = 0;
}
function splat(p: Vec3, v: Vec3, kind: number) {
  const big = kind === GIANT ? 2.2 : 1, j = () => Math.random() - 0.5;
  if (R.detailed) puff(p, mul(v, 0.35), big * 1.1, 9);
  for (let i = 0; i < 16 * big; i++) {
    const d = dust[nextDust++ % MAXD];
    d.p = [p[0] + j() * big, p[1] + (0.4 + Math.random()) * big, p[2] + j() * big]; d.v = [v[0] * 0.6 + j() * 9, 2 + Math.random() * 5, v[2] * 0.6 + j() * 9];
    d.age = 0; d.life = 0.5 + Math.random() * 0.5; d.size = (0.14 + Math.random() * 0.22) * big * (R.detailed ? 0.62 : 1); d.col = R.detailed ? DARK : GOO; d.fall = 15;
  }
}
/** A low cloud of dust, where a body hits the ground. Only on Medium and High. */
function puff(p: Vec3, v: Vec3, size: number, n: number) {
  for (let i = 0; i < n; i++) {
    const d = dust[nextDust++ % MAXD], a = Math.random() * 6.28, out = (1 + Math.random() * 1.8) * size;
    d.p = [p[0] + Math.sin(a) * 0.3 * size, p[1] + 0.15 * size, p[2] + Math.cos(a) * 0.3 * size]; d.v = [v[0] * 0.5 + Math.sin(a) * out, 0.4 + Math.random() * 0.9, v[2] * 0.5 + Math.cos(a) * out];
    d.age = 0; d.life = 0.7 + Math.random() * 0.7; d.size = (0.4 + Math.random() * 0.4) * size; d.col = DUST; d.fall = 0;
  }
}
/** Shows a hit the moment it happens on this screen. The server confirms the kill a little later. */
function hitZombies(seen: ReturnType<typeof crowd.sample>, now: number) {
  const speed = Math.hypot(...car.v);
  for (const s of seen) {
    const l = crowd.look(s.id);
    if (s.st === HOLD || now - l.held < 1100 || crowd.hidden(s.id, now) || !touches(car.p, car.q, s.x, s.z, world.ground(s.x, s.z).h, s.kind)) continue;
    const what = impact(s.kind, s.st === DOWN, speed);
    if (what === "crush") {
      const p = crowd.crush(s.id, now, car.v, world, s);
      if (p) { splat(p, car.v, s.kind); const k = s.kind === GIANT ? 0.62 : 0.96; car.v = [car.v[0] * k, car.v[1], car.v[2] * k]; }
    } else if (what === "knock" && s.st !== DOWN && now - l.bumped > 1500) {
      l.bumped = now; const k = s.kind === GIANT ? 0.4 : 0.9; car.v = [car.v[0] * k, car.v[1], car.v[2] * k];
    }
  }
}

/** Dirt and brake lights of a car. Only for the picture: every screen works them out for itself. */
interface Wear { dirt: number; brake: number; v: number }
const wear = new Map<number, Wear>();
/** pedal: the player's own brake; for other cars it is guessed from how fast they slow down. */
function wearOf(id: number, c: { q: Quat; v: Vec3 }, dt: number, pedal?: boolean): Wear {
  let w = wear.get(id); if (!w) wear.set(id, w = { dirt: 0.12, brake: 0, v: 0 });
  const v = forwardSpeed(c), slowing = dt > 0 ? (Math.abs(w.v) - Math.abs(v)) / dt : 0; w.v = lerp(w.v, v, 1 - Math.exp(-12 * dt));
  w.dirt = Math.min(1, w.dirt + (Math.hypot(...c.v) * dt) / 4200); // fully dirty after about 4 km
  w.brake = lerp(w.brake, (pedal ?? (slowing > 5 && Math.abs(v) > 1)) ? 1 : 0, 1 - Math.exp(-14 * dt)); return w;
}

/** Adds one car and its wheels to the draw list. */
function drawCar(list: Draw[], type: number, p: Vec3, q: Quat, v: Vec3, steer: number, roll: number, slide: number, paint: Vec3, dt: number, look: Wear) {
  const { body, wheel, r } = models[type] ?? models[0];
  const part = { type, dirt: look.dirt, brake: look.brake };
  list.push({ geo: body, m: model(p, q), paint, car: { ...part, wheel: false, flip: false } });
  const sp = Math.hypot(...v);
  WHEELS.forEach((_, i) => {
    const c = castWheel(world, p, q, i), at = add(c.mount, mul(c.up, -(c.t - r)));
    let wq = q;
    if (i < 2 && steer) wq = spinBy(wq, c.up, steer);
    wq = spinBy(wq, rotate(wq, [1, 0, 0]), roll % (Math.PI * 2));
    list.push({ geo: wheel, m: model(at, wq), car: { ...part, wheel: true, flip: i % 2 === 1 } });
    if (c.hit && at[1] > 0.3 && sp > 4) kick(add(at, mul(c.up, -r)), v, Math.min(0.9, sp / 60 + slide * 0.8), dt);
  });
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
  const edge = (c: number) => (c === 6 ? "#f3e6cc" : "#1c1511"); // a black car needs a light edge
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
let last = performance.now(), acc = 0, sendAt = 0, slow = 0, hud = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000, dt = Math.min(0.1, raw); last = now;

  // Weak laptop: lower the picture sharpness a little rather than let the game stutter.
  slow = raw < 0.25 && now > calm ? lerp(slow, raw, 0.03) : slow;
  if (slow > 0.026 && R.scale > 0.6) { R.scale = Math.max(0.6, R.scale - 0.15); slow = 0.017; }

  const seen: (Other & { id: number; steer: number; slide: number })[] = [];
  if (playing) for (const [id, r] of net.remotes) { const s = r.sample(net.now()); if (s) seen.push({ id, ...s }); }

  const load = playing ? crowd.load(net.id) : 0, zombies = playing ? crowd.sample(net.now() - ZOMBIE_DELAY) : [];
  if (playing) {
    const waiting = net.round.phase === "countdown";
    const inp = waiting ? { throttle: 0, steer: 0, handbrake: true } : { ...readInput(), load };
    acc += dt;
    while (acc >= STEP) {
      prevP = [...car.p]; prevQ = car.q;
      stepCar(car, inp, world, seen); acc -= STEP;
    }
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
  if (!playing) drawCar(list, carType, parked.p, parked.q, [0, 0, 0], 0.35, 0, 0, rgb[color], dt, { dirt: 0.2, brake: 0, v: 0 });
  if (playing) {
    const inp = readInput(), v = forwardSpeed(car), stop = inp.handbrake || (inp.throttle < 0 && v > 0.5) || (inp.throttle > 0 && v < -0.5) || net.round.phase === "countdown";
    drawCar(list, me?.car ?? carType, p, q, car.v, car.steer, car.roll, car.slide, rgb[me?.color ?? color], dt, wearOf(net.id, car, dt, stop));
  }
  for (const o of seen) {
    const pl = net.players.find((x) => x.id === o.id), r = net.remotes.get(o.id)!;
    r.roll += (forwardSpeed(o) / WHEEL_R) * dt;
    if (pl) drawCar(list, pl.car, o.p, o.q, o.v, o.steer, r.roll, o.slide, rgb[pl.color], dt, wearOf(o.id, o, dt));
  }

  crowd.animate(zombies, now, dt, world, (id) => (id === net.id ? { p, q } : seen.find((o) => o.id === id) ?? null));
  if (R.detailed) for (const f of crowd.puffs) puff(f.p, f.v, f.size, 6);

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

  let n = 0;
  for (const d of dust) {
    if (d.age >= d.life) continue;
    d.age += dt; d.p = add(d.p, mul(d.v, dt)); d.v = mul(d.v, 1 - 1.6 * dt); d.v[1] -= d.fall * dt;
    const t = d.age / d.life;
    dustData.set([...d.p, d.size * (d.fall ? 1 : 1 + t * 3), ...d.col, d.fall ? 0.95 * (1 - t * t) : 0.34 * (1 - t) * Math.min(1, t * 8)], n++ * 8);
  }
  R.render(eye, look, fov, playing ? p : parked.p, ground, list, dustData, n, now / 1000, crowd.data, crowd.count, crowd);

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
requestAnimationFrame(frame);
// Read-only peek at the game, used by the automatic tests.
(window as any).__zc = () => ({ p: car.p, v: car.v, q: car.q, playing, scale: R.scale, frame: slow, code: net.code, round: net.round, players: net.players, load: crowd.load(net.id), zombies: crowd.sample(net.now() - ZOMBIE_DELAY), others: [...net.remotes].map(([id, r]) => ({ id, s: r.sample(net.now()) })) });
