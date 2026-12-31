// The island. Built from a fixed seed, so every player and the server get the same map. What stands on it is in objects/, and where it stands is in scatter() below.
import { objectInfo } from "../objects/list";
import { clamp, lerp, norm, rng, smooth, type Vec3 } from "./math";

export const CELL = 2, N = 256, HALF = (CELL * N) / 2, ISLAND_R = 236;

function hash(ix: number, iz: number, s: number) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise, -1..1 */
export function noise(x: number, z: number, s: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = smooth(0, 1, x - ix), fz = smooth(0, 1, z - iz);
  return lerp(lerp(hash(ix, iz, s), hash(ix + 1, iz, s), fx), lerp(hash(ix, iz + 1, s), hash(ix + 1, iz + 1, s), fx), fz) * 2 - 1;
}

const coast = (x: number, z: number) =>
  smooth(1, 0.76, Math.hypot(x, z) / ISLAND_R + noise(x / 60, z / 60, 7) * 0.09);

function hills(x: number, z: number) {
  const c = coast(x, z);
  const big = Math.max(0, noise(x / 62, z / 62, 1) * 0.75 + noise(x / 30, z / 30, 2) * 0.35 + 0.12);
  return -5 + c * (7.2 + big * 19);
}

export interface RoadPoint { x: number; z: number; h: number; dx: number; dz: number; road: number; i: number }
const LOOPS: { pts: [number, number][]; closed: boolean }[] = [
  { closed: true, pts: [[0, -148], [72, -132], [128, -84], [146, -10], [112, 58], [120, 112], [54, 146], [-24, 122], [-88, 138], [-138, 82], [-120, 14], [-150, -48], [-104, -112], [-50, -118]] },
  { closed: false, pts: [[0, -148], [-14, -92], [24, -44], [-6, 6], [30, 52], [6, 92], [-24, 122]] },
  { closed: false, pts: [[-120, 14], [-72, -6], [-6, 6], [52, -14], [98, 8], [146, -10]] },
];

function buildRoads(): RoadPoint[] {
  const out: RoadPoint[] = [];
  LOOPS.forEach(({ pts, closed }, road) => {
    const n = pts.length, at = (i: number) => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)];
    const raw: [number, number][] = [];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2);
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const f = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
        raw.push([f(0), f(1)]);
      }
    }
    const m = raw.length, idx = (i: number) => closed ? (i + m) % m : clamp(i, 0, m - 1);
    raw.forEach(([x, z], i) => {
      let h = 0;
      for (let k = -9; k <= 9; k++) h += hills(...raw[idx(i + k)]) / 19;
      const p = raw[idx(i + 1)], q = raw[idx(i - 1)], l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
      out.push({ x, z, h: Math.max(1.6, h), dx: (p[0] - q[0]) / l, dz: (p[1] - q[1]) / l, road, i });
    });
  });
  return out;
}

export type Collider =
  | { kind: "circle"; x: number; z: number; r: number; top: number }
  | { kind: "box"; x: number; z: number; hx: number; hz: number; yaw: number; top: number };
/** One tree, rock, house or wreck. type: its folder in objects/. s: its size. seed: decides the small differences between two of the same type. */
export interface Prop { type: string; x: number; y: number; z: number; yaw: number; s: number; seed: number }
export interface Ground { h: number; n: Vec3 }

export class World {
  height = new Float32Array((N + 1) ** 2);
  roadness = new Float32Array((N + 1) ** 2);
  roads = buildRoads();
  props: Prop[] = [];
  private grid = new Map<number, Collider[]>();

  constructor() {
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = i * CELL - HALF, z = j * CELL - HALF, k = j * (N + 1) + i;
      let best = 1e9, rp = this.roads[0];
      // Blend heights near junctions so crossing roads meet smoothly.
      let sum = 0, wsum = 0;
      for (const p of this.roads) {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < best) { best = d; rp = p; }
        if (d < 400) { const w = 1 / (d + 1) ** 2; sum += w * p.h; wsum += w; }
      }
      const d = Math.sqrt(best), road = 1 - smooth(3.6, 11, d);
      const c = coast(x, z);
      const rough = c * (noise(x / 9, z / 9, 3) * 0.55 + noise(x / 4.5, z / 4.5, 4) * 0.22);
      let h = hills(x, z) + rough;
      if (road > 0 && wsum) {
        const bumps = noise(x / 5.5, z / 5.5, 5) * 0.2 + noise(x / 13, z / 13, 6) * 0.45
          + Math.max(0, Math.sin(rp.i / 7.5) - 0.55) * 1.9; // crests you can jump off
        h = lerp(h, sum / wsum + bumps, road);
      }
      this.height[k] = h;
      this.roadness[k] = 1 - smooth(2.8, 5.2, d + noise(x / 3, z / 3, 9) * 0.8);
    }
    this.scatter();
  }

  ground(x: number, z: number): Ground {
    const gx = (x + HALF) / CELL, gz = (z + HALF) / CELL, i = Math.floor(gx), j = Math.floor(gz);
    if (!(i >= 0 && j >= 0 && i < N && j < N)) return { h: -5, n: [0, 1, 0] };
    const fx = gx - i, fz = gz - j, k = j * (N + 1) + i, H = this.height;
    const a = H[k], b = H[k + 1], c = H[k + N + 1], d = H[k + N + 2];
    const [h, sx, sz] = fx + fz < 1
      ? [a + (b - a) * fx + (c - a) * fz, b - a, c - a]
      : [d + (c - d) * (1 - fx) + (b - d) * (1 - fz), d - c, d - b];
    return { h, n: norm([-sx / CELL, 1, -sz / CELL]) };
  }

  nearestRoad(x: number, z: number): RoadPoint {
    let best = 1e9, r = this.roads[0];
    for (const p of this.roads) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) { best = d; r = p; }
    }
    return r;
  }
  roadDist(x: number, z: number) { const p = this.nearestRoad(x, z); return Math.hypot(p.x - x, p.z - z); }

  /** Can you look from one point to the other over the hills? Trees and houses don't count. */
  open(a: Vec3, b: Vec3) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 4);
    for (let i = 1; i < n; i++) if (this.ground(lerp(a[0], b[0], i / n), lerp(a[2], b[2], i / n)).h > lerp(a[1], b[1], i / n)) return false;
    return true;
  }

  /** Start line for player slot 0..5: staggered on the main road. */
  spawn(slot: number): { p: Vec3; yaw: number } {
    const r = this.roads[6 + Math.floor(slot / 2) * 5], side = slot % 2 ? 1.9 : -1.9;
    const x = r.x + r.dz * side, z = r.z - r.dx * side;
    return { p: [x, this.ground(x, z).h + 1.1, z], yaw: Math.atan2(r.dx, r.dz) };
  }

  collidersNear(x: number, z: number): Collider[] {
    return this.grid.get(this.key(x, z)) ?? [];
  }
  private key(x: number, z: number) { return Math.floor((x + HALF) / 16) * 1000 + Math.floor((z + HALF) / 16); }
  private addCollider(c: Collider, reach: number) {
    const seen = new Set<number>(), R = reach + 5; // 5 m: a car's half length plus margin
    for (let dx = -R; dx <= R + 8; dx += 8) for (let dz = -R; dz <= R + 8; dz += 8) {
      const k = this.key(c.x + Math.min(dx, R), c.z + Math.min(dz, R));
      if (seen.has(k)) continue;
      seen.add(k);
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k)!.push(c);
    }
  }

  /**
   * Puts everything in its place. The order of the random numbers decides where things stand, so a change in the middle moves the whole island.
   * New objects therefore go at the end, each in a loop of its own with random numbers of its own.
   */
  private scatter() {
    const r = rng(20261230), TAU = Math.PI * 2;
    const free = (x: number, z: number, gap: number) => this.props.every((p) => Math.hypot(p.x - x, p.z - z) > gap);
    const put = (type: string, x: number, z: number, yaw: number, s: number) => {
      const y = this.ground(x, z).h, solid = objectInfo(type).solid(s), top = y + solid.top;
      this.props.push({ type, x, y, z, yaw, s, seed: Math.floor(r() * 1e6) });
      if ("r" in solid) this.addCollider({ kind: "circle", x, z, r: solid.r, top }, Math.max(solid.r, s));
      else this.addCollider({ kind: "box", x, z, hx: solid.box[0], hz: solid.box[1], yaw, top }, Math.hypot(...solid.box) * 1.1);
    };
    // Abandoned village around the centre crossroads, plus lonely houses by the main road.
    for (let t = 0, n = 0; t < 600 && n < 17; t++) {
      const village = n < 11, a = r() * TAU, d = 14 + r() * 44;
      const rp = this.roads[Math.floor(r() * this.roads.length)], side = r() < 0.5 ? -1 : 1, off = 13 + r() * 8;
      const x = village ? -6 + Math.cos(a) * d : rp.x + rp.dz * off * side, z = village ? 6 + Math.sin(a) * d : rp.z - rp.dx * off * side;
      const g = this.ground(x, z);
      if (g.h < 2 || g.n[1] < 0.93 || this.roadDist(x, z) < 11 || !free(x, z, 11)) continue;
      const near = this.nearestRoad(x, z);
      put("house", x, z, Math.atan2(near.x - x, near.z - z) + (r() - 0.5) * 0.3, 0.9 + r() * 0.35); n++;
    }
    for (let t = 0, n = 0; t < 300 && n < 9; t++) {
      const rp = this.roads[Math.floor(r() * this.roads.length)], side = r() < 0.5 ? -1 : 1;
      const x = rp.x + rp.dz * 7.5 * side, z = rp.z - rp.dx * 7.5 * side;
      if (this.ground(x, z).h < 1.5 || this.roadDist(x, z) < 6.5 || !free(x, z, 6)) continue;
      put("wreck", x, z, r() * TAU, 1); n++;
    }
    for (let t = 0; t < 2600 && this.props.length < 520; t++) {
      const x = (r() * 2 - 1) * ISLAND_R, z = (r() * 2 - 1) * ISLAND_R, g = this.ground(x, z);
      if (g.h < 0.7 || this.roadDist(x, z) < 7.5) continue;
      const forest = noise(x / 45, z / 45, 11), k = r();
      if (g.h < 3.2 && coast(x, z) < 0.93) { if (k < 0.5 && free(x, z, 4)) put("palm", x, z, r() * TAU, 0.85 + r() * 0.5); }
      else if (k < 0.16 || g.n[1] < 0.84) { if (free(x, z, 5)) put("rock", x, z, r() * TAU, 0.7 + r() * 1.9); }
      else if (forest > 0.02 && free(x, z, 3.6)) put(k < 0.82 ? "pine" : "deadtree", x, z, r() * TAU, 0.8 + r() * 0.7);
      else if (k > 0.86 && free(x, z, 8)) put("deadtree", x, z, r() * TAU, 0.8 + r() * 0.6);
    }
  }
}
