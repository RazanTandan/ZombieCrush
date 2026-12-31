// Ammo crates: where they stand, and who gets one. Only in modes with a gun: how many there are and how long they stay away is in modes/.
import type { Vec3 } from "../shared/math";
import type { World } from "../shared/world";

const APART = 105, FROM_START = 70, FROM_ROAD = 17, REACH = 3.4; // metres
/** back: when it is there again, or 0 if it is there. */
export interface Crate { x: number; z: number; back: number }

/** Risky places: off the roads, where many zombies hide, and far from each other. A car can still get there. spots: the hiding places of the zombies. */
export function cratePlaces(world: World, spots: [number, number][], n: number): [number, number][] {
  const start = world.spawn(0).p, flat = (x: number, z: number) => [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].every(([a, b]) => { const g = world.ground(x + a, z + b); return g.h > 1.5 && g.n[1] > 0.9; });
  const good = spots.filter(([x, z]) => Math.hypot(x - start[0], z - start[2]) > FROM_START && flat(x, z) && world.roadDist(x, z) > FROM_ROAD && world.props.every((p) => Math.hypot(p.x - x, p.z - z) > 4))
    .map((at) => ({ at, risk: spots.filter(([x, z]) => Math.hypot(at[0] - x, at[1] - z) < 26).length })).sort((a, b) => b.risk - a.risk); // hiding places around it
  for (let gap = APART; ; gap -= 5) { // if they don't all fit, a little closer together
    const out: [number, number][] = []; for (const { at } of good) if (out.length < n && out.every((o) => Math.hypot(o[0] - at[0], o[1] - at[1]) > gap)) out.push(at);
    if (out.length === n || gap <= 0) return out;
  }
}
/** The crate that a car at p touches, if it is there. */
export const crateAt = (list: Crate[], p: Vec3, now: number) => list.find((c) => c.back <= now && Math.hypot(c.x - p[0], c.z - p[2]) < REACH);
