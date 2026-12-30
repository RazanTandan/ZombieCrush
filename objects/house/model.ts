import { hex, type Mesh } from "../../client/graphics/mesh";
import type { Shape } from "../../client/graphics/shape";
import { add, mix, mul, norm, rng, type Vec3 } from "../../shared/math";
import type { Prop } from "../../shared/world";
import { INSIDE, pick, plank, SHEET, STONE, V, wall, type ObjectModel } from "../parts";

const PAINT = [hex("#c9b594"), hex("#a9b0a0"), hex("#b98f72"), hex("#b8ab98")];
const ROOF = [hex("#7b3f2f"), hex("#5a4a42"), hex("#6d5136")], WOOD = hex("#6e543c"), DARK = hex("#241f1d"); // the simple one
const ROOFS = [V(1.05, 0.72, 0.58), V(0.8, 0.8, 0.82), V(1, 0.9, 0.75)], PLANKS = V(0.95, 0.85, 0.74); // the detailed one

function plain(m: Mesh, r: () => number) {
  const paint = pick(r, PAINT), roof = pick(r, ROOF), H = 2.9;
  m.box(0, H / 2 - 0.7, 0, 3.6, H / 2 + 0.7, 2.8, paint);
  const L = 4, W = 3.25, hole = r() < 0.6;
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { // roof in strips, some missing
    if (hole && r() < 0.28) continue;
    const x0 = -L + (i * L) / 2, x1 = x0 + L / 2 - 0.04;
    m.quad([x0, H - 0.25, W * s], [x1, H - 0.25, W * s], [x1, H + 1.75, 0], [x0, H + 1.75, 0], mix(roof, DARK, r() * 0.3));
  }
  for (const x of [-3.6, 3.6]) m.tri([x, H, -2.8], [x, H, 2.8], [x, H + 1.6, 0], mix(paint, DARK, 0.12));
  m.box(0.4, 0.95, 2.82, 0.55, 1.1, 0.05, DARK);
  for (const [x, z] of [[-2, 2.82], [2.3, 2.82], [-1.8, -2.82], [1.8, -2.82]]) {
    m.box(x, 1.6, z, 0.6, 0.5, 0.05, DARK);
    if (r() < 0.6) m.bar([x - 0.75, 1.35 + r() * 0.5, z * 1.03], [x + 0.75, 1.35 + r() * 0.5, z * 1.03], 0.1, WOOD);
  }
}

function detailed(m: Shape, r: () => number, p: Prop) {
  const paint = pick(r, PAINT), roof = pick(r, ROOFS), H = 2.9, X = 3.6, Z = 2.8, low = -1.4; const tint = mul(paint, 1.12) as Vec3, R = rng(p.seed + 5);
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
  for (const [a, b, z] of [[-2, 1, 1], [2.3, 1, 1], [-1.8, 0, -1], [1.8, 0, -1]] as [number, number, number][]) {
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

export default {
  plain, detailed,
  dark: (s, _, box) => box(3.6 * s, 2.8 * s, 2.4, 0.65),
  bare: (s) => ({ box: [3.75 * s, 2.95 * s] }),
} satisfies ObjectModel;
