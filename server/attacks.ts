// Quiet moments and big attacks: when the horde comes, for whom, and from where. Only in modes that have attacks: their numbers are in modes/.
// What a zombie does on its way is in horde.ts.
import { lerp, type Vec3 } from "../shared/math";
import type { World } from "../shared/world";
import type { AttackRules } from "../modes/list";
import type { CarView, Zombie } from "./horde";

const SIDES = 6;         // the directions around a car that are told apart
const EVERY = [600, 250]; // ms between two new groups, and in the wild last part
const AGAIN = 2000;      // ms: how often more zombies join an attack that is going on

const away = (p: Vec3, x: number, z: number) => Math.hypot(p[0] - x, p[2] - z);
const side = (p: Vec3, x: number, z: number) => Math.floor((Math.atan2(x - p[0], z - p[2]) / (Math.PI * 2) + 1) * SIDES) % SIDES;

export class Attacks {
  /** An attack is going on. */
  on = false;
  private until: number; private groupAt = 0; private callAt = 0;

  constructor(readonly rules: AttackRules, private world: World, private spots: [number, number][], now: number, private rand: () => number) { this.until = now + this.between(rules.first) * 1000; }
  private between([a, b]: [number, number]) { return a + this.rand() * (b - a); }

  /** Moves on in time. most: how many zombies there may be. Returns how many there should be right now, and whether a new group is due. */
  step(now: number, most: number, frenzy: boolean, list: Zombie[], cars: CarView[]) {
    const { rules } = this, was = this.on;
    if (frenzy) this.on = true; // one long attack
    else if (now >= this.until) { this.on = !this.on; this.until = now + this.between(this.on ? rules.attack : rules.quiet) * 1000; }
    if (was && !this.on) for (const z of list) z.prey = 0; // whoever has not found anyone goes home
    if (this.on && (!was || now >= this.callAt)) { this.callAt = now + AGAIN; this.call(list, cars); }
    const due = now >= this.groupAt; if (due) this.groupAt = now + EVERY[frenzy ? 1 : 0];
    return { want: Math.round(this.on ? most : most * rules.calm), due };
  }
  /** Everyone who waits near a car goes for it. */
  private call(list: Zombie[], cars: CarView[]) {
    for (const z of list) {
      if (cars.some((c) => c.id === z.prey)) continue;
      let d = this.rules.far; z.prey = 0;
      for (const c of cars) { const e = away(c.p, z.x, z.z); if (e < d) { d = e; z.prey = c.id; } }
    }
  }

  /** How many come together. */
  size() { return Math.floor(this.between([this.rules.group[0], this.rules.group[1] + 1])); }

  /**
   * Where a new group appears, and the car it goes for: always a hiding place far enough from every car. In an attack it goes for the player who has
   * the fewest after them, and comes from the side where the fewest are. Nothing if there is no good place at the moment.
   */
  place(list: Zombie[], cars: CarView[]): { at: [number, number]; prey: number } | undefined {
    const { near, far } = this.rules, free = this.spots.filter(([x, z]) => cars.every((c) => away(c.p, x, z) > near));
    if (this.on) {
      const after = (c: CarView) => list.filter((z) => z.prey === c.id), c = cars.map((c) => ({ c, n: after(c).length + this.rand() * 0.5 })).sort((a, b) => a.n - b.n)[0].c;
      const many = Array.from({ length: SIDES }, () => this.rand() * 0.5); for (const z of after(c)) many[side(c.p, z.x, z.z)]++;
      const round = free.filter(([x, z]) => away(c.p, x, z) < far);
      for (const s of many.map((n, i) => ({ n, i })).sort((a, b) => a.n - b.n)) { const at = this.pick(round.filter(([x, z]) => side(c.p, x, z) === s.i), cars); if (at) return { at, prey: c.id }; }
    }
    const at = this.pick(free, cars); return at && { at, prey: 0 };
  }
  /** One of these places, if possible behind a hill for everyone. */
  private pick(from: [number, number][], cars: CarView[]) {
    let at: [number, number] | undefined;
    for (let t = 0; t < 5 && from.length; t++) { at = from[Math.floor(this.rand() * from.length)]; if (cars.every((c) => this.hill(c.p, at!))) break; }
    return at;
  }
  /** Is there ground between a driver and somebody who stands there? */
  private hill(p: Vec3, [x, z]: [number, number]) {
    const top = this.world.ground(x, z).h + 1.7, n = Math.ceil(away(p, x, z) / 4);
    for (let i = 1; i < n; i++) if (this.world.ground(lerp(p[0], x, i / n), lerp(p[2], z, i / n)).h > lerp(p[1] + 1.8, top, i / n)) return true;
    return false;
  }
}
