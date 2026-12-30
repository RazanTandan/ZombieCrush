// Zombie rules for all types, shared by the server (which decides) and the browser (which shows a hit at once). The numbers of each type are in zombies/.
import type { ZombieInfo } from "../zombies/list";
import { unrotate, type Quat, type Vec3 } from "./math";
import { HX, HZ } from "./car";

/** What a zombie is doing. */
export const WANDER = 0, CHASE = 1, DOWN = 2, HOLD = 3;

export const MAX_HOLD = 4;      // total weight that can hang on one car
export const GRAB_SPEED = 5.5;  // m/s (20 km/h): slower than this and they can grab you
export const SEE = 150;         // players are only told about zombies this close
export const ZOMBIE_DELAY = 180; // zombies are shown this many ms in the past, so they move smoothly

/** Where zombies hang on, in the car's own axes: [x, z]. */
export const SPOTS: [number, number][] = [[1.3, 0.3], [-1.3, 0.3], [0.45, -2.45], [-0.45, -2.45]];

/** Is the car's body touching a zombie standing at x, z? */
export function touches(p: Vec3, q: Quat, x: number, z: number, groundH: number, k: ZombieInfo, margin = 0) {
  if (Math.abs(p[0] - x) > 5 || Math.abs(p[2] - z) > 5 || p[1] > groundH + 0.4 + 1.8 * k.scale) return false;
  const l = unrotate(q, [x - p[0], 0, z - p[2]]);
  return Math.abs(l[0]) < HX + k.r + margin && Math.abs(l[2]) < HZ + k.r + margin;
}
/** What a hit at this speed does. Some are easier to finish off when they are already down. */
export function impact(k: ZombieInfo, down: boolean, speed: number): "crush" | "knock" | null {
  if (speed >= (down ? k.crushDown ?? k.crush : k.crush)) return "crush";
  return speed >= k.knock ? "knock" : null;
}
