// My own gun: where it aims, firing, reloading, and what a shot does on this screen. Only in modes with a gun.
// It runs the same gun as the server (shared/gun.ts), one step with every position message, so everything shows at once. The server decides what really happens.
import { carInfo } from "../cars/list";
import { modeInfo } from "../modes/list";
import { along, stop } from "../shared/bullets";
import { flight, Gun, joint, shaking, spread } from "../shared/gun";
import { add, clamp, dot, norm, rotate, sub, unrotate, type Quat, type Vec3 } from "../shared/math";
import type { GunState, Wire } from "../shared/protocol";
import type { World } from "../shared/world";
import { weaponInfo, type WeaponInfo } from "../weapons/list";
import type { Camera, View } from "./camera";
import type { Seen } from "./crowd";
import type { Mouse } from "./mouse";
import type { Net } from "./net";
import type { Pose, Shots } from "./shots";
import type { Ears } from "./sound/ears";

const SHOW = 600; // ms: how long the health of a zombie shows after aiming at it
const DEG = Math.PI / 180;

export class MyGun {
  /** Where the camera looks while the mouse aims. zoom: 0 to 1. */
  yaw = 0; pitch = -0.05; zoom = 0;
  /** Which way the gun points on the screen, in the world. */
  way: Vec3 = [0, 0, 1];
  /** For the crosshair: how far bullets can go off right now in degrees, when the last bullet hit or killed somebody, and whether something is in front of the gun that the camera can see past. */
  off = 0; hitAt = -1e9; killAt = -1e9; blocked = false;
  private gun?: Gun; private holding = false; private wants = false; private point: Vec3 = [0, 0, 0]; private was?: Wire; private shake = 0;
  private steps: [number, boolean, boolean][] = []; private aimedAt = { id: 0, until: 0 }; private clicked = false;

  constructor(private world: World, private net: Net, private mouse: Mouse, private camera: Camera, private shots: Shots, private ears: Pick<Ears, "empty">) {}

  /** The weapon on every car in this mode. */
  get weapon(): WeaponInfo | null { const { gun } = modeInfo(this.net.round.mode); return gun ? weaponInfo(gun.weapon) : null; }
  /** The player can aim: in the countdown and while playing. */
  get armed() { const { phase } = this.net.round; return !!this.weapon && (phase === "countdown" || phase === "play"); }
  /** My car is destroyed, and the gun with it. */
  get dead() { return this.net.left === 0; }
  private get live() { return !!this.gun && this.net.round.phase === "play" && !this.dead; }
  /** The mouse moves the camera. Until the player clicks, and after Esc, the camera follows the car as in Normal. */
  get aiming() { return this.armed && this.mouse.locked; }
  get loaded() { return this.gun?.loaded ?? this.weapon?.magazine ?? 0; }
  get spare() { return this.gun?.spare ?? this.weapon?.spare ?? 0; }
  /** How much of the reloading is done, 0 to 1, or -1 when it isn't reloading. */
  reloading(now: number) { const g = this.gun; return g?.full ? clamp(1 - (g.full - now) / (g.info.reload * 1000), 0, 1) : -1; }

  /** A round begins: a full gun that looks ahead. */
  fresh(yaw: number) { const w = this.weapon; this.gun = w ? new Gun(w) : undefined; this.steps = []; this.was = undefined; this.wants = false; this.yaw = yaw; this.pitch = -0.05; }
  /** A new car: what I did before counts for nothing any more. */
  reborn(yaw: number) { this.gun?.fill(); this.steps = []; this.was = undefined; this.wants = this.mouse.pressed = false; this.yaw = yaw; this.pitch = -0.05; }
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

  /** Finds what the middle of the screen shows, and turns the gun there. p, q: my car. */
  aim(view: View, p: Vec3, q: Quat, car: string, zombies: Seen[], pose: Pose, now: number, dt: number) {
    const w = this.weapon; if (!w || this.dead) return;
    const { roof } = carInfo(car), o = add(p, rotate(q, [roof[0], roof[1] + w.height, roof[2]]));
    if (this.armed) {
      const d = norm(sub(view.look, view.eye)), past = Math.max(0, dot(sub(o, view.eye), d)), from = along(view.eye, d, past), end = stop(this.world, from, d, w.range), hit = this.shots.first(this.shots.marks(zombies, pose, this.net.id, now), from, d, end); // what is between the camera and the car doesn't count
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
    const { mouse } = this, again = mouse.pressed, fire = mouse.locked && (mouse.fire || mouse.pressed) && !jumped, reload = this.wants && !jumped; if (!jumped) { mouse.pressed = false; this.wants = false; }
    const o = joint(s, carInfo(car), g.info), d = norm(sub(this.point, o)), round = (v: number) => Math.round(v * 1e4) / 1e4, yaw = round(Math.atan2(d[0], d[2])), pitch = round(Math.asin(d[1])), shot = g.step(t, fire, reload);
    this.steps.push([t, fire, reload]); if (this.steps.length > 80) this.steps.shift(); const shake = shaking(g.info, was, s); this.shake = Math.max(this.shake, shake);
    if (!fire || g.loaded || g.spare) this.clicked = false; else if (t >= g.ready && (again || !this.clicked)) { this.clicked = true; this.ears.empty(g.info); } // no bullets at all: one click each time the button is pressed
    if (shot) { // the server decides, but the player sees it at once
      const now = performance.now(), hit = this.shots.show(this.net.id, g.info, g.shots, o, flight(yaw, pitch, spread(g.info, g.heat, shake), g.shots), [s[7], s[8], s[9]], this.shots.marks(zombies, pose, this.net.id, now), now);
      if (hit) { this.hitAt = now; this.aimedAt = { id: hit.id, until: now + SHOW }; }
    }
    return [yaw, pitch, fire ? 1 : 0, reload ? 1 : 0, g.loaded, g.spare];
  }
}
