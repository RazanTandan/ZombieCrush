// Decides what the player hears: it looks at what the game already knows (cars, zombies, the round) and tells the mixer (sound.ts) what to play. It changes nothing in the game.
import { forwardSpeed, TOP_SPEED } from "../shared/car";
import { clamp, lerp, type Quat, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import { blend, Drive, MOTORS } from "./gears";
import { FIRE } from "./rates";
import type { Ear, Sound } from "./sound";

const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);
const FRIENDS = 3; // only the nearest friends' engines are played
/** A car on the screen. push: how fast it gains speed, in m/s². down: a wheel touches the ground. */
export interface Heard { id: number; type: number; p: Vec3; q: Quat; v: Vec3; slide: number; push: number; down: boolean }

export class Ears {
  /** The player's own pedal, -1 to 1. */ pedal = 0; /** the player's own car */ me = 0;
  private drives = new Map<number, Drive>(); private cars: Heard[] = []; private ear: Ear = { p: [0, 0, 0], right: [1, 0], ahead: [0, 1] }; private time = 0;
  private jerk = 0; private knocked = 0; private rattle = 0; private lastCrash = { t: -9, p: [0, 0, 0] as Vec3 };
  constructor(private sound: Sound, private world: World) {}

  /** For every car in every picture. */
  car(c: Heard) { this.cars.push(c); }
  /** How hard the ground pushes the player's own car up, in m/s². */
  bump(up: number) { this.jerk = Math.max(this.jerk, up); }
  /** A car hits something. hard: the speed it loses at once, in m/s. */
  crash(id: number, p: Vec3, hard: number) {
    if (this.time - this.lastCrash.t < 0.14 && Math.hypot(p[0] - this.lastCrash.p[0], p[2] - this.lastCrash.p[2]) < 7) return; // two cars that hit each other make one crash
    this.lastCrash = { t: this.time, p: [...p] }; const k = ramp(1.2, 16, hard), own = id === this.me;
    this.sound.play("crash", { bus: "effects", loud: lerp(-27, -9, Math.sqrt(k)), at: own ? undefined : [...p], near: 9, far: 190, rate: lerp(1.25, 0.82, k), cut: lerp(2200, 14000, k), keep: k > 0.4 }); if (own) this.rattle = Math.max(this.rattle, k);
  }
  /** A car comes down after a jump. hard: how fast it falls, in m/s. */
  land(id: number, p: Vec3, hard: number) {
    const k = ramp(1.5, 11, hard), own = id === this.me; if (!k) return;
    this.sound.play("land", { bus: "effects", loud: lerp(-27, -13, Math.sqrt(k)), at: own ? undefined : [...p], near: 8, far: 110, rate: lerp(1.3, 0.85, k), cut: lerp(1800, 12000, k) }); if (own) this.rattle = Math.max(this.rattle, 0.5 + k);
  }

  /** Once for every picture, last. */
  frame(eye: Vec3, look: Vec3, dt: number) {
    const x = look[0] - eye[0], z = look[2] - eye[2], l = Math.hypot(x, z) || 1; this.time += dt;
    this.ear = { p: eye, ahead: [x / l, z / l], right: [-z / l, x / l] };
    const far = (c: Heard) => (c.id === this.me ? -1 : Math.hypot(c.p[0] - eye[0], c.p[1] - eye[1], c.p[2] - eye[2]));
    this.cars.sort((a, b) => far(a) - far(b)); this.cars.forEach((c, i) => this.drive(c, i <= FRIENDS, dt)); this.cars = [];
    for (const id of this.drives.keys()) if (!this.seen.has(id)) this.drives.delete(id); this.seen.clear();
    this.sound.frame(this.ear);
  }
  private seen = new Set<number>();

  private drive(c: Heard, near: boolean, dt: number) {
    let d = this.drives.get(c.id); if (!d) this.drives.set(c.id, d = new Drive()); this.seen.add(c.id);
    const own = c.id === this.me, ahead = forwardSpeed(c), speed = Math.hypot(c.v[0], c.v[2]), S = this.sound, k = speed / TOP_SPEED;
    // What a friend's foot does has to be guessed: gaining speed, or keeping it up against the wind.
    const gas = own ? (this.pedal * ahead > -0.8 ? Math.abs(this.pedal) : 0) : c.push * Math.sign(ahead || 1) < -1.5 ? 0 : clamp((c.push * Math.sign(ahead || 1)) / 6 + k * 0.6, 0, 1);
    const spin = !c.down || (c.slide > 0.4 && gas > 0.5), m = MOTORS[c.type], changed = m ? d.step(m, ahead, gas, spin, dt) : 0; if (!m) d.load = lerp(d.load, gas, 1 - Math.exp(-6 * dt));
    if (!near) return;
    const at = own ? undefined : c.p, name = c.type === 2 ? "diesel" : "buggy", place = { bus: "engine" as const, at, near: 7, far: 150 }, id = `${c.id} `;
    // A friend who comes closer sounds a little higher, and lower when driving away.
    const dx = c.p[0] - this.ear.p[0], dz = c.p[2] - this.ear.p[2], away = own ? 0 : (c.v[0] * dx + c.v[2] * dz) / (Math.hypot(dx, dz) || 1), pass = 340 / (340 + clamp(away, -40, 40));
    if (m) {
      const revs = d.fire / m.max, loud = (own ? -37 : -30) + revs * 4.5 + d.load * 4.5, dull = 700 + 2600 * revs + 5200 * d.load;
      for (const [i, share, rate] of blend(FIRE[name], d.fire)) if (share > 0.02) S.hold(id + name + i, `${name}${i}` as "buggy0", { ...place, loud: loud + 20 * Math.log10(share), rate: rate * pass, cut: dull });
      if (changed && own) S.play("knock", { bus: "engine", loud: -37, rate: 1.7, cut: 3000 });
      if (changed > 0 && c.type === 2) S.play("valve", { ...place, loud: (own ? -35 : -30) + d.load * 3, rate: 1, vary: 0.08, at: at && [...at] });
    } else {
      S.hold(id + "whine", "electric", { ...place, loud: (own ? -50 : -44) + 15 * Math.sqrt(k) + d.load * 5 * ramp(0, 6, speed), rate: (0.3 + 2.3 * k) * pass, cut: 1400 + 5200 * k });
      if (own || speed < 14) S.hold(id + "fan", "fan", { ...place, loud: (own ? -41 : -38) + d.load * 3, rate: 0.9 + d.load * 0.25 + k * 0.3 });
    }
    // Tyres: rolling, and sliding sideways or braking hard
    const slip = c.down ? Math.max(c.slide, ramp(4, 13, -c.push * Math.sign(ahead)) * 0.7) * ramp(1.5, 9, speed) : 0, road = this.world.ground(c.p[0], c.p[2]).h > 0.1 ? 1 : 0;
    const roll = c.down ? ramp(0.5, 7, speed) * (0.35 + 0.65 * k) : 0, tyres = { bus: "effects" as const, at, near: 6, far: 100 };
    if (roll && own) S.hold(id + "dirt", "dirt", { ...tyres, loud: -32 + 20 * Math.log10(roll), rate: 0.72 + 0.5 * k, cut: road ? 1200 + 7000 * k : 700 });
    if (slip > 0.04) S.hold(id + "skid", "skid", { ...tyres, loud: (own ? -26 : -21) + 20 * Math.log10(slip) * 0.8, rate: 0.8 + 0.3 * k + 0.12 * slip }); else if (roll && !own) S.hold(id + "dirt", "dirt", { ...tyres, loud: -26 + 20 * Math.log10(roll), rate: 0.75 + 0.5 * k });
    if (!own) return;
    if (speed > 8) S.hold("rush", "rush", { bus: "effects", loud: -62 + 31 * ramp(6, 33, speed) ** 0.7, rate: 0.75 + 0.5 * k });
    // Suspension: every hard bump knocks, and shakes the loose parts of the buggy
    this.knocked -= dt; const hard = ramp(7, 42, this.jerk); this.jerk = 0;
    if (hard > 0 && this.knocked <= 0 && c.down) { this.knocked = 0.11; S.play("knock", { bus: "effects", loud: lerp(-33, -20, Math.sqrt(hard)), rate: lerp(1.15, 0.9, hard) * (c.type === 2 ? 0.8 : 1), vary: 0.09 }); this.rattle = Math.max(this.rattle, 0.25 + hard * 0.75); }
    this.rattle *= Math.exp(-3.2 * dt);
    if (c.type === 0) S.hold("rattle", "rattle", { bus: "engine", loud: -47 + 5 * d.load + 7 * k + 11 * Math.min(1, this.rattle), rate: 0.85 + 0.35 * k });
  }
}
