// Decides what the player hears: it looks at what the game already knows (cars and zombies) and tells the mixer (mixer.ts) what to play. It changes nothing in the game.
import { carInfo } from "../../cars/list";
import { forwardSpeed, TOP_SPEED } from "../../shared/car";
import { clamp, lerp, type Quat, type Vec3 } from "../../shared/math";
import type { World } from "../../shared/world";
import { Drive } from "./gears";
import type { Ear, Play, Sound } from "./mixer";
import { DOWN, WANDER } from "../../shared/zombies";
import type { WeaponInfo } from "../../weapons/list";
import type { Voice, ZombieInfo } from "../../zombies/list";
import type { Seen } from "../crowd";
import { CLICKS } from "../reload";
import type { GUN } from "./files";

const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);
const FRIENDS = 3; // only the nearest friends' engines are played
const DEATHS = 4; // death voices within half a second
/** Growls come from roughly the right direction, never from the exact place: up to 25 metres beside it. The same zombie is always off by the same amount, so listening longer doesn't help either. */
export function vague(id: number, x: number, z: number, eye: Vec3, share: number): [number, number] {
  const a = Math.abs(Math.sin(id * 12.9898) * 43758.5453) % 6.2832, off = Math.min(25, Math.hypot(x - eye[0], z - eye[2]) * share) * (0.7 + (Math.abs(Math.sin(id * 78.233) * 9631.7) % 0.3)); return [x + Math.sin(a) * off, z + Math.cos(a) * off];
}
/** A car on the screen. type: the id of the car. push: how fast it gains speed, in m/s². down: a wheel touches the ground. */
export interface Heard { id: number; type: string; p: Vec3; q: Quat; v: Vec3; slide: number; push: number; down: boolean }

export class Ears {
  /** The player's own pedal, -1 to 1. */ pedal = 0; /** the player's own car */ me = 0;
  private drives = new Map<number, Drive>(); private cars: Heard[] = []; private ear: Ear = { p: [0, 0, 0], right: [1, 0], ahead: [0, 1] }; private time = 0;
  constructor(private sound: Sound, private world: World) {}

  // ---------- zombies ----------
  private growlAt = 1; private snarlAt = 0; private giantAt = 0; private deaths: number[] = [];
  /** Plays the voice of a zombie: as loud as o says, and a little different for some types. */
  private say([name, louder = 0, rate = 1]: Voice, o: Omit<Play, "bus">) { this.sound.play(name, { ...o, bus: "zombie", loud: o.loud + louder, rate }); }
  /** A zombie is crushed. own: by the player. */
  crushed(p: Vec3, { big, voice }: ZombieInfo, own: boolean) {
    this.deaths = this.deaths.filter((t) => t > this.time - 0.5); if (!big && this.deaths.length >= DEATHS) return; this.deaths.push(this.time);
    this.say(voice.death, { at: [p[0], p[1] + 1, p[2]], near: own ? 14 : 9, far: big ? 200 : 100, loud: (big ? -15 : -16) - (own ? 0 : 8), vary: 0.08, keep: big });
  }
  /** All zombies this player knows about: now and then one of them is heard. */
  private horde(zombies: Seen[], dt: number) {
    const [ex, , ez] = this.ear.p, far = (z: Seen) => Math.hypot(z.x - ex, z.z - ez), some = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    const at = (z: Seen, share: number): Vec3 => { const [x, y] = vague(z.id, z.x, z.z, this.ear.p, share); return [x, this.world.ground(x, y).h + 1.5, y]; };
    const giants = zombies.filter((z) => z.kind.big && z.st !== DOWN), quiet = zombies.filter((z) => !z.kind.big && z.st === WANDER && far(z) < 105), close = zombies.filter((z) => !z.kind.big && z.st !== WANDER && z.st !== DOWN && far(z) < 45);
    if ((this.growlAt -= dt) <= 0) { // the nearer of two is chosen
      this.growlAt = (3.5 + 8 / (quiet.length + 2)) * (0.7 + Math.random() * 0.7); if (quiet.length) { const a = some(quiet), b = some(quiet), z = far(a) < far(b) ? a : b; this.say(z.kind.voice.call, { at: at(z, 0.4), near: 22, far: 110, loud: -18, vary: 0.08 }); }
    }
    if ((this.snarlAt -= dt) <= 0) { this.snarlAt = close.length ? (1.8 + 4 / (close.length + 1)) * (0.7 + Math.random() * 0.6) : 0.2; if (close.length) { const z = some(close); this.say(z.kind.voice.call, { at: at(z, 0.12), near: 13, far: 70, loud: -17, vary: 0.08 }); } }
    if ((this.giantAt -= dt) <= 0) { this.giantAt = 0.5; const z = some(giants); if (z) { const wild = z.st !== WANDER; this.say(z.kind.voice.call, { at: at(z, wild ? 0.12 : 0.4), near: 28, far: 170, loud: wild ? -18 : -20, vary: 0.06, keep: true }); this.giantAt = (wild ? 5 : 8) + Math.random() * 4; } }
  }

  // ---------- guns: only in modes that have them ----------
  private reloading = new Map<number, number>();
  /** One sound of a gun at p. The player's own comes from the middle, a friend's from its place, and quieter. */
  private gun({ sound }: WeaponInfo, what: (typeof GUN)[number], p: Vec3, own: boolean, loud: number) { this.sound.play(`${sound} ${what}`, { bus: "gun", loud: loud - (own ? 0 : 6), at: own ? undefined : p, near: 10, far: what === "shot" ? 180 : 45, vary: 0.03, keep: own }); }
  /** One shot. */
  shot(w: WeaponInfo, p: Vec3, own: boolean) { this.gun(w, "shot", p, own, -21); }
  /** For every gun in every picture. done: how much of the reloading is done, 0 to 1, or -1. */
  reload(id: number, w: WeaponInfo, p: Vec3, own: boolean, done: number) {
    const before = this.reloading.get(id) ?? -1; if (done >= 0 && done < before && done > before - 0.1) return; this.reloading.set(id, done); // the clock of the server can go back a little: nothing is heard twice
    if (before < 0 || done < before) return; // whoever comes in the middle of it doesn't hear everything at once
    for (const [at, what] of CLICKS) if (before < at && done >= at) this.gun(w, what, p, own, -14);
  }
  /** The player wants to fire, but there are no bullets left. */
  empty(w: WeaponInfo) { this.gun(w, "empty", this.ear.p, true, -16); }

  // ---------- cars ----------
  /** For every car in every picture. */
  car(c: Heard) { this.cars.push(c); }
  /** Once for every picture, last. */
  frame(eye: Vec3, look: Vec3, dt: number, zombies: Seen[] = []) {
    const x = look[0] - eye[0], z = look[2] - eye[2], l = Math.hypot(x, z) || 1; this.time += dt;
    this.ear = { p: eye, ahead: [x / l, z / l], right: [-z / l, x / l] };
    this.horde(zombies, dt);
    const far = (c: Heard) => (c.id === this.me ? -1 : Math.hypot(c.p[0] - eye[0], c.p[1] - eye[1], c.p[2] - eye[2]));
    this.cars.sort((a, b) => far(a) - far(b)); this.cars.forEach((c, i) => this.drive(c, i <= FRIENDS, dt));
    for (const id of this.drives.keys()) if (!this.cars.some((c) => c.id === id)) this.drives.delete(id); this.cars = [];
    this.sound.frame(this.ear);
  }
  /** What the engine of a car does now, for the test page. */
  motor(id: number) { return this.drives.get(id); }

  private drive(c: Heard, near: boolean, dt: number) {
    let d = this.drives.get(c.id); if (!d) this.drives.set(c.id, d = new Drive());
    const own = c.id === this.me, ahead = forwardSpeed(c), speed = Math.hypot(c.v[0], c.v[2]), S = this.sound, k = speed / TOP_SPEED;
    // What a friend's foot does has to be guessed: gaining speed, or keeping it up against the wind.
    const gas = own ? (this.pedal * ahead > -0.8 ? Math.abs(this.pedal) : 0) : c.push * Math.sign(ahead || 1) < -1.5 ? 0 : clamp((c.push * Math.sign(ahead || 1)) / 6 + k * 0.6, 0, 1);
    const spin = !c.down || (c.slide > 0.4 && gas > 0.5), { engine: m } = carInfo(c.type); if (m) d.step(m, ahead, gas, spin, dt); else d.load = lerp(d.load, gas, 1 - Math.exp(-6 * dt));
    if (!near) return;
    // A friend who comes closer sounds a little higher, and lower when driving away.
    const at = own ? undefined : c.p, dx = c.p[0] - this.ear.p[0], dz = c.p[2] - this.ear.p[2], away = own ? 0 : (c.v[0] * dx + c.v[2] * dz) / (Math.hypot(dx, dz) || 1), pass = 340 / (340 + clamp(away, -40, 40));
    const place = { bus: "car" as const, at, near: 7, far: 150 }, id = `${c.id} `, revs = m ? d.fire / m.max : 0;
    if (m) S.engine(id, m.sound, { ...place, fire: d.fire * pass, gas: d.load, loud: (own ? -10 : -17) + revs * 5 + d.load * 4, cut: 5000 + 5000 * revs + 5000 * d.load });
    // An electric motor: its whine climbs with the speed, and it is silent when the car stands.
    else if (speed > 0.3) S.engine(id, "electric", { ...place, fire: (150 + 42 * speed) * pass, gas: d.load, loud: (own ? -17 : -24) + 13 * Math.sqrt(k) + d.load * 5, cut: 1800 + 6000 * k });
  }
}
