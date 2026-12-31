// What an engine does while the car drives: its speed, gear changes and how hard it works. Only for the sound: the car itself has no gears.
// The gears of each car are in its info.ts.
import type { Engine } from "../../cars/list";
import { clamp, lerp } from "../../shared/math";

export class Drive {
  gear = 0; fire = 25; /** 0 = rolls along, 1 = full power */ load = 0; /** seconds left of a gear change */ cut = 0;
  /** speed: m/s. gas: 0 to 1. loose: the wheels have no grip. Tells you when it changes gear: 1 up, -1 down. */
  step(m: Engine, speed: number, gas: number, loose: boolean, dt: number): number {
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
