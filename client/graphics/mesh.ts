// Builder for the simple models of Low, made of coloured triangles. Also the ground and the simple zombie.
import type { Block } from "./cull";
import { mix, type Vec3 } from "../../shared/math";
import { CELL, HALF, N, noise, type World } from "../../shared/world";

export const hex = (h: string): Vec3 => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Vec3;
type Xf = (v: Vec3) => Vec3;
export const at = (x: number, y: number, z: number, yaw = 0, s = 1): Xf => {
  const c = Math.cos(yaw) * s, n = Math.sin(yaw) * s;
  return (v) => [x + v[0] * c + v[2] * n, y + v[1] * s, z - v[0] * n + v[2] * c];
};

export class Mesh {
  pos: number[] = []; col: number[] = [];
  limb: number[] = []; part = 0; // body part of each point, used only by the zombies
  xf: Xf = (v) => v;
  /** paint: 1 = this part takes the player's colour */
  tri(a: Vec3, b: Vec3, c: Vec3, color: Vec3, paint = 0) {
    for (const v of [a, b, c]) {
      this.pos.push(...this.xf(v)); this.limb.push(this.part);
      this.col.push(color[0] * 255, color[1] * 255, color[2] * 255, paint * 255);
    }
  }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: Vec3, paint = 0) { this.tri(a, b, c, color, paint); this.tri(a, c, d, color, paint); }
  /** Box whose top can be narrower than its bottom. top = [half x, half z, z shift] */
  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, color: Vec3, paint = 0, top?: [number, number, number]) {
    const [tx, tz, sh] = top ?? [hx, hz, 0], b = y - hy, t = y + hy;
    const p: Vec3[] = [[x - hx, b, z - hz], [x + hx, b, z - hz], [x + hx, b, z + hz], [x - hx, b, z + hz],
      [x - tx, t, z - tz + sh], [x + tx, t, z - tz + sh], [x + tx, t, z + tz + sh], [x - tx, t, z + tz + sh]];
    for (const [i, j, k, l] of [[4, 7, 6, 5], [0, 1, 2, 3], [0, 4, 5, 1], [2, 6, 7, 3], [1, 5, 6, 2], [3, 7, 4, 0]]) this.quad(p[i], p[j], p[k], p[l], color, paint);
  }
  /** Tube or cone standing up, optionally leaning. */
  cone(x: number, y0: number, z: number, r0: number, y1: number, r1: number, sides: number, color: Vec3, dx = 0, dz = 0) {
    const ring = (y: number, r: number, i: number, ox: number, oz: number): Vec3 => {
      const a = (i / sides) * Math.PI * 2;
      return [x + ox + Math.cos(a) * r, y, z + oz + Math.sin(a) * r];
    };
    for (let i = 0; i < sides; i++) {
      const a = ring(y0, r0, i, 0, 0), b = ring(y0, r0, i + 1, 0, 0), c = ring(y1, r1, i + 1, dx, dz), d = ring(y1, r1, i, dx, dz);
      if (r1 > 0) this.quad(a, d, c, b, color); else this.tri(a, d, b, color);
      if (r1 > 0) this.tri(d, [x + dx, y1, z + dz], c, color);
    }
  }
  /** Tube lying along the x axis (wheels, bars). */
  tubeX(x0: number, x1: number, y: number, z: number, r: number, sides: number, color: Vec3, cap = color) {
    const pt = (x: number, i: number, k = 1): Vec3 => { const a = (i / sides) * Math.PI * 2; return [x, y + Math.cos(a) * r * k, z + Math.sin(a) * r * k]; };
    for (let i = 0; i < sides; i++) {
      this.quad(pt(x0, i), pt(x1, i), pt(x1, i + 1), pt(x0, i + 1), color);
      for (const x of [x0, x1]) { this.quad(pt(x, i), pt(x, i + 1), pt(x, i + 1, 0.58), pt(x, i, 0.58), color); this.tri([x, y, z], pt(x, i, 0.58), pt(x, i + 1, 0.58), cap); }
    }
  }
  bar(a: Vec3, b: Vec3, w: number, color: Vec3, paint = 0) {
    const o: Vec3[] = [[w, 0, 0], [0, w, 0], [-w, 0, 0], [0, -w, 0]], flat = Math.abs(a[0] - b[0]) > Math.abs(a[2] - b[2]) + Math.abs(a[1] - b[1]);
    const v = Math.abs(a[1] - b[1]) > 0.7 * Math.hypot(a[0] - b[0], a[2] - b[2]);
    const off = o.map((p): Vec3 => flat ? [0, p[1], p[0]] : v ? [p[0], 0, p[1]] : p);
    for (let i = 0; i < 4; i++) {
      const p = off[i], q = off[(i + 1) % 4];
      this.quad([a[0] + p[0], a[1] + p[1], a[2] + p[2]], [b[0] + p[0], b[1] + p[1], b[2] + p[2]], [b[0] + q[0], b[1] + q[1], b[2] + q[2]], [a[0] + q[0], a[1] + q[1], a[2] + q[2]], color, paint);
    }
  }
}

const SAND = hex("#cfab7c"), GRASS = hex("#8b7a4a"), GRASS2 = hex("#6c6a43"), DRY = hex("#a88a58"), DIRT = hex("#8f6445"), DIRT2 = hex("#744f37"), CLIFF = hex("#86735f"), SEABED = hex("#6f7f6a");

export function groundColor(w: World, i: number, j: number): Vec3 {
  const k = j * (N + 1) + i, x = i * CELL - HALF, z = j * CELL - HALF, h = w.height[k];
  const n = w.ground(Math.min(x, HALF - 0.1), Math.min(z, HALF - 0.1)).n[1];
  let c = mix(mix(GRASS, GRASS2, Math.max(0, noise(x / 28, z / 28, 21))), DRY, Math.max(0, noise(x / 17, z / 17, 22)));
  if (h < 2.4) c = mix(SAND, c, Math.max(0, (h - 1.5) / 0.9));
  if (h < 0) c = mix(SAND, SEABED, Math.min(1, -h / 2.5));
  if (n < 0.86) c = mix(c, CLIFF, Math.min(1, (0.86 - n) * 9));
  c = mix(c, mix(DIRT, DIRT2, noise(x / 4, z / 4, 23) * 0.5 + 0.5), w.roadness[k]);
  const v = 1 + noise(x / 2, z / 2, 24) * 0.07;
  return [c[0] * v, c[1] * v, c[2] * v].map((q) => Math.min(1, q)) as Vec3;
}

export function terrainMesh(w: World) {
  const n = (N + 1) ** 2, pos = new Float32Array(n * 3), col = new Uint8Array(n * 4), idx = new Uint32Array(N * N * 6), blocks: Block[] = [], S = 16;
  let q = 0;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const k = j * (N + 1) + i, c = groundColor(w, i, j);
    pos.set([i * CELL - HALF, w.height[k], j * CELL - HALF], k * 3);
    col.set([c[0] * 255, c[1] * 255, c[2] * 255, 0], k * 4);
  }
  for (let J = 0; J < N; J += S) for (let I = 0; I < N; I += S) { // in blocks, so that only the visible ones are drawn
    const from = q; let low = Infinity, high = -Infinity;
    for (let j = J; j < J + S; j++) for (let i = I; i < I + S; i++) { const k = j * (N + 1) + i; idx.set([k, k + N + 1, k + 1, k + N + 2, k + 1, k + N + 1], q); q += 6; for (const h of [w.height[k], w.height[k + 1], w.height[k + N + 1], w.height[k + N + 2]]) { low = Math.min(low, h); high = Math.max(high, h); } }
    const half = (S * CELL) / 2; blocks.push({ x: I * CELL - HALF + half, y: (low + high) / 2, z: J * CELL - HALF + half, r: Math.hypot(half, half, (high - low) / 2), from, count: q - from });
  }
  return { pos, col, idx, blocks };
}

const DARK = hex("#241f1d");
const WHITE: Vec3 = [1, 1, 1];

/** A zombie standing up, facing +z, 1.85 m tall. Parts with paint 1 take the colour of its clothes. */
export function zombieMesh() {
  const m = new Mesh(), SKIN = hex("#8fa572"), SKIN2 = hex("#71875a"), PANTS = hex("#3b3630"), EYE = hex("#ffe45c"), GORE = hex("#5b2a22");
  m.box(0, 1.2, 0, 0.23, 0.33, 0.14, WHITE, 1, [0.3, 0.16, 0.02]);              // chest
  m.box(0.08, 1.12, 0.16, 0.1, 0.1, 0.03, GORE);                                // torn shirt
  m.box(0, 1.58, 0.03, 0.08, 0.07, 0.08, SKIN2);                                // neck
  m.box(0.02, 1.76, 0.06, 0.15, 0.16, 0.16, SKIN, 0, [0.14, 0.14, -0.02]);      // head
  m.box(0.02, 1.93, 0.02, 0.13, 0.03, 0.13, DARK);                              // hair
  for (const s of [-1, 1]) m.box(0.02 + s * 0.065, 1.79, 0.215, 0.032, 0.026, 0.015, EYE);
  m.box(0.03, 1.665, 0.215, 0.07, 0.025, 0.015, GORE);                          // mouth
  for (const s of [-1, 1]) {
    m.part = s < 0 ? 1 : 2;
    m.box(s * 0.13, 0.5, 0, 0.085, 0.4, 0.1, PANTS, 0, [0.11, 0.12, 0]);
    m.box(s * 0.13, 0.05, 0.05, 0.08, 0.06, 0.16, s < 0 ? DARK : SKIN2);        // one shoe is missing
    m.part = s < 0 ? 3 : 4;
    m.box(s * 0.37, 1.3, 0, 0.075, 0.17, 0.08, WHITE, 1);                       // sleeve
    m.box(s * 0.37, 0.95, 0, 0.055, 0.2, 0.06, SKIN);
    m.box(s * 0.37, 0.69, 0.01, 0.065, 0.08, 0.05, SKIN2);                      // hand
  }
  return m;
}
