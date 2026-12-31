// Starts the game in the browser. It only makes the parts and connects them: what happens when the server says something or the player presses a key.
// How a part works is in its own file. What happens for every picture is in loop.ts.
import { World } from "../shared/world";
import { ZOMBIE_DELAY } from "../shared/zombies";
import { modeInfo } from "../modes/list";
import { zombieInfo } from "../zombies/list";
import { Camera } from "./camera";
import { Controls } from "./controls";
import { CarDrawer } from "./drawcar";
import { Dust } from "./graphics/dust";
import { IDENT, Renderer, type Draw } from "./graphics/gl";
import { HealthBars } from "./healthbars";
import { terrainMesh, zombieMesh } from "./graphics/mesh";
import { propsMesh } from "./graphics/nature";
import { Quality } from "./graphics/tune";
import { run } from "./loop";
import { Menu } from "./menu";
import { Minimap } from "./minimap";
import { MyCar } from "./mycar";
import { NameTags } from "./nametags";
import { Net } from "./net";
import { $ } from "./page";
import { RoundUi } from "./round";
import { Ears } from "./sound/ears";
import { Sound } from "./sound/mixer";
import { soundTest } from "./sound/soundtest";

declare const DEV: boolean; // false in the build for the public site
const world = new World(), net = new Net(), { crowd } = net;
let R: Renderer;
try { R = new Renderer($<HTMLCanvasElement>("view"), world); } catch (e) {
  console.error(e);
  $("error").textContent = "Your browser can't show 3D graphics. Use an up-to-date Chrome or Edge, and turn on hardware acceleration in its settings.";
  throw e;
}

// ---------- the parts ----------
const T = terrainMesh(world), ground: Draw = { geo: { ...R.geo(T.pos, T.col, T.idx), blocks: T.blocks }, m: IDENT };
const props: Draw = { geo: R.fromMesh(propsMesh(world)), m: IDENT };
const sound = new Sound(), ears = new Ears(sound, world), dust = new Dust(), camera = new Camera(world);
const cars = new CarDrawer(world, R, dust, ears, camera); R.setCrowd(zombieMesh()); sound.make();
const ui = new RoundUi(net), quality = new Quality(R), menu = new Menu(net, sound, quality, ui);
const my = new MyCar(world, net, camera, dust, ears), map = new Minimap(world), tags = new NameTags(R), bars = new HealthBars(R, world);
const controls = new Controls({ playing: () => menu.playing, pressed: () => sound.wake(), mute: () => menu.mute(), respawn: () => my.askRespawn() });

// ---------- what the server says ----------
net.onError = (message) => menu.show(message);
net.onLink = (ok) => { $("lost").hidden = ok; };
net.onJoin = () => {
  menu.hide(); history.replaceState(null, "", `?room=${net.code}`); my.toStart();
  $("help").hidden = false; setTimeout(() => { $("help").hidden = true; }, 12000);
};
net.onPlayers = () => { ui.players(); tags.keep(net.players); };
net.onFix = (w) => my.fix(w);
net.onRound = (was) => {
  const { phase } = net.round;
  if (phase === was) return ui.players(); // only the host changed
  if (phase === "countdown") { my.toStart(); cars.clean(); }
  if (phase !== "play") { crowd.clear(); my.escapeAt = 0; }
  ui.changed();
};
net.onRare = (id) => { const { name, worth, crush } = zombieInfo(id); ui.note(`A ${name.toLowerCase()} is somewhere on the island. Worth ${worth} kills, but ${modeInfo(net.round.mode).health ? "it takes a lot of damage: fight it together" : `hit it at ${Math.round(crush * 0.36) * 10} km/h or more`}.`, 5000); };
net.onHit = (h) => {
  const mine = h.by === net.id, kind = zombieInfo(h.kind), v = mine ? my.car.v : net.remotes.get(h.by)?.sample(net.now())?.v ?? [0, 0, 0];
  const p = crowd.crush(h.z, performance.now(), v, world); // null when my browser has already shown it
  if (p) { dust.splat(p, v, kind); ears.crushed(p, kind, mine); }
  if (mine) ui.pop(`+${kind.worth}${kind.rare ? ` ${kind.name.toUpperCase()}` : ""}`);
  ui.players();
};

// ---------- go ----------
// The hidden page to judge the sounds by ear, only on the computer where the game is built: http://localhost:5757/?sounds
if (DEV && /[?&]sounds\b/.test(location.search) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) soundTest(sound, world);
else run({ world, net, menu, ui, controls, my, camera, map, tags, bars, R, quality, ground, props, cars, dust, ears });
// Read-only peek at the game, used by the automatic tests.
(window as any).__zc = () => ({ R, sound, p: my.car.p, v: my.car.v, q: my.car.q, playing: menu.playing, scale: R.scale, level: quality.level, cost: quality.cost, tuning: quality.trying, frame: quality.pace, code: net.code, round: net.round, players: net.players, load: crowd.load(net.id), zombies: crowd.sample(net.now() - ZOMBIE_DELAY), others: [...net.remotes].map(([id, r]) => ({ id, s: r.sample(net.now()) })) });
