// Low-poly model builder: every model in the game is made of coloured triangles here.
import type { Block } from "./cull";
import { mix, rng, type Vec3 } from "../../shared/math";
import { CELL, HALF, N, noise, type Prop, type World } from "../../shared/world";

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
  bar(a: Vec3, b: Vec3, w: number, color: Vec3) {
    const o: Vec3[] = [[w, 0, 0], [0, w, 0], [-w, 0, 0], [0, -w, 0]], flat = Math.abs(a[0] - b[0]) > Math.abs(a[2] - b[2]) + Math.abs(a[1] - b[1]);
    const v = Math.abs(a[1] - b[1]) > 0.7 * Math.hypot(a[0] - b[0], a[2] - b[2]);
    const off = o.map((p): Vec3 => flat ? [0, p[1], p[0]] : v ? [p[0], 0, p[1]] : p);
    for (let i = 0; i < 4; i++) {
      const p = off[i], q = off[(i + 1) % 4];
      this.quad([a[0] + p[0], a[1] + p[1], a[2] + p[2]], [b[0] + p[0], b[1] + p[1], b[2] + p[2]], [b[0] + q[0], b[1] + q[1], b[2] + q[2]], [a[0] + q[0], a[1] + q[1], a[2] + q[2]], color);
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

const BARK = hex("#5b4433"), DEADWOOD = hex("#7d6a58"), PINE = [hex("#4a5238"), hex("#59603c"), hex("#3f4b35")], PALM = [hex("#6f7d38"), hex("#8a8c40")];
const STONE = [hex("#8b7f73"), hex("#75695f"), hex("#9b8d7c")], WALL = [hex("#c9b594"), hex("#a9b0a0"), hex("#b98f72"), hex("#b8ab98")], ROOF = [hex("#7b3f2f"), hex("#5a4a42"), hex("#6d5136")];
const DARK = hex("#241f1d"), PLANK = hex("#6e543c"), RUST = hex("#8a4a2b"), RUST2 = hex("#6b3a24");

function addProp(m: Mesh, p: Prop) {
  const r = rng(p.seed), pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  m.xf = at(p.x, p.y, p.z, p.yaw, p.s);
  if (p.type === "pine") {
    const c = pick(PINE), lean = (r() - 0.5) * 0.5;
    m.cone(0, -0.5, 0, 0.3, 2.2, 0.2, 5, BARK);
    m.cone(0, 1.4, 0, 1.9, 4.0, 0, 7, c, lean * 0.3);
    m.cone(lean * 0.2, 2.9, 0, 1.45, 5.4, 0, 7, mix(c, GRASS, 0.18), lean * 0.4);
    m.cone(lean * 0.4, 4.4, 0, 0.95, 6.8, 0, 6, mix(c, GRASS, 0.34), lean * 0.5);
  } else if (p.type === "dead") {
    m.cone(0, -0.5, 0, 0.32, 3.4, 0.15, 5, DEADWOOD, 0.3, 0.1);
    for (let i = 0; i < 5; i++) {
      const a = r() * 6.28, y = 1.6 + r() * 1.7, l = 1 + r() * 1.2, k = y / 3.4;
      m.bar([0.3 * k, y, 0.1 * k], [0.3 * k + Math.cos(a) * l, y + 0.7 + r(), Math.sin(a) * l], 0.07, DEADWOOD);
    }
  } else if (p.type === "palm") {
    let x = 0; const bend = 0.2 + r() * 0.35;
    for (let i = 0; i < 5; i++) { m.cone(x, i * 1.15 - 0.4, 0, 0.27 - i * 0.025, i * 1.15 + 0.8, 0.21 - i * 0.02, 5, i % 2 ? BARK : DEADWOOD, bend * i * 0.28); x += bend * i * 0.28; }
    const y = 5.35, c = pick(PALM);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.28 + r() * 0.3, C = Math.cos(a), S = Math.sin(a), dr = 0.7 + r() * 0.8, w = 0.38;
      const a0: Vec3 = [x, y, 0], mid: Vec3 = [x + C * 1.4, y + 0.45, S * 1.4], tip: Vec3 = [x + C * 2.9, y - dr, S * 2.9];
      for (const s of [-1, 1]) {
        const e: Vec3 = [mid[0] - S * w * s, mid[1] - 0.22, mid[2] + C * w * s];
        m.tri(a0, e, mid, c); m.tri(mid, e, tip, mix(c, DRY, 0.35));
      }
    }
  } else if (p.type === "rock") {
    const c = pick(STONE), n = 7, ring = (y: number, k: number, j: number): Vec3[] => Array.from({ length: n }, (_, i) => {
      const a = ((i + j * 0.5) / n) * 6.28, q = k * (0.82 + r() * 0.32); return [Math.cos(a) * q, y + (r() - 0.5) * 0.2, Math.sin(a) * q];
    });
    const A = ring(-0.5, 1.05, 0), B = ring(0.45, 0.95, 1), D = ring(1, 0.5, 2), top: Vec3 = [0, 1.15, 0];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      m.quad(A[i], B[i], B[j], A[j], c); m.quad(B[i], D[i], D[j], B[j], c); m.tri(D[i], top, D[j], mix(c, SAND, 0.2));
    }
  } else if (p.type === "house") {
    const wall = pick(WALL), roof = pick(ROOF), H = 2.9;
    m.box(0, H / 2 - 0.7, 0, 3.6, H / 2 + 0.7, 2.8, wall);
    const L = 4, W = 3.25, hole = r() < 0.6;
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { // roof in strips, some missing
      if (hole && r() < 0.28) continue;
      const x0 = -L + (i * L) / 2, x1 = x0 + L / 2 - 0.04;
      m.quad([x0, H - 0.25, W * s], [x1, H - 0.25, W * s], [x1, H + 1.75, 0], [x0, H + 1.75, 0], mix(roof, DARK, r() * 0.3));
    }
    for (const x of [-3.6, 3.6]) m.tri([x, H, -2.8], [x, H, 2.8], [x, H + 1.6, 0], mix(wall, DARK, 0.12));
    m.box(0.4, 0.95, 2.82, 0.55, 1.1, 0.05, DARK);
    for (const [x, z] of [[-2, 2.82], [2.3, 2.82], [-1.8, -2.82], [1.8, -2.82]]) {
      m.box(x, 1.6, z, 0.6, 0.5, 0.05, DARK);
      if (r() < 0.6) m.bar([x - 0.75, 1.35 + r() * 0.5, z * 1.03], [x + 0.75, 1.35 + r() * 0.5, z * 1.03], 0.1, PLANK);
    }
  } else {
    m.box(0, 0.5, 0, 0.95, 0.32, 2.05, RUST, 0, [0.88, 1.95, 0]);
    m.box(0, 1.05, -0.2, 0.82, 0.28, 1.0, DARK, 0, [0.62, 0.7, -0.05]);
    m.box(0, 1.36, -0.25, 0.64, 0.04, 0.72, RUST2);
    m.box(0.2, 0.86, 1.3, 0.7, 0.05, 0.6, RUST2);
  }
}
/** Every tree, rock, house and wreck, in blocks of 32 metres. */
export function propsMesh(w: World) {
  const m = new Mesh(), blocks: Block[] = [], squares = new Map<string, Prop[]>();
  for (const p of w.props) { const k = Math.floor(p.x / 32) + "," + Math.floor(p.z / 32); if (!squares.has(k)) squares.set(k, []); squares.get(k)!.push(p); }
  for (const list of squares.values()) {
    const from = m.pos.length / 3; for (const p of list) addProp(m, p);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = from * 3; i < m.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], m.pos[i]); hi[i % 3] = Math.max(hi[i % 3], m.pos[i]); }
    blocks.push({ x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2, r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2, from, count: m.pos.length / 3 - from });
  }
  return Object.assign(m, { blocks });
}

const WHITE: Vec3 = [1, 1, 1], METAL = hex("#4a4644"), GLASS = hex("#2b3a40"), LIGHT = hex("#fff0b8"), TAIL = hex("#c92a1c"), TYRE = hex("#262322"), RIM = hex("#a39a8c");

/** A battered off-road car. Forward is +z, and the origin is the middle of the body. */
export function carMesh() {
  const m = new Mesh();
  m.box(0, -0.12, 0, 0.72, 0.2, 2.0, METAL);                                   // chassis
  m.box(0, 0.14, 1.42, 0.8, 0.2, 0.62, WHITE, 1, [0.72, 0.55, -0.04]);         // bonnet
  m.box(0, 0.1, 0.05, 0.9, 0.26, 0.85, WHITE, 1);                              // doors
  m.box(0, 0.12, -1.42, 0.82, 0.24, 0.66, WHITE, 1, [0.8, 0.6, 0.02]);         // rear
  for (const s of [-1, 1]) {
    m.box(s * 0.9, 0.34, 1.32, 0.2, 0.06, 0.6, RUST, 0, [0.16, 0.45, 0]);      // wheel arches
    m.box(s * 0.9, 0.34, -1.28, 0.2, 0.06, 0.6, WHITE, 0.85, [0.16, 0.45, 0]);
    m.box(s * 0.91, 0.02, 0.05, 0.02, 0.12, 0.72, METAL);                      // side armour
    m.box(s * 0.52, 0.17, 2.04, 0.15, 0.1, 0.04, LIGHT);
    m.box(s * 0.62, 0.2, -2.08, 0.12, 0.07, 0.03, TAIL);
    m.bar([s * 0.8, 0.34, 0.86], [s * 0.62, 1.0, 0.3], 0.05, METAL);           // roll cage
    m.bar([s * 0.62, 1.0, 0.3], [s * 0.62, 1.0, -0.75], 0.05, METAL);
    m.bar([s * 0.62, 1.0, -0.75], [s * 0.78, 0.36, -1.15], 0.05, METAL);
    m.bar([s * 0.55, -0.22, 2.0], [s * 0.6, 0.42, 2.26], 0.06, METAL);         // bull bar
  }
  m.box(-0.45, -0.33, -1.62, 0.1, 0.08, 0.24, METAL); m.bar([-0.45, -0.33, -1.8], [-0.45, -0.31, -2.26], 0.05, METAL); // silencer and exhaust under the rear bumper
  m.box(0, 0.62, 0.02, 0.76, 0.3, 0.72, GLASS, 0, [0.6, 0.5, -0.18]);          // cabin
  m.box(0, 0.98, -0.2, 0.62, 0.04, 0.56, WHITE, 1);                            // roof
  m.box(0.18, 1.03, -0.3, 0.3, 0.02, 0.3, RUST);                               // roof patch
  m.bar([-0.72, 0.4, 2.26], [0.72, 0.4, 2.26], 0.07, METAL);
  m.bar([-0.72, 0.05, 2.2], [0.72, 0.05, 2.2], 0.07, METAL);
  m.box(-0.3, 0.36, 1.4, 0.16, 0.03, 0.55, DARK);                              // bonnet stripe
  m.tubeX(-0.16, 0.16, 0.55, -1.5, 0.36, 9, TYRE, RIM);                        // spare wheel
  return m;
}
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
export function wheelMesh() { const m = new Mesh(); m.tubeX(-0.17, 0.17, 0, 0, 0.45, 12, TYRE, RIM); m.box(0, 0, 0, 0.19, 0.05, 0.24, METAL); return m; }
