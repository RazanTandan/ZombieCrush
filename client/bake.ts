// Light that never changes, worked out once when the game loads: the long shadows of the hills,
// and the soft darkness on the ground around trees, rocks and houses. Only for looks.
import { clamp, smooth, type Vec3 } from "../shared/math";
import { CELL, HALF, N, type World } from "../shared/world";

export const HILL_N = 512, AO_N = 1024; // pixels along one side of each map; both cover the whole island square

export interface GroundLight {
  /** Per pixel: the height below which a hill blocks the sun, and how far away that hill is. */
  hill: Float32Array;
  /** Per pixel: how much sky light reaches the ground, 255 = all of it. */
  open: Uint8Array;
}

export function bakeGround(w: World, sun: Vec3): GroundLight {
  const H = w.height, top = H.reduce((a, b) => Math.max(a, b)), flat = Math.hypot(sun[0], sun[2]), rise = sun[1] / flat, dx = sun[0] / flat, dz = sun[2] / flat;
  const height = (x: number, z: number) => { // smooth between grid points, and quicker than world.ground()
    const gx = clamp((x + HALF) / CELL, 0, N - 0.001), gz = clamp((z + HALF) / CELL, 0, N - 0.001), i = gx | 0, j = gz | 0, a = gx - i, b = gz - j, k = j * (N + 1) + i;
    return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N + 1] * (1 - a) + H[k + N + 2] * a) * b;
  };
  const hill = new Float32Array(HILL_N * HILL_N * 2), step = (HALF * 2) / HILL_N;
  for (let j = 0; j < HILL_N; j++) for (let i = 0; i < HILL_N; i++) {
    const x = (i + 0.5) * step - HALF, z = (j + 0.5) * step - HALF, far = (top - height(x, z)) / rise;
    let best = -50, dist = 1;
    for (let t = 3; t < far; t += 1.5 + t * 0.03) { // walk towards the sun and remember the highest blocker
      const y = height(x + dx * t, z + dz * t) - t * rise;
      if (y > best) { best = y; dist = t; }
    }
    hill[(j * HILL_N + i) * 2] = best; hill[(j * HILL_N + i) * 2 + 1] = dist;
  }

  const open = new Uint8Array(AO_N * AO_N).fill(255), size = (HALF * 2) / AO_N;
  /** Darkens a round patch. dark(x, z) gets the distance from the middle along the world axes. */
  const stamp = (px: number, pz: number, reach: number, dark: (x: number, z: number) => number) => {
    const at = (v: number) => clamp(Math.floor((v + HALF) / size), 0, AO_N - 1);
    for (let j = at(pz - reach); j <= at(pz + reach); j++) for (let i = at(px - reach); i <= at(px + reach); i++)
      open[j * AO_N + i] *= 1 - dark((i + 0.5) * size - HALF - px, (j + 0.5) * size - HALF - pz);
  };
  for (const p of w.props) {
    const s = p.s, cs = Math.cos(p.yaw), sn = Math.sin(p.yaw);
    const round = (inner: number, outer: number, most: number) => stamp(p.x, p.z, outer, (x, z) => most * (1 - smooth(inner, outer, Math.hypot(x, z))));
    const box = (hx: number, hz: number, reach: number, most: number) => stamp(p.x, p.z, Math.hypot(hx, hz) + reach, (x, z) =>
      most * (1 - smooth(0, reach, Math.hypot(Math.max(0, Math.abs(x * cs - z * sn) - hx), Math.max(0, Math.abs(x * sn + z * cs) - hz)))));
    if (p.type === "pine") { round(0, 2.6 * s, 0.5); round(0.25 * s, 0.9 * s, 0.4); }
    else if (p.type === "palm") { round(0, 3.4 * s, 0.22); round(0.25 * s, 0.9 * s, 0.4); }
    else if (p.type === "dead") round(0.25 * s, 1.1 * s, 0.5);
    else if (p.type === "rock") round(0.75 * s, 1.9 * s, 0.6);
    else if (p.type === "house") box(3.6 * s, 2.8 * s, 2.4, 0.65);
    else box(0.95, 2.05, 0.9, 0.75);
  }
  return { hill, open };
}
