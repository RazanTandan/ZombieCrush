// How zombies go for a car, in modes in which cars have health: they pound on the doors with their fists, pull at the body, or smash a window. Only the picture: the server decides what it costs (server/damage.ts).
import { clamp } from "../shared/math";

/** style: what it does. up: how far it has swung back, 0 to 1. hit: 1 in the moment it hits, then less and less. arm: which arm, for those who use one. */
export interface Blow { style: number; up: number; hit: number; arm: 0 | 1 }
export const POUND = 0, PULL = 1, SMASH = 2;
const PACE = [0.95, 1.7, 1.35], LAND = 0.62, BACK = 0.48; // seconds from one blow to the next, and when it lands and begins, as a part of that

/** rear: it hangs on at the back, where there is no window. */
const styleOf = (id: number, rear: boolean) => (rear ? (id % 2 ? PULL : POUND) : [POUND, SMASH, PULL, POUND, SMASH][id % 5]);
/** How many blows it has made since the beginning of time. Everybody has a slightly different pace, so they never hit together for long. now: in ms. */
const beat = (id: number, big: boolean | undefined, rear: boolean, now: number) => now / 1000 / (PACE[styleOf(id, rear)] * (big ? 1.5 : 1) * (0.88 + ((id * 37) % 25) / 100)) + ((id * 61) % 100) / 100;

/** What its arms are doing now. */
export function blow(id: number, big: boolean | undefined, rear: boolean, now: number): Blow {
  const n = beat(id, big, rear, now), t = n - Math.floor(n), up = t < BACK ? Math.sin((t / BACK) * Math.PI * 0.5) ** 1.5 : clamp(1 - ((t - BACK) / (LAND - BACK)) ** 2, 0, 1);
  return { style: styleOf(id, rear), up, hit: t < LAND ? 0 : Math.exp(-7 * (t - LAND)) * clamp((1 - t) * 8, 0, 1), arm: Math.floor(n) % 2 ? 1 : 0 };
}
/** Did a blow land between these two moments? */
export const lands = (id: number, big: boolean | undefined, rear: boolean, from: number, to: number) => Math.floor(beat(id, big, rear, to) - LAND) > Math.floor(beat(id, big, rear, from) - LAND);
