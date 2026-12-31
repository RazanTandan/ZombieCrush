// Drawing tools and materials that all cars share. Only the browser uses this file. A change here changes every car: what only one car needs stays in its own model.ts.
// Forward is +z, +x is the car's left, and the origin is the middle of the body. The ground is about 0.9 below it.
import type { Mesh } from "../client/graphics/mesh";
import type { Shape } from "../client/graphics/shape";
import { add, cross, mul, norm, sub, type Vec3 } from "../shared/math";

/** What every model.ts must contain. A car is built twice, both times in the same size: simple for Low and for shadows far away, detailed for Medium and High. */
export interface CarModel {
  /** Radius of the wheels in metres. */
  wheelRadius: number;
  /** Simple: coloured triangles. Parts with paint 1 take the player's colour. */
  plainBody(): Mesh; plainWheel(): Mesh;
  /** Detailed: parts made of the materials below. PAINT takes the player's colour. The outside of a wheel looks to +x. */
  body(m: Shape): void; wheel(m: Shape): void;
  /** Only for a car with a gun that is decoration: its body without that gun, for modes where a real one stands there. */
  bare?: { plainBody(): Mesh; body(m: Shape): void };
  /** Only for a car whose rear wheels look different. It changes nothing but the picture: every car stands and drives on the same four points. */
  rear?: { wheelRadius: number; plainWheel(): Mesh; wheel(m: Shape): void };
}

// ---------- for the simple models ----------
const FONT: Record<string, string> = { // 3 wide, 5 high, from the top left
  S: "111100111001111", A: "111101111101101", N: "111101101101101", K: "101101110101101", U: "101101101101111", D: "110101101101110", T: "111010010010010", I: "111010010010111",
};
/** Block letters, only the ones in FONT. put(u, v) places one square: u to the reader's right, v up, both measured from the middle of the word. */
export function letters(word: string, size: number, put: (u: number, v: number) => void) {
  const wide = word.length * 4 - 1;
  [...word].forEach((ch, n) => [...FONT[ch]].forEach((on, i) => { if (on === "1") put((n * 4 + (i % 3) + 0.5 - wide / 2) * size, (2 - Math.floor(i / 3)) * size); }));
}
/** Angular wheel arches over all four wheels. */
export function arches(m: Mesh, x: number, y: number, w: number, color: Vec3) {
  for (const s of [-1, 1]) for (const z of [1.32, -1.28]) {
    const pts: Vec3[] = [[s * x, y - 0.42, z + 0.66], [s * x, y, z + 0.42], [s * x, y, z - 0.42], [s * x, y - 0.42, z - 0.66]];
    for (let i = 0; i < 3; i++) m.bar(pts[i], pts[i + 1], w, color);
  }
}

// ---------- for the detailed models ----------
/** What a part is made of. See CAR_FS in client/graphics/paint.ts. FLAT is anything dull: cloth, primer, painted letters. */
export const PAINT = 0, PLASTIC = 1, GLASS = 2, STEEL = 3, RUSTY = 4, CHROME = 5, RUBBER = 6, LAMP = 7, TAIL = 8, FLAT = 9, BLACK = 10;
export const V = (x: number, y: number, z: number): Vec3 => [x, y, z], ONE = V(1, 1, 1), SIDES = [-1, 1], AXLES = [1.32, -1.28];
const ease = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
export const lerpAt = (pts: [number, number][]) => (z: number) => { // smooth line through points
  if (z <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (z <= pts[i][0]) return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * ease((z - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
  return pts[pts.length - 1][1];
};
export const use = (m: Shape, mat: number, tint: Vec3 = ONE) => { m.mat = mat; m.tint = tint; };

// ---------- parts ----------
interface Arch { r: number; y: number; n: number } // n: 2 is a circle, more is squarer
export interface Body { z0: number; z1: number; sill: number; round: number; arch: Arch; wide(z: number): number; belt(z: number): number; top(z: number): [number, number][]; cuts?: number[]; bulge?: number }
const archY = (a: Arch, d: number) => a.y + a.r * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(d) / a.r, a.n)), 1 / a.n);
export const sideX = (b: Body, y: number, z: number) => b.wide(z) - 0.035 * Math.pow(Math.max(0, y - 0.08) / 0.4, 2) - 0.03 * Math.pow(Math.max(0, 0.02 - y) / 0.3, 2);

/** The painted body: sides with wheel openings, a rounded shoulder and the top, all in one smooth skin. */
export function shell(m: Shape, b: Body) {
  const zs = new Set<number>(); for (let z = b.z0; z < b.z1; z += 0.11) zs.add(z); zs.add(b.z1);
  for (const [e, s] of [[b.z0, 1], [b.z1, -1]]) for (const d of [0.012, 0.03, 0.06]) zs.add(e + d * s);
  for (const c of AXLES) for (let i = 0; i <= 14; i++) zs.add(c + b.arch.r * Math.cos((i / 14) * Math.PI));
  for (const c of b.cuts ?? []) { zs.add(c - 0.0005); zs.add(c + 0.0005); }
  const list = [...zs].sort((p, q) => p - q).filter((z, i, a) => !i || z - a[i - 1] > 4e-4);
  const ring = (z: number): [number, number][] => {
    let low = b.sill; for (const c of AXLES) if (Math.abs(z - c) < b.arch.r) low = Math.max(low, archY(b.arch, z - c));
    const end = Math.min(z - b.z0, b.z1 - z), roll = end < 0.06 ? 0.045 * Math.pow(1 - end / 0.06, 2) : 0, r = b.round, high = b.belt(z) - roll - r, x = (y: number) => sideX(b, y, z) - roll, out: [number, number][] = [[x(low) - 0.05, low], [x(low) - 0.008, low], [x(low), low + 0.012]];
    for (let i = 1; i <= 6; i++) { const y = low + 0.012 + (high - low - 0.012) * (i / 6); out.push([x(y), y]); }
    for (let i = 1; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; out.push([x(high) - r + r * Math.cos(a), high + r * Math.sin(a)]); }
    return [...out, ...b.top(z).map(([px, py]): [number, number] => [px, py - roll])];
  };
  for (const s of SIDES) m.skin(list.map((z) => ring(z).map(([x, y]) => V(s * x, y, z))), (p) => V(0, 0, p[2]));
  for (const [z, o] of [[b.z0, -1], [b.z1, 1]]) m.skin(ring(z).map(([x, y]) => Array.from({ length: 9 }, (_, k) => { const t = k / 4 - 1; return V(x * t, y, z + o * (b.bulge ?? 0.05) * (1 - t * t)); })), V(0, 0, z - o));
}
/** The dark space around each wheel, and the floor. */
export function wells(m: Shape, b: Body, inner = 0.46) {
  use(m, BLACK); for (const s of SIDES) for (const c of AXLES) m.skin(Array.from({ length: 15 }, (_, i) => { const d = b.arch.r * Math.cos((i / 14) * Math.PI), y = archY(b.arch, d); return [V(s * (b.wide(c) - 0.05), y, c + d), V(s * inner, y, c + d)]; }), V(0, 2, c));
  for (const c of AXLES) m.box(0, -0.02, c, inner, 0.26, b.arch.r + 0.02, 0.02); m.box(0, -0.2, 0, 0.72, 0.09, 1.9, 0.02);
}
/** A band around a wheel opening that sticks out. */
export function flare(m: Shape, b: Body, out: number, thick: number, axles = AXLES) {
  for (const s of SIDES) for (const c of axles) {
    const w = b.wide(c), grid: Vec3[][] = [], n = 22;
    for (let i = 0; i <= n; i++) {
      const a = -0.12 + (i / n) * (Math.PI + 0.24), co = Math.cos(a), si = Math.sin(a), k = Math.pow(Math.pow(Math.abs(co), b.arch.n) + Math.pow(Math.abs(si), b.arch.n), -1 / b.arch.n);
      grid.push(([[-0.015, w - 0.1], [-0.015, w + out - 0.015], [-0.004, w + out], [thick * 0.7, w + out - 0.006], [thick * 0.9, w + out - 0.022], [thick + 0.012, w - 0.03]] as [number, number][]).map(([d, x]) => V(s * x, b.arch.y + si * (b.arch.r * k + d), c + co * (b.arch.r * k + d))));
    }
    m.skin(grid, (p) => V(p[0] - s * 0.2, b.arch.y, c), 0.7);
  }
}
/** A loose mudguard over a wheel. */
export function guard(m: Shape, s: number, z: number, r: number, y: number, x0: number, x1: number, from: number, to: number) {
  m.skin(Array.from({ length: 15 }, (_, i) => { const a = from + (i / 14) * (to - from); return ([[x0, r], [(x0 + x1) / 2, r + 0.012], [x1 - 0.05, r + 0.004], [x1 - 0.014, r - 0.01], [x1, r - 0.03], [x1 - 0.004, r - 0.075]] as [number, number][]).map(([x, q]) => V(s * x, y + Math.sin(a) * q, z + Math.cos(a) * q)); }), V(s * (x0 - 0.3), y - 0.2, z), 0.6);
}
/** A slightly domed plate with rolled edges: roofs, lids, scoops. */
export function pad(m: Shape, x: number, z0: number, z1: number, y: number, crown: number, edge: number, wide: (z: number) => number = () => x, tilt = 0) {
  const steps = (a: number, b: number) => { const l = b - a, e = Math.min(edge / l, 0.3); return [0, e * 0.12, e * 0.45, e, 0.5 - (0.5 - e) / 2, 0.5, 0.5 + (0.5 - e) / 2, 1 - e, 1 - e * 0.45, 1 - e * 0.12, 1]; };
  const fall = (d: number) => (d >= edge ? 0 : edge * (1 - Math.sqrt(Math.max(0, 1 - Math.pow(1 - d / edge, 2)))));
  m.skin(steps(z0, z1).map((t) => { const z = z0 + (z1 - z0) * t, w = wide(z); return steps(-w, w).map((u) => { const q = -w + 2 * w * u, d = Math.min(z - z0, z1 - z), f = Math.min(w - Math.abs(q), d); return V(q, y + crown * (1 - (q / w) ** 2) * 0.6 + crown * (1 - (2 * t - 1) ** 2) * 0.4 - fall(f) + tilt * (z - z0), z); }); }), V(0, y - 3, (z0 + z1) / 2), 0.6);
}
/** Curved window. a to d: bottom left, bottom right, top right, top left. */
export function pane(m: Shape, a: Vec3, b: Vec3, c: Vec3, d: Vec3, bulge: number, inside: Vec3, wiped = false) {
  use(m, GLASS, wiped ? ONE : V(0, 0, 0)); let n = norm(cross(sub(b, a), sub(d, a))); if (n[0] * (a[0] - inside[0]) + n[1] * (a[1] - inside[1]) + n[2] * (a[2] - inside[2]) < 0) n = mul(n, -1);
  m.skin(Array.from({ length: 5 }, (_, j) => { const v = j / 4; return Array.from({ length: 9 }, (_, i) => { const u = i / 8, p = add(add(mul(a, (1 - u) * (1 - v)), mul(b, u * (1 - v))), add(mul(c, u * v), mul(d, (1 - u) * v))); return add(p, mul(n, bulge * (1 - (2 * u - 1) ** 2))); }); }), inside, 0.5);
}
/** A thin dark gap between two panels. */
export function seam(m: Shape, pts: Vec3[], w = 0.006) { const mat = m.mat, tint = m.tint; use(m, BLACK); m.tube(pts, pts.map(() => w), 4); use(m, mat, tint); }
export const tube = (m: Shape, pts: Vec3[], r: number, sides = 8) => m.tube(pts, pts.map(() => r), sides, () => 0, true);
/** A silencer under the body with a pipe that comes out below the rear bumper, 0.84 m behind where it starts. Its end is where `pipes` in info.ts lets the smoke out. */
export function exhaust(m: Shape, x: number, y: number, z: number) {
  const { mat, tint } = m; use(m, RUSTY, V(0.8, 0.75, 0.7)); m.tube([z, z - 0.03, z - 0.41, z - 0.44].map((k) => V(x, y, k)), [0.05, 0.1, 0.1, 0.05], 12, () => 0, true);
  use(m, STEEL, V(0.75, 0.7, 0.66)); tube(m, [V(x, y, z + 0.5), V(x, y, z)], 0.036, 8); tube(m, [V(x, y, z - 0.42), V(x, y + 0.02, z - 0.84)], 0.047, 12); use(m, BLACK); tube(m, [V(x, y + 0.02, z - 0.8), V(x, y + 0.02, z - 0.846)], 0.037, 12); use(m, mat, tint);
}
/** Bends the corners of a line of points, for tubes. */
export function bend(pts: Vec3[], r: number): Vec3[] {
  const out: Vec3[] = [pts[0]];
  for (let i = 1; i + 1 < pts.length; i++) { const a = sub(pts[i - 1], pts[i]), b = sub(pts[i + 1], pts[i]), A = add(pts[i], mul(norm(a), Math.min(r, Math.hypot(...a) * 0.45))), B = add(pts[i], mul(norm(b), Math.min(r, Math.hypot(...b) * 0.45))); for (const t of [0, 0.25, 0.5, 0.75, 1]) out.push(add(add(mul(A, (1 - t) ** 2), mul(pts[i], 2 * t * (1 - t))), mul(B, t * t))); }
  return [...out, pts[pts.length - 1]];
}
/** Turns a shape that was made around the x axis so that it faces along +z (o = 1) or -z. */
export const facing = (m: Shape, at: Vec3, o: number, make: () => void, lean = 0) => { const old = m.xf, c = Math.cos(lean), s = Math.sin(lean); m.xf = (v) => { const y = v[1] * c - v[0] * s, x = v[0] * c + v[1] * s; return old(V(at[0] - o * v[2], at[1] + y, at[2] + o * x)); }; make(); m.xf = old; };
export function roundLamp(m: Shape, at: Vec3, r: number, o: number, lens: number, rim = CHROME) {
  facing(m, at, o, () => {
    use(m, rim); m.lathe([[-0.05, r * 0.96], [0.012, r * 1.12], [0.024, r * 1.08], [0.02, r * 0.95]], 18, V(-1, 0, 0), 0.6);
    use(m, lens); m.lathe([[0.016, r * 0.97], [0.03, r * 0.7], [0.037, r * 0.35], [0.04, 0]], 18, V(-1, 0, 0), 0.5);
  });
}
export const bolts = (m: Shape, pts: Vec3[], r = 0.012) => { for (const p of pts) m.box(p[0], p[1], p[2], r, r, r, 0.005); };
export function plate(m: Shape, at: Vec3, o: number, text: string) { // number plate
  use(m, FLAT, V(0.82, 0.78, 0.66)); m.box(at[0], at[1], at[2], 0.17, 0.055, 0.006, 0.004); use(m, BLACK); letters(text, 0.0125, (u, v) => m.box(at[0] + o * u, at[1] + v, at[2] + o * 0.008, 0.006, 0.006, 0.002, 0.001));
}

// ---------- panels on curved surfaces ----------
export type P = [number, number];
/** A point on a curved surface: two measures along it, and d metres above it. */
export type Face = (u: number, v: number, d: number) => Vec3;
/**
 * A panel that follows a curved surface, such as a window or a lamp. low and high: its two long edges, with the same number of points.
 * lift: how thick it is. across: pieces between the two edges. deep: how far its sides go into the surface.
 */
export function lay(m: Shape, at: Face, low: P[], high: P[], lift: number | ((u: number, v: number) => number), across = 1, deep = 0.012) {
  const on = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], far = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]), pairs: [P, P][] = [[low[0], high[0]]];
  for (let i = 1; i < low.length; i++) { const n = Math.ceil(Math.max(far(low[i - 1], low[i]), far(high[i - 1], high[i])) / 0.1); for (let k = 1; k <= n; k++) pairs.push([on(low[i - 1], low[i], k / n), on(high[i - 1], high[i], k / n)]); }
  const N = pairs.length, keep = (i: number, n: number) => Math.max(0, Math.min(n, i - 1)); // the first and the last row are the sides of the panel
  m.skin(Array.from({ length: across + 3 }, (_, r) => Array.from({ length: N + 2 }, (_, c) => {
    const [a, b] = pairs[keep(c, N - 1)], [u, v] = on(a, b, keep(r, across) / across), side = !r || !c || r > across + 1 || c > N; return at(u, v, side ? -deep : typeof lift === "number" ? lift : lift(u, v));
  })), at(...on(...pairs[N >> 1], 0.5), -0.4), 0.8);
}
/** The same points on the other side of the car, and on both sides. */
export const flip = (p: P[]): P[] => p.map(([u, v]) => [-u, v]), both = (p: P[]): P[] => [...flip(p).reverse(), ...p];

// ---------- wheels ----------
/** Tyre with a rounded shoulder and a tread of blocks. Its outside looks to +x. */
export function tyre(m: Shape, r: number, w: number, hub: number, lugs: number, deep: number) {
  const q = r - deep; use(m, RUBBER);
  m.lathe([[-w * 0.86, hub], [-w * 0.98, hub + 0.025], [-w * 1.06, (hub + q) * 0.5], [-w, q - 0.04], [-w * 0.84, q - 0.008], [-w * 0.6, q], [w * 0.6, q], [w * 0.84, q - 0.008], [w, q - 0.04], [w * 1.06, (hub + q) * 0.5], [w * 0.98, hub + 0.025], [w * 0.86, hub]], 32, (p) => V(0, p[1] * 0.75, p[2] * 0.75), 0.7);
  const old = m.xf;
  for (let i = 0; i < lugs * 2; i++) {
    const s = i % 2 ? 1 : -1, a = (i / (lugs * 2)) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), half = (Math.PI / lugs) * r * 0.62; m.xf = (v) => old(V(v[0], v[1] * c - v[2] * n, v[1] * n + v[2] * c));
    const e = (x: number, y: number, z: number) => V(s * x, y, z + (x - w * 0.5) * 0.35), t = r, B = q - 0.02, x0 = w * 0.06, x1 = w * 0.96, top = [e(x0, t, -half), e(x1, t - 0.012, -half), e(x1, t - 0.012, half), e(x0, t, half)], low = [e(x0, B, -half * 1.1), e(x1 + 0.012, B - 0.03, -half * 1.1), e(x1 + 0.012, B - 0.03, half * 1.1), e(x0, B, half * 1.1)];
    const face = (P: Vec3[], out: Vec3) => { const k = P.map((p) => m.vert(p, out, p[0], p[2])); m.tri(k[0], k[1], k[2]); m.tri(k[0], k[2], k[3]); };
    face(top, V(s * 0.05, 1, 0)); face([top[0], top[1], low[1], low[0]], V(0, 0.2, -1)); face([top[3], top[2], low[2], low[3]], V(0, 0.2, 1)); face([top[1], top[2], low[2], low[1]], V(s, 0.25, 0)); face([top[0], top[3], low[3], low[0]], V(-s, 0.2, 0));
  }
  m.xf = old;
}
/** Runs make n times around the wheel, starting at the top. */
export const around = (m: Shape, n: number, make: (i: number) => void, off = 0) => { const old = m.xf; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + off, c = Math.cos(a), s = Math.sin(a); m.xf = (v) => old(V(v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c)); make(i); } m.xf = old; };
