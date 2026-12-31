// My own gun: where it aims, firing, reloading, and what a shot does on this screen. Only in modes with a gun.
// It runs the same gun as the server (shared/gun.ts), one step with every position message, so everything shows at once. The server decides what really happens.
import { carInfo } from "../cars/list";
import { modeInfo } from "../modes/list";
import { along, meets, ON_CAR, stop, type Target } from "../shared/bullets";
import { flight, Gun, joint, shaking, spread } from "../shared/gun";
import { add, clamp, dot, norm, rotate, sub, unrotate, type Quat, type Vec3 } from "../shared/math";
import type { GunState, Wire } from "../shared/protocol";
import type { World } from "../shared/world";
import { DOWN, HOLD, SPOTS } from "../shared/zombies";
import { weaponInfo, type WeaponInfo } from "../weapons/list";
import type { Camera, View } from "./camera";
import type { Seen } from "./crowd";
import type { GunDrawer } from "./drawgun";
import type { Dust } from "./graphics/dust";
import type { Mouse } from "./mouse";
import type { Net } from "./net";

const SHOW = 600, BRIGHT = 4; // ms: how long the health of a zombie shows after aiming at it; and every fourth shot is a tracer
const DEG = Math.PI / 180;
export type Pose = (car: number) => { p: Vec3; q: Quat } | null;

export class MyGun {
  /** Where the camera looks while the mouse aims. zoom: 0 to 1. */
  yaw = 0; pitch = -0.05; zoom = 0;
  /** Which way the gun points on the screen, in the world. */
  way: Vec3 = [0, 0, 1];
  /** For the crosshair: how far bullets can go off right now in degrees, when the last bullet hit or killed somebody, and whether something is in front of the gun that the camera can see past. */
  off = 0; hitAt = -1e9; killAt = -1e9; blocked = false;
  private gun?: Gun; private holding = false; private wants = false; private point: Vec3 = [0, 0, 0]; private was?: Wire; private shake = 0;
  private steps: [number, boolean, boolean][] = []; private aimedAt = { id: 0, until: 0 };

  constructor(private world: World, private net: Net, private mouse: Mouse, private camera: Camera, private guns: GunDrawer, private dust: Dust) {}

  /** The weapon on every car in this mode. */
  get weapon(): WeaponInfo | null { const { gun } = modeInfo(this.net.round.mode); return gun ? weaponInfo(gun.weapon) : null; }
  /** The player can aim: in the countdown and while playing. */
  get armed() { const { phase } = this.net.round; return !!this.weapon && (phase === "countdown" || phase === "play"); }
  private get live() { return !!this.gun && this.net.round.phase === "play"; }
  /** The mouse moves the camera. Until the player clicks, and after Esc, the camera follows the car as in Normal. */
  get aiming() { return this.armed && this.mouse.locked; }
  get loaded() { return this.gun?.loaded ?? this.weapon?.magazine ?? 0; }
  get spare() { return this.gun?.spare ?? this.weapon?.spare ?? 0; }
  /** How much of the reloading is done, 0 to 1, or -1 when it isn't reloading. */
  reloading(now: number) { const g = this.gun; return g?.full ? clamp(1 - (g.full - now) / (g.info.reload * 1000), 0, 1) : -1; }

  /** A round begins: a full gun that looks ahead. */
  fresh(yaw: number) { const w = this.weapon; this.gun = w ? new Gun(w) : undefined; this.steps = []; this.was = undefined; this.wants = false; this.yaw = yaw; this.pitch = -0.05; }
  /** R. */
  askReload() { this.wants = true; }
  /** The server knows better, or a crate has filled up the spare bullets. at: the last message it had seen. What I did since then happens again. */
  fix(s: GunState) { const g = this.gun; if (!g) return; g.set(s); for (const [t, fire, reload] of this.steps) if (t > s.at) g.step(t, fire, reload); }

  /** Where the camera is. The mouse turns it around the car, or the car takes it along. */
  view(p: Vec3, speed: number, dt: number, otherwise: () => View): View {
    const [dx, dy] = this.mouse.moved(), slow = 1 - 0.45 * this.zoom; this.zoom += ((this.aiming && this.mouse.zoom ? 1 : 0) - this.zoom) * (1 - Math.exp(-14 * dt));
    if (!this.aiming) { this.holding = false; const v = otherwise(), d = norm(sub(v.look, v.eye)); this.yaw = Math.atan2(d[0], d[2]); this.pitch = Math.asin(d[1]); return v; }
    if (!this.holding) { this.holding = true; this.pitch = Math.max(this.pitch, -0.12); }
    this.yaw += dx * slow; this.pitch = clamp(this.pitch + dy * slow, -50 * DEG, 40 * DEG);
    return this.camera.aimed(p, this.yaw, this.pitch, this.zoom, speed, dt);
  }

  private targets(zombies: Seen[], pose: Pose): (Target & { s: Seen })[] {
    const now = performance.now(), { crowd, id } = this.net;
    return zombies.filter((s) => !(s.st === HOLD && s.car === id) && !crowd.hidden(s.id, now)).map((s) => {
      const on = s.st === HOLD ? pose(s.car) : null, o = on && rotate(on.q, [SPOTS[s.spot][0], 0, SPOTS[s.spot][1]]), x = on ? on.p[0] + o![0] : s.x, z = on ? on.p[2] + o![2] : s.z; // on a friend's car it is where that car is on this screen
      return { s, kind: s.kind, x, z, h: this.world.ground(x, z).h + (s.st === HOLD ? ON_CAR : 0), yaw: s.yaw, down: s.st === DOWN };
    });
  }
  private first(list: (Target & { s: Seen })[], o: Vec3, d: Vec3, far: number) {
    let best: { s: Seen; t: number } | null = null; for (const z of list) { if (Math.hypot(z.x - o[0], z.z - o[2]) > far + 3) continue; const hit = meets(this.world, o, d, z); if (hit && hit.t < far) { best = { s: z.s, t: hit.t }; far = hit.t; } } return best;
  }

  /** Finds what the middle of the screen shows, and turns the gun there. p, q: my car. */
  aim(view: View, p: Vec3, q: Quat, car: string, zombies: Seen[], pose: Pose, now: number, dt: number) {
    const w = this.weapon; if (!w) return;
    const { roof } = carInfo(car), o = add(p, rotate(q, [roof[0], roof[1] + w.height, roof[2]]));
    if (this.armed) {
      const d = norm(sub(view.look, view.eye)), past = Math.max(0, dot(sub(o, view.eye), d)), from = along(view.eye, d, past), end = stop(this.world, from, d, w.range), hit = this.first(this.targets(zombies, pose), from, d, end); // what is between the camera and the car doesn't count
      if (hit) this.aimedAt = { id: hit.s.id, until: now + SHOW };
      this.point = along(from, d, Math.max(2, hit?.t ?? end)); let way = norm(sub(this.point, o));
      const l = unrotate(q, way), up = clamp(Math.asin(l[1]), w.tilt[0] * DEG, w.tilt[1] * DEG), k = Math.cos(up) / (Math.hypot(l[0], l[2]) || 1); way = rotate(q, [l[0] * k, Math.sin(up), l[2] * k]);
      const far = Math.hypot(...sub(this.point, o)); this.blocked = stop(this.world, o, way, far) < far - 1.5; this.way = norm(add(this.way, (sub(way, this.way).map((v) => v * (1 - Math.exp(-28 * dt))) as Vec3)));
      this.point = add(o, way.map((v) => v * far) as Vec3);
    } else this.way = rotate(q, [0, 0.06, 1]); // between rounds it looks ahead
    const g = this.gun; this.shake += (0 - this.shake) * (1 - Math.exp(-5 * dt)); this.off = g ? spread(w, g.heat, this.shake) : w.spread[0];
  }
  /** The zombie whose health the player wants to see. */
  aimed(now: number) { return this.armed && now < this.aimedAt.until ? this.aimedAt.id : 0; }

  /** The button has just been pressed: this shot doesn't wait for the next message. */
  eager(t: number) { const g = this.gun; return !!g && this.live && this.mouse.locked && this.mouse.pressed && !g.full && g.loaded > 0 && t >= g.ready; }
  /** One step of the gun, for the position message s. t: the moment on the screen. jumped: the car was put somewhere else, and nobody can fire in that message. */
  step(s: Wire, t: number, jumped: boolean, car: string, zombies: Seen[], pose: Pose): number[] | undefined {
    const g = this.gun, was = this.was; this.was = s; if (!g || !this.live) return;
    const { mouse } = this, fire = mouse.locked && (mouse.fire || mouse.pressed) && !jumped, reload = this.wants && !jumped; if (!jumped) { mouse.pressed = false; this.wants = false; }
    const o = joint(s, carInfo(car), g.info), d = norm(sub(this.point, o)), round = (v: number) => Math.round(v * 1e4) / 1e4, yaw = round(Math.atan2(d[0], d[2])), pitch = round(Math.asin(d[1])), shot = g.step(t, fire, reload);
    this.steps.push([t, fire, reload]); if (this.steps.length > 80) this.steps.shift(); const shake = shaking(g.info, was, s); this.shake = Math.max(this.shake, shake);
    if (shot) this.show(g, o, flight(yaw, pitch, spread(g.info, g.heat, shake), g.shots), [s[7], s[8], s[9]], this.targets(zombies, pose));
    return [yaw, pitch, fire ? 1 : 0, reload ? 1 : 0, g.loaded, g.spare];
  }
  private show({ info, shots }: Gun, o: Vec3, d: Vec3, v: Vec3, list: (Target & { s: Seen })[]) {
    const { world, dust, net: { crowd, id } } = this, far = stop(world, o, d, info.range), hit = this.first(list, o, d, far), end = along(o, d, hit?.t ?? far);
    this.guns.shot(id, info, o, end, v, shots % BRIGHT === 1);
    if (hit) { const now = performance.now(); dust.bleed(end, d, hit.s.kind.scale); crowd.look(hit.s.id).hit = this.hitAt = now; this.aimedAt = { id: hit.s.id, until: now + SHOW }; }
    else if (far < info.range) dust.strike(world, end);
  }
}
