// Trees, rocks, houses, wrecks, grass and bushes of Medium and High. Every solid thing stands in the same place
// and has the same solid size as in Low, because collisions depend on it.
import { blocksIn, inView, type Block } from "./cull";
import { add, clamp, cross, dot, len, mix, mul, norm, rng, sub, type Vec3 } from "../../shared/math";
import { HALF, noise, type Prop, type World } from "../../shared/world";
import type { Mat4 } from "./gl";
import { LEAF, LEAF_GLSL, paintLeaves } from "./leaves";
import type { Prog } from "./light";
import { at, hex } from "./mesh";
import { LAND } from "./ground";
import { LIGHT, SCENE, SHADE } from "./shade";
import { Shape, type Fine } from "./shape";
import { SURF_GLSL, SURF_N, SURFACES } from "./surfaces";

const BARK = 0, LEAVES = 1, STONE = 2, WALL = 3, SHEET = 4, PLANK = 5, INSIDE = 6, RUSTED = 7, GONE = 8; // materials, see PROP_FS. GONE: bare grey wood
const V = (x: number, y: number, z: number): Vec3 => [x, y, z];

// ---------- models ----------
/** A flat picture of a branch, bent downwards. dir: where it points, side: across it. */
function card(m: Shape, from: Vec3, dir: Vec3, side: Vec3, long: number, wide: number, drop: number, leaf: keyof typeof LEAF, puff: Vec3, parts = 2, start = 0) {
  const [lu, lv] = LEAF[leaf], row: number[] = []; m.unit = 1;
  for (let i = 0; i <= parts; i++) {
    const t = i / parts, mid = add(add(from, mul(dir, long * t)), [0, -drop * t * t, 0]), n = norm(add(puff, mul(dir, 0.5)));
    for (const s of [-1, 1]) row.push(m.vert(add(mid, mul(side, s * wide * 0.5)), n, lu + 0.004 + (start + (1 - start) * t) * 0.492, lv + 0.25 + s * 0.246, 0.15 + t * 0.85));
  }
  for (let i = 0; i < parts; i++) { const a = i * 2; m.tri(row[a], row[a + 1], row[a + 2]); m.tri(row[a + 1], row[a + 3], row[a + 2]); }
}
const turnAround = (axis: Vec3, v: Vec3, a: number): Vec3 => add(add(mul(v, Math.cos(a)), mul(cross(axis, v), Math.sin(a))), mul(axis, dot(axis, v) * (1 - Math.cos(a))));

function pine(m: Shape, p: Prop, r: () => number) {
  const kind = r(), thin = kind > 0.62, sick = kind < 0.14, lean = (r() - 0.5) * 0.3, top = 6.8;
  m.unit = p.s; m.mat = BARK; m.tint = [0.95, 0.85, 0.78];
  const trunk = (y: number): Vec3 => [lean * (y / top) ** 2 * 1.6, y, lean * 0.6 * Math.sin(y * 0.8) * 0.4];
  m.tube([V(0, -0.6, 0), trunk(0.1), trunk(1.6), trunk(3.4), trunk(5.2), trunk(top - 0.15)], [0.42, 0.29, 0.23, 0.17, 0.1, 0.02], 8);
  const green = sick ? V(1.3, 0.95, 0.6) : mix(V(0.74, 0.86, 0.66), V(1.02, 1.0, 0.72), r()), levels = thin ? 9 : 13, low = thin ? 2.3 + r() * 0.5 : 0.95 + r() * 0.3;
  for (let i = 0; i < levels; i++) {
    const t = i / (levels - 1), y = low + (top - 0.75 - low) * Math.pow(t, 0.92), reach = (thin ? 1.85 * (1 - t * t * 0.75) * (0.75 + 0.3 * Math.sin(t * 3.1)) : 2.0 * (1 - t) ** 0.85 + 0.28), n = Math.round(thin ? 5 + r() * 2 : 8 - t * 3), from = r() * 6.28;
    for (let k = 0; k < n; k++) {
      if (r() < (sick ? 0.45 : thin ? 0.12 : 0.05)) continue;
      const a = from + (k / n) * 6.28 + (r() - 0.5) * 0.5, up = (thin ? 0.1 : -0.12) + t * 0.55 + (r() - 0.5) * 0.25, l = reach * (0.8 + r() * 0.36), d = norm([Math.cos(a), up, Math.sin(a)]), side = norm(cross(d, [0, 1, 0]));
      const b = trunk(y + (r() - 0.5) * 0.25); m.mat = LEAVES; const c = 0.8 + r() * 0.35; m.tint = mul(green, c) as Vec3;
      const roll = (r() - 0.5) * 0.9, puff = norm(V(d[0], 0.55, d[2]));
      card(m, b, d, turnAround(d, side, roll), l, l * 0.92, l * (thin ? 0.12 : 0.26), "pine", puff);
      if (i % 2 || !thin) { m.tint = mul(green, c * 0.86) as Vec3; card(m, b, d, turnAround(d, side, roll + 1.25 + r() * 0.4), l * 0.9, l * 0.62, l * 0.2, "pine", puff, 1); }
    }
  }
  m.mat = LEAVES; m.tint = green; for (const a of [0, 1.05, 2.1]) card(m, trunk(top - 1.15), V(0, 1, 0), V(Math.cos(a), 0, Math.sin(a)), 1.3, 0.85, 0, "pine", V(Math.cos(a), 0.8, Math.sin(a)), 1);
}
function dead(m: Shape, p: Prop, r: () => number) {
  m.unit = p.s; m.mat = GONE; m.tint = mix(V(0.95, 0.9, 0.85), V(0.75, 0.68, 0.62), r());
  const limb = (from: Vec3, d: Vec3, l: number, w: number, n: number) => {
    const pts: Vec3[] = [from], rad = [w]; let q = from, e = d; const parts = n > 2 ? 5 : 3;
    for (let i = 1; i <= parts; i++) { e = norm(add(e, [(r() - 0.5) * 0.5, (r() - 0.3) * 0.28, (r() - 0.5) * 0.5])); q = add(q, mul(e, l / parts)); pts.push(q); rad.push(w * (1 - (i / parts) * (n > 2 ? 0.8 : n ? 0.65 : 0.85))); }
    m.tube(pts, rad, n > 2 ? 8 : n > 1 ? 6 : 4, () => 0, true);
    if (n) for (let i = 0; i < (n > 2 ? 5 : 3); i++) { const k = 1 + Math.floor((0.35 + r() * 0.65) * (parts - 1)), a = r() * 6.28; limb(pts[k], norm(add(mul(e, 0.55), [Math.cos(a) * 0.9, 0.25 + r() * 0.5, Math.sin(a) * 0.9])), l * (0.34 + r() * 0.22), Math.max(rad[k] * 0.62, w * 0.3), n - 1); }
    if (n > 1) for (const s of [-1, 1]) limb(q, norm(add(e, [s * 0.5, 0.2, s * (r() - 0.5)])), l * 0.3, rad[parts] * 0.95, n - 2);
  };
  m.tube([V(0, -0.6, 0), V(0, 0, 0), V(0.05, 0.5, 0.02)], [0.46, 0.34, 0.27], 8); limb(V(0.05, 0.45, 0.02), norm([0.08, 1, 0.03]), 3.4, 0.27, 3);
}
function palm(m: Shape, p: Prop, r: () => number) {
  m.unit = p.s; const bend = 0.2 + r() * 0.35, pts: Vec3[] = [V(0, -0.6, 0)], rad = [0.36]; let x = 0;
  for (let i = 0; i <= 14; i++) { const t = i / 14; x = bend * 2.8 * t * t; pts.push(V(x, t * 5.4 - 0.1, 0)); rad.push((0.25 - t * 0.1) * (i % 2 ? 1.09 : 0.94)); }
  m.mat = BARK; m.tint = V(1.25, 1.1, 0.92); m.tube(pts, rad, 9);
  const y = 5.3, n = 13, off = r() * 6; const tone = mix(V(0.85, 0.95, 0.7), V(1.05, 1, 0.75), r());
  for (let i = 0; i < n + 4; i++) { // green leaves, and a few dry ones hanging down
    const old = i >= n, a = off + (i / n) * 6.28 * (old ? 2.7 : 1) + (r() - 0.5) * 0.3, up = old ? -0.9 : 0.75 - (i % 3) * 0.36, d = norm([Math.cos(a), up, Math.sin(a)]), l = old ? 1.7 : 2.7 + r() * 0.5, side = norm(cross(d, [0, 1, 0]));
    m.mat = LEAVES; m.tint = old ? V(1.15, 0.82, 0.55) : (mul(tone, 0.85 + r() * 0.3) as Vec3);
    card(m, V(x, y, 0), d, turnAround(d, side, (r() - 0.5) * 0.6), l, old ? 0.8 : 1.25, old ? 0.5 : l * (0.42 + r() * 0.22), "palm", norm(V(d[0], 0.7, d[2])), 4);
  }
}
/** The same boulder as in Low, with every face divided and roughened. Nothing sticks out further than before. */
function rock(m: Shape, p: Prop, r: () => number) {
  m.unit = p.s; m.mat = STONE; r(); const n = 7, seed = p.seed % 97;
  const ring = (y: number, k: number, j: number): Vec3[] => Array.from({ length: n }, (_, i) => { const a = ((i + j * 0.5) / n) * 6.28, q = k * (0.82 + r() * 0.32); return [Math.cos(a) * q, y + (r() - 0.5) * 0.2, Math.sin(a) * q]; });
  let P: Vec3[] = [...ring(-0.5, 1.05, 0), ...ring(0.45, 0.95, 1), ...ring(1, 0.5, 2), [0, 1.15, 0]], T: number[][] = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, A = i, B = n + i, C = 2 * n + i, a = j, b = n + j, c = 2 * n + j; T.push([A, B, b], [A, b, a], [B, C, c], [B, c, b], [C, 3 * n, c]); }
  for (let pass = 0; pass < 2; pass++) {
    const half = new Map<string, number>(), mid = (a: number, b: number) => { const k = a < b ? a + "," + b : b + "," + a; let i = half.get(k); if (i === undefined) { i = P.length; P.push(mul(add(P[a], P[b]), 0.5)); half.set(k, i); } return i; };
    T = T.flatMap(([a, b, c]) => { const x = mid(a, b), y = mid(b, c), z = mid(c, a); return [[a, x, z], [x, b, y], [z, y, c], [x, y, z]]; });
  }
  P = P.map((v) => { const q = noise(v[0] * 1.9 + v[1] * 1.3 + seed, v[2] * 1.9 - v[1] * 1.1, 61), f = noise(v[0] * 4.3 - v[1] * 3.1 + seed, v[2] * 4.3 + v[1] * 2.7, 62); return mul(v, 1 - 0.05 * (1 + q) - 0.03 * Math.abs(f)); });
  const N: Vec3[] = P.map(() => [0, 0, 0]); for (const [a, b, c] of T) { const k = cross(sub(P[b], P[a]), sub(P[c], P[a])); for (const i of [a, b, c]) N[i] = add(N[i], k); }
  m.tint = mix(V(1, 0.97, 0.93), V(0.86, 0.84, 0.86), r()); const id = P.map((v, i) => m.vert(v, dot(N[i], sub(v, [0, 0.2, 0])) < 0 ? mul(N[i], -1) : N[i], v[0], v[1])); for (const [a, b, c] of T) m.tri(id[a], id[b], id[c]);
}

const WALLS = [hex("#c9b594"), hex("#a9b0a0"), hex("#b98f72"), hex("#b8ab98")], ROOFS = [V(1.05, 0.72, 0.58), V(0.8, 0.8, 0.82), V(1, 0.9, 0.75)], PLANKS = V(0.95, 0.85, 0.74), DARK = V(0.2, 0.18, 0.17);
/** A wall with openings: corner o, direction u, height h. holes: [from, to, bottom, top] along the wall. */
function wall(m: Shape, o: Vec3, u: Vec3, long: number, low: number, high: number, holes: [number, number, number, number][], tint: Vec3) {
  const n = norm(cross(u, [0, 1, 0])), at = (a: number, y: number, d = 0): Vec3 => add(add(o, mul(u, a)), add([0, y, 0], mul(n, -d)));
  const xs = [...new Set([0, long, ...holes.flatMap((h) => [h[0], h[1]])])].sort((a, b) => a - b), ys = [...new Set([low, high, ...holes.flatMap((h) => [h[2], h[3]])])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
    const [a, b, c, d] = [xs[i], xs[i + 1], ys[j], ys[j + 1]]; if (holes.some((h) => a >= h[0] - 1e-6 && b <= h[1] + 1e-6 && c >= h[2] - 1e-6 && d <= h[3] + 1e-6)) continue;
    m.mat = WALL; m.tint = tint; flat(m, at(a, c), at(b, c), at(b, d), at(a, d), n, a, c);
    m.mat = INSIDE; m.tint = mul(tint, 0.42) as Vec3; flat(m, at(a, c, 0.16), at(b, c, 0.16), at(b, d, 0.16), at(a, d, 0.16), mul(n, -1), a, c);
  }
  for (const [a, b, c, d] of holes) { // the thickness of the wall, seen in the openings
    m.mat = WALL; m.tint = mul(tint, 0.8) as Vec3; m.quad(at(a, c), at(a, d), at(a, d, 0.16), at(a, c, 0.16)); m.quad(at(b, c), at(b, d), at(b, d, 0.16), at(b, c, 0.16)); m.quad(at(a, c), at(b, c), at(b, c, 0.16), at(a, c, 0.16)); m.quad(at(a, d), at(b, d), at(b, d, 0.16), at(a, d, 0.16));
  }
}
function flat(m: Shape, a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, u: number, v: number) { const l = len(sub(b, a)), h = len(sub(d, a)), i = m.vert(a, n, u, v), j = m.vert(b, n, u + l, v), k = m.vert(c, n, u + l, v + h), o = m.vert(d, n, u, v + h); m.tri(i, j, k); m.tri(i, k, o); }
/** A plank from a to b. */
function plank(m: Shape, a: Vec3, b: Vec3, wide: Vec3, thick: Vec3, tint: Vec3) {
  m.mat = PLANK; m.tint = tint; const W = mul(wide, 0.5), T = mul(thick, 0.5), l = len(sub(b, a)), u = Math.abs(a[0] * 3.1 + a[1] * 1.7 + a[2]) % 1.6;
  for (const [n, s] of [[thick, wide], [wide, thick]] as [Vec3, Vec3][]) for (const k of [-1, 1]) { const o = mul(n, 0.5 * k), h = mul(s, 0.5), i = [sub(a, h), add(a, h), add(b, h), sub(b, h)].map((q, e) => m.vert(add(q, o), mul(n, k), u + (e === 1 || e === 2 ? 0.14 : 0), e > 1 ? l : 0)); m.tri(i[0], i[1], i[2]); m.tri(i[0], i[2], i[3]); }
  for (const [q, k] of [[a, -1], [b, 1]] as [Vec3, number][]) { const i = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => m.vert(add(q, add(mul(W, x), mul(T, y))), mul(sub(b, a), k), u, 0)); m.tri(i[0], i[1], i[2]); m.tri(i[0], i[2], i[3]); }
}
function house(m: Shape, p: Prop, r: () => number) {
  m.unit = p.s; const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)], paint = pick(WALLS), roof = pick(ROOFS), H = 2.9, X = 3.6, Z = 2.8, low = -1.4; const tint = mul(paint, 1.12) as Vec3, R = rng(p.seed + 5);
  const win = (a: number): [number, number, number, number] => [a - 0.6, a + 0.6, 1.1, 2.1];
  wall(m, V(-X, 0, Z), V(1, 0, 0), 2 * X, low, H, [win(X - 2), [X - 0.15, X + 0.95, -0.02, 2.05], win(X + 2.3)], tint); wall(m, V(X, 0, -Z), V(-1, 0, 0), 2 * X, low, H, [win(X - 1.8), win(X + 1.8)], tint);
  wall(m, V(-X, 0, -Z), V(0, 0, 1), 2 * Z, low, H, [], tint); wall(m, V(X, 0, Z), V(0, 0, -1), 2 * Z, low, H, [], tint);
  m.mat = INSIDE; m.tint = V(0.22, 0.17, 0.13); m.quad(V(-X, 0.02, -Z), V(X, 0.02, -Z), V(X, 0.02, Z), V(-X, 0.02, Z)); // floor
  const L = 4, W = 3.25, hole = r() < 0.6, y0 = H - 0.25, y1 = H + 1.75;
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { // the same roof strips are missing as in Low
    if (hole && r() < 0.28) continue; const shade = r() * 0.3;
    for (let k = 0; k < 2; k++) { // every strip is two rusty sheets that lie a little crooked
      const x0 = -L + (i * L) / 2 + k * (L / 4) - 0.03, x1 = x0 + L / 4 + 0.08, j = (R() - 0.5) * 0.09, lift = R() * 0.05, slip = R() < 0.12 ? 0.3 : R() * 0.06, n = norm([0, W, (y1 - y0) * s] as Vec3), e = (x: number, t: number): Vec3 => add(V(x + j * (1 - t), y0 + (y1 - y0) * (t - slip * 0.3), W * s * (1 - t + slip * 0.3)), mul(n, lift + 0.02 + k * 0.012));
      m.mat = SHEET; m.tint = mul(roof, 1 - shade) as Vec3; const id = [[x0, 0, 0], [x1, 1, 0], [x1, 1, 1], [x0, 0, 1]].map(([x, u, t]) => m.vert(e(x, t), n, x0 + u * (L / 4), t * 3.8 + i)); m.tri(id[0], id[1], id[2]); m.tri(id[0], id[2], id[3]);
    }
  }
  for (const x of [-3.5, -2.1, -0.7, 0.7, 2.1, 3.5]) for (const s of [-1, 1]) plank(m, V(x, y0 - 0.02, W * s * 0.985), V(x, y1 - 0.07, 0), V(0.1, 0, 0), V(0, 0.12, 0), V(0.6, 0.52, 0.46)); // rafters
  plank(m, V(-L + 0.05, y1 - 0.06, 0), V(L - 0.05, y1 - 0.06, 0), V(0, 0, 0.12), V(0, 0.12, 0), V(0.6, 0.52, 0.46));
  for (const x of [-X, X]) for (let i = 0; i < 14; i++) { // boarded gable ends, a few boards gone
    const z = -2.8 + (i + 0.5) * 0.4, top = H + 1.6 * (1 - Math.abs(z) / 2.8); if (R() < 0.1 || top - H < 0.08) continue; plank(m, V(x, H - 0.05 + R() * 0.03, z), V(x, top - 0.02, z), V(0, 0, 0.385), V(0.05, 0, 0), mix(PLANKS, V(0.55, 0.5, 0.46), R()));
  }
  m.unit = p.s; for (const [a, b, z] of [[-2, 1, 1], [2.3, 1, 1], [-1.8, 0, -1], [1.8, 0, -1]] as [number, number, number][]) {
    const f = z * (Z + 0.02), wood = mix(PLANKS, V(0.6, 0.55, 0.5), R());
    for (const y of [1.07, 2.13]) plank(m, V(a - 0.68, y, f), V(a + 0.68, y, f), V(0, 0.09, 0), V(0, 0, 0.07), wood); for (const x of [-0.64, 0.64]) plank(m, V(a + x, 1.1, f), V(a + x, 2.1, f), V(0.09, 0, 0), V(0, 0, 0.07), wood);
    if (R() < 0.6) { plank(m, V(a, 1.1, z * (Z - 0.06)), V(a, 2.1, z * (Z - 0.06)), V(0.05, 0, 0), V(0, 0, 0.05), wood); plank(m, V(a - 0.6, 1.62, z * (Z - 0.06)), V(a + 0.6, 1.62, z * (Z - 0.06)), V(0, 0.05, 0), V(0, 0, 0.05), wood); }
    if (r() < 0.6) { const n = 1 + Math.floor(R() * 3), t = 1.35 + r() * 0.5, q = 1.35 + r() * 0.5; for (let i = 0; i < n; i++) plank(m, V(a - 0.75 + R() * 0.1, (i ? 1.2 + R() * 0.8 : t), f * 1.02), V(a + (R() < 0.2 ? 0.2 : 0.75), (i ? 1.2 + R() * 0.8 : q), f * 1.02), V(0, 0.16, 0), V(0, 0, 0.035), mix(PLANKS, V(0.7, 0.6, 0.5), R())); }
  }
  for (const x of [-0.15, 0.95]) plank(m, V(x, 0, Z + 0.02), V(x, 2.1, Z + 0.02), V(0.1, 0, 0), V(0, 0, 0.07), PLANKS); plank(m, V(-0.2, 2.1, Z + 0.02), V(1, 2.1, Z + 0.02), V(0, 0.1, 0), V(0, 0, 0.07), PLANKS);
  const open = 0.35 + R() * 1.1, dx = Math.cos(open), dz = -Math.sin(open); // the door hangs open to the inside
  for (let i = 0; i < 5; i++) if (R() > 0.12) plank(m, V(-0.13 + dx * (i + 0.5) * 0.21, 0.04, Z - 0.12 + dz * (i + 0.5) * 0.21), V(-0.13 + dx * (i + 0.5) * 0.21, 1.98 - (R() < 0.2 ? 0.5 : 0), Z - 0.12 + dz * (i + 0.5) * 0.21), V(dx * 0.2, 0, dz * 0.2), V(-dz * 0.035, 0, dx * 0.035), mix(V(0.62, 0.72, 0.68), PLANKS, R() * 0.6));
  m.mat = STONE; m.tint = V(0.9, 0.86, 0.82); for (const [x, z, a, b] of [[0, Z, X + 0.05, 0.05], [0, -Z, X + 0.05, 0.05], [X, 0, 0.05, Z + 0.05], [-X, 0, 0.05, Z + 0.05]]) m.box(x, -0.62, z, a, 0.72, b, 0.03); // foundation
}
function wreck(m: Shape, p: Prop) {
  const R = rng(p.seed), rust = mix(V(1, 0.95, 0.9), V(0.9, 0.7, 0.55), R()); m.unit = 1; m.mat = RUSTED; m.tint = rust;
  m.box(0, 0.48, 1.33, 0.9, 0.24, 0.7, 0.07, [0.82, 0.62, -0.03]); m.box(0, 0.5, -1.45, 0.9, 0.26, 0.58, 0.07, [0.8, 0.5, 0.03]); m.box(0, 0.24, 0, 0.86, 0.07, 1.9, 0.03);
  for (const s of [-1, 1]) {
    m.box(s * 0.88, 0.5, -0.05, 0.05, 0.26, 0.82, 0.03); // sills and doors
    m.tube([V(s * 0.84, 0.74, 0.78), V(s * 0.62, 1.32, 0.3)], [0.045, 0.04], 6); m.tube([V(s * 0.62, 1.32, -0.62), V(s * 0.8, 0.76, -1.15)], [0.05, 0.05], 6); m.tube([V(s * 0.86, 0.74, -0.15), V(s * 0.64, 1.32, -0.18)], [0.04, 0.04], 6);
    for (const z of [1.28, -1.3]) { m.tint = V(0.5, 0.45, 0.42); m.tube([V(s * 0.62, 0.26, z), V(s * 0.9, 0.26, z)], [0.24, 0.24], 12, () => 0, true); m.tint = rust; }
    m.mat = INSIDE; m.tint = V(0.3, 0.24, 0.2); m.box(s * 0.38, 0.55, 0.05, 0.24, 0.1, 0.26, 0.05); m.box(s * 0.38, 0.86, -0.26, 0.23, 0.28, 0.07, 0.05); m.mat = RUSTED; m.tint = rust;
  }
  m.box(0, 1.35, -0.16, 0.65, 0.035, 0.5, 0.03); m.tint = mul(rust, 0.8) as Vec3; const y = R() < 0.5 ? 0.3 : 0.02; m.quad(V(-0.78, 0.76, 0.75), V(0.78, 0.76, 0.75), V(0.74, 0.74 + y, 1.9), V(-0.74, 0.74 + y, 1.9)); // bonnet, sometimes left open
  m.mat = INSIDE; m.tint = DARK; m.box(0, 0.62, 1.95, 0.62, 0.08, 0.06, 0.02); m.box(0, 0.7, 0.62, 0.78, 0.1, 0.12, 0.04);
}

// ---------- drawing ----------
/** Position, tilt and texture place of the detailed models. Leaves move in the wind. */
const PROP_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol; layout(location=2) in vec4 aNor; layout(location=3) in vec2 aUv;
uniform mat4 uVP; uniform float uTime; out vec3 vW, vN; out vec2 vUv; out float vK; flat out vec4 vC;
void main(){ vK = aNor.w;
  vW = aPos; vN = aNor.xyz; vUv = aUv; vC = vec4(aCol.rgb, floor(aCol.a * 255. + .5));
  if (vC.a == ${LEAVES}.) { float a = uTime * 1.3 + aPos.x * .22 + aPos.z * .17, k = aNor.w; vW += vec3(sin(a) + .35 * sin(a * 3.7 + aPos.y), .4 * sin(a * 2.3 + aPos.x * 2.), cos(a * .8)) * k * .055; }
  gl_Position = uVP * vec4(vW, 1.);
}`;
const NOTHING_FS = `#version 300 es
precision mediump float; void main(){}`;
const LEAF_DEPTH_FS = `#version 300 es
precision highp float; in vec2 vUv;` + LEAF_GLSL + `void main(){ if (leaf(vUv).a < .5) discard; }`;
const PROP_IN = `
in vec3 vW, vN; in vec2 vUv; in float vK; flat in vec4 vC; out vec4 o;
vec3 tint(vec3 c){ return pow(c, vec3(2.2)); }`;
/** Branches with leaves. Apart from the solid things: cutting out leaves stops the graphics chip from skipping hidden pixels early. */
const LEAF_FS = SHADE + LEAF_GLSL + PROP_IN + `
void main(){
  vec3 d = vW - uEye, n = normalize(vN), flatN = normalize(cross(dFdx(vW), dFdy(vW))), base = tint(vC.rgb); float dist = length(d); d /= dist;
  vec4 t = leaf(vUv); float alpha = t.a * smoothstep(.004, .03, abs(dot(flatN, d))); if (alpha < .08) discard; // a branch seen exactly from its side would be a thin broken line
  float sun = sunQuick(vW, dist), face = max(dot(n, SUN), 0.) * .75 + .12, back = pow(max(dot(d, SUN), 0.), 4.) * .5; // light also shines through leaves
  float in_ = mix(.35, 1.1, clamp(vK, 0., 1.)); base *= t.rgb * 1.75 * mix(.75, 1.1, vK);
  vec3 col = base * (ambient(n) * max(occlusion(), .2) * in_ + SUN_COL * sun * (face + back));
  o = vec4(squeeze(haze(col, d, dist)), alpha);
}`;
/** Trunks, rocks, houses and wrecks. */
const PROP_FS = SHADE + SURF_GLSL + PROP_IN + `
void main(){
  vec3 d = vW - uEye, dx = dFdx(vW), dy = dFdy(vW), n = normalize(vN), flatN = normalize(cross(dx, dy)); float dist = length(d), rough = .9, hollow = 1.; d /= dist;
  vec2 ux = dFdx(vUv), uy = dFdy(vUv); int m = int(vC.a); vec3 base = tint(vC.rgb);
  if (dot(n, flatN) < 0.) n = -n;
  vec3 T, B; vec4 s;
  if (m == ${STONE}) { // seen from the two sides it faces most
    vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z; vec4 k = texture(uSurf, vec3(vW.xz / 9., float(CLOUDS)));
    vec4 a = surf(ROCK, ROCK_SIZE * 1.4, vW.zy, dx.zy, dy.zy), b = surf(ROCK, ROCK_SIZE * 1.4, vW.xz, dx.xz, dy.xz), c = surf(ROCK, ROCK_SIZE * 1.4, vW.xy, dx.xy, dy.xy); s = a * w.x + b * w.y + c * w.z;
    vec3 g = vec3(0., a.z, a.y) * w.x + vec3(b.y, 0., b.z) * w.y + vec3(c.y, c.z, 0.) * w.z; vec3 up = n; n = normalize(n - (g - n * dot(g, n)) * 1.1 * (1. - smoothstep(30., 110., dist)));
    base *= mix(tint(vec3(.40,.37,.35)), tint(vec3(.67,.62,.56)), s.x) * mix(.62, 1.1, smoothstep(.1, .5, s.w)); hollow = mix(.7, 1.05, smoothstep(.05, .5, s.w));
    float dust = smoothstep(.45, .85, up.y + (k.r - .5) * .7 + (s.w - .5) * .3); base = mix(base, tint(vec3(.66,.55,.41)) * mix(.75, 1.1, s.x), dust * .75);
    base = mix(base, tint(vec3(.50,.50,.32)), smoothstep(.62, .72, k.g + (s.x - .5) * .3) * smoothstep(.2, .6, up.y) * .5); rough = .82; // a little moss
  } else {
    // Directions in which the texture runs over the surface.
    vec3 px = cross(dy, n), py = cross(n, dx); float det = dot(dx, px); T = (px * ux.x + py * uy.x) / det; B = (px * ux.y + py * uy.y) / det;
    vec4 k = texture(uSurf, vec3((vW.xz + vW.y * .7) / 7., float(CLOUDS))); float bump = 1.;
    if (m == ${BARK} || m == ${GONE}) { s = surf(BARK, BARK_SIZE, vUv, ux, uy); base *= (m == ${BARK} ? mix(tint(vec3(.22,.17,.14)), tint(vec3(.50,.40,.32)), s.x) : mix(tint(vec3(.34,.29,.25)), tint(vec3(.70,.63,.55)), s.x)); hollow = mix(.5, 1.05, s.w); }
    else if (m == ${WALL}) {
      s = surf(PLASTER, PLASTER_SIZE, vUv, ux, uy); vec4 b = surf(BRICK, BRICK_SIZE, vUv, ux, uy); float high = vUv.y, damp = smoothstep(1.1, -.2, high + (k.b - .5) * 1.2), streak = texture(uSurf, vec3(vUv.x / 2.3, vUv.y / 26., float(CLOUDS))).b;
      float gone = smoothstep(.0, .05, .37 + damp * .13 + (k.r - .5) * .55 - s.w), edge = smoothstep(-.05, .0, .37 + damp * .13 + (k.r - .5) * .55 - s.w) - gone; // where the plaster has come off
      vec3 paint = base * mix(.72, 1.12, s.x); paint = mix(paint, tint(vec3(.62,.56,.49)), smoothstep(.52, .66, k.g * .5 + s.x * .5) * .7); // paint peeled down to the bare plaster
      paint *= mix(1., .5, smoothstep(.45, .7, streak) * smoothstep(.6, 2.9, high)); paint = mix(paint, tint(vec3(.36,.30,.22)), damp * .65);
      base = mix(paint, mix(tint(vec3(.42,.25,.18)), tint(vec3(.62,.38,.27)), b.x) * mix(.5, 1., b.w), gone); s.yz = mix(s.yz, b.yz, gone); hollow = mix(1., .8, gone) * (1. - edge * .45);
    } else if (m == ${SHEET}) {
      s = surf(SHEET, SHEET_SIZE, vUv, ux, uy); float rust = smoothstep(.40, .60, s.x + (k.r - .5) * .7); vec3 zinc = base * tint(vec3(.60,.58,.55)) * 1.5;
      base = mix(zinc, mix(tint(vec3(.27,.14,.09)), tint(vec3(.60,.33,.17)), k.b), rust); rough = mix(.45, .92, rust); hollow = mix(.62, 1.05, s.w);
    } else if (m == ${PLANK}) { s = surf(PLANKS, PLANKS_SIZE, vUv, ux, uy); base *= mix(tint(vec3(.25,.20,.16)), tint(vec3(.62,.52,.42)), s.x) * mix(.6, 1.1, s.w); hollow = mix(.6, 1., s.w); }
    else if (m == ${RUSTED}) { s = surf(RUST, RUST_SIZE, vUv, ux, uy); float r = smoothstep(.36, .5, s.x + (k.r - .5) * .4); base *= mix(tint(vec3(.48,.46,.42)), mix(tint(vec3(.25,.12,.08)), tint(vec3(.62,.33,.17)), s.w), r); rough = mix(.5, .93, r); }
    else { s = surf(PLASTER, PLASTER_SIZE, vUv, ux, uy); base *= mix(.6, 1.1, s.x); hollow = .55; }
    if (det != 0.) n = normalize(n - (T * s.y + B * s.z) * bump * (1. - smoothstep(20., 70., dist)));
  }
  float sun = max(dot(n, SUN), 0.) * sunlight(vW, flatN, n, dist);
  vec3 col = lit(base, n, -d, rough, vec3(rough < .6 ? .12 : .03), sun, occlusion() * hollow, 1.) + base * lamps(vW, n);
  o = vec4(squeeze(haze(col, d, dist)), 1.);
}`;

const GRASS_VS = SCENE + SURF_GLSL + LAND + `
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aUv; // aPos.w: how far it bends, aUv.zw: normal x and z
layout(location=4) in vec4 iPos; layout(location=5) in vec4 iLook; // place and turn; size, tone, slope of the ground
uniform mat4 uVP; uniform float uFar; uniform int uBush; out vec2 vUv; out vec3 vL, vHaze; out float vF;
void main(){
  float dist = distance(iPos.xz, uEye.xz), size = iLook.x * (1. - smoothstep(uFar * .72, uFar, dist)); vec3 p = aPos.xyz * size; float c = cos(iPos.w), s = sin(iPos.w); p = vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s); p.y += dot(p.xz, iLook.zw);
  float a = uTime * 1.7 + iPos.x * .35 + iPos.z * .23, k = aPos.w * size; p.xz += vec2(.75, .5) * (sin(a) * .5 + sin(a * 2.7 + iPos.x) * .22 + .25) * k * .42;
  for (int i = 0; i < uCars; i++) { vec2 d = iPos.xz - uCarA[i].xz; if (dot(d, d) > 9.) continue; vec2 l = vec2(dot(d, uCarB[i].xy), dot(d, uCarB[i].zw)); float f = (1. - smoothstep(.9, 1.5, abs(l.x))) * (1. - smoothstep(1.9, 2.7, abs(l.y))); p.y *= 1. - f * .8; p.xz += normalize(d + .01) * f * k * .5; } // pressed down by cars
  vec3 w = iPos.xyz + p; gl_Position = uVP * vec4(w, 1.); vUv = aUv.xy; vec3 d = normalize(w - uEye);
  vec2 hill = textureLod(uHill, iPos.xz / 512. + .5, 0.).rg; vec3 at = iPos.xyz + vec3(0., .2, 0.), q = (uSunM[0] * vec4(at, 1.)).xyz; bool near = max(abs(q.x - .5), abs(q.y - .5)) < .48; if (!near) q = (uSunM[1] * vec4(at, 1.)).xyz;
  float sun = smoothstep(-.4, .4, at.y - hill.x) * (max(abs(q.x - .5), abs(q.y - .5)) < .5 ? texture(uShadow, vec4(q.xy, near ? 0. : 1., q.z - .002)) : 1.);
  float root = mix(.5, 1.08, smoothstep(0., .6, aPos.y)), back = pow(max(dot(d, SUN), 0.), 3.); vec3 n = normalize(vec3(aUv.z * c + aUv.w * s, 1.1, aUv.w * c - aUv.z * s));
  vec3 tone = uBush == 1 ? vec3(1.45,1.4,1.05) : grassColor(patches(iPos.xz)) * vec3(2.1,2.25,2.5); vL = tone * iLook.y * root * (ambient(n) + SUN_COL * sun * (max(dot(n, SUN), 0.) * .8 + .1 + back * .35));
  float far = distance(w, uEye); vF = airAmount(uEye.y, w.y, far); vHaze = sky(normalize(vec3(d.x, max(d.y, .02), d.z))) + airGlow(d, far, OPEN) / max(vF, .001);
}`;
const GRASS_FS = LIGHT + LEAF_GLSL + `
in vec2 vUv; in vec3 vL, vHaze; in float vF; out vec4 o;
void main(){ vec4 t = leaf(vUv); if (t.a < .08) discard; o = vec4(squeeze(mix(t.rgb * vL, vHaze, vF)), t.a); }`;

const TILE = 8, SLOTS = 220, PER = 260, BUSHES = 6, KEEP = PER + BUSHES;
interface Tile { slot: number; grass: number; bushes: number; used: number; y: number }

export const NATURE_PROGRAMS = [[PROP_VS, PROP_FS], [PROP_VS, LEAF_FS], [PROP_VS, NOTHING_FS], [PROP_VS, LEAF_DEPTH_FS], [GRASS_VS, GRASS_FS]];
/** solid: how much of it is not leaves. */
interface Chunk extends Block { solid: number }

export class Nature {
  private prop; private solidDepth; private leaf; private leafDepth; private grass; private mesh: Fine; private chunks: Chunk[] = []; private leaves: WebGLTexture;
  private tiles = new Map<number, Tile>(); private slots: number[] = []; private buf: WebGLBuffer; private vaos: [WebGLVertexArrayObject, WebGLVertexArrayObject][] = []; private counts = [0, 0]; private clouds: Uint8Array; private tick = 0; private solid: Prop[];

  constructor(private gl: WebGL2RenderingContext, program: (vs: string, fs: string) => Prog, private world: World, surf: WebGLTexture) {
    this.prop = program(PROP_VS, PROP_FS); this.leaf = program(PROP_VS, LEAF_FS); this.solidDepth = program(PROP_VS, NOTHING_FS); this.leafDepth = program(PROP_VS, LEAF_DEPTH_FS); this.grass = program(GRASS_VS, GRASS_FS); this.leaves = paintLeaves(gl); this.clouds = this.readClouds(surf); this.solid = world.props.filter((p) => p.type !== "palm" && p.type !== "pine" && p.type !== "dead");
    const m = new Shape(), key = (p: Prop) => Math.floor((p.x + HALF) / 32) * 100 + Math.floor((p.z + HALF) / 32), groups = new Map<number, Prop[]>();
    for (const p of world.props) { const k = key(p); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(p); }
    const make = { pine, palm, dead, rock, house, wreck };
    for (const g of groups.values()) {
      const from = m.count, mid = mul(g.reduce((a, p) => add(a, [p.x, p.y + 3, p.z]), [0, 0, 0] as Vec3), 1 / g.length);
      for (const p of g) { m.xf = at(p.x, p.y, p.z, p.yaw, p.s); make[p.type](m, p, rng(p.seed)); }
      this.chunks.push({ x: mid[0], y: mid[1], z: mid[2], r: Math.max(...g.map((p) => Math.hypot(p.x - mid[0], p.y + 3 - mid[1], p.z - mid[2]) + 7.5 * p.s)), from, solid: m.last(LEAVES, from), count: m.count - from });
    }
    this.mesh = m.upload(gl); this.buf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, SLOTS * KEEP * 32, gl.DYNAMIC_DRAW);
    const parts = [this.tuft(3, 2.2, 1, "grass"), this.bush()];
    for (let s = 0; s < SLOTS; s++) {
      this.slots.push(s);
      this.vaos.push(parts.map((part, k) => {
        const v = gl.createVertexArray()!; gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, part);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); const o = (s * KEEP + k * PER) * 32;
        gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(4, 1); gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, o + 16); gl.vertexAttribDivisor(5, 1);
        return v;
      }) as [WebGLVertexArrayObject, WebGLVertexArrayObject]);
    }
    gl.bindVertexArray(null);
  }
  private readClouds(surf: WebGLTexture) {
    const gl = this.gl, fb = gl.createFramebuffer(), out = new Uint8Array(SURF_N * SURF_N * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, surf, 0, Object.keys(SURFACES).indexOf("clouds")); gl.readPixels(0, 0, SURF_N, SURF_N, gl.RGBA, gl.UNSIGNED_BYTE, out); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); return out;
  }
  private cloud(u: number, v: number, c: number) { const i = Math.floor((u - Math.floor(u)) * SURF_N), j = Math.floor((v - Math.floor(v)) * SURF_N); return this.clouds[(j * SURF_N + i) * 4 + c] / 255; }
  /** Crossed pictures of a tuft, 1 wide and 1 high. */
  private tuft(n: number, wide: number, high: number, leaf: "grass") {
    const v: number[] = [], [lu, lv] = LEAF[leaf];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI + 0.2, c = Math.cos(a), s = Math.sin(a), pt = (x: number, y: number) => v.push(c * x * wide + s * 0.12 * y, y * high, s * x * wide - c * 0.12 * y, y * y, lu + 0.25 + x * 0.48, lv + 0.496 - y * 0.49, -s * 0.5, c * 0.5); for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 0], [0.5, 1], [-0.5, 1]]) pt(x, y); }
    return this.points(v, 0);
  }
  private bush() {
    const v: number[] = [], [lu, lv] = LEAF.twig, r = rng(9);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * 6.28 + r() * 0.5, up = 0.35 + r() * 0.9, d = norm([Math.cos(a), up, Math.sin(a)]), side = turnAround(d, norm(cross(d, [0, 1, 0])), (r() - 0.5) * 1.2), l = 0.75 + r() * 0.35;
      const pt = (t: number, s: number) => { const p = add(mul(d, t * l), mul(side, s * l * 0.42)); v.push(p[0], p[1] - t * t * 0.1, p[2], t * 0.6, lu + 0.004 + t * 0.49, lv + 0.25 + s * 0.244, d[0] * 0.8, d[2] * 0.8); }; for (const [t, s] of [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]]) pt(t, s);
    }
    return this.points(v, 1);
  }
  private points(v: number[], k: number) { const gl = this.gl, b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); this.counts[k] = v.length / 8; return b; }

  /** Places the grass and bushes of one 8 m square. The same square always gets the same plants. */
  private plant(i: number, j: number): Tile {
    const w = this.world, r = rng(i * 7919 + j * 104729), slot = this.slots.pop() ?? this.reuse(), data = new Float32Array(KEEP * 8), t: Tile = { slot, grass: 0, bushes: 0, used: this.tick, y: 0 };
    const roads = w.roads.filter((p) => Math.abs(p.x - (i + 0.5) * TILE) < 14 && Math.abs(p.z - (j + 0.5) * TILE) < 14), solid = this.solid.filter((p) => Math.abs(p.x - (i + 0.5) * TILE) < 12 && Math.abs(p.z - (j + 0.5) * TILE) < 12);
    for (let k = 0; k < PER * 1.6 && t.grass < PER; k++) {
      const x = (i + r()) * TILE, z = (j + r()) * TILE, q = r(), a = r(), b = r(), kx = this.cloud(x / 71, z / 71, 0), kz = this.cloud(z / 17 + 0.37, x / 17 + 0.37, 0), kw = this.cloud(z / 17 + 0.37, x / 17 + 0.37, 1);
      const g = w.ground(x, z), here = clamp((kx * 0.45 + kz * 0.55 - 0.36) / 0.2, 0, 1), sand = clamp((2.5 - g.h - (kw - 0.5) * 1.6) / 0.8, 0, 1), rock = clamp((0.87 - g.n[1] - (kw - 0.5) * 0.12) / 0.1, 0, 1), bush = t.bushes < BUSHES && q < 0.022;
      const want = bush ? 0.7 : (0.03 + here * 0.97) * (1 - sand * 0.96) * (1 - rock); if (g.h < 1 || a > want) continue;
      if (roads.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (bush ? 45 : 19 + kz * 9))) continue; // roads stay clear
      if (solid.some((p) => { const l = Math.hypot(p.x - x, p.z - z); return p.type === "rock" ? l < 1.02 * p.s : p.type === "wreck" ? l < 2.2 : this.inHouse(p, x, z); })) continue;
      const at = (bush ? PER + t.bushes++ : t.grass++) * 8; data.set([x, g.h - 0.02, z, b * 6.28, bush ? 0.34 + a * 0.2 : 0.17 + b * 0.11 + here * 0.04, 0.78 + r() * 0.4, -g.n[0] / g.n[1], -g.n[2] / g.n[1]], at); t.y = Math.max(t.y, g.h);
    }
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buf); this.gl.bufferSubData(this.gl.ARRAY_BUFFER, slot * KEEP * 32, data); return t;
  }
  private inHouse(p: Prop, x: number, z: number) { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z; return Math.abs(dx * c - dz * s) < 3.75 * p.s && Math.abs(dx * s + dz * c) < 2.95 * p.s; }
  private reuse() { let old = -1, t = Infinity; for (const [k, v] of this.tiles) if (v.used < t) { t = v.used; old = k; } const s = this.tiles.get(old)!.slot; this.tiles.delete(old); return s; }

  /** All blocks in view, the nearest first: their solid parts, then their leaves. solid, leaves: turn the right program on. */
  private blocks(vp: Mat4, eye: Vec3, far: number, solid: () => void, leaves: () => void) {
    const gl = this.gl, list = blocksIn(this.chunks, vp, eye, far); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, this.leaves); gl.bindVertexArray(this.mesh.vao);
    solid(); for (const c of list) if (c.solid) gl.drawElements(gl.TRIANGLES, c.solid, gl.UNSIGNED_INT, c.from * 4);
    leaves(); for (const c of list) if (c.count > c.solid) gl.drawElements(gl.TRIANGLES, c.count - c.solid, gl.UNSIGNED_INT, (c.from + c.solid) * 4);
  }
  depth(vp: Mat4, eye: Vec3, far: number, time: number) {
    const gl = this.gl, on = ({ p, u }: Prog) => { gl.useProgram(p); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform1f(u.uTime, time); return u; };
    this.blocks(vp, eye, far, () => on(this.solidDepth), () => gl.uniform1i(on(this.leafDepth).uLeaves, 8));
  }
  /** Trees, rocks and houses. use: turns a program on and hands it the light. */
  props(use: (p: Prog) => Prog["u"], vp: Mat4, eye: Vec3) {
    const gl = this.gl; this.blocks(vp, eye, 1e9, () => use(this.prop), () => { gl.uniform1i(use(this.leaf).uLeaves, 8); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); }); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
  /** Grass and bushes. far: how far they are drawn. */
  plants(use: (p: Prog) => Prog["u"], vp: Mat4, eye: Vec3, far: number) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, this.leaves); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    const u = use(this.grass); gl.uniform1i(u.uLeaves, 8); gl.uniform1f(u.uFar, far); this.tick++;
    const seen: Tile[] = [], R = Math.ceil(far / TILE), ci = Math.floor(eye[0] / TILE), cj = Math.floor(eye[2] / TILE); let fresh = 0;
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
      const x = (i + 0.5) * TILE, z = (j + 0.5) * TILE; if (Math.hypot(x - eye[0], z - eye[2]) > far + 5.7) continue;
      const k = (i + 500) * 1000 + j + 500; let t = this.tiles.get(k); if (!inView(vp, x, t?.y ?? this.world.ground(x, z).h, z, 7)) continue;
      if (!t) { if (fresh++ > 7 && this.tick > 2) continue; this.tiles.set(k, t = this.plant(i, j)); } t.used = this.tick; seen.push(t); // a few new squares per picture, so driving stays smooth
    }
    for (const k of [0, 1]) { gl.uniform1i(u.uBush, k); for (const t of seen) { const n = k ? t.bushes : t.grass; if (n) { gl.bindVertexArray(this.vaos[t.slot][k]); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.counts[k], n); } } }
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
}
