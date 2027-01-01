// Starts the game in the browser. It only makes the parts and connects them: what happens when the server says something or the player presses a key.
// How a part works is in its own file. What happens for every picture is in loop.ts.
import type { Vec3 } from "../shared/math";
import { World } from "../shared/world";
import { ZOMBIE_DELAY } from "../shared/zombies";
import { modeInfo } from "../modes/list";
import { zombieInfo } from "../zombies/list";
import { Camera } from "./camera";
import { CarHealth } from "./carhealth";
import { Controls } from "./controls";
import { CarDrawer } from "./drawcar";
import { Crates } from "./crates";
import { GunDrawer } from "./drawgun";
import { Dust } from "./graphics/dust";
import { IDENT, Renderer, type Draw } from "./graphics/gl";
import { FriendGuns } from "./friendguns";
import { MyGun } from "./gun";
import { GunHud } from "./gunhud";
import { HealthBars } from "./healthbars";
import { terrainMesh, zombieMesh } from "./graphics/mesh";
import { propsMesh } from "./graphics/nature";
import { Quality } from "./graphics/tune";
import { run } from "./loop";
import { Menu } from "./menu";
import { Minimap } from "./minimap";
import { Mouse } from "./mouse";
import { MyCar } from "./mycar";
import { NameTags } from "./nametags";
import { Net } from "./net";
import { $ } from "./page";
import { RoundUi } from "./round";
import { Shots } from "./shots";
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
const controls = new Controls({ playing: () => menu.playing, pressed: () => sound.wake(), mute: () => menu.mute(), respawn: () => my.askRespawn(), gun: () => !!gun.weapon, reload: () => gun.askReload() });
const mouse = new Mouse($("view"), () => menu.playing && gun.armed), guns = new GunDrawer(R, world, dust, ears), shots = new Shots(world, guns, dust, net.crowd), friendGuns = new FriendGuns(shots, guns), gun: MyGun = new MyGun(world, net, mouse, camera, shots, ears), aimHud = new GunHud(gun, mouse), crates = new Crates(world, R), body = new CarHealth(net, camera);

/** Shows the keys for a while. */
const help = () => { $("help").hidden = false; clearTimeout(helpEnds); helpEnds = window.setTimeout(() => { $("help").hidden = true; }, 12000); }; let helpEnds = 0;

// ---------- what the server says ----------
net.onError = (message) => menu.show(message);
net.onLink = (ok) => { $("lost").hidden = ok; };
net.onJoin = () => {
  menu.hide(); history.replaceState(null, "", `?room=${net.code}`); my.toStart();
  help();
};
net.onPlayers = () => { ui.players(); tags.keep(net.players); };
net.onFix = (w) => my.fix(w);
net.onRound = (was) => {
  const { phase } = net.round; menu.guns(!!gun.weapon);
  if (phase === was) return ui.players(); // only the host changed
  if (phase === "countdown") { my.toStart(); cars.clean(); }
  if (phase !== "play") { crowd.clear(); my.escapeAt = 0; crates.list = []; body.clear(); net.left = null; }
  if (gun.armed && (phase === "countdown" || was !== "countdown")) { gun.fresh(my.yaw); help(); mouse.lock(); } // the host has just clicked on Start, so the mouse can be locked at once. The others click once.
  if (!gun.armed) mouse.free();
  ui.changed();
};
net.onWreck = ({ id, back }) => {
  const mine = id === net.id; if (mine) body.back = back;
  ui.note(mine ? "Your car was destroyed" : `${net.players.find((p) => p.id === id)?.name ?? "A friend"}'s car was destroyed`); ui.players();
};
net.onBorn = (p, yaw) => { my.born(p, yaw); gun.reborn(yaw); body.born(performance.now()); };
net.onShove = (v) => my.shove(v);
net.onGun = (s) => gun.fix(s);
net.onCrates = (list) => { crates.list = list; };
net.onRare = (id) => { const { name, worth, crush } = zombieInfo(id); ui.note(`A ${name.toLowerCase()} is somewhere on the island. Worth ${worth} kills, but ${modeInfo(net.round.mode).health ? "it takes a lot of damage: fight it together" : `hit it at ${Math.round(crush * 0.36) * 10} km/h or more`}.`, 5000); };
net.onHit = (h) => {
  const last = h.last ?? h.by, mine = last === net.id, kind = zombieInfo(h.kind), shot = h.way !== undefined, v: Vec3 = shot ? [Math.sin(h.way!), 0, Math.cos(h.way!)] : mine ? my.car.v : net.remotes.get(last)?.sample(net.now())?.v ?? [0, 0, 0]; // whoever hit it in the end decides how it falls, even if the kill is somebody else's
  if (shot && mine) gun.killAt = performance.now();
  const p = crowd.crush(h.z, performance.now(), v, world, undefined, shot); // null when my browser has already shown it
  if (p) { dust.splat(p, v, kind, shot); ears.crushed(p, kind, mine); }
  if (h.by === net.id) ui.pop(`+${kind.worth}${kind.rare ? ` ${kind.name.toUpperCase()}` : ""}`); else if (h.help?.some(([id]) => id === net.id)) ui.pop("Assist", true);
  ui.players();
};

// ---------- go ----------
// The hidden page to judge the sounds by ear, only on the computer where the game is built: http://localhost:5757/?sounds
if (DEV && /[?&]sounds\b/.test(location.search) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) soundTest(sound, world);
else run({ world, net, menu, ui, controls, my, camera, map, tags, bars, R, quality, ground, props, cars, dust, ears, gun, guns, friendGuns, aimHud, crates, body });
// Read-only peek at the game, used by the automatic tests.
(window as any).__zc = () => ({ R, sound, crowd, p: my.car.p, v: my.car.v, q: my.car.q, playing: menu.playing, scale: R.scale, level: quality.level, cost: quality.cost, tuning: quality.trying, frame: quality.pace, code: net.code, round: net.round, players: net.players, load: crowd.load(net.id), left: net.left, zombies: crowd.sample(net.now() - ZOMBIE_DELAY), gun: { armed: gun.armed, aiming: gun.aiming, loaded: gun.loaded, spare: gun.spare, yaw: gun.yaw, pitch: gun.pitch, off: gun.off, hitAt: gun.hitAt, blocked: gun.blocked, crates: crates.list }, others: [...net.remotes].map(([id, r]) => ({ id, s: r.sample(net.now()) })) });
