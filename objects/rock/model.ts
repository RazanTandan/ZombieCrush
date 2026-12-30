import { hex, type Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { add, cross, dot, mix, mul, sub, type Vec3 } from "../../shared/math";
import { noise, type Prop } from "../../shared/world";
import { pick, STONE, V, type ObjectModel } from "../parts";

const GREY = [hex("#8b7f73"), hex("#75695f"), hex("#9b8d7c")], SAND = hex("#cfab7c");

function plain(m: Mesh, r: () => number) {
  const c = pick(r, GREY), n = 7, ring = (y: number, k: number, j: number): Vec3[] => Array.from({ length: n }, (_, i) => {
    const a = ((i + j * 0.5) / n) * 6.28, q = k * (0.82 + r() * 0.32); return [Math.cos(a) * q, y + (r() - 0.5) * 0.2, Math.sin(a) * q];
  });
  const A = ring(-0.5, 1.05, 0), B = ring(0.45, 0.95, 1), D = ring(1, 0.5, 2), top: Vec3 = [0, 1.15, 0];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.quad(A[i], B[i], B[j], A[j], c); m.quad(B[i], D[i], D[j], B[j], c); m.tri(D[i], top, D[j], mix(c, SAND, 0.2));
  }
}

/** The same boulder as in Low, with every face divided and roughened. Nothing sticks out further than before. */
function detailed(m: Shape, r: () => number, p: Prop) {
  m.mat = STONE; r(); const n = 7, seed = p.seed % 97;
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

export default {
  plain, detailed,
  dark: (s, round) => round(0.75 * s, 1.9 * s, 0.6),
  bare: (s) => ({ r: 1.02 * s }),
} satisfies ObjectModel;
