// Light that never changes, worked out once when the game loads: the long shadows of the hills,
// and the soft darkness on the ground around trees, rocks and houses. Only for looks.
import { clamp, smooth, type Vec3 } from "../../shared/math";
import { CELL, HALF, N, type RoadPoint, type World } from "../../shared/world";

export const HILL_N = 512, AO_N = 1024, ROAD_N = 1024; // pixels along one side of each map; all cover the whole island square

export interface GroundLight {
  /** Per pixel: the height below which a hill blocks the sun, and how far away that hill is. */
  hill: Float32Array;
  /** Per pixel: how much sky light reaches the ground, 255 = all of it. */
  open: Uint8Array;
  /** Per grid point: smooth normal x and z, height, 0. */
  land: Float32Array;
  /** Per pixel, 255 = 10 m: distance to the middle of the main road, and of the side roads. Then the place along the road, as sine and cosine of a 4 m circle. */
  roads: Uint8Array;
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
  const M = N + 1, land = new Float32Array(M * M * 4), h = (i: number, j: number) => H[clamp(j, 0, N) * M + clamp(i, 0, N)];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const sx = (h(i + 1, j) - h(i - 1, j)) / (2 * CELL), sz = (h(i, j + 1) - h(i, j - 1)) / (2 * CELL), l = Math.hypot(sx, sz, 1);
    land.set([-sx / l, -sz / l, H[j * M + i], 0], (j * M + i) * 4);
  }
  return { hill, open, land, roads: bakeRoads(w.roads) };
}

function bakeRoads(points: RoadPoint[]) {
  const out = new Uint8Array(ROAD_N * ROAD_N * 4).fill(255), size = (HALF * 2) / ROAD_N, near = new Float32Array(ROAD_N * ROAD_N).fill(99), reach = 9.5;
  for (const road of new Set(points.map((p) => p.road))) {
    const line = points.filter((p) => p.road === road); if (Math.hypot(line[0].x - line.at(-1)!.x, line[0].z - line.at(-1)!.z) < 5) line.push(line[0]); // the ring road ends where it starts
    const steps = line.slice(1).map((p, i) => Math.hypot(p.x - line[i].x, p.z - line[i].z)), total = steps.reduce((a, b) => a + b, 0), fit = (Math.round(total / 4) * 4) / total;
    let s = 0;
    steps.forEach((l, n) => {
      const a = line[n], b = line[n + 1], ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, at = (v: number) => clamp(Math.floor((v + HALF) / size), 0, ROAD_N - 1);
      for (let j = at(Math.min(a.z, b.z) - reach); j <= at(Math.max(a.z, b.z) + reach); j++) for (let i = at(Math.min(a.x, b.x) - reach); i <= at(Math.max(a.x, b.x) + reach); i++) {
        const x = (i + 0.5) * size - HALF - a.x, z = (j + 0.5) * size - HALF - a.z, t = clamp(x * ux + z * uz, 0, l), d = Math.hypot(x - ux * t, z - uz * t), k = j * ROAD_N + i, c = k * 4 + (road ? 1 : 0);
        if (d >= 10) continue;
        out[c] = Math.min(out[c], Math.round(d * 25.5));
        if (d < near[k]) { near[k] = d; const q = ((s + t) * fit * Math.PI) / 2; out[k * 4 + 2] = Math.round((Math.sin(q) * 0.5 + 0.5) * 255); out[k * 4 + 3] = Math.round((Math.cos(q) * 0.5 + 0.5) * 255); }
      }
      s += l;
    });
  }
  return out;
}
