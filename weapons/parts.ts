// Drawing tools that all weapons share, and the ammo crate. Only the browser uses this file. The materials are the same as for cars: see cars/parts.ts.
import { hex, Mesh } from "../client/graphics/mesh";
import type { Shape } from "../client/graphics/shape";
import type { Vec3 } from "../shared/math";
import { FLAT, SIDES, STEEL, use, V } from "../cars/parts";

/**
 * What every model.ts must contain. A weapon is built twice, both times in the same size: simple for Low, detailed for Medium and High.
 * The origin is the joint: the gun turns up and down around it. Forward is +z. The roof is `height` (from info.ts) below it, and the barrel ends `barrel` in front of it.
 */
export interface WeaponModel {
  /** What stands on the roof: it only turns to the left and right. */
  plainMount(): Mesh; mount(m: Shape): void;
  /** The gun itself: it also looks up and down. The end of its barrel gets red-hot after long bursts. In plainGun that is every part with paint 1. */
  plainGun(): Mesh; gun(m: Shape): void;
  /** The box with the bullets, in its place on the gun. It drops off when the gun reloads, and a new one comes up through the roof. */
  plainBox(): Mesh; box(m: Shape): void;
  /** Only for a gun with a belt: a curved row of bullets that turns around `at` (to the left, up) by `step` with every shot, in radians. So its bullets have to be `step` apart, and the middle of its curve is at 0, 0, 0. */
  belt?: { at: [number, number]; step: number; plain(): Mesh; fine(m: Shape): void };
  /** Where empty shells fly out, to the right. Without it there are none. */
  shells?: Vec3;
}

/** Olive green, for ammo boxes. */
export const OLIVE = V(0.33, 0.36, 0.24);
/** The crate on the island, as high as a table so that you can see it from far away. Its bottom is at y = 0. */
export const CRATE = {
  plain() {
    const m = new Mesh(), GREEN = hex("#5c6640"), DARK = hex("#3f472c"), BAND = hex("#e8b63a"), METAL = hex("#8b8d8c");
    m.box(0, 0.42, 0, 0.75, 0.42, 0.48, GREEN); m.box(0, 0.9, 0, 0.79, 0.07, 0.52, DARK); m.box(0, 0.44, 0, 0.765, 0.1, 0.495, BAND);
    for (const s of SIDES) { m.box(s * 0.5, 0.46, 0.5, 0.05, 0.5, 0.02, METAL); m.box(s * 0.8, 0.62, 0, 0.03, 0.05, 0.2, METAL); }
    return m;
  },
  fine(m: Shape) {
    use(m, FLAT, OLIVE); m.box(0, 0.42, 0, 0.75, 0.42, 0.48, 0.03); use(m, FLAT, V(0.25, 0.28, 0.18)); m.box(0, 0.9, 0, 0.79, 0.07, 0.52, 0.03); for (const z of [-1, 1]) for (const x of [-0.72, 0, 0.72]) m.box(x, 0.42, z * 0.485, 0.03, 0.4, 0.015, 0.008);
    use(m, FLAT, V(0.9, 0.68, 0.2)); m.box(0, 0.44, 0, 0.757, 0.09, 0.505, 0.01);
    for (const s of SIDES) { use(m, STEEL); m.box(s * 0.5, 0.72, 0.505, 0.05, 0.13, 0.015, 0.008); m.box(s * 0.78, 0.62, 0, 0.02, 0.02, 0.18, 0.008); for (const z of [-0.17, 0.17]) m.box(s * 0.77, 0.62, z, 0.025, 0.05, 0.02, 0.008); }
  },
};
