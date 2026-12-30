// Zombie rules shared by the server (which decides) and the browser (which shows a hit at once).
import { unrotate, type Quat, type Vec3 } from "./math";
import { HX, HZ } from "./car";

export const WALKER = 0, RUNNER = 1, GIANT = 2;
export const WANDER = 0, CHASE = 1, DOWN = 2, HOLD = 3;

/** crush: speed in m/s that kills. weight: how much it drags on a car. grip: how hard it is to shake off. */
export const KINDS = [
  { r: 0.45, scale: 1, speed: 4.2, crush: 10, knock: 3, worth: 1, weight: 1, grip: 1 },
  { r: 0.42, scale: 0.96, speed: 8, crush: 10, knock: 3, worth: 1, weight: 1, grip: 0.8 },
  { r: 0.95, scale: 2.3, speed: 3.4, crush: 17, knock: 7, worth: 20, weight: 2, grip: 1.8 },
];
export const MAX_HOLD = 4;      // total weight that can hang on one car
export const GRAB_SPEED = 5.5;  // m/s (20 km/h): slower than this and they can grab you
export const SEE = 150;         // players are only told about zombies this close
export const ZOMBIE_DELAY = 180; // zombies are shown this many ms in the past, so they move smoothly

/** Where zombies hang on, in the car's own axes: [x, z]. */
export const SPOTS: [number, number][] = [[1.3, 0.3], [-1.3, 0.3], [0.45, -2.45], [-0.45, -2.45]];

/** Is the car's body touching a zombie standing at x, z? */
export function touches(p: Vec3, q: Quat, x: number, z: number, groundH: number, kind: number, margin = 0) {
  const k = KINDS[kind];
  if (Math.abs(p[0] - x) > 5 || Math.abs(p[2] - z) > 5 || p[1] > groundH + 0.4 + 1.8 * k.scale) return false;
  const l = unrotate(q, [x - p[0], 0, z - p[2]]);
  return Math.abs(l[0]) < HX + k.r + margin && Math.abs(l[2]) < HZ + k.r + margin;
}
/** What a hit at this speed does. A giant that is already down is easier to finish off. */
export function impact(kind: number, down: boolean, speed: number): "crush" | "knock" | null {
  const k = KINDS[kind];
  if (speed >= (kind === GIANT && down ? 10 : k.crush)) return "crush";
  return speed >= k.knock ? "knock" : null;
}
