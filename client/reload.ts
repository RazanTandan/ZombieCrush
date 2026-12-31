// How a gun is reloaded, as everybody sees it: it looks up, the empty box drops off, a new one comes up through the roof, and the belt goes in.
import { smooth, type Vec3 } from "../shared/math";

/** tip: how far the gun looks up, 0 to 1. box: it is on the gun, it is gone, or a new one is on its way. at: how far the box is from its place, in metres: left, up, to the front. belt: 0 = gone, 1 = in its place. */
export interface Handling { tip: number; box: "on" | "gone" | "new"; at: Vec3; belt: number }
/** When the old box lets go, as a part of the time it takes to reload. */
export const DROPS = 0.2;
/** When something can be heard, as a part of the same time: the old box comes off, the new one goes on, the belt goes in, and the bolt snaps shut. */
export const CLICKS = [[0.15, "off"], [0.71, "on"], [0.77, "belt"], [0.88, "bolt"]] as const;
/** done: how much of the reloading is done, 0 to 1, or -1 when the gun isn't reloading. */
export function handling(done: number): Handling {
  if (done < 0) return { tip: 0, box: "on", at: [0, 0, 0], belt: 1 };
  const tip = smooth(0, 0.1, done) * (1 - smooth(0.9, 1, done)), belt = done < 0.3 ? 1 - smooth(0.07, 0.14, done) : smooth(0.76, 0.86, done);
  if (done < DROPS) return { tip, box: "on", at: [0.1 * smooth(0.14, DROPS, done), 0, 0], belt };
  if (done < 0.45) return { tip, box: "gone", at: [0, 0, 0], belt };
  return { tip, box: done < 0.74 ? "new" : "on", at: [0.1 * (1 - smooth(0.66, 0.74, done)), -0.95 * (1 - smooth(0.45, 0.64, done)), 0], belt };
}
