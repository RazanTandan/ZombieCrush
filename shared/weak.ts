// What damage does to driving: less push from the engine, and a car that pulls to one side. The numbers are `weak` in modes/, what they do to the car is in car.ts.
// Every browser works it out for its own car, like all driving. Health and the side that was hit most come from the server.
import type { CarRules } from "../modes/list";
import { clamp } from "./math";

const POWER = 0.1, PULL = 0.03; // the most that changes in a second, so that the driver never feels a sudden step: 10% less engine takes one second

export class Weak {
  /** What is left of the engine, and how far the car steers by itself, + to the left. See Input in car.ts. */
  power = 1; pull = 0;
  /** dt seconds later. left: how much health the car has, from 0 to 1, or null where cars have none. side: which side was hit most, 1 left and -1 right. */
  step(rules: CarRules | undefined, left: number | null, side: number, dt: number) {
    const now = left === null ? undefined : rules?.weak.findLast((w) => left < w.below);
    this.power += clamp((now?.power ?? 1) - this.power, -POWER * dt, POWER * dt); this.pull += clamp((now?.pull ?? 0) * side - this.pull, -PULL * dt, PULL * dt);
  }
}
