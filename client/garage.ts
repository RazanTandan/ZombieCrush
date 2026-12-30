// The detailed cars of Medium and High. They have the same size as the plain ones in cars.ts and mesh.ts, which Low uses.
// Forward is +z, +x is the car's left, and the origin is the middle of the body. The ground is about 0.85 below it.
import { add, cross, mul, norm, sub, type Vec3 } from "../shared/math";
import { letters } from "./cars";
import { Shape } from "./graphics/shape";

/** What a part is made of. See CAR_FS in paint.ts. FLAT is anything dull: cloth, primer, painted letters. */
export const PAINT = 0, PLASTIC = 1, GLASS = 2, STEEL = 3, RUSTY = 4, CHROME = 5, RUBBER = 6, LAMP = 7, TAIL = 8, FLAT = 9, BLACK = 10;
const V = (x: number, y: number, z: number): Vec3 => [x, y, z], ONE = V(1, 1, 1), SIDES = [-1, 1], AXLES = [1.32, -1.28];
const ease = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
const lerpAt = (pts: [number, number][]) => (z: number) => { // smooth line through points
  if (z <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (z <= pts[i][0]) return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * ease((z - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
  return pts[pts.length - 1][1];
};
const use = (m: Shape, mat: number, tint: Vec3 = ONE) => { m.mat = mat; m.tint = tint; };

// ---------- parts ----------
interface Arch { r: number; y: number; n: number } // n: 2 is a circle, more is squarer
interface Body { z0: number; z1: number; sill: number; round: number; arch: Arch; wide(z: number): number; belt(z: number): number; top(z: number): [number, number][]; cuts?: number[]; bulge?: number }
const archY = (a: Arch, d: number) => a.y + a.r * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(d) / a.r, a.n)), 1 / a.n);
const sideX = (b: Body, y: number, z: number) => b.wide(z) - 0.035 * Math.pow(Math.max(0, y - 0.08) / 0.4, 2) - 0.03 * Math.pow(Math.max(0, 0.02 - y) / 0.3, 2);

/** The painted body: sides with wheel openings, a rounded shoulder and the top, all in one smooth skin. */
function shell(m: Shape, b: Body) {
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
function wells(m: Shape, b: Body, inner = 0.46) {
  use(m, BLACK); for (const s of SIDES) for (const c of AXLES) m.skin(Array.from({ length: 15 }, (_, i) => { const d = b.arch.r * Math.cos((i / 14) * Math.PI), y = archY(b.arch, d); return [V(s * (b.wide(c) - 0.05), y, c + d), V(s * inner, y, c + d)]; }), V(0, 2, c));
  for (const c of AXLES) m.box(0, -0.02, c, inner, 0.26, b.arch.r + 0.02, 0.02); m.box(0, -0.2, 0, 0.72, 0.09, 1.9, 0.02);
}
/** A band around a wheel opening that sticks out. */
function flare(m: Shape, b: Body, out: number, thick: number, axles = AXLES) {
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
function guard(m: Shape, s: number, z: number, r: number, y: number, x0: number, x1: number, from: number, to: number) {
  m.skin(Array.from({ length: 15 }, (_, i) => { const a = from + (i / 14) * (to - from); return ([[x0, r], [(x0 + x1) / 2, r + 0.012], [x1 - 0.05, r + 0.004], [x1 - 0.014, r - 0.01], [x1, r - 0.03], [x1 - 0.004, r - 0.075]] as [number, number][]).map(([x, q]) => V(s * x, y + Math.sin(a) * q, z + Math.cos(a) * q)); }), V(s * (x0 - 0.3), y - 0.2, z), 0.6);
}
/** A slightly domed plate with rolled edges: roofs, lids, scoops. */
function pad(m: Shape, x: number, z0: number, z1: number, y: number, crown: number, edge: number, wide: (z: number) => number = () => x, tilt = 0) {
  const steps = (a: number, b: number) => { const l = b - a, e = Math.min(edge / l, 0.3); return [0, e * 0.12, e * 0.45, e, 0.5 - (0.5 - e) / 2, 0.5, 0.5 + (0.5 - e) / 2, 1 - e, 1 - e * 0.45, 1 - e * 0.12, 1]; };
  const fall = (d: number) => (d >= edge ? 0 : edge * (1 - Math.sqrt(Math.max(0, 1 - Math.pow(1 - d / edge, 2)))));
  m.skin(steps(z0, z1).map((t) => { const z = z0 + (z1 - z0) * t, w = wide(z); return steps(-w, w).map((u) => { const q = -w + 2 * w * u, d = Math.min(z - z0, z1 - z), f = Math.min(w - Math.abs(q), d); return V(q, y + crown * (1 - (q / w) ** 2) * 0.6 + crown * (1 - (2 * t - 1) ** 2) * 0.4 - fall(f) + tilt * (z - z0), z); }); }), V(0, y - 3, (z0 + z1) / 2), 0.6);
}
/** Curved window. a to d: bottom left, bottom right, top right, top left. */
function pane(m: Shape, a: Vec3, b: Vec3, c: Vec3, d: Vec3, bulge: number, inside: Vec3, wiped = false) {
  use(m, GLASS, wiped ? ONE : V(0, 0, 0)); let n = norm(cross(sub(b, a), sub(d, a))); if (n[0] * (a[0] - inside[0]) + n[1] * (a[1] - inside[1]) + n[2] * (a[2] - inside[2]) < 0) n = mul(n, -1);
  m.skin(Array.from({ length: 5 }, (_, j) => { const v = j / 4; return Array.from({ length: 9 }, (_, i) => { const u = i / 8, p = add(add(mul(a, (1 - u) * (1 - v)), mul(b, u * (1 - v))), add(mul(c, u * v), mul(d, (1 - u) * v))); return add(p, mul(n, bulge * (1 - (2 * u - 1) ** 2))); }); }), inside, 0.5);
}
/** A thin dark gap between two panels. */
function seam(m: Shape, pts: Vec3[], w = 0.006) { const mat = m.mat, tint = m.tint; use(m, BLACK); m.tube(pts, pts.map(() => w), 4); use(m, mat, tint); }
const tube = (m: Shape, pts: Vec3[], r: number, sides = 8) => m.tube(pts, pts.map(() => r), sides, () => 0, true);
/** A silencer under the body with a pipe that comes out below the rear bumper, 0.84 m behind where it starts. Its end is where `pipes` in cars.ts lets the smoke out. */
function exhaust(m: Shape, x: number, y: number, z: number) {
  const { mat, tint } = m; use(m, RUSTY, V(0.8, 0.75, 0.7)); m.tube([z, z - 0.03, z - 0.41, z - 0.44].map((k) => V(x, y, k)), [0.05, 0.1, 0.1, 0.05], 12, () => 0, true);
  use(m, STEEL, V(0.75, 0.7, 0.66)); tube(m, [V(x, y, z + 0.5), V(x, y, z)], 0.036, 8); tube(m, [V(x, y, z - 0.42), V(x, y + 0.02, z - 0.84)], 0.047, 12); use(m, BLACK); tube(m, [V(x, y + 0.02, z - 0.8), V(x, y + 0.02, z - 0.846)], 0.037, 12); use(m, mat, tint);
}
/** Bends the corners of a line of points, for tubes. */
function bend(pts: Vec3[], r: number): Vec3[] {
  const out: Vec3[] = [pts[0]];
  for (let i = 1; i + 1 < pts.length; i++) { const a = sub(pts[i - 1], pts[i]), b = sub(pts[i + 1], pts[i]), A = add(pts[i], mul(norm(a), Math.min(r, Math.hypot(...a) * 0.45))), B = add(pts[i], mul(norm(b), Math.min(r, Math.hypot(...b) * 0.45))); for (const t of [0, 0.25, 0.5, 0.75, 1]) out.push(add(add(mul(A, (1 - t) ** 2), mul(pts[i], 2 * t * (1 - t))), mul(B, t * t))); }
  return [...out, pts[pts.length - 1]];
}
/** Turns a shape that was made around the x axis so that it faces along +z (o = 1) or -z. */
const facing = (m: Shape, at: Vec3, o: number, make: () => void, lean = 0) => { const old = m.xf, c = Math.cos(lean), s = Math.sin(lean); m.xf = (v) => { const y = v[1] * c - v[0] * s, x = v[0] * c + v[1] * s; return old(V(at[0] - o * v[2], at[1] + y, at[2] + o * x)); }; make(); m.xf = old; };
function roundLamp(m: Shape, at: Vec3, r: number, o: number, lens: number, rim = CHROME) {
  facing(m, at, o, () => {
    use(m, rim); m.lathe([[-0.05, r * 0.96], [0.012, r * 1.12], [0.024, r * 1.08], [0.02, r * 0.95]], 18, V(-1, 0, 0), 0.6);
    use(m, lens); m.lathe([[0.016, r * 0.97], [0.03, r * 0.7], [0.037, r * 0.35], [0.04, 0]], 18, V(-1, 0, 0), 0.5);
  });
}
const bolts = (m: Shape, pts: Vec3[], r = 0.012) => { for (const p of pts) m.box(p[0], p[1], p[2], r, r, r, 0.005); };
function plate(m: Shape, at: Vec3, o: number, text: string) { // number plate
  use(m, FLAT, V(0.82, 0.78, 0.66)); m.box(at[0], at[1], at[2], 0.17, 0.055, 0.006, 0.004); use(m, BLACK); letters(text, 0.0125, (u, v) => m.box(at[0] + o * u, at[1] + v, at[2] + o * 0.008, 0.006, 0.006, 0.002, 0.001));
}

// ---------- wheels ----------
/** Tyre with a rounded shoulder and a tread of blocks. Its outside looks to +x. */
function tyre(m: Shape, r: number, w: number, hub: number, lugs: number, deep: number) {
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
const around = (m: Shape, n: number, make: (i: number) => void, off = 0) => { const old = m.xf; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + off, c = Math.cos(a), s = Math.sin(a); m.xf = (v) => old(V(v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c)); make(i); } m.xf = old; };
function buggyWheel(m: Shape) {
  tyre(m, 0.45, 0.17, 0.25, 15, 0.03); use(m, STEEL, V(1, 0.93, 0.8));
  m.lathe([[-0.14, 0.255], [0.15, 0.262], [0.166, 0.256], [0.162, 0.236], [0.1, 0.222], [0.085, 0.19], [0.112, 0.12], [0.112, 0.075], [0.145, 0.066], [0.15, 0]], 28, (p) => V(-0.5, p[1] * 1.1, p[2] * 1.1), 0.72);
  use(m, BLACK); around(m, 8, () => m.box(0.101, 0.155, 0, 0.006, 0.024, 0.024, 0.01)); use(m, CHROME, V(0.8, 0.8, 0.8)); around(m, 5, () => m.box(0.12, 0.095, 0, 0.014, 0.011, 0.011, 0.004));
  use(m, BLACK); m.lathe([[-0.13, 0.25], [-0.12, 0.05], [-0.12, 0]], 16, V(1, 0, 0));
}
function sankuWheel(m: Shape) {
  tyre(m, 0.46, 0.18, 0.31, 20, 0.018); use(m, BLACK); m.lathe([[0.06, 0.31], [0.05, 0]], 20, V(-1, 0, 0)); m.lathe([[-0.13, 0.31], [-0.12, 0]], 20, V(1, 0, 0));
  use(m, CHROME, V(0.62, 0.63, 0.66)); m.lathe([[0.02, 0.306], [0.166, 0.318], [0.178, 0.31], [0.172, 0.294], [0.1, 0.286], [0.06, 0.288]], 32, (p) => V(0, p[1] * 1.2, p[2] * 1.2), 0.7);
  around(m, 6, () => { for (const d of [-1, 1]) { const a = V(0.125, 0.06, d * 0.012), b = V(0.15, 0.3, d * 0.062), n = V(0.05, 0, 0); m.skin([[-0.02, 0], [-0.014, 1], [0.014, 1], [0.02, 0]].map(([w, k]) => [0, 0.5, 1].map((t) => add(add(mul(a, 1 - t), mul(b, t)), add(V(0, 0, w * (1 + t * 0.3)), mul(n, k - 1))))), V(-1, 0.2, 0), 0.6); } });
  m.lathe([[0.08, 0.09], [0.138, 0.075], [0.145, 0.06], [0.145, 0]], 20, V(-1, 0, 0), 0.7); use(m, CHROME, V(0.35, 0.35, 0.37)); around(m, 5, () => m.box(0.142, 0.05, 0, 0.01, 0.008, 0.008, 0.003), 0.3);
  use(m, STEEL, V(0.9, 0.9, 0.9)); m.lathe([[0.075, 0.2], [0.078, 0.1]], 24, V(-1, 0, 0));
}
function dustiWheel(m: Shape) {
  tyre(m, 0.53, 0.2, 0.27, 12, 0.055); use(m, STEEL, V(0.72, 0.7, 0.68));
  m.lathe([[-0.16, 0.27], [0.16, 0.28], [0.19, 0.285], [0.196, 0.262], [0.188, 0.236], [0.06, 0.222], [0.04, 0.17], [0.075, 0.1], [0.08, 0.07], [0.15, 0.06], [0.155, 0]], 28, (p) => V(-0.5, p[1] * 1.1, p[2] * 1.1), 0.72);
  use(m, STEEL, V(1.1, 1.05, 1)); around(m, 16, () => m.box(0.197, 0.261, 0, 0.008, 0.009, 0.009, 0.004)); around(m, 6, () => m.box(0.084, 0.088, 0, 0.014, 0.012, 0.012, 0.005));
  use(m, BLACK); around(m, 6, () => m.box(0.056, 0.15, 0, 0.004, 0.022, 0.03, 0.008), 0.5); m.lathe([[-0.15, 0.27], [-0.14, 0]], 16, V(1, 0, 0));
}

// ---------- Old Buggy ----------
function buggy(m: Shape) {
  const crown = lerpAt([[-2.04, 0.02], [-1, 0.035], [0.9, 0.05], [2.04, 0.03]]);
  const b: Body = { z0: -2.04, z1: 2.04, sill: -0.2, round: 0.075, bulge: 0.04, arch: { r: 0.555, y: -0.3, n: 2.1 }, wide: lerpAt([[-2.04, 0.79], [-1.2, 0.83], [-0.7, 0.9], [0.75, 0.9], [1.1, 0.8], [2.04, 0.72]]), belt: lerpAt([[-2.04, 0.33], [-0.9, 0.37], [0.85, 0.37], [1.4, 0.34], [2.04, 0.25]]), top: (z) => { const w = b.wide(z) - 0.1, h = b.belt(z), c = crown(z); return [[w * 0.8, h + c * 0.36], [w * 0.5, h + c * 0.75], [w * 0.2, h + c * 0.96], [0, h + c]]; } };
  const on = (y: number, z: number, s: number, d = 0.002): Vec3 => V(s * (sideX(b, y, z) + d), y, z), top = (x: number, z: number, d = 0.002) => V(x, b.belt(z) + crown(z) * (1 - (x / (b.wide(z) - 0.1)) ** 2) + d, z);
  use(m, PAINT); shell(m, b); wells(m, b);
  use(m, STEEL, V(0.55, 0.5, 0.48)); m.box(0, -0.2, 0, 0.66, 0.1, 1.96, 0.03); for (const z of AXLES) tube(m, [V(-0.8, -0.32, z), V(0.8, -0.32, z)], 0.045);
  // bonnet and rear lid
  use(m, PAINT); seam(m, [-0.6, -0.3, 0, 0.3, 0.6].map((x) => top(x, 0.82))); for (const s of SIDES) seam(m, [0.82, 1.2, 1.6, 1.92].map((z) => top(s * 0.58, z))); seam(m, [-0.58, 0, 0.58].map((x) => top(x, 1.92)));
  use(m, FLAT, V(0.05, 0.05, 0.05)); m.skin([0.92, 1.2, 1.5, 1.8].map((z) => [-0.42, -0.415, -0.34, -0.26, -0.185, -0.18].map((x, i) => top(x, z, i % 5 ? 0.011 : -0.004))), V(0, -1, 1.4));
  for (let i = 0; i < 6; i++) { use(m, BLACK); m.box(0.32, top(0.32, 1.1 + i * 0.09)[1], 1.1 + i * 0.09, 0.12, 0.006, 0.018, 0.004); use(m, PAINT); m.box(0.32, top(0.32, 1.1 + i * 0.09)[1] + 0.008, 1.125 + i * 0.09, 0.125, 0.007, 0.014, 0.005); }
  use(m, CHROME, V(0.7, 0.7, 0.7)); for (const s of SIDES) m.box(s * 0.5, top(0.5, 1.86)[1] + 0.01, 1.88, 0.03, 0.012, 0.05, 0.006);
  for (const s of SIDES) {
    // doors, with a gap, a handle and a bolted steel plate
    for (const z of [0.72, -0.62]) seam(m, [on(-0.17, z, s), on(0.05, z, s), on(0.2, z, s), on(0.33, z, s, -0.008)]); seam(m, [0.72, 0.3, -0.2, -0.62].map((z) => on(-0.16, z, s)));
    use(m, STEEL, V(0.75, 0.72, 0.7)); m.box(s * 0.905, 0.01, 0.05, 0.012, 0.11, 0.62, 0.01); bolts(m, [-0.5, -0.17, 0.17, 0.5].flatMap((z) => [-0.07, 0.09].map((y) => V(s * 0.917, y, z + 0.05))), 0.011);
    use(m, CHROME, V(0.65, 0.65, 0.65)); m.box(s * 0.905, 0.2, -0.46, 0.014, 0.014, 0.07, 0.008);
    use(m, STEEL, V(0.5, 0.48, 0.46)); tube(m, bend([V(s * 0.72, -0.22, 0.6), V(s * 0.98, -0.27, 0.58), V(s * 0.98, -0.27, -0.55), V(s * 0.72, -0.22, -0.58)], 0.12), 0.03); // side step
    use(m, RUSTY, V(1, 0.92, 0.85)); guard(m, s, 1.32, 0.63, -0.27, 0.7, 1.09, 0.42, 2.75); use(m, PAINT); guard(m, s, -1.28, 0.63, -0.27, 0.74, 1.09, 0.35, 2.75);
    use(m, STEEL, V(0.45, 0.43, 0.42)); for (const z of AXLES) tube(m, [V(s * 0.7, 0.3, z), V(s * 1.0, 0.345, z)], 0.014, 6);
    roundLamp(m, V(s * 0.5, 0.13, 2.055), 0.115, 1, LAMP); roundLamp(m, V(s * 0.6, 0.15, -2.045), 0.075, -1, TAIL, STEEL); roundLamp(m, V(s * 0.42, 0.15, -2.055), 0.045, -1, CHROME, STEEL);
    use(m, PLASTIC); tube(m, [V(s * 0.8, 0.42, 0.66), V(s * 0.98, 0.56, 0.7)], 0.012, 6); m.box(s * 1.0, 0.6, 0.7, 0.075, 0.055, 0.025, 0.02); use(m, CHROME); m.box(s * 1.0, 0.6, 0.674, 0.062, 0.043, 0.004, 0.003); // mirror
  }
  // front and back
  use(m, BLACK); for (let i = 0; i < 7; i++) m.box((i - 3) * 0.085, 0.1, 2.075, 0.022, 0.08, 0.01, 0.008);
  use(m, STEEL, V(0.62, 0.6, 0.58)); tube(m, bend([V(-0.68, 0.05, 1.98), V(-0.76, 0.05, 2.18), V(0.76, 0.05, 2.18), V(0.68, 0.05, 1.98)], 0.14), 0.052, 10); tube(m, bend([V(-0.55, -0.2, 2.0), V(-0.6, 0.4, 2.26), V(0.6, 0.4, 2.26), V(0.55, -0.2, 2.0)], 0.2), 0.045, 10); for (const s of SIDES) tube(m, [V(s * 0.26, 0.02, 2.19), V(s * 0.26, 0.39, 2.26)], 0.03);
  exhaust(m, -0.45, -0.33, -1.42);
  tube(m, bend([V(-0.62, -0.06, -1.98), V(-0.74, -0.06, -2.14), V(0.74, -0.06, -2.14), V(0.62, -0.06, -1.98)], 0.12), 0.05, 10); plate(m, V(0, 0.02, -2.09), -1, "DUST");
  use(m, STEEL, V(0.85, 0.82, 0.78)); m.box(0, -0.18, 2.06, 0.5, 0.09, 0.02, 0.01, [0.52, 0.02, 0.04]);
  // cabin and roll cage
  const F = 0.8, T = 0.3, w = 0.74, u = 0.6, y0 = 0.37, y1 = 0.98, inside = V(0, 0.5, -0.2);
  pane(m, V(-w + 0.04, y0 + 0.01, F), V(w - 0.04, y0 + 0.01, F), V(u - 0.03, y1, T), V(-u + 0.03, y1, T), 0.05, inside, true); pane(m, V(w - 0.06, y0 - 0.01, -1.02), V(-w + 0.06, y0 - 0.01, -1.02), V(-u + 0.03, y1, -0.72), V(u - 0.03, y1, -0.72), 0.03, inside);
  for (const s of SIDES) { pane(m, V(s * w, y0 - 0.02, F - 0.03), V(s * w, y0 - 0.02, -1), V(s * u, y1, -0.72), V(s * u, y1, T), 0.02, inside); use(m, PLASTIC); tube(m, [V(s * (w + 0.012), y0, -0.1), V(s * (u + 0.012), y1, -0.18)], 0.03, 6); }
  use(m, PLASTIC); tube(m, [V(-w, y0 + 0.015, F + 0.005), V(0, y0 + 0.045, F + 0.05), V(w, y0 + 0.015, F + 0.005)], 0.018, 6); for (const x of [-0.42, 0.1]) { tube(m, [V(x, y0 + 0.05, F + 0.05), V(x + 0.34, y0 + 0.13, F - 0.0)], 0.008, 5); }
  use(m, PAINT); pad(m, 0.64, -0.78, 0.36, 0.995, 0.03, 0.05); use(m, RUSTY, V(1.05, 0.95, 0.85)); m.box(0.18, 1.024, -0.3, 0.27, 0.008, 0.26, 0.006); use(m, STEEL); bolts(m, [-0.06, 0.18, 0.42].flatMap((x) => [-0.53, -0.07].map((z) => V(x, 1.034, z))), 0.011);
  use(m, STEEL, V(0.5, 0.48, 0.47)); for (const s of SIDES) tube(m, bend([V(s * 0.84, 0.32, 0.88), V(s * 0.655, 1.0, 0.34), V(s * 0.655, 1.0, -0.74), V(s * 0.8, 0.33, -1.2)], 0.12), 0.042, 10);
  tube(m, [V(-0.655, 1.0, 0.33), V(0.655, 1.0, 0.33)], 0.036); tube(m, [V(-0.655, 1.0, -0.74), V(0.655, 1.0, -0.74)], 0.036);
  // spare wheel, fuel can and bag on the back
  use(m, STEEL, V(0.5, 0.48, 0.46)); for (const x of [-0.12, 0.12]) tube(m, [V(x, 0.34, -1.5), V(x, 0.5, -1.86)], 0.022, 6);
  facing(m, V(0, 0.55, -1.72), -1, () => { const old = m.xf; m.xf = (v) => old(mul(v, 0.78)); buggyWheel(m); m.xf = old; }, -0.35);
  use(m, FLAT, V(0.34, 0.38, 0.24)); m.box(-0.5, 0.52, -1.3, 0.09, 0.16, 0.13, 0.03); m.box(-0.5, 0.7, -1.3, 0.02, 0.025, 0.09, 0.012); use(m, FLAT, V(0.42, 0.36, 0.28)); m.skin(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [[0.2, 0.02], [0.23, 0.09], [0.45, 0.125], [0.66, 0.09], [0.69, 0.02]].map(([x, r]) => V(x, 0.49 + Math.cos(a) * r, -1.24 + Math.sin(a) * r)); }), V(0.45, 0.49, -1.24), 0.3);
  use(m, PLASTIC); tube(m, [V(-0.7, 0.34, -1.0), V(-0.74, 1.35, -1.12)], 0.006, 4); // aerial
}

// ---------- Sanku ko Gadi ----------
function sanku(m: Shape) {
  const bed = (z: number) => z < -0.86 && z > -2.0, crown = lerpAt([[0.7, 0.045], [2.07, 0.03]]);
  const b: Body = { z0: -2.08, z1: 2.07, sill: -0.27, round: 0.05, bulge: 0.035, cuts: [-0.86, -2.0], arch: { r: 0.56, y: -0.35, n: 2.7 }, wide: lerpAt([[-2.08, 0.9], [-1.85, 0.935], [1.75, 0.935], [2.07, 0.885]]), belt: lerpAt([[-2.08, 0.6], [-1.0, 0.6], [-0.7, 0.52], [0.8, 0.51], [2.07, 0.45]]), top: (z) => { const w = b.wide(z), h = b.belt(z), c = crown(z); return bed(z) ? [[0.8, h], [0.785, h - 0.02], [0.78, 0.16], [0, 0.155]] : [[w * 0.72, h + c * 0.45], [w * 0.5, h + c * 0.95], [w * 0.46, h + c * 0.75], [0, h + c]]; } };
  const on = (y: number, z: number, s: number, d = 0.002): Vec3 => V(s * (sideX(b, y, z) + d), y, z), top = (x: number, z: number, d = 0.002) => V(x, b.belt(z) + crown(z) * (Math.abs(x) < 0.43 ? 0.9 : 0.5) + d, z);
  use(m, PAINT); shell(m, b); wells(m, b, 0.5);
  use(m, PLASTIC); flare(m, b, 0.06, 0.085); m.box(0, -0.24, 0, 0.8, 0.06, 1.0, 0.02);
  seam(m, [-0.82, -0.4, 0, 0.4, 0.82].map((x) => top(x, 0.8, Math.abs(x) > 0.8 ? -0.012 : 0.001))); for (const s of SIDES) seam(m, [0.8, 1.2, 1.6, 1.98].map((z) => top(s * 0.8, z, -0.002)));
  // black liner on the floor of the bed, with ribs
  use(m, PLASTIC); for (let i = 0; i < 9; i++) m.box((i - 4) * 0.165, 0.163, -1.43, 0.05, 0.012, 0.55, 0.006);
  for (const s of SIDES) {
    m.box(s * 0.855, 0.605, -1.43, 0.05, 0.014, 0.6, 0.01); // rail on top of the bed
    for (const z of [0.72, -0.2, -0.82]) seam(m, [on(-0.24, z, s), on(-0.05, z, s), on(0.2, z, s), on(0.44, z, s), on(0.5, z, s, -0.02)]); seam(m, [0.72, 0.25, -0.2, -0.7].map((z) => on(-0.22, z, s)));
    use(m, PLASTIC); m.box(s * 0.94, -0.17, 0.02, 0.018, 0.075, 0.74, 0.012); m.box(s * 0.97, -0.31, 0.02, 0.085, 0.022, 0.72, 0.015); // cladding and side step
    use(m, CHROME, V(0.8, 0.8, 0.82)); for (const z of [0.0, -0.66]) m.box(s * (sideX(b, 0.3, z) + 0.006), 0.3, z, 0.012, 0.016, 0.085, 0.008);
    use(m, PAINT); m.box(s * 1.02, 0.63, 0.55, 0.1, 0.07, 0.05, 0.03); use(m, PLASTIC); m.box(s * 0.92, 0.575, 0.57, 0.06, 0.018, 0.03, 0.01); use(m, CHROME); m.box(s * 1.02, 0.63, 0.498, 0.08, 0.052, 0.004, 0.003);
    // C-shaped headlight: a bright outline around a dark inner part
    use(m, BLACK); m.box(s * 0.79, 0.27, 2.075, 0.115, 0.15, 0.035, 0.02); use(m, LAMP); m.box(s * 0.79, 0.405, 2.108, 0.105, 0.012, 0.012, 0.005); m.box(s * 0.79, 0.135, 2.108, 0.105, 0.012, 0.012, 0.005); m.box(s * 0.885, 0.27, 2.095, 0.012, 0.135, 0.02, 0.005); for (const y of [0.21, 0.27, 0.33]) m.box(s * 0.775, y, 2.108, 0.055, 0.016, 0.012, 0.006);
    use(m, CHROME, V(0.7, 0.7, 0.72)); for (let i = 0; i < 5; i++) m.box(s * (0.22 + i * 0.07), 0.1, 2.12, 0.014, 0.04, 0.008, 0.004);
    use(m, TAIL); m.box(s * 0.85, 0.36, -2.092, 0.05, 0.17, 0.022, 0.012); use(m, PLASTIC); tube(m, bend([V(s * 0.6, 1.13, 0.16), V(s * 0.61, 1.19, 0.06), V(s * 0.61, 1.19, -0.72), V(s * 0.6, 1.13, -0.82)], 0.07), 0.018); // roof rail
  }
  // front: dark panel, name and the light bar over the whole width
  use(m, BLACK); m.box(0, 0.27, 2.082, 0.69, 0.15, 0.03, 0.02); use(m, LAMP); m.box(0, 0.437, 2.09, 0.86, 0.013, 0.018, 0.006); m.box(0, 0.128, 2.108, 0.68, 0.006, 0.012, 0.003); use(m, CHROME); letters("SANKU", 0.036, (u, v) => m.box(u, 0.285 + v, 2.115, 0.0185, 0.0185, 0.01, 0.0004));
  use(m, PLASTIC); m.box(0, -0.05, 2.06, 0.94, 0.125, 0.13, 0.05, [0.92, 0.12, -0.01]); use(m, BLACK); m.box(0, -0.03, 2.185, 0.5, 0.05, 0.012, 0.01); use(m, STEEL, V(1.1, 1.1, 1.1)); m.box(0, -0.2, 2.09, 0.6, 0.055, 0.09, 0.025, [0.66, 0.05, 0.04]); use(m, STEEL, V(0.7, 0.25, 0.2)); for (const s of SIDES) tube(m, bend([V(s * 0.6, -0.1, 2.16), V(s * 0.6, -0.1, 2.24), V(s * 0.72, -0.1, 2.24), V(s * 0.72, -0.1, 2.16)], 0.04), 0.014, 6); // tow hooks
  // back
  use(m, TAIL); m.box(0, 0.505, -2.118, 0.8, 0.016, 0.012, 0.006); use(m, CHROME, V(0.85, 0.85, 0.86)); letters("SANKU", 0.03, (u, v) => m.box(-u, 0.34 + v, -2.118, 0.0155, 0.0155, 0.008, 0.0004)); use(m, PAINT); seam(m, [V(-0.76, 0.58, -2.09), V(-0.76, 0.14, -2.092), V(0, 0.14, -2.117), V(0.76, 0.14, -2.092), V(0.76, 0.58, -2.09)]);
  use(m, PLASTIC); m.box(0, -0.05, -2.09, 0.9, 0.105, 0.085, 0.035); m.box(0, -0.21, -2.07, 0.86, 0.075, 0.06, 0.03); m.box(0, 0.062, -2.12, 0.42, 0.008, 0.05, 0.004); plate(m, V(0, -0.02, -2.18), -1, "SANK"); use(m, STEEL, V(0.6, 0.6, 0.6)); tube(m, [V(0, -0.2, -1.9), V(0, -0.2, -2.18)], 0.03); use(m, TAIL, V(0.4, 0.4, 0.4)); for (const s of SIDES) m.box(s * 0.7, -0.03, -2.178, 0.07, 0.016, 0.005, 0.003);
  // cabin
  const inside = V(0, 0.6, -0.2), w = 0.86, u = 0.7, y0 = 0.52, y1 = 1.1; pane(m, V(-w + 0.05, y0 + 0.02, 0.84), V(w - 0.05, y0 + 0.02, 0.84), V(u - 0.03, y1, 0.22), V(-u + 0.03, y1, 0.22), 0.07, inside, true); pane(m, V(w - 0.1, y0 + 0.03, -0.9), V(-w + 0.1, y0 + 0.03, -0.9), V(-u + 0.04, y1, -0.8), V(u - 0.04, y1, -0.8), 0.02, inside);
  for (const s of SIDES) {
    pane(m, V(s * w, y0 - 0.01, 0.78), V(s * w, y0 - 0.01, -0.6), V(s * u, y1, -0.6), V(s * u, y1, 0.2), 0.02, inside); use(m, PLASTIC); tube(m, [V(s * (w - 0.005), y0, 0.83), V(s * (u - 0.004), y1 + 0.005, 0.215)], 0.032); m.skin([[-0.16, 1], [-0.24, 1]].map(([z]) => [V(s * (w + 0.032), y0 - 0.01, z), V(s * (u + 0.75 * 0.05), y1, z)]), inside); m.box(s * (w + 0.004), y0 + 0.004, 0.05, 0.012, 0.014, 0.76, 0.006);
    use(m, PAINT); m.skin([[-0.52, -0.5], [-0.62, -0.62], [-0.98, -0.82], [-1.36, -0.92], [-1.42, -0.94]].map(([z, t], i) => [V(s * (0.89 - (i === 4 ? 0.02 : 0)), 0.51 + (i > 2 ? 0.08 : 0), z), V(s * 0.83, 0.75, (z * 0.6 + t * 0.4)), V(s * 0.715, 1.1, t)]), inside, 0.6); // sloping rear pillar
  }
  use(m, PAINT); pad(m, 0.73, -0.9, 0.27, 1.105, 0.045, 0.06, lerpAt([[-0.9, 0.7], [-0.3, 0.73], [0.27, 0.7]])); use(m, BLACK); pad(m, 0.5, -0.45, 0.14, 1.133, 0.022, 0.012); use(m, PLASTIC); m.skin([[0.86, 0.545], [0.8, 0.585]].map(([z, y]) => [-0.8, -0.4, 0, 0.4, 0.8].map((x) => V(x, y, z + 0.06 * (1 - (x / 0.8) ** 2)))), V(0, 0, 0)); for (const x of [-0.5, 0.06]) tube(m, [V(x, 0.575, 0.87), V(x + 0.42, 0.625, 0.8)], 0.009, 5); m.box(0, 1.17, -0.72, 0.02, 0.03, 0.06, 0.012);
  // load: spare wheel, crate, fuel can
  const old = m.xf; m.xf = (v) => old(V(v[1] * 0.9 + 0.32, v[0] * 0.9 + 0.31, v[2] * 0.9 - 1.42)); sankuWheel(m); m.xf = old;
  use(m, FLAT, V(0.42, 0.33, 0.22)); m.box(-0.42, 0.31, -1.2, 0.26, 0.13, 0.2, 0.015); use(m, FLAT, V(0.3, 0.24, 0.17)); for (const y of [0.26, 0.36]) m.box(-0.42, y, -1.2, 0.265, 0.008, 0.205, 0.002); use(m, FLAT, V(0.62, 0.14, 0.09)); m.box(-0.5, 0.33, -1.68, 0.13, 0.15, 0.08, 0.03); m.box(-0.5, 0.5, -1.68, 0.08, 0.02, 0.02, 0.01);
}

// ---------- Dusti ----------
function dusti(m: Shape) {
  const crown = lerpAt([[-2.05, 0.02], [0.7, 0.03], [2.04, 0.05]]), PRIMER = V(0.52, 0.52, 0.48), PLATE = V(1, 0.95, 0.9), DARK = V(0.78, 0.7, 0.64), PALE = V(1.12, 1.02, 0.95);
  const b: Body = { z0: -2.05, z1: 2.04, sill: -0.14, round: 0.06, bulge: 0.02, arch: { r: 0.57, y: -0.26, n: 2.5 }, wide: lerpAt([[-2.05, 0.82], [-0.7, 0.86], [0.7, 0.85], [1.0, 0.8], [2.04, 0.76]]), belt: lerpAt([[-2.05, 0.52], [-0.9, 0.54], [0.8, 0.53], [2.04, 0.46]]), top: (z) => { const w = b.wide(z) - 0.08, h = b.belt(z), c = crown(z); return [[w * 0.75, h + c * 0.4], [w * 0.62, h + c * 0.45], [w * 0.55, h + c], [0, h + c]]; } };
  const top = (x: number, z: number, d = 0.002) => V(x, b.belt(z) + crown(z) * (Math.abs(x) < 0.4 ? 1 : 0.42) + d, z);
  use(m, PAINT); shell(m, b); wells(m, b, 0.48); use(m, FLAT, PRIMER); flare(m, b, 0.075, 0.06);
  use(m, STEEL, V(0.55, 0.53, 0.52)); m.box(0, -0.14, 0, 0.5, 0.09, 1.95, 0.02); for (const z of AXLES) { tube(m, [V(-0.8, -0.33, z), V(0.8, -0.33, z)], 0.055); for (const s of SIDES) tube(m, [V(s * 0.62, -0.3, z + 0.1), V(s * 0.55, 0.15, z + 0.02)], 0.035); }
  // worn patches and gaps on the bonnet
  use(m, FLAT, PRIMER); m.box(-0.35, top(-0.35, 1.5)[1], 1.5, 0.18, 0.004, 0.2, 0.003); use(m, RUSTY, PALE); m.box(0.44, top(0.44, 1.05)[1] + 0.004, 1.05, 0.13, 0.006, 0.12, 0.004); use(m, STEEL); bolts(m, [[0.34, 0.96], [0.54, 0.96], [0.34, 1.14], [0.54, 1.14]].map(([x, z]) => add(top(x, z), V(0, 0.012, 0))), 0.01);
  use(m, PAINT); for (const s of SIDES) seam(m, [0.8, 1.2, 1.6, 1.96].map((z) => top(s * 0.66, z))); for (let i = 0; i < 5; i++) { use(m, BLACK); m.box(0, top(0, 1.0 + i * 0.1)[1], 1.0 + i * 0.1, 0.16, 0.005, 0.022, 0.003); }
  use(m, CHROME, V(0.62, 0.6, 0.57)); m.box(0, 0.3, 2.065, 0.7, 0.115, 0.012, 0.01); use(m, BLACK); for (let i = 0; i < 6; i++) m.box(0, 0.225 + i * 0.03, 2.078, 0.36, 0.009, 0.006, 0.003);
  // steel plates: doors, cabin and rear
  use(m, RUSTY, PLATE); m.box(0, 0.17, 0, 0.9, 0.42, 0.68, 0.018, [0.865, 0.66, 0]); m.box(0, 0.86, -0.12, 0.85, 0.28, 0.78, 0.03, [0.62, 0.46, -0.1]);
  const slope = (x: number, k: number, out = 0.012): Vec3 => V(x, 0.58 + k * 0.56 + out, 0.66 - k * 0.42 + out), slab = (a: Vec3, c: Vec3, d: Vec3, e: Vec3, n: Vec3, t = 0.014) => { const q = [a, c, d, e], o = mul(norm(n), t), mid = mul(q.reduce((x, y) => add(x, y), V(0, 0, 0)), 0.25), near = q.map((p) => add(add(p, mul(sub(mid, p), 0.03)), o)); m.quad(near[0], near[1], near[2], near[3]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.quad(q[i], q[j], near[j], near[i], 0, 0, 1); } };
  const F = V(0, 0.6, 0.8); use(m, GLASS, V(0, 0, 0)); m.quad(slope(-0.66, 0.38, 0.004), slope(0.5, 0.38, 0.004), slope(0.46, 0.6, 0.004), slope(-0.6, 0.6, 0.004));
  use(m, RUSTY, DARK); slab(slope(-0.68, 0.62, 0.0), slope(0.52, 0.62, 0), slope(0.46, 0.92, 0), slope(-0.6, 0.92, 0), F, 0.035); use(m, RUSTY, PALE); slab(slope(0.16, 0.05, 0), slope(0.7, 0.05, 0), slope(0.62, 0.36, 0), slope(0.16, 0.36, 0), F, 0.025);
  use(m, STEEL); bolts(m, [[-0.62, 0.68], [-0.3, 0.68], [0.1, 0.68], [0.44, 0.68], [-0.56, 0.87], [-0.1, 0.87], [0.4, 0.87], [0.22, 0.1], [0.62, 0.1], [0.22, 0.31], [0.56, 0.31]].map(([x, k]) => slope(x, k, x > 0.1 && k < 0.4 ? 0.026 : 0.034)), 0.012);
  for (const s of SIDES) {
    use(m, GLASS, V(0, 0, 0)); m.quad(V(s * 0.808, 0.7, 0.3), V(s * 0.808, 0.7, -0.3), V(s * 0.722, 0.9, -0.24), V(s * 0.722, 0.9, 0.2)); use(m, RUSTY, DARK); for (const [y, x] of [[0.69, 0.82], [0.9, 0.73]]) m.box(s * x, y, -0.02, 0.018, 0.016, 0.34, 0.006); for (const z of [0.12, -0.12]) tube(m, [V(s * 0.815, 0.69, z), V(s * 0.732, 0.905, z * 0.9)], 0.012, 6);
    m.box(s * 0.897, 0.2, 0.62, 0.016, 0.38, 0.03, 0.008); m.box(s * 0.897, 0.2, -0.62, 0.016, 0.38, 0.03, 0.008); m.box(s * 0.905, -0.19, 0, 0.02, 0.03, 0.66, 0.01); use(m, STEEL); bolts(m, [-0.1, 0.05, 0.2, 0.35, 0.5].flatMap((y) => [-0.62, 0.62].map((z) => V(s * 0.915, y, z))), 0.011);
    use(m, RUSTY, PALE); slab(V(s * 0.86, 0.54, -0.7), V(s * 0.84, 0.54, -1.95), V(s * 0.72, 0.8, -1.8), V(s * 0.72, 0.92, -0.8), V(s, 0.4, 0), 0.02); use(m, RUSTY, DARK); m.box(s * 0.62, 0.22, -2.08, 0.2, 0.2, 0.025, 0.012, [0.22, 0.02, -0.05]);
    use(m, TAIL); m.box(s * 0.62, 0.33, -2.15, 0.1, 0.05, 0.02, 0.012); roundLamp(m, V(s * 0.56, 0.32, 2.075), 0.095, 1, LAMP, STEEL); use(m, STEEL, V(0.5, 0.48, 0.47)); for (const y of [0.28, 0.36]) tube(m, [V(s * 0.45, y, 2.13), V(s * 0.67, y, 2.13)], 0.008, 5);
    use(m, STEEL, V(0.6, 0.58, 0.56)); tube(m, bend([V(s * 0.74, 0.5, 0.75), V(s * 0.6, 0.6, 1.5), V(s * 0.36, 0.52, 2.12)], 0.2), 0.03); tube(m, [V(s * 0.36, 0.62, 2.18), V(s * 0.42, 0.02, 2.26)], 0.04); tube(m, [V(s * 0.8, 0.45, 1.95), V(s * 0.86, 0.15, 2.22)], 0.035);
    tube(m, [V(s * 0.86, 0.58, 0.72), V(s * 0.94, 0.88, 0.74)], 0.012, 6); use(m, PLASTIC); m.box(s * 0.95, 0.9, 0.74, 0.07, 0.08, 0.025, 0.02); use(m, CHROME); m.box(s * 0.95, 0.9, 0.713, 0.055, 0.065, 0.003, 0.002);
    use(m, STEEL, V(0.6, 0.58, 0.56)); tube(m, [V(s * 0.62, 1.12, 0.2), V(s * 0.62, 1.46, 0.22)], 0.02); use(m, STEEL, V(0.8, 0.77, 0.74)); m.box(s * 0.17, 1.5, -0.18, 0.13, 0.2, 0.012, 0.006, [0.15, 0.012, -0.07]); // gun shield
    use(m, FLAT, V(0.78, 0.17, 0.08)); letters("DUSTI", 0.05, (u, v) => m.box(s * 0.882, 0.2 + v, -s * u, 0.016 - v * 0.03, 0.0255, 0.0255, 0.0004)); // painted on the doors
    use(m, RUSTY, PALE); slab(V(s * 0.98, 0.16, 2.28), V(s * 1.12, 0.12, 2.2), V(s * 1.2, -0.46, 2.36), V(s * 1.0, -0.42, 2.46), V(s * 0.6, 0.1, 1), 0.02); // ends of the plough
    use(m, STEEL, V(0.5, 0.48, 0.46)); tube(m, [V(s * 0.55, -0.12, 1.9), V(s * 0.6, -0.1, 2.34)], 0.045);
  }
  use(m, STEEL, V(0.6, 0.58, 0.56)); tube(m, [V(-0.36, 0.62, 2.18), V(0.36, 0.62, 2.18)], 0.04); tube(m, [V(-0.66, 1.17, 0.21), V(0.66, 1.17, 0.21)], 0.02); tube(m, [V(-0.62, 1.46, 0.22), V(0.62, 1.46, 0.22)], 0.02);
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.205; use(m, PLASTIC); m.box(x, 1.315, 0.2, 0.09, 0.095, 0.05, 0.02); use(m, LAMP); m.box(x, 1.315, 0.252, 0.072, 0.077, 0.008, 0.006); }
  // turret, gun and gear
  use(m, RUSTY, DARK); const old = m.xf; m.xf = (v) => old(V(v[1], 1.13 + v[0], v[2] - 0.3)); m.lathe([[-0.02, 0.36], [0.06, 0.35], [0.075, 0.33], [0.08, 0]], 20, V(-1, 0, 0), 0.7); m.xf = old; use(m, STEEL); bolts(m, Array.from({ length: 10 }, (_, i) => V(Math.cos(i * 0.628) * 0.3, 1.212, -0.3 + Math.sin(i * 0.628) * 0.3)), 0.012);
  use(m, STEEL, V(0.4, 0.4, 0.42)); tube(m, [V(0, 1.21, -0.35), V(0, 1.45, -0.35)], 0.035); m.box(0, 1.5, -0.36, 0.05, 0.065, 0.2, 0.015); tube(m, [V(0, 1.505, -0.2), V(0, 1.53, 0.7)], 0.02, 10); tube(m, [V(0, 1.5, -0.18), V(0, 1.515, 0.3)], 0.034, 10); tube(m, [V(0, 1.527, 0.68), V(0, 1.53, 0.8)], 0.03, 10); for (const s of SIDES) tube(m, [V(s * 0.03, 1.5, -0.55), V(s * 0.05, 1.53, -0.64)], 0.012, 6); use(m, FLAT, V(0.36, 0.4, 0.27)); m.box(0.12, 1.46, -0.34, 0.07, 0.08, 0.1, 0.012);
  for (const [z, y, r, l, c] of [[-1.2, 0.68, 0.14, 0.62, V(0.43, 0.41, 0.38)], [-1.56, 0.66, 0.13, 0.56, V(0.36, 0.39, 0.27)]] as [number, number, number, number, Vec3][]) { use(m, FLAT, c); m.skin(Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return [-1, -0.99, -0.94, -0.62, -0.58, 0, 0.58, 0.62, 0.94, 0.99, 1].map((t, k) => { const q = r * [0.05, 0.7, 1, 1, 0.9, 1.03, 0.9, 1, 1, 0.7, 0.05][k]; return V(t * l, y + Math.cos(a) * q, z + Math.sin(a) * q); }); }), (p) => V(p[0] * 0.8, y, z), 0.3); use(m, PLASTIC); for (const x of [-0.6, 0.6]) { const o2 = m.xf; m.xf = (v) => o2(V(v[0] + x * l, v[1] + y, v[2] + z)); m.lathe([[-0.02, r * 0.93], [-0.02, r * 1.02], [0.02, r * 1.02], [0.02, r * 0.93]], 16, V(0, 0, 0), 0.6); m.xf = o2; } }
  use(m, RUSTY, DARK); m.box(0, 0.13, -2.09, 0.4, 0.13, 0.02, 0.01); plate(m, V(0, 0.34, -2.085), -1, "DUST"); use(m, STEEL, V(0.55, 0.53, 0.51)); tube(m, bend([V(-0.7, -0.04, -1.98), V(-0.78, -0.04, -2.16), V(0.78, -0.04, -2.16), V(0.7, -0.04, -1.98)], 0.1), 0.045, 10); exhaust(m, 0.45, -0.33, -1.44);
  // plough
  use(m, RUSTY, PLATE); slab(V(-1, 0.16, 2.28), V(1, 0.16, 2.28), V(1, -0.42, 2.46), V(-1, -0.42, 2.46), V(0, 0.3, 1), 0.02); use(m, STEEL, V(0.9, 0.86, 0.82)); m.box(0, -0.435, 2.475, 1.0, 0.03, 0.012, 0.006); use(m, STEEL, V(0.6, 0.58, 0.56)); tube(m, [V(-1.08, 0.17, 2.27), V(1.08, 0.17, 2.27)], 0.04, 10); use(m, RUSTY, DARK); tube(m, [V(-1.02, -0.12, 2.385), V(1.02, -0.12, 2.385)], 0.024); for (const x of [-0.62, -0.42, -0.22, 0.22, 0.42, 0.62]) m.box(x, -0.16, 2.44, 0.014, 0.32, 0.12, 0.006, [0.014, 0.03, -0.1]);
}

/** Same order as CARS in shared/protocol.ts and MODELS in cars.ts. */
export const DETAILED = [{ body: buggy, wheel: buggyWheel }, { body: sanku, wheel: sankuWheel }, { body: dusti, wheel: dustiWheel }];
