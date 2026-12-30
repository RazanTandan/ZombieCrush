// What an engine does while the car drives: its speed, gear changes and how hard it works. Only for the sound: the car itself has no gears.
import { clamp, lerp } from "../../shared/math";

/** gears: the speed in m/s where each gear is at its highest. idle, max: explosions a second. shift: seconds without power while changing. quick: how fast it gains and loses speed. */
export interface Motor { gears: number[]; idle: number; max: number; shift: number; quick: number }
export const MOTORS: (Motor | null)[] = [
  { gears: [8.5, 15, 23.5, 36], idle: 27, max: 178, shift: 0.22, quick: 9 },      // Old Buggy
  null,                                                                           // Sanku ko Gadi: electric, one gear
  { gears: [6, 10.5, 16.5, 25, 37], idle: 25, max: 112, shift: 0.38, quick: 5.5 }, // Dusti
];

export class Drive {
  gear = 0; fire = 25; /** 0 = rolls along, 1 = full power */ load = 0; /** seconds left of a gear change */ cut = 0;
  /** speed: m/s. gas: 0 to 1. loose: the wheels have no grip. Tells you when it changes gear: 1 up, -1 down. */
  step(m: Motor, speed: number, gas: number, loose: boolean, dt: number): number {
    let changed = 0; const g = m.gears, s = Math.abs(speed); this.cut = Math.max(0, this.cut - dt);
    if (!this.cut && !loose) {
      if (this.gear < g.length - 1 && s > g[this.gear] * lerp(0.66, 0.93, gas)) { this.gear++; changed = 1; this.cut = m.shift; }
      else if (this.gear && s < g[this.gear - 1] * 0.52) { this.gear--; changed = -1; this.cut = m.shift * 0.5; }
    }
    const pull = this.cut ? 0.05 : gas, slip = m.idle + pull * 0.3 * (m.max - m.idle); // at low speed the clutch lets the engine run faster than the wheels
    const want = clamp(Math.max(slip, (s / g[this.gear]) * m.max) + (loose ? pull * 0.4 * m.max : 0), m.idle, m.max * 1.04);
    this.fire = lerp(this.fire, want, 1 - Math.exp(-m.quick * (this.cut ? 1.6 : 1) * dt)); this.load = lerp(this.load, pull, 1 - Math.exp(-13 * dt)); return changed;
  }
}

/** Which of the recorded engine speeds to mix, and how fast to play them: [which, loudness, playing speed]. */
export function blend(made: number[], fire: number): [number, number, number][] {
  let i = 0; while (i < made.length - 2 && fire > made[i + 1]) i++;
  const k = clamp(Math.log(fire / made[i]) / Math.log(made[i + 1] / made[i]), 0, 1), at = (j: number, loud: number): [number, number, number] => [j, loud, fire / made[j]];
  return k <= 0 ? [at(i, 1)] : k >= 1 ? [at(i + 1, 1)] : [at(i, Math.cos(k * 1.5708)), at(i + 1, Math.sin(k * 1.5708))];
}
