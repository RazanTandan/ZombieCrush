// How a gun works: fire rate, magazine, reloading and spread. The server decides with it, and the browser runs the same gun next to it, so that everything shows at once.
// Both do exactly one step for every position message, with the time that the message gives. So they always agree. The numbers of each weapon are in weapons/.
import type { CarInfo } from "../cars/list";
import type { WeaponInfo } from "../weapons/list";
import { add, clamp, lerp, rng, rotate, type Vec3 } from "./math";
import { unpack, type GunState, type Wire } from "./protocol";

/** ms: a shot may come this much too early, because it always waits for a position message. The next one then has to wait longer, so it is never more than the fire rate. */
const EARLY = 35;
const LATE = 60; // ms: a shot that comes this much too late in a burst doesn't delay the ones after it
const RAD = Math.PI / 180;

export class Gun implements GunState {
  at = 0; loaded: number; spare: number; ready = 0; full = 0; heat = 0; shots = 0;
  constructor(readonly info: WeaponInfo) { this.loaded = info.magazine; this.spare = info.spare; }

  /** Moves the gun on to time t (ms). fire: the button is held down. reload: the player wants a new magazine. Returns true if this is a shot. */
  step(t: number, fire: boolean, reload: boolean): boolean {
    const { rate, magazine, burst, reload: wait } = this.info; t = Math.max(t, this.at);
    const pause = Math.max(0, t - Math.max(this.at, this.ready + 50)); this.heat = Math.max(0, this.heat - pause / (burst.rest * 1000)); this.at = t; // it calms down as soon as it stops firing
    if (this.full && t >= this.full) { const n = Math.min(magazine - this.loaded, this.spare); this.loaded += n; this.spare -= n; this.full = 0; }
    if (!this.full && this.spare && (reload ? this.loaded < magazine : !this.loaded)) this.full = t + wait * 1000;
    if (!fire || this.full || !this.loaded || t < this.ready - EARLY) return false;
    this.ready = (t < this.ready + LATE ? this.ready : t) + 1000 / rate; this.loaded--; this.shots++; this.heat = Math.min(1, this.heat + 1 / burst.wild);
    return true;
  }
  /** A crate fills up the spare bullets. False if there is nothing to fill. */
  refill() { if (this.spare >= this.info.spare) return false; this.spare = this.info.spare; return true; }

  /** A new car comes with a full magazine. The spare bullets stay as they are. */
  fill() { this.loaded = this.info.magazine; this.full = this.heat = 0; }

  state(): GunState { const { at, loaded, spare, ready, full, heat, shots } = this; return { at, loaded, spare, ready, full, heat, shots }; }
  set(s: GunState) { Object.assign(this, s); }
}

/** How much the car shakes the gun, in degrees: bumps and drifting. was: the position message before this one. */
export function shaking({ shake }: WeaponInfo, was: Wire | undefined, s: Wire) {
  return Math.min(shake.most, (was ? Math.abs(s[8] - was[8]) * shake.bump : 0) + s[11] * shake.drift);
}
/** How far a bullet can go off the aim right now, in degrees. */
export function spread({ spread: [least, most], burst }: WeaponInfo, heat: number, shake: number) {
  const calm = burst.calm / burst.wild; return lerp(least, most, clamp((heat - calm) / (1 - calm), 0, 1)) + shake;
}
/** Which way bullet number n flies. yaw, pitch: the aim. The same number always goes the same way, so the browser shows what the server decides. */
export function flight(yaw: number, pitch: number, off: number, n: number): Vec3 {
  const r = rng(n * 7919 + 17), a = r() * Math.PI * 2, d = off * RAD * Math.sqrt(r()), y = yaw + (Math.cos(a) * d) / Math.max(0.2, Math.cos(pitch)), p = pitch + Math.sin(a) * d;
  return [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
}
/** The damage of one bullet after d metres. */
export const damageAt = ({ damage, near, range, far }: WeaponInfo, d: number) => damage * lerp(1, far, clamp((d - near) / (range - near), 0, 1));

/** Where the gun turns, on the roof of a car. Every bullet starts here. */
export function joint(s: Wire, car: CarInfo, { height }: WeaponInfo): Vec3 { const { p, q } = unpack(s), [x, y, z] = car.roof; return add(p, rotate(q, [x, y + height, z])); }
